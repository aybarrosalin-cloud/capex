// Servidor del Sistema de Datos y Trazabilidad de FUNCAPEX.
import express from "express";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { db, audit } from "./src/db.js";
import { COOKIE, login, logout, userFromRequest, requireAuth, puede, publicUser, ROLES } from "./src/auth.js";
import { informeCompleto, datosParaExportar, opcionesExportar, CORTE } from "./src/informes.js";
import { diccionarioV1, decisionesEstrategicas } from "./src/entregable.js";
import { construirGrafo, construirSeguimiento, opcionesGrafo } from "./src/trazabilidad.js";
import { contexto, buscar, preguntar, proyectoDossier, esDelERP, RESPUESTA_FUERA_DE_ERP } from "./src/agente.js";
import { estadoGemini, responderConGemini } from "./src/gemini.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, "public");
const PORT = Number(process.env.PORT || 3000);

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

// En HTTPS (hosting) la cookie viaja con Secure; en local se omite para que
// siga funcionando por http://127.0.0.1.
function cookieSegura(req) {
  return req.secure || req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
}

// ---------------------------------------------------------------- sesión
app.post("/api/login", (req, res) => {
  const { email, password } = req.body || {};
  const result = login(email, password);
  if (!result) return res.status(401).json({ error: "Correo o contraseña incorrectos." });
  res.setHeader("Set-Cookie", `${COOKIE}=${result.token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${8 * 3600}${cookieSegura(req)}`);
  res.json({ user: result.user, permisos: permisosDe(result.user.rol) });
});

app.post("/api/logout", (req, res) => {
  const user = userFromRequest(req);
  logout(user?.token);
  if (user) audit(user, "cierre_sesion", "usuario", user.id);
  res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${cookieSegura(req)}`);
  res.json({ ok: true });
});

app.get("/api/me", (req, res) => {
  const user = userFromRequest(req);
  if (!user) return res.status(401).json({ error: "Sin sesión" });
  res.json({ user: publicUser(user), permisos: permisosDe(user.rol) });
});

function permisosDe(rol) {
  return {
    editar_campo: puede(rol, "editar_campo"),
    verificar_campo: puede(rol, "verificar_campo"),
    crear_proyecto: puede(rol, "crear_proyecto"),
    resolver_hallazgo: puede(rol, "resolver_hallazgo"),
    gestionar_usuarios: puede(rol, "gestionar_usuarios"),
    ver_auditoria: puede(rol, "ver_auditoria"),
  };
}

// ---------------------------------------------------------------- resumen
const CAMPOS_TOTAL = db.prepare("SELECT COUNT(*) c FROM campos_ficha").get().c;
const PROYECTOS_TOTAL = db.prepare("SELECT COUNT(*) c FROM proyectos").get().c;

app.get("/api/resumen", requireAuth(), (req, res) => {
  const cobertura = db.prepare(`
    WITH ficha AS (
      SELECT p.n_o, d.id AS campo,
             COALESCE(c.confianza, 'Sin dato') AS confianza,
             COALESCE(c.valor, '') AS valor
      FROM proyectos p
      CROSS JOIN diccionario d
      LEFT JOIN campos_ficha c ON c.n_o = p.n_o AND c.campo = d.id
    )
    SELECT SUM(CASE WHEN confianza = 'Verificado' AND trim(valor) <> '' THEN 1 ELSE 0 END) ver,
           SUM(CASE WHEN confianza = 'Estimado' AND trim(valor) <> '' THEN 1 ELSE 0 END) est,
           SUM(CASE WHEN confianza NOT IN ('Verificado', 'Estimado') OR trim(valor) = '' THEN 1 ELSE 0 END) sin,
           COUNT(*) total
    FROM ficha`).get();

  res.json({
    proyectos: PROYECTOS_TOTAL,
    datos: db.prepare("SELECT COUNT(*) c FROM datos").get().c,
    fuentes: db.prepare("SELECT COUNT(*) c FROM fuentes").get().c,
    campos: cobertura.total,
    verificados: cobertura.ver,
    estimados: cobertura.est,
    sinDato: cobertura.sin,
    pctLleno: Math.round(((cobertura.ver + cobertura.est) / cobertura.total) * 100),
    pctVerificado: Math.round((cobertura.ver / cobertura.total) * 100),
    vaciosAbiertos: db.prepare("SELECT COUNT(*) c FROM vacios WHERE estado = 'Abierto'").get().c,
    discrepanciasAbiertas: db.prepare("SELECT COUNT(*) c FROM discrepancias WHERE estado = 'Abierta'").get().c,
    ultimos: db.prepare("SELECT usuario, accion, entidad, entidad_id, detalle, fecha FROM auditoria ORDER BY id DESC LIMIT 8").all(),
  });
});

// ---------------------------------------------------------------- cartera
app.get("/api/proyectos", requireAuth(), (req, res) => {
  const q = String(req.query.q || "").toLowerCase();
  const estado = String(req.query.estado || "");
  const tanda = String(req.query.tanda || "");
  const linea = String(req.query.linea || "");

  const cobertura = Object.fromEntries(db.prepare(`
    WITH ficha AS (
      SELECT p.n_o, d.id AS campo,
             COALESCE(c.confianza, 'Sin dato') AS confianza,
             COALESCE(c.valor, '') AS valor
      FROM proyectos p
      CROSS JOIN diccionario d
      LEFT JOIN campos_ficha c ON c.n_o = p.n_o AND c.campo = d.id
    )
    SELECT n_o,
      COUNT(*) total,
      SUM(CASE WHEN confianza = 'Verificado' AND trim(valor) <> '' THEN 1 ELSE 0 END) ver,
      SUM(CASE WHEN confianza = 'Estimado' AND trim(valor) <> '' THEN 1 ELSE 0 END) est,
      SUM(CASE WHEN confianza NOT IN ('Verificado', 'Estimado') OR trim(valor) = '' THEN 1 ELSE 0 END) sin
    FROM ficha GROUP BY n_o`).all().map((r) => [r.n_o, r]));

  const rows = db.prepare("SELECT * FROM proyectos ORDER BY CAST(n_o AS INTEGER)").all()
    .filter((p) => !q || `${p.nombre_del_proyecto} ${p.codigo_del_proyecto} ${p.otros_nombres}`.toLowerCase().includes(q))
    .filter((p) => !estado || String(p.estado).toLowerCase().includes(estado.toLowerCase()))
    .filter((p) => !tanda || String(p.tanda) === tanda)
    .filter((p) => !linea || p.linea === linea)
    .map((p) => {
      const c = cobertura[p.n_o] || { total: 0, ver: 0, est: 0, sin: 0 };
      return {
        n_o: p.n_o,
        codigo: p.codigo_del_proyecto,
        nombre: p.nombre_del_proyecto,
        linea: p.linea,
        estado: p.estado,
        tipo: p.tipo_de_proyecto,
        dueno: p.preguntar_a_dueno_de_datos,
        financiador: p.financiador_o_patrocinador,
        cobertura: { total: c.total, verificados: c.ver, estimados: c.est, sinDato: c.sin, pct: c.total ? Math.round(((c.ver + c.est) / c.total) * 100) : 0 },
      };
    });

  res.json({ total: rows.length, proyectos: rows });
});

app.get("/api/proyectos/:codigo", requireAuth(), (req, res) => {
  const p = db.prepare("SELECT * FROM proyectos WHERE codigo_del_proyecto = ?").get(req.params.codigo);
  if (!p) return res.status(404).json({ error: "Proyecto no encontrado" });

  const guardados = db.prepare("SELECT * FROM campos_ficha WHERE n_o = ? ORDER BY campo").all(p.n_o);
  const porCampo = new Map(guardados.map((c) => [c.campo, c]));
  // La ficha siempre muestra los 22 campos F01–F22; si no hay fila, queda «Sin dato».
  const definiciones = db.prepare("SELECT id, campo, obligatorio, responsable, tipo, valores_validos FROM diccionario ORDER BY id").all();
  const campos = definiciones.map((d) => {
    const g = porCampo.get(d.id);
    return {
      campo: d.id,
      nombre_del_campo: d.campo,
      obligatorio: d.obligatorio,
      responsable: d.responsable,
      tipo: d.tipo,
      valores_validos: d.valores_validos,
      valor: g?.valor ?? "",
      fuente: g?.fuente ?? "",
      ruta: g?.ruta ?? "",
      confianza: g?.confianza ?? "Sin dato",
      nota: g?.nota ?? "Sin dato: pregunta al responsable del campo.",
      editado_por: g?.editado_por ?? null,
      editado_en: g?.editado_en ?? null,
    };
  });

  const auxiliares = [
    { id: "A01", campo: "Componentes", valor: p.componentes || "" },
    { id: "A02", campo: "Otros nombres o siglas", valor: p.otros_nombres || "" },
    { id: "A03", campo: "Modalidad", valor: p.modalidad || "" },
    { id: "A04", campo: "Dueño de datos", valor: p.preguntar_a_dueno_de_datos || "" },
    { id: "A05", campo: "Incluye menores", valor: p.incluye_menores || "Sin dato" },
  ];

  const datos = db.prepare("SELECT * FROM datos WHERE n_o = ? ORDER BY componente, dato").all(p.n_o);
  const vacios = db.prepare("SELECT * FROM vacios WHERE n_o = ? ORDER BY CASE prioridad WHEN 'Alta' THEN 0 WHEN 'Media' THEN 1 ELSE 2 END, id").all(p.n_o);
  const discrepancias = db.prepare("SELECT * FROM discrepancias WHERE n_o = ? ORDER BY id").all(p.n_o);
  const fuentes = db.prepare("SELECT * FROM fuentes").all()
    .filter((f) => String(f.n_o_proyectos || "").split(/[^\d]+/).filter(Boolean).map(Number).includes(Number(p.n_o)));
  const ver = campos.filter((c) => c.confianza === "Verificado").length;
  const est = campos.filter((c) => c.confianza === "Estimado").length;
  const total = campos.length;

  res.json({
    proyecto: p,
    campos,
    auxiliares,
    datos,
    vacios,
    discrepancias,
    fuentes,
    cobertura: { total, verificados: ver, estimados: est, sinDato: total - ver - est, pct: total ? Math.round(((ver + est) / total) * 100) : 0, pctVerificado: total ? Math.round((ver / total) * 100) : 0 },
    auditoria: db.prepare("SELECT * FROM auditoria WHERE entidad = 'campo' AND entidad_id LIKE ? ORDER BY id DESC LIMIT 12").all(`${p.n_o}:%`),
  });
});

// ---------------------------------------------------------------- edición de campos
const CONFIANZAS = ["Verificado", "Estimado", "Sin dato"];

app.patch("/api/proyectos/:codigo/campos/:campo", requireAuth("editar_campo"), (req, res) => {
  const p = db.prepare("SELECT * FROM proyectos WHERE codigo_del_proyecto = ?").get(req.params.codigo);
  if (!p) return res.status(404).json({ error: "Proyecto no encontrado" });

  const definicion = db.prepare("SELECT * FROM diccionario WHERE id = ?").get(req.params.campo);
  if (!definicion) return res.status(404).json({ error: "Campo no encontrado" });
  const previo = db.prepare("SELECT * FROM campos_ficha WHERE n_o = ? AND campo = ?").get(p.n_o, req.params.campo);

  const { valor = "", fuente = "", confianza = "Sin dato", nota = "" } = req.body || {};
  if (!CONFIANZAS.includes(confianza)) return res.status(400).json({ error: "Confianza inválida." });
  if (confianza === "Verificado" && !puede(req.user.rol, "verificar_campo")) {
    return res.status(403).json({ error: "Tu rol no puede hacer esto", detalle: "Solo Administrador y Editor pueden marcar un dato como Verificado." });
  }

  db.prepare(`INSERT INTO campos_ficha (n_o, proyecto, campo, nombre_del_campo, valor, fuente, ruta, confianza, nota, editado_por, editado_en)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(n_o, campo) DO UPDATE SET
      valor = excluded.valor, fuente = excluded.fuente, confianza = excluded.confianza,
      nota = excluded.nota, editado_por = excluded.editado_por, editado_en = excluded.editado_en`)
    .run(p.n_o, p.nombre_del_proyecto, req.params.campo, definicion.campo, valor, fuente,
      previo?.ruta || "", confianza, nota, req.user.nombre, new Date().toISOString());

  audit(req.user, "editar_campo", "campo", `${p.n_o}:${req.params.campo}`,
    `${previo?.valor || "—"} → ${valor || "—"} (${confianza})`);

  res.json({ ok: true, campo: db.prepare("SELECT * FROM campos_ficha WHERE n_o = ? AND campo = ?").get(p.n_o, req.params.campo) });
});

// ---------------------------------------------------------------- nuevo proyecto
function siguienteCodigo(linea, anio) {
  const prefijo = linea === "EduCapex" ? "EDU" : linea === "Capex Eventos" ? "EVT" : "PRY";
  const rows = db.prepare("SELECT codigo_del_proyecto FROM proyectos WHERE codigo_del_proyecto LIKE ?").all(`${prefijo}-${anio}-%`);
  const max = rows.reduce((m, r) => Math.max(m, Number(r.codigo_del_proyecto.split("-")[2]) || 0), 0);
  return `${prefijo}-${anio}-${String(max + 1).padStart(3, "0")}`;
}

app.post("/api/proyectos", requireAuth("crear_proyecto"), (req, res) => {
  const b = req.body || {};
  const nombre = String(b.nombre || "").trim();
  if (nombre.length < 5) return res.status(400).json({ error: "El nombre del proyecto es obligatorio." });

  const anio = Number(b.anio_inicio) || new Date().getFullYear();
  const linea = b.linea || "Capex Proyectos";
  const codigo = siguienteCodigo(linea, anio);
  const n_o = String(db.prepare("SELECT COUNT(*) c FROM proyectos").get().c + 1).padStart(2, "0");

  db.prepare(`INSERT INTO proyectos (n_o, codigo_del_proyecto, nombre_del_proyecto, linea, tipo_de_proyecto, estado,
      fecha_de_inicio, financiador_o_patrocinador, responsable_en_capex, poblacion_objetivo, territorio_o_sede,
      linea_del_pe_2026_2027, preguntar_a_dueno_de_datos, resumen_al_corte, otros_nombres, modalidad, incluye_menores, tanda, creado_en)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(n_o, codigo, nombre, linea, b.tipo || "Proyecto", "Propuesta", String(anio), b.financiador || "",
      b.responsable || "", b.poblacion || "", b.territorio || "", b.linea_pe || "", b.dueno || req.user.nombre,
      b.resumen || "", b.otros_nombres || "", b.modalidad || "", b.incluye_menores || "Sin dato", 2, new Date().toISOString());

  // Ficha mínima en blanco: nunca queda vacía, queda «Sin dato».
  const camposBase = db.prepare("SELECT id AS campo, campo AS nombre_del_campo FROM diccionario ORDER BY id").all();
  const insert = db.prepare("INSERT INTO campos_ficha (n_o, proyecto, campo, nombre_del_campo, valor, fuente, ruta, confianza, nota) VALUES (?,?,?,?,?,?,?,?,?)");
  for (const c of camposBase) {
    insert.run(n_o, nombre, c.campo, c.nombre_del_campo, "", "", "", "Sin dato", "Proyecto nuevo: pendiente de completar.");
  }
  db.prepare("UPDATE campos_ficha SET valor = ?, confianza = 'Estimado' WHERE n_o = ? AND campo = 'F01'").run(codigo, n_o);
  db.prepare("UPDATE campos_ficha SET valor = ?, confianza = 'Estimado' WHERE n_o = ? AND campo = 'F02'").run(nombre, n_o);

  audit(req.user, "crear_proyecto", "proyecto", codigo, nombre);
  res.status(201).json({ ok: true, codigo, n_o });
});

// ---------------------------------------------------------------- indicadores
app.get("/api/indicadores", requireAuth(), (req, res) => {
  res.json({ indicadores: db.prepare("SELECT * FROM indicadores ORDER BY tanda, id").all() });
});

// ---------------------------------------------------------------- validación
app.get("/api/validacion", requireAuth(), (req, res) => {
  res.json({
    vacios: db.prepare(`SELECT v.*, p.codigo_del_proyecto FROM vacios v
      LEFT JOIN proyectos p ON p.n_o = v.n_o ORDER BY CASE v.prioridad WHEN 'Alta' THEN 0 WHEN 'Media' THEN 1 ELSE 2 END, CAST(v.n_o AS INTEGER), v.id`).all(),
    discrepancias: db.prepare(`SELECT d.*, p.codigo_del_proyecto FROM discrepancias d
      LEFT JOIN proyectos p ON p.n_o = d.n_o ORDER BY CAST(d.n_o AS INTEGER), d.id`).all(),
  });
});

app.patch("/api/validacion/vacios/:id", requireAuth("resolver_hallazgo"), (req, res) => {
  const estado = req.body?.estado === "Resuelto" ? "Resuelto" : "Abierto";
  db.prepare("UPDATE vacios SET estado = ?, resuelto_por = ?, resuelto_en = ? WHERE id = ?")
    .run(estado, req.user.nombre, new Date().toISOString(), Number(req.params.id));
  audit(req.user, "resolver_vacio", "vacio", req.params.id, estado);
  res.json({ ok: true });
});

app.patch("/api/validacion/discrepancias/:id", requireAuth("resolver_hallazgo"), (req, res) => {
  const estado = req.body?.estado === "Resuelta" ? "Resuelta" : "Abierta";
  db.prepare("UPDATE discrepancias SET estado = ?, resuelto_por = ?, resuelto_en = ? WHERE id = ?")
    .run(estado, req.user.nombre, new Date().toISOString(), Number(req.params.id));
  audit(req.user, "resolver_discrepancia", "discrepancia", req.params.id, estado);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- administración
app.get("/api/diccionario", requireAuth(), (req, res) => {
  res.json({
    // Diccionario v1 del entregable: 27 campos F01–F27, con sus 14 columnas.
    campos: diccionarioV1(),
    camposBase: db.prepare("SELECT * FROM diccionario ORDER BY id").all(),
    auxiliares: db.prepare("SELECT * FROM auxiliares ORDER BY id").all(),
    origen: "2026-11-12 Entrega Sprint 2 Pasante A v3.xlsx · hoja 2 Diccionario v1",
  });
});

app.get("/api/estrategia", requireAuth(), (req, res) => {
  res.json(decisionesEstrategicas());
});

app.get("/api/usuarios", requireAuth("gestionar_usuarios"), (req, res) => {
  res.json({ usuarios: db.prepare("SELECT id, email, nombre, rol, activo, creado_en FROM usuarios ORDER BY id").all() });
});

app.post("/api/usuarios", requireAuth("gestionar_usuarios"), async (req, res) => {
  const { email, nombre, rol, password } = req.body || {};
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email || ""))) return res.status(400).json({ error: "Correo inválido." });
  if (!ROLES.includes(rol)) return res.status(400).json({ error: "Rol inválido." });
  if (String(password || "").length < 8) return res.status(400).json({ error: "La contraseña debe tener al menos 8 caracteres." });

  const { hashPassword } = await import("./src/db.js");
  const { salt, hash } = hashPassword(String(password));
  try {
    db.prepare("INSERT INTO usuarios (email, nombre, rol, password_hash, salt, creado_en) VALUES (?,?,?,?,?,?)")
      .run(String(email).trim(), String(nombre || "").trim() || String(email), rol, hash, salt, new Date().toISOString());
  } catch {
    return res.status(409).json({ error: "Ese correo ya existe." });
  }
  audit(req.user, "crear_usuario", "usuario", email, rol);
  res.status(201).json({ ok: true });
});

app.patch("/api/usuarios/:id", requireAuth("gestionar_usuarios"), (req, res) => {
  const { rol, activo } = req.body || {};
  if (rol && !ROLES.includes(rol)) return res.status(400).json({ error: "Rol inválido." });
  const user = db.prepare("SELECT * FROM usuarios WHERE id = ?").get(Number(req.params.id));
  if (!user) return res.status(404).json({ error: "Usuario no encontrado" });
  if (user.id === req.user.id && activo === 0) return res.status(400).json({ error: "No puedes desactivar tu propio usuario." });
  db.prepare("UPDATE usuarios SET rol = ?, activo = ? WHERE id = ?")
    .run(rol || user.rol, activo === undefined ? user.activo : Number(activo) ? 1 : 0, user.id);
  audit(req.user, "cambiar_usuario", "usuario", user.email, `${user.rol} → ${rol || user.rol}`);
  res.json({ ok: true });
});

app.get("/api/auditoria", requireAuth("ver_auditoria"), (req, res) => {
  res.json({ auditoria: db.prepare("SELECT * FROM auditoria ORDER BY id DESC LIMIT 300").all() });
});

// ---------------------------------------------------------------- trazabilidad
app.get("/api/trazabilidad", requireAuth(), (req, res) => {
  res.json(construirGrafo({
    proyecto: req.query.proyecto,
    responsable: req.query.responsable,
    categoria: req.query.categoria,
    estado: req.query.estado,
    q: req.query.q,
  }));
});

app.get("/api/trazabilidad/opciones", requireAuth(), (req, res) => {
  res.json(opcionesGrafo());
});

app.get("/api/seguimiento", requireAuth(), (req, res) => {
  const datos = construirSeguimiento({
    proyecto: req.query.proyecto,
    responsable: req.query.responsable,
    estado: req.query.estado,
    q: req.query.q,
    limite: req.query.limite,
  });
  const auditoriaPermitida = puede(req.user.rol, "ver_auditoria");
  res.json({
    ...datos,
    auditoriaPermitida,
    eventos: auditoriaPermitida ? datos.eventos : datos.eventos.filter((e) => e.tipo !== "Modificación"),
    conteo: auditoriaPermitida ? datos.conteo : {
      ...datos.conteo,
      total: datos.eventos.filter((e) => e.tipo !== "Modificación").length,
    },
  });
});

// ---------------------------------------------------------------- informes
app.get("/api/informes", requireAuth(), (req, res) => {
  res.json(informeCompleto());
});

app.get("/api/informes/opciones", requireAuth(), (req, res) => {
  res.json(opcionesExportar());
});

function rutaPython() {
  const configurado = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
  if (!configurado.includes("/") && !configurado.includes("\\")) return configurado;
  return path.isAbsolute(configurado) ? configurado : path.join(__dirname, configurado);
}
const PYTHON = rutaPython();
let promesaDependencias = null;

function ejecutarPython(args, opciones = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      PYTHON,
      args,
      { cwd: __dirname, windowsHide: true, maxBuffer: 32 * 1024 * 1024, ...opciones },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(String(stderr || stdout || err.message).trim()));
        resolve(stdout);
      }
    );
  });
}

function asegurarDependenciasPython() {
  if (!promesaDependencias) {
    const requerimientos = path.join(__dirname, "requirements.txt");
    promesaDependencias = (async () => {
      const variantes = [
        ["-m", "pip", "install", "-r", requerimientos],
        ["-m", "pip", "install", "--break-system-packages", "-r", requerimientos],
      ];
      let ultimoError = null;
      for (const args of variantes) {
        try {
          await ejecutarPython(args, { timeout: 180000 });
          return;
        } catch (err) {
          ultimoError = err;
          if (!/externally-managed-environment/i.test(err.message)) break;
        }
      }
      throw ultimoError;
    })().catch((err) => {
      promesaDependencias = null;
      throw err;
    });
  }
  return promesaDependencias;
}

function generarArchivo(script, payload, extension, reintentar = true) {
  return new Promise((resolve, reject) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "capex-informe-"));
    const jsonPath = path.join(dir, "datos.json");
    const outPath = path.join(dir, `informe.${extension}`);
    fs.writeFileSync(jsonPath, JSON.stringify(payload), "utf8");
    execFile(
      PYTHON,
      [path.join(__dirname, "scripts", script), jsonPath, outPath],
      { cwd: __dirname, windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const salida = String(stderr || stdout || err?.message || "").trim();
        if (err && reintentar && /No module named|ModuleNotFoundError/i.test(salida)) {
          fs.rmSync(dir, { recursive: true, force: true });
          return asegurarDependenciasPython()
            .then(() => generarArchivo(script, payload, extension, false))
            .then(resolve)
            .catch((e) => reject(new Error(`${salida}\nNo se pudieron instalar las librerías: ${e.message}`)));
        }
        if (err) {
          fs.rmSync(dir, { recursive: true, force: true });
          return reject(new Error(salida));
        }
        resolve({ dir, outPath });
      }
    );
  });
}

function descargarArchivo(res, archivo, nombre) {
  res.download(archivo.outPath, nombre, () => {
    fs.rmSync(archivo.dir, { recursive: true, force: true });
  });
}

const hoy = () => new Date().toISOString().slice(0, 10);

function opcionesDeExportacion(req) {
  const seccionesRaw = String(req.query.secciones || "");
  const secciones = seccionesRaw
    ? seccionesRaw.split(",").map((s) => s.trim()).filter(Boolean)
    : undefined;
  return {
    proyecto: String(req.query.proyecto || "").trim(),
    periodo: String(req.query.periodo || "").trim(),
    secciones,
  };
}

function nombreExportado(extension, opciones) {
  const base = opciones.proyecto ? `Informe-${opciones.proyecto}` : "Trazabilidad-FUNCAPEX";
  const periodo = opciones.periodo ? `-${opciones.periodo.replace(/[^\w-]+/g, "_")}` : "";
  return `${base}${periodo}-${hoy()}.${extension}`;
}

app.get("/api/informes/excel", requireAuth(), async (req, res) => {
  try {
    const opciones = opcionesDeExportacion(req);
    const archivo = await generarArchivo("exportar_excel.py", datosParaExportar(opciones), "xlsx");
    descargarArchivo(res, archivo, nombreExportado("xlsx", opciones));
  } catch (err) {
    console.error("Excel:", err.message);
    res.status(500).json({ error: "No se pudo generar el Excel.", detalle: err.message });
  }
});

app.get("/api/informes/powerpoint", requireAuth(), async (req, res) => {
  try {
    const opciones = opcionesDeExportacion(req);
    const archivo = await generarArchivo("exportar_pptx.py", datosParaExportar(opciones), "pptx");
    descargarArchivo(res, archivo, nombreExportado("pptx", opciones));
  } catch (err) {
    console.error("PowerPoint:", err.message);
    res.status(500).json({ error: "No se pudo generar el PowerPoint.", detalle: err.message });
  }
});

// Vista previa del contenido elegido, sin generar el archivo.
app.get("/api/informes/vista-previa", requireAuth(), (req, res) => {
  const d = datosParaExportar(opcionesDeExportacion(req));
  res.json({
    titulo: d.titulo,
    alcance: d.alcance,
    kpis: d.kpis,
    secciones: d.secciones.map((s) => ({ id: s.id, titulo: s.titulo, desc: s.descripcion, filas: (s.items || []).length })),
    resumen: d.resumen,
  });
});

// ---------------------------------------------------------------- API para agentes de IA
app.get("/api/agente/contexto", requireAuth(), (req, res) => {
  res.json(contexto());
});

app.get("/api/agente/esquema", requireAuth(), (req, res) => {
  const c = contexto();
  res.json({ sistema: c.sistema, corte: c.corte, politicas: c.politicas, esquema: c.esquema, endpoints: c.endpoints });
});

app.get("/api/agente/buscar", requireAuth(), (req, res) => {
  const q = String(req.query.q || "").slice(0, 200);
  res.json(buscar(q));
});

app.get("/api/agente/proyecto/:codigo", requireAuth(), (req, res) => {
  const r = proyectoDossier(req.params.codigo);
  if (!r) return res.status(404).json({ error: "Proyecto no encontrado" });
  res.json(r);
});

app.get("/api/agente/estado", requireAuth(), (req, res) => {
  res.json(estadoGemini());
});

app.post("/api/agente/preguntar", requireAuth(), async (req, res) => {
  const pregunta = String(req.body?.pregunta || "").slice(0, 600);
  const local = preguntar(pregunta, req.user);
  const base = { pregunta, corte: CORTE, ...local, proveedor: "local" };

  // Alcance estricto: temas ajenos al ERP no se redactan con Gemini.
  if (!esDelERP(pregunta)) {
    return res.json({
      ...base,
      intencion: "fuera_de_erp",
      respuesta: RESPUESTA_FUERA_DE_ERP,
      sugerencias: [
        "¿Cuántos proyectos hay?",
        "¿Cuál es la cobertura de la ficha?",
        "¿Qué vacíos hay y a quién preguntar?",
      ],
    });
  }

  // Los permisos y los datos los decide siempre el motor local. Gemini no se
  // llama cuando hay un rechazo por rol ni cuando no hay texto que reescribir.
  if (!estadoGemini().habilitado || local.intencion === "vacia" ||
      String(local.respuesta || "").includes("Tu rol no puede hacer esto")) {
    return res.json(base);
  }

  try {
    const redaccion = await responderConGemini({ pregunta, local: { ...local, corte: CORTE }, user: req.user });
    res.json({ ...base, ...redaccion });
  } catch (err) {
    // No exponemos el detalle del proveedor al navegador; se registra en el servidor.
    console.error("Gemini no disponible, se usa el asistente local:", err.message);
    res.json(base);
  }
});

// ---------------------------------------------------------------- estáticos
app.get("/", (req, res) => {
  const user = userFromRequest(req);
  if (!user) return res.redirect("/login.html");
  res.sendFile(path.join(PUBLIC, "index.html"));
});

// Sin caché en los archivos de la interfaz: así los cambios de CSS/JS se ven
// en la siguiente recarga sin obligar al usuario a limpiar la caché a mano.
app.use(express.static(PUBLIC, {
  index: false,
  setHeaders(res) { res.setHeader("Cache-Control", "no-cache"); },
}));

app.use("/api", (req, res) => res.status(404).json({ error: "Ruta no encontrada" }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Error interno del servidor" });
});

app.listen(PORT, process.env.HOST || "0.0.0.0", () => {
  console.log(`\n  Trazabilidad FUNCAPEX`);
  console.log(`  http://localhost:${PORT}\n`);
});
