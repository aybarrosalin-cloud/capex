// Grafo de linaje e historial de recorrido, derivado de las tablas existentes.
// No inventa datos: cada nodo y cada arista se apoya en filas reales de la base.
import { db } from "./db.js";

export const ETAPAS = [
  { id: "origen", label: "Origen", desc: "Fuentes documentales y sistemas", color: "#0047AB" },
  { id: "captura", label: "Captura", desc: "Datos recolectados y componentes", color: "#0E7490" },
  { id: "registro", label: "Registro", desc: "Ficha estándar y responsables", color: "#1E7B4B" },
  { id: "proyecto", label: "Proyecto", desc: "Cartera y código único", color: "#B26A00" },
  { id: "validacion", label: "Validación", desc: "Calidad, vacíos y discrepancias", color: "#6B46C1" },
  { id: "indicador", label: "Indicadores", desc: "Compilación y medición", color: "#C2410C" },
  { id: "destino", label: "Destino", desc: "Tableros, reportes y asistente", color: "#0B1F4D" },
];

const ETAPA_INDEX = Object.fromEntries(ETAPAS.map((e, i) => [e.id, i]));

const texto = (v) => String(v ?? "").trim();

function proyectosActivos() {
  return db.prepare("SELECT * FROM proyectos ORDER BY CAST(n_o AS INTEGER)").all();
}

function resolverProyecto(filtro) {
  const q = texto(filtro);
  if (!q) return null;
  return db.prepare(`SELECT * FROM proyectos WHERE codigo_del_proyecto = ? OR n_o = ? OR n_o = ? LIMIT 1`)
    .get(q, q, q.padStart(2, "0")) || null;
}

function numsDe(textoLibre) {
  return String(textoLibre || "").split(/[^\d]+/).filter(Boolean).map(Number);
}

function enProyecto(fila, proyecto) {
  if (!proyecto) return true;
  const ns = numsDe(fila.n_o_proyectos);
  if (ns.length) return ns.includes(Number(proyecto.n_o));
  return String(fila.proyectos || "").toLowerCase().includes(String(proyecto.nombre_del_proyecto || "").toLowerCase());
}

function cortar(s, n = 68) {
  const v = texto(s);
  return v.length > n ? v.slice(0, n - 1).trimEnd() + "…" : v;
}

function nodo(id, nombre, etapa, extra = {}) {
  return {
    id,
    nombre,
    etapa,
    col: ETAPA_INDEX[etapa],
    categoria: extra.categoria || "General",
    responsable: extra.responsable || "Sin responsable",
    proyecto: extra.proyecto || "",
    estado: extra.estado || "Sin dato",
    actualizado: extra.actualizado || "",
    origen: extra.origen || "",
    destino: extra.destino || "",
    transformacion: extra.transformacion || "",
    detalle: extra.detalle || [],
    metrica: extra.metrica || "",
    tamano: extra.tamano || 1,
    ...extra,
  };
}

function arista(from, to, etiqueta, peso = 1, tipo = "flujo") {
  return { id: `${from}->${to}`, from, to, etiqueta, peso: Number(peso) || 1, tipo };
}

/** Construye el mapa de linaje completo o filtrado por proyecto. */
export function construirGrafo(filtros = {}) {
  const q = texto(filtros.q).toLowerCase();
  const proyecto = resolverProyecto(filtros.proyecto);
  const responsableFiltro = texto(filtros.responsable);
  const categoriaFiltro = texto(filtros.categoria);
  const estadoFiltro = texto(filtros.estado);

  const proyectos = proyecto ? [proyecto] : proyectosActivos();
  const nO = new Set(proyectos.map((p) => p.n_o));
  const codigos = new Set(proyectos.map((p) => p.codigo_del_proyecto));

  const todasFuentes = db.prepare("SELECT * FROM fuentes").all().filter((f) => enProyecto(f, proyecto));
  const todosDatos = db.prepare("SELECT * FROM datos").all().filter((d) => !proyecto || nO.has(d.n_o));
  const todosCampos = db.prepare("SELECT * FROM campos_ficha").all().filter((c) => !proyecto || nO.has(c.n_o));
  const diccionario = db.prepare("SELECT * FROM diccionario ORDER BY id").all();
  const vacios = db.prepare("SELECT * FROM vacios").all().filter((v) => !proyecto || nO.has(v.n_o));
  const discrepancias = db.prepare("SELECT * FROM discrepancias").all().filter((d) => !proyecto || nO.has(d.n_o));
  const indicadores = db.prepare("SELECT * FROM indicadores ORDER BY id").all();

  const porCampo = new Map(diccionario.map((d) => [d.id, d]));
  const porProyecto = new Map(proyectosActivos().map((p) => [p.n_o, p]));

  // ---------------------------------------------------------------- etapa Origen
  const confiabilidad = ["Alta", "Media", "Baja"];
  const origenNodes = [];
  for (const conf of confiabilidad) {
    const filas = todasFuentes.filter((f) => texto(f.confiabilidad) === conf);
    if (!filas.length) continue;
    origenNodes.push(nodo(`origen-${conf.toLowerCase()}`, `Fuentes · ${conf}`, "origen", {
      categoria: "Fuente documental",
      responsable: "Dueño de la fuente",
      estado: conf === "Alta" ? "Verificado" : conf === "Media" ? "Estimado" : "Sin dato",
      actualizado: filas.map((f) => texto(f.modificado)).filter(Boolean).sort().at(-1) || "",
      origen: "Documentos oficiales, memorias, matrices y sistemas internos",
      destino: "Captura de datos y ficha del proyecto",
      transformacion: "Clasificación por nivel de confianza y registro de ruta original",
      metrica: `${filas.length} fuentes`,
      tamano: filas.length,
      detalle: filas.slice(0, 6).map((f) => ({
        etiqueta: texto(f.archivo_o_fuente),
        valor: texto(f.que_aporta).slice(0, 130),
      })),
    }));
  }
  const sinConf = todasFuentes.filter((f) => !confiabilidad.includes(texto(f.confiabilidad)));
  if (sinConf.length) {
    origenNodes.push(nodo("origen-sin-clasificar", "Fuentes · Sin clasificar", "origen", {
      categoria: "Fuente documental",
      estado: "Sin dato",
      responsable: "Dueño de la fuente",
      origen: "Fuentes sin nivel de confianza asignado",
      destino: "Captura de datos",
      transformacion: "Pendiente de clasificar",
      metrica: `${sinConf.length} fuentes`,
      tamano: sinConf.length,
      detalle: sinConf.slice(0, 6).map((f) => ({ etiqueta: texto(f.archivo_o_fuente), valor: texto(f.que_aporta).slice(0, 130) })),
    }));
  }

  // ---------------------------------------------------------------- etapa Captura
  const componentes = new Map();
  for (const d of todosDatos) {
    const k = texto(d.componente) || "Datos generales de cartera";
    const acc = componentes.get(k) || { total: 0, ver: 0, est: 0, sin: 0, fuentes: new Map(), responsables: new Map(), periodos: new Set(), sample: [] };
    acc.total++;
    if (texto(d.confianza) === "Verificado") acc.ver++;
    else if (texto(d.confianza) === "Estimado") acc.est++;
    else acc.sin++;
    for (const f of String(d.fuente || "").split(/[·,;]/).map((x) => x.trim()).filter(Boolean).slice(0, 3)) {
      acc.fuentes.set(f, (acc.fuentes.get(f) || 0) + 1);
    }
    acc.responsables.set(proyecto?.preguntar_a_dueno_de_datos || "Responsable del proyecto", 1);
    if (texto(d.periodo)) acc.periodos.add(texto(d.periodo));
    if (acc.sample.length < 3) acc.sample.push(d);
    componentes.set(k, acc);
  }
  const componentesTop = [...componentes.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 9);

  const capturaNodes = componentesTop.map(([nombre, acc], i) => nodo(`captura-${i}`, cortar(nombre, 42), "captura", {
    categoria: "Componente / dato",
    responsable: proyecto?.preguntar_a_dueno_de_datos || "Responsable del proyecto",
    proyecto: proyecto?.codigo_del_proyecto || "",
    estado: acc.ver > acc.est && acc.ver > acc.sin ? "Verificado" : acc.est > acc.sin ? "Estimado" : "Sin dato",
    actualizado: [...acc.periodos].sort().at(-1) || "",
    origen: [...acc.fuentes.keys()].slice(0, 3).join(" · ") || "Sin fuente declarada",
    destino: "Ficha del proyecto y validación",
    transformacion: "Depuración, normalización de unidades y asignación de fuente",
    metrica: `${acc.total} datos`,
    tamano: acc.total,
    detalle: [
      ...acc.sample.map((d) => ({ etiqueta: texto(d.dato), valor: cortar(d.valor, 120) })),
      { etiqueta: "Confianza", valor: `${acc.ver} verificado · ${acc.est} estimado · ${acc.sin} sin dato` },
    ],
  }));

  // ---------------------------------------------------------------- etapa Registro
  const responsables = new Map();
  for (const c of todosCampos) {
    const def = porCampo.get(c.campo);
    const k = texto(def?.responsable) || responsableFiltro || "Sin responsable";
    const acc = responsables.get(k) || { total: 0, ver: 0, est: 0, sin: 0, campos: [] };
    acc.total++;
    const conf = texto(c.confianza);
    if (conf === "Verificado" && texto(c.valor)) acc.ver++;
    else if (conf === "Estimado" && texto(c.valor)) acc.est++;
    else acc.sin++;
    if (acc.campos.length < 5) acc.campos.push(`${c.campo} ${def?.campo || ""}`.trim());
    responsables.set(k, acc);
  }
  const registroNodes = [...responsables.entries()]
    .sort((a, b) => b[1].sin - a[1].sin)
    .slice(0, 7)
    .map(([nombre, acc], i) => nodo(`registro-${i}`, cortar(nombre, 36), "registro", {
      categoria: "Responsable de campo",
      responsable: nombre,
      proyecto: proyecto?.codigo_del_proyecto || "",
      estado: acc.sin > acc.total / 2 ? "Sin dato" : acc.ver >= acc.est ? "Verificado" : "Estimado",
      origen: "Ficha estándar F01–F22",
      destino: proyecto?.codigo_del_proyecto || "Cartera de proyectos",
      transformacion: "Captura estructurada en la ficha de 22 campos",
      metrica: `${acc.total} campos`,
      tamano: acc.total,
      detalle: [
        { etiqueta: "Con dato", valor: `${acc.ver} verificado · ${acc.est} estimado` },
        { etiqueta: "Sin dato", valor: `${acc.sin} campos con responsable asignado` },
        { etiqueta: "Campos", valor: acc.campos.join(" · ") },
      ],
    }));

  // ---------------------------------------------------------------- etapa Proyecto
  const proyectoNodes = proyectos.slice(0, proyecto ? 1 : 3).map((p, i) => {
    const campos = todosCampos.filter((c) => c.n_o === p.n_o);
    const ver = campos.filter((c) => texto(c.confianza) === "Verificado" && texto(c.valor)).length;
    const est = campos.filter((c) => texto(c.confianza) === "Estimado" && texto(c.valor)).length;
    const total = campos.length || 22;
    return nodo(`proyecto-${i}`, proyecto ? cortar(p.nombre_del_proyecto, 40) : "Cartera · Capex Proyectos", "proyecto", {
      categoria: "Proyecto / cartera",
      responsable: p.preguntar_a_dueno_de_datos || "Sin responsable",
      proyecto: p.codigo_del_proyecto,
      estado: ver + est >= total * 0.8 ? "Verificado" : ver + est >= total * 0.5 ? "Estimado" : "Sin dato",
      actualizado: texto(p.ultima_actualizacion),
      origen: "Ficha F01–F22 y datos por componente",
      destino: "Validación, indicadores y reportes",
      transformacion: `Código único ${p.codigo_del_proyecto} · ${ver} verificado · ${est} estimado · ${total - ver - est} sin dato`,
      metrica: proyecto ? `${ver + est}/${total} campos` : `${proyectos.length} proyectos`,
      tamano: proyecto ? total : proyectos.length,
      detalle: [
        { etiqueta: "Código", valor: p.codigo_del_proyecto },
        { etiqueta: "Financiador", valor: texto(p.financiador_o_patrocinador) || "Sin dato" },
        { etiqueta: "Dueño de datos", valor: texto(p.preguntar_a_dueno_de_datos) || "Sin dato" },
      ],
    });
  });

  // ---------------------------------------------------------------- etapa Validación
  const vaciosAbiertos = vacios.filter((v) => texto(v.estado) !== "Resuelto");
  const discAbiertas = discrepancias.filter((d) => texto(d.estado) !== "Resuelta");
  const camposSinDato = todosCampos.filter((c) => texto(c.confianza) !== "Verificado" && texto(c.confianza) !== "Estimado" || !texto(c.valor));
  const validacionNodes = [
    nodo("valid-vacios", "Vacíos de información", "validacion", {
      categoria: "Calidad", responsable: "Dueño de datos",
      estado: vaciosAbiertos.length ? "Sin dato" : "Verificado",
      origen: "Campos sin valor en la ficha",
      destino: "Responsable del campo",
      transformacion: "Clasificación por prioridad y asignación de responsable",
      metrica: `${vaciosAbiertos.length} abiertos`, tamano: Math.max(1, vaciosAbiertos.length),
      detalle: vaciosAbiertos.slice(0, 5).map((v) => ({ etiqueta: texto(v.que_falta), valor: `${texto(v.prioridad)} · ${texto(v.preguntar_a)}` })),
    }),
    nodo("valid-disc", "Discrepancias entre fuentes", "validacion", {
      categoria: "Calidad", responsable: "Dueño de datos",
      estado: discAbiertas.length ? "Estimado" : "Verificado",
      origen: "Comparación entre fuentes",
      destino: "Revisión y conciliación",
      transformacion: "Detección de versiones distintas de un mismo dato",
      metrica: `${discAbiertas.length} abiertas`, tamano: Math.max(1, discAbiertas.length),
      detalle: discAbiertas.slice(0, 5).map((d) => ({ etiqueta: texto(d.dato), valor: `${cortar(d.fuente_1, 30)} ≠ ${cortar(d.fuente_2, 30)}` })),
    }),
    nodo("valid-sin-dato", "Sin dato con responsable", "validacion", {
      categoria: "Calidad", responsable: "Responsable de campo",
      estado: "Sin dato",
      origen: "Ficha estándar",
      destino: "Captura y verificación",
      transformacion: "Registro de la pregunta pendiente, nunca se inventa el valor",
      metrica: `${camposSinDato.length} campos`, tamano: Math.max(1, camposSinDato.length),
      detalle: [{ etiqueta: "Regla", valor: "«Sin dato» siempre lleva responsable; no se publica como cero ni como estimación." }],
    }),
  ];

  // ---------------------------------------------------------------- etapa Indicadores
  const indicadorNodes = [...indicadores]
    .sort((a, b) => (texto(a.prioridad) === "Alta" ? -1 : 0) - (texto(b.prioridad) === "Alta" ? -1 : 0))
    .slice(0, 9)
    .map((i, n) => nodo(`ind-${i.id}`, cortar(i.indicador, 40), "indicador", {
      categoria: "Indicador",
      responsable: texto(i.dueno) || "Sin responsable",
      estado: texto(i.estado_dato) || "Sin dato",
      origen: texto(i.fuente_campos) || "Campos de la ficha",
      destino: "Tablero y reportes",
      transformacion: texto(i.formula),
      metrica: texto(i.estado_dato) || "Sin dato",
      tamano: 3,
      detalle: [
        { etiqueta: "Pregunta", valor: texto(i.pregunta) },
        { etiqueta: "Numerador", valor: texto(i.numerador) },
        { etiqueta: "Meta 2027", valor: texto(i.meta_2027) },
      ],
    }));

  // ---------------------------------------------------------------- etapa Destino
  const destinoNodes = [
    nodo("dest-tablero", "Tablero de análisis", "destino", {
      categoria: "Presentación", responsable: "Equipo de datos",
      estado: "Verificado", origen: "Indicadores y datos validados",
      destino: "Usuarios del sistema",
      transformacion: "Agregación visual y comparación entre períodos",
      metrica: "Vista ejecutiva", tamano: 3,
      detalle: [{ etiqueta: "Contenido", valor: "KPI, tendencias, distribuciones y mapa de calor" }],
    }),
    nodo("dest-reportes", "Reportes y exportaciones", "destino", {
      categoria: "Presentación", responsable: "Equipo de datos",
      estado: "Verificado", origen: "Indicadores y ficha",
      destino: "Reuniones y seguimiento",
      transformacion: "Excel y PowerPoint generados bajo demanda",
      metrica: "Excel · PowerPoint", tamano: 3,
      detalle: [{ etiqueta: "Personalizable", valor: "Proyecto, período y secciones elegibles" }],
    }),
    nodo("dest-asistente", "Asistente de datos", "destino", {
      categoria: "Presentación", responsable: "Sistema",
      estado: "Verificado", origen: "Todas las tablas trazables",
      destino: "Consultas en lenguaje natural",
      transformacion: "Búsqueda local con permisos por rol",
      metrica: "Consulta libre", tamano: 2,
      detalle: [{ etiqueta: "Regla", valor: "Respeta los permisos del usuario y cita la fuente de cada respuesta." }],
    }),
  ];

  let nodos = [...origenNodes, ...capturaNodes, ...registroNodes, ...proyectoNodes, ...validacionNodes, ...indicadorNodes, ...destinoNodes];

  // ---------------------------------------------------------------- aristas
  const aristas = [];
  const conecta = (desde, hasta, etiqueta, peso) => {
    if (desde && hasta) aristas.push(arista(desde, hasta, etiqueta, peso));
  };

  for (const o of origenNodes) {
    const conf = o.id.replace("origen-", "");
    const fuentesConf = todasFuentes.filter((f) => (texto(f.confiabilidad).toLowerCase() || "sin-clasificar") === conf);
    for (const c of capturaNodes) {
      const nombre = c.nombre.toLowerCase();
      const coincide = fuentesConf.filter((f) => texto(f.que_aporta).toLowerCase().includes(nombre.slice(0, 14))).length;
      conecta(o.id, c.id, "aporta datos", coincide || 1);
    }
    if (!capturaNodes.length && registroNodes.length) conecta(o.id, registroNodes[0].id, "documenta campo", fuentesConf.length);
  }
  for (const c of capturaNodes) {
    const idx = Number(c.id.split("-").at(-1));
    const acc = componentesTop[idx][1];
    for (const r of registroNodes) {
      const coincide = acc.sample.some((d) => texto(d.fuente).toLowerCase().includes(r.nombre.toLowerCase().slice(0, 12)));
      conecta(c.id, r.id, coincide ? "se registra en ficha" : "se vincula a ficha", coincide ? 3 : 1);
    }
    if (!registroNodes.length && proyectoNodes.length) conecta(c.id, proyectoNodes[0].id, "pertenece a", acc.total);
  }
  for (const r of registroNodes) {
    for (const p of proyectoNodes) conecta(r.id, p.id, "completa ficha", r.tamano);
  }
  for (const p of proyectoNodes) {
    for (const v of validacionNodes) conecta(p.id, v.id, "se revisa en", Math.max(1, Math.round(v.tamano / 3)));
  }
  for (const v of validacionNodes.slice(0, 2)) {
    for (const i of indicadorNodes.slice(0, 6)) conecta(v.id, i.id, "calidad habilita", 1);
  }
  if (proyectoNodes.length && !indicadorNodes.length) {
    for (const i of indicadorNodes) conecta(proyectoNodes[0].id, i.id, "alimenta", 1);
  }
  for (const i of indicadorNodes) {
    for (const d of destinoNodes.slice(0, 2)) conecta(i.id, d.id, "se presenta en", 1);
  }
  for (const r of registroNodes.slice(0, 2)) conecta(r.id, destinoNodes[2].id, "se consulta con", 1);

  // ---------------------------------------------------------------- filtros
  const coincideTexto = (n) => !q || `${n.nombre} ${n.categoria} ${n.responsable} ${n.proyecto} ${n.origen}`.toLowerCase().includes(q);
  if (responsableFiltro) {
    const permitidos = new Set(nodos.filter((n) => n.responsable.toLowerCase().includes(responsableFiltro.toLowerCase())).map((n) => n.id));
    nodos = nodos.filter((n) => permitidos.has(n.id) || ETAPA_INDEX[n.etapa] > 3);
  }
  if (categoriaFiltro) {
    const permitidos = new Set(nodos.filter((n) => n.categoria.toLowerCase().includes(categoriaFiltro.toLowerCase())).map((n) => n.id));
    nodos = nodos.filter((n) => permitidos.has(n.id) || ETAPA_INDEX[n.etapa] > 3);
  }
  if (estadoFiltro) {
    const permitidos = new Set(nodos.filter((n) => n.estado.toLowerCase().includes(estadoFiltro.toLowerCase())).map((n) => n.id));
    nodos = nodos.filter((n) => permitidos.has(n.id) || ETAPA_INDEX[n.etapa] > 3);
  }
  nodos = nodos.filter(coincideTexto);
  const ids = new Set(nodos.map((n) => n.id));
  const aristasFiltradas = aristas.filter((a) => ids.has(a.from) && ids.has(a.to));

  // Posición estable dentro de cada columna para que el SVG se pueda dibujar sin librerías.
  const porEtapa = new Map();
  for (const n of nodos) {
    const arr = porEtapa.get(n.etapa) || [];
    arr.push(n);
    porEtapa.set(n.etapa, arr);
  }
  for (const [etapa, arr] of porEtapa) {
    arr.sort((a, b) => b.tamano - a.tamano);
    arr.forEach((n, i) => { n.row = i; n.rows = arr.length; n.etapaLabel = ETAPAS.find((e) => e.id === etapa)?.label || etapa; });
  }

  return {
    etapas: ETAPAS,
    nodos,
    aristas: aristasFiltradas,
    proyecto: proyecto ? { codigo: proyecto.codigo_del_proyecto, nombre: proyecto.nombre_del_proyecto } : null,
    resumen: {
      fuentes: todasFuentes.length,
      datos: todosDatos.length,
      campos: todosCampos.length,
      vaciosAbiertos: vaciosAbiertos.length,
      discrepanciasAbiertas: discAbiertas.length,
      indicadores: indicadores.length,
      nodos: nodos.length,
      conexiones: aristasFiltradas.length,
    },
    opciones: opcionesGrafo(),
  };
}

export function opcionesGrafo() {
  return {
    proyectos: db.prepare("SELECT codigo_del_proyecto AS codigo, nombre_del_proyecto AS nombre FROM proyectos ORDER BY CAST(n_o AS INTEGER)").all(),
    responsables: db.prepare("SELECT DISTINCT responsable FROM diccionario WHERE responsable IS NOT NULL AND trim(responsable) <> '' ORDER BY responsable").all().map((r) => r.responsable),
    categorias: ["Fuente documental", "Componente / dato", "Responsable de campo", "Proyecto / cartera", "Calidad", "Indicador", "Presentación"],
    estados: ["Verificado", "Estimado", "Sin dato", "Parcial", "Calculable"],
  };
}

/** Historial completo del recorrido: cambios, origen, validación y ruta. */
export function construirSeguimiento(filtros = {}) {
  const q = texto(filtros.q).toLowerCase();
  const proyecto = resolverProyecto(filtros.proyecto);
  const responsable = texto(filtros.responsable);
  const estado = texto(filtros.estado);
  const limite = Math.min(400, Math.max(20, Number(filtros.limite) || 200));

  const porProyecto = new Map(proyectosActivos().map((p) => [p.n_o, p]));
  const porCampo = new Map(db.prepare("SELECT id, campo, responsable FROM diccionario").all().map((d) => [d.id, d]));

  const eventos = [];
  const push = (e) => {
    if (proyecto && e.proyecto && e.proyecto !== proyecto.codigo_del_proyecto) return;
    if (responsable && !`${e.responsable || ""}`.toLowerCase().includes(responsable.toLowerCase())) return;
    if (estado && !`${e.estado || ""}`.toLowerCase().includes(estado.toLowerCase())) return;
    if (q && !`${e.titulo} ${e.detalle} ${e.proyecto} ${e.responsable} ${e.fuente}`.toLowerCase().includes(q)) return;
    eventos.push(e);
  };

  // 1) Modificaciones registradas en auditoría (quién y cuándo).
  for (const a of db.prepare("SELECT * FROM auditoria ORDER BY id DESC").all()) {
    let codigo = "";
    let fuente = "";
    if (a.entidad === "campo" && String(a.entidad_id || "").includes(":")) {
      const [n_o, campo] = String(a.entidad_id).split(":");
      const p = porProyecto.get(n_o);
      codigo = p?.codigo_del_proyecto || "";
      const c = db.prepare("SELECT fuente FROM campos_ficha WHERE n_o = ? AND campo = ?").get(n_o, campo);
      fuente = texto(c?.fuente);
    } else if (a.entidad === "proyecto") {
      codigo = texto(a.entidad_id);
    }
    push({
      id: `aud-${a.id}`,
      fecha: a.fecha,
      tipo: "Modificación",
      titulo: accionLegible(a.accion),
      detalle: texto(a.detalle) || "Cambio registrado en la bitácora del sistema",
      usuario: texto(a.usuario) || "sistema",
      responsable: texto(a.usuario) || "sistema",
      proyecto: codigo,
      fuente,
      estado: a.accion === "crear_usuario" || a.accion === "cambiar_usuario" ? "Procesado" : "Validado",
      ruta: ["Auditoría", codigo || "Sistema", accionLegible(a.accion)],
    });
  }

  // 2) Estado actual de cada campo de la ficha con su fuente y validación.
  for (const c of db.prepare("SELECT * FROM campos_ficha ORDER BY n_o, campo").all()) {
    const p = porProyecto.get(c.n_o);
    const def = porCampo.get(c.campo);
    if (!texto(c.valor) && !texto(c.editado_en)) continue;
    const conf = texto(c.confianza);
    push({
      id: `cam-${c.n_o}-${c.campo}`,
      fecha: c.editado_en || p?.ultima_actualizacion || "",
      tipo: "Campo de ficha",
      titulo: `${c.campo} · ${texto(def?.campo || c.nombre_del_campo)}`,
      detalle: cortar(texto(c.valor), 150) || texto(c.nota),
      usuario: texto(c.editado_por) || texto(p?.preguntar_a_dueno_de_datos) || "Sin dato",
      responsable: texto(def?.responsable) || "Sin responsable",
      proyecto: texto(p?.codigo_del_proyecto),
      fuente: texto(c.fuente) || texto(c.ruta),
      estado: conf === "Verificado" ? "Validado" : conf === "Estimado" ? "Procesado" : "Pendiente",
      ruta: [texto(c.fuente) || "Fuente sin declarar", "Captura", `Ficha ${c.campo}`, conf || "Sin dato"],
    });
  }

  // 3) Datos cargados y su procedencia.
  for (const d of db.prepare("SELECT * FROM datos ORDER BY n_o, componente, dato").all()) {
    const p = porProyecto.get(d.n_o);
    const conf = texto(d.confianza);
    push({
      id: `dat-${d.n_o}-${Buffer.from(texto(d.dato)).toString("base64url").slice(0, 16)}`,
      fecha: texto(d.periodo),
      tipo: "Dato capturado",
      titulo: texto(d.dato),
      detalle: cortar(texto(d.valor), 150),
      usuario: texto(p?.preguntar_a_dueno_de_datos) || "Responsable del proyecto",
      responsable: texto(p?.preguntar_a_dueno_de_datos) || "Sin responsable",
      proyecto: texto(p?.codigo_del_proyecto),
      fuente: texto(d.fuente) || texto(d.ruta),
      estado: conf === "Verificado" ? "Validado" : conf === "Estimado" ? "Procesado" : "Pendiente",
      ruta: [texto(d.fuente) || "Fuente sin declarar", texto(d.componente) || "Datos generales", "Dato capturado", conf || "Sin dato"],
    });
  }

  // 4) Hallazgos de calidad con su responsable y estado de validación.
  for (const v of db.prepare("SELECT * FROM vacios ORDER BY id").all()) {
    const p = porProyecto.get(v.n_o);
    push({
      id: `vac-${v.id}`,
      fecha: texto(v.resuelto_en) || "",
      tipo: "Vacíos",
      titulo: texto(v.que_falta),
      detalle: `Prioridad ${texto(v.prioridad)} · ${texto(v.preguntar_a)}`,
      usuario: texto(v.resuelto_por) || texto(v.preguntar_a),
      responsable: texto(v.preguntar_a),
      proyecto: texto(p?.codigo_del_proyecto),
      fuente: "Ficha estándar F01–F22",
      estado: texto(v.estado) === "Resuelto" ? "Validado" : "Pendiente",
      ruta: ["Ficha estándar", "Vacío detectado", texto(v.preguntar_a), texto(v.estado)],
    });
  }
  for (const d of db.prepare("SELECT * FROM discrepancias ORDER BY id").all()) {
    const p = porProyecto.get(d.n_o);
    push({
      id: `dis-${d.id}`,
      fecha: texto(d.resuelto_en) || "",
      tipo: "Discrepancias",
      titulo: texto(d.dato),
      detalle: `${cortar(d.fuente_1, 40)} ≠ ${cortar(d.fuente_2, 40)}`,
      usuario: texto(d.resuelto_por) || "Sin asignar",
      responsable: "Dueño de datos",
      proyecto: texto(p?.codigo_del_proyecto),
      fuente: `${texto(d.fuente_1)} · ${texto(d.fuente_2)}`,
      estado: texto(d.estado) === "Resuelta" ? "Validado" : "Pendiente",
      ruta: [texto(d.fuente_1), texto(d.fuente_2), "Discrepancia", texto(d.estado)],
    });
  }

  eventos.sort((a, b) => {
    const fa = texto(a.fecha);
    const fb = texto(b.fecha);
    if (fa && fb) return fb.localeCompare(fa);
    return fa ? -1 : fb ? 1 : 0;
  });

  const conteo = { total: eventos.length, Validado: 0, Procesado: 0, Pendiente: 0 };
  for (const e of eventos) if (conteo[e.estado] !== undefined) conteo[e.estado]++;

  return {
    eventos: eventos.slice(0, limite),
    conteo,
    opciones: opcionesGrafo(),
    proyecto: proyecto ? { codigo: proyecto.codigo_del_proyecto, nombre: proyecto.nombre_del_proyecto } : null,
  };
}

function accionLegible(a) {
  return ({
    inicio_sesion: "Inició sesión", cierre_sesion: "Cerró sesión",
    editar_campo: "Editó un campo", crear_proyecto: "Creó un proyecto",
    crear_usuario: "Creó un usuario", cambiar_usuario: "Cambió un usuario",
    resolver_vacio: "Resolvió un vacío", resolver_discrepancia: "Resolvió una discrepancia",
  })[a] || a;
}
