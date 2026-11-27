// Integración opcional con Gemini (modelo de capa gratuita). La clave se lee solo
// en el servidor desde .env. El asistente local decide datos y permisos; Gemini
// solo redacta una respuesta verificada usando la instantánea completa del ERP.
import { loadEnv } from "./env.js";
import { contextoCompleto, esDelERP, esPlaneacion, RESPUESTA_FUERA_DE_ERP } from "./agente.js";

loadEnv();

const MODELO_POR_DEFECTO = "gemini-3.5-flash-lite";
const ENDPOINT = process.env.GEMINI_ENDPOINT || "https://generativelanguage.googleapis.com/v1beta/interactions";
const REVISION = "2026-05-20";
const TERMINOS_PROHIBIDOS = /\b(piloto|pilotos|tanda|tandas)\b/i;
const MENSAJE_PERMISO = "Tu rol no puede hacer esto";

const INSTRUCCIONES = [
  "Eres el asistente del ERP de FUNCAPEX. Respondes siempre en español, de forma clara y breve.",
  "Solo atiendes asuntos de este ERP: cartera de proyectos, ficha de campos, datos operativos, fuentes, vacíos, discrepancias, indicadores, diccionario, roles, auditoría cuando el rol lo permite, informes y exportación.",
  "Si la pregunta no está relacionada con ese ERP, devuelve exactamente como respuesta: «" + RESPUESTA_FUERA_DE_ERP + "». No agregues nada más.",
  "Trabajas únicamente con el bloque CONTEXTO VERIFICADO que te envía el sistema. Contiene todos los proyectos y está filtrado según el rol del usuario.",
  "No inventes cifras, nombres, fechas, fuentes ni proyectos. Si el contexto no contiene el dato, dilo explícitamente.",
  "No mezcles cifras del entregable con cifras operativas en una sola métrica; si aparecen, distingue su origen.",
  "Cuando el modo sea planeacion, usa los resultados del ERP como insumo y separa la respuesta en dos partes: «Datos verificados» y «Propuesta». En la propuesta no presentes nada como dato existente: si falta un valor, escribe «por definir» sin números. No inventes cifras, fechas, fuentes ni responsables; todo capex nuevo lleva financiador y los menores solo se publican como totales.",
  "Reglas obligatorias: un campo sin valor se marca «Sin dato» y se dice a quién preguntar; los menores solo se publican como totales agregados (Ley 172-13); todo capex lleva financiador.",
  "No uses las palabras 'piloto', 'pilotos', 'tanda' ni 'tandas'.",
  `Si el contexto contiene «${MENSAJE_PERMISO}», devuelve exactamente ese mensaje como respuesta y no agregues nada más.`,
  "Devuelve un objeto JSON con: respuesta (cadena) y sugerencias (arreglo de 3 a 4 preguntas cortas, todas sobre el ERP).",
].join("\n");

const ESQUEMA = {
  type: "object",
  properties: {
    respuesta: { type: "string", description: "Respuesta clara al usuario, sin cambiar ningún dato del contexto." },
    sugerencias: { type: "array", items: { type: "string" }, description: "Preguntas sobre el ERP para continuar." },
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
    contexto: "cartera completa",
    alcance: "solo ERP de FUNCAPEX",
  };
}

function recorte(valor, max = 240) {
  const texto = String(valor ?? "").replace(/\s+/g, " ").trim();
  return texto.length > max ? texto.slice(0, max - 1).trimEnd() + "…" : texto;
}

function numerosDe(texto) {
  return new Set(
    (String(texto).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(",", "."))
  );
}

/** Evita que el modelo introduzca cifras que no están en la respuesta verificada. */
function validarCifras(texto, textoVerificado) {
  const permitidos = numerosDe(textoVerificado);
  const inventados = [...numerosDe(texto)].filter((n) => !permitidos.has(n));
  if (inventados.length) throw new Error(`Gemini introdujo cifras no verificadas: ${inventados.slice(0, 5).join(", ")}`);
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
 * Redacta con Gemini una respuesta ya calculada por el motor local, con la
 * instantánea completa del ERP como contexto. Si falla, el servidor usa la
 * respuesta local sin exponer el error al navegador.
 */
export async function responderConGemini({ pregunta, local, user }) {
  const estado = estadoGemini();
  if (!estado.habilitado) throw new Error("Gemini no está configurado");

  if (!esDelERP(pregunta)) {
    return {
      respuesta: RESPUESTA_FUERA_DE_ERP,
      sugerencias: [
        "¿Cuántos proyectos hay?",
        "¿Cuál es la cobertura de la ficha?",
        "¿Qué vacíos hay y a quién preguntar?",
      ],
      intencion: "fuera_de_erp",
      proveedor: "local",
      fueraDeErp: true,
    };
  }

  const instantanea = contextoCompleto(user);
  const contextoVerificado = {
    pregunta: recorte(pregunta, 600),
    intencion: local.intencion || "",
    modo: esPlaneacion(pregunta) ? "planeacion" : "consulta",
    respuestaDelSistema: recorte(local.respuesta || "", 4000),
    sugerenciasDelSistema: local.sugerencias || [],
    rol: user?.rol || "Sin rol",
    instantaneaDelERP: instantanea,
  };
  const textoVerificado = JSON.stringify(contextoVerificado);

  const cuerpo = {
    model: estado.modelo,
    input: [
      "Eres el asistente del ERP de FUNCAPEX. Solo respondes sobre ese ERP.",
      "Tienes la instantánea completa con los " + instantanea.proyectos.length + " proyectos, sus fichas, datos, fuentes, vacíos, discrepancias, indicadores y diccionario.",
      "Pregunta del usuario:",
      recorte(pregunta, 600),
      "CONTEXTO VERIFICADO:",
      textoVerificado,
      "Devuelve solo el JSON solicitado.",
    ].join("\n\n"),
    system_instruction: INSTRUCCIONES,
    response_format: { type: "text", mime_type: "application/json", schema: ESQUEMA },
    generation_config: { max_output_tokens: 1000, thinking_level: "low" },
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
  validarCifras([respuesta, ...sugerencias].join("\n"), textoVerificado);

  return {
    respuesta,
    sugerencias: sugerencias.length ? sugerencias : (local.sugerencias || []),
    proveedor: "Gemini",
    modelo: estado.modelo,
  };
}
