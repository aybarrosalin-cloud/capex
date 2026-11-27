// Worker que mantiene el Pool de PostgreSQL y responde consultas por SharedArrayBuffer.
// Permite que el resto de la aplicación siga usando una API síncrona db.prepare(...).get/all/run.
import { parentPort, workerData } from "node:worker_threads";
import { loadEnv } from "./env.js";

loadEnv();

import pg from "pg";

const { Pool, types } = pg;
// COUNT(*) vuelve como int8 (texto); la app espera números.
types.setTypeParser(20, (valor) => valor === null ? null : Number(valor));

const configuracion = {
  max: 5,
  connectionTimeoutMillis: 20000,
};
if (process.env.DATABASE_URL) {
  configuracion.connectionString = process.env.DATABASE_URL;
} else {
  configuracion.host = process.env.PGHOST;
  configuracion.port = Number(process.env.PGPORT || 5432);
  configuracion.database = process.env.PGDATABASE;
  configuracion.user = process.env.PGUSER;
  configuracion.password = process.env.PGPASSWORD;
}
// DATABASE_URL ya trae sslmode=verify-full; pg lo interpreta con validación de certificado.
// Si solo se usan variables PG*, Neon exige TLS.
if (!process.env.DATABASE_URL && process.env.PGSSLMODE === "require") {
  configuracion.ssl = { rejectUnauthorized: false };
}

const pool = new Pool(configuracion);
pool.on("error", (err) => {
  console.error("Error inesperado del pool PostgreSQL:", err.message);
});

const ctrl = new Int32Array(workerData.ctrl);
const buf = new Uint8Array(workerData.data);
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const REQUEST = 1;
const OK = 2;
const ERROR = 3;
const READY = 4;
const STOP = 99;

function publicar(objeto, estado) {
  const bytes = encoder.encode(JSON.stringify(objeto));
  if (bytes.length > buf.length) throw new Error(`Respuesta demasiado grande: ${bytes.length} bytes`);
  buf.set(bytes, 0);
  Atomics.store(ctrl, 2, bytes.length);
  Atomics.store(ctrl, 0, estado);
  Atomics.notify(ctrl, 0);
}

async function main() {
  try {
    await pool.query("SELECT 1");
    publicar({ ok: true, listo: true }, READY);
  } catch (err) {
    publicar({ ok: false, error: `No se pudo conectar a Neon/PostgreSQL: ${err.message}`, code: err.code }, ERROR);
    return;
  }

  while (true) {
    let estado = Atomics.load(ctrl, 0);
    while (estado !== REQUEST && estado !== STOP) {
      Atomics.wait(ctrl, 0, estado);
      estado = Atomics.load(ctrl, 0);
    }
    if (estado === STOP) break;

    const longitud = Atomics.load(ctrl, 2);
    let solicitud;
    try {
      solicitud = JSON.parse(decoder.decode(buf.subarray(0, longitud)));
    } catch (err) {
      publicar({ ok: false, error: `Solicitud inválida: ${err.message}` }, ERROR);
      continue;
    }

    try {
      if (solicitud.tipo === "exec") {
        await pool.query(solicitud.sql);
        publicar({ ok: true, rows: [], rowCount: 0 }, OK);
      } else {
        const resultado = await pool.query(solicitud.sql, solicitud.parametros || []);
        publicar({ ok: true, rows: resultado.rows, rowCount: resultado.rowCount }, OK);
      }
    } catch (err) {
      publicar({
        ok: false,
        error: err.message,
        code: err.code,
        detail: err.detail || null,
      }, ERROR);
    }
  }
  await pool.end();
}

main().catch((err) => {
  publicar({ ok: false, error: err.message }, ERROR);
});
