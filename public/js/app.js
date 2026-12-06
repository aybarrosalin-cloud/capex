/* Capex · Data y Trazabilidad — plataforma visual de linaje, análisis y seguimiento */
(() => {
  "use strict";

  const state = {
    user: null,
    permisos: {},
    ficha: null,
    tab: "ficha",
    filtros: { q: "" },
    chat: [],
    grafo: null,
    revisionGrafo: 0,
    revisionSeguimiento: 0,
    nodoSeleccionado: null,
    rutaActiva: null,
    filtrosGrafo: { proyecto: "", responsable: "", categoria: "", estado: "", q: "" },
    filtrosSeg: { proyecto: "", responsable: "", estado: "", q: "" },
    exportar: { proyecto: "", periodo: "", secciones: ["resumen", "cobertura", "cartera", "fuentes", "calidad", "indicadores", "datos", "diccionario", "trazabilidad"], formato: "xlsx" },
    interpretar: { datos: null, modo: "resumen", orden: "salud", semaforo: "todos", pareto: "campo", filtros: { linea: "", dueno: "", proyecto: "", desde: "", hasta: "" } },
    proyectosMap: {},
    diccionarioBase: [],
    registro: { modo: "uno", filas: [], preview: null },
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const view = $("#view");

  // La interfaz no presenta el trabajo como «piloto» ni habla de tandas.
  // Los textos originales se conservan en la base; aquí solo se neutraliza
  // la palabra en lo que se muestra, sin tocar los valores de origen.
  const visible = (v) => String(v ?? "")
    .replace(/edición piloto/gi, "edición inicial")
    .replace(/¿piloto\?/gi, "¿iniciativa de prueba?")
    .replace(/posibles? pilotos/gi, "proyectos de referencia")
    .replace(/pilotos del/gi, "proyectos de referencia del")
    .replace(/piloto del/gi, "proyecto de referencia del")
    .replace(/\bpilotos\b/gi, "iniciativas iniciales")
    .replace(/\bpiloto\b/gi, "inicial")
    .replace(/\btandas\b/gi, "etapas")
    .replace(/\btanda\b/gi, "etapa");
  const esc = (v) => visible(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const initials = (n) => {
    const clean = String(n || "?").replace(/\([^)]*\)/g, " ").trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return parts.slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  };
  const pct = (n) => `${Math.round(Number(n) || 0)} %`;
  const fecha = (iso) => {
    if (!iso) return "Sin dato";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return esc(iso);
    return d.toLocaleDateString("es-DO", { day: "2-digit", month: "short", year: "numeric" });
  };
  const fechaHora = (iso) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return esc(iso);
    return d.toLocaleString("es-DO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  };

  // El código solo no dice nada: toda pantalla que lo muestre añade el nombre.
  const nombreProyecto = (codigo) => state.proyectosMap[codigo] || "";
  const etiquetaProyecto = (codigo, nombre) => {
    const n = nombre || nombreProyecto(codigo);
    return n ? `${codigo || "Sin código"} · ${n}` : (codigo || "Sin código");
  };
  const esAdmin = () => state.user?.rol === "Administrador";

  // ---------------------------------------------------------------- iconos
  const ICO = {
    inicio: '<path stroke-linecap="round" stroke-linejoin="round" d="M4 10.5L12 4l8 6.5V20H4z"/>',
    cartera: '<path stroke-linecap="round" stroke-linejoin="round" d="M6 3h9l4 4v14H6zM15 3v5h4"/>',
    indicadores: '<path stroke-linecap="round" stroke-linejoin="round" d="M4 19V5M4 19h16M8 16v-4M12 16V8M16 16v-6"/>',
    validacion: '<circle cx="12" cy="12" r="8.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M8.5 12l2.4 2.4 4.6-4.8"/>',
    diccionario: '<path stroke-linecap="round" stroke-linejoin="round" d="M4 5a2 2 0 012-2h12v18H6a2 2 0 01-2-2zM8 7h6M8 11h6"/>',
    informes: '<path stroke-linecap="round" stroke-linejoin="round" d="M4 20V4M4 20h16M8 16v-5M12 16V7M16 16v-8"/>',
    asistente: '<path stroke-linecap="round" stroke-linejoin="round" d="M4 5h16v11H9l-5 4zM9 9h6M9 12h4"/>',
    usuarios: '<path stroke-linecap="round" stroke-linejoin="round" d="M9 11a4 4 0 100-8 4 4 0 000 8zM2 21v-1a5 5 0 015-5h4a5 5 0 015 5v1M17 4a4 4 0 010 8M18 21v-1a5 5 0 00-3-4.6"/>',
    auditoria: '<path stroke-linecap="round" stroke-linejoin="round" d="M8 4h8M9 2h6v4H9zM6 4h1v3h10V4h1v17H6zM9 11h6M9 15h6"/>',
    salir: '<path stroke-linecap="round" stroke-linejoin="round" d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9"/>',
    datos: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path stroke-linecap="round" stroke-linejoin="round" d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
    enviar: '<path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12L20 4l-5.5 16-3.2-6.8L4.5 12z"/>',
    check: '<path stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7"/>',
    alerta: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4M12 17v.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/>',
    trazabilidad: '<circle cx="5" cy="6" r="2.2"/><circle cx="19" cy="6" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="5" cy="18" r="2.2"/><circle cx="19" cy="18" r="2.2"/><path stroke-linecap="round" d="M7 6h10M6.3 8l4.4 2.4M17.7 8l-4.4 2.4M6.3 16l4.4-2.4M17.7 16l-4.4-2.4"/>',
    seguimiento: '<path stroke-linecap="round" stroke-linejoin="round" d="M4 5h11M4 10h16M4 15h8M4 20h13"/><path stroke-linecap="round" stroke-linejoin="round" d="M17 18l2 2 3-4"/>',
    fuentes: '<path stroke-linecap="round" stroke-linejoin="round" d="M6 3h9l4 4v14H6zM15 3v5h4M9 12h7M9 16h7"/>',
    registrar: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14M5 12h14"/>',
    ruta: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path stroke-linecap="round" d="M8 18h5a4 4 0 004-4V8"/>',
    capas: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5"/>',
    descargar: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M7 11l5 5 5-5M4 20h16"/>',
    presentacion: '<rect x="3" y="4" width="18" height="13" rx="2"/><path stroke-linecap="round" d="M8 21h8M12 17v4M10 10l4-2v5l-4-2z"/>',
    filtro: '<path stroke-linecap="round" stroke-linejoin="round" d="M4 5h16l-6 7v6l-4 2v-8z"/>',
    interpretar: '<circle cx="10.5" cy="10.5" r="6.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6"/>',
  };
  const icon = (name) => `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24">${ICO[name] || ""}</svg>`;

  // ---------------------------------------------------------------- API
  async function api(path, options = {}) {
    const res = await fetch(path, {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    });
    if (res.status === 401) {
      location.href = "/login.html";
      throw new Error("Sesión vencida");
    }
    // Con ETags, el navegador puede responder 304 con el cuerpo en caché. En ese
    // caso fetch devuelve status 200, pero si llega 304 lo tratamos como éxito.
    if (res.status === 304) return null;
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      const err = new Error(data?.error || "Error del servidor");
      err.status = res.status;
      err.detalle = data?.detalle;
      throw err;
    }
    return data;
  }

  // ---------------------------------------------------------------- avisos
  function toast(msg, type = "") {
    const box = document.createElement("div");
    box.className = "toast " + type;
    box.textContent = msg;
    $("#toasts").appendChild(box);
    setTimeout(() => box.remove(), 4200);
  }
  function denial(err) {
    toast(err?.message === "Tu rol no puede hacer esto" ? "Tu rol no puede hacer esto" : (err?.message || "No se pudo completar"), "error");
    if (err?.detalle) setTimeout(() => toast(err.detalle), 200);
  }

  // ---------------------------------------------------------------- modal
  function openModal(html) {
    $("#modal").innerHTML = html;
    $("#overlay").classList.add("show");
    $("#overlay").onclick = (e) => { if (e.target.id === "overlay") closeModal(); };
    $$("#modal [data-close]").forEach((b) => b.addEventListener("click", closeModal));
  }
  function closeModal() {
    $("#overlay").classList.remove("show");
    $("#modal").innerHTML = "";
  }

  // ---------------------------------------------------------------- arranque
  async function boot() {
    let me;
    try { me = await api("/api/me"); } catch { return; }
    state.user = me.user;
    state.permisos = me.permisos;
    try {
      const p = await api("/api/proyectos");
      state.proyectosMap = Object.fromEntries((p.proyectos || []).map((x) => [x.codigo, x.nombre]));
    } catch { state.proyectosMap = {}; }

    renderUser();
    renderNav();
    bindToolbar();

    window.addEventListener("hashchange", render);
    render();
  }

  function renderUser() {
    $("#side-user").innerHTML = `
      <span class="avatar">${esc(initials(state.user.nombre))}</span>
      <span class="who">
        <strong>${esc(state.user.nombre)}</strong>
        <small>${esc(state.user.rol)}</small>
      </span>`;
  }

  const NAV = [
    { href: "#/inicio", label: "Inicio", ico: "inicio", group: "general" },
    { href: "#/trazabilidad", label: "Trazabilidad", ico: "trazabilidad", group: "general", destacada: true },
    { href: "#/cartera", label: "Cartera", ico: "cartera", group: "general" },
    { href: "#/fuentes", label: "Fuentes", ico: "fuentes", group: "general" },
    { href: "#/calidad", label: "Calidad", ico: "validacion", group: "datos" },
    { href: "#/indicadores", label: "Indicadores", ico: "indicadores", group: "datos" },
    { href: "#/interpretar", label: "Interpretar", ico: "interpretar", group: "datos" },
    { href: "#/reportes", label: "Reportes", ico: "informes", group: "datos" },
    { href: "#/seguimiento", label: "Seguimiento", ico: "seguimiento", group: "datos" },
    { href: "#/manual", label: "Manual de uso", ico: "diccionario", group: "datos" },
    { href: "#/registrar", label: "Registrar", ico: "registrar", group: "ajustes", perm: "crear_proyecto" },
    { href: "#/asistente", label: "Asistente", ico: "asistente", group: "ajustes" },
    { href: "#/diccionario", label: "Diccionario", ico: "diccionario", group: "ajustes" },
    { href: "#/usuarios", label: "Usuarios y roles", ico: "usuarios", group: "ajustes", perm: "gestionar_usuarios" },
    { href: "#/auditoria", label: "Auditoría", ico: "auditoria", group: "ajustes", perm: "ver_auditoria" },
  ];

  const ALIAS = {
    validacion: "calidad", informes: "reportes", registrar: "registrar",
  };

  function renderNav() {
    const visibles = NAV.filter((n) => !n.perm || state.permisos[n.perm]);
    for (const grupo of ["general", "datos", "ajustes"]) {
      const cont = $(`#nav-${grupo}`);
      cont.innerHTML = visibles
        .filter((n) => n.group === grupo)
        .map((n) => `<a href="${n.href}" data-route="${n.href}"${n.destacada ? ' title="Mapa interactivo de linaje"' : ""}>${icon(n.ico)}<span class="label">${n.label}</span>${n.destacada ? '<span class="badge-mini">MAPA</span>' : ""}</a>`)
        .join("");
    }
    $("#nav-ajustes").insertAdjacentHTML("beforeend",
      `<a href="#" class="salir" id="salir">${icon("salir")}<span class="label">Salir</span></a>`);
    $("#salir").addEventListener("click", async (e) => {
      e.preventDefault();
      await fetch("/api/logout", { method: "POST" });
      location.href = "/login.html";
    });
    $$(".side-nav a[data-route]").forEach((a) => {
      const item = NAV.find((n) => n.href === a.dataset.route);
      if (item?.accion) {
        a.addEventListener("click", (e) => { e.preventDefault(); modalNuevoProyecto(); });
      }
    });
    const fab = $("#fab-asistente");
    if (fab) fab.addEventListener("click", () => { location.hash = "#/asistente"; });
  }

  function markNav(route) {
    $$(".side-nav a[data-route]").forEach((a) => {
      const active = a.dataset.route === route;
      if (active) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    const page = route.replace(/^#\//, "").split("/")[0] || "inicio";
    const canonico = ALIAS[page] || page;
    const label = page === "ficha" ? "Ficha del proyecto"
      : (NAV.find((n) => n.href === "#/" + canonico)?.label || "Inicio");
    const crumb = $("#crumb-page");
    if (crumb) crumb.textContent = label;
  }

  // ---------------------------------------------------------------- barra superior
  function bindToolbar() {
    const input = $("#global-search");
    const clear = $("#clear-search");
    const refresh = $("#refresh-btn");

    const aplicarBusqueda = () => {
      const hash = location.hash;
      if (hash.startsWith("#/trazabilidad")) renderTrazabilidad();
      else if (hash.startsWith("#/seguimiento")) renderSeguimiento();
      else if (hash.startsWith("#/cartera")) renderCartera();
      else if (hash.startsWith("#/fuentes")) renderFuentes();
    };
    input.addEventListener("input", () => {
      clear.hidden = !input.value;
      state.filtros.q = input.value.trim();
      state.filtrosGrafo.q = state.filtros.q;
      state.filtrosSeg.q = state.filtros.q;
      aplicarBusqueda();
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        state.filtros.q = input.value.trim();
        if (["#/cartera", "#/trazabilidad", "#/seguimiento", "#/fuentes"].some((h) => location.hash.startsWith(h))) aplicarBusqueda();
        else location.hash = "#/cartera";
      }
    });
    clear.addEventListener("click", () => {
      input.value = "";
      clear.hidden = true;
      state.filtros.q = "";
      state.filtrosGrafo.q = "";
      state.filtrosSeg.q = "";
      aplicarBusqueda();
      input.focus();
    });

    refresh.addEventListener("click", () => render());
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.focus();
        input.select();
      }
    });
  }

  // ---------------------------------------------------------------- router
  function render() {
    const hash = location.hash || "#/inicio";
    const parts = hash.replace(/^#\//, "").split("/");
    const page = parts[0] || "inicio";
    const canonico = ALIAS[page] || page;
    markNav("#/" + canonico);

    if (page === "ficha" && parts[1]) return renderFicha(decodeURIComponent(parts.slice(1).join("/")));
    if (canonico === "trazabilidad") return renderTrazabilidad();
    if (canonico === "cartera") return renderCartera();
    if (canonico === "fuentes") return renderFuentes();
    if (canonico === "calidad") return renderValidacion();
    if (canonico === "indicadores") return renderIndicadores();
    if (canonico === "interpretar") return renderInterpretar();
    if (canonico === "reportes") return renderInformes();
    if (canonico === "seguimiento") return renderSeguimiento();
    if (canonico === "asistente") return renderAsistente();
    if (canonico === "diccionario") return renderDiccionario();
    if (canonico === "usuarios") return renderUsuarios();
    if (canonico === "auditoria") return renderAuditoria();
    if (canonico === "manual") return renderManual();
    if (canonico === "registrar") return renderRegistrar();
    return renderInicio();
  }

  const loading = (txt = "Cargando…") => `
    <div class="skeleton" role="status" aria-live="polite" aria-label="${esc(txt)}">
      <div class="sk sk-line"></div>
      <div class="sk sk-hero"></div>
      <div class="sk-row">
        <div class="sk sk-card"></div>
        <div class="sk sk-card"></div>
        <div class="sk sk-card"></div>
        <div class="sk sk-card"></div>
      </div>
      <div class="sk sk-table"></div>
    </div>`;

  // ---------------------------------------------------------------- inicio
  async function renderInicio() {
    view.innerHTML = loading();
    const [r, inf, grafo] = await Promise.all([
      api("/api/resumen"),
      api("/api/informes").catch(() => null),
      api("/api/trazabilidad").catch(() => null),
    ]);

    const lectura = inf ? lecturaRapida(r, inf) : "";
    const pendientes = inf?.estrategia?.resumen?.pendientes || 0;

    view.innerHTML = `
      <section class="hero">
        <svg class="deco" width="360" height="240" viewBox="0 0 360 240" aria-hidden="true">
          <g fill="#9DB6E6">
            <path d="M118 30c4 33 12 41 45 45-33 4-41 12-45 45-4-33-12-41-45-45 33-4 41-12 45-45z"/>
            <path d="M232 6c5 45 16 56 61 61-45 5-56 16-61 61-5-45-16-56-61-61 45-5 56-16 61-61z"/>
            <path d="M188 148c3 25 9 31 34 34-25 3-31 9-34 34-3-25-9-31-34-34 25-3 31-9 34-34z"/>
          </g>
        </svg>
        <p class="eyebrow">Capex · Data y Trazabilidad</p>
        <h1>De dónde viene cada dato.<br>Hacia dónde va.</h1>
        <p class="hero-sub">Explora el recorrido completo: fuente, captura, ficha, validación, indicadores y destino. Cada nodo dice quién es responsable y en qué estado está.</p>
        <div class="hero-actions">
          <a class="btn" href="#/trazabilidad">${icon("trazabilidad")}Abrir mapa de trazabilidad</a>
          <a class="btn btn-line" href="#/seguimiento">${icon("seguimiento")}Ver historial del recorrido</a>
        </div>
      </section>

      <section class="chart-card" style="margin-top:16px">
        <div class="chart-head">
          <h3>Mapa de linaje · vista general</h3>
          <span class="cuenta">${grafo ? `${grafo.resumen.nodos} nodos · ${grafo.resumen.conexiones} conexiones` : "Cargando…"}</span>
        </div>
        ${grafo ? miniGrafoSVG(grafo) : `<div class="vacio">Preparando el mapa…</div>`}
        <p class="hint">Cada columna es una etapa. Selecciona un nodo en el mapa completo para ver su origen, responsable, transformaciones y destino.</p>
      </section>

      <div class="metricas">
        ${metrica("Proyectos", r.proyectos, `${r.fuentes} fuentes documentales`, "cartera")}
        ${metrica("Cobertura de ficha", pct(r.pctLleno), `${pct(r.pctVerificado)} verificado`, "indicadores", r.pctLleno)}
        ${metrica("Datos cargados", r.datos, "con fuente y ruta", "datos")}
        ${metrica("Sin dato", r.sinDato, `de ${r.campos} campos de ficha`, "alerta")}
        ${metrica("Vacíos abiertos", r.vaciosAbiertos, `${r.discrepanciasAbiertas} discrepancias`, "auditoria")}
        ${metrica("Decisiones pendientes", pendientes, "con dueño y fecha definidos", "validacion")}
      </div>

      ${lectura}

      <section>
        <div class="sect-h">
          <h2>Últimos movimientos</h2>
          <span class="cuenta">${r.campos - r.sinDato} de ${r.campos} campos con dato · ${pct(r.pctLleno)}</span>
        </div>
        <div class="lista">
          ${(r.ultimos || []).map((m) => `
            <div class="lista-item">
              <span class="lista-icono">${icon("auditoria")}</span>
              <span class="lista-info">
                <span class="t">${esc(accionLegible(m.accion))}${m.detalle ? ` · ${esc(m.detalle)}` : ""}</span>
                <span class="s">${esc(m.usuario)}</span>
              </span>
              <span class="lista-hora">${esc(fechaHora(m.fecha))}</span>
            </div>`).join("") || `<div class="lista-item"><span class="lista-info"><span class="t">Sin movimientos todavía</span></span></div>`}
        </div>
      </section>

      <section>
        <div class="sect-h">
          <h2>Accesos rápidos</h2>
          <span class="cuenta">Lo que puedes hacer hoy</span>
        </div>
        <div class="cards">
          ${acceso("Cartera de proyectos", "17 proyectos con su ficha, su fuente y su nivel de confianza.", "#/cartera", "Abrir cartera", "cartera")}
          ${acceso("Validación", `${r.vaciosAbiertos} vacíos y ${r.discrepanciasAbiertas} discrepancias por resolver.`, "#/validacion", "Revisar hallazgos", "validacion")}
          ${acceso("Indicadores", "Fórmula, línea base, meta y dueño de cada indicador.", "#/indicadores", "Ver indicadores", "indicadores")}
          ${acceso("Informes", "Gráficos ejecutivos y archivos listos para presentar.", "#/informes", "Ver informes", "informes")}
          ${acceso("Formas de leer los datos", "Cinco lecturas guiadas: resumen, semáforo, brechas, fuentes y evolución.", "#/interpretar", "Interpretar datos", "interpretar")}
          ${acceso("Asistente de datos", "Pregunta en español por un proyecto, una brecha o un indicador.", "#/asistente", "Preguntar", "asistente")}
        </div>
      </section>`;

    if ($("#nuevo")) $("#nuevo").addEventListener("click", modalNuevoProyecto);
    $$("[data-mini-nodo]").forEach((n) => n.addEventListener("click", () => {
      state.nodoSeleccionado = n.dataset.miniNodo;
      location.hash = "#/trazabilidad";
    }));
  }

  // Cuatro lecturas visuales para que el tablero no sea solo números.
  function lecturaRapida(r, inf) {
    const c = inf.cobertura;
    const partes = [
      { label: "Verificado", value: c.verificados, color: COLOR.ver },
      { label: "Estimado", value: c.estimados, color: COLOR.est },
      { label: "Sin dato", value: c.sinDato, color: COLOR.sin },
    ];
    const fuentes = inf.fuentesPorConfiabilidad.map((f) => ({
      label: f.confiabilidad,
      value: f.total,
      color: f.confiabilidad === "Alta" ? COLOR.ok : f.confiabilidad === "Media" ? COLOR.est : f.confiabilidad === "Baja" ? COLOR.bad : COLOR.neutral,
    }));
    const menor = inf.proyectosMenorCobertura.map((p) => ({
      label: p.codigo,
      title: `${p.codigo} · ${p.nombre}`,
      ver: p.verificados,
      est: p.estimados,
      sin: p.sinDato,
      display: `${p.pct} %`,
      sub: `${p.verificados} verificados · ${p.estimados} estimados · ${p.sinDato} sin dato`,
    }));

    return `
      <section>
        <div class="sect-h">
          <h2>Lectura rápida</h2>
          <span class="cuenta">Lo que dicen los datos sin abrir una tabla</span>
        </div>
        <div class="informe-grid">
          ${chartCard("Confianza de la ficha", `${c.total} campos`,
            `${donutSVG(partes, pct(c.pctLleno), "con dato")}${leyenda(partes)}`,
            "Azul: verificado con fuente. Ámbar: estimado. Gris: sin dato y con responsable.")}

          ${chartCard("Proyectos con menos cobertura", `${menor.length} de ${r.proyectos}`,
            stackedBarList(menor, {
              showLegend: true,
              segments: [
                { key: "ver", label: "Verificado", color: COLOR.ver },
                { key: "est", label: "Estimado", color: COLOR.est },
                { key: "sin", label: "Sin dato", color: COLOR.sin },
              ],
            }),
            "La barra completa son los 22 campos de la ficha de cada proyecto.")}

          ${chartCard("Vacíos abiertos por prioridad", `${r.vaciosAbiertos} abiertos`,
            barList(inf.vaciosPorPrioridad.map((v) => ({
              label: v.prioridad,
              value: v.abiertos,
              display: String(v.abiertos),
              sub: `${v.total} registrados en total`,
              color: v.prioridad === "Alta" ? COLOR.bad : v.prioridad === "Media" ? COLOR.est : COLOR.neutral,
            })), { max: Math.max(1, ...inf.vaciosPorPrioridad.map((v) => v.abiertos)), suffix: "" }),
            "Cada vacío abierto tiene un responsable al que preguntar.")}

          ${chartCard("Fuentes por confiabilidad", `${r.fuentes} fuentes`,
            `${donutSVG(fuentes, String(r.fuentes), "fuentes")}${leyenda(fuentes)}`,
            "Alta: documento oficial legible. Media: referencia parcial. Baja: sin respaldo suficiente.")}
        </div>
      </section>`;
  }

  // KPI con icono, como en el diseño clásico.
  const TONO_METRICA = {
    cartera: "blue", datos: "green", indicadores: "cobalt", alerta: "orange",
    validacion: "purple", auditoria: "amber", informes: "blue", asistente: "cobalt",
  };
  const metrica = (label, valor, detalle, ico = "indicadores", progress = null) => `
    <div class="metrica ${TONO_METRICA[ico] || "blue"}">
      <span class="metrica-ico">${icon(ico)}</span>
      <div class="metrica-body">
        <p class="valor">${esc(valor)}</p>
        <p class="label">${esc(label)}</p>
        <p class="detalle">${esc(detalle)}</p>
        ${progress != null ? `<div class="metrica-bar"><span style="width:${Math.max(0, Math.min(100, Number(progress) || 0))}%"></span></div>` : ""}
      </div>
    </div>`;

  const acceso = (titulo, texto, href, boton, ico = "cartera") => `
    <article class="card-item">
      <span class="acceso-ico">${icon(ico)}</span>
      <div class="top"><h3>${esc(titulo)}</h3></div>
      <p>${esc(texto)}</p>
      <a class="btn btn-soft btn-sm" href="${href}">${esc(boton)}</a>
    </article>`;

  function accionLegible(a) {
    return ({
      inicio_sesion: "Inició sesión",
      cierre_sesion: "Cerró sesión",
      editar_campo: "Editó un campo",
      crear_proyecto: "Creó un proyecto",
      crear_usuario: "Creó un usuario",
      cambiar_usuario: "Cambió un usuario",
      resolver_vacio: "Resolvió un vacío",
      resolver_discrepancia: "Resolvió una discrepancia",
    })[a] || a;
  }

  // ---------------------------------------------------------------- cartera
  async function renderCartera() {
    view.innerHTML = loading("Cargando cartera…");
    const q = new URLSearchParams({ q: state.filtros.q });
    const r = await api("/api/proyectos?" + q.toString());
    const promedio = r.proyectos.length
      ? Math.round(r.proyectos.reduce((n, p) => n + (Number(p.cobertura?.pct) || 0), 0) / r.proyectos.length)
      : 0;
    const enEjecucion = r.proyectos.filter((p) => estadoCorto(p.estado) === "En ejecución").length;
    const sinDueno = r.proyectos.filter((p) => !p.dueno).length;
    const buckets = bucketsCobertura(r.proyectos);
    const estados = contarEstados(r.proyectos);
    const composicion = [...r.proyectos]
      .sort((a, b) => a.cobertura.pct - b.cobertura.pct)
      .slice(0, 8)
      .map((p) => ({
        label: p.codigo,
        title: `${p.codigo} · ${p.nombre}`,
        ver: p.cobertura.verificados,
        est: p.cobertura.estimados,
        sin: p.cobertura.sinDato,
        display: `${p.cobertura.pct} %`,
        sub: `${p.cobertura.verificados} verificados · ${p.cobertura.estimados} estimados · ${p.cobertura.sinDato} sin dato`,
      }));

    view.innerHTML = `
      <div class="sect-h">
        <div>
          <h2>Cartera de proyectos <span class="cuenta">${r.total}</span></h2>
          <p class="hint" style="margin-top:6px">${state.filtros.q ? "Resultados de la búsqueda." : "Entra a cualquier proyecto para ver su ficha completa."}</p>
        </div>
        <div class="right">
          ${state.permisos.crear_proyecto ? `<a class="btn btn-sm" href="#/registrar">${icon("datos")}Nuevo proyecto</a>` : ""}
        </div>
      </div>

      <div class="metricas">
        ${metrica("Proyectos", r.total, "en la cartera", "cartera")}
        ${metrica("En ejecución", enEjecucion, "proyectos activos", "validacion")}
        ${metrica("Cobertura promedio", `${promedio} %`, "de la ficha por proyecto", "indicadores")}
        ${metrica("Sin dueño", sinDueno, "proyectos sin responsable", "alerta")}
      </div>

      <div class="informe-grid">
        ${chartCard("Distribución de la cartera", `${r.total} proyectos`,
          `${donutSVG(buckets, `${promedio} %`, "promedio")}${leyenda(buckets)}`,
          "Alta: 80 % o más de la ficha con dato. Media: 50–79 %. Baja: menos de 50 %.")}

        ${chartCard("Estado de los proyectos", `${estados.length} estados`,
          barList(estados, { max: Math.max(1, ...estados.map((e) => e.value)), suffix: "" }),
          "El estado se resume para graficarlo; el texto completo aparece al abrir cada ficha.")}

        ${chartCard("Composición de la ficha", `${composicion.length} proyectos con menos cobertura`,
          stackedBarList(composicion, {
            showLegend: true,
            segments: [
              { key: "ver", label: "Verificado", color: COLOR.ver },
              { key: "est", label: "Estimado", color: COLOR.est },
              { key: "sin", label: "Sin dato", color: COLOR.sin },
            ],
          }),
          "Cada barra suma los 22 campos de la ficha del proyecto.")}
      </div>

      <div class="tabla-wrap">
        <table>
          <thead>
            <tr><th>Código</th><th>Proyecto</th><th>Estado</th><th>Dueño de datos</th><th>Cobertura</th><th></th></tr>
          </thead>
          <tbody>
            ${r.proyectos.map((p) => {
              const e = estadoCorto(p.estado);
              const clase = e === "En ejecución" || e === "Activo" ? "chip-ok" : e === "Pendiente" || e === "En evaluación" ? "chip-warn" : "chip-mute";
              return `
              <tr>
                <td class="mono">${esc(p.codigo)}</td>
                <td>
                  <a href="#/ficha/${encodeURIComponent(p.codigo)}" style="color:var(--fg)"><strong>${esc(p.nombre)}</strong></a>
                  <div class="sub">${esc(p.linea)} · ${esc(p.tipo)}</div>
                </td>
                <td><span class="chip ${clase}" title="${esc(p.estado || "Sin dato")}">${esc(e)}</span></td>
                <td><span class="hint">${esc(p.dueno || "Sin dato")}</span></td>
                <td>
                  <div class="avance">
                    <div class="barra ${p.cobertura.pct >= 80 ? "ok" : p.cobertura.pct >= 50 ? "" : "warn"}" style="flex:1"><span style="width:${p.cobertura.pct}%"></span></div>
                    <span class="v">${p.cobertura.pct} %</span>
                  </div>
                </td>
                <td class="num">
                  <a class="btn btn-ghost btn-sm" href="#/ficha/${encodeURIComponent(p.codigo)}">Abrir</a>
                  ${esAdmin() ? `<button class="btn btn-ghost btn-sm" data-editar-proyecto="${esc(p.codigo)}">Editar</button><button class="btn btn-ghost btn-sm" data-borrar-proyecto="${esc(p.codigo)}">Borrar</button>` : ""}
                </td>
              </tr>`;
            }).join("") || `<tr><td colspan="6"><div class="cargando">No hay proyectos con esa búsqueda.</div></td></tr>`}
          </tbody>
        </table>
      </div>`;

    if ($("#nuevo")) $("#nuevo").addEventListener("click", modalNuevoProyecto);
    $$("[data-editar-proyecto]").forEach((b) => b.addEventListener("click", async () => {
      try { const f = await api("/api/proyectos/" + encodeURIComponent(b.dataset.editarProyecto)); modalEditarProyecto(f.proyecto); }
      catch (err) { denial(err); }
    }));
    $$("[data-borrar-proyecto]").forEach((b) => b.addEventListener("click", async () => {
      const p = r.proyectos.find((x) => x.codigo === b.dataset.borrarProyecto);
      if (!p || !window.confirm(`¿Eliminar «${etiquetaProyecto(p.codigo, p.nombre)}»? Se borrarán su ficha, datos, vacíos y discrepancias.`)) return;
      try { await api("/api/proyectos/" + encodeURIComponent(p.codigo), { method: "DELETE" }); toast("Proyecto eliminado", "ok"); renderCartera(); }
      catch (err) { denial(err); }
    }));
  }

  // ---------------------------------------------------------------- ficha
  async function renderFicha(codigo) {
    view.innerHTML = loading("Cargando ficha…");
    let f;
    try {
      f = await api("/api/proyectos/" + encodeURIComponent(codigo));
    } catch (err) {
      view.innerHTML = `<div class="vacio">${esc(err.message)}<br><br><a class="btn btn-ghost btn-sm" href="#/cartera">Volver a la cartera</a></div>`;
      return;
    }
    state.ficha = f;
    const p = f.proyecto;
    const tabs = [
      ["ficha", "Ficha (22 campos)"],
      ["datos", `Datos (${f.datos.length})`],
      ["vacios", `Vacíos (${f.vacios.length})`],
      ["discrepancias", `Discrepancias (${f.discrepancias.length})`],
      ["fuentes", `Fuentes (${f.fuentes.length})`],
      ["historial", "Historial"],
    ];
    const partesConfianza = [
      { label: "Verificado", value: f.cobertura.verificados, color: COLOR.ver },
      { label: "Estimado", value: f.cobertura.estimados, color: COLOR.est },
      { label: "Sin dato", value: f.cobertura.sinDato, color: COLOR.sin },
    ];
    const porResponsable = agruparCamposPorResponsable(f.campos.map((c) => ({
      responsable: c.responsable,
      total: 1,
      sinDato: c.confianza === "Verificado" || c.confianza === "Estimado" ? 0 : 1,
    })));

    view.innerHTML = `
      <div class="sect-h">
        <div>
          <span class="code-pill mono">${esc(p.codigo_del_proyecto)}</span>
          <h2>${esc(p.nombre_del_proyecto)}</h2>
          <p class="hint" style="margin-top:6px">${esc(p.linea)} · ${esc(p.tipo_de_proyecto)}</p>
        </div>
        <div class="right">
          ${esAdmin() ? `<button class="btn btn-ghost btn-sm" id="editar-proyecto">Editar proyecto</button>` : ""}
          ${esAdmin() ? `<button class="btn btn-ghost btn-sm" id="borrar-proyecto">Eliminar</button>` : ""}
          <button class="btn btn-ghost btn-sm" id="copiar">Copiar código</button>
          <a class="btn btn-ghost btn-sm" href="#/cartera">Cartera</a>
        </div>
      </div>

      <section class="panel">
        <div class="ficha-meta">
          ${meta("Dueño de datos", p.preguntar_a_dueno_de_datos)}
          ${meta("Financiador", p.financiador_o_patrocinador)}
          ${meta("Inicio", p.fecha_de_inicio)}
          ${meta("Cierre", p.fecha_de_cierre)}
          ${meta("Territorio", p.territorio_o_sede)}
          ${meta("Línea del PE", p.linea_del_pe_2026_2027)}
          ${meta("N.º en Business Central", p.n_o_de_proyecto_en_business_central)}
          ${meta("Última actualización", fecha(p.ultima_actualizacion))}
        </div>
        <div style="height:1px;background:var(--line);margin:22px 0 18px"></div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <span class="hint">${f.cobertura.verificados} verificados · ${f.cobertura.estimados} estimados · ${f.cobertura.sinDato} sin dato</span>
          <div class="avance" style="min-width:220px">
            <div class="barra ${f.cobertura.pct >= 80 ? "ok" : f.cobertura.pct >= 50 ? "warn" : "bad"}" style="flex:1"><span style="width:${f.cobertura.pct}%"></span></div>
            <span class="v">${f.cobertura.pct} % lleno · ${f.cobertura.pctVerificado} % verificado</span>
          </div>
        </div>
      </section>

      <div class="informe-grid">
        ${chartCard("Confianza de esta ficha", `${f.cobertura.total} campos`,
          `${donutSVG(partesConfianza, `${f.cobertura.pct} %`, "con dato")}${leyenda(partesConfianza)}`,
          `${f.cobertura.verificados} verificados · ${f.cobertura.estimados} estimados · ${f.cobertura.sinDato} sin dato.`)}

        ${chartCard("Avance por responsable", `${porResponsable.length} responsables`,
          stackedBarList(porResponsable, {
            showLegend: true,
            segments: [
              { key: "con", label: "Con dato", color: COLOR.ver },
              { key: "sin", label: "Sin dato", color: COLOR.sin },
            ],
          }),
          "Quién tiene más campos pendientes en esta ficha.")}
      </div>

      <section class="chart-card">
        <div class="chart-head">
          <h3>Los 22 campos de un vistazo</h3>
          <span class="cuenta">${f.campos.length} campos F01–F22</span>
        </div>
        ${fichaStrip(f.campos)}
        ${leyendaColores([
          { label: "Verificado", color: COLOR.ver },
          { label: "Estimado", color: COLOR.est },
          { label: "Sin dato", color: COLOR.sin },
        ])}
        <p class="hint">Cada recuadro es un campo. Pasa el cursor para ver su nombre y su nivel de confianza.</p>
      </section>

      <div class="tabs-card">
        <div class="tabs">
          ${tabs.map(([k, l]) => `<button data-tab="${k}" class="${state.tab === k ? "active" : ""}">${l}</button>`).join("")}
        </div>
      </div>
      <div id="tab-body"></div>`;

    $("#copiar").addEventListener("click", () => {
      navigator.clipboard?.writeText(p.codigo_del_proyecto);
      toast("Código copiado", "ok");
    });
    const editarProyecto = $("#editar-proyecto");
    if (editarProyecto) editarProyecto.addEventListener("click", () => modalEditarProyecto(p));
    const borrarProyecto = $("#borrar-proyecto");
    if (borrarProyecto) borrarProyecto.addEventListener("click", async () => {
      if (!window.confirm(`¿Eliminar el proyecto «${p.nombre_del_proyecto}»? Se borrarán su ficha, datos, vacíos y discrepancias. Esta acción queda en auditoría.`)) return;
      try {
        await api("/api/proyectos/" + encodeURIComponent(p.codigo_del_proyecto), { method: "DELETE" });
        toast("Proyecto eliminado", "ok");
        location.hash = "#/cartera";
      } catch (err) { denial(err); }
    });
    $$(".tabs button").forEach((b) => b.addEventListener("click", () => {
      state.tab = b.dataset.tab;
      $$(".tabs button").forEach((x) => x.classList.toggle("active", x === b));
      renderTab();
    }));
    renderTab();
  }

  const meta = (k, v) => `<div class="meta-item"><p class="k">${esc(k)}</p><p class="v">${esc(v || "Sin dato")}</p></div>`;

  function renderTab() {
    const f = state.ficha;
    const body = $("#tab-body");
    if (state.tab === "datos") body.innerHTML = tablaDatos(f);
    else if (state.tab === "vacios") body.innerHTML = tablaVacios(f);
    else if (state.tab === "discrepancias") body.innerHTML = tablaDiscrepancias(f);
    else if (state.tab === "fuentes") body.innerHTML = tablaFuentes(f);
    else if (state.tab === "historial") body.innerHTML = tablaHistorial(f);
    else body.innerHTML = tablaFicha(f);

    $$("[data-editar]").forEach((b) => b.addEventListener("click", () => modalCampo(b.dataset.editar)));
    $$("[data-editar-dato]").forEach((b) => b.addEventListener("click", () => {
      const d = f.datos.find((x) => String(x.id) === String(b.dataset.editarDato));
      if (d) modalDato(d, f);
    }));
    $$("[data-borrar-dato]").forEach((b) => b.addEventListener("click", async () => {
      if (!window.confirm("¿Eliminar este dato? La acción queda en auditoría.")) return;
      try {
        await api("/api/datos/" + encodeURIComponent(b.dataset.borrarDato), { method: "DELETE" });
        toast("Dato eliminado", "ok");
        renderFicha(f.proyecto.codigo_del_proyecto);
      } catch (err) { denial(err); }
    }));
    const nuevoDato = $("#nuevo-dato");
    if (nuevoDato) nuevoDato.addEventListener("click", () => modalDato(null, f));
  }

  function confianzaChip(c) {
    const cls = c === "Verificado" ? "chip-ok" : c === "Estimado" ? "chip-warn" : "chip-bad";
    return `<span class="chip ${cls}">${esc(c)}</span>`;
  }

  function tablaFicha(f) {
    const puedeEditar = state.permisos.editar_campo;
    return `
      <section class="tabla-wrap">
        <table>
          <thead><tr><th>Campo</th><th>Valor</th><th>Fuente</th><th>Confianza</th><th></th></tr></thead>
          <tbody>
            ${f.campos.map((c) => `
              <tr>
                <td class="campo-nombre">
                  <strong>${esc(c.campo)}</strong> ${esc(c.nombre_del_campo)}
                  <div class="sub">${esc(c.responsable || "")}${c.obligatorio === "Sí" ? " · obligatorio" : ""}</div>
                </td>
                <td class="campo-valor">
                  <div class="v">${esc(c.valor || "Sin dato")}</div>
                  ${c.nota ? `<div class="n">${esc(c.nota)}</div>` : ""}
                </td>
                <td><span class="hint">${esc(c.fuente || "—")}</span></td>
                <td>${confianzaChip(c.confianza)}</td>
                <td class="num">${puedeEditar ? `<button class="btn btn-ghost btn-sm" data-editar="${esc(c.campo)}">Editar</button>` : ""}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </section>

      <section>
        <div class="sect-h"><h2>Columnas auxiliares</h2><span class="cuenta">A01–A05</span></div>
        <div class="tabla-wrap">
          <table>
            <thead><tr><th>Auxiliar</th><th>Qué es</th><th>Valor</th></tr></thead>
            <tbody>
              ${f.auxiliares.map((a) => `
                <tr>
                  <td class="mono">${esc(a.id)}</td>
                  <td>${esc(a.campo)}</td>
                  <td>${esc(a.valor || "Sin dato")}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
        <p class="hint" style="margin-top:12px">A05 (menores) no se publica hasta que el dueño de datos y Legal lo confirmen. Los menores solo van como totales (Ley 172-13).</p>
      </section>`;
  }

  function tablaDatos(f) {
    const admin = esAdmin() && state.permisos.editar_campo;
    return `<section class="tabla-wrap">
      ${admin ? `<div class="tabla-top"><span class="hint">Registros cargados del proyecto. El administrador puede corregir o eliminar.</span><button class="btn btn-sm btn-ghost" id="nuevo-dato">${icon("datos")}Agregar dato</button></div>` : ""}
      <table>
      <thead><tr><th>Componente</th><th>Dato</th><th>Valor</th><th>Unidad</th><th>Periodo</th><th>Fuente</th><th>Confianza</th>${admin ? "<th></th>" : ""}</tr></thead>
      <tbody>${f.datos.map((d) => `
        <tr>
          <td><span class="hint">${esc(d.componente)}</span></td>
          <td>${esc(d.dato)}</td>
          <td><strong style="font-weight:400">${esc(d.valor || "Sin dato")}</strong></td>
          <td><span class="hint">${esc(d.unidad)}</span></td>
          <td><span class="hint">${esc(d.periodo)}</span></td>
          <td><span class="hint">${esc(d.fuente)}</span></td>
          <td>${confianzaChip(d.confianza)}</td>
          ${admin ? `<td class="num"><button class="btn btn-ghost btn-sm" data-editar-dato="${esc(d.id)}">Editar</button><button class="btn btn-ghost btn-sm" data-borrar-dato="${esc(d.id)}">Borrar</button></td>` : ""}
        </tr>`).join("") || `<tr><td colspan="${admin ? 8 : 7}"><div class="cargando">Sin datos cargados.</div></td></tr>`}</tbody>
    </table></section>`;
  }

  function tablaVacios(f) {
    return `<section class="tabla-wrap"><table>
      <thead><tr><th>Prioridad</th><th>Qué falta</th><th>A quién preguntar</th><th>Estado</th></tr></thead>
      <tbody>${f.vacios.map((v) => `
        <tr>
          <td><span class="chip ${v.prioridad === "Alta" ? "chip-bad" : v.prioridad === "Media" ? "chip-warn" : "chip-mute"}">${esc(v.prioridad)}</span></td>
          <td>${esc(v.que_falta)}</td>
          <td><span class="hint">${esc(v.preguntar_a)}</span></td>
          <td>${v.estado === "Resuelto" ? `<span class="chip chip-ok">Resuelto</span>` : `<span class="chip chip-mute">Abierto</span>`}</td>
        </tr>`).join("") || `<tr><td colspan="4"><div class="cargando">Sin vacíos registrados.</div></td></tr>`}</tbody>
    </table></section>`;
  }

  function tablaDiscrepancias(f) {
    return `<section class="tabla-wrap"><table>
      <thead><tr><th>Dato</th><th>Fuente 1</th><th>Valor 1</th><th>Fuente 2</th><th>Valor 2</th></tr></thead>
      <tbody>${f.discrepancias.map((d) => `
        <tr>
          <td>${esc(d.dato)}</td>
          <td><span class="hint">${esc(d.fuente_1)}</span></td>
          <td>${esc(d.valor_1)}</td>
          <td><span class="hint">${esc(d.fuente_2)}</span></td>
          <td>${esc(d.valor_2)}</td>
        </tr>`).join("") || `<tr><td colspan="5"><div class="cargando">Sin discrepancias.</div></td></tr>`}</tbody>
    </table></section>`;
  }

  function tablaFuentes(f) {
    return `<section class="tabla-wrap"><table>
      <thead><tr><th>Fuente</th><th>Formato</th><th>Qué aporta</th><th>Periodo</th><th>Confiabilidad</th></tr></thead>
      <tbody>${f.fuentes.map((s) => `
        <tr>
          <td>${esc(s.archivo_o_fuente)}<div class="sub">${esc(s.ruta)}</div></td>
          <td><span class="hint">${esc(s.formato)}</span></td>
          <td>${esc(s.que_aporta)}</td>
          <td><span class="hint">${esc(s.periodo)}</span></td>
          <td>${esc(s.confiabilidad)}</td>
        </tr>`).join("") || `<tr><td colspan="5"><div class="cargando">Sin fuentes enlazadas.</div></td></tr>`}</tbody>
    </table></section>`;
  }

  function tablaHistorial(f) {
    return `<section class="tabla-wrap"><table>
      <thead><tr><th>Quién</th><th>Qué</th><th>Detalle</th><th>Cuándo</th></tr></thead>
      <tbody>${f.auditoria.map((a) => `
        <tr>
          <td>${esc(a.usuario)}</td>
          <td>${esc(accionLegible(a.accion))}</td>
          <td><span class="hint">${esc(a.detalle)}</span></td>
          <td><span class="hint">${esc(fechaHora(a.fecha))}</span></td>
        </tr>`).join("") || `<tr><td colspan="4"><div class="cargando">Sin cambios registrados.</div></td></tr>`}</tbody>
    </table></section>`;
  }

  // ---------------------------------------------------------------- modal campo
  function modalDato(d, f) {
    const proyecto = f.proyecto;
    const esNuevo = !d;
    const v = d || { n_o: proyecto.n_o, proyecto: proyecto.nombre_del_proyecto, componente: "", dato: "", valor: "", unidad: "", periodo: "", fuente: "", ruta: "", confianza: "Estimado", nota: "", frente: "" };
    openModal(`
      <header><h3>${esNuevo ? "Agregar dato" : "Editar dato"}</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
      <div class="body">
        <p class="hint" style="margin-bottom:12px">${esc(etiquetaProyecto(proyecto.codigo_del_proyecto, proyecto.nombre_del_proyecto))}. Los datos cargados se usan en informes, indicadores y trazabilidad.</p>
        <div class="two-col">
          <div class="field"><label for="dato-componente">Componente</label><input id="dato-componente" value="${esc(v.componente || "")}"></div>
          <div class="field"><label for="dato-dato">Dato</label><input id="dato-dato" value="${esc(v.dato || "")}"></div>
        </div>
        <div class="two-col">
          <div class="field"><label for="dato-valor">Valor</label><textarea id="dato-valor" rows="3">${esc(v.valor || "")}</textarea></div>
          <div class="field"><label for="dato-unidad">Unidad</label><input id="dato-unidad" value="${esc(v.unidad || "")}"></div>
        </div>
        <div class="two-col">
          <div class="field"><label for="dato-periodo">Periodo</label><input id="dato-periodo" value="${esc(v.periodo || "")}"></div>
          <div class="field"><label for="dato-confianza">Confianza</label>
            <select id="dato-confianza">${["Verificado", "Estimado", "Sin dato"].map((o) => `<option ${o === (v.confianza || "Sin dato") ? "selected" : ""}>${o}</option>`).join("")}</select>
          </div>
        </div>
        <div class="field"><label for="dato-fuente">Fuente</label><input id="dato-fuente" value="${esc(v.fuente || "")}"></div>
        <div class="field"><label for="dato-ruta">Ruta</label><input id="dato-ruta" value="${esc(v.ruta || "")}"></div>
        <div class="field"><label for="dato-nota">Nota</label><textarea id="dato-nota" rows="2">${esc(v.nota || "")}</textarea></div>
      </div>
      <footer>
        <button class="btn btn-ghost" data-close>Cancelar</button>
        <button class="btn" id="guardar-dato">${esNuevo ? "Agregar dato" : "Guardar cambios"}</button>
      </footer>`);
    $("#guardar-dato").addEventListener("click", async () => {
      const body = {
        n_o: proyecto.n_o,
        proyecto: proyecto.nombre_del_proyecto,
        componente: $("#dato-componente").value,
        dato: $("#dato-dato").value,
        valor: $("#dato-valor").value,
        unidad: $("#dato-unidad").value,
        periodo: $("#dato-periodo").value,
        fuente: $("#dato-fuente").value,
        ruta: $("#dato-ruta").value,
        confianza: $("#dato-confianza").value,
        nota: $("#dato-nota").value,
        frente: v.frente || "",
      };
      if (!body.dato.trim()) return toast("El nombre del dato es obligatorio", "bad");
      try {
        if (esNuevo) await api("/api/datos", { method: "POST", body: JSON.stringify(body) });
        else await api("/api/datos/" + encodeURIComponent(v.id), { method: "PATCH", body: JSON.stringify(body) });
        closeModal();
        toast(esNuevo ? "Dato agregado" : "Dato actualizado", "ok");
        renderFicha(proyecto.codigo_del_proyecto);
      } catch (err) { denial(err); }
    });
  }

  function modalCampo(codigoCampo) {
    const f = state.ficha;
    const c = f.campos.find((x) => x.campo === codigoCampo);
    if (!c) return;
    const opciones = ["Verificado", "Estimado", "Sin dato"].filter((v) => v !== "Verificado" || state.permisos.verificar_campo);

    openModal(`
      <header>
        <h3>${esc(c.campo)} · ${esc(c.nombre_del_campo)}</h3>
        <button class="x" data-close aria-label="Cerrar">×</button>
      </header>
      <div class="body">
        <div class="field">
          <label for="m-valor">Valor</label>
          <textarea id="m-valor" rows="3">${esc(c.valor)}</textarea>
        </div>
        <div class="two-col">
          <div class="field">
            <label for="m-fuente">Fuente</label>
            <input id="m-fuente" value="${esc(c.fuente)}" placeholder="Documento, correo, acta…">
          </div>
          <div class="field">
            <label for="m-confianza">Confianza</label>
            <select id="m-confianza">
              ${opciones.map((o) => `<option ${c.confianza === o ? "selected" : ""}>${o}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="field">
          <label for="m-nota">Nota</label>
          <input id="m-nota" value="${esc(c.nota)}" placeholder="Qué falta, a quién preguntar…">
        </div>
        ${state.permisos.verificar_campo ? "" : `<p class="hint">Tu rol puede registrar el dato, pero no marcarlo como Verificado.</p>`}
      </div>
      <footer>
        <button class="btn btn-ghost btn-sm" data-close>Cancelar</button>
        <button class="btn btn-sm" id="m-guardar">Guardar</button>
      </footer>`);

    $("#m-guardar").addEventListener("click", async () => {
      try {
        await api(`/api/proyectos/${encodeURIComponent(f.proyecto.codigo_del_proyecto)}/campos/${codigoCampo}`, {
          method: "PATCH",
          body: JSON.stringify({
            valor: $("#m-valor").value,
            fuente: $("#m-fuente").value,
            confianza: $("#m-confianza").value,
            nota: $("#m-nota").value,
          }),
        });
        closeModal();
        toast("Campo guardado", "ok");
        renderFicha(f.proyecto.codigo_del_proyecto);
      } catch (err) { denial(err); }
    });
  }

  // ---------------------------------------------------------------- indicadores
  async function renderIndicadores() {
    view.innerHTML = loading("Cargando indicadores…");
    const { indicadores } = await api("/api/indicadores");
    state.indicadores = indicadores;
    const estados = new Map();
    const prioridades = new Map();
    const niveles = new Map();
    const duenos = new Map();
    for (const i of indicadores) {
      const e = i.estado_dato || "Sin dato";
      estados.set(e, (estados.get(e) || 0) + 1);
      const pr = i.prioridad || "Sin dato";
      prioridades.set(pr, (prioridades.get(pr) || 0) + 1);
      const nv = i.nivel || "Sin nivel";
      niveles.set(nv, (niveles.get(nv) || 0) + 1);
      const du = i.dueno || "Sin dueño";
      duenos.set(du, (duenos.get(du) || 0) + 1);
    }
    const partes = [...estados.entries()].map(([label, value]) => ({
      label,
      value,
      color: label === "Calculable" ? COLOR.ok : label === "Parcial" ? COLOR.est : COLOR.bad,
    }));
    const calculables = estados.get("Calculable") || 0;
    const porPrioridad = [...prioridades.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([label, value]) => ({
        label,
        value,
        display: String(value),
        color: label === "Alta" ? COLOR.bad : label === "Media" ? COLOR.est : COLOR.neutral,
      }));
    const porNivel = [...niveles.entries()].sort((a, b) => b[1] - a[1])
      .map(([label, value]) => ({ label, value, display: String(value), color: COLOR.cobalto }));
    const porDueno = [...duenos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([label, value]) => ({ label: cortar(label, 28), title: label, value, display: String(value), color: COLOR.teal }));
    const admin = esAdmin() && state.permisos.editar_campo;
    const prepararGrafico = (i) => {
      const requisitos = [i.formula, i.numerador, i.denominador, i.fuente_campos || i.fuente_documental];
      const definidos = requisitos.filter((v) => v && !["—", "-", "Sin dato"].includes(String(v).trim())).length;
      const porcentaje = Math.round(definidos / requisitos.length * 100);
      const color = i.estado_dato === "Calculable" ? COLOR.ok : i.estado_dato === "Parcial" ? COLOR.est : COLOR.bad;
      return `<div class="indicador-preparacion" role="img" aria-label="Preparación para el cálculo: ${definidos} de ${requisitos.length} requisitos definidos">
        <div class="indicador-preparacion-top"><span>Preparación para el cálculo</span><strong>${definidos}/${requisitos.length}</strong></div>
        <div class="indicador-preparacion-track"><span style="width:${porcentaje}%;background:${color}"></span></div>
        <div class="indicador-preparacion-caption"><span>Fórmula · numerador · denominador · fuente</span><span>${porcentaje}%</span></div>
      </div>`;
    };

    view.innerHTML = `
      <div class="sect-h">
        <div>
          <h2>Indicadores</h2>
          <p class="hint" style="margin-top:6px">Fórmula, línea base, meta y dueño. Cada uno dice si ya se puede calcular o qué dato le falta.</p>
        </div>
        <div class="right">
          <span class="cuenta">${indicadores.length} indicadores</span>
          ${admin ? `<button class="btn btn-sm" id="nuevo-indicador">${icon("indicadores")}Nuevo indicador</button>` : ""}
        </div>
      </div>

      <div class="informe-grid">
        ${chartCard("Estado de cálculo", `${indicadores.length} indicadores`,
          `${donutSVG(partes, `${calculables}/${indicadores.length}`, "calculables")}${leyenda(partes)}`,
          "Calculable: tiene numerador, denominador y fuente. Parcial: falta algún dato. No calculable: falta la base completa.")}

        ${chartCard("Indicadores por prioridad", `${porPrioridad.length} niveles`,
          barList(porPrioridad, { max: Math.max(1, ...porPrioridad.map((p) => p.value)), suffix: "" }),
          "Los de prioridad alta son los que primero conviene completar.")}

        ${chartCard("Indicadores por nivel", `${porNivel.length} niveles`,
          barList(porNivel, { max: Math.max(1, ...porNivel.map((p) => p.value)), suffix: "" }),
          "Permite ver si la medición está concentrada en un solo nivel de gestión.")}

        ${chartCard("Dueños con más indicadores", `${porDueno.length} responsables`,
          barList(porDueno, { max: Math.max(1, ...porDueno.map((p) => p.value)), suffix: "" }),
          "Un dueño con muchos indicadores puede necesitar apoyo para sostener la medición.")}
      </div>

      <div class="cards">
        ${indicadores.map((i) => `
          <article class="card-item indicador-card">
            <div class="top">
              <span class="id">${esc(i.id)}</span>
              <div class="right">
                <span class="chip ${i.prioridad === "Alta" ? "chip-bad" : "chip-mute"}">${esc(i.prioridad || "—")}</span>
                ${admin ? `<button class="btn btn-ghost btn-sm" data-editar-indicador="${esc(i.id)}">Editar</button>` : ""}
              </div>
            </div>
            <h3>${esc(i.indicador)}</h3>
            <p>${esc(i.pregunta)}</p>
            <p><strong style="font-weight:400;color:var(--fg2)">Fórmula:</strong> ${esc(i.formula)}</p>
            ${prepararGrafico(i)}
            <div style="height:1px;background:var(--line);margin:4px 0"></div>
            <div class="row"><span class="k">Línea base</span><span class="v">${esc(i.linea_base_21_oct_2026)}</span></div>
            <div class="row"><span class="k">Meta 2027</span><span class="v">${esc(i.meta_2027)}</span></div>
            <div class="row"><span class="k">Dueño</span><span class="v">${esc(i.dueno)}</span></div>
            <div class="row"><span class="k">Fuente de campos</span><span class="v">${esc(i.fuente_campos || "Sin dato")}</span></div>
            <div class="row"><span class="k">Frecuencia</span><span class="v">${esc(i.frecuencia || "Sin dato")}</span></div>
            <div class="row" style="margin-top:6px">
              <span class="chip ${i.estado_dato === "Calculable" ? "chip-ok" : i.estado_dato === "Parcial" ? "chip-warn" : "chip-bad"}">${esc(i.estado_dato || "—")}</span>
              ${admin ? `<button class="btn btn-ghost btn-sm" data-borrar-indicador="${esc(i.id)}">Eliminar</button>` : ""}
            </div>
          </article>`).join("") || `<div class="vacio">Sin indicadores.</div>`}
      </div>`;

    if ($("#nuevo-indicador")) $("#nuevo-indicador").addEventListener("click", () => modalIndicador());
    $$("[data-editar-indicador]").forEach((b) => b.addEventListener("click", () => modalIndicador(b.dataset.editarIndicador)));
    $$("[data-borrar-indicador]").forEach((b) => b.addEventListener("click", async () => {
      const i = (state.indicadores || []).find((x) => x.id === b.dataset.borrarIndicador);
      if (!i || !window.confirm(`¿Eliminar el indicador «${i.indicador}»? Esta acción queda en auditoría.`)) return;
      try {
        await api("/api/indicadores/" + encodeURIComponent(i.id), { method: "DELETE" });
        toast("Indicador eliminado", "ok");
        renderIndicadores();
      } catch (err) { denial(err); }
    }));
  }

  function modalIndicador(id = null) {
    const i = (state.indicadores || []).find((x) => x.id === id) || {};
    const campo = (clave, etiqueta, extra = "") => `
      <div class="field">
        <label for="ind-${clave}">${esc(etiqueta)}</label>
        ${extra || `<input id="ind-${clave}" value="${esc(i[clave] ?? "")}">`}
      </div>`;
    const selector = (clave, etiqueta, opciones) => `
      <div class="field"><label for="ind-${clave}">${esc(etiqueta)}</label>
        <select id="ind-${clave}">${opciones.map((o) => `<option ${String(i[clave] || "") === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>
      </div>`;
    openModal(`
      <header><h3>${id ? "Editar indicador" : "Nuevo indicador"}</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
      <div class="body indicador-form">
        <div class="two-col">
          ${campo("indicador", "Nombre del indicador")}
          ${campo("id", "Código", `<input id="ind-id" value="${esc(i.id ?? "")}" ${id ? "readonly" : ""} placeholder="Se genera si lo dejas vacío">`)}
        </div>
        ${campo("pregunta", "Pregunta que responde", `<textarea id="ind-pregunta" rows="2">${esc(i.pregunta ?? "")}</textarea>`)}
        ${campo("formula", "Fórmula", `<textarea id="ind-formula" rows="2">${esc(i.formula ?? "")}</textarea>`)}
        <div class="two-col">
          ${campo("numerador", "Numerador")}
          ${campo("denominador", "Denominador")}
        </div>
        ${campo("fuente_campos", "Campos o datos que usa (separa con comas)")}
        ${campo("fuente_documental", "Fuente documental")}
        <div class="two-col">
          ${selector("nivel", "Nivel", ["", "Institucional", "Programa", "Proyecto", "Componente", "Otro"])}
          ${selector("prioridad", "Prioridad", ["Alta", "Media", "Baja"])}
        </div>
        <div class="two-col">
          ${campo("linea_base_21_oct_2026", "Línea base al 21-oct-2026")}
          ${campo("meta_2027", "Meta 2027")}
        </div>
        <div class="two-col">
          ${campo("unidad", "Unidad")}
          ${campo("frecuencia", "Frecuencia")}
        </div>
        <div class="two-col">
          ${campo("dueno", "Dueño del indicador")}
          ${selector("estado_dato", "Estado de cálculo", ["Calculable", "Parcial", "No calculable", "Sin dato"])}
        </div>
        ${campo("decision_pendiente", "Decisión pendiente", `<textarea id="ind-decision_pendiente" rows="2">${esc(i.decision_pendiente ?? "")}</textarea>`)}
        <section class="impacto-panel" id="impacto-indicador">
          <div class="chart-head"><h3>Datos ya registrados que se verían afectados</h3><span class="cuenta" id="impacto-cuenta">Escribe el nombre, la fórmula o los campos</span></div>
          <p class="hint">El sistema busca coincidencias en los datos cargados y en la ficha. No modifica nada: solo muestra qué registros conviene revisar antes de guardar.</p>
          <div id="impacto-cuerpo"><div class="cargando">Sin búsqueda todavía.</div></div>
        </section>
      </div>
      <footer>
        <button class="btn btn-ghost" data-close>Cancelar</button>
        <button class="btn" id="guardar-indicador">${id ? "Guardar cambios" : "Crear indicador"}</button>
      </footer>`);

    const buscarImpacto = async () => {
      const cuerpo = $("#impacto-cuerpo");
      if (!cuerpo) return;
      const q = $("#ind-indicador")?.value || "";
      const formula = $("#ind-formula")?.value || "";
      const fuente = $("#ind-fuente_campos")?.value || "";
      if ((q + formula + fuente).trim().length < 3) {
        cuerpo.innerHTML = `<div class="cargando">Escribe al menos 3 letras para ver los datos afectados.</div>`;
        $("#impacto-cuenta").textContent = "Sin búsqueda";
        return;
      }
      cuerpo.innerHTML = `<div class="cargando">Buscando coincidencias…</div>`;
      try {
        const r = await api("/api/indicadores/afectados?" + new URLSearchParams({ q, formula, fuente_campos: fuente }).toString());
        $("#impacto-cuenta").textContent = `${r.resumen.proyectos} proyectos · ${r.resumen.datos} datos · ${r.resumen.campos} campos`;
        if (!r.resumen.proyectos) {
          cuerpo.innerHTML = `<div class="vacio">No hay coincidencias con ese texto. Revisa el nombre de los campos o la fuente.</div>`;
          return;
        }
        cuerpo.innerHTML = `
          <div class="impacto-proyectos">${r.proyectos.map((p) => `<span class="chip chip-soft" title="${esc(p.nombre)}">${esc(etiquetaProyecto(p.codigo, p.nombre))}</span>`).join("")}</div>
          <div class="tabla-wrap" style="margin-top:10px"><table>
            <thead><tr><th>Proyecto</th><th>Componente / dato</th><th>Valor</th><th>Fuente</th><th>Confianza</th></tr></thead>
            <tbody>${r.datos.slice(0, 12).map((d) => `<tr>
              <td class="mono">${esc(etiquetaProyecto(d.codigo, d.proyecto))}</td>
              <td>${esc(d.componente)}${d.componente && d.dato ? " · " : ""}${esc(d.dato)}</td>
              <td>${esc(d.valor || "Sin dato")}</td>
              <td><span class="hint">${esc(d.fuente || "—")}</span></td>
              <td>${confianzaChip(d.confianza || "Sin dato")}</td>
            </tr>`).join("")}</tbody>
          </table></div>
          ${r.datos.length > 12 ? `<p class="hint">Se muestran 12 de ${r.datos.length} datos coincidentes.</p>` : ""}`;
      } catch (err) {
        cuerpo.innerHTML = `<div class="vacio">${esc(err.message)}</div>`;
      }
    };
    let t;
    ["ind-indicador", "ind-formula", "ind-fuente_campos"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", () => { clearTimeout(t); t = setTimeout(buscarImpacto, 420); });
    });
    buscarImpacto();

    $("#guardar-indicador").addEventListener("click", async () => {
      const body = {};
      ["id", "indicador", "nivel", "prioridad", "pregunta", "formula", "numerador", "denominador",
        "fuente_campos", "fuente_documental", "linea_base_21_oct_2026", "meta_2027", "dueno", "frecuencia",
        "unidad", "estado_dato", "decision_pendiente"].forEach((k) => {
        const el = document.getElementById("ind-" + k);
        if (el && el.value !== undefined) body[k] = el.value;
      });
      if (!String(body.indicador || "").trim()) return toast("El nombre es obligatorio", "bad");
      try {
        if (id) await api("/api/indicadores/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify(body) });
        else await api("/api/indicadores", { method: "POST", body: JSON.stringify(body) });
        closeModal();
        toast(id ? "Indicador actualizado" : "Indicador creado", "ok");
        renderIndicadores();
      } catch (err) { denial(err); }
    });
  }

  // ---------------------------------------------------------------- validación
  async function renderValidacion() {
    view.innerHTML = loading("Cargando validación…");
    const { vacios, discrepancias } = await api("/api/validacion");
    const abiertos = vacios.filter((v) => v.estado !== "Resuelto");
    const altas = abiertos.filter((v) => v.prioridad === "Alta");
    const discAbiertas = discrepancias.filter((d) => d.estado !== "Resuelta");
    const puede = state.permisos.resolver_hallazgo;
    const recortar = (s, n = 44) => {
      const t = String(s || "Sin dato");
      return t.length > n ? t.slice(0, n - 1) + "…" : t;
    };

    const prioridades = ["Alta", "Media", "Baja"].map((p) => ({
      label: p,
      value: abiertos.filter((v) => v.prioridad === p).length,
      display: String(abiertos.filter((v) => v.prioridad === p).length),
      color: p === "Alta" ? COLOR.bad : p === "Media" ? COLOR.est : COLOR.neutral,
    }));
    const vaciosProyecto = contarPorProyecto(abiertos).map((x) => ({ ...x, color: COLOR.ver }));
    const discProyecto = contarPorProyecto(discAbiertas).map((x) => ({ ...x, color: COLOR.bad }));

    const fuentesDisc = new Map();
    for (const d of discAbiertas) {
      for (const f of [d.fuente_1, d.fuente_2]) {
        const k = f || "Sin dato";
        fuentesDisc.set(k, (fuentesDisc.get(k) || 0) + 1);
      }
    }
    const discFuente = [...fuentesDisc.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([label, value]) => ({ label: recortar(label), title: label, value, display: String(value), color: COLOR.orange }));

    view.innerHTML = `
      <div class="sect-h">
        <div>
          <h2>Validación</h2>
          <p class="hint" style="margin-top:6px">${abiertos.length} vacíos abiertos (${altas.length} de prioridad alta) y ${discAbiertas.length} discrepancias sin cerrar.</p>
        </div>
      </div>

      <div class="informe-grid">
        ${chartCard("Vacíos abiertos por prioridad", `${abiertos.length} abiertos`,
          barList(prioridades, { max: Math.max(1, ...prioridades.map((p) => p.value)), suffix: "" }),
          "Prioridad alta: bloquea una decisión o un indicador.")}

        ${chartCard("Vacíos por proyecto", `${vaciosProyecto.length} proyectos`,
          barList(vaciosProyecto, { max: Math.max(1, ...vaciosProyecto.map((x) => x.value)), suffix: "" }),
          "Dónde se concentran los datos que faltan.")}

        ${chartCard("Discrepancias por proyecto", `${discProyecto.length} proyectos`,
          barList(discProyecto, { max: Math.max(1, ...discProyecto.map((x) => x.value)), suffix: "" }),
          "Proyectos con más versiones distintas de un mismo dato.")}

        ${chartCard("Discrepancias por fuente", `${discFuente.length} fuentes`,
          barList(discFuente, { max: Math.max(1, ...discFuente.map((x) => x.value)), suffix: "" }),
          "Fuentes que más veces contradicen a otra fuente.")}
      </div>

      <section>
        <div class="sect-h"><h2 style="font-size:16px">Vacíos</h2><span class="cuenta">${vacios.length}</span></div>
        <div class="tabla-wrap">
          <table>
            <thead><tr><th>Prioridad</th><th>Proyecto</th><th>Qué falta</th><th>A quién</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              ${vacios.map((v) => `
                <tr>
                  <td><span class="chip ${v.prioridad === "Alta" ? "chip-bad" : v.prioridad === "Media" ? "chip-warn" : "chip-mute"}">${esc(v.prioridad)}</span></td>
                  <td><span class="mono">${esc(v.codigo_del_proyecto || v.n_o)}</span><div class="sub">${esc(v.nombre_del_proyecto || nombreProyecto(v.codigo_del_proyecto) || "")}</div></td>
                  <td>${esc(v.que_falta)}</td>
                  <td><span class="hint">${esc(v.preguntar_a)}</span></td>
                  <td>${v.estado === "Resuelto" ? `<span class="chip chip-ok">Resuelto</span>` : `<span class="chip chip-mute">Abierto</span>`}</td>
                  <td class="num">${puede ? `<button class="btn btn-ghost btn-sm" data-vacio="${v.id}" data-estado="${v.estado === "Resuelto" ? "Abierto" : "Resuelto"}">${v.estado === "Resuelto" ? "Reabrir" : "Resolver"}</button>` : ""}</td>
                </tr>`).join("") || `<tr><td colspan="6"><div class="cargando">Nada pendiente.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <div class="sect-h"><h2 style="font-size:16px">Discrepancias entre fuentes</h2><span class="cuenta">${discrepancias.length}</span></div>
        <div class="tabla-wrap">
          <table>
            <thead><tr><th>Proyecto</th><th>Dato</th><th>Fuente 1</th><th>Valor 1</th><th>Fuente 2</th><th>Valor 2</th><th></th></tr></thead>
            <tbody>
              ${discrepancias.map((d) => `
                <tr>
                  <td><span class="mono">${esc(d.codigo_del_proyecto || d.n_o)}</span><div class="sub">${esc(d.nombre_del_proyecto || nombreProyecto(d.codigo_del_proyecto) || "")}</div></td>
                  <td>${esc(d.dato)}</td>
                  <td><span class="hint">${esc(d.fuente_1)}</span></td>
                  <td>${esc(d.valor_1)}</td>
                  <td><span class="hint">${esc(d.fuente_2)}</span></td>
                  <td>${esc(d.valor_2)}</td>
                  <td class="num">${puede ? `<button class="btn btn-ghost btn-sm" data-disc="${d.id}" data-estado="${d.estado === "Resuelta" ? "Abierta" : "Resuelta"}">${d.estado === "Resuelta" ? "Reabrir" : "Cerrar"}</button>` : ""}</td>
                </tr>`).join("") || `<tr><td colspan="7"><div class="cargando">Sin discrepancias.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </section>`;

    $$("[data-vacio]").forEach((b) => b.addEventListener("click", async () => {
      try {
        await api("/api/validacion/vacios/" + b.dataset.vacio, { method: "PATCH", body: JSON.stringify({ estado: b.dataset.estado }) });
        toast("Vacío actualizado", "ok");
        renderValidacion();
      } catch (err) { denial(err); }
    }));
    $$("[data-disc]").forEach((b) => b.addEventListener("click", async () => {
      try {
        await api("/api/validacion/discrepancias/" + b.dataset.disc, { method: "PATCH", body: JSON.stringify({ estado: b.dataset.estado }) });
        toast("Discrepancia actualizada", "ok");
        renderValidacion();
      } catch (err) { denial(err); }
    }));
  }

  // ---------------------------------------------------------------- informes
  function donutSVG(partes, centro, sub) {
    const total = partes.reduce((n, p) => n + Number(p.value || 0), 0);
    const r = 48;
    const c = 2 * Math.PI * r;
    let offset = 0;
    const segmentos = partes.map((p) => {
      const largo = total ? c * (Number(p.value || 0) / total) : 0;
      const el = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${p.color}" stroke-width="14"
        stroke-dasharray="${largo} ${c - largo}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"></circle>`;
      offset += largo;
      return el;
    }).join("");
    return `
      <div class="donut-wrap">
        <svg viewBox="0 0 120 120" class="donut" role="img" aria-label="${esc(centro)}">${segmentos}</svg>
        <div class="donut-center"><strong>${esc(centro)}</strong><span>${esc(sub)}</span></div>
      </div>`;
  }

  function leyenda(partes) {
    return `<div class="legend">${partes.map((p) => `
      <div class="legend-item">
        <span class="dot" style="background:${p.color}"></span>
        <span class="legend-label">${esc(p.label)}</span>
        <strong>${esc(p.value)}</strong>
      </div>`).join("")}</div>`;
  }

  // Paleta única para que todos los gráficos hablen el mismo idioma visual.
  const COLOR = {
    ver: "#0047AB",
    est: "#B26A00",
    sin: "#8A93A8",
    ok: "#1E7B4B",
    bad: "#B3261E",
    neutral: "#8A93A8",
    purple: "#6B46C1",
    orange: "#B26A00",
    cobalto: "#0047AB",
    marino: "#0B1F4D",
    teal: "#0E7490",
  };

  const chartCard = (title, cuenta, body, foot = "") => `
    <section class="chart-card">
      <div class="chart-head"><h3>${esc(title)}</h3><span class="cuenta">${esc(cuenta)}</span></div>
      ${body}
      ${foot ? `<p class="hint">${esc(foot)}</p>` : ""}
    </section>`;

  function leyendaColores(partes) {
    return `<div class="legend-inline">${partes.map((p) => `
      <span><i class="dot" style="background:${p.color}"></i>${esc(p.label)}</span>`).join("")}</div>`;
  }

  function barList(items, { max = 100, suffix = " %", color = COLOR.ver } = {}) {
    const tope = Number(max) > 0 ? Number(max) : Math.max(1, ...items.map((it) => Number(it.value) || 0));
    return `<div class="bar-list">${items.map((it) => {
      const valor = Number(it.value) || 0;
      const ancho = Math.max(0, Math.min(100, (valor / tope) * 100));
      return `
        <div class="bar-row">
          <div class="bar-top">
            <span class="bar-label" title="${esc(it.title || it.label)}">${esc(it.label)}</span>
            <span class="bar-value">${esc(it.display ?? valor + suffix)}</span>
          </div>
          <div class="bar-track"><span class="bar-fill" style="width:${ancho}%;background:${it.color || color}"></span></div>
          ${it.sub ? `<div class="bar-sub">${esc(it.sub)}</div>` : ""}
        </div>`;
    }).join("")}</div>`;
  }

  function stackedBarList(items, { segments = [], suffix = "", showLegend = false } = {}) {
    return `
      ${showLegend ? leyendaColores(segments) : ""}
      <div class="stack-list">${items.map((it) => {
        const total = segments.reduce((n, s) => n + (Number(it[s.key]) || 0), 0) || 1;
        return `
          <div class="stack-row">
            <div class="stack-top">
              <span class="stack-label" title="${esc(it.title || it.label)}">${esc(it.label)}</span>
              <span class="stack-value">${esc(it.display ?? `${total}${suffix}`)}</span>
            </div>
            <div class="stack-track" role="img" aria-label="${esc(it.label)}: ${segments.map((s) => `${s.label} ${Number(it[s.key]) || 0}`).join(", ")}">
              ${segments.map((s) => {
                const v = Number(it[s.key]) || 0;
                const w = total ? (v / total) * 100 : 0;
                return `<span class="stack-seg" style="width:${w}%;background:${s.color}" title="${esc(s.label)}: ${v}"></span>`;
              }).join("")}
            </div>
            ${it.sub ? `<div class="bar-sub">${esc(it.sub)}</div>` : ""}
          </div>`;
      }).join("")}</div>`;
  }

  // Normaliza el texto libre de estado para poder graficarlo sin inventar datos.
  function estadoCorto(estado) {
    const s = String(estado || "").toLowerCase();
    if (!s.trim()) return "Sin dato";
    if (/pendiente de ejecución|pendiente de ejecucion/.test(s)) return "Pendiente";
    if (/en ejecución|en ejecucion|ejecutada/.test(s)) return "En ejecución";
    if (/activo/.test(s)) return "Activo";
    if (/en evaluación|en evaluacion|en ponderación|en ponderacion|subsanación|subsanacion|ofertada/.test(s)) return "En evaluación";
    if (/en cartera/.test(s)) return "En cartera";
    if (/en diseño|en diseno/.test(s)) return "En diseño";
    if (/propuesta/.test(s)) return "Propuesta";
    if (/confirmar/.test(s)) return "A confirmar";
    return "Otro";
  }

  const COLOR_ESTADO = {
    "En ejecución": COLOR.ok,
    "Activo": COLOR.ok,
    "En cartera": COLOR.ver,
    "En evaluación": COLOR.purple,
    "En diseño": COLOR.orange,
    "Propuesta": COLOR.neutral,
    "Pendiente": COLOR.est,
    "A confirmar": COLOR.bad,
    "Otro": COLOR.neutral,
  };
  const colorEstado = (k) => COLOR_ESTADO[k] || COLOR.neutral;

  function contarEstados(proyectos) {
    const mapa = new Map();
    for (const p of proyectos || []) {
      const k = estadoCorto(p.estado);
      mapa.set(k, (mapa.get(k) || 0) + 1);
    }
    return [...mapa.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([label, value]) => ({ label, value, display: String(value), color: colorEstado(label) }));
  }

  function bucketsCobertura(proyectos) {
    const grupos = [
      { label: "Alta (80–100 %)", value: 0, color: COLOR.ver },
      { label: "Media (50–79 %)", value: 0, color: COLOR.est },
      { label: "Baja (< 50 %)", value: 0, color: COLOR.bad },
    ];
    for (const p of proyectos || []) {
      const v = Number(p.pct ?? p.cobertura?.pct) || 0;
      if (v >= 80) grupos[0].value++;
      else if (v >= 50) grupos[1].value++;
      else grupos[2].value++;
    }
    return grupos.filter((g) => g.value > 0);
  }

  function fuentesConfiabilidad(fuentes) {
    const mapa = new Map();
    for (const f of fuentes || []) {
      const k = f.confiabilidad || "Sin dato";
      mapa.set(k, (mapa.get(k) || 0) + 1);
    }
    return ["Alta", "Media", "Baja", "Sin dato"]
      .filter((k) => mapa.has(k))
      .map((k) => ({
        label: k,
        value: mapa.get(k),
        color: k === "Alta" ? COLOR.ok : k === "Media" ? COLOR.est : k === "Baja" ? COLOR.bad : COLOR.neutral,
      }));
  }

  function contarPorProyecto(items) {
    const mapa = new Map();
    for (const x of items || []) {
      const k = x.codigo || x.codigo_del_proyecto || x.n_o || "Sin dato";
      mapa.set(k, (mapa.get(k) || 0) + 1);
    }
    return [...mapa.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([label, value]) => ({ label, value, display: String(value) }));
  }

  function contarPorClave(items, key) {
    const mapa = new Map();
    for (const x of items || []) {
      const k = x[key] || "Sin dato";
      mapa.set(k, (mapa.get(k) || 0) + 1);
    }
    return [...mapa.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([label, value]) => ({ label, value, display: String(value) }));
  }

  function agruparCamposPorResponsable(campos) {
    const mapa = new Map();
    for (const c of campos || []) {
      const k = c.responsable || "Sin responsable";
      const acc = mapa.get(k) || { label: k, con: 0, sin: 0, total: 0 };
      acc.con += Math.max(0, Number(c.total) - Number(c.sinDato));
      acc.sin += Number(c.sinDato) || 0;
      acc.total += Number(c.total) || 0;
      mapa.set(k, acc);
    }
    return [...mapa.values()]
      .map((x) => ({ ...x, display: `${x.sin} sin dato`, sub: `${x.con} de ${x.total} con dato` }))
      .sort((a, b) => b.sin - a.sin)
      .slice(0, 8);
  }

  function normalizarFormato(formato) {
    const s = String(formato || "").toLowerCase();
    if (!s.trim() || s === "sin dato") return "Sin dato";
    if (s.includes(",")) return "Mixto";
    if (s.includes("pdf")) return "PDF";
    if (s.includes("xls") || s.includes("excel")) return "Excel";
    if (s.includes("doc") || s.includes("word")) return "Word";
    if (s.includes("ppt") || s.includes("powerpoint")) return "PowerPoint";
    if (s.includes("md") || s.includes("markdown")) return "Markdown";
    if (s.includes("correo") || s.includes("eml")) return "Correo";
    if (s.includes("html")) return "HTML";
    if (s.includes("json")) return "JSON";
    if (s.includes("sistema") || s.includes("metadatos") || s.includes("memoria")) return "Sistema";
    return "Otro";
  }

  function agruparFormatos(items) {
    const mapa = new Map();
    for (const it of items || []) {
      const k = normalizarFormato(it.formato);
      mapa.set(k, (mapa.get(k) || 0) + (Number(it.total) || 0));
    }
    return [...mapa.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([label, value]) => ({ label, value, display: String(value) }));
  }

  function heatmapCobertura(m) {
    if (!m || !m.proyectos?.length || !m.campos?.length) {
      return `<div class="vacio">Sin datos para el mapa de calor.</div>`;
    }
    const clase = (estado) => estado === "Verificado" ? "hm-ver" : estado === "Estimado" ? "hm-est" : "hm-sin";
    return `
      <div class="heatmap-wrap">
        <div class="heatmap" style="grid-template-columns:minmax(150px,190px) repeat(${m.campos.length}, minmax(16px,1fr))">
          <div class="hm-corner">Proyecto</div>
          ${m.campos.map((c) => `<div class="hm-col" title="${esc(c.nombre)}">${esc(c.id)}</div>`).join("")}
          ${m.proyectos.map((p) => `
            <div class="hm-row-label" title="${esc(p.nombre)}">
              <a href="#/ficha/${encodeURIComponent(p.codigo)}">${esc(p.codigo)}</a>
              <span>${esc(p.nombre)}</span>
            </div>
            ${p.campos.map((c) => `<div class="hm-cell ${clase(c.estado)}" title="${esc(p.codigo)} · ${esc(c.campo)}: ${esc(c.estado)}"></div>`).join("")}
          `).join("")}
        </div>
      </div>`;
  }

  function fichaStrip(campos) {
    const clase = (c) => c === "Verificado" ? "fs-ver" : c === "Estimado" ? "fs-est" : "fs-sin";
    return `<div class="ficha-strip">${(campos || []).map((c) => `
      <span class="fs-cell ${clase(c.confianza)}" title="${esc(c.campo)} · ${esc(c.nombre_del_campo)}: ${esc(c.confianza)}">${esc(c.campo)}</span>`).join("")}</div>`;
  }

  function evolucionSVG(series) {
    const anos = (series || []).filter((s) => /^20\d{2}$/.test(s.anio));
    if (!anos.length) return `<div class="vacio">No hay períodos con año declarado.</div>`;
    const w = 520, h = 170, px = 34, py = 18;
    const max = Math.max(1, ...anos.map((s) => s.total));
    const x = (i) => anos.length === 1 ? w / 2 : px + (i * (w - 2 * px)) / (anos.length - 1);
    const y = (v) => h - py - (v / max) * (h - 2 * py);
    const puntos = anos.map((s, i) => `${x(i).toFixed(1)},${y(s.total).toFixed(1)}`).join(" ");
    const area = `M${x(0).toFixed(1)} ${h - py} L${puntos.split(" ").join(" L")} L${x(anos.length - 1).toFixed(1)} ${h - py} Z`;
    const grid = [0, .25, .5, .75, 1].map((f) => {
      const gy = h - py - f * (h - 2 * py);
      return `<line class="trend-grid" x1="${px}" y1="${gy}" x2="${w - 8}" y2="${gy}"/>
        <text class="trend-label" x="4" y="${gy + 3}">${Math.round(max * f)}</text>`;
    }).join("");
    return `<div class="trend-wrap"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Evolución histórica de datos registrados">
      <defs><linearGradient id="gradCobalto" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0047AB"/><stop offset="100%" stop-color="#0047AB" stop-opacity="0"/></linearGradient></defs>
      ${grid}<path class="trend-area" d="${area}"/>
      <polyline class="trend-line" points="${puntos}"/>
      ${anos.map((s, i) => `<circle class="trend-dot" cx="${x(i).toFixed(1)}" cy="${y(s.total).toFixed(1)}" r="3.4"><title>${esc(s.anio)}: ${s.total} datos · ${s.fuentes} fuentes · ${s.pctVerificado} % verificado</title></circle>
        <text class="trend-label" x="${x(i).toFixed(1)}" y="${h - 4}" text-anchor="middle">${esc(s.anio)}</text>`).join("")}
    </svg></div>`;
  }

  function comparacionHTML(evolucion) {
    const cmp = evolucion?.comparacion || [];
    if (!cmp.length) return `<p class="hint">No hay dos períodos con año declarado para comparar.</p>`;
    const p = evolucion.periodos;
    return `<p class="hint" style="margin-bottom:8px">${esc(p.anterior)} frente a ${esc(p.actual)}</p>
      ${cmp.map((x) => {
        const sube = x.delta >= 0;
        return `<div class="compare-row">
          <span>${esc(x.etiqueta)}</span>
          <span class="hint">${x.anterior}${esc(x.unidad)} → <strong style="color:var(--fg)">${x.actual}${esc(x.unidad)}</strong></span>
          <span class="delta ${sube ? "" : "down"}">${sube ? "+" : ""}${x.delta}${esc(x.unidad)}</span>
        </div>`;
      }).join("")}`;
  }

  // ------------------------------------------------------------ decisiones
  const DECISION_TONO = {
    replicar: { color: COLOR.ok, label: "Replicar" },
    completar: { color: COLOR.est, label: "Completar ficha" },
    verificar: { color: COLOR.ver, label: "Reforzar verificación" },
    atender: { color: COLOR.bad, label: "Atender primero" },
  };

  function decisionScatterSVG(dec = {}) {
    const ranking = Array.isArray(dec.ranking) ? dec.ranking : [];
    const promedios = dec.promedios || { cobertura: 0, verificado: 0 };
    const W = 660, H = 370, L = 48, R = 20, T = 26, B = 46;
    const iw = W - L - R, ih = H - T - B;
    const clamp = (v) => Math.max(0, Math.min(100, Number(v) || 0));
    const x = (v) => L + (clamp(v) / 100) * iw;
    const y = (v) => T + (1 - clamp(v) / 100) * ih;
    const cx = x(promedios.cobertura), cy = y(promedios.verificado);
    const derecha = W - R, abajo = T + ih;

    const cuadrantes = `
      <rect x="${L}" y="${T}" width="${cx - L}" height="${cy - T}" fill="#FDF3E2" opacity=".7"/>
      <rect x="${cx}" y="${T}" width="${derecha - cx}" height="${cy - T}" fill="#E6F4EC" opacity=".75"/>
      <rect x="${L}" y="${cy}" width="${cx - L}" height="${abajo - cy}" fill="#FBE9EA" opacity=".7"/>
      <rect x="${cx}" y="${cy}" width="${derecha - cx}" height="${abajo - cy}" fill="#E8F0FC" opacity=".8"/>`;

    const rejilla = [0, 25, 50, 75, 100].map((t) => `
      <line x1="${x(t)}" y1="${T}" x2="${x(t)}" y2="${abajo}" stroke="#DCE5F5" stroke-width="1"/>
      <line x1="${L}" y1="${y(t)}" x2="${derecha}" y2="${y(t)}" stroke="#DCE5F5" stroke-width="1"/>
      <text x="${x(t)}" y="${abajo + 17}" text-anchor="middle" class="scatter-tick">${t}</text>
      <text x="${L - 10}" y="${y(t) + 4}" text-anchor="end" class="scatter-tick">${t}</text>`).join("");

    const mejores = ranking[0]?.codigo;
    const puntos = ranking.map((p, i) => {
      const px = x(p.pct), py = y(p.pctVerificado);
      const tono = DECISION_TONO[p.cuadrante] || { color: COLOR.neutral };
      const destacado = p.codigo === mejores;
      const etiqueta = `${p.codigo} · ${p.nombre} · cobertura ${p.pct} % · verificado ${p.pctVerificado} % · ${p.cuadranteLabel} · ${p.brechas} brechas`;
      return `<g class="scatter-point${destacado ? " destacado" : ""}" data-decision-codigo="${esc(p.codigo)}" tabindex="0" role="button" aria-label="${esc(etiqueta)}">
        <circle cx="${px}" cy="${py}" r="${destacado ? 9 : 6.5}" fill="${tono.color}" stroke="#fff" stroke-width="2"/>
        ${destacado || i < 8 ? `<text x="${px + 10}" y="${py + 3.5}" class="scatter-label">${esc(p.codigo)}</text>` : ""}
        <title>${esc(etiqueta)}</title>
      </g>`;
    }).join("");

    return `
      <div class="scatter-wrap">
        <svg viewBox="0 0 ${W} ${H}" class="scatter-svg" role="img" aria-label="Matriz de decisiones: cobertura contra verificación por proyecto">
          ${cuadrantes}${rejilla}
          <line x1="${cx}" y1="${T}" x2="${cx}" y2="${abajo}" stroke="${COLOR.marino}" stroke-width="1.5" stroke-dasharray="5 4" opacity=".55"/>
          <line x1="${L}" y1="${cy}" x2="${derecha}" y2="${cy}" stroke="${COLOR.marino}" stroke-width="1.5" stroke-dasharray="5 4" opacity=".55"/>
          <text x="${L + 8}" y="${T + 15}" class="scatter-quad">COMPLETAR FICHA</text>
          <text x="${derecha - 8}" y="${T + 15}" text-anchor="end" class="scatter-quad" fill="${COLOR.ok}">REPLICAR</text>
          <text x="${L + 8}" y="${abajo - 9}" class="scatter-quad" fill="${COLOR.bad}">ATENDER PRIMERO</text>
          <text x="${derecha - 8}" y="${abajo - 9}" text-anchor="end" class="scatter-quad">VERIFICAR</text>
          <text x="${L + iw / 2}" y="${H - 6}" text-anchor="middle" class="scatter-axis">Cobertura de la ficha (%)</text>
          <text transform="translate(13 ${T + ih / 2}) rotate(-90)" text-anchor="middle" class="scatter-axis">Verificación (%)</text>
          ${puntos}
        </svg>
      </div>
      <div class="legend-inline decision-legend">
        ${Object.entries(DECISION_TONO).map(([k, v]) => `<span><i class="dot" style="background:${v.color}"></i>${esc(v.label)}</span>`).join("")}
        <span class="decision-media">Líneas: promedios reales (${promedios.cobertura} % / ${promedios.verificado} %)</span>
      </div>`;
  }

  function rankingDecisionesHTML(dec = {}) {
    const ranking = (Array.isArray(dec.ranking) ? dec.ranking : []).slice(0, 8);
    if (!ranking.length) return `<div class="vacio">No hay proyectos para ordenar.</div>`;
    return `<div class="decision-ranking">${ranking.map((p, i) => {
      const tono = DECISION_TONO[p.cuadrante] || { color: COLOR.neutral };
      return `<button type="button" class="decision-row" data-decision-codigo="${esc(p.codigo)}" title="Abrir la ficha de ${esc(p.nombre)}">
        <span class="decision-pos">${i + 1}</span>
        <span class="decision-name"><strong>${esc(p.codigo)}</strong><small>${esc(cortar(p.nombre, 38))}</small></span>
        <span class="decision-num"><b>${p.pct} %</b><small>cobertura</small></span>
        <span class="decision-num"><b>${p.pctVerificado} %</b><small>verificado</small></span>
        <span class="decision-tag" style="--tag:${tono.color}">${esc(p.cuadranteLabel)}</span>
      </button>`;
    }).join("")}</div>`;
  }

  function accionesHTML(dec = {}) {
    const acciones = Array.isArray(dec.acciones) ? dec.acciones : [];
    if (!acciones.length) return `<div class="vacio">No hay acciones sugeridas con los datos registrados.</div>`;
    return `<div class="decision-acciones">${acciones.map((a) => `
      <article class="decision-accion ${esc(a.tipo || "")}">
        <span class="accion-kicker">${esc(a.tituloCorto || "Acción")}</span>
        <h4>${esc(a.titulo)}</h4>
        <p>${esc(a.detalle)}</p>
        <a class="btn btn-ghost btn-sm" href="${esc(a.href || "#/reportes")}">${esc(a.boton || "Ver detalle")}</a>
      </article>`).join("")}</div>`;
  }

  function decisionPanelHTML(dec = {}) {
    const ranking = Array.isArray(dec.ranking) ? dec.ranking : [];
    const promedios = dec.promedios || { cobertura: 0, verificado: 0 };
    const replicar = ranking.filter((p) => p.cuadrante === "replicar").length;
    const atender = ranking.filter((p) => p.cuadrante === "atender").length;
    return `
      <section class="panel decision-panel" id="panel-calidad-decisiones">
        <div class="chart-head decision-head">
          <div>
            <h3>Matriz de calidad: cobertura contra verificación</h3>
            <p class="hint" style="margin-top:5px">Cada punto es un proyecto real. Esta matriz apoya la calidad de la ficha y también está disponible en Informes.</p>
          </div>
          <span class="cuenta">${ranking.length} proyectos · ${replicar} para replicar · ${atender} prioritarios</span>
        </div>

        <div class="decision-grid">
          <div class="decision-scatter">
            ${decisionScatterSVG(dec)}
          </div>
          <div class="decision-side">
            <div class="decision-mini">
              <div><span>Promedio de cobertura</span><strong>${promedios.cobertura} %</strong></div>
              <div><span>Promedio verificado</span><strong>${promedios.verificado} %</strong></div>
            </div>
            <div class="decision-subhead">
              <h4>Ranking de mejores prácticas</h4>
              <span class="hint">Cobertura + verificación, con menos brechas como desempate</span>
            </div>
            ${rankingDecisionesHTML(dec)}
          </div>
        </div>

        <div class="decision-subhead" style="margin-top:20px">
          <h4>Acciones sugeridas</h4>
          <span class="hint">Se derivan de brechas, campos faltantes y fuentes registradas</span>
        </div>
        ${accionesHTML(dec)}
      </section>`;
  }

  // -------------------------------------------------- decisiones estratégicas
  const AREA_COLOR = {
    Operaciones: COLOR.ver, Tecnología: COLOR.teal, Confianza: COLOR.ok,
    Medición: COLOR.purple, Estrategia: COLOR.cobalto, Finanzas: COLOR.est, Datos: COLOR.ver,
  };

  function flujoDecisionesSVG(flujo = []) {
    const pasos = Array.isArray(flujo) ? flujo : [];
    const W = 920, H = 116, ancho = 196, alto = 70, gap = (W - pasos.length * ancho) / Math.max(1, pasos.length - 1);
    const colores = [COLOR.est, COLOR.ver, COLOR.cobalto, COLOR.ok];
    const nodos = pasos.map((p, i) => {
      const x = i * (ancho + gap);
      const flecha = i < pasos.length - 1
        ? `<path d="M${x + ancho + 6} 35h${Math.max(8, gap - 12)}" stroke="${COLOR.sin}" stroke-width="2" fill="none"/><path d="M${x + ancho + gap - 10} 30l8 5-8 5" fill="${COLOR.sin}"/>`
        : "";
      return `<g>
        <rect x="${x}" y="10" width="${ancho}" height="${alto}" rx="10" fill="#fff" stroke="${colores[i] || COLOR.ver}" stroke-width="1.5"/>
        <rect x="${x}" y="10" width="5" height="${alto}" rx="3" fill="${colores[i] || COLOR.ver}"/>
        <text x="${x + 16}" y="32" font-size="10" font-weight="800" fill="${colores[i] || COLOR.ver}" letter-spacing="1">${esc(p.paso)} · ${esc(p.titulo)}</text>
        <text x="${x + 16}" y="53" font-size="10.5" fill="${COLOR.marino}">${esc(cortar(p.detalle, 26))}</text>
        ${flecha}
      </g>`;
    }).join("");
    return `<div class="estrategia-flujo"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Del preguntar al resultado: cómo se convierte una decisión en acción">${nodos}</svg></div>`;
  }

  function chipEstado(textoEstado) {
    const t = String(textoEstado || "");
    const clase = /pendiente/i.test(t) ? "chip-warn" : /aprobad|resuelt|decidid/i.test(t) ? "chip-ok" : "chip-mute";
    return `<span class="chip ${clase}">${esc(t || "Sin dato")}</span>`;
  }

  function pendientesHTML(pendientes = []) {
    if (!pendientes.length) return `<div class="vacio">No hay decisiones pendientes registradas.</div>`;
    return `<div class="pendientes-grid">${pendientes.map((d) => `
      <article class="pendiente-card" style="--area:${AREA_COLOR[d.area] || COLOR.ver}">
        <div class="pendiente-top">
          <span class="pendiente-num">${esc(d.codigo)}</span>
          ${chipEstado(d.estadoCorto)}
        </div>
        <h4>${esc(d.pregunta)}</h4>
        <p class="pendiente-para"><strong>Para qué sirve:</strong> ${esc(d.para_que)}</p>
        <p class="pendiente-propuesta">${esc(cortar(d.propuesta, 210))}</p>
        <div class="pendiente-meta">
          <span>Decide <strong>${esc(d.responsable)}</strong></span>
          <span>Fecha <strong>${esc(d.cuando)}</strong></span>
          <span>Área <strong>${esc(d.area)}</strong></span>
        </div>
        <div class="right">
          <button type="button" class="btn btn-ghost btn-sm" data-decision-detalle="${d.numero}">Ver detalle</button>
          <a class="btn btn-soft btn-sm" href="${esc(d.href)}">${esc(d.boton)}</a>
        </div>
      </article>`).join("")}</div>`;
  }

  function oportunidadesHTML(oportunidades = []) {
    if (!oportunidades.length) return `<div class="vacio">No hay oportunidades registradas en el entregable.</div>`;
    return `<div class="oportunidades-grid">${oportunidades.map((o) => `
      <article class="oportunidad-card" style="--area:${AREA_COLOR[o.color === "verde" ? "Confianza" : o.color === "naranja" ? "Finanzas" : "Operaciones"] || COLOR.ver}">
        <div class="oportunidad-top"><span class="oportunidad-tipo">${esc(o.tipo)}</span><span class="hint">${esc(cortar(o.sub, 54))}</span></div>
        <h4>${esc(o.titulo)}</h4>
        <div class="oportunidad-metricas">
          ${o.metricas.map((m) => `<div><strong>${esc(m.valor)}</strong><small>${esc(m.etiqueta)}</small></div>`).join("")}
        </div>
        <p>${esc(cortar(o.por_que, 230))}</p>
        <p class="oportunidad-hacer"><strong>Qué hacer:</strong> ${esc(cortar(o.que_hacer, 180))}</p>
        <a class="btn btn-soft btn-sm" href="${esc(o.href)}">${esc(o.boton)}</a>
      </article>`).join("")}</div>`;
  }

  function estaSemanaHTML(acciones = []) {
    if (!acciones.length) return `<div class="vacio">No hay gestiones pendientes para esta semana.</div>`;
    return `<div class="lista estrategia-lista">${acciones.map((a, i) => `
      <div class="lista-item">
        <span class="lista-icono" style="background:${AREA_COLOR[a.tipo] || COLOR.cobalto}18;color:${AREA_COLOR[a.tipo] || COLOR.cobalto}">${String(i + 1).padStart(2, "0")}</span>
        <span class="lista-info">
          <span class="t">${esc(a.titulo)}</span>
          <span class="s">${esc(a.por_que)}</span>
          <span class="s">Responsable: <strong>${esc(a.quien)}</strong> · ${esc(a.cuando)} · ${esc(a.referencia)}</span>
        </span>
        <a class="btn btn-ghost btn-sm" href="${esc(a.href)}">${esc(a.boton)}</a>
      </div>`).join("")}</div>`;
  }

  function indicadoresSimplesHTML(indicadores = []) {
    const aprobados = indicadores.filter((i) => i.aprobado).slice(0, 6);
    if (!aprobados.length) return `<div class="vacio">No hay indicadores aprobados.</div>`;
    return `<div class="indicadores-simples">${aprobados.map((i) => `
      <div class="indicador-simple">
        <span class="indicador-id">${esc(i.id)}</span>
        <div>
          <strong>${esc(i.pregunta_simple || i.indicador)}</strong>
          <p>Para qué sirve: ${esc(i.para_que)}</p>
        </div>
        ${chipEstado(i.hay_dato === "Sí" ? "Con dato" : "Parcial")}
      </div>`).join("")}</div>`;
  }

  function decididasHTML(decididas = []) {
    if (!decididas.length) return `<div class="vacio">No hay decisiones registradas.</div>`;
    return `<div class="tabla-wrap"><table>
      <thead><tr><th>#</th><th>Decisión tomada</th><th>Quién decidió</th><th>Cuándo</th><th>Estado</th></tr></thead>
      <tbody>${decididas.map((d) => `
        <tr>
          <td class="mono">${esc(d.codigo)}</td>
          <td><strong style="font-weight:400">${esc(cortar(d.pregunta, 92))}</strong><div class="sub">${esc(cortar(d.propuesta, 130))}</div></td>
          <td>${esc(d.responsable)}</td>
          <td>${esc(d.cuando)}</td>
          <td>${chipEstado(d.estadoCorto)}</td>
        </tr>`).join("")}</tbody>
    </table></div>`;
  }

  function modalDecisionEstrategica(numero) {
    const datos = state.estrategia;
    const d = (datos?.pendientes || []).find((x) => x.numero === Number(numero));
    if (!d) return;
    openModal(`
      <header><h3>${esc(d.codigo)} · Decisión pendiente</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
      <div class="body">
        <p><strong>${esc(d.pregunta)}</strong></p>
        <p class="hint">${esc(d.para_que)}</p>
        <div class="field"><label>Qué se propone hacer</label><textarea rows="4" readonly>${esc(d.propuesta)}</textarea></div>
        <div class="two-col">
          <div class="field"><label>Quién decide</label><input value="${esc(d.responsable)}" readonly></div>
          <div class="field"><label>Cuándo</label><input value="${esc(d.cuando)}" readonly></div>
        </div>
        <div class="two-col">
          <div class="field"><label>Área</label><input value="${esc(d.area)}" readonly></div>
          <div class="field"><label>Impacto</label><input value="${esc(d.impacto)}" readonly></div>
        </div>
        <p class="hint">Estado registrado en el entregable: ${esc(d.estado)}</p>
      </div>
      <footer>
        <button class="btn btn-ghost btn-sm" data-close>Cerrar</button>
        <a class="btn btn-sm" href="${esc(d.href)}">${esc(d.boton)}</a>
      </footer>`);
  }

  function modalIndicadores() {
    const ids = state.estrategia?.indicadores || [];
    openModal(`
      <header><h3>Indicadores en lenguaje sencillo</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
      <div class="body">
        <p class="hint">Los 11 aprobados por Marcos (lotes 1 y 2) y los 5 que no se consideran comunes. La explicación es la del propio entregable.</p>
        <div class="tabla-wrap">
          <table><thead><tr><th>ID</th><th>Se pregunta</th><th>Para qué sirve</th><th>Uso</th></tr></thead><tbody>
            ${ids.map((i) => `<tr>
              <td class="mono">${esc(i.id)}</td>
              <td>${esc(i.pregunta_simple || i.indicador)}</td>
              <td>${esc(i.para_que)}</td>
              <td>${chipEstado(i.aprobado ? "Aprobado" : i.accion)}</td>
            </tr>`).join("")}
          </tbody></table>
        </div>
      </div>
      <footer><button class="btn btn-sm" data-close>Entendido</button></footer>`);
  }

  function modalHuecos() {
    const huecos = state.estrategia?.huecos || [];
    openModal(`
      <header><h3>Preguntas listas para usar</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
      <div class="body">
        <p class="hint">Los 11 huecos de las tres fichas revisadas. Puedes leer la pregunta tal cual está escrita en el entregable.</p>
        <div class="tabla-wrap">
          <table><thead><tr><th>Proyecto</th><th>Casilla</th><th>Pregunta</th><th>A quién</th></tr></thead><tbody>
            ${huecos.map((h) => `<tr>
              <td>${esc(h.proyecto)}</td><td>${esc(h.casilla)}</td>
              <td>${esc(h.pregunta)}</td><td>${esc(h.quien)}</td>
            </tr>`).join("")}
          </tbody></table>
        </div>
      </div>
      <footer><button class="btn btn-sm" data-close>Entendido</button></footer>`);
  }

  async function renderInformes(focoDecisiones = false) {
    view.innerHTML = loading("Preparando informes…");
    let d, opciones;
    try {
      [d, opciones] = await Promise.all([
        api("/api/informes"),
        api("/api/informes/opciones"),
      ]);
    } catch (err) {
      view.innerHTML = `<div class="vacio">${esc(err.message)}</div>`;
      return;
    }
    if (!state.exportar.secciones.length) state.exportar.secciones = opciones.secciones.map((s) => s.id);
    const c = d.cobertura;
    const r = d.resumen;
    // En Reportes se conserva la matriz de calidad como apoyo a la calidad de la ficha.
    const dec = d.calidadDecisiones || { promedios: { cobertura: c.pctLleno, verificado: c.pctVerificado }, ranking: [], acciones: [] };
    const tope = (arr) => Math.max(1, ...arr.map((x) => x.value));
    const recortar = (s, n = 44) => {
      const t = String(s || "Sin dato");
      return t.length > n ? t.slice(0, n - 1) + "…" : t;
    };

    const partes = [
      { label: "Verificado", value: c.verificados, color: COLOR.ver },
      { label: "Estimado", value: c.estimados, color: COLOR.est },
      { label: "Sin dato", value: c.sinDato, color: COLOR.sin },
    ];
    const buckets = bucketsCobertura(d.porProyecto);
    const estados = contarEstados(d.porProyecto);

    const estadosIndicador = new Map();
    for (const i of d.indicadores) {
      const k = i.estado_dato || "Sin dato";
      estadosIndicador.set(k, (estadosIndicador.get(k) || 0) + 1);
    }
    const partesIndicador = [...estadosIndicador.entries()].map(([label, value]) => ({
      label,
      value,
      color: label === "Calculable" ? COLOR.ok : label === "Parcial" ? COLOR.est : COLOR.bad,
    }));

    const fuentesConf = d.fuentesPorConfiabilidad.map((f) => ({
      label: f.confiabilidad,
      value: f.total,
      color: f.confiabilidad === "Alta" ? COLOR.ok : f.confiabilidad === "Media" ? COLOR.est : f.confiabilidad === "Baja" ? COLOR.bad : COLOR.neutral,
    }));

    const composicion = d.porProyecto.map((p) => ({
      label: p.codigo,
      title: `${p.codigo} · ${p.nombre}`,
      ver: p.verificados,
      est: p.estimados,
      sin: p.sinDato,
      display: `${p.pct} %`,
      sub: `${p.verificados} verificados · ${p.estimados} estimados · ${p.sinDato} sin dato`,
    }));

    const responsables = agruparCamposPorResponsable(d.camposFaltantes);
    const formatos = agruparFormatos(d.fuentesPorFormato);
    const componentes = d.datosPorComponente.slice(0, 8).map((x) => ({
      label: x.componente,
      value: x.total,
      display: String(x.total),
      color: COLOR.ver,
    }));

    const vaciosProyecto = contarPorProyecto(d.vacios.filter((v) => v.estado !== "Resuelto"))
      .map((x) => ({ ...x, color: COLOR.est }));
    const discProyecto = contarPorProyecto(d.discrepancias.filter((x) => x.estado !== "Resuelta"))
      .map((x) => ({ ...x, color: COLOR.bad }));

    const fuentesDisc = new Map();
    for (const x of d.discrepancias.filter((y) => y.estado !== "Resuelta")) {
      for (const f of [x.fuente_1, x.fuente_2]) {
        const k = f || "Sin dato";
        fuentesDisc.set(k, (fuentesDisc.get(k) || 0) + 1);
      }
    }
    const discFuente = [...fuentesDisc.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([label, value]) => ({ label: recortar(label), title: label, value, display: String(value), color: COLOR.orange }));

    view.innerHTML = `
      <div class="sect-h">
        <div>
          <h2>Análisis y reportes</h2>
          <p class="hint" style="margin-top:6px">Gráficos para entender la cartera y archivos listos para presentar.</p>
        </div>
        <span class="cuenta">Evolución según el período declarado</span>
      </div>

      <section class="panel" style="margin-bottom:16px">
        <div class="chart-head">
          <h3>Elige de qué será el informe</h3>
          <span class="cuenta">Proyecto · período · secciones · formato</span>
        </div>
        <div class="export-selector">
          <div class="exp-card">
            <h3>Alcance</h3>
            <p class="hint">Define sobre qué datos se arma el archivo.</p>
            <label class="filtro" style="min-width:0"><span style="font-size:9.5px;text-transform:uppercase;letter-spacing:.07em;color:var(--fg2);font-weight:700">Proyecto</span>
              <select id="exp-proyecto" style="width:100%;height:36px;border:1px solid var(--borde);border-radius:8px;background:var(--fondo);padding:0 10px;font-size:12px;margin-top:5px">
                <option value="">Toda la cartera de Capex Proyectos</option>
                ${opciones.proyectos.map((p) => `<option value="${esc(p.codigo)}" ${state.exportar.proyecto === p.codigo ? "selected" : ""}>${esc(p.codigo)} · ${esc(cortar(p.nombre, 38))}</option>`).join("")}
              </select>
            </label>
            <label class="filtro" style="min-width:0;margin-top:10px"><span style="font-size:9.5px;text-transform:uppercase;letter-spacing:.07em;color:var(--fg2);font-weight:700">Período</span>
              <select id="exp-periodo" style="width:100%;height:36px;border:1px solid var(--borde);border-radius:8px;background:var(--fondo);padding:0 10px;font-size:12px;margin-top:5px">
                <option value="">Todos los períodos registrados</option>
                ${opciones.periodos.map((p) => `<option ${state.exportar.periodo === p ? "selected" : ""}>${esc(p)}</option>`).join("")}
              </select>
            </label>
            <div class="exp-actions">
              <button class="btn btn-ghost btn-sm" id="exp-todas">Todas las secciones</button>
              <button class="btn btn-ghost btn-sm" id="exp-esenciales">Solo esenciales</button>
            </div>
          </div>

          <div class="exp-card">
            <h3>Secciones incluidas</h3>
            <p class="hint">Marca lo que debe aparecer en el Excel o en la presentación.</p>
            <div class="exp-checks" id="exp-checks">
              ${opciones.secciones.map((s) => `<label class="exp-check" title="${esc(s.descripcion || "")}">
                <input type="checkbox" value="${esc(s.id)}" ${state.exportar.secciones.includes(s.id) ? "checked" : ""}>
                <span><strong>${esc(s.titulo)}</strong><br><small class="hint">${esc(s.descripcion || "")}</small></span>
              </label>`).join("")}
            </div>
          </div>

          <div class="exp-card">
            <h3>Formato de salida</h3>
            <p class="hint">Se genera en el servidor con los filtros elegidos.</p>
            <div class="right" style="gap:8px;margin-bottom:10px">
              <label class="btn btn-sm ${state.exportar.formato !== "pptx" ? "" : "btn-ghost"}" id="exp-fmt-xlsx-label" style="cursor:pointer">
                <input type="radio" name="formato" value="xlsx" ${state.exportar.formato !== "pptx" ? "checked" : ""} style="accent-color:#fff"> Excel
              </label>
              <label class="btn btn-sm ${state.exportar.formato === "pptx" ? "" : "btn-ghost"}" id="exp-fmt-pptx-label" style="cursor:pointer">
                <input type="radio" name="formato" value="pptx" ${state.exportar.formato === "pptx" ? "checked" : ""} style="accent-color:#fff"> Presentación
              </label>
            </div>
            <div class="exp-preview" id="exp-preview">Preparando vista previa…</div>
            <div class="exp-actions">
              <button class="btn btn-sm" id="exp-descargar">${icon("descargar")}Descargar ${state.exportar.formato === "pptx" ? "presentación" : "Excel"}</button>
              <a class="btn btn-ghost btn-sm" id="exp-excel" href="/api/informes/excel" download>${icon("datos")}Excel</a>
              <a class="btn btn-ghost btn-sm" id="exp-pptx" href="/api/informes/powerpoint" download>${icon("presentacion")}PPT</a>
            </div>
          </div>
        </div>
      </section>

      <div class="metricas">
        ${metrica("Proyectos", r.proyectos, `${r.lineas} ${r.lineas === 1 ? "línea" : "líneas"} · ${r.fuentes} fuentes`, "cartera")}
        ${metrica("Cobertura de ficha", pct(c.pctLleno), `${c.verificados + c.estimados} de ${c.total} campos`, "indicadores", c.pctLleno)}
        ${metrica("Verificado", pct(c.pctVerificado), `${c.verificados} campos con fuente`, "validacion", c.pctVerificado)}
        ${metrica("Sin dato", c.sinDato, "cada uno con responsable", "alerta")}
        ${metrica("Vacíos abiertos", r.vaciosAbiertos, `${r.discrepanciasAbiertas} discrepancias`, "auditoria")}
        ${metrica("Indicadores", r.indicadores, `${r.indicadoresCalculables} calculables`, "informes")}
      </div>

      ${decisionPanelHTML(dec)}

      <div class="informe-grid">
        ${chartCard("Confianza de la ficha", `${c.total} campos`,
          `${donutSVG(partes, pct(c.pctLleno), "con dato")}${leyenda(partes)}`,
          "Azul: verificado. Ámbar: estimado. Gris: sin dato.")}

        ${chartCard("Distribución de la cartera", `${r.proyectos} proyectos`,
          `${donutSVG(buckets, `${r.proyectos}`, "proyectos")}${leyenda(buckets)}`,
          "Alta: 80 % o más de cobertura. Media: 50–79 %. Baja: menos de 50 %.")}

        ${chartCard("Estado de los proyectos", `${estados.length} estados`,
          barList(estados, { max: tope(estados), suffix: "" }),
          "El estado se resume solo para graficar; el texto completo está en la ficha.")}

        ${chartCard("Vacíos abiertos por prioridad", `${r.vaciosAbiertos} abiertos`,
          barList(d.vaciosPorPrioridad.map((v) => ({
            label: v.prioridad,
            value: v.abiertos,
            display: String(v.abiertos),
            sub: `${v.total} registrados`,
            color: v.prioridad === "Alta" ? COLOR.bad : v.prioridad === "Media" ? COLOR.est : COLOR.neutral,
          })), { max: Math.max(1, ...d.vaciosPorPrioridad.map((v) => v.abiertos)), suffix: "" }),
          "Cada vacío abierto tiene un responsable al que preguntar.")}

        ${chartCard("Indicadores por estado", `${r.indicadores} en total`,
          `${donutSVG(partesIndicador, `${r.indicadoresCalculables}/${r.indicadores}`, "calculables")}${leyenda(partesIndicador)}`,
          "Calculable: numerador, denominador y fuente. Parcial: falta algún dato.")}

        ${chartCard("Fuentes por confiabilidad", `${r.fuentes} fuentes`,
          `${donutSVG(fuentesConf, String(r.fuentes), "fuentes")}${leyenda(fuentesConf)}`,
          "Alta: documento oficial legible. Baja: sin respaldo suficiente.")}
      </div>

      <div class="informe-grid">
        ${chartCard("Evolución histórica", `${d.evolucion.series.filter((s) => /^20\d{2}$/.test(s.anio)).length} años declarados`,
          evolucionSVG(d.evolucion.series),
          "Cada punto suma los datos cuyo período declarado termine en ese año; los rangos se atribuyen al último año del rango.")}
        ${chartCard("Comparación entre períodos", "Últimos dos años con datos",
          comparacionHTML(d.evolucion),
          "La variación se calcula sobre el período declarado en las filas, no sobre fechas de captura.")}
      </div>

      <section>
        <div class="sect-h">
          <h2>Composición de la ficha por proyecto</h2>
          <span class="cuenta">${r.proyectos} proyectos × ${r.campos} campos</span>
        </div>
        <div class="panel">
          ${stackedBarList(composicion, {
            showLegend: true,
            segments: [
              { key: "ver", label: "Verificado", color: COLOR.ver },
              { key: "est", label: "Estimado", color: COLOR.est },
              { key: "sin", label: "Sin dato", color: COLOR.sin },
            ],
          })}
        </div>
      </section>

      <section class="chart-card">
        <div class="chart-head">
          <h3>Mapa de calor de la ficha</h3>
          <span class="cuenta">${r.proyectos} proyectos × ${r.campos} campos</span>
        </div>
        ${heatmapCobertura(d.matrizCobertura)}
        ${leyendaColores([
          { label: "Verificado", color: COLOR.ver },
          { label: "Estimado", color: COLOR.est },
          { label: "Sin dato", color: COLOR.sin },
        ])}
        <p class="hint">Cada celda es un campo de la ficha. Las columnas van de F01 a F22 y las filas son los proyectos; pasa el cursor para ver el detalle.</p>
      </section>

      <div class="informe-grid">
        ${chartCard("Responsables con más faltantes", "Top 8",
          stackedBarList(responsables, {
            showLegend: true,
            segments: [
              { key: "con", label: "Con dato", color: COLOR.ver },
              { key: "sin", label: "Sin dato", color: COLOR.sin },
            ],
          }),
          "Campos sin dato agrupados por la persona a la que hay que preguntar.")}

        ${chartCard("Vacíos por proyecto", `${vaciosProyecto.length} proyectos`,
          barList(vaciosProyecto, { max: tope(vaciosProyecto), suffix: "" }),
          "Proyectos donde se concentran los datos que faltan.")}

        ${chartCard("Discrepancias por proyecto", `${discProyecto.length} proyectos`,
          barList(discProyecto, { max: tope(discProyecto), suffix: "" }),
          "Proyectos con más versiones distintas de un mismo dato.")}

        ${chartCard("Discrepancias por fuente", `${discFuente.length} fuentes`,
          barList(discFuente, { max: tope(discFuente), suffix: "" }),
          "Fuentes que más veces contradicen a otra fuente.")}

        ${chartCard("Fuentes por formato", `${r.fuentes} fuentes`,
          barList(formatos, { max: tope(formatos), suffix: "" }),
          "Formatos normalizados para poder compararlos entre sí.")}

        ${chartCard("Datos por componente", `Top 8 · ${r.datos} datos`,
          barList(componentes, { max: tope(componentes), suffix: "" }),
          "Cómo se reparten los datos cargados entre componentes del proyecto.")}
      </div>

      <section>
        <div class="sect-h"><h2>Campos con más faltantes</h2><span class="cuenta">Top 8</span></div>
        <div class="tabla-wrap">
          <table>
            <thead><tr><th>ID</th><th>Campo</th><th class="num">Sin dato</th><th>A quién preguntar</th></tr></thead>
            <tbody>
              ${d.camposFaltantes.slice(0, 8).map((x) => `
                <tr>
                  <td class="mono">${esc(x.campo)}</td>
                  <td>${esc(x.nombre)}</td>
                  <td class="num">${x.sinDato} / ${x.total}</td>
                  <td><span class="hint">${esc(x.responsable)}</span></td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </section>

`;

    const queryExportar = () => {
      const p = new URLSearchParams();
      if (state.exportar.proyecto) p.set("proyecto", state.exportar.proyecto);
      if (state.exportar.periodo) p.set("periodo", state.exportar.periodo);
      if (state.exportar.secciones.length) p.set("secciones", state.exportar.secciones.join(","));
      return p.toString();
    };

    let seqPreview = 0;
    const descargarInforme = async (q, formato = state.exportar.formato) => {
      const esPresentacion = formato === "pptx";
      const ruta = esPresentacion ? "powerpoint" : "excel";
      const extension = esPresentacion ? "pptx" : "xlsx";
      const boton = $("#exp-descargar");
      if (boton) {
        boton.disabled = true;
        boton.innerHTML = `${icon("descargar")}Preparando archivo…`;
      }
      try {
        const res = await fetch(`/api/informes/${ruta}?${q}`, { credentials: "same-origin" });
        if (!res.ok) {
          let datos = null;
          try { datos = await res.json(); } catch { /* respuesta no JSON */ }
          throw new Error(datos?.detalle || datos?.error || `No se pudo generar el archivo (${res.status}).`);
        }
        const blob = await res.blob();
        const nombre = res.headers.get("content-disposition")?.match(/filename="?([^";]+)"?/i)?.[1] || `Informe-FUNCAPEX.${extension}`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = nombre;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (err) {
        toast(err?.message || "No se pudo descargar el archivo.", "error");
      } finally {
        if (boton) {
          boton.disabled = false;
          boton.innerHTML = `${icon("descargar")}Descargar ${state.exportar.formato === "pptx" ? "presentación" : "Excel"}`;
        }
      }
    };

    const actualizar = async () => {
      const mine = ++seqPreview;
      const q = queryExportar();
      const excel = $("#exp-excel"), pptx = $("#exp-pptx"), descargar = $("#exp-descargar");
      if (excel) {
        excel.href = "/api/informes/excel?" + q;
        excel.onclick = (e) => { e.preventDefault(); descargarInforme(q, "xlsx"); };
      }
      if (pptx) {
        pptx.href = "/api/informes/powerpoint?" + q;
        pptx.onclick = (e) => { e.preventDefault(); descargarInforme(q, "pptx"); };
      }
      if (descargar) descargar.onclick = () => descargarInforme(q);
      const lx = $("#exp-fmt-xlsx-label"), lp = $("#exp-fmt-pptx-label");
      if (lx) lx.classList.toggle("btn-ghost", state.exportar.formato === "pptx");
      if (lp) lp.classList.toggle("btn-ghost", state.exportar.formato !== "pptx");
      const prev = $("#exp-preview");
      if (!prev) return;
      prev.textContent = "Calculando vista previa…";
      try {
        const v = await api("/api/informes/vista-previa?" + q, { cache: "no-store" });
        if (!v || mine !== seqPreview) return;
        prev.innerHTML = `<strong>${esc(v.titulo)}</strong><br>
          <span>${esc(v.alcance.descripcion || "Toda la cartera")}</span><br>
          <span>${v.resumen.proyectos} proyectos · ${v.resumen.datos} datos · ${v.resumen.fuentes} fuentes · ${v.secciones.length} secciones</span>`;
      } catch (err) {
        if (mine === seqPreview) prev.textContent = "No se pudo calcular la vista previa.";
      }
    };

    const leerSecciones = () => {
      state.exportar.secciones = $$("#exp-checks input:checked").map((i) => i.value);
      actualizar();
    };

    $("#exp-proyecto")?.addEventListener("change", (e) => { state.exportar.proyecto = e.target.value; actualizar(); });
    $("#exp-periodo")?.addEventListener("change", (e) => { state.exportar.periodo = e.target.value; actualizar(); });
    $$("#exp-checks input").forEach((i) => i.addEventListener("change", leerSecciones));
    $("#exp-todas")?.addEventListener("click", () => {
      $$("#exp-checks input").forEach((i) => { i.checked = true; });
      leerSecciones();
    });
    $("#exp-esenciales")?.addEventListener("click", () => {
      const esenciales = new Set(["resumen", "cobertura", "cartera", "calidad", "trazabilidad"]);
      $$("#exp-checks input").forEach((i) => { i.checked = esenciales.has(i.value); });
      leerSecciones();
    });
    $$('input[name="formato"]').forEach((i) => i.addEventListener("change", () => {
      state.exportar.formato = i.value;
      actualizar();
    }));
    actualizar();

    $$("[data-decision-codigo]").forEach((el) => {
      const abrir = () => { location.hash = `#/ficha/${encodeURIComponent(el.dataset.decisionCodigo)}`; };
      el.addEventListener("click", abrir);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(); }
      });
    });
    if (focoDecisiones) {
      requestAnimationFrame(() => $("#panel-calidad-decisiones")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  // ---------------------------------------------------------------- interpretar datos
  const LECTURAS = [
    { id: "resumen", label: "Resumen en 1 minuto", ico: "inicio", pista: "Los hallazgos que importan, cada uno con una acción" },
    { id: "semaforo", label: "Semáforo por proyecto", ico: "cartera", pista: "La salud de cada proyecto en una sola lectura" },
    { id: "pareto", label: "Pareto de brechas", ico: "validacion", pista: "Dónde concentrar el esfuerzo para avanzar más" },
    { id: "fuentes", label: "Dependencia de fuentes", ico: "fuentes", pista: "Qué proyectos se afectan si falta una evidencia" },
    { id: "evolucion", label: "Evolución contada", ico: "seguimiento", pista: "Cómo se llegó hasta los números de hoy" },
  ];

  function filtrarInforme(d) {
    const f = state.interpretar.filtros || {};
    const linea = f.linea || "";
    const dueno = f.dueno || "";
    const proyecto = f.proyecto || "";
    const desde = f.desde || "";
    const hasta = f.hasta || "";
    const dentroFecha = (valor) => {
      if (!desde && !hasta) return true;
      const t = String(valor || "");
      const m = t.match(/(\d{4}-\d{2}-\d{2})/);
      const iso = m ? m[1] : (/^\d{4}$/.test(t) ? `${t}-01-01` : "");
      if (!iso) return !desde && !hasta ? true : false;
      if (desde && iso < desde) return false;
      if (hasta && iso > hasta) return false;
      return true;
    };
    const detalle = (d.proyectosDetalle || []);
    const proyectosDetalle = detalle.filter((p) =>
      (!linea || p.linea === linea)
      && (!dueno || (p.financiador || "") === dueno)
      && (!proyecto || p.codigo === proyecto)
      && (!desde && !hasta || dentroFecha(p.fecha_de_inicio) || dentroFecha(p.fecha_de_cierre) || !p.fecha_de_inicio)
    );
    const codigos = new Set(proyectosDetalle.map((p) => p.codigo));
    const porProyecto = (d.porProyecto || []).filter((p) => codigos.has(p.codigo));
    const vacios = (d.vacios || []).filter((v) => codigos.has(v.codigo));
    const discrepancias = (d.discrepancias || []).filter((x) => codigos.has(x.codigo));
    const fuentes = (d.fuentes || []).filter((fu) => {
      const nums = String(fu.n_o_proyectos || "").split(/[^\d]+/).filter(Boolean).map((n) => n.padStart(2, "0"));
      const tocaProyecto = !codigos.size || detalle.some((p) => codigos.has(p.codigo) && nums.includes(String(p.n_o).padStart(2, "0")));
      const tocaFecha = !desde && !hasta ? true : dentroFecha(fu.modificado) || dentroFecha(fu.periodo);
      return (!linea && !dueno && !proyecto ? tocaFecha : tocaProyecto && tocaFecha);
    });
    const datosRegistrados = (d.datosRegistrados || []).filter((x) => codigos.has(x.codigo) && (!desde && !hasta || dentroFecha(x.periodo)));
    const total = porProyecto.reduce((n, p) => n + (Number(p.total) || 0), 0);
    const verificados = porProyecto.reduce((n, p) => n + (Number(p.verificados) || 0), 0);
    const estimados = porProyecto.reduce((n, p) => n + (Number(p.estimados) || 0), 0);
    const sinDato = porProyecto.reduce((n, p) => n + (Number(p.sinDato) || 0), 0);
    const cobertura = { total, verificados, estimados, sinDato, pctLleno: total ? Math.round(((verificados + estimados) / total) * 100) : 0, pctVerificado: total ? Math.round((verificados / total) * 100) : 0 };
    const camposFaltantes = (d.camposFaltantes || []).map((c) => {
      const filas = (d.matrizCobertura?.proyectos || []).filter((p) => codigos.has(p.codigo));
      let sin = 0;
      for (const p of filas) { const celda = (p.campos || []).find((x) => x.campo === c.campo); if (!celda || celda.estado === "Sin dato") sin++; }
      return { ...c, sinDato: sin };
    }).filter((c) => c.sinDato > 0).sort((a, b) => b.sinDato - a.sinDato);
    const resumen = { ...d.resumen, proyectos: porProyecto.length, fuentes: fuentes.length, vacios: vacios.length, vaciosAbiertos: vacios.filter((v) => v.estado !== "Resuelto").length, discrepancias: discrepancias.length, discrepanciasAbiertas: discrepancias.filter((x) => x.estado !== "Resuelta").length, datos: datosRegistrados.length };
    return { ...d, cobertura, resumen, porProyecto, proyectosMayorCobertura: [...porProyecto].sort((a, b) => b.pct - a.pct).slice(0, 5), proyectosMenorCobertura: [...porProyecto].sort((a, b) => a.pct - b.pct).slice(0, 5), vacios, discrepancias, fuentes, datosRegistrados, camposFaltantes, filtrosAplicados: f };
  }

  async function renderInterpretar() {
    const scrollPrevio = window.scrollY;
    const focoId = document.activeElement?.id || "";
    const seleccionTexto = document.activeElement?.selectionStart;
    if (!state.interpretar.datos) view.innerHTML = loading("Preparando lecturas…");
    if (!state.interpretar.datos) {
      try { state.interpretar.datos = await api("/api/informes"); }
      catch (err) { view.innerHTML = `<div class="vacio">${esc(err.message)}</div>`; return; }
    }
    const base = state.interpretar.datos;
    const d = filtrarInforme(base);
    const modo = LECTURAS.some((l) => l.id === state.interpretar.modo) ? state.interpretar.modo : "resumen";
    state.interpretar.modo = modo;
    const f = state.interpretar.filtros || { linea: "", dueno: "", proyecto: "", desde: "", hasta: "" };
    const lineas = [...new Set((base.proyectosDetalle || []).map((p) => p.linea).filter(Boolean))];
    const duenos = [...new Set((base.proyectosDetalle || []).map((p) => p.financiador).filter(Boolean))];
    const proyectos = (base.proyectosDetalle || []).map((p) => ({ codigo: p.codigo, nombre: p.nombre }));

    view.innerHTML = `
      <section class="sect-h">
        <div>
          <h2>Formas de leer los datos</h2>
          <p class="hint" style="margin-top:6px">No es otra tabla: cada vista responde una pregunta distinta y termina en una acción.</p>
        </div>
        <span class="cuenta">5 lecturas · base operativa</span>
      </section>

      <section class="panel filtros-interpretar">
        <div class="filtro"><label for="fi-linea">Categoría / línea</label>
          <select id="fi-linea"><option value="">Todas</option>${lineas.map((l) => `<option value="${esc(l)}" ${f.linea===l?"selected":""}>${esc(l)}</option>`).join("")}</select>
        </div>
        <div class="filtro"><label for="fi-dueno">Empresa dueña / financiador</label>
          <select id="fi-dueno"><option value="">Todas</option>${duenos.map((x) => `<option value="${esc(x)}" ${f.dueno===x?"selected":""}>${esc(x)}</option>`).join("")}</select>
        </div>
        <div class="filtro"><label for="fi-proyecto">Proyecto</label>
          <select id="fi-proyecto"><option value="">Todos</option>${proyectos.map((p) => `<option value="${esc(p.codigo)}" ${f.proyecto===p.codigo?"selected":""}>${esc(etiquetaProyecto(p.codigo, p.nombre))}</option>`).join("")}</select>
        </div>
        <div class="filtro"><label for="fi-desde">Desde</label><input id="fi-desde" type="date" value="${esc(f.desde || "")}"></div>
        <div class="filtro"><label for="fi-hasta">Hasta</label><input id="fi-hasta" type="date" value="${esc(f.hasta || "")}"></div>
        <div class="filtro filtro-acciones"><label>&nbsp;</label><button class="btn btn-ghost btn-sm" id="fi-limpiar">Limpiar filtros</button></div>
      </section>

      <section class="panel lectura-guia">
        <div><i class="dot" style="background:var(--verde)"></i><strong>Verificado</strong><span>El dato tiene evidencia confirmada.</span></div>
        <div><i class="dot" style="background:var(--estimado)"></i><strong>Estimado</strong><span>Hay un valor, pero aún necesita comprobación.</span></div>
        <div><i class="dot" style="background:var(--sindato)"></i><strong>Sin dato</strong><span>Falta y ya se indicó a quién preguntar.</span></div>
        <div><i class="dot" style="background:var(--cobalto)"></i><strong>Filtro activo</strong><span>${[f.linea, f.dueno, f.proyecto ? etiquetaProyecto(f.proyecto) : "", f.desde, f.hasta].filter(Boolean).join(" · ") || "Mostrando toda la cartera."}</span></div>
      </section>

      <div class="lectura-tabs" role="tablist" aria-label="Formas de interpretar los datos">
        ${LECTURAS.map((l) => `
          <button type="button" role="tab" data-lectura="${l.id}" aria-selected="${l.id === modo}" class="lectura-tab ${l.id === modo ? "active" : ""}">
            <span class="lt-ico">${icon(l.ico)}</span>
            <span class="lt-texto"><strong>${esc(l.label)}</strong><small>${esc(l.pista)}</small></span>
          </button>`).join("")}
      </div>

      <div id="lectura-body" aria-live="polite"></div>`;

    window.scrollTo(0, scrollPrevio);
    if (focoId) {
      const focoNuevo = document.getElementById(focoId);
      focoNuevo?.focus({ preventScroll: true });
      if (Number.isInteger(seleccionTexto) && focoNuevo?.setSelectionRange) {
        try { focoNuevo.setSelectionRange(seleccionTexto, seleccionTexto); } catch { /* select sin rango de texto */ }
      }
    }

    const refrescar = () => renderInterpretar();
    $("#fi-linea").addEventListener("change", (e) => { state.interpretar.filtros.linea = e.target.value; refrescar(); });
    $("#fi-dueno").addEventListener("change", (e) => { state.interpretar.filtros.dueno = e.target.value; refrescar(); });
    $("#fi-proyecto").addEventListener("change", (e) => { state.interpretar.filtros.proyecto = e.target.value; refrescar(); });
    $("#fi-desde").addEventListener("change", (e) => { state.interpretar.filtros.desde = e.target.value; refrescar(); });
    $("#fi-hasta").addEventListener("change", (e) => { state.interpretar.filtros.hasta = e.target.value; refrescar(); });
    $("#fi-limpiar").addEventListener("click", () => { state.interpretar.filtros = { linea: "", dueno: "", proyecto: "", desde: "", hasta: "" }; refrescar(); });
    $$("[data-lectura]").forEach((b) => b.addEventListener("click", () => {
      state.interpretar.modo = b.dataset.lectura;
      $$("[data-lectura]").forEach((x) => {
        const activo = x === b;
        x.classList.toggle("active", activo);
        x.setAttribute("aria-selected", String(activo));
      });
      pintarLectura(d);
    }));
    pintarLectura(d);
  }

  function pintarLectura(d) {
    let html = "";
    switch (state.interpretar.modo) {
      case "semaforo": html = lecturaSemaforo(d); break;
      case "pareto": html = lecturaPareto(d); break;
      case "fuentes": html = lecturaFuentes(d); break;
      case "evolucion": html = lecturaEvolucion(d); break;
      default: html = lecturaResumen(d); break;
    }
    $("#lectura-body").innerHTML = html;
    $$("[data-orden]").forEach((b) => b.addEventListener("click", () => {
      state.interpretar.orden = b.dataset.orden;
      pintarLectura(d);
    }));
    $$("[data-sem]").forEach((b) => b.addEventListener("click", () => {
      state.interpretar.semaforo = b.dataset.sem;
      pintarLectura(d);
    }));
    $$("[data-pareto]").forEach((b) => b.addEventListener("click", () => {
      state.interpretar.pareto = b.dataset.pareto;
      pintarLectura(d);
    }));
    $$("[data-ir-lectura]").forEach((b) => b.addEventListener("click", () => {
      state.interpretar.modo = b.dataset.irLectura;
      $$("[data-lectura]").forEach((x) => {
        const activo = x.dataset.lectura === state.interpretar.modo;
        x.classList.toggle("active", activo);
        x.setAttribute("aria-selected", String(activo));
      });
      pintarLectura(d);
    }));
  }

  function hallazgosInterpretar(d) {
    const c = d.cobertura || {};
    const r = d.resumen || {};
    const e = d.estrategia?.resumen || {};
    const cmp = (etiqueta) => (d.evolucion?.comparacion || []).find((x) => x.etiqueta === etiqueta) || {};
    const datos = cmp("Datos registrados");
    const conf = cmp("Confianza verificada");
    return [
      {
        color: "var(--cobalto)", origen: "Base operativa",
        titulo: "La ficha está a medio camino",
        que: `De ${c.total} campos de la ficha, ${c.verificados} están verificados, ${c.estimados} estimados y ${c.sinDato} sin dato: ${c.pctLleno} % con dato y ${c.pctVerificado} % verificado.`,
        porQue: "Mientras un campo no tenga dato o evidencia, el proyecto no se puede comparar ni rendir cuentas con él.",
        href: "#/reportes", boton: "Ver cobertura por campo",
      },
      {
        color: "var(--estimado)", origen: "Base operativa",
        titulo: "Los huecos tienen dueño y fecha, pero siguen abiertos",
        que: `${r.vaciosAbiertos} vacíos y ${r.discrepanciasAbiertas} discrepancias continúan abiertos. ${d.vaciosPorPrioridad?.[0]?.abiertos || 0} de los vacíos son de prioridad alta.`,
        porQue: "Cada hallazgo dice a quién preguntar. Cerrar los de prioridad alta desbloquea primero las decisiones importantes.",
        href: "#/calidad", boton: "Ver preguntas listas",
      },
      {
        color: "var(--verde)", origen: "Base operativa",
        titulo: "La evidencia creció y mejoró frente al año anterior",
        que: `Los datos registrados pasaron de ${datos.anterior ?? "—"} a ${datos.actual ?? "—"} y la confianza verificada de ${conf.anterior ?? "—"} % a ${conf.actual ?? "—"} %.`,
        porQue: "No es solo más información: una parte mayor viene con fuente confirmada.",
        href: "#/interpretar", boton: "Ver la evolución contada", accion: "evolucion",
      },
      {
        color: "var(--cobalto)", origen: "Entregable",
        titulo: `${e.pendientes ?? 0} decisiones esperan respuesta`,
        que: `Hay ${e.decisiones ?? 0} decisiones registradas: ${e.pendientes ?? 0} pendientes y ${e.decididas ?? 0} ya cerradas, con responsable y fecha.`,
        porQue: "Responderlas evita volver a preguntar lo mismo y deja claro quién decide.",
        href: "#/reportes", boton: "Ver informes",
      },
      {
        color: "var(--estimado)", origen: "Entregable + base operativa",
        titulo: "La inversión ejecutada casi no está documentada",
        que: `Falta en ${e.inversionEjecutadaSinDato ?? 0} de ${e.proyectos ?? 0} proyectos. Los ${e.conDuenoDatos ?? 0} proyectos sí tienen dueño de datos identificado.`,
        porQue: "Es el dato que más se pide al rendir cuentas; pedirlo por financiador es la gestión más urgente de la semana.",
        href: "#/reportes", boton: "Ver informes",
      },
      {
        color: "var(--verde)", origen: "Entregable",
        titulo: "Hay ejemplos concretos que vale la pena repetir",
        que: "Academia–Empresa, Futuros Empresarios y Cometas de Esperanza ya muestran resultados y aliados identificados.",
        porQue: "Repetir lo que funcionó es más rápido que empezar de cero, y escalar necesita socios ya conocidos.",
        href: "#/reportes", boton: "Ver informes",
      },
    ];
  }

  function lecturaResumen(d) {
    const c = d.cobertura || {};
    const e = d.estrategia?.resumen || {};
    const kpis = `<div class="metricas">
      ${metrica("Proyectos en la cartera", d.resumen?.proyectos ?? 0, "Con ficha operativa", "cartera")}
      ${metrica("Ficha con dato", pct(c.pctLleno), `${c.verificados} verificados de ${c.total}`, "datos", c.pctLleno)}
      ${metrica("Decisiones pendientes", e.pendientes ?? 0, `De ${e.decisiones ?? 0} decisiones registradas`, "alerta")}
      ${metrica("Hallazgos abiertos", (d.resumen?.vaciosAbiertos || 0) + (d.resumen?.discrepanciasAbiertas || 0), "Vacíos y discrepancias", "validacion")}
    </div>`;
    const tarjetas = hallazgosInterpretar(d).map((h, i) => `
      <article class="lectura-hallazgo" style="--tono:${h.color}">
        <div class="lh-top"><span class="lh-num">${String(i + 1).padStart(2, "0")}</span><span class="chip chip-soft">${esc(h.origen)}</span></div>
        <h3>${esc(h.titulo)}</h3>
        <p><strong>Qué dice.</strong> ${esc(h.que)}</p>
        <p><strong>Por qué importa.</strong> ${esc(h.porQue)}</p>
        <div class="lh-pie">
          ${h.accion ? `<button type="button" class="btn btn-ghost btn-sm" data-ir-lectura="${esc(h.accion)}">${esc(h.boton)}</button>`
            : `<a class="btn btn-ghost btn-sm" href="${esc(h.href)}">${esc(h.boton)}</a>`}
        </div>
      </article>`).join("");
    const pie = `
      <section class="panel lectura-cierre">
        <div><h3>¿Quieres el informe completo?</h3><p class="hint">Los mismos hallazgos, con gráficos y tablas, se pueden descargar en Excel o PowerPoint.</p></div>
        <a class="btn btn-sm" href="#/reportes">Abrir selector de informes</a>
      </section>`;
    return `${kpis}<div class="lectura-hallazgos">${tarjetas}</div>${pie}`;
  }

  function lecturaSemaforo(d) {
    const brechas = new Map();
    for (const v of d.vacios || []) {
      if (v.estado === "Resuelto") continue;
      brechas.set(v.codigo, (brechas.get(v.codigo) || 0) + 1);
    }
    for (const x of d.discrepancias || []) {
      if (x.estado === "Resuelta") continue;
      brechas.set(x.codigo, (brechas.get(x.codigo) || 0) + 1);
    }
    const filas = (d.porProyecto || []).map((p) => {
      const b = brechas.get(p.codigo) || 0;
      const salud = Math.round(0.5 * p.pct + 0.3 * p.pctVerificado + 0.2 * Math.max(0, 100 - b * 4));
      const tono = salud >= 70 ? "verde" : salud >= 50 ? "ambar" : "rojo";
      return { ...p, brechas: b, salud, tono };
    });
    const conteo = {
      verde: filas.filter((f) => f.tono === "verde").length,
      ambar: filas.filter((f) => f.tono === "ambar").length,
      rojo: filas.filter((f) => f.tono === "rojo").length,
    };
    const orden = state.interpretar.orden;
    const clave = orden === "cobertura" ? "pct" : orden === "brechas" ? "brechas" : "salud";
    const visibles = filas
      .filter((f) => state.interpretar.semaforo === "todos" || f.tono === state.interpretar.semaforo)
      .sort((a, b) => (orden === "brechas" ? b[clave] - a[clave] : b[clave] - a[clave]));

    const boton = (attr, valor, texto, actual) => `<button type="button" class="btn btn-sm ${actual === valor ? "" : "btn-ghost"}" ${attr}="${valor}">${texto}</button>`;
    const controles = `
      <section class="panel lectura-controles">
        <div class="right"><span class="hint">Ordenar</span>
          ${boton("data-orden", "salud", "Por salud", orden)}
          ${boton("data-orden", "cobertura", "Por cobertura", orden)}
          ${boton("data-orden", "brechas", "Por brechas", orden)}
        </div>
        <div class="right"><span class="hint">Mostrar</span>
          ${boton("data-sem", "todos", "Todos", state.interpretar.semaforo)}
          ${boton("data-sem", "verde", "En verde", state.interpretar.semaforo)}
          ${boton("data-sem", "ambar", "En ámbar", state.interpretar.semaforo)}
          ${boton("data-sem", "rojo", "En rojo", state.interpretar.semaforo)}
        </div>
        <p class="hint">El puntaje es transparente: 50 % cobertura + 30 % verificación + 20 % brechas (cada brecha abierta resta 4 puntos). No cambia ningún dato original.</p>
      </section>`;
    const resumenKpis = `<div class="metricas">
      ${metrica("En verde", conteo.verde, "Salud de 70 a 100", "datos")}
      ${metrica("En ámbar", conteo.ambar, "Salud de 50 a 69", "alerta")}
      ${metrica("En rojo", conteo.rojo, "Salud por debajo de 50", "validacion")}
    </div>`;
    const mini = (label, valor, ancho, color) => `
      <div><span>${esc(label)}</span><i><b style="width:${Math.max(0, Math.min(100, ancho))}%;background:${color}"></b></i><em>${esc(valor)}</em></div>`;
    const filasHTML = visibles.length ? visibles.map((f) => {
      const senal = `Cobertura ${f.pct >= 70 ? "alta" : f.pct >= 50 ? "media" : "baja"}, verificación ${f.pctVerificado >= 70 ? "alta" : f.pctVerificado >= 50 ? "media" : "baja"} y ${f.brechas} ${f.brechas === 1 ? "brecha abierta" : "brechas abiertas"}.`;
      const href = `#/ficha/${encodeURIComponent(f.codigo)}`;
      return `
        <article class="semaforo-row">
          <div class="sem-score sem-${f.tono}"><strong>${f.salud}</strong><span>${f.tono === "verde" ? "En verde" : f.tono === "ambar" ? "En ámbar" : "En rojo"}</span></div>
          <div class="sem-info">
            <a href="${esc(href)}"><strong>${esc(f.codigo)}</strong> · ${esc(f.nombre)}</a>
            <p>${esc(senal)}</p>
          </div>
          <div class="sem-minis">
            ${mini("Cobertura", `${f.pct} %`, f.pct, "var(--cobalto)")}
            ${mini("Verificado", `${f.pctVerificado} %`, f.pctVerificado, "var(--verde)")}
            ${mini("Brechas", String(f.brechas), f.brechas * 8, "var(--error)")}
          </div>
          <a class="btn btn-ghost btn-sm" href="${esc(href)}">Ver ficha</a>
        </article>`;
    }).join("") : `<div class="vacio">No hay proyectos con ese color de semáforo.</div>`;
    return `${controles}${resumenKpis}<div class="semaforo-lista">${filasHTML}</div>`;
  }

  function lecturaPareto(d) {
    const modo = state.interpretar.pareto;
    const campos = (d.camposFaltantes || []).slice().sort((a, b) => b.sinDato - a.sinDato);
    const base = modo === "responsable"
      ? agruparCamposPorResponsable(d.camposFaltantes).map((x) => ({ label: x.label, value: x.sin, sub: `${x.con} de ${x.total} campos con dato` }))
      : campos.slice(0, 10).map((x) => ({ label: `${x.campo} · ${x.nombre}`, value: x.sinDato, sub: `Responsable: ${x.responsable}` }));
    const total = base.reduce((n, x) => n + Number(x.value || 0), 0);
    let acumulado = 0;
    const pendiente = base.map((x) => {
      acumulado += Number(x.value || 0);
      return {
        ...x,
        display: `${x.value} · ${total ? Math.round((acumulado / total) * 100) : 0} % acum.`,
        color: acumulado / (total || 1) <= 0.5 ? COLOR.bad : COLOR.est,
      };
    });
    const primeros = base.slice(0, 5).reduce((n, x) => n + Number(x.value || 0), 0);
    const foco = total ? Math.round((primeros / total) * 100) : 0;
    const prios = (d.vaciosPorPrioridad || []).map((p) => ({
      label: p.prioridad, value: p.abiertos,
      color: p.prioridad === "Alta" ? COLOR.bad : p.prioridad === "Media" ? COLOR.est : COLOR.ok,
    }));

    const controles = `
      <section class="panel lectura-controles">
        <div class="right"><span class="hint">Agrupar brechas por</span>
          <button type="button" class="btn btn-sm ${modo === "campo" ? "" : "btn-ghost"}" data-pareto="campo">Campo de la ficha</button>
          <button type="button" class="btn btn-sm ${modo === "responsable" ? "" : "btn-ghost"}" data-pareto="responsable">Responsable</button>
        </div>
        <p class="hint">La curva acumulada muestra cuánto se resuelve al atender solo los primeros renglones.</p>
      </section>`;
    const aviso = `
      <section class="panel lectura-aviso">
        <div class="la-icono">${icon("alerta")}</div>
        <div><strong>Atender los 5 primeros ${modo === "campo" ? "campos" : "responsables"} cubre el ${foco} % de los campos sin dato.</strong>
        <p class="hint">No hace falta trabajar todo a la vez: empezar por lo más concentrado libera más información con menos gestiones.</p></div>
      </section>`;
    const grid = `
      <div class="informe-grid">
        ${chartCard(modo === "campo" ? "Campos con más faltantes" : "Responsables con más faltantes", `${base.length} renglones`, barList(pendiente, { max: total || 1, suffix: "", color: COLOR.bad }), "El porcentaje acumulado se calcula sobre los renglones de esta vista.")}
        ${chartCard("Urgencia de los vacíos abiertos", `${d.resumen?.vaciosAbiertos || 0} abiertos`, donutSVG(prios, String(d.resumen?.vaciosAbiertos || 0), "abiertos") + leyenda(prios), "La prioridad viene del levantamiento original, no de un cálculo nuevo.")}
      </div>`;
    return `${controles}${aviso}${grid}`;
  }

  function lecturaFuentes(d) {
    const fuentes = (d.fuentes || []).map((f) => {
      const n = String(f.n_o_proyectos || "").split("·").map((s) => s.trim()).filter((s) => /^\d+$/.test(s)).length;
      return { ...f, n };
    }).filter((f) => f.n > 0).sort((a, b) => b.n - a.n);
    const top = fuentes.slice(0, 10).map((f) => ({
      label: cortar(f.archivo_o_fuente, 40), title: f.archivo_o_fuente,
      value: f.n, display: `${f.n} ${f.n === 1 ? "proyecto" : "proyectos"}`,
      sub: `${f.confiabilidad || "Sin dato"} · ${f.formato || "Sin formato"}`,
      color: f.confiabilidad === "Alta" ? COLOR.ok : f.confiabilidad === "Media" ? COLOR.est : COLOR.sin,
    }));
    const criticas = fuentes.filter((f) => f.n >= 5 && f.confiabilidad !== "Alta");
    const primera = fuentes[0];
    const conf = (d.fuentesPorConfiabilidad || []).map((f) => ({
      label: f.confiabilidad, value: f.total,
      color: f.confiabilidad === "Alta" ? COLOR.ok : f.confiabilidad === "Media" ? COLOR.est : f.confiabilidad === "Baja" ? COLOR.bad : COLOR.neutral,
    }));
    const aviso = `
      <section class="panel lectura-aviso">
        <div class="la-icono">${icon("fuentes")}</div>
        <div><strong>${primera ? `${primera.n} proyectos apoyan su información en «${esc(cortar(primera.archivo_o_fuente, 70))}»` : "No hay fuentes compartidas declaradas"}.</strong>
        <p class="hint">Confirmar primero las fuentes compartidas con confianza media o baja reduce el riesgo en varios proyectos a la vez. Hay ${criticas.length} fuentes en esa situación.</p></div>
      </section>`;
    const grid = `
      <div class="informe-grid">
        ${chartCard("Fuentes que respaldan más proyectos", `${fuentes.length} fuentes con proyectos declarados`, barList(top, { max: Math.max(1, ...top.map((x) => x.value)), suffix: "", color: COLOR.ver }), "El recuento sale de la columna «Proyectos» declarada en cada fuente.")}
        ${chartCard("Confianza de las fuentes", `${d.resumen?.fuentes || 0} en total`, donutSVG(conf, String(d.resumen?.fuentes || 0), "fuentes") + leyenda(conf), "Una fuente de baja confianza necesita confirmación antes de usarla en una decisión.")}
      </div>`;
    const tabla = criticas.length ? `
      <section class="tabs-card" style="margin-top:14px">
        <div class="chart-head"><h3>Fuentes compartidas que conviene confirmar</h3><span class="cuenta">${criticas.length}</span></div>
        <div class="tabla-wrap"><table><thead><tr><th>Fuente</th><th>Proyectos</th><th>Confianza</th><th>Formato</th><th></th></tr></thead><tbody>
          ${criticas.slice(0, 12).map((f) => `<tr>
            <td>${esc(cortar(f.archivo_o_fuente, 90))}</td>
            <td>${f.n}</td>
            <td>${esc(f.confiabilidad || "Sin dato")}</td>
            <td>${esc(f.formato || "Sin dato")}</td>
            <td><a class="btn btn-ghost btn-sm" href="#/fuentes">Ver fuente</a></td>
          </tr>`).join("")}
        </tbody></table></div>
      </section>` : "";
    return `${aviso}${grid}${tabla}`;
  }

  function lecturaEvolucion(d) {
    const anos = (d.evolucion?.series || []).filter((s) => /^20\d{2}$/.test(s.anio));
    if (!anos.length) return `<div class="vacio">No hay períodos con año declarado para contar la evolución.</div>`;
    const maxFuentes = Math.max(1, ...anos.map((s) => s.fuentes));
    let salto = { anio: "—", delta: 0 };
    const filas = anos.map((s, i) => {
      const delta = i ? s.total - anos[i - 1].total : 0;
      if (delta > salto.delta) salto = { anio: s.anio, delta };
      return { ...s, delta };
    });
    const timeline = `<section class="panel"><div class="chart-head"><h3>Año por año, en palabras claras</h3><span class="cuenta">${anos[0].anio}–${anos.at(-1).anio}</span></div>
      <div class="lectura-anios">${filas.map((s, i) => `
        <article class="lectura-anio ${s.anio === salto.anio ? "es-salto" : ""}">
          <div class="la-anio">${esc(s.anio)}</div>
          <div class="la-cifra"><strong>${s.total}</strong><span>datos</span></div>
          <div class="la-delta">${i === 0 ? "Primer año con datos" : s.delta > 0 ? `+${s.delta} frente a ${esc(anos[i - 1].anio)}` : s.delta === 0 ? "Igual que el año anterior" : `${s.delta} frente a ${esc(anos[i - 1].anio)}`}</div>
          <div class="la-barras">
            <div><span>Fuentes</span><i><b style="width:${(s.fuentes / maxFuentes) * 100}%;background:var(--cobalto)"></b></i><em>${s.fuentes}</em></div>
            <div><span>Verificado</span><i><b style="width:${s.pctVerificado}%;background:var(--verde)"></b></i><em>${s.pctVerificado} %</em></div>
          </div>
        </article>`).join("")}</div>
      <p class="hint">El mayor salto fue ${esc(salto.anio)}, con ${salto.delta} datos más que el año anterior. Los ${(d.evolucion?.series || []).find((s) => s.anio === "Sin período")?.total || 0} datos sin período declarado no entran en esta serie.</p>
    </section>`;
    const comparacion = `<div class="informe-grid">
      ${chartCard("Evolución de los datos registrados", `${anos.length} años declarados`, evolucionSVG(d.evolucion?.series), "La línea usa el período declarado en cada dato.")}
      ${chartCard("Qué cambió entre períodos", d.evolucion?.periodos ? `${esc(d.evolucion.periodos.anterior)} → ${esc(d.evolucion.periodos.actual)}` : "Comparación", comparacionHTML(d.evolucion), "Cifras del mismo periodo operativo.")}
    </div>`;
    return `${timeline}${comparacion}`;
  }

  // ---------------------------------------------------------------- mapa de linaje
  function miniGrafoSVG(grafo) {
    const etapas = grafo.etapas || [];
    const w = 980, h = 210, colW = w / etapas.length;
    const porEtapa = etapas.map((e) => (grafo.nodos || []).filter((n) => n.etapa === e.id));
    const lineas = (grafo.aristas || []).map((a) => {
      const desde = grafo.nodos.find((n) => n.id === a.from);
      const hasta = grafo.nodos.find((n) => n.id === a.to);
      if (!desde || !hasta) return "";
      const i = etapas.findIndex((e) => e.id === desde.etapa);
      const j = etapas.findIndex((e) => e.id === hasta.etapa);
      const x1 = i * colW + colW - 14, y1 = 22 + (desde.row || 0) * 20;
      const x2 = j * colW + 8, y2 = 22 + (hasta.row || 0) * 20;
      return `<path class="mini-link" d="M${x1} ${y1} C${x1 + 26} ${y1},${x2 - 26} ${y2},${x2} ${y2}"/>`;
    }).join("");
    const nodos = porEtapa.flatMap((arr, i) => arr.slice(0, 6).map((n, k) => {
      const x = i * colW + 6, y = 12 + k * 20;
      const color = etapas[i].color;
      return `<g class="mini-node" data-mini-nodo="${esc(n.id)}" style="cursor:pointer">
        <rect x="${x}" y="${y}" width="${colW - 20}" height="15" rx="4" stroke="${color}"/>
        <circle cx="${x + 9}" cy="${y + 7.5}" r="2.6" fill="${color}"/>
        <text x="${x + 16}" y="${y + 11}">${esc(cortar(n.nombre, 21))}</text>
        <title>${esc(n.nombre)} · ${esc(etapas[i].label)}</title>
      </g>`;
    })).join("");
    return `<div class="lineage-mini"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMinYMin meet" role="img" aria-label="Vista general del mapa de linaje">${lineas}${nodos}</svg></div>`;
  }

  function cortar(s, n = 40) {
    const t = String(s ?? "Sin dato");
    return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
  }

  async function renderTrazabilidad(opciones = {}) {
    if (opciones.filtros) Object.assign(state.filtrosGrafo, opciones.filtros);
    if (opciones.seleccionar) state.nodoSeleccionado = opciones.seleccionar;
    const revision = ++state.revisionGrafo;
    const yaExiste = Boolean($("#lineage-canvas"));
    const canvasPrevio = $("#lineage-canvas");
    const scrollPrevio = canvasPrevio ? { left: canvasPrevio.scrollLeft, top: canvasPrevio.scrollTop } : null;
    const scrollPagina = window.scrollY;
    const focoId = document.activeElement?.id || "";
    const seleccionTexto = document.activeElement?.selectionStart;
    if (!yaExiste) view.innerHTML = loading("Construyendo el mapa de linaje…");
    else view.setAttribute("aria-busy", "true");
    const params = new URLSearchParams(state.filtrosGrafo);
    let g;
    try { g = await api("/api/trazabilidad?" + params.toString()); }
    catch (err) {
      if (revision !== state.revisionGrafo) return;
      view.removeAttribute("aria-busy");
      if (!yaExiste) view.innerHTML = `<div class="vacio">${esc(err.message)}</div>`;
      else toast(`No se pudo actualizar el mapa: ${err.message}`, "error");
      return;
    }
    if (revision !== state.revisionGrafo) return;
    state.grafo = g;
    if (state.nodoSeleccionado && !g.nodos.some((n) => n.id === state.nodoSeleccionado)) state.nodoSeleccionado = null;

    const sel = g.nodos.find((n) => n.id === state.nodoSeleccionado) || null;
    const op = g.opciones;

    view.innerHTML = `
      <section class="lineage-hero">
        <p class="eyebrow" style="margin-bottom:10px">Mapa de trazabilidad de datos</p>
        <h1>El recorrido de la información, de principio a fin</h1>
        <p>Fuentes → captura → ficha → proyecto → validación → indicadores → destino. Selecciona cualquier nodo para ver su detalle y resaltar la ruta completa.</p>
        <div class="lineage-kpis">
          <div><strong>${g.resumen.fuentes}</strong><span>Fuentes</span></div>
          <div><strong>${g.resumen.datos}</strong><span>Datos</span></div>
          <div><strong>${g.resumen.campos}</strong><span>Campos de ficha</span></div>
          <div><strong>${g.resumen.indicadores}</strong><span>Indicadores</span></div>
          <div><strong>${g.resumen.nodos}</strong><span>Nodos visibles</span></div>
          <div><strong>${g.resumen.conexiones}</strong><span>Conexiones</span></div>
        </div>
      </section>

      <div class="lineage-filters" role="search">
        <div class="filtro"><label for="fg-proyecto">Proyecto</label>
          <select id="fg-proyecto"><option value="">Toda la cartera</option>
            ${op.proyectos.map((p) => `<option value="${esc(p.codigo)}" ${state.filtrosGrafo.proyecto === p.codigo ? "selected" : ""}>${esc(etiquetaProyecto(p.codigo, p.nombre))}</option>`).join("")}
          </select>
        </div>
        <div class="filtro"><label for="fg-responsable">Responsable</label>
          <select id="fg-responsable"><option value="">Todos</option>
            ${op.responsables.map((r) => `<option ${state.filtrosGrafo.responsable === r ? "selected" : ""}>${esc(r)}</option>`).join("")}
          </select>
        </div>
        <div class="filtro"><label for="fg-categoria">Categoría</label>
          <select id="fg-categoria"><option value="">Todas</option>
            ${op.categorias.map((c) => `<option ${state.filtrosGrafo.categoria === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
          </select>
        </div>
        <div class="filtro"><label for="fg-estado">Estado</label>
          <select id="fg-estado"><option value="">Todos</option>
            ${op.estados.map((e) => `<option ${state.filtrosGrafo.estado === e ? "selected" : ""}>${esc(e)}</option>`).join("")}
          </select>
        </div>
        <div class="filtro" style="flex:1"><label for="fg-q">Buscar en el mapa</label>
          <input id="fg-q" value="${esc(state.filtrosGrafo.q)}" placeholder="Nombre, fuente, responsable…" style="max-width:none">
        </div>
        <button class="btn btn-ghost btn-sm" id="fg-limpiar" title="Quitar filtros">${icon("filtro")}Limpiar</button>
      </div>

      <div class="lineage-layout">
        <section class="lineage-panel">
          <div class="lineage-panel-head">
            <h3>${icon("capas")} &nbsp;Grafo de linaje ${g.proyecto ? `· ${esc(g.proyecto.nombre)}` : ""}</h3>
            <div class="right">
              <button class="btn btn-ghost btn-sm" id="zoom-out" title="Alejar">−</button>
              <span class="cuenta" id="zoom-label">100 %</span>
              <button class="btn btn-ghost btn-sm" id="zoom-in" title="Acercar">+</button>
              <button class="btn btn-ghost btn-sm" id="zoom-reset" title="Ajustar">Ajustar</button>
              <button class="btn btn-ghost btn-sm" id="zoom-focus" title="Centrar selección">Centrar</button>
            </div>
          </div>
          <div class="lineage-canvas" id="lineage-canvas">
            <div class="lineage-inner" id="lineage-inner">
              <svg id="lineage-svg" aria-hidden="true"></svg>
              <div class="lineage-cols">
                ${g.etapas.map((e) => {
                  const nodos = g.nodos.filter((n) => n.etapa === e.id);
                  return `<div class="lineage-col">
                    <div class="lineage-col-head">
                      <strong>${esc(e.label)}</strong>
                      <span>${esc(e.desc)}</span>
                      <i style="background:${e.color}"></i>
                    </div>
                    ${nodos.map((n, idx) => {
                      const offsets = [0, 42, 16, 58, 28, 72, 12, 48];
                      const mt = offsets[idx % offsets.length] + (idx % 3 === 0 ? 14 : 0);
                      const ml = (idx % 2 === 0 ? 0 : 26);
                      return `
                      <article class="ln-node ${n.id === state.nodoSeleccionado ? "selected" : ""}" data-node-id="${esc(n.id)}"
                               style="border-left-color:${e.color};margin-top:${mt}px;margin-left:${ml}px" title="${esc(n.transformacion || n.nombre)}">
                        <span class="ln-port in"></span><span class="ln-port out"></span>
                        <div class="ln-name">${esc(n.nombre)}</div>
                        <div class="ln-meta">
                          <span class="ln-tag ${claseConfianza(n.estado)}">${esc(n.estado)}</span>
                          <span>${esc(n.metrica)}</span>
                        </div>
                      </article>`; }).join("") || `<div class="hint" style="padding:6px 2px">Sin nodos con este filtro</div>`}
                  </div>`;
                }).join("")}
              </div>
            </div>
          </div>
          <div class="lineage-legend">
            ${g.etapas.map((e) => `<span><i style="background:${e.color}"></i>${esc(e.label)}</span>`).join("")}
            <span style="margin-left:auto">${icon("ruta")} &nbsp;Haz clic en un nodo para resaltar su ruta. Arrastra para moverte. Usa Ctrl + rueda para hacer zoom.</span>
          </div>
        </section>

        <aside class="lineage-detail" id="lineage-detail">
          ${sel ? detalleNodoHTML(sel, g) : `
            <div class="lineage-detail">
              <div class="detail-head">
                <span class="etapa">Panel de detalle</span>
                <h3>Selecciona un nodo del mapa</h3>
              </div>
              <div class="detail-body">
                <p class="hint">Aquí verás nombre, origen, responsable, fecha de actualización, estado, destino, transformaciones y el recorrido completo del dato.</p>
                <div class="detail-list">
                  <li><b>Explora conexiones</b><span>Las líneas con flecha muestran el sentido del flujo.</span></li>
                  <li><b>Sigue una ruta</b><span>Al seleccionar un nodo se resaltan sus antecesores y sucesores.</span></li>
                  <li><b>Filtra</b><span>Por proyecto, responsable, categoría o estado.</span></li>
                </div>
              </div>
            </div>`}
        </aside>
      </div>`;

    view.removeAttribute("aria-busy");
    bindGrafo(g);
    window.scrollTo(0, scrollPagina);
    const canvasNuevo = $("#lineage-canvas");
    if (scrollPrevio && canvasNuevo) {
      canvasNuevo.scrollLeft = scrollPrevio.left;
      canvasNuevo.scrollTop = scrollPrevio.top;
    }
    if (focoId) {
      const focoNuevo = document.getElementById(focoId);
      focoNuevo?.focus({ preventScroll: true });
      if (Number.isInteger(seleccionTexto) && focoNuevo?.setSelectionRange) {
        try { focoNuevo.setSelectionRange(seleccionTexto, seleccionTexto); } catch { /* select sin rango de texto */ }
      }
    }
  }

  function claseConfianza(estado) {
    const s = String(estado || "").toLowerCase();
    if (s === "verificado" || s === "calculable" || s === "validado") return "ver";
    if (s === "estimado" || s === "parcial" || s === "procesado") return "est";
    return "sin";
  }

  function detalleNodoHTML(n, g) {
    const ruta = rutaDeGrafo(g, n.id);
    const campos = [
      ["Origen", n.origen], ["Responsable", n.responsable], ["Proyecto", n.proyecto || "Toda la cartera"],
      ["Actualización", fecha(n.actualizado)], ["Estado", n.estado], ["Destino", n.destino],
      ["Transformación", n.transformacion], ["Medida", n.metrica],
    ];
    return `
      <div class="detail-head">
        <span class="etapa">${esc(n.etapaLabel || n.etapa)} · ${esc(n.categoria)}</span>
        <h3>${esc(n.nombre)}</h3>
      </div>
      <div class="detail-body">
        <div class="detail-grid">
          ${campos.filter(([, v]) => v).map(([k, v]) => `<div class="detail-field"><p class="k">${esc(k)}</p><p class="v">${esc(v)}</p></div>`).join("")}
        </div>
        ${(n.detalle || []).length ? `
          <p class="k" style="font-size:9.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--fg2);font-weight:700;margin-top:16px">Registros vinculados</p>
          <ul class="detail-list">${n.detalle.slice(0, 6).map((d) => `<li><b>${esc(d.etiqueta)}</b><span>${esc(d.valor)}</span></li>`).join("")}</ul>` : ""}
        <p class="k" style="font-size:9.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--fg2);font-weight:700;margin-top:16px">Recorrido del dato</p>
        <div class="detail-route">${ruta.nombres.map((x, i) => `${i ? '<span class="arrow">→</span>' : ""}<span class="step">${esc(x)}</span>`).join("")}</div>
        <div class="exp-actions">
          <button class="btn btn-sm" id="det-seguir">${icon("ruta")}Resaltar ruta</button>
          <a class="btn btn-ghost btn-sm" href="#/seguimiento">Ver historial</a>
        </div>
      </div>`;
  }

  function rutaDeGrafo(g, id) {
    if (!g) return { nodos: [], nombres: [] };
    const salientes = new Map(), entrantes = new Map();
    for (const a of g.aristas) {
      if (!salientes.has(a.from)) salientes.set(a.from, []);
      if (!entrantes.has(a.to)) entrantes.set(a.to, []);
      salientes.get(a.from).push(a.to);
      entrantes.get(a.to).push(a.from);
    }
    const recorrer = (mapa) => {
      const vistos = new Set([id]), cola = [id];
      while (cola.length) {
        const actual = cola.shift();
        for (const vecino of mapa.get(actual) || []) {
          if (!vistos.has(vecino)) { vistos.add(vecino); cola.push(vecino); }
        }
      }
      return vistos;
    };
    const aguas = recorrer(entrantes), abajo = recorrer(salientes);
    const ids = new Set([...aguas, ...abajo]);
    return {
      nodos: ids,
      nombres: g.nodos.filter((n) => ids.has(n.id)).sort((a, b) => a.col - b.col).map((n) => n.nombre),
    };
  }

  function bindGrafo(g) {
    const canvas = $("#lineage-canvas");
    const inner = $("#lineage-inner");
    const svg = $("#lineage-svg");
    if (!canvas || !inner || !svg) return;

    const dibujar = () => {
      const base = inner.getBoundingClientRect();
      const pos = new Map();
      $$("[data-node-id]", inner).forEach((el) => {
        const r = el.getBoundingClientRect();
        pos.set(el.dataset.nodeId, {
          x1: (r.left - base.left) / inner._zoom,
          y1: (r.top - base.top) / inner._zoom + r.height / 2,
          x2: (r.right - base.left) / inner._zoom,
          y2: (r.top - base.top) / inner._zoom + r.height / 2,
        });
      });
      const ruta = state.nodoSeleccionado ? rutaDeGrafo(g, state.nodoSeleccionado).nodos : null;
      const lineas = g.aristas.map((a) => {
        const p1 = pos.get(a.from), p2 = pos.get(a.to);
        if (!p1 || !p2) return "";
        const d = Math.max(42, (p2.x1 - p1.x2) / 2);
        const active = ruta && ruta.has(a.from) && ruta.has(a.to);
        const dim = ruta && !active;
        const ancho = Math.min(5, 2 + Math.log2(1 + a.peso) * .55);
        const color = active ? "#0047AB" : "#6B8FC7";
        return `<g class="link-group ${active ? "active" : ""} ${dim ? "dim" : ""}">
          <path class="link-hit" fill="none" stroke="transparent" stroke-width="14" d="M${p1.x2} ${p1.y1} C${p1.x2 + d} ${p1.y1},${p2.x1 - d} ${p2.y2},${p2.x1} ${p2.y2}"><title>${esc((a.tipo || "conexión"))}</title></path>
          <path class="link ${active ? "active" : ""} ${dim ? "dim" : ""}" stroke-width="${active ? ancho + 1.2 : ancho}" stroke="${color}" stroke-opacity="${dim ? .18 : active ? .95 : .62}"
            d="M${p1.x2} ${p1.y1} C${p1.x2 + d} ${p1.y1},${p2.x1 - d} ${p2.y2},${p2.x1} ${p2.y2}"/>
          <path d="M${p2.x1 - 7} ${p2.y2 - 4.5} L${p2.x1} ${p2.y2} L${p2.x1 - 7} ${p2.y2 + 4.5}"
            fill="none" stroke="${color}" stroke-width="${active ? 2 : 1.8}" stroke-opacity="${dim ? .18 : .9}"/>
        </g>`;
      }).join("");
      svg.setAttribute("width", inner.scrollWidth);
      svg.setAttribute("height", inner.scrollHeight);
      svg.innerHTML = lineas;

      $$("[data-node-id]", inner).forEach((el) => {
        const enRuta = ruta && ruta.has(el.dataset.nodeId);
        el.classList.toggle("dim", Boolean(ruta && !enRuta));
        el.classList.toggle("path", Boolean(enRuta && el.dataset.nodeId !== state.nodoSeleccionado));
      });
    };
    inner._zoom = 1;

    const aplicarZoom = (z, opts = {}) => {
      inner._zoom = Math.max(.25, Math.min(1.8, z));
      inner.style.transform = `scale(${inner._zoom})`;
      inner.style.transformOrigin = "top left";
      canvas.style.minHeight = Math.round(inner.scrollHeight * inner._zoom) + "px";
      const label = $("#zoom-label");
      if (label) label.textContent = Math.round(inner._zoom * 100) + " %";
      dibujar();
      if (opts.scrollTo) canvas.scrollTo(opts.scrollTo);
    };

    const ajustarVista = () => {
      const cw = canvas.clientWidth - 24;
      const ch = canvas.clientHeight - 24;
      const w = inner.scrollWidth || 1;
      const h = inner.scrollHeight || 1;
      const z = Math.min(cw / w, ch / h, 1);
      aplicarZoom(Math.max(.25, z), { scrollTo: { left: 0, top: 0, behavior: "auto" } });
    };

    const enfocarRuta = (idNodo) => {
      const ruta = rutaDeGrafo(g, idNodo).nodos;
      const nodos = $$("[data-node-id]", inner).filter((el) => ruta.has(el.dataset.nodeId));
      const seleccionado = inner.querySelector(`[data-node-id="${CSS.escape(idNodo)}"]`);
      if (!nodos.length || !seleccionado) return;
      // medir en coordenadas sin zoom (usando offset dentro de inner)
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      nodos.forEach((el) => {
        const r = el.getBoundingClientRect();
        const base = inner.getBoundingClientRect();
        const x1 = (r.left - base.left) / inner._zoom;
        const y1 = (r.top - base.top) / inner._zoom;
        const x2 = x1 + r.width / inner._zoom;
        const y2 = y1 + r.height / inner._zoom;
        minX = Math.min(minX, x1); minY = Math.min(minY, y1);
        maxX = Math.max(maxX, x2); maxY = Math.max(maxY, y2);
      });
      const pad = 90;
      const bw = (maxX - minX) + pad * 2;
      const bh = (maxY - minY) + pad * 2;
      const cw = canvas.clientWidth - 24;
      const ch = canvas.clientHeight - 24;
      // Zoom suficiente para leer la ruta, pero al menos 90%.
      const z = Math.max(0.75, Math.min(cw / bw, ch / bh, 1.15));
      aplicarZoom(z);
      // Centrar en el nodo seleccionado dentro de la ruta.
      const sr = seleccionado.getBoundingClientRect();
      const base2 = inner.getBoundingClientRect();
      const cx = ((sr.left - base2.left) / inner._zoom + (sr.width / inner._zoom) / 2) * inner._zoom;
      const cy = ((sr.top - base2.top) / inner._zoom + (sr.height / inner._zoom) / 2) * inner._zoom;
      canvas.scrollTo({ left: Math.max(0, cx - canvas.clientWidth / 2), top: Math.max(0, cy - canvas.clientHeight / 2), behavior: "smooth" });
    };

    const pintar = () => dibujar();
    pintar();
    if (document.readyState === "complete") setTimeout(() => { ajustarVista(); }, 0);
    else window.addEventListener("load", () => ajustarVista(), { once: true });
    document.fonts?.ready?.then(() => { ajustarVista(); }).catch(() => {});
    if (window._lineageResize) window.removeEventListener("resize", window._lineageResize);
    window._lineageResize = () => { ajustarVista(); };
    window.addEventListener("resize", window._lineageResize);

    // Paneo arrastrando el fondo (sin mover al hacer clic en nodos).
    let arrastrando = false, movio = false, inicio = null;
    canvas.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".ln-node") || e.target.closest("button") || e.target.closest("select") || e.target.closest("input")) return;
      arrastrando = true; movio = false;
      inicio = { x: e.clientX, y: e.clientY, left: canvas.scrollLeft, top: canvas.scrollTop };
      canvas.classList.add("dragging");
    });
    window.addEventListener("pointermove", (e) => {
      if (!arrastrando || !inicio) return;
      const dx = e.clientX - inicio.x, dy = e.clientY - inicio.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) movio = true;
      canvas.scrollLeft = inicio.left - dx;
      canvas.scrollTop = inicio.top - dy;
    });
    window.addEventListener("pointerup", () => { arrastrando = false; canvas.classList.remove("dragging"); });

    // Zoom con Ctrl + rueda para no pelearse con el scroll normal.
    canvas.addEventListener("wheel", (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      aplicarZoom(inner._zoom + (e.deltaY < 0 ? 0.1 : -0.1));
    }, { passive: false });

    $$("[data-node-id]", inner).forEach((el) => el.addEventListener("click", () => {
      if (movio) { movio = false; return; }
      state.nodoSeleccionado = el.dataset.nodeId;
      $$("[data-node-id]", inner).forEach((x) => x.classList.toggle("selected", x === el));
      const n = g.nodos.find((x) => x.id === state.nodoSeleccionado);
      const panel = $("#lineage-detail");
      if (panel && n) panel.outerHTML = `<aside class="lineage-detail" id="lineage-detail">${detalleNodoHTML(n, g)}</aside>`;
      const seguir = $("#det-seguir");
      if (seguir) seguir.addEventListener("click", () => {
        toast(`Ruta resaltada: ${rutaDeGrafo(g, state.nodoSeleccionado).nombres.length} nodos`, "ok");
        dibujar();
      });
      const centrar = $("#zoom-focus");
      if (centrar) centrar.onclick = () => enfocarRuta(state.nodoSeleccionado);
      dibujar();
      enfocarRuta(state.nodoSeleccionado);
    }));

    const centrarNodo = (el) => {
      const nodo = el || (state.nodoSeleccionado ? inner.querySelector(`[data-node-id="${CSS.escape(state.nodoSeleccionado)}"]`) : null);
      if (!nodo) { toast("Selecciona un nodo primero", "bad"); return; }
      if (state.nodoSeleccionado) { enfocarRuta(state.nodoSeleccionado); return; }
      const c = canvas.getBoundingClientRect();
      const n = nodo.getBoundingClientRect();
      canvas.scrollTo({ left: canvas.scrollLeft + (n.left - c.left) - c.width / 2 + n.width / 2, top: canvas.scrollTop + (n.top - c.top) - c.height / 2 + n.height / 2, behavior: "smooth" });
    };

    $("#zoom-in")?.addEventListener("click", () => aplicarZoom(inner._zoom + .15));
    $("#zoom-out")?.addEventListener("click", () => aplicarZoom(inner._zoom - .15));
    $("#zoom-reset")?.addEventListener("click", () => { ajustarVista(); });
    $("#zoom-focus")?.addEventListener("click", () => centrarNodo());

    const cambiar = (id, clave) => {
      const el = $(id);
      if (el) el.addEventListener("change", () => {
        state.filtrosGrafo[clave] = el.value;
        if (clave === "proyecto") state.nodoSeleccionado = null;
        renderTrazabilidad();
      });
    };
    cambiar("#fg-proyecto", "proyecto");
    cambiar("#fg-responsable", "responsable");
    cambiar("#fg-categoria", "categoria");
    cambiar("#fg-estado", "estado");
    const q = $("#fg-q");
    if (q) {
      let t;
      q.addEventListener("input", () => {
        clearTimeout(t);
        t = setTimeout(() => {
          state.filtrosGrafo.q = q.value.trim();
          state.filtros.q = state.filtrosGrafo.q;
          const global = $("#global-search");
          if (global) global.value = state.filtrosGrafo.q;
          renderTrazabilidad();
        }, 320);
      });
    }
    $("#fg-limpiar")?.addEventListener("click", () => {
      state.filtrosGrafo = { proyecto: "", responsable: "", categoria: "", estado: "", q: "" };
      state.filtros.q = "";
      state.nodoSeleccionado = null;
      const global = $("#global-search");
      if (global) global.value = "";
      const clear = $("#clear-search");
      if (clear) clear.hidden = true;
      renderTrazabilidad();
    });
  }

  // ---------------------------------------------------------------- seguimiento
  async function renderSeguimiento() {
    const revision = ++state.revisionSeguimiento;
    const yaExiste = Boolean($("#seg-panel"));
    const scrollPrevio = window.scrollY;
    const focoId = document.activeElement?.id || "";
    const seleccionTexto = document.activeElement?.selectionStart;
    if (!yaExiste) view.innerHTML = loading("Consultando el historial…");
    else view.setAttribute("aria-busy", "true");
    const params = new URLSearchParams(state.filtrosSeg);
    let d;
    try { d = await api("/api/seguimiento?" + params.toString()); }
    catch (err) {
      if (revision !== state.revisionSeguimiento) return;
      view.removeAttribute("aria-busy");
      if (!yaExiste) view.innerHTML = `<div class="vacio">${esc(err.message)}</div>`;
      else toast(`No se pudo actualizar el historial: ${err.message}`, "error");
      return;
    }
    if (revision !== state.revisionSeguimiento) return;

    const op = d.opciones;
    const tipos = [...new Set(d.eventos.map((e) => e.tipo))];
    const eventos = d.eventos;
    view.innerHTML = `
      <section class="lineage-hero" style="background:linear-gradient(115deg,#0B1F4D,#123E8F)">
        <p class="eyebrow" style="margin-bottom:10px">Seguimiento y trazabilidad</p>
        <h1>Historial completo del recorrido de los datos</h1>
        <p>Modificaciones, actualizaciones, responsable, fecha y hora, fuente original y estado de validación de cada registro.</p>
        <div class="lineage-kpis">
          <div><strong>${d.conteo.total}</strong><span>Registros visibles</span></div>
          <div><strong>${d.conteo.Validado}</strong><span>Validados</span></div>
          <div><strong>${d.conteo.Procesado}</strong><span>Procesados</span></div>
          <div><strong>${d.conteo.Pendiente}</strong><span>Pendientes</span></div>
        </div>
      </section>

      ${d.auditoriaPermitida ? "" : `<div class="panel" style="border-left:3px solid var(--estimado);margin-bottom:12px">
        <p class="hint">Tu rol puede consultar el recorrido de los datos. El historial de modificaciones es solo para Administrador y Editor.
        <button class="btn btn-ghost btn-sm" id="seg-sin-permiso" style="margin-left:8px" title="Historial de modificaciones">Historial de modificaciones</button></p>
      </div>`}

      <div class="lineage-filters">
        <div class="filtro"><label for="sf-proyecto">Proyecto</label>
          <select id="sf-proyecto"><option value="">Todos</option>
            ${op.proyectos.map((p) => `<option value="${esc(p.codigo)}" ${state.filtrosSeg.proyecto === p.codigo ? "selected" : ""}>${esc(etiquetaProyecto(p.codigo, p.nombre))}</option>`).join("")}
          </select>
        </div>
        <div class="filtro"><label for="sf-responsable">Responsable</label>
          <input id="sf-responsable" value="${esc(state.filtrosSeg.responsable)}" placeholder="Nombre o área" style="max-width:none">
        </div>
        <div class="filtro"><label for="sf-estado">Estado de validación</label>
          <select id="sf-estado"><option value="">Todos</option>
            ${["Validado", "Procesado", "Pendiente"].map((e) => `<option ${state.filtrosSeg.estado === e ? "selected" : ""}>${e}</option>`).join("")}
          </select>
        </div>
        <div class="filtro" style="flex:1"><label for="sf-q">Buscar</label>
          <input id="sf-q" value="${esc(state.filtrosSeg.q)}" placeholder="Dato, fuente, proyecto…" style="max-width:none">
        </div>
        <button class="btn btn-ghost btn-sm" id="sf-limpiar">${icon("filtro")}Limpiar</button>
      </div>

      <div class="seg-layout">
        <section>
          <div class="sect-h" style="margin-top:8px">
            <h2 style="font-size:17px">Registro de actualizaciones</h2>
            <span class="cuenta">${tipos.length} tipos · ${eventos.length} eventos</span>
          </div>
          <div class="timeline">
            ${eventos.map((e) => `
              <article class="seg-event ${esc(e.estado)}" data-evento="${esc(e.id)}">
                <div class="seg-top">
                  <span class="seg-title">${esc(e.titulo)}</span>
                  <span class="chip ${e.estado === "Validado" ? "chip-ok" : e.estado === "Pendiente" ? "chip-warn" : "chip-mute"}">${esc(e.estado)}</span>
                </div>
                <p class="seg-desc">${esc(e.detalle)}</p>
                <div class="seg-meta">
                  <span><b>${esc(e.tipo)}</b></span>
                  <span>Responsable: <b>${esc(e.responsable)}</b></span>
                  <span>Fecha: <b>${esc(e.fecha ? fechaHora(e.fecha) : "Sin dato")}</b></span>
                  <span>Proyecto: <b>${esc(e.codigo ? etiquetaProyecto(e.codigo, e.proyecto) : (e.proyecto || "General"))}</b></span>
                </div>
              </article>`).join("") || `<div class="vacio">No hay registros con esos filtros.</div>`}
          </div>
        </section>
        <aside class="seg-panel" id="seg-panel">
          <h3>Detalle del registro</h3>
          <p class="hint">Selecciona un evento para ver la fuente original y el recorrido completo del dato.</p>
          <div class="exp-actions" style="margin-top:14px">
            <button class="btn btn-sm" id="seg-trazabilidad">${icon("trazabilidad")}Ver en el mapa</button>
          </div>
        </aside>
      </div>`;

    view.removeAttribute("aria-busy");
    window.scrollTo(0, scrollPrevio);
    if (focoId) {
      const focoNuevo = document.getElementById(focoId);
      focoNuevo?.focus({ preventScroll: true });
      if (Number.isInteger(seleccionTexto) && focoNuevo?.setSelectionRange) {
        try { focoNuevo.setSelectionRange(seleccionTexto, seleccionTexto); } catch { /* select sin rango de texto */ }
      }
    }

    const sinPermiso = $("#seg-sin-permiso");
    if (sinPermiso) sinPermiso.addEventListener("click", () => toast("Tu rol no puede hacer esto", "error"));

    $$("[data-evento]").forEach((el) => el.addEventListener("click", () => {
      const e = eventos.find((x) => x.id === el.dataset.evento);
      const panel = $("#seg-panel");
      if (!e || !panel) return;
      panel.innerHTML = `
        <h3>${esc(e.titulo)}</h3>
        <div class="detail-grid" style="margin-top:12px">
          <div class="detail-field"><p class="k">Tipo</p><p class="v">${esc(e.tipo)}</p></div>
          <div class="detail-field"><p class="k">Usuario responsable</p><p class="v">${esc(e.usuario)}</p></div>
          <div class="detail-field"><p class="k">Fecha y hora</p><p class="v">${esc(e.fecha ? fechaHora(e.fecha) : "Sin dato")}</p></div>
          <div class="detail-field"><p class="k">Fuente original</p><p class="v">${esc(e.fuente || "Sin dato")}</p></div>
          <div class="detail-field"><p class="k">Estado de validación</p><p class="v">${esc(e.estado)}</p></div>
          <div class="detail-field"><p class="k">Proyecto</p><p class="v">${esc(e.codigo ? etiquetaProyecto(e.codigo, e.proyecto) : (e.proyecto || "General"))}</p></div>
        </div>
        <p class="k" style="font-size:9.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--fg2);font-weight:700;margin-top:14px">Recorrido completo</p>
        <div class="seg-route">${(e.ruta || []).map((s, i) => `<div class="step"><b>${i + 1}.</b> ${esc(s)}</div>`).join("")}</div>
        <div class="exp-actions">
          <button class="btn btn-sm" id="seg-ver-mapa">${icon("trazabilidad")}Ver en el mapa</button>
          ${e.codigo ? `<a class="btn btn-ghost btn-sm" href="#/ficha/${encodeURIComponent(e.codigo)}">Abrir ficha</a>` : ""}
        </div>`;
      const verMapa = () => {
        const idx = d.opciones.proyectos.findIndex((p) => p.codigo === e.codigo);
        renderTrazabilidad({ filtros: { proyecto: e.codigo || "", responsable: "", categoria: "", estado: "", q: "" }, seleccionar: idx >= 0 ? "proyecto-0" : null });
      };
      $("#seg-ver-mapa")?.addEventListener("click", verMapa);
    }));

    const anterior = $("#seg-trazabilidad");
    if (anterior) anterior.addEventListener("click", () => renderTrazabilidad({ filtros: { proyecto: state.filtrosSeg.proyecto, responsable: "", categoria: "", estado: "", q: "" } }));

    const cambiarSelect = (id, clave) => {
      const el = $(id);
      if (el) el.addEventListener("change", () => { state.filtrosSeg[clave] = el.value; renderSeguimiento(); });
    };
    cambiarSelect("#sf-proyecto", "proyecto");
    cambiarSelect("#sf-estado", "estado");
    const cambiarInput = (id, clave) => {
      const el = $(id);
      if (!el) return;
      let t;
      el.addEventListener("input", () => {
        clearTimeout(t);
        t = setTimeout(() => { state.filtrosSeg[clave] = el.value.trim(); renderSeguimiento(); }, 350);
      });
    };
    cambiarInput("#sf-responsable", "responsable");
    cambiarInput("#sf-q", "q");
    const limpiar = $("#sf-limpiar");
    if (limpiar) limpiar.addEventListener("click", () => {
      state.filtrosSeg = { proyecto: "", responsable: "", estado: "", q: "" };
      state.filtros.q = "";
      const global = $("#global-search");
      if (global) global.value = "";
      renderSeguimiento();
    });
  }

  // ---------------------------------------------------------------- fuentes
  async function renderFuentes() {
    view.innerHTML = loading("Cargando fuentes…");
    let d, lista;
    try {
      [d, lista] = await Promise.all([api("/api/informes"), api("/api/fuentes")]);
    } catch (err) { view.innerHTML = `<div class="vacio">${esc(err.message)}</div>`; return; }
    const q = state.filtros.q.toLowerCase();
    const fuentes = (lista.fuentes || []).filter((f) => !q || `${f.archivo_o_fuente} ${f.que_aporta} ${f.periodo} ${f.ruta}`.toLowerCase().includes(q));
    const conf = fuentesConfiabilidad(fuentes);
    const formatos = agruparFormatos(d.fuentesPorFormato || []);
    const admin = esAdmin() && state.permisos.editar_campo;
    view.innerHTML = `
      <div class="sect-h">
        <div>
          <h2>Fuentes documentales</h2>
          <p class="hint" style="margin-top:6px">Cada dato conserva el documento del que proviene, su ruta original y su nivel de confianza.</p>
        </div>
        <div class="right">
          <span class="cuenta">${fuentes.length} fuentes</span>
          ${admin ? `<button class="btn btn-sm" id="nueva-fuente">${icon("fuentes")}Nueva fuente</button>` : ""}
        </div>
      </div>
      <div class="informe-grid">
        ${chartCard("Confiabilidad de las fuentes", `${fuentes.length} documentos`,
          `${donutSVG(conf, String(fuentes.length), "fuentes")}${leyenda(conf)}`,
          "Alta: documento oficial legible. Media: referencia parcial. Baja: sin respaldo suficiente.")}
        ${chartCard("Formatos normalizados", `${formatos.length} formatos`,
          barList(formatos, { max: Math.max(1, ...formatos.map((f) => f.value)), suffix: "" }),
          "Los formatos se agrupan para poder compararlos entre sí.")}
      </div>
      <div class="tabla-wrap">
        <table>
          <thead><tr><th>Fuente</th><th>Formato</th><th>Periodo</th><th>Confiabilidad</th><th>Proyectos</th><th></th></tr></thead>
          <tbody>${fuentes.map((f) => `
            <tr>
              <td><strong style="font-weight:600">${esc(f.archivo_o_fuente)}</strong><div class="sub">${esc(cortar(f.ruta, 62))}</div></td>
              <td><span class="chip chip-mute">${esc(normalizarFormato(f.formato))}</span></td>
              <td><span class="hint">${esc(f.periodo || "Sin dato")}</span></td>
              <td>${f.confiabilidad === "Alta" ? `<span class="chip chip-ok">Alta</span>` : f.confiabilidad === "Media" ? `<span class="chip chip-warn">Media</span>` : `<span class="chip chip-mute">${esc(f.confiabilidad || "Baja")}</span>`}</td>
              <td><span class="hint">${esc(f.n_o_proyectos || "—")}</span></td>
              <td class="num"><button class="btn btn-ghost btn-sm" data-fuente="${esc(f.id)}">Detalle</button>
                ${admin ? `<button class="btn btn-ghost btn-sm" data-editar-fuente="${esc(f.id)}">Editar</button>` : ""}</td>
            </tr>`).join("") || `<tr><td colspan="6"><div class="cargando">No hay fuentes con esa búsqueda.</div></td></tr>`}</tbody>
        </table>
      </div>`;
    if ($("#nueva-fuente")) $("#nueva-fuente").addEventListener("click", () => modalFuente());
    $$("[data-fuente]").forEach((b) => b.addEventListener("click", () => {
      const f = fuentes.find((x) => String(x.id) === String(b.dataset.fuente));
      if (!f) return;
      modalFuente(f);
    }));
    $$("[data-editar-fuente]").forEach((b) => b.addEventListener("click", () => {
      const f = fuentes.find((x) => String(x.id) === String(b.dataset.editarFuente));
      if (f) modalFuente(f);
    }));
  }

  function modalFuente(f = null) {
    const admin = esAdmin() && state.permisos.editar_campo;
    const v = f || {};
    const field = (clave, etiqueta, extra = "") => `
      <div class="field"><label for="fuente-${clave}">${esc(etiqueta)}</label>
        ${extra || `<input id="fuente-${clave}" value="${esc(v[clave] ?? "")}" ${admin ? "" : "readonly"}>`}
      </div>`;
    if (!admin) {
      openModal(`
        <header><h3>${esc(v.archivo_o_fuente)}</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
        <div class="body">
          <div class="detail-grid">
            <div class="detail-field"><p class="k">Formato</p><p class="v">${esc(normalizarFormato(v.formato))}</p></div>
            <div class="detail-field"><p class="k">Confiabilidad</p><p class="v">${esc(v.confiabilidad || "Sin dato")}</p></div>
            <div class="detail-field"><p class="k">Periodo</p><p class="v">${esc(v.periodo || "Sin dato")}</p></div>
            <div class="detail-field"><p class="k">Modificado</p><p class="v">${esc(fecha(v.modificado))}</p></div>
            <div class="detail-field"><p class="k">Ruta original</p><p class="v mono">${esc(v.ruta || "Sin dato")}</p></div>
            <div class="detail-field"><p class="k">Proyectos</p><p class="v">${esc(v.proyectos || v.n_o_proyectos || "Sin dato")}</p></div>
          </div>
          <div class="detail-field"><p class="k">Qué aporta</p><p class="v">${esc(cortar(v.que_aporta, 500))}</p></div>
          ${v.notas ? `<div class="detail-field"><p class="k">Notas</p><p class="v">${esc(cortar(v.notas, 400))}</p></div>` : ""}
          <p class="hint">Datos personales: ${esc(v.datos_personales || "Sin dato")} · Uso interno: ${esc(v.uso_interno || "Sin dato")}. Los menores solo se reportan como totales (Ley 172-13).</p>
        </div>
        <footer><button class="btn btn-ghost btn-sm" data-close>Cerrar</button>
          <button class="btn btn-sm" id="fuente-mapa">${icon("trazabilidad")}Ver en el mapa</button></footer>`);
      $("#fuente-mapa")?.addEventListener("click", () => {
        closeModal();
        renderTrazabilidad({ filtros: { proyecto: "", responsable: "", categoria: "Fuente documental", estado: "", q: cortar(v.archivo_o_fuente, 24) } });
      });
      return;
    }
    openModal(`
      <header><h3>${f ? "Editar fuente" : "Nueva fuente"}</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
      <div class="body fuente-form">
        ${field("archivo_o_fuente", "Nombre del archivo o fuente")}
        <div class="two-col">${field("formato", "Formato")}${field("periodo", "Periodo")}</div>
        ${field("ruta", "Ruta original")}
        <div class="two-col">${field("n_o_proyectos", "N.º de proyectos (01 · 02)")}${field("confiabilidad", "Confiabilidad")}</div>
        ${field("proyectos", "Proyectos a los que sirve", `<textarea id="fuente-proyectos" rows="2">${esc(v.proyectos ?? "")}</textarea>`)}
        ${field("que_aporta", "Qué aporta", `<textarea id="fuente-que_aporta" rows="3">${esc(v.que_aporta ?? "")}</textarea>`)}
        <div class="two-col">${field("datos_personales", "Datos personales")}${field("uso_interno", "Uso interno")}</div>
        <div class="two-col">${field("modificado", "Modificado")}${field("tamano_kb", "Tamaño (KB)")}</div>
        ${field("legible_en_este_levantamiento", "Legible en este levantamiento")}
        ${field("notas", "Notas", `<textarea id="fuente-notas" rows="3">${esc(v.notas ?? "")}</textarea>`)}
        <p class="hint">Los menores solo se publican como totales agregados (Ley 172-13).</p>
      </div>
      <footer>
        ${f ? `<button class="btn btn-ghost" id="borrar-fuente">Eliminar</button>` : "<span></span>"}
        <div class="right"><button class="btn btn-ghost" data-close>Cancelar</button>
        <button class="btn" id="guardar-fuente">${f ? "Guardar cambios" : "Crear fuente"}</button></div>
      </footer>`);
    $("#guardar-fuente").addEventListener("click", async () => {
      const body = {};
      ["archivo_o_fuente", "formato", "periodo", "ruta", "n_o_proyectos", "confiabilidad", "proyectos",
        "que_aporta", "datos_personales", "uso_interno", "modificado", "tamano_kb",
        "legible_en_este_levantamiento", "notas"].forEach((k) => {
        const el = document.getElementById("fuente-" + k);
        if (el) body[k] = el.value;
      });
      if (!String(body.archivo_o_fuente || "").trim()) return toast("El nombre de la fuente es obligatorio", "bad");
      try {
        if (f) await api("/api/fuentes/" + encodeURIComponent(f.id), { method: "PATCH", body: JSON.stringify(body) });
        else await api("/api/fuentes", { method: "POST", body: JSON.stringify(body) });
        closeModal();
        toast(f ? "Fuente actualizada" : "Fuente creada", "ok");
        renderFuentes();
      } catch (err) { denial(err); }
    });
    if (f) $("#borrar-fuente")?.addEventListener("click", async () => {
      if (!window.confirm(`¿Eliminar la fuente «${v.archivo_o_fuente}»? Esta acción queda en auditoría.`)) return;
      try {
        await api("/api/fuentes/" + encodeURIComponent(f.id), { method: "DELETE" });
        closeModal();
        toast("Fuente eliminada", "ok");
        renderFuentes();
      } catch (err) { denial(err); }
    });
  }

  // ---------------------------------------------------------------- asistente
  function tablaHTML(t) {
    if (!t || !t.filas?.length) return "";
    return `
      <div class="chat-table-wrap">
        <table class="chat-table">
          <thead><tr>${t.columnas.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
          <tbody>${t.filas.map((f) => `<tr>${f.map((v) => `<td>${esc(v ?? "Sin dato")}</td>`).join("")}</tr>`).join("")}</tbody>
        </table>
      </div>`;
  }

  function burbujaBot(data) {
    const enlaces = (data.enlaces || []).map((e) => `<a class="btn btn-ghost btn-sm" href="${esc(e.href)}">${esc(e.texto)}</a>`).join("");
    const fuentes = (data.fuentes || []).map((f) => `<span class="chip chip-mute" title="${esc(f.detalle || "")}">${esc(f.referencia || f.tipo)}</span>`).join("");
    return `
      <div class="msg bot">
        <span class="msg-avatar">${icon("asistente")}</span>
        <div class="msg-bubble">
          <div class="msg-text">${esc(data.respuesta || "").replace(/\n/g, "<br>")}</div>
          ${tablaHTML(data.tabla)}
          ${enlaces ? `<div class="msg-actions">${enlaces}</div>` : ""}
          ${fuentes ? `<div class="msg-sources"><span class="msg-sources-label">Fuente</span>${fuentes}</div>` : ""}
        </div>
      </div>`;
  }

  function renderChat() {
    const log = $("#chat-log");
    if (!log) return;
    log.innerHTML = state.chat.map((m) => m.role === "user"
      ? `<div class="msg user"><div class="msg-bubble">${esc(m.text).replace(/\n/g, "<br>")}</div></div>`
      : burbujaBot(m.data)).join("");
    log.scrollTop = log.scrollHeight;

    const ultimo = [...state.chat].reverse().find((m) => m.role === "bot" && m.data?.sugerencias);
    const sugerencias = ultimo?.data?.sugerencias || ["¿Cuántos proyectos hay?", "¿Cuál es la cobertura de la ficha?", "¿Qué falta y a quién preguntar?"];
    const box = $("#chat-suggestions");
    if (box) {
      box.innerHTML = sugerencias.map((s) => `<button type="button" class="suggestion" data-q="${esc(s)}">${esc(s)}</button>`).join("");
      $$(".suggestion", box).forEach((b) => b.addEventListener("click", () => enviarPregunta(b.dataset.q)));
    }
  }

  async function enviarPregunta(texto) {
    const pregunta = String(texto || "").trim();
    if (!pregunta) return;
    state.chat.push({ role: "user", text: pregunta });
    renderChat();
    const input = $("#chat-input");
    const boton = $("#chat-send");
    if (input) input.value = "";
    if (boton) boton.disabled = true;
    try {
      const r = await api("/api/agente/preguntar", { method: "POST", body: JSON.stringify({ pregunta }) });
      state.chat.push({ role: "bot", data: r });
    } catch (err) {
      state.chat.push({ role: "bot", data: { respuesta: err.message, sugerencias: ["¿Cuántos proyectos hay?", "¿Cuál es la cobertura?"] } });
    }
    if (boton) boton.disabled = false;
    renderChat();
    if (input) input.focus();
  }

  function renderAsistente() {
    if (!state.chat.length) {
      state.chat.push({
        role: "bot",
        data: {
          respuesta: "Hola. Soy el asistente de datos de FUNCAPEX. Conozco los 17 proyectos, la ficha de 22 campos, los vacíos, las discrepancias, los indicadores y las fuentes al 21-oct-2026.\nPregúntame por un proyecto, por su cobertura, por lo que falta, por cómo exportar el informe o pídeme que planee un proyecto nuevo a partir de los resultados.",
          sugerencias: ["¿Cuántos proyectos hay y cómo está la cobertura?", "¿Qué proyectos tienen menos datos?", "¿Qué falta en PRY-2019-001?", "¿Ayúdame a planear un proyecto nuevo a partir de los resultados?", "¿Cómo exporto el informe?"],
        },
      });
    }

    view.innerHTML = `
      <div class="sect-h">
        <div>
          <h2>Asistente de datos</h2>
          <p class="hint" style="margin-top:6px">Pregunta en español. Responde con la información del sistema y te dice de dónde sale.</p>
        </div>
        <div class="right">
          <span class="chip chip-ok">Datos disponibles</span>
          <button class="btn btn-ghost btn-sm" id="chat-limpiar">Nueva conversación</button>
        </div>
      </div>

      <div class="chat-shell">
        <div class="chat-head">
          <span class="chat-avatar">${icon("asistente")}</span>
          <div class="chat-head-info">
            <strong>Asistente FUNCAPEX</strong>
            <span><i></i>En línea · datos al 21-oct-2026</span>
          </div>
          <span class="chat-head-badge" id="chat-proveedor">IA local</span>
        </div>
        <div class="chat-log" id="chat-log" aria-live="polite"></div>
        <div class="suggestions" id="chat-suggestions"></div>
        <form class="chat-form" id="chat-form">
          <input id="chat-input" type="text" autocomplete="off" maxlength="600"
                 placeholder="Ej.: ¿Qué le falta al proyecto Comunidad de Emprendedores?">
          <button class="btn" id="chat-send" type="submit">${icon("enviar")}<span>Preguntar</span></button>
        </form>
      </div>

`;

    renderChat();
    api("/api/agente/estado").then((e) => {
      const badge = $("#chat-proveedor");
      if (badge && e?.habilitado) {
        badge.textContent = e.modelo ? `Gemini · ${e.modelo}` : "Gemini";
        badge.title = `${e.contexto || "cartera completa"} · ${e.alcance || "solo ERP de FUNCAPEX"}`;
      }
    }).catch(() => { /* el asistente local sigue funcionando */ });
    $("#chat-form").addEventListener("submit", (e) => {
      e.preventDefault();
      enviarPregunta($("#chat-input").value);
    });
    $("#chat-limpiar").addEventListener("click", () => {
      state.chat = [];
      renderAsistente();
    });
    $("#chat-input").focus();
  }


  async function renderDiccionario() {
    view.innerHTML = loading("Cargando diccionario…");
    const d = await api("/api/diccionario");
    const campos = d.campos || [];
    const base = d.camposBase || [];
    const responsables = [...new Set(campos.map((c) => c.responsable).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    const estados = [...new Set(campos.map((c) => c.estado).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    state.diccionario = campos;
    state.diccionarioBase = base;

    view.innerHTML = `
      <section class="sect-h">
        <div>
          <h2>Diccionario de datos v1</h2>
          <p class="hint" style="margin-top:6px">27 campos F01–F27 del entregable, con definición, dueño, ejemplo y el motivo de cada cambio. La ficha operativa sigue midiendo los ${base.length} campos base F01–F${String(base.length).padStart(2, "0")}.</p>
        </div>
        <span class="cuenta">${campos.length} campos · ${campos[0]?.id || "F01"}–${campos.at(-1)?.id || "F27"}</span>
      </section>

      <section class="panel diccionario-nota">
        <div>
          <strong>Qué cambió frente al diccionario anterior</strong>
          <p class="hint">Los códigos de etapa ahora son <span class="mono">INICIO_nombre_año</span> (por ejemplo, <span class="mono">PRY_EduEmp_2025</span>) y los componentes llevan <span class="mono">_abreviatura</span>. Se agregaron F23 «Otros nombres o siglas», F24 «Modalidad de ejecución», F25 «Dueño de datos», F26 «Incluye menores de 18 años» y F27 «Componentes». Menores siempre en total, según Ley 172-13.</p>
        </div>
        <span class="chip chip-soft">Fuente: ${esc(d.origen || "Entregable Sprint 2 v3")}</span>
      </section>

      <section class="tabs-card">
        <div class="diccionario-filtros">
          <div class="field"><label for="dic-q">Buscar por ID, campo o definición</label><input id="dic-q" type="search" placeholder="Ej. F08, financiador, inversión" autocomplete="off"></div>
          <div class="field"><label for="dic-responsable">Responsable</label><select id="dic-responsable"><option value="">Todos</option>${responsables.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join("")}</select></div>
          <div class="field"><label for="dic-estado">Estado</label><select id="dic-estado"><option value="">Todos</option>${estados.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join("")}</select></div>
          <div class="field"><label for="dic-grupo">Grupo</label><select id="dic-grupo"><option value="">Todos</option><option value="base">Ficha base F01–F22</option><option value="ampliacion">Ampliación F23–F27</option></select></div>
        </div>
        <div class="tabla-wrap diccionario-tabla" id="diccionario-tabla">
          <table>
            <thead><tr>
              <th>ID</th><th>Campo</th><th>Definición</th><th>Tipo</th><th>Valores válidos</th>
              <th>Oblig.</th><th>Fuente</th><th>Responsable</th><th>Sensible</th>
              <th>Equiv. Business Central</th><th>Ejemplo</th><th>Estado</th><th>Cambio</th><th>Qué cambia y por qué</th><th></th>
            </tr></thead>
            <tbody id="dic-campos-body">${filasCampos(campos)}</tbody>
          </table>
        </div>
      </section>`;

    const aplicar = () => {
      $("#dic-campos-body").innerHTML = filasCampos(campos, {
        q: $("#dic-q").value,
        responsable: $("#dic-responsable").value,
        estado: $("#dic-estado").value,
        grupo: $("#dic-grupo").value,
      });
    };
    ["#dic-q", "#dic-responsable", "#dic-estado", "#dic-grupo"].forEach((s) => $(s).addEventListener("input", aplicar));
    $("#dic-campos-body").addEventListener("click", (e) => {
      const b = e.target.closest("[data-campo-detalle]");
      if (b) modalCampoDiccionario(b.dataset.campoDetalle);
    });
  }

  function filasCampos(campos, filtros = {}) {
    const { q = "", responsable = "", estado = "", grupo = "" } = filtros;
    const textoFiltro = String(q).trim().toLowerCase();
    const visibles = (campos || []).filter((c) => {
      const busqueda = [c.id, c.campo, c.definicion, c.responsable, c.ejemplo, c.estado].join(" ").toLowerCase();
      return (!textoFiltro || busqueda.includes(textoFiltro))
        && (!responsable || c.responsable === responsable)
        && (!estado || c.estado === estado)
        && (!grupo || (grupo === "base" ? c.es_base : !c.es_base));
    });
    if (!visibles.length) return `<tr><td colspan="15" class="vacio">No hay campos para esos filtros.</td></tr>`;
    return visibles.map((c) => `<tr>
      <td class="mono"><button class="link" type="button" data-campo-detalle="${esc(c.id)}">${esc(c.id)}</button></td>
      <td><strong>${esc(c.campo)}</strong></td>
      <td>${esc(cortar(c.definicion, 150))}</td>
      <td>${esc(c.tipo)}</td>
      <td>${esc(cortar(c.valores_validos, 70))}</td>
      <td>${esc(c.obligatorio)}</td>
      <td>${esc(cortar(c.fuente, 60))}</td>
      <td>${esc(c.responsable)}</td>
      <td>${esc(c.sensible)}</td>
      <td>${esc(c.equivalente_en_business_central)}</td>
      <td>${esc(c.ejemplo)}</td>
      <td>${chipEstado(c.estado)}</td>
      <td>${esc(c.cambio)}</td>
      <td>${esc(cortar(c.que_cambia_y_por_que, 160))}</td>
      <td><button class="btn btn-ghost btn-sm" type="button" data-campo-detalle="${esc(c.id)}">${esAdmin() && c.editable ? "Editar" : "Ver detalle"}</button></td>
    </tr>`).join("");
  }

  function modalCampoDiccionario(id) {
    const c = (state.diccionario || []).find((x) => x.id === id);
    if (!c) return;
    const editable = esAdmin() && c.editable && c.base;
    if (!editable) {
      openModal(`
        <header><h3>${esc(c.id)} · ${esc(c.campo)}</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
        <div class="body diccionario-modal">
          <p>${esc(c.definicion)}</p>
          <div class="detalle-grid">
            <div><span>Tipo</span><strong>${esc(c.tipo)}</strong></div>
            <div><span>Valores válidos</span><strong>${esc(c.valores_validos || "—")}</strong></div>
            <div><span>Obligatorio</span><strong>${esc(c.obligatorio)}</strong></div>
            <div><span>Fuente</span><strong>${esc(c.fuente || "—")}</strong></div>
            <div><span>Responsable</span><strong>${esc(c.responsable)}</strong></div>
            <div><span>Sensible</span><strong>${esc(c.sensible)}</strong></div>
            <div><span>Equivalente en Business Central</span><strong>${esc(c.equivalente_en_business_central || "—")}</strong></div>
            <div><span>Ejemplo</span><strong>${esc(c.ejemplo || "—")}</strong></div>
            <div><span>Estado</span><strong>${esc(c.estado)}</strong></div>
            <div><span>Cambio</span><strong>${esc(c.cambio)}</strong></div>
          </div>
          <div class="field"><label>Qué cambia y por qué</label><textarea rows="4" readonly>${esc(c.que_cambia_y_por_que || "—")}</textarea></div>
          <p class="hint">${c.editable ? "Este campo base se puede editar desde el perfil Administrador." : "Este campo amplía el entregable y se consulta en modo lectura."}</p>
        </div>
        <footer><button class="btn btn-sm" data-close>Entendido</button></footer>`);
      return;
    }
    const b = c.base;
    const input = (k, label, extra = "") => `<div class="field"><label for="dic-${k}">${esc(label)}</label>${extra || `<input id="dic-${k}" value="${esc(b[k] ?? "")}">`}</div>`;
    openModal(`
      <header><h3>Editar ${esc(c.id)} · ${esc(c.campo)}</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
      <div class="body diccionario-form">
        ${input("campo", "Nombre del campo")}
        ${input("definicion", "Definición", `<textarea id="dic-definicion" rows="3">${esc(b.definicion ?? "")}</textarea>`)}
        <div class="two-col">${input("tipo", "Tipo")}${input("obligatorio", "Obligatorio")}</div>
        ${input("valores_validos", "Valores válidos", `<textarea id="dic-valores_validos" rows="2">${esc(b.valores_validos ?? "")}</textarea>`)}
        <div class="two-col">${input("fuente", "Fuente")}${input("responsable", "Responsable")}</div>
        <div class="two-col">${input("sensible", "Sensible")}${input("estado", "Estado")}</div>
        <div class="two-col">${input("equivalente_en_business_central", "Equivalente en Business Central")}${input("cambio", "Cambio")}</div>
        ${input("ejemplo", "Ejemplo")}
        ${input("que_cambia_y_por_que_lo_que_se_vio_en_los_17_proyectos", "Qué cambia y por qué", `<textarea id="dic-que_cambia_y_por_que_lo_que_se_vio_en_los_17_proyectos" rows="4">${esc(b.que_cambia_y_por_que_lo_que_se_vio_en_los_17_proyectos ?? "")}</textarea>`)}
        <p class="hint">Los cambios se guardan en la tabla base del diccionario y quedan en auditoría.</p>
      </div>
      <footer><button class="btn btn-ghost" data-close>Cancelar</button>
        <button class="btn" id="guardar-diccionario">Guardar cambios</button></footer>`);
    $("#guardar-diccionario").addEventListener("click", async () => {
      const body = {};
      ["campo", "definicion", "tipo", "obligatorio", "valores_validos", "fuente", "responsable", "sensible",
        "estado", "equivalente_en_business_central", "cambio", "ejemplo",
        "que_cambia_y_por_que_lo_que_se_vio_en_los_17_proyectos"].forEach((k) => {
        const el = document.getElementById("dic-" + k);
        if (el) body[k] = el.value;
      });
      try {
        await api("/api/diccionario/" + encodeURIComponent(c.id), { method: "PATCH", body: JSON.stringify(body) });
        closeModal();
        toast("Diccionario actualizado", "ok");
        renderDiccionario();
      } catch (err) { denial(err); }
    });
  }

  // ---------------------------------------------------------------- usuarios
  async function renderUsuarios() {
    if (!state.permisos.gestionar_usuarios) {
      view.innerHTML = `<div class="vacio">Tu rol no puede hacer esto</div>`;
      return;
    }
    view.innerHTML = loading("Cargando usuarios…");
    const { usuarios } = await api("/api/usuarios");

    view.innerHTML = `
      <div class="sect-h">
        <div>
          <h2>Usuarios y roles</h2>
          <p class="hint" style="margin-top:6px">El rol se hace cumplir en el servidor: Administrador, Editor, Registrador y Solo lectura.</p>
        </div>
        <div class="right"><button class="btn btn-sm" id="nuevo-user">Nuevo usuario</button></div>
      </div>

      <div class="tabla-wrap">
        <table>
          <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            ${usuarios.map((u) => `
              <tr>
                <td>${esc(u.nombre)}</td>
                <td><span class="hint">${esc(u.email)}</span></td>
                <td>
                  <select data-rol="${u.id}" style="height:36px;padding:0 10px;border:1px solid var(--line);border-radius:9px;font-size:12.5px;background:#fff;color:var(--fg);max-width:180px">
                    ${["Administrador", "Editor", "Registrador", "Solo lectura"].map((r) => `<option ${u.rol === r ? "selected" : ""}>${r}</option>`).join("")}
                  </select>
                </td>
                <td>${u.activo ? `<span class="chip chip-ok">Activo</span>` : `<span class="chip chip-mute">Inactivo</span>`}</td>
                <td class="num"><button class="btn btn-ghost btn-sm" data-activo="${u.id}" data-valor="${u.activo ? 0 : 1}">${u.activo ? "Desactivar" : "Activar"}</button>
                  ${u.id !== state.user.id ? `<button class="btn btn-ghost btn-sm" data-eliminar-user="${u.id}" data-nombre="${esc(u.nombre)}">Eliminar</button>` : ""}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>`;

    $("#nuevo-user").addEventListener("click", modalNuevoUsuario);
    $$("[data-rol]").forEach((s) => s.addEventListener("change", async () => {
      try {
        await api("/api/usuarios/" + s.dataset.rol, { method: "PATCH", body: JSON.stringify({ rol: s.value }) });
        toast("Rol actualizado", "ok");
      } catch (err) { denial(err); renderUsuarios(); }
    }));
    $$("[data-activo]").forEach((b) => b.addEventListener("click", async () => {
      try {
        await api("/api/usuarios/" + b.dataset.activo, { method: "PATCH", body: JSON.stringify({ activo: Number(b.dataset.valor) }) });
        toast("Usuario actualizado", "ok");
        renderUsuarios();
      } catch (err) { denial(err); }
    }));
    $$("[data-eliminar-user]").forEach((b) => b.addEventListener("click", async () => {
      if (!window.confirm(`¿Eliminar el usuario «${b.dataset.nombre}»? La acción queda en auditoría.`)) return;
      try {
        await api("/api/usuarios/" + b.dataset.eliminarUser, { method: "DELETE" });
        toast("Usuario eliminado", "ok");
        renderUsuarios();
      } catch (err) { denial(err); }
    }));
  }

  // ---------------------------------------------------------------- auditoría
  async function renderAuditoria() {
    if (!state.permisos.ver_auditoria) {
      view.innerHTML = `<div class="vacio">Tu rol no puede hacer esto</div>`;
      return;
    }
    view.innerHTML = loading("Cargando auditoría…");
    const { auditoria } = await api("/api/auditoria");

    view.innerHTML = `
      <div class="sect-h">
        <div>
          <h2>Auditoría</h2>
          <p class="hint" style="margin-top:6px">Todo cambio queda con nombre, acción, entidad y fecha. No se puede editar ni borrar desde la aplicación.</p>
        </div>
        <span class="cuenta">${auditoria.length} registros</span>
      </div>

      <div class="tabla-wrap">
        <table>
          <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th>Detalle</th></tr></thead>
          <tbody>
            ${auditoria.map((a) => `
              <tr>
                <td><span class="hint" style="white-space:nowrap">${esc(fechaHora(a.fecha))}</span></td>
                <td>${esc(a.usuario)}</td>
                <td>${esc(accionLegible(a.accion))}</td>
                <td class="mono">${esc(a.entidad || "")}${a.entidad_id ? " · " + esc(a.entidad_id) : ""}</td>
                <td><span class="hint">${esc(a.detalle || "")}</span></td>
              </tr>`).join("") || `<tr><td colspan="5"><div class="cargando">Sin registros.</div></td></tr>`}
          </tbody>
        </table>
      </div>`;
  }

  // ---------------------------------------------------------------- modales de alta
  function renderManual() {
    view.innerHTML = `
      <div class="sect-h">
        <div>
          <h2>Manual de uso</h2>
          <p class="hint" style="margin-top:6px">Guía rápida para registrar información, revisar calidad y entender lo que muestra la plataforma.</p>
        </div>
      </div>

      <div class="manual-grid">
        <section class="panel manual-card">
          <h3>Cómo registrar un proyecto</h3>
          <ol class="manual-list">
            <li>Entra a <strong>Registrar</strong> desde el menú lateral.</li>
            <li>Completa nombre, línea, año de inicio, financiador y dueño de datos.</li>
            <li>Usa <strong>Previsualizar</strong> para revisar código previsto, avisos e incoherencias antes de guardar.</li>
            <li>Si vas a cargar varios, usa la pestaña <strong>Carga masiva</strong> y pega una fila por proyecto.</li>
            <li>Al guardar, el proyecto queda creado con ficha F01–F22 en estado «Sin dato» para completar.</li>
          </ol>
        </section>

        <section class="panel manual-card">
          <h3>Qué significa la calidad del dato</h3>
          <div class="manual-defs">
            <div><span class="chip chip-ok">Verificado</span><p>Hay evidencia revisada. Debe tener valor y fuente clara. Solo Administrador o Editor pueden marcarlo como verificado.</p></div>
            <div><span class="chip chip-warn">Estimado</span><p>Hay un valor útil, pero todavía no está confirmado con respaldo final.</p></div>
            <div><span class="chip chip-bad">Sin dato</span><p>No hay información cargada o no se puede sustentar. El sistema también muestra el responsable a quien preguntar.</p></div>
          </div>
        </section>

        <section class="panel manual-card">
          <h3>Reglas importantes</h3>
          <ul class="manual-list">
            <li><strong>Sin dato</strong> nunca se rellena con suposiciones: se deja visible el vacío y su responsable.</li>
            <li><strong>Menores de edad:</strong> solo se reportan totales agregados. No se publican listas nominales (Ley 172-13).</li>
            <li><strong>Capex:</strong> todo proyecto debe tener financiador o patrocinador identificado.</li>
            <li><strong>Origen:</strong> si un número viene del entregable o de una fuente operativa, la pantalla debe indicar su procedencia.</li>
            <li><strong>Auditoría:</strong> crear, editar o borrar deja rastro de quién lo hizo y cuándo.</li>
          </ul>
        </section>

        <section class="panel manual-card">
          <h3>Qué hace cada módulo</h3>
          <div class="manual-defs">
            <div><strong>Cartera / Ficha</strong><p>Ver proyectos, abrir la ficha de 22 campos, revisar datos, vacíos, discrepancias, fuentes e historial.</p></div>
            <div><strong>Indicadores</strong><p>Ver fórmula, línea base, meta y dueño. El administrador puede crear, editar o borrar indicadores y ver qué datos se verían afectados.</p></div>
            <div><strong>Fuentes</strong><p>Catálogo documental con ruta, periodo, confiabilidad y uso. El administrador puede mantenerlo.</p></div>
            <div><strong>Calidad</strong><p>Muestra vacíos y discrepancias. Los roles con permiso pueden resolver o reabrir hallazgos.</p></div>
            <div><strong>Seguimiento</strong><p>Agenda operativa: quién debe responder, qué falta y estado de cada pendiente.</p></div>
            <div><strong>Interpretar</strong><p>Lecturas guiadas para decidir: resumen, semáforo, prioridades, fuentes y evolución.</p></div>
            <div><strong>Trazabilidad</strong><p>Mapa fuente → captura → ficha → proyecto → validación → indicador → informe/decisión.</p></div>
            <div><strong>Informes</strong><p>Vista previa y descarga de Excel o PowerPoint con los datos visibles del sistema.</p></div>
          </div>
        </section>

        <section class="panel manual-card">
          <h3>Roles</h3>
          <div class="manual-defs">
            <div><strong>Administrador</strong><p>Acceso completo: usuarios, diccionario, indicadores, fuentes, datos, proyectos y configuración.</p></div>
            <div><strong>Editor</strong><p>Puede editar campos y marcar datos como verificados.</p></div>
            <div><strong>Registrador</strong><p>Puede crear proyectos y cargar información, sin marcar verificado ni administrar usuarios.</p></div>
            <div><strong>Solo lectura</strong><p>Puede consultar, filtrar y exportar sin modificar datos.</p></div>
          </div>
        </section>

        <section class="panel manual-card">
          <h3>Glosario rápido</h3>
          <div class="manual-defs">
            <div><strong>Cobertura</strong><p>Porcentaje de campos de la ficha que tienen dato (verificado o estimado).</p></div>
            <div><strong>Confianza</strong><p>Nivel de respaldo del dato: verificado, estimado o sin dato.</p></div>
            <div><strong>Linaje / trazabilidad</strong><p>Ruta que muestra de dónde salió un dato y en qué pantallas o indicadores impacta.</p></div>
            <div><strong>Discrepancia</strong><p>Dos fuentes dan valores distintos para el mismo dato.</p></div>
            <div><strong>Vacío</strong><p>Falta un dato necesario; debe tener responsable y prioridad.</p></div>
          </div>
        </section>
      </div>`;
  }

  async function renderRegistrar() {
    view.innerHTML = `
      <div class="sect-h">
        <div>
          <h2>Registrar proyectos</h2>
          <p class="hint" style="margin-top:6px">Puedes cargar uno o varios proyectos. Si subes un archivo o pegas texto, el sistema organiza los datos, detecta incoherencias y te hace preguntas antes de guardar.</p>
        </div>
        <div class="right">
          <button class="btn btn-ghost btn-sm ${state.registro.modo === "uno" ? "activo" : ""}" id="modo-uno">Un proyecto</button>
          <button class="btn btn-ghost btn-sm ${state.registro.modo === "lote" ? "activo" : ""}" id="modo-lote">Carga masiva</button>
          <button class="btn btn-ghost btn-sm ${state.registro.modo === "archivo" ? "activo" : ""}" id="modo-archivo">Desde archivo</button>
        </div>
      </div>

      <div class="registro-layout">
        <section class="panel registro-form">
          <div id="registro-formulario"></div>
        </section>
        <section class="panel registro-preview">
          <div class="chart-head"><h3>Previsualización</h3><span class="cuenta" id="prev-cuenta">Sin datos</span></div>
          <p class="hint">Así se enviaría la información. Nada se guarda hasta que confirmes.</p>
          <div id="registro-preview-body"><div class="cargando">Completa el formulario y pulsa “Previsualizar”.</div></div>
        </section>
      </div>`;

    const renderForm = () => {
      const cont = $("#registro-formulario");
      if (state.registro.modo === "archivo") {
        cont.innerHTML = `
          <h3>Cargar desde archivo o texto</h3>
          <p class="hint" style="margin:6px 0 12px">Sube un Excel (.xlsx), CSV o Word (.docx), o pega el texto. El sistema intentará detectar los proyectos, completar lo que pueda y señalar lo que falte.</p>
          <div class="field"><label for="import-archivo">Archivo</label><input id="import-archivo" type="file" accept=".xlsx,.xlsm,.csv,.tsv,.txt,.docx"></div>
          <div class="field"><label for="import-texto">O pega aquí la información</label>
            <textarea id="import-texto" rows="9" placeholder="Ejemplo:
Nombre | Línea | Año | Tipo | Financiador | Dueño | Territorio | Resumen
Proyecto A | Capex Proyectos | 2026 | Proyecto | BID | Ana Pérez | Santo Domingo | Resumen breve"></textarea>
          </div>
          <div class="registro-actions">
            <button class="btn btn-ghost" id="analizar-archivo">Analizar archivo o texto</button>
            <button class="btn" id="guardar-archivo">Registrar proyectos detectados</button>
            <a class="btn btn-ghost" id="descargar-plantilla" href="/api/plantilla/proyectos">Descargar plantilla</a>
          </div>
          <p class="hint" style="margin-top:10px">Consejo: si el archivo trae columnas como “Nombre del proyecto”, “Línea”, “Financiador”, “Dueño de datos” o “Resumen”, la detección será más precisa. Puedes usar la plantilla para llenar los datos.</p>`;
        $("#analizar-archivo").addEventListener("click", analizarArchivo);
        $("#guardar-archivo").addEventListener("click", guardarDetectados);
      } else if (state.registro.modo === "lote") {
        cont.innerHTML = `
          <h3>Carga masiva</h3>
          <p class="hint" style="margin:6px 0 12px">Una línea por proyecto. Formato: <code>Nombre | Línea | Año | Tipo | Financiador | Dueño | Territorio | Resumen</code>. La línea puede ser Capex Proyectos, EduCapex o Capex Eventos.</p>
          <div class="field"><label for="lote-texto">Proyectos</label>
            <textarea id="lote-texto" rows="10" placeholder="Ejemplo de Innovación | Capex Proyectos | 2026 | Proyecto | BID | Ana Pérez | Santo Domingo | Resumen breve"></textarea>
          </div>
          <div class="field"><label for="lote-csv">O pega CSV (con encabezados nombre,linea,anio_inicio,tipo,financiador,dueno,territorio,resumen)</label>
            <textarea id="lote-csv" rows="6" placeholder="nombre,linea,anio_inicio,tipo,financiador,dueno,territorio,resumen"></textarea>
          </div>
          <div class="registro-actions">
            <button class="btn btn-ghost" id="cargar-ejemplo-lote">Cargar ejemplo</button>
            <button class="btn btn-ghost" id="preview-lote">Previsualizar lote</button>
            <button class="btn" id="guardar-lote">Registrar lote</button>
          </div>`;
        $("#cargar-ejemplo-lote").addEventListener("click", () => {
          $("#lote-texto").value = "Proyecto de ejemplo A | Capex Proyectos | 2026 | Proyecto | Financiador por definir | Dueño por definir | Santo Domingo | Resumen pendiente\nProyecto de ejemplo B | EduCapex | 2026 | Formación | Financiador por definir | Dueño por definir | Santiago | Resumen pendiente";
        });
        $("#preview-lote").addEventListener("click", () => previsualizarRegistro(leerLote()));
        $("#guardar-lote").addEventListener("click", () => guardarLote(leerLote()));
      } else {
        cont.innerHTML = `
          <h3>Nuevo proyecto</h3>
          <p class="hint" style="margin:6px 0 12px">El sistema asignará el código automáticamente y creará la ficha con los 22 campos en «Sin dato».</p>
          <div class="field"><label for="rp-nombre">Nombre del proyecto</label><input id="rp-nombre" placeholder="Nombre completo"></div>
          <div class="two-col">
            <div class="field"><label for="rp-linea">Línea</label>
              <select id="rp-linea"><option>Capex Proyectos</option><option>EduCapex</option><option>Capex Eventos</option></select>
            </div>
            <div class="field"><label for="rp-anio">Año de inicio</label><input id="rp-anio" type="number" value="${new Date().getFullYear()}"></div>
          </div>
          <div class="two-col">
            <div class="field"><label for="rp-tipo">Tipo</label><input id="rp-tipo" placeholder="Proyecto, Formación, Evento…"></div>
            <div class="field"><label for="rp-financiador">Financiador / patrocinador</label><input id="rp-financiador" placeholder="Obligatorio para Capex"></div>
          </div>
          <div class="two-col">
            <div class="field"><label for="rp-dueno">Dueño de datos</label><input id="rp-dueno" placeholder="Quién responde por la información"></div>
            <div class="field"><label for="rp-territorio">Territorio / sede</label><input id="rp-territorio"></div>
          </div>
          <div class="field"><label for="rp-resumen">Resumen inicial</label><textarea id="rp-resumen" rows="3" placeholder="Qué busca el proyecto y cuál es su alcance inicial"></textarea></div>
          <div class="registro-actions">
            <button class="btn btn-ghost" id="preview-uno">Previsualizar</button>
            <button class="btn" id="guardar-uno">Registrar proyecto</button>
          </div>`;
        $("#preview-uno").addEventListener("click", () => previsualizarRegistro([leerUno()]));
        $("#guardar-uno").addEventListener("click", () => guardarUno(leerUno()));
      }
    };

    const leerUno = () => ({
      nombre: $("#rp-nombre").value, linea: $("#rp-linea").value, anio_inicio: $("#rp-anio").value,
      tipo: $("#rp-tipo").value, financiador: $("#rp-financiador").value, dueno: $("#rp-dueno").value,
      territorio: $("#rp-territorio").value, resumen: $("#rp-resumen").value,
    });

    const parseCSVLine = (line) => {
      const out = []; let cur = ""; let q = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
        else if (c === '"') q = true;
        else if (c === ",") { out.push(cur.trim()); cur = ""; }
        else cur += c;
      }
      out.push(cur.trim());
      return out;
    };

    const leerLote = () => {
      const csv = $("#lote-csv").value.trim();
      if (csv) {
        const lines = csv.split(/\r?\n/).filter((l) => l.trim());
        const headers = parseCSVLine(lines[0]).map((h) => h.toLowerCase().trim());
        return lines.slice(1).map((line) => {
          const cols = parseCSVLine(line);
          const obj = {};
          headers.forEach((h, i) => { obj[h] = cols[i] || ""; });
          return {
            nombre: obj.nombre || obj.nombre_del_proyecto || obj.proyecto || "",
            linea: obj.linea || "Capex Proyectos",
            anio_inicio: obj.anio_inicio || obj.anio || new Date().getFullYear(),
            tipo: obj.tipo || obj.tipo_de_proyecto || "Proyecto",
            financiador: obj.financiador || obj.financiador_o_patrocinador || "",
            dueno: obj.dueno || obj.preguntar_a_dueno_de_datos || "",
            territorio: obj.territorio || obj.territorio_o_sede || "",
            resumen: obj.resumen || obj.resumen_al_corte || "",
          };
        }).filter((p) => p.nombre);
      }
      return $("#lote-texto").value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
        const [nombre, linea, anio_inicio, tipo, financiador, dueno, territorio, ...rest] = line.split("|").map((x) => x.trim());
        return { nombre: nombre || "", linea: linea || "Capex Proyectos", anio_inicio: anio_inicio || new Date().getFullYear(), tipo: tipo || "Proyecto", financiador: financiador || "", dueno: dueno || "", territorio: territorio || "", resumen: rest.join(" | ") };
      });
    };

    const pintarPreview = (r) => {
      state.registro.preview = r;
      const formato = r.formato ? ` · ${esc(r.formato.toUpperCase())}` : "";
      $("#prev-cuenta").textContent = `${r.total} fila(s) · ${r.conAvisos || 0} con avisos · ${r.conPreguntas || 0} con preguntas${formato}`;
      const preguntas = (r.preguntas || []).slice(0, 12);
      $("#registro-preview-body").innerHTML = `
        ${r.total ? `<p class="hint" style="margin-bottom:10px">Se detectaron <strong>${r.total}</strong> proyecto(s). Revisa nombres, línea, financiador y dueño antes de guardarlos.</p>` : ""}
        ${preguntas.length ? `<div class="import-preguntas"><strong>Antes de guardar, confirma esto</strong><p class="hint" style="margin:6px 0 8px">El sistema detectó datos faltantes o ambiguos. Puedes completar los campos después en la ficha, pero es mejor confirmarlos ahora.</p><ul>${preguntas.map((p) => `<li><span class="mono">${esc(p.proyecto)}</span>: ${esc(p.pregunta)}</li>`).join("")}</ul></div>` : (r.total ? `<div class="import-ok"><span class="chip chip-ok">Sin preguntas pendientes</span> <span class="hint">Los datos mínimos se ven completos. Revisa la tabla antes de guardar.</span></div>` : "")}
        <div class="tabla-wrap"><table>
          <thead><tr><th>#</th><th>Proyecto detectado</th><th>Código previsto</th><th>Línea</th><th>Financiador</th><th>Dueño</th><th>Revisión</th></tr></thead>
          <tbody>${(r.filas || []).map((f) => `<tr>
            <td class="mono">${f.fila}</td>
            <td><strong>${esc(f.nombre || "Sin nombre")}</strong><div class="sub">${esc(f.resumen || "")}</div></td>
            <td class="mono">${esc(f.codigoPrevisto || "—")}</td>
            <td>${esc(f.linea || "")}</td>
            <td>${esc(f.financiador || "Sin dato")}</td>
            <td>${esc(f.dueno || "Sin dato")}</td>
            <td>${(f.avisos || []).length ? `<span class="chip chip-warn">${f.avisos.length} aviso(s)</span><div class="sub">${esc(f.avisos.join(" "))}</div>` : `<span class="chip chip-ok">Listo</span>`}${(f.preguntas || []).length ? `<div class="sub" style="margin-top:6px"><strong>Preguntar:</strong> ${esc(f.preguntas.join(" "))}</div>` : ""}</td>
          </tr>`).join("") || `<tr><td colspan="7"><div class="cargando">No se detectaron proyectos. Prueba con columnas claras o una fila por proyecto.</div></td></tr>`}</tbody>
        </table></div>
        <p class="hint" style="margin-top:10px">La previsualización no guarda nada. Revisa avisos y preguntas antes de confirmar.</p>`;
    };

    const previsualizarRegistro = async (proyectos) => {
      const body = $("#registro-preview-body");
      body.innerHTML = `<div class="cargando">Revisando datos…</div>`;
      try {
        const r = await api("/api/proyectos/preview", { method: "POST", body: JSON.stringify({ proyectos }) });
        pintarPreview(r);
      } catch (err) { body.innerHTML = `<div class="vacio">${esc(err.message)}</div>`; }
    };

    const analizarArchivo = async () => {
      const file = $("#import-archivo").files?.[0];
      const texto = $("#import-texto").value.trim();
      if (!file && !texto) return toast("Sube un archivo o pega texto para analizar.", "bad");
      const body = $("#registro-preview-body");
      body.innerHTML = `<div class="cargando">Analizando archivo…</div>`;
      try {
        let payload = { texto, nombre: file?.name || "texto pegado" };
        if (file) {
          const base64 = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
            reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
            reader.readAsDataURL(file);
          });
          payload.contenidoBase64 = base64;
          payload.nombre = file.name;
        }
        const r = await api("/api/proyectos/importar-preview", { method: "POST", body: JSON.stringify(payload) });
        pintarPreview(r);
        if (!r.total) toast("No se detectaron proyectos. Revisa el formato o pega una lista.", "bad");
      } catch (err) { body.innerHTML = `<div class="vacio">${esc(err.message)}</div>`; }
    };

    const guardarDetectados = async () => {
      const filas = state.registro.preview?.filas || [];
      if (!filas.length) return toast("Primero analiza el archivo o texto.", "bad");
      const proyectos = filas.map((f) => ({ nombre: f.nombre, linea: f.linea, anio_inicio: f.anio_inicio, tipo: f.tipo, financiador: f.financiador, dueno: f.dueno, territorio: f.territorio, resumen: f.resumen }));
      await guardarLote(proyectos);
    };

    const guardarUno = async (proyecto) => {
      try {
        const r = await api("/api/proyectos", { method: "POST", body: JSON.stringify(proyecto) });
        toast(`Proyecto creado: ${r.codigo}`, "ok");
        const proyectos = await api("/api/proyectos");
        state.proyectosMap = Object.fromEntries((proyectos.proyectos || []).map((x) => [x.codigo, x.nombre]));
        location.hash = "#/ficha/" + encodeURIComponent(r.codigo);
      } catch (err) { denial(err); }
    };

    const guardarLote = async (proyectos) => {
      if (!proyectos.length) return toast("No hay proyectos para registrar.", "bad");
      const aviso = state.registro.preview?.conAvisos ? ` Hay ${state.registro.preview.conAvisos} fila(s) con avisos.` : "";
      if (!window.confirm(`¿Registrar ${proyectos.length} proyecto(s)?${aviso} Se crearán con ficha base en “Sin dato”.`)) return;
      try {
        const r = await api("/api/proyectos/lote", { method: "POST", body: JSON.stringify({ proyectos }) });
        toast(`${r.total} proyecto(s) registrados`, "ok");
        const p = await api("/api/proyectos");
        state.proyectosMap = Object.fromEntries((p.proyectos || []).map((x) => [x.codigo, x.nombre]));
        location.hash = "#/cartera";
      } catch (err) { denial(err); }
    };

    $("#modo-uno").addEventListener("click", () => { state.registro.modo = "uno"; renderRegistrar(); });
    $("#modo-lote").addEventListener("click", () => { state.registro.modo = "lote"; renderRegistrar(); });
    $("#modo-archivo").addEventListener("click", () => { state.registro.modo = "archivo"; renderRegistrar(); });
    renderForm();
  }

  function modalEditarProyecto(p) {
    openModal(`
      <header><h3>Editar proyecto</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
      <div class="body">
        <p class="hint" style="margin-bottom:12px">${esc(etiquetaProyecto(p.codigo_del_proyecto, p.nombre_del_proyecto))}. Los cambios quedan en auditoría.</p>
        <div class="two-col">
          <div class="field"><label for="ep-nombre">Nombre</label><input id="ep-nombre" value="${esc(p.nombre_del_proyecto || "")}"></div>
          <div class="field"><label for="ep-linea">Línea</label>
            <select id="ep-linea"><option ${p.linea==="Capex Proyectos"?"selected":""}>Capex Proyectos</option><option ${p.linea==="EduCapex"?"selected":""}>EduCapex</option><option ${p.linea==="Capex Eventos"?"selected":""}>Capex Eventos</option></select>
          </div>
        </div>
        <div class="two-col">
          <div class="field"><label for="ep-estado">Estado</label><input id="ep-estado" value="${esc(p.estado || "")}"></div>
          <div class="field"><label for="ep-tipo">Tipo</label><input id="ep-tipo" value="${esc(p.tipo_de_proyecto || "")}"></div>
        </div>
        <div class="two-col">
          <div class="field"><label for="ep-inicio">Fecha de inicio</label><input id="ep-inicio" value="${esc(p.fecha_de_inicio || "")}"></div>
          <div class="field"><label for="ep-cierre">Fecha de cierre</label><input id="ep-cierre" value="${esc(p.fecha_de_cierre || "")}"></div>
        </div>
        <div class="two-col">
          <div class="field"><label for="ep-financiador">Financiador / patrocinador</label><input id="ep-financiador" value="${esc(p.financiador_o_patrocinador || "")}"></div>
          <div class="field"><label for="ep-dueno">Dueño de datos</label><input id="ep-dueno" value="${esc(p.preguntar_a_dueno_de_datos || "")}"></div>
        </div>
        <div class="field"><label for="ep-responsable">Responsable en Capex</label><input id="ep-responsable" value="${esc(p.responsable_en_capex || "")}"></div>
        <div class="field"><label for="ep-resumen">Resumen</label><textarea id="ep-resumen" rows="3">${esc(p.resumen_al_corte || "")}</textarea></div>
      </div>
      <footer><button class="btn btn-ghost" data-close>Cancelar</button><button class="btn" id="guardar-proyecto">Guardar cambios</button></footer>`);
    $("#guardar-proyecto").addEventListener("click", async () => {
      const body = {
        nombre_del_proyecto: $("#ep-nombre").value, linea: $("#ep-linea").value, estado: $("#ep-estado").value,
        tipo_de_proyecto: $("#ep-tipo").value, fecha_de_inicio: $("#ep-inicio").value, fecha_de_cierre: $("#ep-cierre").value,
        financiador_o_patrocinador: $("#ep-financiador").value, preguntar_a_dueno_de_datos: $("#ep-dueno").value,
        responsable_en_capex: $("#ep-responsable").value, resumen_al_corte: $("#ep-resumen").value,
      };
      try {
        await api("/api/proyectos/" + encodeURIComponent(p.codigo_del_proyecto), { method: "PATCH", body: JSON.stringify(body) });
        closeModal();
        toast("Proyecto actualizado", "ok");
        const proyectos = await api("/api/proyectos");
        state.proyectosMap = Object.fromEntries((proyectos.proyectos || []).map((x) => [x.codigo, x.nombre]));
        renderFicha(p.codigo_del_proyecto);
      } catch (err) { denial(err); }
    });
  }

  function modalNuevoProyecto() {
    openModal(`
      <header><h3>Nuevo proyecto</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
      <div class="body">
        <div class="field">
          <label for="p-nombre">Nombre del proyecto</label>
          <input id="p-nombre" placeholder="Nombre oficial, como en la propuesta">
        </div>
        <div class="two-col">
          <div class="field">
            <label for="p-linea">Línea</label>
            <select id="p-linea">
              <option>Capex Proyectos</option><option>EduCapex</option><option>Capex Eventos</option>
            </select>
          </div>
          <div class="field">
            <label for="p-anio">Año de inicio</label>
            <input id="p-anio" type="number" value="${new Date().getFullYear()}" min="2000" max="2100">
          </div>
        </div>
        <div class="two-col">
          <div class="field">
            <label for="p-fin">Financiador</label>
            <input id="p-fin" placeholder="CZFS, INFOTEP, MICM…">
          </div>
          <div class="field">
            <label for="p-dueno">Dueño de datos</label>
            <input id="p-dueno" placeholder="Persona y cargo">
          </div>
        </div>
        <div class="field">
          <label for="p-resumen">Resumen</label>
          <textarea id="p-resumen" rows="2" placeholder="Qué es y para qué"></textarea>
        </div>
        <p class="hint">El código se genera solo con el año de inicio (LÍNEA-AAAA-NNN). La ficha nace con los 22 campos en «Sin dato».</p>
      </div>
      <footer>
        <button class="btn btn-ghost btn-sm" data-close>Cancelar</button>
        <button class="btn btn-sm" id="p-guardar">Crear proyecto</button>
      </footer>`);

    $("#p-guardar").addEventListener("click", async () => {
      try {
        const r = await api("/api/proyectos", {
          method: "POST",
          body: JSON.stringify({
            nombre: $("#p-nombre").value,
            linea: $("#p-linea").value,
            anio_inicio: Number($("#p-anio").value),
            financiador: $("#p-fin").value,
            dueno: $("#p-dueno").value,
            resumen: $("#p-resumen").value,
          }),
        });
        closeModal();
        toast(`Proyecto creado: ${r.codigo}`, "ok");
        location.hash = "#/ficha/" + encodeURIComponent(r.codigo);
      } catch (err) { denial(err); }
    });
  }

  function modalNuevoUsuario() {
    openModal(`
      <header><h3>Nuevo usuario</h3><button class="x" data-close aria-label="Cerrar">×</button></header>
      <div class="body">
        <div class="field">
          <label for="u-nombre">Nombre</label>
          <input id="u-nombre" placeholder="Nombre y apellido">
        </div>
        <div class="field">
          <label for="u-email">Correo</label>
          <input id="u-email" type="email" placeholder="nombre@capex.do">
        </div>
        <div class="two-col">
          <div class="field">
            <label for="u-rol">Rol</label>
            <select id="u-rol">
              <option>Editor</option><option>Registrador</option><option>Solo lectura</option><option>Administrador</option>
            </select>
          </div>
          <div class="field">
            <label for="u-pass">Contraseña</label>
            <input id="u-pass" type="password" placeholder="Mínimo 8 caracteres">
          </div>
        </div>
      </div>
      <footer>
        <button class="btn btn-ghost btn-sm" data-close>Cancelar</button>
        <button class="btn btn-sm" id="u-guardar">Crear usuario</button>
      </footer>`);

    $("#u-guardar").addEventListener("click", async () => {
      try {
        await api("/api/usuarios", {
          method: "POST",
          body: JSON.stringify({
            nombre: $("#u-nombre").value,
            email: $("#u-email").value,
            rol: $("#u-rol").value,
            password: $("#u-pass").value,
          }),
        });
        closeModal();
        toast("Usuario creado", "ok");
        renderUsuarios();
      } catch (err) { denial(err); }
    });
  }

  boot();
})();
