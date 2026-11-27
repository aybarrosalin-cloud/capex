// Sesiones y permisos. El rol se hace cumplir en el servidor, no en la pantalla.
import { randomBytes } from "node:crypto";
import { db, verifyPassword, audit } from "./db.js";

export const COOKIE = "capex_sesion";
const DURACION_HORAS = 8;

export const ROLES = ["Administrador", "Editor", "Registrador", "Solo lectura"];

/** Matriz de permisos: una sola fuente de verdad para la API y la interfaz. */
export const PERMISOS = {
  "ver": ["Administrador", "Editor", "Registrador", "Solo lectura"],
  "editar_campo": ["Administrador", "Editor", "Registrador"],
  "verificar_campo": ["Administrador", "Editor"],
  "crear_proyecto": ["Administrador", "Editor"],
  "resolver_hallazgo": ["Administrador", "Editor"],
  "gestionar_usuarios": ["Administrador"],
  "ver_auditoria": ["Administrador", "Editor"],
};

export function puede(rol, accion) {
  return (PERMISOS[accion] || []).includes(rol);
}

export function login(email, password) {
  const user = db.prepare("SELECT * FROM usuarios WHERE lower(email) = lower(?) AND activo = 1").get(String(email || "").trim());
  if (!user) return null;
  if (!verifyPassword(String(password || ""), user.salt, user.password_hash)) return null;

  const token = randomBytes(32).toString("hex");
  const ahora = new Date();
  const expira = new Date(ahora.getTime() + DURACION_HORAS * 3600 * 1000);
  db.prepare("INSERT INTO sesiones (token, usuario_id, creada_en, expira_en) VALUES (?,?,?,?)")
    .run(token, user.id, ahora.toISOString(), expira.toISOString());
  db.prepare("DELETE FROM sesiones WHERE expira_en < ?").run(ahora.toISOString());
  audit(user, "inicio_sesion", "usuario", user.id);
  return { token, user: publicUser(user) };
}

export function publicUser(user) {
  return { id: user.id, email: user.email, nombre: user.nombre, rol: user.rol };
}

export function logout(token) {
  if (token) db.prepare("DELETE FROM sesiones WHERE token = ?").run(token);
}

export function userFromRequest(req) {
  const raw = req.headers.cookie || "";
  const token = raw.split(";").map((p) => p.trim()).find((p) => p.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.*, s.token, s.expira_en FROM sesiones s
    JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.token = ? AND u.activo = 1
  `).get(token);
  if (!row) return null;
  if (new Date(row.expira_en) < new Date()) {
    db.prepare("DELETE FROM sesiones WHERE token = ?").run(token);
    return null;
  }
  return { ...publicUser(row), token };
}

/** Middleware: exige sesión y, si se indica, un permiso concreto. */
export function requireAuth(accion = "ver") {
  return (req, res, next) => {
    const user = userFromRequest(req);
    if (!user) return res.status(401).json({ error: "Sesión vencida. Vuelve a entrar." });
    if (!puede(user.rol, accion)) {
      return res.status(403).json({ error: "Tu rol no puede hacer esto", rol: user.rol, accion });
    }
    req.user = user;
    next();
  };
}
