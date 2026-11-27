// Agente local: entiende preguntas en español sobre los datos del sistema.
// No necesita ninguna API externa ni clave: consulta la misma base PostgreSQL/Neon.
import { db } from "./db.js";
import { coberturaGlobal, coberturaPorProyecto, CORTE } from "./informes.js";
import { puede } from "./auth.js";

const STOP = new Set(["para", "como", "cual", "cuales", "donde", "cuando", "cuanto", "cuantos", "cuantas", "sobre", "entre", "desde", "hasta", "tiene", "tienen", "esta", "estan", "sera", "seran", "hace", "hola", "dime", "dame", "quiero", "saber", "favor", "puedes", "puede", "ayuda", "proyecto", "proyectos", "sistema", "datos", "dato", "informacion"]);

export function normalizar(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const CAMPOS_CLAVE = [
  ["financiador", "F08"], ["patrocinador", "F08"], ["patrocina", "F08"], ["financia", "F08"],
  ["aliado", "F09"], ["aliados", "F09"],
  ["responsable en capex", "F10"], ["responsable del proyecto", "F10"], ["responsable", "F10"],
  ["poblacion objetivo", "F11"], ["poblacion", "F11"],
  ["territorio", "F12"], ["sede", "F12"],
  ["metas comprometidas", "F13"], ["metas", "F13"],
  ["productos logrados", "F14"], ["productos", "F14"],
  ["resultados logrados", "F15"], ["resultados", "F15"],
  ["inversion ejecutada", "F17"], ["inversion aprobada", "F16"], ["inversion", "F16"], ["presupuesto", "F16"],
  ["evidencia", "F18"],
  ["business central", "F21"], ["businesscentral", "F21"],
  ["fecha de inicio", "F06"], ["fecha de cierre", "F07"],
  ["dueno de datos", "A04"], ["dueno", "A04"],
  ["menores", "A05"], ["modalidad", "A03"], ["componentes", "A01"], ["siglas", "A02"],
];

const AUXILIARES = {
  A01: ["componentes", "componente"],
  A02: ["otros nombres", "siglas", "alias"],
  A03: ["modalidad"],
  A04: ["dueno de datos", "dueno", "preguntar a"],
  A05: ["menores", "ninos", "adolescentes", "ley 172"],
};

function proyectoDe(n_o) {
  return db.prepare("SELECT * FROM proyectos WHERE n_o = ?").get(n_o);
}

function camposDe(n_o) {
  const definiciones = db.prepare("SELECT id, campo, responsable, obligatorio FROM diccionario ORDER BY id").all();
  const guardados = new Map(db.prepare("SELECT * FROM campos_ficha WHERE n_o = ?").all(n_o).map((c) => [c.campo, c]));
  return definiciones.map((d) => {
    const g = guardados.get(d.id);
    return {
      campo: d.id, nombre: d.campo, responsable: d.responsable, obligatorio: d.obligatorio,
      valor: g?.valor || "", fuente: g?.fuente || "", confianza: g?.confianza || "Sin dato", nota: g?.nota || "",
    };
  });
}

function encontrarProyecto(pregunta) {
  const q = normalizar(pregunta);
  const code = String(pregunta).toUpperCase().match(/\b(PRY|EDU|EVT)-\d{4}-\d{3}\b/);
  const proyectos = db.prepare("SELECT * FROM proyectos ORDER BY CAST(n_o AS INTEGER)").all();
  if (code) {
    const exacto = proyectos.find((p) => p.codigo_del_proyecto === code[0]);
    if (exacto) return exacto;
  }
  let mejor = null;
  let mejorPuntaje = 0;
  for (const p of proyectos) {
    const nombre = normalizar(p.nombre_del_proyecto);
    const alias = normalizar(p.otros_nombres || "");
    let puntaje = 0;
    if (q.includes(normalizar(p.codigo_del_proyecto))) puntaje += 120;
    if (nombre && q.includes(nombre)) puntaje += 100;
    if (alias && alias.length > 4 && q.includes(alias)) puntaje += 70;
    const tokens = nombre.split(/[^a-z0-9]+/).filter((t) => t.length > 3 && !STOP.has(t));
    for (const t of tokens) if (q.includes(t)) puntaje += 12;
    if (puntaje > mejorPuntaje) { mejorPuntaje = puntaje; mejor = p; }
  }
  return mejorPuntaje >= 12 ? mejor : null;
}

function tabla(columnas, filas) {
  return { columnas, filas };
}

function recorte(texto, max = 240) {
  const t = String(texto || "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

function estadoProyecto(p) {
  return recorte(p.estado, 180);
}

function dossier(p) {
  const c = coberturaPorProyecto().find((x) => x.n_o === p.n_o);
  const campos = camposDe(p.n_o);
  const faltan = campos.filter((x) => x.confianza !== "Verificado" || !x.valor.trim());
  const vacios = db.prepare("SELECT que_falta, preguntar_a, prioridad, estado FROM vacios WHERE n_o = ? AND estado <> 'Resuelto' ORDER BY CASE prioridad WHEN 'Alta' THEN 0 WHEN 'Media' THEN 1 ELSE 2 END LIMIT 6").all(p.n_o);
  const disc = db.prepare("SELECT dato, fuente_1, valor_1, fuente_2, valor_2 FROM discrepancias WHERE n_o = ? AND estado <> 'Resuelta' LIMIT 4").all(p.n_o);
  const fuentes = db.prepare("SELECT archivo_o_fuente, formato FROM fuentes").all()
    .filter((f) => String(f.n_o_proyectos || "").split(/[^\d]+/).filter(Boolean).map(Number).includes(Number(p.n_o)));

  const lineas = [
    `${p.codigo_del_proyecto} · ${p.nombre_del_proyecto}`,
    `Línea: ${p.linea || "Sin dato"} · Tipo: ${p.tipo_de_proyecto || "Sin dato"}`,
    `Estado: ${estadoProyecto(p)}`,
    `Financiador: ${p.financiador_o_patrocinador || "Sin dato"}`,
    `Dueño de datos: ${p.preguntar_a_dueno_de_datos || "Sin dato"}`,
    `Territorio: ${p.territorio_o_sede || "Sin dato"} · Inicio: ${p.fecha_de_inicio || "Sin dato"} · Cierre: ${p.fecha_de_cierre || "Sin dato"}`,
    `Cobertura de ficha: ${c ? `${c.pct} % (${c.verificados} verificados, ${c.estimados} estimados, ${c.sinDato} sin dato de ${c.total})` : "Sin dato"}.`,
  ];
  if (faltan.length) lineas.push(`Campos pendientes (${faltan.length}): ${faltan.slice(0, 6).map((x) => `${x.campo} ${x.nombre}`).join("; ")}${faltan.length > 6 ? "…" : ""}.`);
  if (vacios.length) lineas.push(`Vacíos abiertos: ${vacios.map((v) => `${v.que_falta} (preguntar a ${v.preguntar_a})`).join("; ")}.`);
  if (disc.length) lineas.push(`Discrepancias abiertas: ${disc.map((d) => `${d.dato}: ${d.valor_1} (${d.fuente_1}) vs. ${d.valor_2} (${d.fuente_2})`).join("; ")}.`);
  if (fuentes.length) lineas.push(`Fuentes enlazadas: ${fuentes.length} (${[...new Set(fuentes.map((f) => f.formato || "Sin dato"))].join(", ")}).`);

  return {
    intencion: "proyecto",
    respuesta: lineas.join("\n"),
    datos: {
      codigo: p.codigo_del_proyecto,
      nombre: p.nombre_del_proyecto,
      cobertura: c || null,
      campos,
      vacios,
      discrepancias: disc,
    },
    tabla: tabla(["Campo", "Qué es", "Valor", "Confianza"], campos.map((x) => [x.campo, x.nombre, x.valor || "Sin dato", x.confianza])),
    fuentes: [{ tipo: "proyecto", referencia: p.codigo_del_proyecto, detalle: p.nombre_del_proyecto }],
    enlaces: [{ texto: "Abrir ficha", href: `#/ficha/${encodeURIComponent(p.codigo_del_proyecto)}` }],
    sugerencias: ["¿Qué le falta a este proyecto?", "¿Quién es el dueño de los datos?", "¿Qué discrepancias tiene?"],
  };
}

function valorDeCampo(campo, proyecto) {
  if (campo.startsWith("A")) {
    const p = proyecto;
    const valor = campo === "A01" ? p.componentes : campo === "A02" ? p.otros_nombres : campo === "A03" ? p.modalidad : campo === "A04" ? p.preguntar_a_dueno_de_datos : p.incluye_menores;
    return valor || "Sin dato";
  }
  if (proyecto) {
    const row = db.prepare("SELECT * FROM campos_ficha WHERE n_o = ? AND campo = ?").get(proyecto.n_o, campo);
    return row?.valor || "Sin dato";
  }
  return null;
}

export function contexto() {
  const cobertura = coberturaGlobal();
  const proyectos = coberturaPorProyecto();
  return {
    sistema: "Sistema de Datos y Trazabilidad de FUNCAPEX",
    corte: CORTE,
    idioma: "es-DO",
    politicas: [
      "Ningún campo queda en blanco: si no hay dato se escribe «Sin dato» y se indica a quién preguntar.",
      "Los menores de edad solo se publican como totales agregados (Ley 172-13). No se exponen nombres ni datos individuales.",
      "Todo proyecto de Capex debe tener financiador o patrocinador identificado.",
      "Cada dato debe tener fuente, ruta y nivel de confianza (Verificado, Estimado o Sin dato).",
      "El código del proyecto es inmutable y usa el año de inicio: LÍNEA-AÑO-NNN.",
    ],
    resumen: {
      proyectos: proyectos.length,
      cobertura,
      vaciosAbiertos: db.prepare("SELECT COUNT(*) c FROM vacios WHERE estado <> 'Resuelto'").get().c,
      discrepanciasAbiertas: db.prepare("SELECT COUNT(*) c FROM discrepancias WHERE estado <> 'Resuelta'").get().c,
      indicadores: db.prepare("SELECT COUNT(*) c FROM indicadores").get().c,
      fuentes: db.prepare("SELECT COUNT(*) c FROM fuentes").get().c,
      datos: db.prepare("SELECT COUNT(*) c FROM datos").get().c,
    },
    esquema: [
      { tabla: "proyectos", descripcion: "Un registro por proyecto. Código, nombre, línea, estado, financiador, dueño de datos y 22 campos de ficha." },
      { tabla: "campos_ficha", descripcion: "Valor, fuente, ruta y confianza de cada uno de los 22 campos F01–F22 por proyecto." },
      { tabla: "datos", descripcion: "Datos operativos por componente (participantes, actividades, horas, inversión…) con unidad, periodo y fuente." },
      { tabla: "fuentes", descripcion: "Documentos y archivos que respaldan los datos, con formato, ruta y confiabilidad." },
      { tabla: "vacios", descripcion: "Datos que faltan, prioridad, a quién preguntar y estado." },
      { tabla: "discrepancias", descripcion: "Valores contradictorios entre dos fuentes para un mismo dato." },
      { tabla: "indicadores", descripcion: "Fórmula, línea base, meta 2027, dueño y estado de cálculo." },
      { tabla: "diccionario", descripcion: "Definición de los 22 campos de la ficha mínima." },
      { tabla: "auditoria", descripcion: "Registro inmutable de quién hizo qué y cuándo." },
    ],
    proyectos: proyectos.map((p) => ({
      codigo: p.codigo, nombre: p.nombre, linea: p.linea, estado: recorte(p.estado, 160),
      financiador: p.financiador, dueno: p.dueno, territorio: p.territorio,
      coberturaPct: p.pct, verificados: p.verificados, estimados: p.estimados, sinDato: p.sinDato,
    })),
    indicadores: db.prepare("SELECT id, indicador, formula, linea_base_21_oct_2026, meta_2027, dueno, estado_dato FROM indicadores ORDER BY tanda, id").all(),
    diccionario: db.prepare("SELECT id, campo, definicion, tipo, obligatorio, responsable, sensible FROM diccionario ORDER BY id").all(),
    endpoints: [
      { metodo: "GET", ruta: "/api/agente/contexto", uso: "Contexto completo para que un agente de IA conozca el sistema." },
      { metodo: "GET", ruta: "/api/agente/esquema", uso: "Tablas, columnas y políticas de datos." },
      { metodo: "GET", ruta: "/api/agente/buscar?q=texto", uso: "Búsqueda en proyectos, datos, fuentes, vacíos, discrepancias e indicadores." },
      { metodo: "GET", ruta: "/api/agente/proyecto/:codigo", uso: "Expediente completo de un proyecto." },
      { metodo: "POST", ruta: "/api/agente/preguntar", uso: "Pregunta libre en español. Cuerpo: {\"pregunta\": \"...\"}." },
    ],
  };
}

export const RESPUESTA_FUERA_DE_ERP = "Solo respondo sobre el ERP de FUNCAPEX. Pregunta por proyectos, ficha, fuentes, vacíos, discrepancias, indicadores o informes.";

/** Planeación apoyada en resultados del ERP, no una consulta de datos existentes. */
export function esPlaneacion(pregunta) {
  return /planear|planificar|planeacion|planificacion|proponer|propuesta|disenar|nuevo proyecto|proyecto nuevo|armar un proyecto|crear un proyecto|como hacer un proyecto/.test(normalizar(pregunta));
}

const TERMINOS_ERP = [
  "erp", "funcapex", "capex", "proyecto", "proyectos", "ficha", "campo", "campos",
  "dato", "datos", "fuente", "fuentes", "vacio", "vacos", "vacia", "vacios",
  "discrepancia", "discrepancias", "indicador", "indicadores", "cobertura",
  "financiador", "patrocinador", "responsable", "dueno", "registro", "validacion",
  "auditoria", "usuario", "usuarios", "rol", "roles", "permiso", "permisos",
  "informe", "informes", "reporte", "reportes", "exportar", "excel", "powerpoint",
  "diapositiva", "business central", "linea", "territorio", "estado", "resumen",
  "seguimiento", "trazabilidad", "mapa", "diccionario", "menores", "ley 172",
  "corte", "periodo", "inversion", "meta", "formula", "ruta", "confianza",
  "sin dato", "verificado", "estimado", "cartera", "hallazgo", "decision",
  "calidad", "interpretar", "lectura", "kpi", "hola", "ayuda", "asistente",
];

/** Filtro de alcance: el asistente no atiende temas ajenos al ERP. */
export function esDelERP(pregunta) {
  const q = normalizar(pregunta);
  if (!q) return false;
  if (TERMINOS_ERP.some((t) => q.includes(t))) return true;
  const proyectos = db.prepare("SELECT codigo_del_proyecto, nombre_del_proyecto, otros_nombres FROM proyectos").all();
  return proyectos.some((p) =>
    [p.codigo_del_proyecto, p.nombre_del_proyecto, p.otros_nombres]
      .some((valor) => valor && q.includes(normalizar(valor)))
  );
}

function agruparPorProyecto(filas) {
  const mapa = new Map();
  for (const fila of filas) {
    const clave = String(fila.n_o);
    if (!mapa.has(clave)) mapa.set(clave, []);
    mapa.get(clave).push(fila);
  }
  return mapa;
}

/** Instantánea completa y filtrada por rol para que Gemini conozca todo el ERP. */
export function contextoCompleto(user = null) {
  const base = contexto();
  const cobertura = new Map(coberturaPorProyecto().map((c) => [String(c.n_o), c]));
  const campos = agruparPorProyecto(db.prepare("SELECT n_o, campo, nombre_del_campo, valor, fuente, ruta, confianza, nota FROM campos_ficha ORDER BY n_o, campo").all());
  const datos = agruparPorProyecto(db.prepare("SELECT n_o, componente, dato, valor, unidad, periodo, fuente, confianza FROM datos ORDER BY n_o, dato").all());
  const vacios = agruparPorProyecto(db.prepare("SELECT n_o, que_falta, preguntar_a, prioridad, estado FROM vacios ORDER BY n_o, id").all());
  const discrepancias = agruparPorProyecto(db.prepare("SELECT n_o, dato, fuente_1, valor_1, fuente_2, valor_2, estado FROM discrepancias ORDER BY n_o, id").all());

  const proyectos = db.prepare("SELECT * FROM proyectos ORDER BY CAST(n_o AS INTEGER)").all().map((p) => {
    const clave = String(p.n_o);
    const c = cobertura.get(clave);
    return {
      codigo: p.codigo_del_proyecto,
      nombre: p.nombre_del_proyecto,
      linea: p.linea || "Sin dato",
      tipo: p.tipo_de_proyecto || "Sin dato",
      estado: recorte(p.estado, 240) || "Sin dato",
      financiador: p.financiador_o_patrocinador || "Sin dato",
      aliados: recorte(p.aliados, 220) || "Sin dato",
      responsableCapex: p.responsable_en_capex || "Sin dato",
      duenoDatos: p.preguntar_a_dueno_de_datos || "Sin dato",
      territorio: p.territorio_o_sede || "Sin dato",
      inicio: p.fecha_de_inicio || "Sin dato",
      cierre: p.fecha_de_cierre || "Sin dato",
      inversionAprobada: p.inversion_aprobada || "Sin dato",
      inversionEjecutada: p.inversion_ejecutada || "Sin dato",
      cobertura: c ? { pct: c.pct, verificados: c.verificados, estimados: c.estimados, sinDato: c.sinDato, total: c.total } : null,
      campos: (campos.get(clave) || []).map((x) => ({
        id: x.campo,
        nombre: x.nombre_del_campo || "",
        valor: recorte(x.valor, 400) || "Sin dato",
        fuente: recorte(x.fuente, 220) || "Sin dato",
        ruta: recorte(x.ruta, 180) || "Sin dato",
        confianza: x.confianza || "Sin dato",
        nota: recorte(x.nota, 180) || "",
      })),
      datos: (datos.get(clave) || []).map((d) => ({
        dato: recorte(d.dato, 180),
        valor: recorte(d.valor, 240) || "Sin dato",
        unidad: d.unidad || "Sin dato",
        periodo: d.periodo || "Sin dato",
        componente: recorte(d.componente, 120) || "Sin dato",
        fuente: recorte(d.fuente, 180) || "Sin dato",
        confianza: d.confianza || "Sin dato",
      })),
      vacios: (vacios.get(clave) || []).map((v) => ({
        queFalta: recorte(v.que_falta, 180),
        preguntarA: v.preguntar_a || "Sin dato",
        prioridad: v.prioridad || "Sin dato",
        estado: v.estado || "Abierto",
      })),
      discrepancias: (discrepancias.get(clave) || []).map((d) => ({
        dato: recorte(d.dato, 180),
        fuente1: recorte(d.fuente_1, 160),
        valor1: recorte(d.valor_1, 180),
        fuente2: recorte(d.fuente_2, 160),
        valor2: recorte(d.valor_2, 180),
        estado: d.estado || "Abierta",
      })),
    };
  });

  const salida = {
    sistema: base.sistema,
    corte: base.corte,
    alcance: "ERP de FUNCAPEX: cartera completa, ficha de 22 campos, datos operativos, fuentes, vacíos, discrepancias, indicadores y diccionario.",
    politicas: base.politicas,
    resumen: base.resumen,
    proyectos,
    fuentes: db.prepare("SELECT id, archivo_o_fuente, formato, ruta, n_o_proyectos, proyectos, que_aporta, periodo, confiabilidad FROM fuentes ORDER BY id").all().map((f) => ({
      id: f.id,
      archivo: recorte(f.archivo_o_fuente, 200),
      formato: f.formato || "Sin dato",
      ruta: recorte(f.ruta, 180),
      proyectos: recorte(f.proyectos, 160),
      aporta: recorte(f.que_aporta, 220),
      periodo: f.periodo || "Sin dato",
      confiabilidad: f.confiabilidad || "Sin dato",
    })),
    indicadores: db.prepare("SELECT id, indicador, nivel, prioridad, pregunta, formula, numerador, denominador, unidad, fuente_campos, fuente_documental, frecuencia, dueno, linea_base_21_oct_2026, meta_2027, estado_dato, decision_pendiente FROM indicadores ORDER BY id").all().map((i) => ({
      id: i.id,
      indicador: i.indicador,
      pregunta: recorte(i.pregunta, 200),
      formula: recorte(i.formula, 260),
      unidad: i.unidad || "Sin dato",
      lineaBase: recorte(i.linea_base_21_oct_2026, 220) || "Sin dato",
      meta2027: recorte(i.meta_2027, 220) || "Sin dato",
      dueno: i.dueno || "Sin dato",
      estado: i.estado_dato || "Sin dato",
      decisionPendiente: recorte(i.decision_pendiente, 200) || "",
    })),
    diccionario: db.prepare("SELECT id, campo, definicion, tipo, obligatorio, fuente, responsable, sensible, equivalente_en_business_central, ejemplo FROM diccionario ORDER BY id").all().map((d) => ({
      id: d.id,
      campo: d.campo,
      definicion: recorte(d.definicion, 260),
      tipo: d.tipo || "Sin dato",
      obligatorio: d.obligatorio || "No",
      responsable: d.responsable || "Sin dato",
      sensible: d.sensible || "No",
      equivalenteBusinessCentral: d.equivalente_en_business_central || "Sin dato",
    })),
    auxiliares: db.prepare("SELECT id, campo, definicion, obligatorio, responsable, ejemplo, para_que FROM auxiliares ORDER BY id").all().map((a) => ({
      id: a.id,
      campo: a.campo,
      definicion: recorte(a.definicion, 260),
      responsable: a.responsable || "Sin dato",
      paraQue: recorte(a.para_que, 220) || "",
    })),
  };

  if (puede(user?.rol, "ver_auditoria")) {
    salida.auditoria = db.prepare("SELECT fecha, usuario, accion, entidad, entidad_id, detalle FROM auditoria ORDER BY id DESC LIMIT 50").all().map((a) => ({
      fecha: a.fecha,
      usuario: a.usuario || "Sin dato",
      accion: a.accion,
      entidad: a.entidad || "",
      entidadId: a.entidad_id || "",
      detalle: recorte(a.detalle, 180),
    }));
  }
  if (puede(user?.rol, "gestionar_usuarios")) {
    salida.usuarios = db.prepare("SELECT nombre, email, rol, activo FROM usuarios ORDER BY id").all().map((u) => ({
      nombre: u.nombre,
      email: u.email,
      rol: u.rol,
      activo: Boolean(u.activo),
    }));
  }

  return salida;
}

export function buscar(consulta) {
  const q = normalizar(consulta);
  if (q.length < 2) return { consulta, grupos: [] };
  const like = `%${q}%`;
  const coincide = (v) => normalizar(v).includes(q);

  const proyectos = db.prepare("SELECT * FROM proyectos ORDER BY CAST(n_o AS INTEGER)").all()
    .filter((p) => [p.codigo_del_proyecto, p.nombre_del_proyecto, p.otros_nombres, p.resumen_al_corte, p.financiador_o_patrocinador, p.territorio_o_sede, p.responsable_en_capex, p.preguntar_a_dueno_de_datos].some(coincide))
    .slice(0, 12)
    .map((p) => ({ codigo: p.codigo_del_proyecto, nombre: p.nombre_del_proyecto, linea: p.linea, estado: recorte(p.estado, 140) }));

  const datos = db.prepare("SELECT d.*, p.codigo_del_proyecto FROM datos d LEFT JOIN proyectos p ON p.n_o = d.n_o").all()
    .filter((d) => [d.dato, d.valor, d.componente, d.fuente, d.periodo].some(coincide))
    .slice(0, 20)
    .map((d) => ({ codigo: d.codigo_del_proyecto, componente: d.componente, dato: d.dato, valor: d.valor, unidad: d.unidad, periodo: d.periodo, fuente: d.fuente }));

  const vacios = db.prepare("SELECT v.*, p.codigo_del_proyecto FROM vacios v LEFT JOIN proyectos p ON p.n_o = v.n_o").all()
    .filter((v) => [v.que_falta, v.preguntar_a, v.proyecto].some(coincide))
    .slice(0, 12)
    .map((v) => ({ codigo: v.codigo_del_proyecto, queFalta: v.que_falta, preguntarA: v.preguntar_a, prioridad: v.prioridad, estado: v.estado }));

  const discrepancias = db.prepare("SELECT d.*, p.codigo_del_proyecto FROM discrepancias d LEFT JOIN proyectos p ON p.n_o = d.n_o").all()
    .filter((d) => [d.dato, d.fuente_1, d.valor_1, d.fuente_2, d.valor_2].some(coincide))
    .slice(0, 12)
    .map((d) => ({ codigo: d.codigo_del_proyecto, dato: d.dato, fuente1: d.fuente_1, valor1: d.valor_1, fuente2: d.fuente_2, valor2: d.valor_2, estado: d.estado }));

  const indicadores = db.prepare("SELECT * FROM indicadores").all()
    .filter((i) => [i.indicador, i.formula, i.pregunta, i.dueno].some(coincide))
    .map((i) => ({ id: i.id, indicador: i.indicador, formula: i.formula, meta: i.meta_2027, dueno: i.dueno, estado: i.estado_dato }));

  const fuentes = db.prepare("SELECT * FROM fuentes").all()
    .filter((f) => [f.archivo_o_fuente, f.que_aporta, f.ruta, f.formato].some(coincide))
    .slice(0, 15)
    .map((f) => ({ archivo: f.archivo_o_fuente, formato: f.formato, ruta: f.ruta, aporta: f.que_aporta, proyectos: f.n_o_proyectos }));

  const campos = db.prepare("SELECT * FROM campos_ficha").all()
    .filter((c) => [c.valor, c.fuente, c.nota].some(coincide))
    .slice(0, 20)
    .map((c) => ({ n_o: c.n_o, proyecto: c.proyecto, campo: c.campo, valor: c.valor, confianza: c.confianza }));

  const grupos = [
    { tipo: "proyectos", total: proyectos.length, items: proyectos },
    { tipo: "datos", total: datos.length, items: datos },
    { tipo: "vacios", total: vacios.length, items: vacios },
    { tipo: "discrepancias", total: discrepancias.length, items: discrepancias },
    { tipo: "indicadores", total: indicadores.length, items: indicadores },
    { tipo: "fuentes", total: fuentes.length, items: fuentes },
    { tipo: "campos_ficha", total: campos.length, items: campos },
  ].filter((g) => g.total > 0);

  return { consulta, grupos };
}

export function proyectoDossier(codigo) {
  const p = db.prepare("SELECT * FROM proyectos WHERE codigo_del_proyecto = ?").get(String(codigo || "").toUpperCase());
  if (!p) return null;
  const d = dossier(p);
  return { proyecto: p, cobertura: d.datos.cobertura, campos: d.datos.campos, vacios: d.datos.vacios, discrepancias: d.datos.discrepancias };
}

export function preguntar(pregunta, user) {
  const texto = String(pregunta || "").trim();
  const q = normalizar(texto);
  if (!texto) return { intencion: "vacia", respuesta: "Escribe una pregunta sobre los proyectos, los datos, los indicadores o las brechas.", sugerencias: ["¿Cuántos proyectos hay?", "¿Cuál es la cobertura de la ficha?", "¿Qué falta y a quién preguntar?"] };

  if (/^(hola|buenas|buenos dias|buenas tardes|hey|quien eres|que puedes hacer|ayuda)\b/.test(q)) {
    return {
      intencion: "ayuda",
      respuesta: [
        "Soy el asistente de datos de FUNCAPEX. Respondo con la información cargada al " + CORTE + ".",
        "Puedes preguntarme por un proyecto (por código o por nombre), por la cobertura de la ficha, por los vacíos y a quién preguntar, por discrepancias, indicadores, fuentes, financiadores, líneas o por los menores.",
        "También puedo decirte cómo exportar el informe a Excel o PowerPoint y ayudarte a planear un proyecto nuevo a partir de los resultados.",
      ].join("\n"),
      sugerencias: ["¿Cuántos proyectos hay y cómo está la cobertura?", "¿Qué proyectos tienen menos datos?", "¿Qué indicadores se pueden calcular?", "¿Ayúdame a planear un proyecto nuevo a partir de los resultados?"],
    };
  }

  if (esPlaneacion(pregunta)) {
    const c = coberturaGlobal();
    const proyectos = coberturaPorProyecto();
    const abiertos = db.prepare("SELECT COUNT(*) c FROM vacios WHERE estado <> 'Resuelto'").get().c;
    const indicadores = db.prepare("SELECT COUNT(*) c FROM indicadores").get().c;
    const fuentes = db.prepare("SELECT COUNT(*) c FROM fuentes").get().c;
    return {
      intencion: "planeacion",
      respuesta: [
        `Para apoyar un proyecto nuevo, los resultados disponibles son: ${proyectos.length} proyectos; la ficha tiene ${c.pctLleno} % de campos con dato y ${c.pctVerificado} % verificados; hay ${abiertos} vacíos abiertos, ${indicadores} indicadores y ${fuentes} fuentes registradas.`,
        "Con eso se puede preparar una propuesta: qué problema resolver, qué datos hay que completar, qué financiador y responsables conviene involucrar y qué indicador servirá de línea base.",
        "Los valores que aún no están en el sistema deben quedar como «por definir», sin presentarlos como datos existentes.",
      ].join("\n"),
      datos: c,
      enlaces: [{ texto: "Ver lecturas guiadas", href: "#/interpretar" }, { texto: "Ver cartera", href: "#/cartera" }],
      sugerencias: ["¿Qué vacíos conviene cerrar primero?", "¿Qué indicadores pueden servir de línea base?", "¿Qué fuentes son de confianza alta?", "¿Qué proyectos tienen menor cobertura?"],
    };
  }

  const proyecto = encontrarProyecto(texto);

  // Campo concreto, con o sin proyecto.
  for (const [clave, campo] of CAMPOS_CLAVE) {
    if (!q.includes(clave)) continue;
    if (["F06", "F07"].includes(campo) && !/fecha|inicio|cierre/.test(q)) continue;
    if (campo === "F10" && !/responsable|quien/.test(q)) continue;
    if (campo === "F15" && !/resultado/.test(q)) continue;
    if (campo === "F14" && !/producto/.test(q)) continue;
    if (campo === "F16" && !/inversion|presupuesto|aprobada/.test(q)) continue;
    // Sin un proyecto concreto, estas preguntas se responden mejor con los
    // agregados (financiadores, dueños, menores) que con una tabla por proyecto.
    if (!proyecto && campo === "F08") continue;
    if (!proyecto && campo.startsWith("A")) continue;

    if (proyecto) {
      const valor = valorDeCampo(campo, proyecto);
      return {
        intencion: "campo",
        respuesta: `${proyecto.codigo_del_proyecto} · ${proyecto.nombre_del_proyecto}\n${campo} ${db.prepare("SELECT campo FROM diccionario WHERE id = ?").get(campo)?.campo || ""}: ${valor}`,
        datos: { codigo: proyecto.codigo_del_proyecto, campo, valor },
        fuentes: [{ tipo: "campo", referencia: `${proyecto.n_o}:${campo}`, detalle: proyecto.nombre_del_proyecto }],
        enlaces: [{ texto: "Abrir ficha", href: `#/ficha/${encodeURIComponent(proyecto.codigo_del_proyecto)}` }],
        sugerencias: ["¿Qué le falta a este proyecto?", "¿Cuál es su cobertura?"],
      };
    }

    const nombreCampo = db.prepare("SELECT campo FROM diccionario WHERE id = ?").get(campo)?.campo || campo;
    const filas = db.prepare(`SELECT p.codigo_del_proyecto AS codigo, p.nombre_del_proyecto AS nombre, COALESCE(c.valor, 'Sin dato') AS valor, COALESCE(c.confianza, 'Sin dato') AS confianza
      FROM proyectos p LEFT JOIN campos_ficha c ON c.n_o = p.n_o AND c.campo = ?
      ORDER BY CAST(p.n_o AS INTEGER)`).all(campo);
    const conDato = filas.filter((f) => f.valor && f.valor !== "Sin dato").length;
    return {
      intencion: "campo",
      respuesta: `${nombreCampo} (${campo}): ${conDato} de ${filas.length} proyectos tienen el dato. Los demás quedan en «Sin dato» y hay que preguntar al responsable del campo.`,
      tabla: tabla(["Código", "Proyecto", "Valor", "Confianza"], filas.map((f) => [f.codigo, f.nombre, f.valor, f.confianza])),
      fuentes: [{ tipo: "diccionario", referencia: campo, detalle: nombreCampo }],
      sugerencias: ["¿Qué proyectos tienen menos cobertura?", "¿Qué vacíos hay de prioridad alta?"],
    };
  }

  if (proyecto) return dossier(proyecto);

  if (/cobertura|verificad|estimad|sin dato|calidad|complet|ficha/.test(q)) {
    const c = coberturaGlobal();
    const proyectos = coberturaPorProyecto();
    const bajos = [...proyectos].sort((a, b) => a.pct - b.pct).slice(0, 5);
    return {
      intencion: "cobertura",
      respuesta: [
        `La ficha tiene ${c.total} campos (${proyectos.length} proyectos × 22 campos).`,
        `${c.verificados + c.estimados} tienen dato: ${c.verificados} verificados y ${c.estimados} estimados. ${c.sinDato} siguen en «Sin dato».`,
        `Cobertura total: ${c.pctLleno} %. Verificado: ${c.pctVerificado} %.`,
        `Los proyectos con menor cobertura son: ${bajos.map((p) => `${p.codigo} (${p.pct} %)`).join(", ")}.`,
      ].join("\n"),
      datos: c,
      tabla: tabla(["Código", "Proyecto", "Cobertura", "Verificados", "Estimados", "Sin dato"], proyectos.map((p) => [p.codigo, p.nombre, `${p.pct} %`, p.verificados, p.estimados, p.sinDato])),
      fuentes: [{ tipo: "calculo", referencia: "campos_ficha + diccionario", detalle: "22 campos por proyecto" }],
      sugerencias: ["¿Qué campos faltan más?", "¿Qué vacíos son de prioridad alta?", "¿Cómo exporto el informe?"],
    };
  }

  if (/vacio|falta|faltan|pendiente|preguntar|brecha|incompleto/.test(q)) {
    const prioridad = /alta/.test(q) ? "Alta" : /media/.test(q) ? "Media" : /baja/.test(q) ? "Baja" : null;
    const filas = db.prepare(`SELECT v.prioridad, p.codigo_del_proyecto AS codigo, v.que_falta, v.preguntar_a, v.estado
      FROM vacios v LEFT JOIN proyectos p ON p.n_o = v.n_o
      WHERE v.estado <> 'Resuelto' ${prioridad ? "AND v.prioridad = ?" : ""}
      ORDER BY CASE v.prioridad WHEN 'Alta' THEN 0 WHEN 'Media' THEN 1 ELSE 2 END, CAST(v.n_o AS INTEGER) LIMIT 25`).all(...(prioridad ? [prioridad] : []));
    const total = db.prepare(`SELECT COUNT(*) c FROM vacios WHERE estado <> 'Resuelto' ${prioridad ? "AND prioridad = ?" : ""}`).get(...(prioridad ? [prioridad] : [])).c;
    return {
      intencion: "vacios",
      respuesta: `Hay ${total} vacíos abiertos${prioridad ? ` de prioridad ${prioridad}` : ""}. Cada uno dice qué falta y a quién preguntar; los menores de edad solo se publican como totales (Ley 172-13).`,
      tabla: tabla(["Prioridad", "Código", "Qué falta", "A quién preguntar", "Estado"], filas.map((v) => [v.prioridad, v.codigo, v.que_falta, v.preguntar_a, v.estado])),
      fuentes: [{ tipo: "tabla", referencia: "vacios", detalle: "Datos pendientes con responsable" }],
      sugerencias: ["¿Qué discrepancias hay?", "¿Qué proyectos tienen menos cobertura?", "¿Cómo exporto la lista de vacíos?"],
    };
  }

  if (/discrepancia|contradic|conflicto|dos valores|inconsisten/.test(q)) {
    const filas = db.prepare(`SELECT p.codigo_del_proyecto AS codigo, d.dato, d.fuente_1, d.valor_1, d.fuente_2, d.valor_2, d.estado
      FROM discrepancias d LEFT JOIN proyectos p ON p.n_o = d.n_o ORDER BY d.estado DESC, CAST(d.n_o AS INTEGER) LIMIT 25`).all();
    const abiertas = db.prepare("SELECT COUNT(*) c FROM discrepancias WHERE estado <> 'Resuelta'").get().c;
    return {
      intencion: "discrepancias",
      respuesta: `Hay ${abiertas} discrepancias abiertas entre fuentes. Una discrepancia no se resuelve eligiendo un valor: se documenta cuál es el correcto y por qué.`,
      tabla: tabla(["Código", "Dato", "Fuente 1", "Valor 1", "Fuente 2", "Valor 2", "Estado"], filas.map((d) => [d.codigo, d.dato, d.fuente_1, d.valor_1, d.fuente_2, d.valor_2, d.estado])),
      fuentes: [{ tipo: "tabla", referencia: "discrepancias", detalle: "Contradicciones entre fuentes" }],
      sugerencias: ["¿Qué vacíos hay?", "¿Quién debe resolverlas?"],
    };
  }

  if (/indicador|meta|linea base|kpi|medir|medicion/.test(q)) {
    const filas = db.prepare("SELECT id, indicador, formula, linea_base_21_oct_2026, meta_2027, dueno, estado_dato FROM indicadores ORDER BY tanda, id").all();
    const calc = filas.filter((i) => i.estado_dato === "Calculable").length;
    return {
      intencion: "indicadores",
      respuesta: `Hay ${filas.length} indicadores. ${calc} ya son calculables y el resto requiere completar datos. Cada indicador tiene fórmula, línea base al ${CORTE}, meta 2027 y dueño.`,
      tabla: tabla(["ID", "Indicador", "Línea base", "Meta 2027", "Dueño", "Estado"], filas.map((i) => [i.id, i.indicador, i.linea_base_21_oct_2026, i.meta_2027, i.dueno, i.estado_dato])),
      fuentes: [{ tipo: "tabla", referencia: "indicadores", detalle: "Fórmula y meta de cada indicador" }],
      sugerencias: ["¿Cuáles indicadores son calculables?", "¿Qué datos faltan para la inversión ejecutada?"],
    };
  }

  if (/fuente|documento|archivo|evidencia|soporte/.test(q)) {
    const total = db.prepare("SELECT COUNT(*) c FROM fuentes").get().c;
    const formatos = db.prepare("SELECT COALESCE(NULLIF(trim(formato), ''), 'Sin dato') formato, COUNT(*) total FROM fuentes GROUP BY formato ORDER BY total DESC").all();
    const filas = db.prepare("SELECT archivo_o_fuente, formato, n_o_proyectos, que_aporta, confiabilidad FROM fuentes ORDER BY archivo_o_fuente LIMIT 30").all();
    return {
      intencion: "fuentes",
      respuesta: `Hay ${total} fuentes documentales. Por formato: ${formatos.map((f) => `${f.formato} (${f.total})`).join(", ")}. Cada dato debe poder rastrearse hasta su fuente y su ruta.`,
      tabla: tabla(["Fuente", "Formato", "Proyectos", "Qué aporta", "Confiabilidad"], filas.map((f) => [f.archivo_o_fuente, f.formato, f.n_o_proyectos, recorte(f.que_aporta, 120), f.confiabilidad])),
      fuentes: [{ tipo: "tabla", referencia: "fuentes", detalle: "Documentos y archivos del levantamiento" }],
      sugerencias: ["¿Qué proyectos tienen menos fuentes?", "¿Cuántos datos hay cargados?"],
    };
  }

  if (/financiador|financia|patrocina|patrocinador/.test(q)) {
    const filas = db.prepare("SELECT financiador_o_patrocinador AS financiador, COUNT(*) total FROM proyectos GROUP BY financiador_o_patrocinador ORDER BY total DESC").all();
    return {
      intencion: "financiadores",
      respuesta: `Los proyectos se agrupan en ${filas.length} financiadores o patrocinadores. Todo proyecto de Capex debe tener financiador identificado.`,
      tabla: tabla(["Financiador o patrocinador", "Proyectos"], filas.map((f) => [f.financiador || "Sin dato", f.total])),
      fuentes: [{ tipo: "tabla", referencia: "proyectos", detalle: "Campo F08" }],
      sugerencias: ["¿Cuántos proyectos hay por línea?", "¿Qué proyecto financia CZFS?"],
    };
  }

  if (/linea|educapex|eventos|capex proyectos/.test(q) && !/linea base/.test(q)) {
    const filas = db.prepare("SELECT COALESCE(NULLIF(trim(linea), ''), 'Sin dato') linea, COUNT(*) total FROM proyectos GROUP BY linea ORDER BY total DESC").all();
    return {
      intencion: "lineas",
      respuesta: `La cartera se distribuye en ${filas.length} ${filas.length === 1 ? "línea" : "líneas"}. ${filas.map((f) => `${f.linea}: ${f.total}`).join(" · ")}.`,
      tabla: tabla(["Línea", "Proyectos"], filas.map((f) => [f.linea, f.total])),
      fuentes: [{ tipo: "tabla", referencia: "proyectos", detalle: "Campo F03" }],
      sugerencias: ["¿Cuál es la cobertura por línea?", "¿Qué proyectos están en ejecución?"],
    };
  }

  if (/dueno|duenio|a quien preguntar|responsable de los datos/.test(q)) {
    const filas = db.prepare("SELECT codigo_del_proyecto AS codigo, nombre_del_proyecto AS nombre, COALESCE(NULLIF(trim(preguntar_a_dueno_de_datos), ''), 'Sin dato') AS dueno FROM proyectos ORDER BY CAST(n_o AS INTEGER)").all();
    return {
      intencion: "duenos",
      respuesta: `Cada proyecto tiene un dueño de datos identificado. ${filas.filter((f) => f.dueno !== "Sin dato").length} de ${filas.length} lo tienen escrito; si falta, se pregunta a la Gerencia de Operaciones.`,
      tabla: tabla(["Código", "Proyecto", "Dueño de datos"], filas.map((f) => [f.codigo, f.nombre, f.dueno])),
      fuentes: [{ tipo: "tabla", referencia: "proyectos", detalle: "A04 · Dueño de datos" }],
      sugerencias: ["¿Qué vacíos hay de prioridad alta?", "¿Qué proyectos tienen menos cobertura?"],
    };
  }

  if (/menor|nino|adolescente|ley 172|172-13/.test(q)) {
    const filas = db.prepare("SELECT codigo_del_proyecto AS codigo, nombre_del_proyecto AS nombre, COALESCE(NULLIF(trim(incluye_menores), ''), 'Sin dato') AS valor FROM proyectos WHERE lower(COALESCE(incluye_menores,'')) LIKE '%si%' OR lower(COALESCE(incluye_menores,'')) LIKE '%menor%' ORDER BY CAST(n_o AS INTEGER)").all();
    return {
      intencion: "menores",
      respuesta: [
        "Los proyectos que incluyen menores solo publican totales agregados. No se exponen nombres, documentos ni datos individuales (Ley 172-13).",
        `${filas.length} proyectos declaran menores: ${filas.map((f) => `${f.codigo} (${f.nombre})`).join(", ") || "ninguno identificado"}.`,
        "Antes de publicar cualquier cifra de menores, el dueño de datos y Legal deben confirmar el total.",
      ].join("\n"),
      tabla: tabla(["Código", "Proyecto", "Incluye menores"], filas.map((f) => [f.codigo, f.nombre, f.valor])),
      fuentes: [{ tipo: "politica", referencia: "Ley 172-13", detalle: "Solo totales agregados" }],
      sugerencias: ["¿Qué vacíos hay de prioridad alta?", "¿Quién es el dueño de datos?"],
    };
  }

  if (/auditoria|cambio|edito|modifico|historial|quien hizo/.test(q)) {
    if (!puede(user?.rol, "ver_auditoria")) {
      return { intencion: "auditoria", respuesta: "Tu rol no puede hacer esto. Solo Administrador y Editor pueden consultar la auditoría.", sugerencias: ["¿Cuántos proyectos hay?", "¿Cuál es la cobertura?"] };
    }
    const filas = db.prepare("SELECT fecha, usuario, accion, entidad, entidad_id, detalle FROM auditoria ORDER BY id DESC LIMIT 20").all();
    return {
      intencion: "auditoria",
      respuesta: `Estos son los últimos ${filas.length} movimientos. La auditoría no se puede editar ni borrar desde la aplicación.`,
      tabla: tabla(["Fecha", "Usuario", "Acción", "Entidad", "Detalle"], filas.map((a) => [a.fecha?.slice(0, 16).replace("T", " "), a.usuario, a.accion, `${a.entidad || ""}${a.entidad_id ? " · " + a.entidad_id : ""}`, recorte(a.detalle, 100)])),
      fuentes: [{ tipo: "tabla", referencia: "auditoria", detalle: "Registro inmutable" }],
      sugerencias: ["¿Cuántos usuarios hay?", "¿Qué vacíos hay?"],
    };
  }

  if (/usuario|rol|permiso|quien puede/.test(q)) {
    const esListado = /cuantos usuarios|usuarios hay|listado|usuarios activos|quien esta|todos los usuarios/.test(q);
    if (esListado && !puede(user?.rol, "gestionar_usuarios")) {
      return {
        intencion: "usuarios",
        respuesta: "Tu rol no puede hacer esto. Solo un Administrador puede ver el listado de usuarios.",
        sugerencias: ["¿Cuántos proyectos hay?", "¿Cuál es la cobertura de la ficha?"],
      };
    }
    const usuarios = puede(user?.rol, "gestionar_usuarios")
      ? db.prepare("SELECT nombre, email, rol, activo FROM usuarios ORDER BY id").all()
      : [];
    return {
      intencion: "usuarios",
      respuesta: [
        "Roles del sistema: Administrador (todo), Editor (edita y verifica, no gestiona usuarios), Registrador (registra datos, no verifica) y Solo lectura (consulta).",
        "El permiso se aplica en el servidor, no solo en la pantalla. Si un rol no puede, la respuesta es «Tu rol no puede hacer esto».",
        usuarios.length ? `Usuarios activos: ${usuarios.filter((u) => u.activo).length} de ${usuarios.length}.` : "Solo un Administrador puede ver el listado completo de usuarios.",
      ].join("\n"),
      tabla: usuarios.length ? tabla(["Nombre", "Correo", "Rol", "Estado"], usuarios.map((u) => [u.nombre, u.email, u.rol, u.activo ? "Activo" : "Inactivo"])) : null,
      fuentes: [{ tipo: "politica", referencia: "Matriz de permisos", detalle: "Aplicada en el servidor" }],
      sugerencias: ["¿Quién puede editar?", "¿Quién puede ver la auditoría?"],
    };
  }

  if (/exportar|excel|powerpoint|diapositiva|presentacion|informe|descargar/.test(q)) {
    return {
      intencion: "exportar",
      respuesta: [
        "En la sección Informes puedes descargar dos archivos con los datos al " + CORTE + ":",
        "· Excel (.xlsx): resumen, cartera, cobertura, vacíos, discrepancias, indicadores, diccionario y fuentes, con gráficos.",
        "· PowerPoint (.pptx): presentación con portada, resumen ejecutivo, cobertura, brechas, indicadores y próximos pasos.",
        "Ambos se generan en el servidor con Python y salen con la fecha del día.",
      ].join("\n"),
      enlaces: [{ texto: "Ir a Informes", href: "#/informes" }],
      sugerencias: ["¿Qué contiene el PowerPoint?", "¿Cuántos proyectos hay?"],
    };
  }

  if (/cuantos proyectos|numero de proyectos|total de proyectos|resumen|estado general|como va|situacion general|panorama/.test(q)) {
    const c = coberturaGlobal();
    const proyectos = coberturaPorProyecto();
    const abiertos = db.prepare("SELECT COUNT(*) c FROM vacios WHERE estado <> 'Resuelto'").get().c;
    const disc = db.prepare("SELECT COUNT(*) c FROM discrepancias WHERE estado <> 'Resuelta'").get().c;
    return {
      intencion: "resumen",
      respuesta: [
        `Hay ${proyectos.length} proyectos en ${new Set(proyectos.map((p) => p.linea)).size} ${new Set(proyectos.map((p) => p.linea)).size === 1 ? "línea" : "líneas"}.`,
        `La ficha está ${c.pctLleno} % llena y ${c.pctVerificado} % verificada: ${c.verificados} campos verificados, ${c.estimados} estimados y ${c.sinDato} sin dato de ${c.total}.`,
        `Hay ${abiertos} vacíos abiertos y ${disc} discrepancias sin resolver.`,
        `Los proyectos con menor cobertura son: ${[...proyectos].sort((a, b) => a.pct - b.pct).slice(0, 3).map((p) => `${p.codigo} (${p.pct} %)`).join(", ")}.`,
      ].join("\n"),
      datos: c,
      enlaces: [{ texto: "Ver cartera", href: "#/cartera" }, { texto: "Ver informes", href: "#/informes" }],
      sugerencias: ["¿Qué campos faltan más?", "¿Qué vacíos son de prioridad alta?", "¿Cuáles indicadores son calculables?"],
    };
  }

  // Búsqueda libre como último recurso.
  const r = buscar(texto);
  const total = r.grupos.reduce((n, g) => n + g.total, 0);
  if (total) {
    const filas = [];
    for (const g of r.grupos) {
      for (const item of g.items.slice(0, 5)) {
        if (g.tipo === "proyectos") filas.push(["proyecto", item.codigo, item.nombre]);
        else if (g.tipo === "datos") filas.push(["dato", item.codigo, `${item.dato}: ${item.valor} ${item.unidad || ""}`]);
        else if (g.tipo === "vacios") filas.push(["vacío", item.codigo, `${item.queFalta} → ${item.preguntarA}`]);
        else if (g.tipo === "discrepancias") filas.push(["discrepancia", item.codigo, `${item.dato}: ${item.valor1} vs. ${item.valor2}`]);
        else if (g.tipo === "indicadores") filas.push(["indicador", item.id, item.indicador]);
        else if (g.tipo === "fuentes") filas.push(["fuente", item.formato, item.archivo]);
        else if (g.tipo === "campos_ficha") filas.push(["campo", item.campo, `${item.proyecto}: ${item.valor}`]);
      }
    }
    return {
      intencion: "busqueda",
      respuesta: `Encontré ${total} coincidencias para «${texto}». Si quieres el detalle de un proyecto, escribe su código (por ejemplo PRY-2019-001).`,
      tabla: tabla(["Tipo", "Referencia", "Detalle"], filas),
      fuentes: [{ tipo: "busqueda", referencia: texto, detalle: "Proyectos, datos, fuentes, vacíos, discrepancias e indicadores" }],
      sugerencias: ["¿Cuál es la cobertura de la ficha?", "¿Qué falta y a quién preguntar?"],
    };
  }

  return {
    intencion: "sin_resultado",
    respuesta: "No encontré ese dato en el sistema. Prueba con un código de proyecto (PRY-2019-001), el nombre de un proyecto, «cobertura», «vacíos», «discrepancias», «indicadores», «fuentes», «financiadores», «menores» o «exportar».",
    sugerencias: ["¿Cuántos proyectos hay?", "¿Cuál es la cobertura?", "¿Qué falta y a quién preguntar?", "¿Qué indicadores se pueden calcular?"],
  };
}
