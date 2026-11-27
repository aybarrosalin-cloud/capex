// Adaptador PostgreSQL con API síncrona compatible con el código existente.
// Las consultas se ejecutan en un worker thread; el hilo principal espera con Atomics.
import { Worker } from "node:worker_threads";
import { loadEnv } from "./env.js";

loadEnv();

if (!process.env.DATABASE_URL && !process.env.PGHOST) {
  throw new Error("Falta la configuración de Neon/PostgreSQL. Revisa el archivo .env (DATABASE_URL o PGHOST).");
}

const CONTROL = new SharedArrayBuffer(4 * Int32Array.BYTES_PER_ELEMENT);
const DATOS = new SharedArrayBuffer(32 * 1024 * 1024);
const ctrl = new Int32Array(CONTROL);
const buf = new Uint8Array(DATOS);
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const REQUEST = 1;
const OK = 2;
const ERROR = 3;
const READY = 4;
const STOP = 99;

const worker = new Worker(new URL("./pg-worker.mjs", import.meta.url), {
  workerData: { ctrl: CONTROL, data: DATOS },
});
worker.unref();

function publicarErrorLocal(error) {
  const bytes = encoder.encode(JSON.stringify({ ok: false, error: error?.message || String(error) }));
  if (bytes.length <= buf.length) {
    buf.set(bytes, 0);
    Atomics.store(ctrl, 2, bytes.length);
  }
  Atomics.store(ctrl, 0, ERROR);
  Atomics.notify(ctrl, 0);
}
worker.on("error", publicarErrorLocal);
worker.on("exit", (codigo) => {
  if (codigo !== 0) publicarErrorLocal(new Error(`El worker de PostgreSQL terminó con código ${codigo}`));
});

function esperar(estados, timeoutMs = 60000) {
  const fin = Date.now() + timeoutMs;
  while (true) {
    const actual = Atomics.load(ctrl, 0);
    if (estados.includes(actual)) return actual;
    if (Date.now() >= fin) throw new Error("Tiempo de espera agotado al consultar Neon/PostgreSQL.");
    Atomics.wait(ctrl, 0, actual, 50);
  }
}

const estadoInicial = esperar([READY, ERROR], 60000);
if (estadoInicial === ERROR) {
  const longitud = Atomics.load(ctrl, 2);
  const respuesta = JSON.parse(decoder.decode(buf.subarray(0, longitud)));
  throw new Error(respuesta.error || "No se pudo conectar a Neon/PostgreSQL.");
}

function llamada(tipo, sql, parametros = []) {
  const solicitud = JSON.stringify({
    tipo,
    sql,
    parametros: parametros.map((p) => p === undefined ? null : p),
  });
  const bytes = encoder.encode(solicitud);
  if (bytes.length > buf.length) throw new Error("La consulta es demasiado grande para el búfer de PostgreSQL.");

  buf.set(bytes, 0);
  Atomics.store(ctrl, 2, bytes.length);
  Atomics.store(ctrl, 0, REQUEST);
  Atomics.notify(ctrl, 0);

  const estado = esperar([OK, ERROR], 60000);
  const longitud = Atomics.load(ctrl, 2);
  const respuesta = JSON.parse(decoder.decode(buf.subarray(0, longitud)));

  Atomics.store(ctrl, 0, READY);
  Atomics.notify(ctrl, 0);

  if (estado === ERROR || !respuesta.ok) {
    const detalle = respuesta.detail ? ` · ${respuesta.detail}` : "";
    throw new Error((respuesta.error || "Error de PostgreSQL") + detalle);
  }
  return respuesta;
}

/** Convierte marcadores ? a $1, $2... respetando cadenas e identificadores citados. */
export function convertirMarcadores(sql) {
  let salida = "";
  let comilla = null;
  let n = 0;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (comilla) {
      salida += c;
      if (c === comilla) {
        if (sql[i + 1] === comilla) {
          salida += sql[i + 1];
          i++;
        } else {
          comilla = null;
        }
      }
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      comilla = c;
      salida += c;
      continue;
    }
    if (c === "?") {
      salida += `$${++n}`;
      continue;
    }
    salida += c;
  }
  return salida;
}

export const db = {
  exec(sql) {
    llamada("exec", sql);
  },
  prepare(sql) {
    const texto = convertirMarcadores(sql);
    return {
      all(...parametros) {
        return llamada("all", texto, parametros).rows;
      },
      get(...parametros) {
        return llamada("get", texto, parametros).rows[0];
      },
      run(...parametros) {
        const r = llamada("run", texto, parametros);
        return {
          changes: r.rowCount ?? 1,
          rowCount: r.rowCount ?? 1,
          lastInsertRowid: null,
        };
      },
    };
  },
};

export function cerrarDb() {
  try {
    Atomics.store(ctrl, 0, STOP);
    Atomics.notify(ctrl, 0);
  } catch { /* ya detenido */ }
}
