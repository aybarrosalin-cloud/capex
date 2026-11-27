# Capex · Data y Trazabilidad

Plataforma visual de control, análisis y trazabilidad de los proyectos de FUNCAPEX. El mapa de
linaje es el elemento principal: conecta fuentes, captura, ficha, proyecto, validación,
indicadores y destino en un solo recorrido explorable. Cada proyecto tiene una ficha operativa de
22 campos, el Diccionario v1 del entregable define 27 campos, cada dato lleva su fuente y su nivel
de confianza, y todo cambio queda en auditoría. El panel de decisiones convierte el entregable en
apoyo para la gestión diaria: qué repetir, escalar, financiar y decidir esta semana.

Demo ejecutable, con base de datos real en Neon/PostgreSQL, login y cuatro roles. Interfaz inspirada en BI/Data
Analytics: menú lateral, panel principal, filtros interactivos, tablas, KPI, ventanas de detalle
y navegación entre secciones. Gráficos y mapa hechos con SVG y CSS propios, sin librerías externas.

---

## Cómo abrirlo

1. Doble clic en **`INICIAR.bat`**.
2. Se abre el navegador en <http://127.0.0.1:3000>.
3. Entra con una de las cuentas de prueba.

La primera vez instala las dependencias solo (necesita Node.js 22 o superior).
La base ya está creada en **Neon/PostgreSQL** y la conexión vive en el archivo `.env` de la
carpeta del proyecto. Si aún no existe el esquema, créalo con `npm run db:migrate`.

Si prefieres la terminal:

```bash
npm install
npm start
```

---

## Cuentas de prueba

Clave para todas: **`Capex2026!`**

| Correo | Rol | Puede |
|---|---|---|
| `admin@capex.do` | Administrador | Todo: editar, verificar, crear proyectos, usuarios y ver auditoría |
| `editor@capex.do` | Editor | Editar y marcar datos como **Verificado**, crear proyectos, resolver hallazgos |
| `registrador@capex.do` | Registrador | Registrar y editar datos, **no** puede marcar «Verificado» |
| `lectura@capex.do` | Solo lectura | Ver todo, no cambiar nada |

El rol se hace cumplir **en el servidor**, no solo en la pantalla: si un Registrador intenta
marcar un dato como «Verificado», la API responde `403` con el mensaje exacto
**«Tu rol no puede hacer esto»**.

---

## Qué trae el demo

El menú lateral se organiza en **Explorar**, **Análisis** y **Sistema**. El selector superior de
línea muestra «Capex Proyectos» como línea activa; las líneas futuras aparecen desactivadas.

- **Inicio**: hero centrado en el linaje, mini mapa interactivo, KPIs y lectura rápida con
  confianza de la ficha, proyectos con menor cobertura, vacíos por prioridad y fuentes.
- **Trazabilidad**: mapa de linaje con nodos por fuente, dato, responsable, proyecto, validación,
  indicador y destino; líneas con flecha, colores por etapa, filtros por proyecto, responsable,
  categoría y estado, panel de detalle al seleccionar un nodo y resaltado de la ruta
  origen → destino. Incluye zoom y búsqueda dentro del grafo.
- **Cartera**: 17 proyectos con búsqueda, barra de cobertura, distribución por tramos, estados y
  composición de la ficha.
- **Fuentes**: confiabilidad y formatos normalizados, tabla de documentos con ruta original y
  botón para ver cada fuente en el mapa.
- **Ficha del proyecto**: los 22 campos F01–F22 más las 5 columnas auxiliares A01–A05, con fuente,
  confianza (Verificado / Estimado / Sin dato), edición en línea, dona de confianza, avance por
  responsable y mapa visual de los 22 campos.
- **Datos, vacíos, discrepancias e historial** por proyecto.
- **Indicadores**: fórmula, línea base, meta 2027, dueño, estado de cálculo y prioridad.
- **Calidad** (antes Validación): vacíos y discrepancias con cierre y gráficos por prioridad,
  proyecto y fuente.
- **Reportes** (antes Informes): tablero con donas, barras apiladas, mapa de calor 17 × 22,
  evolución histórica, comparación entre períodos, brechas, responsables, fuentes y componentes;
  selector para elegir proyecto, período, secciones y formato de salida.
- **Decisiones estratégicas**: pendientes con dueño y fecha, gestiones de la semana, qué repetir
  (Academia–Empresa), escalar (Futuros Empresarios) e invertir con aliados (Cometas de Esperanza),
  indicadores en lenguaje sencillo y lo ya decidido. La matriz de cobertura contra verificación
  sigue disponible dentro de **Reportes → Calidad** como apoyo a la calidad de datos.
- **Interpretar** (`#/interpretar`): cinco formas guiadas de leer la misma información, pensadas
  para responder una pregunta cada una y terminar en una acción concreta. No sustituye al mapa de
  linaje ni a Reportes: los complementa con lecturas más sencillas y accionables.
- **Seguimiento**: historial de modificaciones con usuario responsable, fecha y hora, fuente
  original, estado de validación y recorrido completo de cada registro. El historial de
  modificaciones solo se muestra a Administrador y Editor.
- **Asistente**: preguntas en español sobre proyectos, cobertura, vacíos, discrepancias,
  indicadores, fuentes, financiadores y menores. Responde con la fuente y respeta el rol.
- **Diccionario v1**: 27 campos F01–F27 del Excel adjunto, con 14 columnas (definición, valores,
  obligatoriedad, fuente, responsable, sensibilidad, equivalente en Business Central, ejemplo,
  estado, cambio y motivo), filtros y detalle en una ventana. F01–F22 son la ficha base operativa;
  F23–F27 son la ampliación del entregable.
- **Usuarios y roles**: alta, cambio de rol y activación/desactivación (solo Administrador).
- **Auditoría**: quién hizo qué, sobre qué y cuándo.

El color nunca es lo único que dice algo: cada estado lleva también su palabra (Verificado,
Estimado, Sin dato). No se mencionan tandas ni avance del piloto en la interfaz.

### Reglas que la aplicación respeta

- Un campo nunca queda en blanco: se marca **Sin dato** y se dice a quién preguntar.
- El código de la etapa es `INICIO_nombre_año` con el año de inicio (por ejemplo `PRY_EduEmp_2025`)
  y los componentes se escriben con `_abreviatura`. El formato anterior `LÍNEA-AÑO-NNN`
  (`PRY-2019-001`) queda como código histórico de la base operativa, sin cambiarlo.
- Los proyectos nuevos nacen con los 22 campos base en «Sin dato». El Diccionario v1 añade F23–F27
  para la descripción del entregable.
- Los menores de edad solo se registran como totales, nunca con datos personales (Ley 172-13).
- Todo monto de capex lleva su financiador.
- Nada se borra: la auditoría es solo de lectura.

---

## Estructura

```
capex-trazabilidad/
├─ .env                   Conexión a Neon/PostgreSQL (no subir a control de versiones)
├─ INICIAR.bat            Arranca todo y abre el navegador
├─ server.js              API Express + reglas de permisos
├─ src/
│  ├─ env.js              Lector ligero de .env
│  ├─ pg-sync.mjs         Adaptador PostgreSQL con API síncrona para la app
│  ├─ pg-worker.mjs       Worker con el Pool y las consultas a Neon
│  ├─ db.js               Esquema, carga inicial y usuarios demo sobre Neon
│  ├─ auth.js             Sesiones, roles y matriz de permisos
│  ├─ entregable.js       Lee el entregable congelado: Diccionario v1, indicadores y decisiones
│  ├─ informes.js         Agregados, evolución y datos filtrables para Excel/PowerPoint
│  ├─ trazabilidad.js     Grafo de linaje e historial de recorrido
│  └─ agente.js           Motor de preguntas y contexto para agentes de IA
├─ scripts/
│  ├─ congelar_entregable.py  Copia el Excel adjunto a data/seed/entregable-v3.json
│  ├─ exportar_excel.py   Genera el .xlsx con hojas según lo elegido
│  └─ exportar_pptx.py    Genera el .pptx con diapositivas según lo elegido
├─ public/
│  ├─ login.html          Login en dos pasos
│  ├─ index.html          Shell BI: menú lateral, selector de línea, buscador y asistente
│  ├─ css/app.css         Tokens del Registro Maestro, gráficos, linaje y responsive
│  └─ js/app.js           Vistas, mapa interactivo, lecturas guiadas, seguimiento y exportador
└─ data/
   └─ seed/               CSV de origen (proyectos, fichas, datos, fuentes…) y entregable-v3.json
```

---

## Base de datos

La aplicación usa **PostgreSQL alojado en Neon**. La cadena de conexión está en `.env` como
`DATABASE_URL`; el sistema también acepta las variables `PGHOST`, `PGDATABASE`, `PGUSER`,
`PGPASSWORD` y `PGSSLMODE`. El driver es `pg` y la conexión siempre va por TLS.

No hay archivo `capex.db` ni servidor local: los datos, las sesiones y la auditoría viven en la
base `capex` de Neon. El código mantiene la API `db.prepare(...).get/all/run`, así que no fue
necesario reescribir las consultas: `src/pg-sync.mjs` las envía a un worker que usa `pg` y
devuelve los resultados al hilo principal.

Tablas: `proyectos`, `campos_ficha`, `datos`, `fuentes`, `vacios`, `discrepancias`,
`indicadores`, `diccionario`, `auxiliares`, `usuarios`, `sesiones`, `auditoria`.

### Crear o recrear el esquema y cargar los datos

```bash
npm run db:migrate
```

Ese comando crea las tablas si no existen, borra el contenido de las tablas de datos y lo vuelve
a cargar desde `data/seed/`. Los usuarios demo se crean solo si la tabla `usuarios` está vacía,
así que una recarga no sobrescribe cambios de roles o contraseñas ya existentes.

`npm run seed` queda como alias del mismo comando.

### Cambiar de proyecto o de credenciales de Neon

1. Edita `DATABASE_URL` en `.env` con la nueva cadena de conexión.
2. Ejecuta `npm run db:migrate`.
3. Reinicia `INICIAR.bat` o `npm start`.

No compartas `.env`: ya está excluido en `.gitignore`.

---

## Qué hay que instalar

### Para la base de datos: Node y conexión a Neon

No hay que instalar PostgreSQL ni Docker en la computadora: Neon es el servidor remoto.
Solo se necesita **Node.js 22+**, el paquete `pg` (ya incluido en `npm install`) y el archivo
`.env` con la cadena de conexión. La aplicación verifica la conexión al arrancar y avisa si
falta la configuración.

Para inspeccionar la base a mano puedes usar el SQL Editor del panel de Neon o cualquier
cliente PostgreSQL con SSL, por ejemplo DBeaver o psql.

### Para exportar Excel y PowerPoint

Las descargas se generan en el servidor con **Python 3**. Hacen falta dos librerías:

```bash
python -m pip install openpyxl python-pptx
```

- `openpyxl` genera el archivo de Excel (.xlsx) con gráficos nativos.
- `python-pptx` genera la presentación (.pptx) con gráficos y tablas editables.

Si Python no está en el `PATH`, se puede indicar la ruta al arrancar:

```bash
set PYTHON=C:\ruta\a\python.exe
npm start
```

Sin Python, el resto del sistema funciona igual; solo las dos descargas de Informes
devuelven un aviso de que no se pudo generar el archivo.

---

## Análisis, trazabilidad y exportaciones

### Mapa de linaje

`GET /api/trazabilidad` deriva el grafo directamente de las tablas existentes: `fuentes`, `datos`,
`campos_ficha`, `proyectos`, `diccionario`, `indicadores`, `auditoria`, `vacios` y
`discrepancias`. No inventa nodos ni relaciones. Cada nodo expone origen, responsable, proyecto,
estado, fecha de actualización, destino, transformación y detalle. Los filtros aceptan
`proyecto`, `responsable`, `categoria`, `estado` y `q`.

`GET /api/seguimiento` reconstruye el historial del recorrido: modificaciones de auditoría,
estado de cada campo de la ficha, datos capturados, vacíos y discrepancias, con usuario,
fecha, fuente original y validación. Las modificaciones de auditoría se ocultan para roles sin
permiso `ver_auditoria`.

### Panel de decisiones estratégicas

La sección **Decisiones** (`#/decisiones`) apoya la gestión diaria con información fácil de usar,
no con un ranking de datos. Toma el entregable congelado en `data/seed/entregable-v3.json` y lo
convierte en preguntas concretas:

- **Lo que hay que decidir ya**: 3 pendientes (dividir «Tipo de proyecto», fecha de salida en vivo
  de Business Central y ubicación del BootCamp Tecnológico), cada una con responsable, fecha y
  motivo. El detalle se abre en una ventana.
- **Qué hacer esta semana**: 5 gestiones, incluidas pedir la inversión ejecutada por financiador y
  fijar la meta propia de Futuros Empresarios.
- **Repetir, escalar e invertir**: Academia–Empresa (225 estudiantes en visitas, 7 pasantes COOP,
  3 contratados), Futuros Empresarios (1,959 graduandos acumulados, 3 financiadores) y Cometas de
  Esperanza (16 aulas, RD$115 M del MINERD; falta confirmar el aporte de FUNCAPEX).
- **Indicadores en lenguaje sencillo**: 16 indicadores del entregable, 11 aprobados, con la
  explicación «de qué trata» y «para qué sirve» que viene en el Excel.
- **Ya quedó decidido**: las 8 decisiones cerradas, para no volver a preguntar lo mismo.

Las cifras de este panel vienen del entregable; los conteos de cartera (proyectos recurrentes,
dueños de datos, inversión ejecutada sin dato) vienen de la base operativa y se identifican como
tales. No se mezclan en una sola métrica.

La matriz de cobertura contra verificación se conserva como **calidadDecisiones** dentro de
**Reportes → Calidad**. Esa matriz apoya la calidad de la ficha; ya no es el centro del panel de
decisiones. `GET /api/informes` devuelve ambos bloques: `estrategia` y `calidadDecisiones`.

### Interpretar datos

La sección **Interpretar** (`#/interpretar`) convierte los agregados de `/api/informes` en cinco
lecturas interactivas. Cada pestaña explica **qué dice**, **por qué importa** y **qué se puede hacer**;
los puntajes son cálculos transparentes y no cambian los datos originales.

| Lectura | Pregunta que responde | Controles e insumos |
|---|---|---|
| **Resumen en 1 minuto** | ¿Qué me llevo de los números de hoy? | 4 KPI y 6 hallazgos con origen identificado, acción y enlace a la sección correspondiente. |
| **Semáforo por proyecto** | ¿Dónde conviene intervenir primero? | 17 proyectos con puntaje transparente (50 % cobertura + 30 % verificación + 20 % brechas), orden por salud/cobertura/brechas y filtro por color. El enlace abre la ficha del proyecto. |
| **Pareto de brechas** | ¿Qué pocos frentes concentran el problema? | Campos o responsables con más faltantes, porcentaje acumulado y urgencia de los vacíos abiertos según la prioridad del levantamiento original. |
| **Dependencia de fuentes** | ¿Qué se afecta si falta una evidencia? | Fuentes compartidas declaradas en la columna «Proyectos», confianza y formatos; destaca las fuentes con 5 o más proyectos que aún no son de confianza alta. |
| **Evolución contada** | ¿Cómo se llegó hasta aquí? | Línea año por año con el período declarado, salto más grande, fuentes y verificación por año, y comparación del último período con el anterior. Los datos sin período se cuentan aparte. |

La guía de colores es la misma de toda la aplicación: verde para **Verificado**, ámbar para
**Estimado**, gris para **Sin dato** y rojo para **Brecha**. Los hallazgos del resumen distinguen
cuando la cifra viene de la base operativa, del entregable congelado o de ambos; por eso no se
suman cifras de origen distinto en una sola métrica.

La sección comparte el estado de la navegación y no necesita otro endpoint: usa el mismo
`GET /api/informes` que Reportes, con los permisos y el corte de datos del usuario.

### Reportes

En **Reportes** hay un tablero con donas de confianza, distribución y estado de la cartera,
barras apiladas por proyecto, mapa de calor 17 × 22, evolución histórica según el período
declarado y comparación entre los dos últimos años con datos.

El panel «Elige de qué será el informe» permite escoger:

- **Proyecto**: toda la cartera o uno en concreto.
- **Período**: todos o uno de los períodos declarados en la base.
- **Secciones**: resumen, decisiones, cobertura, cartera, fuentes, calidad, indicadores, datos,
  diccionario y trazabilidad.
- **Formato**: Excel (.xlsx) o presentación (.pptx).

La vista previa muestra el alcance y el número de filas antes de descargar. Los archivos se
generan en el momento con esos parámetros y se llaman, por ejemplo,
`Informe-PRY-2019-001-2026-AAAA-MM-DD.xlsx`.

| Parámetro | Ejemplo | Uso |
|---|---|---|
| `proyecto` | `PRY-2019-001` | Filtra cartera, datos, fuentes y hallazgos |
| `periodo` | `2026` | Filtra datos y fuentes por su período declarado |
| `secciones` | `resumen,decisiones,calidad` | Define hojas del Excel y diapositivas del PowerPoint |

Endpoints:

- `GET /api/informes` — datos agregados del tablero, con `estrategia`, `calidadDecisiones` y la
  evolución histórica.
- `GET /api/diccionario` — 27 campos F01–F27 del entregable (`campos`), los 22 campos base
  (`camposBase`), auxiliares y origen.
- `GET /api/estrategia` — decisiones pendientes/decididas, gestiones de la semana, oportunidades,
  indicadores en lenguaje sencillo y huecos del entregable.
- `GET /api/informes/opciones` — proyectos, períodos y secciones disponibles.
- `GET /api/informes/vista-previa?...` — resumen del contenido elegido, sin generar el archivo.
- `GET /api/informes/excel?...` — descarga el .xlsx filtrado.
- `GET /api/informes/powerpoint?...` — descarga el .pptx filtrado.
- `GET /api/trazabilidad?...` — grafo de linaje filtrable.
- `GET /api/trazabilidad/opciones` — catálogos para los filtros del grafo.
- `GET /api/seguimiento?...` — historial del recorrido de los datos.

---

## API para agentes de IA

El sistema expone una API de solo lectura para que un agente externo (o el asistente integrado)
consulte la información. Todas las rutas piden la cookie de sesión del sistema y aplican los
permisos del rol en el servidor.

| Método | Ruta | Para qué sirve |
|---|---|---|
| `GET` | `/api/agente/contexto` | Contexto completo: sistema, corte, políticas, esquema, proyectos, indicadores, diccionario y endpoints. |
| `GET` | `/api/agente/esquema` | Tablas, columnas, políticas de datos y lista de endpoints. |
| `GET` | `/api/agente/buscar?q=texto` | Búsqueda en proyectos, datos, fuentes, vacíos, discrepancias, indicadores y campos de ficha. |
| `GET` | `/api/agente/proyecto/:codigo` | Expediente completo de un proyecto (ficha, cobertura, vacíos y discrepancias). |
| `POST` | `/api/agente/preguntar` | Pregunta libre en español. Cuerpo: `{"pregunta":"¿Qué falta en PRY-2019-001?"}`. Usa Gemini sobre la cartera completa si está configurado; solo responde el ERP. |
| `GET` | `/api/agente/estado` | Modelo gratuito, contexto de cartera completa y alcance ERP, sin exponer la clave. |

Ejemplo con la sesión iniciada:

```bash
curl -c cookies.txt -H "Content-Type: application/json" \
  -d "{\"email\":\"admin@capex.do\",\"password\":\"Capex2026!\"}" \
  http://127.0.0.1:3000/api/login

curl -b cookies.txt http://127.0.0.1:3000/api/agente/contexto

curl -b cookies.txt -H "Content-Type: application/json" \
  -d "{\"pregunta\":\"¿Cuál es la cobertura de la ficha?\"}" \
  http://127.0.0.1:3000/api/agente/preguntar
```

El asistente integrado usa esas mismas rutas, así que lo que responde en pantalla es lo mismo
que obtendría un agente externo.

### Gemini como agente de IA (capa gratuita)

El asistente usa Gemini para redactar las respuestas en lenguaje más natural. El modelo por defecto
es `gemini-3.5-flash-lite`, disponible en la capa gratuita de la API. Los datos y los permisos
siguen decidiéndolos el motor local; Gemini no recibe la clave en el navegador.

Antes de llamar a Gemini, el servidor construye una instantánea completa del ERP con los 17
proyectos y sus fichas, datos, fuentes, vacíos, discrepancias, indicadores y diccionario. Esa
instantánea se filtra por rol: la auditoría solo se envía a Administrador y Editor, y el listado de
usuarios solo a Administrador. Las respuestas por rol —incluido el mensaje exacto «Tu rol no puede
hacer esto»— no se envían a Gemini.

El alcance es estricto: si la pregunta no es sobre el ERP de FUNCAPEX, se responde sin llamar a
Gemini con «Solo respondo sobre el ERP de FUNCAPEX...». Además, se rechaza cualquier salida que
introduzca cifras ausentes del contexto verificado o terminología no permitida. Si algo falla, se
usa el motor local sin interrumpir el servicio.

Para activarlo, agrega esto a `.env` (nunca al código ni al repositorio):

```bash
GEMINI_API_KEY=tu_clave_de_gemini
# Opcional. Por defecto usa el modelo gratuito gemini-3.5-flash-lite.
GEMINI_MODEL=gemini-3.5-flash-lite
```

Reinicia `npm start`. Si la clave existe, el distintivo del asistente muestra el modelo y
`/api/agente/preguntar` usa Gemini sobre la cartera completa. `GET /api/agente/estado` informa si
Gemini está activo, el modelo, el contexto y el alcance, sin exponer la clave.

---

## Notas de Neon

- El proyecto de Neon ya está dado de alta y la base se llama `capex`.
- El host configurado es el **pooler** (`-pooler.`), recomendado para conexiones desde la app.
- `sslmode=verify-full` es obligatorio; Neon no acepta conexiones sin TLS.
- Si la cadena de conexión cambia, actualiza solo `.env` y vuelve a ejecutar `npm run db:migrate`.
- La app no guarda secretos en el frontend: la conexión se usa únicamente en el servidor.

Si necesitas pasar a otro proveedor PostgreSQL, cambia `DATABASE_URL` y no hay que tocar las
pantallas: todo el acceso a datos pasa por `src/db.js`.
