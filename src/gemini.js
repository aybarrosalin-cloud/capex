// Integración opcional con Gemini. La clave se lee solo en el servidor desde .env.
// El asistente local sigue siendo la fuente de los datos y de los permisos;
// Gemini solo reescribe esa respuesta verificada en lenguaje más claro.
import { loadEnv } from "./env.js";

loadEnv();

const MODELO_POR_DEFECTO = "gemini-4-hydrogen";
const ENDPOINT = process.env.GEMINI_ENDPOINT || "https://generativelanguage.googleapis.com/v1beta/interactions";
const REVISION = "2026-05-20";
const TERMINOS_PROHIBIDOS = /\b(piloto|pilotos|tanda|tandas)\b/i;
const MENSAJE_PERMISO = "Tu rol no puede hacer esto";

const INSTRUCCIONES = [
  "Eres el asistente de datos de FUNCAPEX. Respondes siempre en español, de forma clara y breve.",
  "Trabajas únicamente con el bloque CONTEXTO VERIFICADO que te envía el sistema. Ese bloque ya fue filtrado según el rol del usuario.",
  "No inventes cifras, nombres, fechas, fuentes ni proyectos. Si el contexto no contiene el dato, dilo explícitamente.",
  "No mezcles cifras del entregable con cifras operativas en una sola métrica; si aparecen, distingue su origen.",
  "Reglas obligatorias: un campo sin valor se marca «Sin dato» y se dice a quién preguntar; los menores solo se publican como totales agregados (Ley 172-13); todo capex lleva financiador.",
  "No uses las palabras 'piloto', 'pilotos', 'tanda' ni 'tandas'.",
  `Si el contexto contiene «${MENSAJE_PERMISO}», devuelve exactamente ese mensaje como respuesta y no agregues nada más.`,
  "Devuelve un objeto JSON con: respuesta (cadena) y sugerencias (arreglo de 3 a 4 preguntas cortas en español).",
].join("\n");

const ESQUEMA = {
  type: "object",
  properties: {
    respuesta: { type: "string", description: "Respuesta clara al usuario, sin cambiar ningún dato del contexto." },
    sugerencias: { type: "array", items: { type: "string" }, description: "Preguntas sugeridas para continuar." },
  },
  required: ["respuesta", "sugerencias"],
};

/** Estado público de la integración. Nunca devuelve la clave. */
export function estadoGemini() {
  const clave = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  return {
    habilitado: Boolean(clave),
    proveedor: "Gemini",
    modelo: String(process.env.GEMINI_MODEL || MODELO_POR_DEFECTO).trim(),
  };
}

function recorte(valor, max = 240) {
  const texto = String(valor ?? "").replace(/\s+/g, " ").trim();
  return texto.length > max ? texto.slice(0, max - 1).trimEnd() + "…" : texto;
}

/** Reduce el tamaño del contexto sin perder los datos que sustentan la respuesta. */
function podar(valor, filas = 10, texto = 240, nivel = 0) {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "string") return recorte(valor, texto);
  if (typeof valor === "number" || typeof valor === "boolean") return valor;
  if (Array.isArray(valor)) {
    return valor.slice(0, filas).map((v) => podar(v, Math.min(filas, 6), Math.round(texto / 2), nivel + 1));
  }
  if (typeof valor === "object") {
    if (nivel > 4) return "[detalle omitido]";
    const salida = {};
    for (const [clave, v] of Object.entries(valor).slice(0, 14)) {
      salida[clave] = podar(v, filas, texto, nivel + 1);
    }
    return salida;
  }
  return recorte(valor, texto);
}

function textoDe(payload) {
  const posibles = [
    payload?.interaction?.output_text,
    payload?.output_text,
    payload?.outputText,
    payload?.interaction?.outputText,
  ];
  for (const texto of posibles) {
    if (typeof texto === "string" && texto.trim()) return texto;
  }
  const pasos = payload?.interaction?.steps || payload?.steps || [];
  for (const paso of pasos) {
    for (const parte of paso?.content || []) {
      if (typeof parte?.text === "string" && parte.text.trim()) return parte.text;
    }
  }
  const error = payload?.error?.message || payload?.message;
  if (error) throw new Error(`Gemini: ${recorte(error, 200)}`);
  throw new Error("Gemini devolvió una respuesta sin texto");
}

function parsearRespuesta(texto) {
  let crudo = texto.trim();
  const cerca = crudo.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (cerca) crudo = cerca[1].trim();
  const objeto = JSON.parse(crudo);
  if (!objeto || typeof objeto.respuesta !== "string" || !objeto.respuesta.trim()) {
    throw new Error("Gemini devolvió un JSON sin respuesta");
  }
  return objeto;
}

/**
 * Reescribe con Gemini una respuesta ya calculada por el motor local.
 * Si falla, el servidor usa la respuesta local sin exponer el error al navegador.
 */
export async function responderConGemini({ pregunta, local, user }) {
  const estado = estadoGemini();
  if (!estado.habilitado) throw new Error("Gemini no está configurado");

  const contextoVerificado = {
    pregunta: recorte(pregunta, 600),
    corte: local.corte || "",
    intencion: local.intencion || "",
    respuestaDelSistema: recorte(local.respuesta || "", 4000),
    datos: local.datos ? podar(local.datos) : null,
    tabla: local.tabla ? podar(local.tabla, 12, 200) : null,
    fuentes: local.fuentes ? podar(local.fuentes, 8, 200) : null,
    enlaces: local.enlaces ? podar(local.enlaces, 5, 160) : null,
    rol: user?.rol || "Sin rol",
    sugerenciasDelSistema: local.sugerencias || [],
  };

  const cuerpo = {
    model: estado.modelo,
    input: [
      "Reescribe la respuesta verificada del sistema en lenguaje claro para el usuario.",
      "Mantén todas las cifras, códigos, nombres y fuentes exactamente como aparecen.",
      "Pregunta del usuario:",
      recorte(pregunta, 600),
      "CONTEXTO VERIFICADO:",
      JSON.stringify(contextoVerificado, null, 2),
    ].join("\n\n"),
    system_instruction: INSTRUCCIONES,
    response_format: { type: "text", mime_type: "application/json", schema: ESQUEMA },
    generation_config: { max_output_tokens: 1200 },
    store: false,
  };

  const clave = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  const respuestaHttp = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": clave,
      "Api-Revision": REVISION,
    },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(25000),
  });

  const textoCrudo = await respuestaHttp.text();
  if (!respuestaHttp.ok) {
    throw new Error(`Gemini respondió ${respuestaHttp.status}: ${recorte(textoCrudo, 200)}`);
  }

  let payload;
  try {
    payload = JSON.parse(textoCrudo);
  } catch {
    throw new Error("Gemini devolvió una respuesta que no es JSON");
  }

  const objeto = parsearRespuesta(textoDe(payload));
  const respuesta = objeto.respuesta.trim();
  const sugerencias = Array.isArray(objeto.sugerencias)
    ? objeto.sugerencias.filter((s) => typeof s === "string" && s.trim()).slice(0, 4).map((s) => recorte(s, 140))
    : [];

  if (TERMINOS_PROHIBIDOS.test(respuesta) || sugerencias.some((s) => TERMINOS_PROHIBIDOS.test(s))) {
    throw new Error("Gemini devolvió terminología no permitida");
  }

  return {
    respuesta,
    sugerencias: sugerencias.length ? sugerencias : (local.sugerencias || []),
    proveedor: "Gemini",
    modelo: estado.modelo,
  };
}
