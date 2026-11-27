"""Genera el Excel ejecutivo de Trazabilidad FUNCAPEX.

Uso: python scripts/exportar_excel.py datos.json salida.xlsx
"""
import json
import sys
from datetime import date

from openpyxl import Workbook
from openpyxl.chart import BarChart, DoughnutChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.formatting.rule import DataBarRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

AZUL = "0047AB"
AZUL_OSCURO = "003A8C"
CAPRI = "0E7490"
FONDO = "F5F7FC"
TEXTO = "1B2540"
GRIS = "5A6785"
LINEA = "D6E0F5"
VERDE = "1E7B4B"
AMBAR = "B26A00"
ROJO = "B3261E"

FILL_HEADER = PatternFill("solid", fgColor=AZUL)
FILL_TITLE = PatternFill("solid", fgColor=AZUL_OSCURO)
FILL_SUAVE = PatternFill("solid", fgColor=FONDO)
FILL_VERDE = PatternFill("solid", fgColor="E6F4EC")
FILL_AMBAR = PatternFill("solid", fgColor="FDF3E2")
FILL_ROJO = PatternFill("solid", fgColor="FBE9EA")

BORDE = Border(bottom=Side(style="thin", color=LINEA))
FUENTE = "Calibri"


def leer_json(ruta):
    with open(ruta, "r", encoding="utf-8") as f:
        return json.load(f)


def seleccion_activa(d, clave):
    sel = d.get("seleccion") or {}
    secciones = sel.get("secciones")
    if not isinstance(secciones, list) or not secciones:
        return True
    return clave in secciones


def subtitulo_payload(d):
    sel = d.get("seleccion") or {}
    return sel.get("descripcion") or "Corte al 21-oct-2026 · Sistema de Datos y Trazabilidad"


def titulo(ws, texto, subtitulo=None, ancho=8):
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=ancho)
    c = ws.cell(row=1, column=1, value=texto)
    c.font = Font(name=FUENTE, size=18, bold=True, color="FFFFFF")
    c.fill = FILL_TITLE
    c.alignment = Alignment(vertical="center", horizontal="left", indent=1)
    ws.row_dimensions[1].height = 40
    if subtitulo:
        ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=ancho)
        c2 = ws.cell(row=2, column=1, value=subtitulo)
        c2.font = Font(name=FUENTE, size=10, color=GRIS)
        c2.alignment = Alignment(vertical="center", horizontal="left", indent=1)
        ws.row_dimensions[2].height = 20


def encabezados(ws, fila, columnas):
    for i, nombre in enumerate(columnas, start=1):
        c = ws.cell(row=fila, column=i, value=nombre)
        c.font = Font(name=FUENTE, size=10, bold=True, color="FFFFFF")
        c.fill = FILL_HEADER
        c.alignment = Alignment(vertical="center", horizontal="left", wrap_text=True)
    ws.row_dimensions[fila].height = 26


def fila_datos(ws, fila, valores, formatos=None, colores=None):
    for i, valor in enumerate(valores, start=1):
        c = ws.cell(row=fila, column=i, value=valor)
        c.font = Font(name=FUENTE, size=10, color=TEXTO)
        c.alignment = Alignment(vertical="top", horizontal="left", wrap_text=True)
        c.border = BORDE
        if formatos and i in formatos:
            c.number_format = formatos[i]
        if colores and i in colores:
            c.fill = colores[i]


def anchos(ws, valores):
    for i, ancho in enumerate(valores, start=1):
        ws.column_dimensions[get_column_letter(i)].width = ancho


def hoja_tabla(wb, nombre, encabezado, filas, anchos_cols, formatos=None, payload=None):
    ws = wb.create_sheet(nombre)
    titulo(ws, f"Trazabilidad FUNCAPEX · {nombre}", subtitulo_payload(payload) if payload else "Corte al 21-oct-2026 · Sistema de Datos y Trazabilidad", len(encabezado))
    encabezados(ws, 4, encabezado)
    for r, valores in enumerate(filas, start=5):
        fila_datos(ws, r, valores, formatos)
    ws.freeze_panes = "A5"
    ws.auto_filter.ref = f"A4:{get_column_letter(len(encabezado))}{4 + len(filas)}"
    anchos(ws, anchos_cols)
    ws.sheet_view.showGridLines = False
    return ws


def crear_resumen(wb, d):
    ws = wb.active
    ws.title = "Resumen"
    ws.sheet_view.showGridLines = False
    titulo(ws, "Trazabilidad FUNCAPEX · Informe ejecutivo", subtitulo_payload(d), 6)

    c = d["cobertura"]
    r = d["resumen"]
    kpis = [
        ("Proyectos", r["proyectos"], "En cartera"),
        ("Cobertura de ficha", c["pctLleno"] / 100, "Campos con dato"),
        ("Verificado", c["pctVerificado"] / 100, "Campos verificados"),
        ("Sin dato", c["sinDato"], f"De {c['total']} campos"),
        ("Vacíos abiertos", r["vaciosAbiertos"], f"De {r['vacios']} registrados"),
        ("Discrepancias abiertas", r["discrepanciasAbiertas"], f"De {r['discrepancias']} detectadas"),
        ("Indicadores", r["indicadores"], f"{r['indicadoresCalculables']} calculables"),
        ("Fuentes documentales", r["fuentes"], f"{r['datos']} datos cargados"),
    ]
    fila = 4
    for nombre, valor, detalle in kpis:
        a = ws.cell(row=fila, column=1, value=nombre)
        a.font = Font(name=FUENTE, size=10, color=GRIS)
        a.fill = FILL_SUAVE
        a.border = BORDE
        b = ws.cell(row=fila, column=2, value=valor)
        b.font = Font(name=FUENTE, size=16, bold=True, color=AZUL)
        b.fill = FILL_SUAVE
        b.border = BORDE
        b.alignment = Alignment(horizontal="right")
        if isinstance(valor, float):
            b.number_format = "0 %"
        cc = ws.cell(row=fila, column=3, value=detalle)
        cc.font = Font(name=FUENTE, size=9, color=GRIS)
        cc.fill = FILL_SUAVE
        cc.border = BORDE
        fila += 1

    fila += 1
    ws.cell(row=fila, column=1, value="Lectura del corte").font = Font(name=FUENTE, size=12, bold=True, color=TEXTO)
    fila += 1
    estrategia = d.get("estrategia") or {}
    er = estrategia.get("resumen") or {}
    lineas = [
        f"Decisiones pendientes: {er.get('pendientes', 0)}; ya decididas: {er.get('decididas', 0)}; indicadores aprobados: {er.get('indicadoresAprobados', 0)} de {er.get('indicadores', 0)}.",
        "Las decisiones y sus cifras vienen del entregable Sprint 2 v3. La cobertura, los vacíos y las discrepancias vienen de la base operativa de la aplicación; no se mezclan entre sí.",
        f"La ficha operativa tiene {c['total']} campos: {c['verificados']} verificados, {c['estimados']} estimados y {c['sinDato']} sin dato (F01–F22). El Diccionario v1 del entregable tiene {r['campos']} campos (F01–F27).",
        f"Los proyectos con menor cobertura son: " + ", ".join(f"{p['codigo']} ({p['pct']} %)" for p in d["proyectosMenorCobertura"]) + ".",
        f"Hay {r['vaciosAbiertos']} vacíos abiertos y {r['discrepanciasAbiertas']} discrepancias sin cerrar; cada vacío indica a quién preguntar.",
        "Inversión ejecutada sin dato en 14 de 17 proyectos: pedir el gasto por financiador antes de rendir cuentas.",
        "Los menores de edad solo se publican como totales agregados (Ley 172-13).",
        "Todo proyecto de Capex debe tener financiador o patrocinador identificado y cada dato debe tener fuente y ruta.",
    ]
    for linea in lineas:
        ws.merge_cells(start_row=fila, start_column=1, end_row=fila, end_column=6)
        celda = ws.cell(row=fila, column=1, value="• " + linea)
        celda.font = Font(name=FUENTE, size=10, color=TEXTO)
        celda.alignment = Alignment(wrap_text=True, vertical="top")
        ws.row_dimensions[fila].height = 18
        fila += 1

    anchos(ws, [26, 16, 34, 14, 14, 14])
    return ws


def crear_graficos(wb, d):
    ws = wb.create_sheet("Gráficos")
    ws.sheet_view.showGridLines = False
    titulo(ws, "Trazabilidad FUNCAPEX · Gráficos", subtitulo_payload(d), 12)

    c = d["cobertura"]
    # Datos del doughnut.
    ws["A4"] = "Estado"
    ws["B4"] = "Campos"
    for i, (nombre, valor) in enumerate([("Verificado", c["verificados"]), ("Estimado", c["estimados"]), ("Sin dato", c["sinDato"])], start=5):
        ws.cell(row=i, column=1, value=nombre)
        ws.cell(row=i, column=2, value=valor)
    doughnut = DoughnutChart()
    doughnut.title = "Confianza de la ficha"
    doughnut.style = 10
    doughnut.height = 8
    doughnut.width = 12
    datos = Reference(ws, min_col=2, min_row=4, max_row=7)
    cats = Reference(ws, min_col=1, min_row=5, max_row=7)
    doughnut.add_data(datos, titles_from_data=True)
    doughnut.set_categories(cats)
    doughnut.dataLabels = DataLabelList()
    doughnut.dataLabels.showVal = True
    doughnut.dataLabels.showPercent = True
    ws.add_chart(doughnut, "D4")

    # Barras por proyecto (más útil que una sola línea cuando se filtra la cartera).
    ws["A10"] = "Proyecto"
    ws["B10"] = "Cobertura"
    for i, p in enumerate(d["porProyecto"], start=11):
        ws.cell(row=i, column=1, value=p["codigo"])
        ws.cell(row=i, column=2, value=p["pct"] / 100).number_format = "0 %"
    if d["porProyecto"]:
        barras_cob = BarChart()
        barras_cob.type = "bar"
        barras_cob.title = "Cobertura por proyecto"
        barras_cob.style = 10
        barras_cob.height = 12
        barras_cob.width = 14
        datos = Reference(ws, min_col=2, min_row=10, max_row=10 + len(d["porProyecto"]))
        cats = Reference(ws, min_col=1, min_row=11, max_row=10 + len(d["porProyecto"]))
        barras_cob.add_data(datos, titles_from_data=True)
        barras_cob.set_categories(cats)
        barras_cob.dataLabels = DataLabelList()
        barras_cob.dataLabels.showVal = True
        barras_cob.legend = None
        ws.add_chart(barras_cob, "N4")

    # Brechas por prioridad.
    ws["A42"] = "Prioridad"
    ws["B42"] = "Abiertos"
    for i, v in enumerate(d["vaciosPorPrioridad"], start=43):
        ws.cell(row=i, column=1, value=v["prioridad"])
        ws.cell(row=i, column=2, value=v["abiertos"])
    if d["vaciosPorPrioridad"]:
        barras_vacios = BarChart()
        barras_vacios.type = "col"
        barras_vacios.title = "Vacíos abiertos por prioridad"
        barras_vacios.style = 10
        barras_vacios.height = 7
        barras_vacios.width = 12
        datos = Reference(ws, min_col=2, min_row=42, max_row=42 + len(d["vaciosPorPrioridad"]))
        cats = Reference(ws, min_col=1, min_row=43, max_row=42 + len(d["vaciosPorPrioridad"]))
        barras_vacios.add_data(datos, titles_from_data=True)
        barras_vacios.set_categories(cats)
        barras_vacios.dataLabels = DataLabelList()
        barras_vacios.dataLabels.showVal = True
        ws.add_chart(barras_vacios, "D42")

    anchos(ws, [18, 14, 4, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14])
    return ws


def crear_cartera(wb, d):
    encabezado = ["Código", "Proyecto", "Línea", "Tipo", "Estado", "Financiador", "Dueño de datos", "Territorio", "Inicio", "Cierre", "Cobertura", "Verificados", "Estimados", "Sin dato"]
    filas = []
    for p in d["porProyecto"]:
        filas.append([p["codigo"], p["nombre"], p["linea"], p["tipo"], p["estado"], p["financiador"], p["dueno"], p["territorio"], p["inicio"], p["cierre"], p["pct"] / 100, p["verificados"], p["estimados"], p["sinDato"]])
    ws = hoja_tabla(wb, "Cartera", encabezado, filas, [13, 38, 20, 16, 46, 28, 28, 22, 12, 12, 12, 12, 12, 10], {11: "0 %"})
    ultima = 4 + len(filas)
    ws.conditional_formatting.add(f"K5:K{ultima}", DataBarRule(start_type="num", start_value=0, end_type="num", end_value=1, color=AZUL))
    for r in range(5, ultima + 1):
        estado = ws.cell(row=r, column=5).value or ""
        if estado.lower().startswith("en ejecución"):
            ws.cell(row=r, column=5).fill = FILL_VERDE
        elif "sin evidencia" in estado.lower() or "sin resultado" in estado.lower():
            ws.cell(row=r, column=5).fill = FILL_ROJO
        elif "propuesta" in estado.lower() or "pendiente" in estado.lower():
            ws.cell(row=r, column=5).fill = FILL_AMBAR
    return ws


def crear_decisiones(wb, d):
    """Decisiones de negocio del entregable, separadas de la calidad de datos."""
    dec = d.get("estrategia") or d.get("decisiones") or {}
    origen = dec.get("origen") or {}
    subtitulo = (
        f"{subtitulo_payload(d)} · Fuente: {origen.get('archivo', 'Entregable Sprint 2 v3')} · "
        f"Corte de decisiones: {origen.get('corte', '12-nov-2026')}"
    )
    todas = (dec.get("pendientes") or []) + (dec.get("decididas") or [])
    ws = wb.create_sheet("Decisiones")
    ws.sheet_view.showGridLines = False
    titulo(ws, "Trazabilidad FUNCAPEX · Decisiones estratégicas", subtitulo, 10)
    encabezado = [
        "ID", "Grupo", "Decisión", "Qué se propone / quedó decidido", "Para qué sirve",
        "Quién decide", "Cuándo", "Área", "Impacto", "Estado",
    ]
    encabezados(ws, 4, encabezado)
    for r, x in enumerate(todas, start=5):
        tono = FILL_AMBAR if x.get("pendiente") else FILL_VERDE
        fila_datos(
            ws, r,
            [
                x.get("codigo", ""), x.get("estadoCorto", ""), x.get("pregunta", ""),
                x.get("propuesta", ""), x.get("para_que", ""), x.get("responsable", ""),
                x.get("cuando", ""), x.get("area", ""), x.get("impacto", ""), x.get("estado", ""),
            ],
            None, {2: tono},
        )
    ultima = max(5, 4 + len(todas))
    ws.freeze_panes = "C5"
    ws.auto_filter.ref = f"A4:J{ultima}"
    anchos(ws, [8, 12, 46, 72, 48, 24, 14, 14, 10, 34])

    hoja_tabla(
        wb, "Esta semana",
        ["Gestión", "Por qué", "Responsable", "Cuándo", "Tipo", "Impacto", "Referencia"],
        [[a.get("titulo", ""), a.get("por_que", ""), a.get("quien", ""), a.get("cuando", ""),
          a.get("tipo", ""), a.get("impacto", ""), a.get("referencia", "")]
         for a in dec.get("estaSemana", [])],
        [58, 72, 28, 14, 16, 10, 12], payload=d,
    )

    oportunidades = dec.get("oportunidades") or []
    filas_op = []
    for o in oportunidades:
        metricas = " · ".join(f"{m.get('valor', '')} {m.get('etiqueta', '')}" for m in o.get("metricas", []))
        filas_op.append([
            o.get("tipo", ""), o.get("titulo", ""), metricas, o.get("por_que", ""),
            o.get("que_hacer", ""), o.get("boton", ""), "Entregable Sprint 2 v3",
        ])
    hoja_tabla(
        wb, "Oportunidades",
        ["Decisión", "Proyecto / acción", "Cifras del entregable", "Por qué", "Qué hacer", "Destino", "Origen de las cifras"],
        filas_op, [14, 34, 58, 70, 64, 20, 24], payload=d,
    )

    hoja_tabla(
        wb, "Indicadores simples",
        ["ID", "Qué pregunta", "Para qué sirve", "Dato hoy", "Detalle", "Uso", "Origen"],
        [[i.get("id", ""), i.get("pregunta_simple") or i.get("indicador", ""),
          i.get("para_que", ""), i.get("hay_dato", ""), i.get("detalle", ""),
          i.get("accion", ""), "Entregable Sprint 2 v3"]
         for i in dec.get("indicadores", [])],
        [10, 50, 52, 14, 72, 20, 24], payload=d,
    )
    return ws


def main():
    if len(sys.argv) < 3:
        raise SystemExit("Uso: python exportar_excel.py datos.json salida.xlsx")
    d = leer_json(sys.argv[1])
    salida = sys.argv[2]

    wb = Workbook()
    crear_resumen(wb, d)
    if seleccion_activa(d, "decisiones"):
        crear_decisiones(wb, d)
    if seleccion_activa(d, "cobertura") or seleccion_activa(d, "cartera"):
        crear_graficos(wb, d)
    if seleccion_activa(d, "cartera") or seleccion_activa(d, "cobertura"):
        crear_cartera(wb, d)

    if seleccion_activa(d, "calidad"):
        hoja_tabla(
            wb, "Vacíos",
            ["Prioridad", "Código", "Proyecto", "Qué falta", "A quién preguntar", "Estado"],
            [[v["prioridad"], v["codigo"], v["proyecto"], v["que_falta"], v["preguntar_a"], v["estado"]] for v in d["vacios"]],
            [11, 13, 34, 56, 34, 12], payload=d,
        )
        hoja_tabla(
            wb, "Discrepancias",
            ["Código", "Proyecto", "Dato", "Fuente 1", "Valor 1", "Fuente 2", "Valor 2", "Estado"],
            [[x["codigo"], x["proyecto"], x["dato"], x["fuente_1"], x["valor_1"], x["fuente_2"], x["valor_2"], x["estado"]] for x in d["discrepancias"]],
            [13, 30, 30, 30, 26, 30, 26, 12], payload=d,
        )

    if seleccion_activa(d, "indicadores"):
        estrategia = d.get("estrategia") or {}
        filas_ind = []
        for i in estrategia.get("indicadores", []):
            filas_ind.append([
                i.get("id", ""), i.get("pregunta_simple") or i.get("indicador", ""),
                i.get("para_que", ""), i.get("valor_partida", ""), i.get("accion", ""),
                i.get("hay_dato", ""), "Entregable Sprint 2 v3 (catálogo)",
            ])
        for i in d["indicadores"]:
            filas_ind.append([
                i["id"], i["indicador"], i.get("estado_dato", ""), i.get("linea_base_21_oct_2026", ""),
                i.get("meta_2027", ""), i.get("estado_dato", ""), "Base operativa de la aplicación",
            ])
        hoja_tabla(
            wb, "Indicadores",
            ["ID", "Indicador / pregunta", "Para qué / estado", "Línea base", "Uso / meta", "Dato hoy", "Origen"],
            filas_ind, [10, 48, 46, 26, 32, 16, 34], payload=d,
        )

    if seleccion_activa(d, "diccionario"):
        hoja_tabla(
            wb, "Diccionario v1",
            [
                "ID", "Campo", "Definición", "Tipo", "Valores válidos", "Obligatorio",
                "Fuente", "Responsable", "Sensible", "Equivalente en Business Central",
                "Ejemplo", "Estado", "Cambio", "Qué cambia y por qué", "Grupo",
            ],
            [[c.get("id", ""), c.get("campo", ""), c.get("definicion", ""), c.get("tipo", ""),
              c.get("valores_validos", ""), c.get("obligatorio", ""), c.get("fuente", ""),
              c.get("responsable", ""), c.get("sensible", ""),
              c.get("equivalente_en_business_central", ""), c.get("ejemplo", ""),
              c.get("estado", ""), c.get("cambio", ""), c.get("que_cambia_y_por_que", ""),
              c.get("grupo", "")] for c in d["diccionario"]],
            [8, 30, 66, 14, 42, 12, 28, 28, 12, 30, 26, 14, 14, 80, 22], payload=d,
        )

    if seleccion_activa(d, "fuentes"):
        hoja_tabla(
            wb, "Fuentes",
            ["Fuente", "Formato", "Ruta", "Proyectos", "Qué aporta", "Periodo", "Confiabilidad"],
            [[f["archivo_o_fuente"], f["formato"], f["ruta"], f["n_o_proyectos"], f["que_aporta"], f["periodo"], f["confiabilidad"]] for f in d["fuentes"]],
            [40, 12, 44, 16, 50, 18, 16], payload=d,
        )

    if seleccion_activa(d, "datos"):
        hoja_tabla(
            wb, "Datos",
            ["Código", "Proyecto", "Componente", "Dato", "Valor", "Unidad", "Periodo", "Fuente", "Confianza"],
            [[x.get("codigo") or x["n_o"], x["proyecto"], x["componente"], x["dato"], x["valor"], x["unidad"], x["periodo"], x["fuente"], x["confianza"]] for x in d["datos"]],
            [8, 34, 20, 44, 22, 12, 18, 34, 14], payload=d,
        )

    if seleccion_activa(d, "trazabilidad"):
        hoja_tabla(
            wb, "Trazabilidad",
            ["Etapa", "Qué ocurre", "Responsable", "Resultado"],
            [
                ["Origen", "Fuentes documentales y sistemas", "Dueño de la fuente", f"{len(d.get('fuentes', []))} fuentes"],
                ["Captura", "Datos por componente", "Responsable del proyecto", f"{len(d.get('datos', []))} datos"],
                ["Registro", "Ficha estándar F01–F22", "Responsable de campo", f"{d['cobertura']['total']} campos"],
                ["Validación", "Vacíos y discrepancias", "Dueño de datos", f"{d['resumen']['vaciosAbiertos']} vacíos abiertos"],
                ["Indicadores", "Compilación y medición", "Dueño del indicador", f"{d['resumen']['indicadores']} indicadores"],
                ["Destino", "Tableros, reportes y asistente", "Equipo de datos", "Presentación"],
            ],
            [16, 46, 28, 24], payload=d,
        )

    wb.save(salida)
    print(f"Excel generado: {salida}")


if __name__ == "__main__":
    main()
