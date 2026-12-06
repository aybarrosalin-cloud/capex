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
app.use(express.json({ limit: "8mb" }));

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

function validarProyecto(b, existentes = []) {
  const nombre = String(b?.nombre || "").trim();
  const anio = Number(b?.anio_inicio) || new Date().getFullYear();
  const linea = b?.linea || "Capex Proyectos";
  const avisos = [];
  if (nombre.length < 5) avisos.push("El nombre debe tener al menos 5 caracteres.");
  if (!b?.financiador || !String(b.financiador).trim()) avisos.push("El financiador está sin dato; todo Capex debe tenerlo.");
  if (!b?.dueno || !String(b.dueno).trim()) avisos.push("El dueño de datos está sin dato.");
  if (!b?.anio_inicio) avisos.push("El año de inicio no viene declarado; se usará el año actual.");
  const nombreNormalizado = nombre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (existentes.some((x) => String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === nombreNormalizado)) avisos.push("Ya existe un proyecto con ese nombre.");
  return { nombre, anio, linea, avisos };
}

function crearProyecto(b, user) {
  const anio = Number(b.anio_inicio) || new Date().getFullYear();
  const linea = b.linea || "Capex Proyectos";
  const codigo = siguienteCodigo(linea, anio);
  const n_o = String(db.prepare("SELECT COUNT(*) c FROM proyectos").get().c + 1).padStart(2, "0");
  db.prepare(`INSERT INTO proyectos (n_o, codigo_del_proyecto, nombre_del_proyecto, linea, tipo_de_proyecto, estado,
      fecha_de_inicio, financiador_o_patrocinador, responsable_en_capex, poblacion_objetivo, territorio_o_sede,
      linea_del_pe_2026_2027, preguntar_a_dueno_de_datos, resumen_al_corte, otros_nombres, modalidad, incluye_menores, tanda, creado_en)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(n_o, codigo, b.nombre, linea, b.tipo || "Proyecto", "Propuesta", String(anio), b.financiador || "",
      b.responsable || "", b.poblacion || "", b.territorio || "", b.linea_pe || "", b.dueno || user.nombre,
      b.resumen || "", b.otros_nombres || "", b.modalidad || "", b.incluye_menores || "Sin dato", 2, new Date().toISOString());
  const camposBase = db.prepare("SELECT id AS campo, campo AS nombre_del_campo FROM diccionario ORDER BY id").all();
  const insert = db.prepare("INSERT INTO campos_ficha (n_o, proyecto, campo, nombre_del_campo, valor, fuente, ruta, confianza, nota) VALUES (?,?,?,?,?,?,?,?,?)");
  for (const c of camposBase) insert.run(n_o, b.nombre, c.campo, c.nombre_del_campo, "", "", "", "Sin dato", "Proyecto nuevo: pendiente de completar.");
  db.prepare("UPDATE campos_ficha SET valor = ?, confianza = 'Estimado' WHERE n_o = ? AND campo = 'F01'").run(codigo, n_o);
  db.prepare("UPDATE campos_ficha SET valor = ?, confianza = 'Estimado' WHERE n_o = ? AND campo = 'F02'").run(b.nombre, n_o);
  audit(user, "crear_proyecto", "proyecto", codigo, b.nombre);
  return { codigo, n_o };
}

function normalizarClave(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}
function detectarColumna(headers, opciones) {
  const norm = headers.map((h) => ({ raw: h, n: normalizarClave(h) }));
  for (const op of opciones) {
    const hit = norm.find((h) => h.n === op || h.n.includes(op));
    if (hit) return hit.raw;
  }
  // fallback tolerante: por tokens
  for (const op of opciones) {
    const tokens = op.split(" ").filter((t) => t.length >= 3);
    if (!tokens.length) continue;
    const hit = norm.find((h) => tokens.every((t) => h.n.includes(t)));
    if (hit) return hit.raw;
  }
  return null;
}
function parseCSVTexto(texto) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i], next = texto[i + 1];
    if (quoted) {
      if (c === '"' && next === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else {
      if (c === '"') quoted = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\t") { row.push(field); field = ""; }
      else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
      else if (c === "\r") { }
      else field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => String(v).trim() !== ""));
}
function filasAObjetos(rows) {
  if (!rows.length) return [];
  const headers = rows[0].map((h) => String(h || "").trim());
  return rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, String(r[i] ?? "").trim()])));
}
function extraerProyectosDeObjetos(objetos) {
  if (!objetos.length) return [];
  const headers = Object.keys(objetos[0]);
  const mapa = {
    nombre: detectarColumna(headers, ["nombre del proyecto", "nombre proyecto", "nombre", "proyecto", "project name", "titulo"]),
    linea: detectarColumna(headers, ["linea", "línea", "categoria", "categoría", "programa"]),
    anio_inicio: detectarColumna(headers, ["ano inicio", "año inicio", "anio inicio", "inicio", "ano", "año", "year"]),
    tipo: detectarColumna(headers, ["tipo de proyecto", "tipo", "clase"]),
    financiador: detectarColumna(headers, ["financiador o patrocinador", "financiador", "patrocinador", "empresa duena", "empresa dueña", "donante"]),
    dueno: detectarColumna(headers, ["dueno de datos", "dueño de datos", "dueno", "dueño", "responsable", "owner"]),
    territorio: detectarColumna(headers, ["territorio", "sede", "ubicacion", "ubicación"]),
    resumen: detectarColumna(headers, ["resumen", "descripcion", "descripción", "alcance", "objetivo"]),
    estado: detectarColumna(headers, ["estado"]),
    fecha_inicio: detectarColumna(headers, ["fecha de inicio", "fecha inicio"]),
    fecha_cierre: detectarColumna(headers, ["fecha de cierre", "fecha cierre"]),
  };
  return objetos.map((o) => ({
    nombre: o[mapa.nombre] || "",
    linea: o[mapa.linea] || "Capex Proyectos",
    anio_inicio: o[mapa.anio_inicio] || new Date().getFullYear(),
    tipo: o[mapa.tipo] || "Proyecto",
    financiador: o[mapa.financiador] || "",
    dueno: o[mapa.dueno] || "",
    territorio: o[mapa.territorio] || "",
    resumen: o[mapa.resumen] || "",
    estado: o[mapa.estado] || "",
    fecha_de_inicio: o[mapa.fecha_inicio] || "",
    fecha_de_cierre: o[mapa.fecha_cierre] || "",
    _origenCampos: headers.length,
  })).filter((p) => String(p.nombre).trim() || String(p.resumen).trim() || String(p.financiador).trim());
}
function extraerProyectosDeTextoLibre(texto) {
  const lineas = String(texto || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // formato "Nombre | linea | año | tipo | financiador | dueño | territorio | resumen"
  const conPipe = lineas.filter((l) => l.includes("|"));
  if (conPipe.length) {
    return conPipe.map((line) => {
      const [nombre, linea, anio_inicio, tipo, financiador, dueno, territorio, ...rest] = line.split("|").map((x) => x.trim());
      return { nombre: nombre || "", linea: linea || "Capex Proyectos", anio_inicio: anio_inicio || new Date().getFullYear(), tipo: tipo || "Proyecto", financiador: financiador || "", dueno: dueno || "", territorio: territorio || "", resumen: rest.join(" | ") };
    }).filter((p) => p.nombre && normalizarClave(p.nombre) !== "nombre");
  }
  // párrafos/listas: cada línea que parezca nombre de proyecto
  return lineas
    .filter((l) => !/^[-*#\d.\s]+$/.test(l) && l.length >= 3)
    .filter((l) => !/^(nombre|proyecto|linea|año|financiador|dueño|resumen)\s*[|,\t]/i.test(l))
    .map((l) => ({ nombre: l.replace(/^[-*\d.)\s]+/, "").trim(), linea: "Capex Proyectos", anio_inicio: new Date().getFullYear(), tipo: "Proyecto", financiador: "", dueno: "", territorio: "", resumen: "" }))
    .filter((p) => p.nombre.length >= 3);
}
function correrPython(args, timeout = 60000) {
  return new Promise((resolve, reject) => {
    execFile(process.env.PYTHON || "python", args, { cwd: __dirname, windowsHide: true, maxBuffer: 16 * 1024 * 1024, timeout }, (err, stdout, stderr) => {
      if (err) return reject(new Error(String(stderr || stdout || err.message).trim()));
      resolve(stdout);
    });
  });
}

async function parseArchivoImportado({ nombre, contenidoBase64, texto }) {
  const lower = String(nombre || "").toLowerCase();
  if (texto && String(texto).trim()) {
    const t = String(texto).trim();
    const primera = t.split(/\r?\n/)[0] || "";
    if (primera.includes(",") || primera.includes("\t") || primera.includes(";")) {
      const sep = primera.includes("\t") ? "\t" : ",";
      const rows = parseCSVTexto(t.replace(/;/g, sep === "\t" ? "\t" : ","));
      if (rows.length > 1) return { proyectos: extraerProyectosDeObjetos(filasAObjetos(rows)), formato: "csv" };
    }
    return { proyectos: extraerProyectosDeTextoLibre(t), formato: "texto" };
  }
  if (!contenidoBase64) return { proyectos: [], formato: "desconocido" };
  const buf = Buffer.from(contenidoBase64, "base64");
  if (lower.endsWith(".csv") || lower.endsWith(".tsv") || lower.endsWith(".txt")) {
    const t = buf.toString("utf8");
    const sep = lower.endsWith(".tsv") ? "\t" : ",";
    const rows = parseCSVTexto(t.replace(/;/g, sep));
    if (rows.length > 1) return { proyectos: extraerProyectosDeObjetos(filasAObjetos(rows)), formato: "csv" };
    return { proyectos: extraerProyectosDeTextoLibre(t), formato: "texto" };
  }
  if (lower.endsWith(".xlsx") || lower.endsWith(".xlsm")) {
    const tmp = path.join(os.tmpdir(), `capex-import-${Date.now()}.xlsx`);
    fs.writeFileSync(tmp, buf);
    try {
      const py = `
import json, sys, zipfile, re
from xml.etree import ElementTree as ET
ns = {'a':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
def col_letters(cell):
    m = re.match(r'([A-Z]+)', cell)
    return m.group(1) if m else 'A'
def col_index(letters):
    n = 0
    for c in letters:
        n = n*26 + (ord(c)-64)
    return n-1
with zipfile.ZipFile(sys.argv[1]) as z:
    names = z.namelist()
    shared = []
    if 'xl/sharedStrings.xml' in names:
        sst = ET.fromstring(z.read('xl/sharedStrings.xml'))
        for si in sst.findall('.//a:si', ns):
            texts = []
            for t in si.findall('.//a:t', ns):
                texts.append(t.text or '')
            shared.append(''.join(texts))
    sheet_name = 'xl/worksheets/sheet1.xml'
    if sheet_name not in names:
        # buscar primera hoja
        sheets = [n for n in names if n.startswith('xl/worksheets/sheet') and n.endswith('.xml')]
        sheet_name = sheets[0] if sheets else None
    rows = []
    if sheet_name:
        root = ET.fromstring(z.read(sheet_name))
        for row in root.findall('.//a:sheetData/a:row', ns):
            cells = {}
            max_col = -1
            for c in row.findall('a:c', ns):
                ref = c.attrib.get('r','A1')
                idx = col_index(col_letters(ref))
                max_col = max(max_col, idx)
                t = c.attrib.get('t')
                v = c.find('a:v', ns)
                is_el = c.find('a:is/a:t', ns)
                if t == 's' and v is not None:
                    val = shared[int(v.text)] if v.text is not None and int(v.text) < len(shared) else ''
                elif t == 'inlineStr' and is_el is not None:
                    val = is_el.text or ''
                elif v is not None:
                    val = v.text or ''
                else:
                    val = ''
                cells[idx] = str(val).strip()
            if max_col >= 0:
                rows.append([cells.get(i,'') for i in range(max_col+1)])
print(json.dumps(rows))
`;
      const out = await correrPython(["-c", py, tmp], 60000);
      const rows = JSON.parse(out || "[]");
      return { proyectos: extraerProyectosDeObjetos(filasAObjetos(rows)), formato: "xlsx" };
    } catch (err) {
      throw new Error("No se pudo leer el Excel. Prueba guardarlo como CSV o pega el texto.");
    } finally {
      try { fs.unlinkSync(tmp); } catch {}
    }
  }
  if (lower.endsWith(".docx")) {
    const tmp = path.join(os.tmpdir(), `capex-import-${Date.now()}.docx`);
    fs.writeFileSync(tmp, buf);
    try {
      const py = `
import json, sys, zipfile
from xml.etree import ElementTree as ET
with zipfile.ZipFile(sys.argv[1]) as z:
    xml = z.read('word/document.xml')
root = ET.fromstring(xml)
parts = []
for p in root.iter('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}p'):
    texts = [t.text or '' for t in p.iter('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t')]
    line = ''.join(texts).strip()
    if line: parts.append(line)
print(json.dumps(parts))
`;
      const out = await correrPython(["-c", py, tmp], 60000);
      const lineas = JSON.parse(out || "[]");
      return { proyectos: extraerProyectosDeTextoLibre(lineas.join("\n")), formato: "docx" };
    } catch (err) {
      throw new Error("No se pudo leer el documento Word. Prueba guardarlo como .docx o pega el texto.");
    } finally {
      try { fs.unlinkSync(tmp); } catch {}
    }
  }
  if (lower.endsWith(".doc")) {
    throw new Error("Los archivos .doc antiguos no se pueden leer directamente. Guarda el documento como .docx o pega el contenido.");
  }
  const t = buf.toString("utf8");
  return { proyectos: extraerProyectosDeTextoLibre(t), formato: "texto" };
}

app.get("/api/plantilla/proyectos", requireAuth(), (_req, res) => {
  const headers = ["Nombre del proyecto","Línea","Año de inicio","Tipo","Financiador / patrocinador","Dueño de datos","Territorio / sede","Resumen"];
  const ejemplo = ["Programa de ejemplo","Capex Proyectos","2026","Proyecto","Nombre del financiador","Nombre del responsable","Santo Domingo","Descripción breve del proyecto"];
  const escCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "\uFEFF" + [headers, ejemplo].map((r) => r.map(escCsv).join(",")).join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="plantilla-proyectos-capex.csv"');
  res.send(csv);
});

app.post("/api/proyectos/importar-preview", requireAuth("crear_proyecto"), async (req, res) => {
  try {
    const { nombre, contenidoBase64, texto } = req.body || {};
    const { proyectos, formato } = await parseArchivoImportado({ nombre, contenidoBase64, texto });
    const actuales = db.prepare("SELECT nombre_del_proyecto, codigo_del_proyecto, financiador_o_patrocinador, preguntar_a_dueno_de_datos FROM proyectos").all();
    const nombresActuales = actuales.map((p) => p.nombre_del_proyecto);
    const filas = [];
    const preguntas = [];
    for (let i = 0; i < proyectos.length; i++) {
      const b = proyectos[i];
      const v = validarProyecto(b, [...nombresActuales, ...filas.map((f) => f.nombre)]);
      const avisos = [...v.avisos];
      const preguntasFila = [];
      if (!String(b.financiador || "").trim()) preguntasFila.push("¿Quién es el financiador o patrocinador?");
      if (!String(b.dueno || "").trim()) preguntasFila.push("¿Quién será el dueño de datos responsable?");
      if (!String(b.tipo || "").trim() || b.tipo === "Proyecto") preguntasFila.push("¿El tipo de proyecto es correcto o debe ajustarse?");
      if (!String(b.territorio || "").trim()) preguntasFila.push("¿En qué territorio o sede se ejecutará?");
      if (!String(b.resumen || "").trim()) preguntasFila.push("¿Cuál es el resumen u objetivo inicial?");
      if (!/^(Capex Proyectos|EduCapex|Capex Eventos)$/i.test(String(b.linea || ""))) avisos.push(`La línea "${b.linea || "vacía"}" no coincide con las líneas conocidas; se usará Capex Proyectos.`);
      filas.push({
        fila: i + 1,
        nombre: v.nombre,
        codigoPrevisto: `${String(b.linea).toLowerCase().includes("edu") ? "EDU" : String(b.linea).toLowerCase().includes("evento") ? "EVT" : "PRY"}-${v.anio}-NNN`,
        linea: /^(Capex Proyectos|EduCapex|Capex Eventos)$/i.test(String(b.linea || "")) ? b.linea : "Capex Proyectos",
        anio_inicio: v.anio,
        tipo: b.tipo || "Proyecto",
        financiador: b.financiador || "",
        dueno: b.dueno || "",
        territorio: b.territorio || "",
        resumen: b.resumen || "",
        avisos,
        preguntas: preguntasFila,
      });
      preguntasFila.forEach((p) => preguntas.push({ fila: i + 1, proyecto: v.nombre || `Fila ${i + 1}`, pregunta: p }));
    }
    res.json({
      formato,
      total: filas.length,
      conAvisos: filas.filter((f) => f.avisos.length).length,
      conPreguntas: filas.filter((f) => f.preguntas.length).length,
      filas,
      preguntas: preguntas.slice(0, 40),
      camposDetectados: filas.length ? ["nombre", "linea", "anio_inicio", "tipo", "financiador", "dueno", "territorio", "resumen"] : [],
    });
  } catch (err) {
    res.status(400).json({ error: err?.message || "No se pudo leer el archivo." });
  }
});

app.post("/api/proyectos/preview", requireAuth("crear_proyecto"), (req, res) => {
  const actuales = db.prepare("SELECT nombre_del_proyecto FROM proyectos").all().map((p) => p.nombre_del_proyecto);
  const lista = Array.isArray(req.body?.proyectos) ? req.body.proyectos : [req.body || {}];
  const filas = lista.map((b, i) => {
    const v = validarProyecto(b, actuales);
    actuales.push(v.nombre);
    const preguntas = [];
    if (!String(b.financiador || "").trim()) preguntas.push("¿Quién es el financiador o patrocinador?");
    if (!String(b.dueno || "").trim()) preguntas.push("¿Quién será el dueño de datos responsable?");
    if (!String(b.resumen || "").trim()) preguntas.push("¿Cuál es el resumen u objetivo inicial?");
    return { fila: i + 1, nombre: v.nombre, codigoPrevisto: `${v.linea === "EduCapex" ? "EDU" : v.linea === "Capex Eventos" ? "EVT" : "PRY"}-${v.anio}-NNN`,
      linea: v.linea, anio_inicio: v.anio, tipo: b.tipo || "Proyecto", financiador: b.financiador || "Sin dato", dueno: b.dueno || "Sin dato", territorio: b.territorio || "", resumen: b.resumen || "", avisos: v.avisos, preguntas };
  });
  res.json({ filas, total: filas.length, conAvisos: filas.filter((f) => f.avisos.length).length, conPreguntas: filas.filter((f) => f.preguntas.length).length, preguntas: filas.flatMap((f) => f.preguntas.map((p) => ({ fila: f.fila, proyecto: f.nombre || `Fila ${f.fila}`, pregunta: p }))).slice(0, 40) });
});

app.post("/api/proyectos/lote", requireAuth("crear_proyecto"), (req, res) => {
  const lista = Array.isArray(req.body?.proyectos) ? req.body.proyectos : [];
  if (!lista.length) return res.status(400).json({ error: "Envía al menos un proyecto." });
  const actuales = db.prepare("SELECT nombre_del_proyecto FROM proyectos").all().map((p) => p.nombre_del_proyecto);
  const validados = lista.map((b) => {
    const v = validarProyecto(b, actuales);
    actuales.push(v.nombre);
    return { ...b, ...v };
  });
  const invalidos = validados.filter((v) => v.avisos.some((a) => /al menos|Ya existe/.test(a)));
  if (invalidos.length) return res.status(400).json({ error: `${invalidos.length} proyecto(s) no se pueden registrar: revisa la previsualización.`, filas: validados });
  const creados = validados.map((v) => ({ nombre: v.nombre, ...crearProyecto(v, req.user) }));
  res.status(201).json({ ok: true, creados, total: creados.length });
});

app.post("/api/proyectos", requireAuth("crear_proyecto"), (req, res) => {
  const b = req.body || {};
  const v = validarProyecto(b);
  if (!v.nombre || v.nombre.length < 5) return res.status(400).json({ error: "El nombre del proyecto es obligatorio." });
  const creado = crearProyecto({ ...b, ...v }, req.user);
  res.status(201).json({ ok: true, ...creado });
});

// ---------------------------------------------------------------- indicadores
const COLS = {
  indicadores: ["id","indicador","nivel","tanda","prioridad","pregunta","formula","numerador","denominador","unidad","fuente_campos","fuente_documental","frecuencia","dueno","linea_base_21_oct_2026","meta_2027","estado_dato","decision_pendiente"],
  fuentes: ["id","archivo_o_fuente","formato","ruta","n_o_proyectos","proyectos","que_aporta","periodo","datos_personales","uso_interno","modificado","tamano_kb","confiabilidad","legible_en_este_levantamiento","notas"],
  diccionario: ["id","campo","definicion","tipo","valores_validos","obligatorio","fuente","responsable","sensible","equivalente_en_business_central","ejemplo","estado","cambio","que_cambia_y_por_que_lo_que_se_vio_en_los_17_proyectos"],
  datos: ["id","n_o","proyecto","componente","dato","valor","unidad","periodo","fuente","ruta","confianza","nota","frente"],
};
function pick(body, cols) {
  const out = {};
  for (const c of cols) if (body[c] !== undefined) out[c] = body[c] === "" ? "" : body[c];
  return out;
}
function adminOnly(req, res) {
  if (req.user?.rol !== "Administrador") {
    res.status(403).json({ error: "Tu rol no puede hacer esto" });
    return false;
  }
  return true;
}

app.get("/api/indicadores", requireAuth(), (req, res) => {
  res.json({ indicadores: db.prepare("SELECT * FROM indicadores ORDER BY tanda, id").all() });
});

app.get("/api/indicadores/afectados", requireAuth(), (req, res) => {
  const texto = String(req.query.q || "").toLowerCase();
  const fuenteCampos = String(req.query.fuente_campos || "").toLowerCase();
  const formula = String(req.query.formula || "").toLowerCase();
  const tokens = [...new Set((texto + " " + fuenteCampos + " " + formula)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9_]+/).filter((t) => t.length >= 3))];
  const datos = db.prepare(`SELECT d.id, d.n_o, p.codigo_del_proyecto AS codigo, p.nombre_del_proyecto AS proyecto,
    d.componente, d.dato, d.periodo, d.valor, d.fuente, d.confianza
    FROM datos d LEFT JOIN proyectos p ON p.n_o = d.n_o ORDER BY CAST(d.n_o AS INTEGER), d.id`).all();
  const campos = db.prepare(`SELECT c.n_o, p.codigo_del_proyecto AS codigo, p.nombre_del_proyecto AS proyecto,
    c.campo, c.nombre_del_campo, c.valor, c.confianza
    FROM campos_ficha c LEFT JOIN proyectos p ON p.n_o = c.n_o ORDER BY CAST(c.n_o AS INTEGER), c.campo`).all();
  const match = (s) => {
    const n = String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return tokens.some((t) => n.includes(t));
  };
  const datosAfectados = tokens.length ? datos.filter((d) => match(`${d.componente} ${d.dato} ${d.fuente}`)).slice(0, 80) : [];
  const camposAfectados = tokens.length ? campos.filter((c) => match(`${c.campo} ${c.nombre_del_campo} ${c.valor}`)).slice(0, 80) : [];
  const proyectos = [...new Map([...datosAfectados, ...camposAfectados].map((r) => [r.codigo || r.n_o, { codigo: r.codigo || r.n_o, nombre: r.proyecto || "" }])).values()];
  res.json({ tokens, proyectos, datos: datosAfectados, campos: camposAfectados,
    resumen: { proyectos: proyectos.length, datos: datosAfectados.length, campos: camposAfectados.length } });
});

app.post("/api/indicadores", requireAuth("editar_campo"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const body = pick(req.body || {}, COLS.indicadores);
  if (!String(body.indicador || "").trim()) return res.status(400).json({ error: "El nombre del indicador es obligatorio." });
  if (!body.id) {
    const rows = db.prepare("SELECT id FROM indicadores").all();
    const n = rows.reduce((m, r) => Math.max(m, Number(String(r.id || "").replace(/\D/g, "")) || 0), 0) + 1;
    body.id = `IND-${String(n).padStart(2, "0")}`;
  }
  const keys = Object.keys(body);
  db.prepare(`INSERT INTO indicadores (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...keys.map((k) => body[k] ?? ""));
  audit(req.user, "crear_indicador", "indicador", body.id, body.indicador);
  res.status(201).json({ ok: true, indicador: { ...body } });
});

app.patch("/api/indicadores/:id", requireAuth("editar_campo"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const actual = db.prepare("SELECT * FROM indicadores WHERE id = ?").get(req.params.id);
  if (!actual) return res.status(404).json({ error: "Indicador no encontrado" });
  const body = pick(req.body || {}, COLS.indicadores.filter((c) => c !== "id"));
  const keys = Object.keys(body);
  if (!keys.length) return res.json({ ok: true });
  db.prepare(`UPDATE indicadores SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => body[k] ?? ""), req.params.id);
  audit(req.user, "editar_indicador", "indicador", req.params.id, keys.join(", "));
  res.json({ ok: true });
});

app.delete("/api/indicadores/:id", requireAuth("editar_campo"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const actual = db.prepare("SELECT * FROM indicadores WHERE id = ?").get(req.params.id);
  if (!actual) return res.status(404).json({ error: "Indicador no encontrado" });
  db.prepare("DELETE FROM indicadores WHERE id = ?").run(req.params.id);
  audit(req.user, "eliminar_indicador", "indicador", req.params.id, actual.indicador || "");
  res.json({ ok: true });
});

// ---------------------------------------------------------------- fuentes
app.get("/api/fuentes", requireAuth(), (req, res) => {
  res.json({ fuentes: db.prepare("SELECT * FROM fuentes ORDER BY id").all() });
});

app.post("/api/fuentes", requireAuth("editar_campo"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const body = pick(req.body || {}, COLS.fuentes);
  if (!String(body.archivo_o_fuente || "").trim()) return res.status(400).json({ error: "El nombre de la fuente es obligatorio." });
  if (!body.id) {
    const max = db.prepare("SELECT id FROM fuentes ORDER BY CAST(id AS INTEGER) DESC LIMIT 1").get();
    const n = Number(max?.id || 0) + 1;
    body.id = String(n);
  }
  const keys = Object.keys(body);
  db.prepare(`INSERT INTO fuentes (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...keys.map((k) => body[k] ?? ""));
  audit(req.user, "crear_fuente", "fuente", body.id, body.archivo_o_fuente);
  res.status(201).json({ ok: true, id: body.id });
});

app.patch("/api/fuentes/:id", requireAuth("editar_campo"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const actual = db.prepare("SELECT * FROM fuentes WHERE id = ?").get(req.params.id);
  if (!actual) return res.status(404).json({ error: "Fuente no encontrada" });
  const body = pick(req.body || {}, COLS.fuentes.filter((c) => c !== "id"));
  const keys = Object.keys(body);
  if (!keys.length) return res.json({ ok: true });
  db.prepare(`UPDATE fuentes SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => body[k] ?? ""), req.params.id);
  audit(req.user, "editar_fuente", "fuente", req.params.id, keys.join(", "));
  res.json({ ok: true });
});

app.delete("/api/fuentes/:id", requireAuth("editar_campo"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const actual = db.prepare("SELECT * FROM fuentes WHERE id = ?").get(req.params.id);
  if (!actual) return res.status(404).json({ error: "Fuente no encontrada" });
  db.prepare("DELETE FROM fuentes WHERE id = ?").run(req.params.id);
  audit(req.user, "eliminar_fuente", "fuente", req.params.id, actual.archivo_o_fuente || "");
  res.json({ ok: true });
});

// ---------------------------------------------------------------- diccionario (CRUD admin sobre la tabla base)
app.patch("/api/diccionario/:id", requireAuth("editar_campo"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const actual = db.prepare("SELECT * FROM diccionario WHERE id = ?").get(req.params.id);
  if (!actual) return res.status(404).json({ error: "Campo no encontrado" });
  const body = pick(req.body || {}, COLS.diccionario.filter((c) => c !== "id"));
  const keys = Object.keys(body);
  if (!keys.length) return res.json({ ok: true });
  db.prepare(`UPDATE diccionario SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => body[k] ?? ""), req.params.id);
  audit(req.user, "editar_diccionario", "diccionario", req.params.id, keys.join(", "));
  res.json({ ok: true });
});

// ---------------------------------------------------------------- datos (admin puede crear/editar/borrar registros cargados)
app.get("/api/datos", requireAuth(), (req, res) => {
  const n_o = String(req.query.n_o || "").trim();
  const rows = n_o
    ? db.prepare("SELECT d.*, p.codigo_del_proyecto AS codigo, p.nombre_del_proyecto AS nombre_proyecto FROM datos d LEFT JOIN proyectos p ON p.n_o = d.n_o WHERE d.n_o = ? ORDER BY d.componente, d.dato").all(n_o)
    : db.prepare("SELECT d.*, p.codigo_del_proyecto AS codigo, p.nombre_del_proyecto AS nombre_proyecto FROM datos d LEFT JOIN proyectos p ON p.n_o = d.n_o ORDER BY CAST(d.n_o AS INTEGER), d.componente, d.dato").all();
  res.json({ datos: rows });
});

app.post("/api/datos", requireAuth("editar_campo"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const body = pick(req.body || {}, COLS.datos.filter((c) => c !== "id"));
  if (!String(body.n_o || "").trim() || !String(body.dato || "").trim()) {
    return res.status(400).json({ error: "Proyecto y dato son obligatorios." });
  }
  const p = db.prepare("SELECT * FROM proyectos WHERE n_o = ?").get(body.n_o);
  if (!p) return res.status(404).json({ error: "Proyecto no encontrado" });
  body.proyecto = body.proyecto || p.nombre_del_proyecto;
  const keys = Object.keys(body);
  db.prepare(`INSERT INTO datos (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...keys.map((k) => body[k] ?? ""));
  const creado = db.prepare("SELECT * FROM datos WHERE n_o = ? ORDER BY id DESC LIMIT 1").get(body.n_o);
  audit(req.user, "crear_dato", "dato", String(creado?.id || ""), `${p.codigo_del_proyecto} · ${body.dato}`);
  res.status(201).json({ ok: true, dato: creado });
});

app.patch("/api/datos/:id", requireAuth("editar_campo"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const id = Number(req.params.id);
  const actual = db.prepare("SELECT * FROM datos WHERE id = ?").get(id);
  if (!actual) return res.status(404).json({ error: "Dato no encontrado" });
  const body = pick(req.body || {}, COLS.datos.filter((c) => c !== "id"));
  const keys = Object.keys(body);
  if (!keys.length) return res.json({ ok: true });
  db.prepare(`UPDATE datos SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => body[k] ?? ""), id);
  audit(req.user, "editar_dato", "dato", String(id), keys.join(", "));
  res.json({ ok: true });
});

app.delete("/api/datos/:id", requireAuth("editar_campo"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const id = Number(req.params.id);
  const actual = db.prepare("SELECT * FROM datos WHERE id = ?").get(id);
  if (!actual) return res.status(404).json({ error: "Dato no encontrado" });
  db.prepare("DELETE FROM datos WHERE id = ?").run(id);
  audit(req.user, "eliminar_dato", "dato", String(id), `${actual.proyecto || actual.n_o} · ${actual.dato || ""}`);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- proyectos (admin)
const PROYECTO_EDITABLE = ["nombre_del_proyecto", "linea", "tipo_de_proyecto", "estado", "fecha_de_inicio",
  "fecha_de_cierre", "financiador_o_patrocinador", "aliados", "responsable_en_capex", "poblacion_objetivo",
  "territorio_o_sede", "linea_del_pe_2026_2027", "preguntar_a_dueno_de_datos", "resumen_al_corte",
  "otros_nombres", "modalidad", "incluye_menores"];

app.patch("/api/proyectos/:codigo", requireAuth("crear_proyecto"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const p = db.prepare("SELECT * FROM proyectos WHERE codigo_del_proyecto = ?").get(req.params.codigo);
  if (!p) return res.status(404).json({ error: "Proyecto no encontrado" });
  const body = pick(req.body || {}, PROYECTO_EDITABLE);
  if (body.nombre_del_proyecto !== undefined && String(body.nombre_del_proyecto).trim().length < 5) {
    return res.status(400).json({ error: "El nombre debe tener al menos 5 caracteres." });
  }
  const keys = Object.keys(body);
  if (!keys.length) return res.json({ ok: true });
  db.prepare(`UPDATE proyectos SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE n_o = ?`).run(...keys.map((k) => body[k] ?? ""), p.n_o);
  if (body.nombre_del_proyecto) {
    db.prepare("UPDATE campos_ficha SET proyecto = ? WHERE n_o = ?").run(body.nombre_del_proyecto, p.n_o);
    db.prepare("UPDATE datos SET proyecto = ? WHERE n_o = ?").run(body.nombre_del_proyecto, p.n_o);
  }
  audit(req.user, "editar_proyecto", "proyecto", p.codigo_del_proyecto, keys.join(", "));
  res.json({ ok: true });
});

app.delete("/api/proyectos/:codigo", requireAuth("crear_proyecto"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const p = db.prepare("SELECT * FROM proyectos WHERE codigo_del_proyecto = ?").get(req.params.codigo);
  if (!p) return res.status(404).json({ error: "Proyecto no encontrado" });
  for (const t of ["campos_ficha", "datos", "vacios", "discrepancias"]) {
    db.prepare(`DELETE FROM ${t} WHERE n_o = ?`).run(p.n_o);
  }
  db.prepare("DELETE FROM proyectos WHERE n_o = ?").run(p.n_o);
  audit(req.user, "eliminar_proyecto", "proyecto", p.codigo_del_proyecto, p.nombre_del_proyecto);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- validación
app.get("/api/validacion", requireAuth(), (req, res) => {
  res.json({
    vacios: db.prepare(`SELECT v.*, p.codigo_del_proyecto, p.nombre_del_proyecto FROM vacios v
      LEFT JOIN proyectos p ON p.n_o = v.n_o ORDER BY CASE v.prioridad WHEN 'Alta' THEN 0 WHEN 'Media' THEN 1 ELSE 2 END, CAST(v.n_o AS INTEGER), v.id`).all(),
    discrepancias: db.prepare(`SELECT d.*, p.codigo_del_proyecto, p.nombre_del_proyecto FROM discrepancias d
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
  const base = db.prepare("SELECT * FROM diccionario ORDER BY id").all();
  const porId = new Map(base.map((c) => [c.id, c]));
  // El Diccionario v1 del entregable tiene 27 campos; las ediciones del
  // administrador sobre la ficha base F01–F22 se reflejan aquí.
  const campos = diccionarioV1().map((c) => {
    const b = porId.get(c.id);
    if (!b) return c;
    return {
      ...c,
      campo: b.campo || c.campo,
      definicion: b.definicion || c.definicion,
      tipo: b.tipo || c.tipo,
      valores_validos: b.valores_validos || c.valores_validos,
      obligatorio: b.obligatorio || c.obligatorio,
      fuente: b.fuente || c.fuente,
      responsable: b.responsable || c.responsable,
      sensible: b.sensible || c.sensible,
      equivalente_en_business_central: b.equivalente_en_business_central || c.equivalente_en_business_central,
      ejemplo: b.ejemplo || c.ejemplo,
      estado: b.estado || c.estado,
      cambio: b.cambio || c.cambio,
      que_cambia_y_por_que: b.que_cambia_y_por_que_lo_que_se_vio_en_los_17_proyectos || c.que_cambia_y_por_que,
      base: b,
      editable: true,
    };
  });
  res.json({
    campos,
    camposBase: base,
    auxiliares: db.prepare("SELECT * FROM auxiliares ORDER BY id").all(),
    origen: "2026-11-12 Entrega Sprint 2 v3.xlsx · hoja 2 Diccionario v1",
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

app.delete("/api/usuarios/:id", requireAuth("gestionar_usuarios"), (req, res) => {
  if (!adminOnly(req, res)) return;
  const user = db.prepare("SELECT * FROM usuarios WHERE id = ?").get(Number(req.params.id));
  if (!user) return res.status(404).json({ error: "Usuario no encontrado" });
  if (user.id === req.user.id) return res.status(400).json({ error: "No puedes eliminar tu propio usuario." });
  db.prepare("DELETE FROM usuarios WHERE id = ?").run(user.id);
  audit(req.user, "eliminar_usuario", "usuario", user.email, user.rol);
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
