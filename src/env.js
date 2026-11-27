// Carga sencilla de .env sin dependencias externas.
// Solo define variables que aún no existen en el proceso.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, "..");

export function loadEnv(file = path.join(ROOT, ".env")) {
  if (!fs.existsSync(file)) return 0;
  const texto = fs.readFileSync(file, "utf8");
  let cargadas = 0;
  for (const crudo of texto.split(/\r?\n/)) {
    const linea = crudo.trim();
    if (!linea || linea.startsWith("#")) continue;
    const eq = linea.indexOf("=");
    if (eq < 0) continue;
    const clave = linea.slice(0, eq).trim();
    if (!clave || process.env[clave] !== undefined) continue;
    let valor = linea.slice(eq + 1).trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) ||
        (valor.startsWith("'") && valor.endsWith("'"))) {
      valor = valor.slice(1, -1);
    }
    process.env[clave] = valor;
    cargadas++;
  }
  return cargadas;
}
