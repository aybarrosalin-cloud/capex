// Datos agregados para el tablero de informes, el Excel y el PowerPoint.
import { db } from "./db.js";
import { diccionarioV1, decisionesEstrategicas } from "./entregable.js";

export const CORTE = "21-oct-2026";

const COBERTURA_CTE = `
  WITH ficha AS (
    SELECT p.n_o, d.id AS campo,
           COALESCE(c.confianza, 'Sin dato') AS confianza,
           COALESCE(c.valor, '') AS valor
    FROM proyectos p
    CROSS JOIN diccionario d
    LEFT JOIN campos_ficha c ON c.n_o = p.n_o AND c.campo = d.id
  )`;

export function coberturaGlobal() {
  const r = db.prepare(`${COBERTURA_CTE}
    SELECT SUM(CASE WHEN confianza = 'Verificado' AND trim(valor) <> '' THEN 1 ELSE 0 END) ver,
           SUM(CASE WHEN confianza = 'Estimado' AND trim(valor) <> '' THEN 1 ELSE 0 END) est,
           SUM(CASE WHEN confianza NOT IN ('Verificado', 'Estimado') OR trim(valor) = '' THEN 1 ELSE 0 END) sin,
           COUNT(*) total
    FROM ficha`).get();
  return {
    verificados: r.ver,
    estimados: r.est,
    sinDato: r.sin,
    total: r.total,
    pctLleno: r.total ? Math.round(((r.ver + r.est) / r.total) * 100) : 0,
    pctVerificado: r.total ? Math.round((r.ver / r.total) * 100) : 0,
  };
}

export function coberturaPorProyecto() {
  const stats = Object.fromEntries(db.prepare(`${COBERTURA_CTE}
    SELECT n_o, COUNT(*) total,
      SUM(CASE WHEN confianza = 'Verificado' AND trim(valor) <> '' THEN 1 ELSE 0 END) ver,
      SUM(CASE WHEN confianza = 'Estimado' AND trim(valor) <> '' THEN 1 ELSE 0 END) est,
      SUM(CASE WHEN confianza NOT IN ('Verificado', 'Estimado') OR trim(valor) = '' THEN 1 ELSE 0 END) sin
    FROM ficha GROUP BY n_o`).all().map((r) => [r.n_o, r]));

  return db.prepare("SELECT * FROM proyectos ORDER BY CAST(n_o AS INTEGER)").all().map((p) => {
    const c = stats[p.n_o] || { total: 0, ver: 0, est: 0, sin: 0 };
    return {
      n_o: p.n_o,
      codigo: p.codigo_del_proyecto,
      nombre: p.nombre_del_proyecto,
      linea: p.linea || "Sin dato",
      tipo: p.tipo_de_proyecto || "Sin dato",
      estado: p.estado || "Sin dato",
      financiador: p.financiador_o_patrocinador || "Sin dato",
      dueno: p.preguntar_a_dueno_de_datos || "Sin dato",
      territorio: p.territorio_o_sede || "Sin dato",
      inicio: p.fecha_de_inicio || "Sin dato",
      cierre: p.fecha_de_cierre || "Sin dato",
      resumen: p.resumen_al_corte || "",
      menores: p.incluye_menores || "Sin dato",
      total: c.total,
      verificados: c.ver,
      estimados: c.est,
      sinDato: c.sin,
      pct: c.total ? Math.round(((c.ver + c.est) / c.total) * 100) : 0,
      pctVerificado: c.total ? Math.round((c.ver / c.total) * 100) : 0,
    };
  });
}

export function porLinea(proyectos) {
  const mapa = new Map();
  for (const p of proyectos) {
    const k = p.linea || "Sin dato";
    const acc = mapa.get(k) || { linea: k, proyectos: 0, verificados: 0, estimados: 0, sinDato: 0, total: 0 };
    acc.proyectos++;
    acc.verificados += p.verificados;
    acc.estimados += p.estimados;
    acc.sinDato += p.sinDato;
    acc.total += p.total;
    mapa.set(k, acc);
  }
  return [...mapa.values()]
    .map((x) => ({ ...x, pct: x.total ? Math.round(((x.verificados + x.estimados) / x.total) * 100) : 0 }))
    .sort((a, b) => b.proyectos - a.proyectos);
}

export function vaciosPorPrioridad() {
  const base = [
    { prioridad: "Alta", total: 0, abiertos: 0 },
    { prioridad: "Media", total: 0, abiertos: 0 },
    { prioridad: "Baja", total: 0, abiertos: 0 },
  ];
  const rows = db.prepare("SELECT prioridad, COUNT(*) total, SUM(CASE WHEN estado <> 'Resuelto' THEN 1 ELSE 0 END) abiertos FROM vacios GROUP BY prioridad").all();
  for (const r of rows) {
    const item = base.find((b) => b.prioridad === r.prioridad);
    if (item) { item.total = r.total; item.abiertos = r.abiertos; }
    else base.push({ prioridad: r.prioridad || "Sin dato", total: r.total, abiertos: r.abiertos });
  }
  return base;
}

export function camposFaltantes() {
  return db.prepare(`${COBERTURA_CTE}
    SELECT d.id AS campo, d.campo AS nombre, d.responsable,
      COUNT(*) AS total,
      SUM(CASE WHEN confianza NOT IN ('Verificado', 'Estimado') OR trim(valor) = '' THEN 1 ELSE 0 END) AS "sinDato"
    FROM diccionario d
    CROSS JOIN proyectos p
    LEFT JOIN ficha f ON f.n_o = p.n_o AND f.campo = d.id
    GROUP BY d.id, d.campo, d.responsable
    ORDER BY "sinDato" DESC, d.id`).all();
}

export function fuentesPorFormato() {
  const rows = db.prepare("SELECT COALESCE(NULLIF(trim(formato), ''), 'Sin dato') formato, COUNT(*) total FROM fuentes GROUP BY formato ORDER BY total DESC").all();
  return rows.map((r) => ({ formato: r.formato, total: r.total }));
}

export function fuentesPorConfiabilidad() {
  const rows = db.prepare("SELECT COALESCE(NULLIF(trim(confiabilidad), ''), 'Sin dato') confiabilidad, COUNT(*) total FROM fuentes GROUP BY confiabilidad ORDER BY total DESC").all();
  return rows.map((r) => ({ confiabilidad: r.confiabilidad, total: r.total }));
}

export function datosPorComponente() {
  const rows = db.prepare("SELECT COALESCE(NULLIF(trim(componente), ''), 'Sin dato') componente, COUNT(*) total FROM datos GROUP BY componente ORDER BY total DESC").all();
  return rows.map((r) => ({ componente: r.componente, total: r.total }));
}

/**
 * Evolución según el período declarado en cada fila. No inventa fechas: toma el
 * último año explicado en el texto (por ejemplo, «2016–2025» cuenta como 2025).
 */
export function evolucionHistorica() {
  const filas = db.prepare("SELECT COALESCE(NULLIF(trim(periodo), ''), 'Sin período') periodo, confianza FROM datos").all();
  const porAnio = new Map();
  for (const fila of filas) {
    const anios = [...String(fila.periodo).matchAll(/\b(20\d{2})\b/g)]
      .map((m) => m[1]).filter((a) => Number(a) <= 2026).sort();
    const anio = anios.at(-1) || "Sin período";
    const acc = porAnio.get(anio) || { anio, total: 0, verificados: 0, estimados: 0, sinDato: 0, fuentes: 0 };
    acc.total++;
    if (fila.confianza === "Verificado") acc.verificados++;
    else if (fila.confianza === "Estimado") acc.estimados++;
    else acc.sinDato++;
    porAnio.set(anio, acc);
  }
  for (const fila of db.prepare("SELECT COALESCE(NULLIF(trim(periodo), ''), 'Sin período') periodo FROM fuentes").all()) {
    const anios = [...String(fila.periodo).matchAll(/\b(20\d{2})\b/g)]
      .map((m) => m[1]).filter((a) => Number(a) <= 2026).sort();
    const anio = anios.at(-1) || "Sin período";
    const acc = porAnio.get(anio) || { anio, total: 0, verificados: 0, estimados: 0, sinDato: 0, fuentes: 0 };
    acc.fuentes++;
    porAnio.set(anio, acc);
  }
  const series = [...porAnio.values()]
    .sort((a, b) => a.anio.localeCompare(b.anio))
    .map((x) => ({ ...x, pctVerificado: x.total ? Math.round((x.verificados / x.total) * 100) : 0 }));
  const conAnio = series.filter((s) => /^20\d{2}$/.test(s.anio));
  const actual = conAnio.at(-1) || null;
  const anterior = conAnio.at(-2) || null;
  return {
    series,
    comparacion: actual && anterior
      ? [
          { etiqueta: "Datos registrados", anterior: anterior.total, actual: actual.total, unidad: "" },
          { etiqueta: "Fuentes declaradas", anterior: anterior.fuentes, actual: actual.fuentes, unidad: "" },
          { etiqueta: "Datos verificados", anterior: anterior.verificados, actual: actual.verificados, unidad: "" },
          { etiqueta: "Confianza verificada", anterior: anterior.pctVerificado, actual: actual.pctVerificado, unidad: " %" },
        ].map((x) => ({ ...x, delta: x.actual - x.anterior }))
      : [],
    periodos: { anterior: anterior?.anio || "", actual: actual?.anio || "" },
  };
}

/**
 * Matriz proyecto × campo para el mapa de calor de la ficha.
 * Cada celda resume la confianza del campo: Verificado, Estimado o Sin dato.
 */
export function matrizCobertura() {
  const filas = db.prepare(`
    SELECT p.n_o, p.codigo_del_proyecto AS codigo, p.nombre_del_proyecto AS nombre,
           d.id AS campo, d.campo AS nombre_campo,
           COALESCE(c.confianza, 'Sin dato') AS confianza,
           COALESCE(c.valor, '') AS valor
    FROM proyectos p
    CROSS JOIN diccionario d
    LEFT JOIN campos_ficha c ON c.n_o = p.n_o AND c.campo = d.id
    ORDER BY CAST(p.n_o AS INTEGER), d.id`).all();

  const campos = [...new Map(filas.map((f) => [f.campo, { id: f.campo, nombre: f.nombre_campo }])).values()];
  const proyectos = [];
  let actual = null;

  for (const f of filas) {
    if (!actual || actual.codigo !== f.codigo) {
      actual = { n_o: f.n_o, codigo: f.codigo, nombre: f.nombre, campos: [] };
      proyectos.push(actual);
    }
    const conValor = String(f.valor).trim() !== "";
    const estado = conValor && f.confianza === "Verificado" ? "Verificado"
      : conValor && f.confianza === "Estimado" ? "Estimado"
      : "Sin dato";
    actual.campos.push({ campo: f.campo, estado });
  }

  return { campos, proyectos };
}

/**
 * Señales para decidir qué proyectos conviene replicar y dónde intervenir.
 * No inventa datos: combina cobertura, confianza, brechas abiertas, fuentes
 * declaradas y responsables que ya están registrados en la base.
 */
export function decisionesPorProyecto(proyectos, vacios, discrepancias, camposFaltantes = []) {
  const codigoPorN = new Map(proyectos.map((p) => [Number(p.n_o), p.codigo]));
  const codigoDe = (fila) => fila.codigo || codigoPorN.get(Number(fila.n_o)) || String(fila.n_o || "Sin código");

  const vaciosAbiertos = new Map();
  for (const v of vacios.filter((x) => x.estado !== "Resuelto")) {
    const k = codigoDe(v);
    vaciosAbiertos.set(k, (vaciosAbiertos.get(k) || 0) + 1);
  }
  const discrepanciasAbiertas = new Map();
  for (const d of discrepancias.filter((x) => x.estado !== "Resuelta")) {
    const k = codigoDe(d);
    discrepanciasAbiertas.set(k, (discrepanciasAbiertas.get(k) || 0) + 1);
  }
  const datosPorProyecto = new Map();
  for (const d of db.prepare("SELECT n_o, COUNT(*) c FROM datos GROUP BY n_o").all()) {
    datosPorProyecto.set(Number(d.n_o), d.c);
  }
  const fuentesPorProyecto = new Map();
  for (const f of db.prepare("SELECT n_o_proyectos FROM fuentes").all()) {
    const ids = new Set(String(f.n_o_proyectos || "").split(/[^\d]+/).filter(Boolean).map(Number));
    for (const id of ids) fuentesPorProyecto.set(id, (fuentesPorProyecto.get(id) || 0) + 1);
  }

  const promedios = {
    cobertura: proyectos.length ? Math.round(proyectos.reduce((n, p) => n + Number(p.pct || 0), 0) / proyectos.length) : 0,
    verificado: proyectos.length ? Math.round(proyectos.reduce((n, p) => n + Number(p.pctVerificado || 0), 0) / proyectos.length) : 0,
  };
  const etiquetasCuadrante = {
    replicar: "Replicar",
    completar: "Completar ficha",
    verificar: "Reforzar verificación",
    atender: "Atender primero",
  };

  const ranking = proyectos.map((p) => {
    const v = vaciosAbiertos.get(p.codigo) || 0;
    const disc = discrepanciasAbiertas.get(p.codigo) || 0;
    const brechas = v + disc;
    const fuentes = fuentesPorProyecto.get(Number(p.n_o)) || 0;
    const datos = datosPorProyecto.get(Number(p.n_o)) || 0;
    const sobreCobertura = Number(p.pct || 0) >= promedios.cobertura;
    const sobreVerificacion = Number(p.pctVerificado || 0) >= promedios.verificado;
    const cuadrante = sobreCobertura && sobreVerificacion ? "replicar"
      : !sobreCobertura && sobreVerificacion ? "completar"
      : sobreCobertura && !sobreVerificacion ? "verificar"
      : "atender";
    const senales = [];
    if (sobreCobertura) senales.push("Cobertura sobre el promedio");
    if (sobreVerificacion) senales.push("Verificación sobre el promedio");
    if (brechas === 0) senales.push("Sin brechas abiertas");
    else if (brechas <= 2) senales.push("Pocas brechas abiertas");
    if (fuentes >= 3) senales.push(`${fuentes} fuentes documentales`);
    if (datos >= 10) senales.push(`${datos} datos registrados`);
    if (p.dueno && p.dueno !== "Sin dato") senales.push("Dueño de datos identificado");
    if (p.financiador && p.financiador !== "Sin dato") senales.push("Financiador identificado");

    return {
      codigo: p.codigo,
      nombre: p.nombre,
      n_o: p.n_o,
      pct: Number(p.pct || 0),
      pctVerificado: Number(p.pctVerificado || 0),
      vaciosAbiertos: v,
      discrepanciasAbiertas: disc,
      brechas,
      fuentes,
      datos,
      cuadrante,
      cuadranteLabel: etiquetasCuadrante[cuadrante],
      equilibrio: Math.round((Number(p.pct || 0) + Number(p.pctVerificado || 0)) / 2),
      senales,
    };
  }).sort((a, b) => b.equilibrio - a.equilibrio || a.brechas - b.brechas
    || b.pctVerificado - a.pctVerificado || a.codigo.localeCompare(b.codigo));

  const acciones = [];
  const mejor = ranking[0];
  if (mejor) acciones.push({
    tipo: "replicar",
    tituloCorto: "Replicar",
    titulo: `Replicar la ficha de ${mejor.codigo}`,
    detalle: `${mejor.nombre} · ${mejor.pct} % de cobertura y ${mejor.pctVerificado} % verificado, con ${mejor.brechas} ${mejor.brechas === 1 ? "brecha abierta" : "brechas abiertas"}.`,
    href: `#/ficha/${encodeURIComponent(mejor.codigo)}`,
    boton: "Ver ficha",
  });

  const campo = [...camposFaltantes]
    .filter((c) => Number(c.sinDato) > 0)
    .sort((a, b) => Number(b.sinDato) - Number(a.sinDato))[0];
  if (campo) acciones.push({
    tipo: "estandarizar",
    tituloCorto: "Estandarizar",
    titulo: `Estandarizar ${campo.campo} · ${campo.nombre}`,
    detalle: `Falta en ${campo.sinDato} de ${campo.total} proyectos. Responsable: ${campo.responsable || "Sin dato"}.`,
    href: "#/diccionario",
    boton: "Ver diccionario",
  });

  const peor = [...ranking].sort((a, b) => b.brechas - a.brechas || a.equilibrio - b.equilibrio)[0];
  if (peor && peor.brechas > 0) acciones.push({
    tipo: "atender",
    tituloCorto: "Intervenir",
    titulo: `Atender ${peor.codigo} primero`,
    detalle: `${peor.brechas} brechas abiertas (${peor.vaciosAbiertos} vacíos, ${peor.discrepanciasAbiertas} discrepancias).`,
    href: "#/calidad",
    boton: "Ir a calidad",
  });

  const sinFinanciador = proyectos.filter((p) => !p.financiador || p.financiador === "Sin dato").length;
  if (sinFinanciador) acciones.push({
    tipo: "completar",
    tituloCorto: "Completar",
    titulo: `Completar financiador en ${sinFinanciador} ${sinFinanciador === 1 ? "proyecto" : "proyectos"}`,
    detalle: "La regla de Capex exige financiador o patrocinador identificado en cada proyecto.",
    href: "#/cartera",
    boton: "Revisar cartera",
  });

  const fuentesContradichas = new Map();
  for (const d of discrepancias.filter((x) => x.estado !== "Resuelta")) {
    for (const f of [d.fuente_1, d.fuente_2]) {
      const k = texto(f);
      if (k) fuentesContradichas.set(k, (fuentesContradichas.get(k) || 0) + 1);
    }
  }
  const [fuente, veces] = [...fuentesContradichas.entries()].sort((a, b) => b[1] - a[1])[0] || [];
  if (fuente && veces) acciones.push({
    tipo: "revisar",
    tituloCorto: "Revisar fuente",
    titulo: `Revisar ${fuente.slice(0, 42)}`,
    detalle: `Aparece en ${veces} discrepancias abiertas como fuente enfrentada a otra fuente.`,
    href: "#/fuentes",
    boton: "Ver fuentes",
  });

  return { promedios, cuadrantes: etiquetasCuadrante, ranking, acciones };
}

export function informeCompleto() {
  const cobertura = coberturaGlobal();
  const proyectos = coberturaPorProyecto();
  const proyectosDetalle = db.prepare(`SELECT n_o, codigo_del_proyecto AS codigo, nombre_del_proyecto AS nombre, linea, estado,
    fecha_de_inicio, fecha_de_cierre, financiador_o_patrocinador AS financiador, preguntar_a_dueno_de_datos AS dueno
    FROM proyectos ORDER BY CAST(n_o AS INTEGER)`).all();
  const vacios = db.prepare(`SELECT v.id, p.codigo_del_proyecto AS codigo, v.n_o, v.proyecto, v.que_falta, v.preguntar_a, v.prioridad, v.estado
    FROM vacios v LEFT JOIN proyectos p ON p.n_o = v.n_o
    ORDER BY CASE v.prioridad WHEN 'Alta' THEN 0 WHEN 'Media' THEN 1 ELSE 2 END, CAST(v.n_o AS INTEGER), v.id`).all();
  const discrepancias = db.prepare(`SELECT d.id, p.codigo_del_proyecto AS codigo, d.n_o, d.proyecto, d.dato, d.fuente_1, d.valor_1, d.fuente_2, d.valor_2, d.estado
    FROM discrepancias d LEFT JOIN proyectos p ON p.n_o = d.n_o ORDER BY CAST(d.n_o AS INTEGER), d.id`).all();
  const indicadores = db.prepare("SELECT * FROM indicadores ORDER BY tanda, id").all();
  const fuentes = db.prepare("SELECT * FROM fuentes").all();
  // El diccionario que se muestra y se exporta es el v1 del entregable (27 campos).
  // La ficha operativa sigue usando los 22 campos base de la base de datos.
  const diccionario = diccionarioV1();
  const diccionarioBase = db.prepare("SELECT * FROM diccionario ORDER BY id").all();
  const datosRegistrados = db.prepare(`SELECT d.id, d.n_o, p.codigo_del_proyecto AS codigo, p.nombre_del_proyecto AS proyecto,
    p.linea, p.financiador_o_patrocinador AS financiador, d.componente, d.dato, d.valor, d.unidad, d.periodo, d.fuente, d.confianza, d.ruta
    FROM datos d LEFT JOIN proyectos p ON p.n_o = d.n_o ORDER BY CAST(d.n_o AS INTEGER), d.id`).all();
  const camposFaltantesData = camposFaltantes();
  const estrategia = decisionesEstrategicas();

  const vaciosAbiertos = vacios.filter((v) => v.estado !== "Resuelto").length;
  const discrepanciasAbiertas = discrepancias.filter((d) => d.estado !== "Resuelta").length;
  const indicadoresCalculables = indicadores.filter((i) => i.estado_dato === "Calculable").length;

  return {
    generado: new Date().toISOString(),
    corte: CORTE,
    cobertura,
    resumen: {
      proyectos: proyectos.length,
      lineas: new Set(proyectos.map((p) => p.linea)).size,
      fuentes: fuentes.length,
      datos: db.prepare("SELECT COUNT(*) c FROM datos").get().c,
      vacios: vacios.length,
      vaciosAbiertos,
      discrepancias: discrepancias.length,
      discrepanciasAbiertas,
      indicadores: indicadores.length,
      indicadoresCalculables,
      campos: diccionario.length,
      camposBase: diccionarioBase.length,
    },
    porLinea: porLinea(proyectos),
    porProyecto: proyectos,
    vaciosPorPrioridad: vaciosPorPrioridad(),
    camposFaltantes: camposFaltantesData,
    // Las decisiones visibles son estratégicas; la matriz de calidad queda disponible
    // para los análisis de calidad, pero deja de ser el centro del panel.
    decisiones: estrategia,
    estrategia,
    calidadDecisiones: decisionesPorProyecto(proyectos, vacios, discrepancias, camposFaltantesData),
    fuentesPorFormato: fuentesPorFormato(),
    fuentesPorConfiabilidad: fuentesPorConfiabilidad(),
    datosPorComponente: datosPorComponente(),
    evolucion: evolucionHistorica(),
    matrizCobertura: matrizCobertura(),
    proyectosMenorCobertura: [...proyectos].sort((a, b) => a.pct - b.pct).slice(0, 5),
    proyectosMayorCobertura: [...proyectos].sort((a, b) => b.pct - a.pct).slice(0, 5),
    vacios,
    discrepancias,
    indicadores,
    fuentes,
    diccionario,
    diccionarioBase,
    proyectosDetalle,
    datosRegistrados,
  };
}

/** Secciones que se pueden elegir al generar un Excel o una presentación. */
export const SECCIONES_EXPORTAR = [
  { id: "resumen", titulo: "Resumen ejecutivo", descripcion: "KPI y lectura general del corte" },
  { id: "cobertura", titulo: "Cobertura de la ficha", descripcion: "Confianza y campos por proyecto" },
  { id: "cartera", titulo: "Cartera de proyectos", descripcion: "Estado, dueño, financiador y avance" },
  { id: "fuentes", titulo: "Fuentes documentales", descripcion: "Origen, formato y confiabilidad" },
  { id: "calidad", titulo: "Vacíos y discrepancias", descripcion: "Brechas, responsables y prioridad" },
  { id: "indicadores", titulo: "Indicadores", descripcion: "Fórmula, línea base, meta y estado" },
  { id: "datos", titulo: "Datos cargados", descripcion: "Componentes y valores con su fuente" },
  { id: "diccionario", titulo: "Diccionario v1 · 27 campos", descripcion: "Definición, cambio, responsable y ejemplo de F01 a F27" },
  { id: "trazabilidad", titulo: "Mapa de trazabilidad", descripcion: "Recorrido de origen a destino" },
];

function texto(v) { return String(v ?? "").trim(); }

function coberturaDe(proyectos) {
  const total = proyectos.reduce((n, p) => n + (Number(p.total) || 0), 0);
  const verificados = proyectos.reduce((n, p) => n + (Number(p.verificados) || 0), 0);
  const estimados = proyectos.reduce((n, p) => n + (Number(p.estimados) || 0), 0);
  const sinDato = proyectos.reduce((n, p) => n + (Number(p.sinDato) || 0), 0);
  return {
    total, verificados, estimados, sinDato,
    pctLleno: total ? Math.round(((verificados + estimados) / total) * 100) : 0,
    pctVerificado: total ? Math.round((verificados / total) * 100) : 0,
  };
}

/**
 * Carga para los archivos de Excel y PowerPoint, con selección de contenido.
 * opciones: { proyecto: código o n_o, periodo: texto, secciones: [ids] }
 */
export function datosParaExportar(opciones = {}) {
  // Los exportables usan solo datos operativos: se excluyen las decisiones del entregable.
  const { decisiones: _decisiones, estrategia: _estrategia, ...informe } = informeCompleto();
  const todosDatos = db.prepare(`SELECT d.*, p.codigo_del_proyecto AS codigo
    FROM datos d LEFT JOIN proyectos p ON p.n_o = d.n_o
    ORDER BY CAST(d.n_o AS INTEGER), d.componente, d.dato`).all();

  const proyectoQuery = texto(opciones.proyecto);
  const periodoQuery = texto(opciones.periodo);
  const proyecto = proyectoQuery
    ? informe.porProyecto.find((p) => p.codigo === proyectoQuery || p.n_o === proyectoQuery || p.n_o === proyectoQuery.padStart(2, "0"))
    : null;
  const seccionesPedidas = Array.isArray(opciones.secciones) && opciones.secciones.length
    ? SECCIONES_EXPORTAR.filter((s) => opciones.secciones.includes(s.id))
    : SECCIONES_EXPORTAR;
  const idsSecciones = new Set(seccionesPedidas.map((s) => s.id));
  const n_o = proyecto?.n_o || "";

  const enPeriodo = (fila) => {
    if (!periodoQuery) return true;
    const agno = periodoQuery.match(/\d{4}/)?.[0] || "";
    const valor = texto(fila.periodo).toLowerCase();
    if (agno && valor.includes(agno)) return true;
    return valor.includes(periodoQuery.toLowerCase());
  };
  const enProyecto = (fila) => !n_o || fila.n_o === n_o;

  const porProyecto = (proyecto ? [proyecto] : informe.porProyecto).map((p) => ({
    ...p,
    ...(proyecto ? coberturaDe([proyecto]) : {}),
  }));
  const datos = todosDatos.filter((d) => enProyecto(d) && enPeriodo(d));
  const fuentes = (proyecto
    ? informe.fuentes.filter((f) => String(f.n_o_proyectos || "").split(/[^\d]+/).filter(Boolean).map(Number).includes(Number(proyecto.n_o)))
    : informe.fuentes).filter((f) => enPeriodo(f));
  const vacios = informe.vacios.filter((v) => enProyecto(v));
  const discrepancias = informe.discrepancias.filter((d) => enProyecto(d));

  const cobertura = proyecto ? coberturaDe([proyecto]) : informe.cobertura;
  const resumen = {
    ...informe.resumen,
    proyectos: porProyecto.length,
    fuentes: fuentes.length,
    datos: datos.length,
    vacios: vacios.length,
    vaciosAbiertos: vacios.filter((v) => v.estado !== "Resuelto").length,
    discrepancias: discrepancias.length,
    discrepanciasAbiertas: discrepancias.filter((d) => d.estado !== "Resuelta").length,
  };

  const kpis = [
    { etiqueta: "Proyectos", valor: resumen.proyectos, color: "#0047AB" },
    { etiqueta: "Cobertura", valor: `${cobertura.pctLleno} %`, color: "#0047AB" },
    { etiqueta: "Verificado", valor: `${cobertura.pctVerificado} %`, color: "#1E7B4B" },
    { etiqueta: "Sin dato", valor: cobertura.sinDato, color: "#8A93A8" },
    { etiqueta: "Vacíos abiertos", valor: resumen.vaciosAbiertos, color: "#B26A00" },
    { etiqueta: "Discrepancias", valor: resumen.discrepanciasAbiertas, color: "#B3261E" },
    { etiqueta: "Indicadores", valor: resumen.indicadores, color: "#1E7B4B" },
    { etiqueta: "Fuentes", valor: fuentes.length, color: "#0047AB" },
  ];

  const seccionesSlide = seccionesPedidas.map((s) => {
    if (s.id === "resumen") return { ...s, kpis };
    if (s.id === "cartera") return {
      ...s,
      items: porProyecto.slice(0, 14).map((p) => ({
        Código: p.codigo, Proyecto: p.nombre, Estado: p.estado,
        Dueño: p.dueno, Financiador: p.financiador, Cobertura: `${p.pct} %`,
      })),
    };
    if (s.id === "fuentes") return {
      ...s,
      items: fuentes.slice(0, 14).map((f) => ({
        Fuente: f.archivo_o_fuente, Formato: f.formato, Periodo: f.periodo,
        Confiabilidad: f.confiabilidad, Aporta: texto(f.que_aporta).slice(0, 90),
      })),
    };
    if (s.id === "calidad") return {
      ...s,
      items: [
        ...vacios.filter((v) => v.estado !== "Resuelto").slice(0, 8).map((v) => ({
          Tipo: "Vacío", Proyecto: v.codigo, Detalle: v.que_falta, Responsable: v.preguntar_a, Prioridad: v.prioridad,
        })),
        ...discrepancias.filter((d) => d.estado !== "Resuelta").slice(0, 8).map((d) => ({
          Tipo: "Discrepancia", Proyecto: d.codigo, Detalle: d.dato, Responsable: "Dueño de datos", Prioridad: "—",
        })),
      ],
    };
    if (s.id === "indicadores") return {
      ...s,
      nota: "Indicadores operativos registrados en la base, con estado, responsable y fuente.",
      items: informe.indicadores.map((i) => ({
        ID: i.id, Indicador: i.indicador, Nivel: i.nivel,
        Pregunta: texto(i.pregunta).slice(0, 120), Estado: i.estado_dato,
        Dueño: i.dueno, Fuente: texto(i.fuente_campos).slice(0, 60),
      })),
    };
    if (s.id === "datos") return {
      ...s,
      items: datos.slice(0, 14).map((d) => ({
        Proyecto: d.codigo || d.n_o, Componente: d.componente, Dato: d.dato,
        Periodo: d.periodo, Fuente: texto(d.fuente).slice(0, 70), Confianza: d.confianza,
      })),
    };
    if (s.id === "diccionario") return {
      ...s,
      items: informe.diccionario.map((c) => ({
        ID: c.id, Campo: c.campo, Definición: texto(c.definicion).slice(0, 150),
        Tipo: c.tipo, Obligatorio: c.obligatorio, Responsable: c.responsable,
        Estado: c.estado, Cambio: c.cambio,
      })),
    };
    if (s.id === "trazabilidad") return {
      ...s,
      items: [
        { Etapa: "Origen", Qué: "Fuentes documentales y sistemas", Responsable: "Dueño de la fuente" },
        { Etapa: "Captura", Qué: "Datos y componentes", Responsable: "Responsable del proyecto" },
        { Etapa: "Registro", Qué: "Ficha base F01–F22 + ampliación F23–F27", Responsable: "Responsable de campo" },
        { Etapa: "Validación", Qué: "Vacíos y discrepancias", Responsable: "Dueño de datos" },
        { Etapa: "Indicadores", Qué: "Compilación y medición", Responsable: "Dueño del indicador" },
        { Etapa: "Destino", Qué: "Tableros, reportes y asistente", Responsable: "Equipo de datos" },
      ],
    };
    return { ...s, items: porProyecto.slice(0, 10).map((p) => ({ Código: p.codigo, Verificado: p.verificados, Estimado: p.estimados, "Sin dato": p.sinDato })) };
  });

  const descripcion = [
    proyecto ? proyecto.nombre : "Toda la cartera de Capex Proyectos",
    periodoQuery ? `Período: ${periodoQuery}` : "Todos los períodos registrados",
    `${seccionesPedidas.length} secciones`,
  ].join(" · ");

  return {
    ...informe,
    generado: new Date().toISOString(),
    titulo: proyecto ? `Informe de ${proyecto.nombre}` : "Informe operativo de trazabilidad y calidad",
    subtitulo: "Datos operativos, cobertura, brechas y recorrido de cada fuente · FUNCAPEX",
    alcance: {
      proyecto: proyecto?.codigo || "",
      nombreProyecto: proyecto?.nombre || "Toda la cartera",
      periodo: periodoQuery || "Todos los períodos",
      descripcion,
    },
    periodo: { consultado: periodoQuery, descripcion: periodoQuery || "Todos los períodos registrados" },
    seleccion: {
      proyecto: proyecto?.codigo || "",
      periodo: periodoQuery,
      secciones: seccionesPedidas.map((s) => s.id),
      descripcion,
    },
    kpis,
    secciones: seccionesSlide,
    porProyecto,
    cobertura,
    resumen,
    datos,
    fuentes,
    vacios,
    discrepancias,
  };
}

/** Opciones disponibles para el selector de exportación. */
export function opcionesExportar() {
  const filas = db.prepare("SELECT DISTINCT periodo FROM datos WHERE periodo IS NOT NULL AND trim(periodo) <> ''").all();
  const anios = new Set();
  for (const fila of filas) {
    for (const m of String(fila.periodo).matchAll(/\b(20\d{2})\b/g)) anios.add(m[1]);
  }
  const aniosOrdenados = [...anios].sort((a, b) => b.localeCompare(a));
  const periodos = [
    ...aniosOrdenados,
    "2026 (ene–sep)",
    "2026 (ene–oct)",
    "2025",
    "2024",
  ].filter((v, i, arr) => arr.indexOf(v) === i);
  return {
    proyectos: db.prepare("SELECT codigo_del_proyecto AS codigo, nombre_del_proyecto AS nombre FROM proyectos ORDER BY CAST(n_o AS INTEGER)").all(),
    periodos,
    secciones: SECCIONES_EXPORTAR,
  };
}
