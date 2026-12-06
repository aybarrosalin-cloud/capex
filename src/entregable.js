// Lectura del entregable Sprint 2 congelado en data/seed/entregable-v3.json.
// Es la fuente de verdad del Diccionario v1 (27 campos), el catálogo de
// indicadores en lenguaje sencillo y las decisiones de negocio pendientes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./db.js";

const RUTA = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "seed", "entregable-v3.json");
let cache = null;

const texto = (v) => String(v ?? "").trim();
const numero = (v) => Number(String(v ?? "").replace(/[^\d.-]/g, "")) || 0;
const cortar = (v, n) => {
  const t = texto(v);
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

export function entregable() {
  if (!cache) cache = JSON.parse(fs.readFileSync(RUTA, "utf8"));
  return cache;
}

/** Devuelve una hoja del entregable localizándola por prefijo (los nombres traen acentos). */
function hoja(prefijo) {
  const clave = Object.keys(entregable().hojas).find((k) => k.startsWith(prefijo));
  return entregable().hojas[clave] || [];
}

function tabla(prefijo, primeraColumna) {
  const filas = hoja(prefijo);
  const inicio = filas.findIndex((f) => texto(f[0]) === primeraColumna);
  if (inicio < 0) return { cabecera: [], filas: [] };
  const cabecera = filas[inicio].map(texto);
  const datos = filas.slice(inicio + 1).map((f) => Object.fromEntries(cabecera.map((c, i) => [c, f[i] ?? ""])))
    .filter((f) => Object.values(f).some((v) => texto(v) !== ""));
  return { cabecera, filas: datos };
}

const val = (fila, ...claves) => {
  for (const clave of claves) {
    if (clave in fila && texto(fila[clave]) !== "") return texto(fila[clave]);
  }
  return "";
};

/** 27 campos F01–F27 del Diccionario v1, con todas las columnas del Excel. */
export function diccionarioV1() {
  return tabla("2 Diccionario", "ID").filas
    .filter((f) => /^F\d{2}$/.test(val(f, "ID")))
    .map((f) => {
      const id = val(f, "ID");
      return {
        id,
        campo: val(f, "Campo"),
        definicion: val(f, "Definición", "Definicion"),
        tipo: val(f, "Tipo"),
        valores_validos: val(f, "Valores válidos", "Valores validos"),
        obligatorio: val(f, "Obligatorio"),
        fuente: val(f, "Fuente"),
        responsable: val(f, "Responsable"),
        sensible: val(f, "Sensible"),
        equivalente_en_business_central: val(f, "Equivalente en Business Central"),
        ejemplo: val(f, "Ejemplo"),
        estado: val(f, "Estado"),
        cambio: val(f, "Cambio"),
        que_cambia_y_por_que: val(f, "Qué cambia y por qué (lo que se vio en los 17 proyectos)", "Que cambia y por qué (lo que se vio en los 17 proyectos)"),
        es_base: Number(id.slice(1)) <= 22,
        grupo: Number(id.slice(1)) <= 22 ? "Ficha base F01–F22" : "Ampliación F23–F27",
      };
    });
}

/** 16 indicadores del catálogo, con la explicación en lenguaje sencillo. */
export function indicadoresV1() {
  return tabla("3 Indicadores", "ID").filas
    .filter((f) => /^IND-\d{2}$/.test(val(f, "ID")))
    .map((f) => {
      const comun = val(f, "¿Lo propongo común?", "Lo propongo común?");
      const lote = val(f, "Lote (acta 30-oct)");
      const aprobado = comun === "Sí" && /Lote/.test(lote);
      return {
        id: val(f, "ID"),
        indicador: val(f, "Indicador"),
        nivel: val(f, "Nivel"),
        comun,
        por_que: val(f, "Por qué sí o por qué no", "Por que si o por que no"),
        hay_dato: val(f, "¿Hay dato hoy?", "Hay dato hoy?"),
        detalle: val(f, "Qué hay y qué falta", "Que hay y que falta"),
        valor_partida: val(f, "Valor de partida"),
        lote,
        pregunta_simple: val(f, "¿De qué trata? (simple)", "De qué trata? (simple)"),
        para_que: val(f, "¿Para qué sirve?", "Para qué sirve?"),
        aprobado,
        accion: aprobado ? "Usar" : comun === "Sí" ? "Pendiente de lote" : "No común",
      };
    });
}

const DECISION_CONTEXTOS = {
  1: { area: "Operaciones", impacto: "Alta", para_que: "Saber quién paga y cómo se ejecuta cada proyecto.", href: "#/diccionario", boton: "Ver F08 y F24" },
  2: { area: "Operaciones", impacto: "Media", para_que: "Evitar estados confusos cuando el proyecto cambia de fase.", href: "#/diccionario", boton: "Ver F05" },
  3: { area: "Confianza", impacto: "Alta", para_que: "Saber qué cifras tienen un documento detrás.", href: "#/calidad", boton: "Ver calidad" },
  4: { area: "Medición", impacto: "Media", para_que: "Comparar personas, empresas y horas con la misma unidad.", href: "#/indicadores", boton: "Ver indicadores" },
  5: { area: "Operaciones", impacto: "Alta", para_que: "Dar seguimiento a las partes de un proyecto sin duplicarlo.", href: "#/diccionario", boton: "Ver F27" },
  6: { area: "Medición", impacto: "Alta", para_que: "Medir resultados con 11 indicadores acordados.", href: "#/indicadores", boton: "Ver catálogo" },
  7: { area: "Estrategia", impacto: "Media", para_que: "Tener líneas estratégicas validadas por la Dirección.", href: "#/cartera", boton: "Ver cartera" },
  8: { area: "Tecnología", impacto: "Media", para_que: "Saber cuándo se podrá usar el número de proyecto del ERP.", href: "#/diccionario", boton: "Ver F21" },
  9: { area: "Estrategia", impacto: "Alta", para_que: "Evitar que el BootCamp aparezca en dos proyectos distintos.", href: "#/cartera", boton: "Ver cartera" },
  10: { area: "Tecnología", impacto: "Alta", para_que: "Definir dónde se guarda y se consulta la información.", href: "#/inicio", boton: "Ver sistema" },
  11: { area: "Operaciones", impacto: "Alta", para_que: "Que el código de la etapa no cambie al registrar los datos.", href: "#/diccionario", boton: "Ver F01" },
};

function estadoCorto(estado) {
  if (/pendiente/i.test(estado)) return "Pendiente";
  if (/aprobad/i.test(estado)) return "Aprobada";
  if (/resuelt/i.test(estado)) return "Resuelta";
  if (/decidid/i.test(estado)) return "Decidida";
  return "Decidida";
}

/** 11 decisiones del entregable: 3 pendientes y 8 ya tomadas. */
export function decisionesV1() {
  const filas = hoja("4 Decisiones");
  const inicio = filas.findIndex((f) => texto(f[0]) === "#");
  let grupo = "Pendiente";
  const salida = [];
  for (const fila of filas.slice(inicio + 1)) {
    const numeroDecision = texto(fila[0]);
    if (numeroDecision === "PENDIENTES") { grupo = "Pendiente"; continue; }
    if (numeroDecision === "DECIDIDAS") { grupo = "Decidida"; continue; }
    if (!/^\d+$/.test(numeroDecision)) continue;
    const id = Number(numeroDecision);
    const contexto = DECISION_CONTEXTOS[id] || { area: "Operaciones", impacto: "Media", para_que: "", href: "#/decisiones", boton: "Ver detalle" };
    const estado = texto(fila[5]);
    salida.push({
      numero: id,
      codigo: `D${String(id).padStart(2, "0")}`,
      pregunta: texto(fila[1]),
      propuesta: texto(fila[2]),
      responsable: texto(fila[3]),
      cuando: texto(fila[4]),
      estado,
      estadoCorto: estadoCorto(estado),
      grupo,
      pendiente: grupo === "Pendiente",
      ...contexto,
    });
  }
  return salida;
}

export function cifrasV1() {
  return tabla("7 Cifras", "Proyecto").filas.map((f) => ({
    proyecto: val(f, "Proyecto"),
    tipo: val(f, "Tipo"),
    anio: val(f, "Año", "Anio"),
    numero: numero(val(f, "Número", "Numero")),
    unidad: val(f, "Unidad"),
  }));
}

export function huecosV1() {
  return tabla("8 Huecos", "Proyecto").filas.map((f) => ({
    proyecto: val(f, "Proyecto"),
    casilla: val(f, "Casilla"),
    que_pasa: val(f, "Qué pasa", "Que pasa"),
    quien: val(f, "A quién preguntar", "A quien preguntar"),
    pregunta: val(f, "Pregunta lista para usar"),
  }));
}

export function comparacionV1() {
  return tabla("9 Comparación", "Proyecto").filas
    .filter((f) => /^\d+$/.test(val(f, "Huecos que hay")) || /^\d+$/.test(texto(Object.values(f)[1])))
    .map((f) => {
      const valores = Object.values(f).map(texto);
      return { proyecto: valores[0], huecos: numero(valores[1]), lectura: valores[2] };
    });
}

export function codigosV1() {
  return tabla("10 Abreviaturas", "N.º").filas.map((f) => {
    const valores = Object.values(f).map(texto);
    return {
      n: valores[0],
      proyecto: valores[1],
      abreviatura: valores[2],
      anio: valores[3],
      codigo: valores[4],
      origen: valores[5],
    };
  }).filter((c) => /^\d+$/.test(c.n));
}

export function registroMaestroV1() {
  return tabla("11 Registro", "Parte").filas.map((f) => {
    const valores = Object.values(f).map(texto);
    return { parte: valores[0], que_hace: valores[1], estado: valores[2] };
  }).filter((r) => r.parte && !/Quién puede/i.test(r.parte));
}

function conteosOperativos() {
  const total = db.prepare("SELECT COUNT(*) c FROM proyectos").get().c;
  const sinInversion = db.prepare("SELECT COUNT(*) c FROM campos_ficha WHERE campo = 'F17' AND (trim(valor) = '' OR confianza = 'Sin dato')").get().c;
  const conDueno = db.prepare("SELECT COUNT(*) c FROM proyectos WHERE trim(preguntar_a_dueno_de_datos) <> '' AND preguntar_a_dueno_de_datos <> 'Sin dato'").get().c;
  const recurrentes = db.prepare("SELECT COUNT(*) c FROM proyectos WHERE lower(modalidad) LIKE '%recurren%' OR lower(estado) LIKE '%recurren%'").get().c;
  const menores = db.prepare("SELECT COUNT(*) c FROM proyectos WHERE incluye_menores LIKE 'Sí%'").get().c;
  return { proyectos: total, inversionEjecutadaSinDato: sinInversion, conDuenoDatos: conDueno, recurrentes, menores };
}

const cifra = (cifras, nombre, tipo, unidad) => cifras.find((c) => c.proyecto.includes(nombre) && c.tipo === tipo && c.unidad.includes(unidad));

/** Oportunidades de negocio: qué repetir, escalar y dónde invertir. */
export function oportunidadesEstrategicas() {
  const cifras = cifrasV1();
  const academ = cifras.filter((c) => c.proyecto.includes("Academia"));
  const futuros = cifras.filter((c) => c.proyecto.includes("Futuros"));
  const cometas = cifras.filter((c) => c.proyecto.includes("Cometas"));
  const visitas = academ.find((c) => c.tipo === "Resultado" && c.unidad.includes("estudiantes en visitas") && c.unidad.includes("acumulado"))
    || academ.filter((c) => c.tipo === "Resultado" && c.unidad.includes("estudiantes en visitas")).sort((a, b) => b.numero - a.numero)[0];
  const pasantes = academ.find((c) => c.unidad.includes("pasantes COOP"));
  const graduados = futuros.find((c) => c.unidad.includes("acumulados"));
  const aulas = cometas.find((c) => c.unidad.includes("aulas"));
  const presupuesto = cometas.find((c) => c.tipo.includes("Inversión"));
  const inversionAcadem = academ.filter((c) => c.tipo.includes("Inversión")).reduce((n, c) => n + c.numero, 0);

  return [
    {
      tipo: "Repetir",
      titulo: "Repetir Academia–Empresa",
      sub: "Es recurrente, tiene aliados y deja resultados medibles.",
      metricas: [
        { valor: String(visitas?.numero || 0), etiqueta: "estudiantes en visitas 2024–2026" },
        { valor: String(pasantes?.numero || 0), etiqueta: "personas en práctica" },
        { valor: `RD$${(inversionAcadem / 1_000_000).toFixed(2)} M`, etiqueta: "aprobados 2025–2027" },
      ],
      por_que: "Hay 225 estudiantes en visitas, 11 empresas vinculadas y 3 de 7 personas en práctica contratadas. Es el mejor candidato a reproducir con otra universidad.",
      que_hacer: "Repetir el modelo con una segunda universidad y pedir el gasto ejecutado por año a Contabilidad.",
      href: "#/ficha/PRY-2019-001",
      boton: "Ver ficha",
      color: "verde",
    },
    {
      tipo: "Escalar",
      titulo: "Escalar Futuros Empresarios",
      sub: "Crece año tras año y ya suma tres financiadores.",
      metricas: [
        { valor: (graduados?.numero || 0).toLocaleString("es-DO"), etiqueta: "graduandos 2013–2025" },
        { valor: "123", etiqueta: "graduandos en 2025" },
        { valor: "3", etiqueta: "financiadores" },
      ],
      por_que: "El programa lleva 13 ediciones y tiene CZFS, INFOTEP y AFP Siembra. Falta una meta propia y una partida separada para darle seguimiento.",
      que_hacer: "Pedir a Alfredo Torres la meta anual y a Contabilidad la partida y el gasto por edición.",
      href: "#/ficha/PRY-2013-001",
      boton: "Ver ficha",
      color: "azul",
    },
    {
      tipo: "Invertir",
      titulo: "Invertir con aliados en Cometas",
      sub: "La obra es grande, pero el aporte de Capex aún no está claro.",
      metricas: [
        { valor: String(aulas?.numero || 16), etiqueta: "aulas previstas" },
        { valor: "164", etiqueta: "personas en el comedor" },
        { valor: "RD$115 M", etiqueta: "presupuesto del MINERD" },
      ],
      por_que: "El MINERD pone RD$115,247,144.09; no se sabe cuánto aporta FUNCAPEX ni si Capex ejecutará la obra.",
      que_hacer: "Confirmar con Marcos y Contabilidad el aporte de FUNCAPEX, las cotizaciones recibidas y la fecha de cierre.",
      href: "#/cartera",
      boton: "Ver cartera",
      color: "naranja",
    },
  ];
}

/** Preguntas y gestiones de la semana, en lenguaje de trabajo. */
export function estaSemana() {
  const decisiones = decisionesV1().filter((d) => d.pendiente);
  const huecos = huecosV1();
  const inversion = huecos.find((h) => h.casilla === "Inversión ejecutada" && h.proyecto.includes("Academia"));
  const meta = huecos.find((h) => h.casilla === "Meta propia");
  const acciones = decisiones.map((d) => ({
    titulo: cortar(d.pregunta, 78),
    por_que: d.para_que,
    quien: d.responsable,
    cuando: d.cuando,
    tipo: d.area,
    impacto: d.impacto,
    href: d.href,
    boton: d.boton,
    referencia: d.codigo,
  }));
  if (inversion) acciones.push({
    titulo: "Pedir la inversión ejecutada de los 3 proyectos revisados",
    por_que: "Falta en las tres fichas y es la pregunta que más se repite; sin ella no se puede rendir cuentas.",
    quien: inversion.quien,
    cuando: "Esta semana",
    tipo: "Finanzas",
    impacto: "Alta",
    href: "#/calidad",
    boton: "Ver vacíos",
    referencia: "HU-01",
  });
  if (meta) acciones.push({
    titulo: "Fijar la meta propia de Futuros Empresarios",
    por_que: "Hoy solo existe la meta de toda la línea, así que el proyecto no se puede evaluar por separado.",
    quien: meta.quien,
    cuando: "Esta semana",
    tipo: "Operaciones",
    impacto: "Media",
    href: "#/ficha/PRY-2013-001",
    boton: "Ver ficha",
    referencia: "HU-03",
  });
  return acciones;
}

/** Panel completo de decisiones estratégicas, Separado de la calidad de datos. */
export function decisionesEstrategicas() {
  const decisiones = decisionesV1();
  const indicadores = indicadoresV1();
  const huecos = huecosV1();
  const pendientes = decisiones.filter((d) => d.pendiente);
  const decididas = decisiones.filter((d) => !d.pendiente);
  const aprobados = indicadores.filter((i) => i.aprobado).length;
  const operativos = conteosOperativos();

  return {
    origen: {
      archivo: entregable().origen,
      corte: "12-nov-2026",
      nota: "Decisiones e indicadores vienen del entregable Sprint 2 v3; los conteos de cartera vienen de la base operativa de la aplicación.",
    },
    resumen: {
      pendientes: pendientes.length,
      decididas: decididas.length,
      decisiones: decisiones.length,
      indicadores: indicadores.length,
      indicadoresAprobados: aprobados,
      huecosPiloto: huecos.length,
      ...operativos,
    },
    pendientes,
    decididas,
    indicadores,
    oportunidades: oportunidadesEstrategicas(),
    estaSemana: estaSemana(),
    huecos,
    comparacion: comparacionV1(),
    codigos: codigosV1(),
    registroMaestro: registroMaestroV1(),
    flujo: [
      { paso: "01", titulo: "Pregunta", detalle: "Una decisión concreta, con dueño y fecha." },
      { paso: "02", titulo: "Decide", detalle: "Se escribe la respuesta y queda registrada." },
      { paso: "03", titulo: "Acción", detalle: "La respuesta se convierte en una gestión de la semana." },
      { paso: "04", titulo: "Resultado", detalle: "Un indicador sencillo dice si sirvió." },
    ],
  };
}
