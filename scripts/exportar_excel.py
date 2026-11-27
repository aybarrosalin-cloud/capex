"""Genera el Excel ejecutivo de Trazabilidad FUNCAPEX.

Uso: python scripts/exportar_excel.py datos.json salida.xlsx
"""
import json
import re
import sys
from datetime import date

from openpyxl import Workbook
from openpyxl.chart import BarChart, DoughnutChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.formatting.rule import DataBarRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.properties import PageSetupProperties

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
FILL_BLANCO = PatternFill("solid", fgColor="FFFFFF")
FILL_VERDE = PatternFill("solid", fgColor="E6F4EC")
FILL_AMBAR = PatternFill("solid", fgColor="FDF3E2")
FILL_ROJO = PatternFill("solid", fgColor="FBE9EA")

BORDE = Border(bottom=Side(style="thin", color=LINEA))
BORDE_TARJETA = Border(
    left=Side(style="thin", color=LINEA),
    right=Side(style="thin", color=LINEA),
    top=Side(style="thin", color=LINEA),
    bottom=Side(style="thin", color=LINEA),
)
FUENTE = "Calibri"


def visible(v):
    """Neutraliza términos que no se muestran; los datos originales no se tocan."""
    texto = str(v if v is not None else "")
    texto = re.sub(r"edición piloto", "edición inicial", texto, flags=re.I)
    texto = re.sub(r"¿piloto\?", "¿iniciativa de prueba?", texto, flags=re.I)
    texto = re.sub(r"posibles? pilotos", "proyectos de referencia", texto, flags=re.I)
    texto = re.sub(r"pilotos del", "proyectos de referencia del", texto, flags=re.I)
    texto = re.sub(r"piloto del", "proyecto de referencia del", texto, flags=re.I)
    texto = re.sub(r"\bpilotos\b", "iniciativas iniciales", texto, flags=re.I)
    texto = re.sub(r"\bpiloto\b", "inicial", texto, flags=re.I)
    texto = re.sub(r"\btandas\b", "etapas", texto, flags=re.I)
    texto = re.sub(r"\btanda\b", "etapa", texto, flags=re.I)
    return texto


def neutralizar(datos):
    if isinstance(datos, str):
        return visible(datos)
    if isinstance(datos, list):
        return [neutralizar(x) for x in datos]
    if isinstance(datos, dict):
        return {clave: neutralizar(valor) for clave, valor in datos.items()}
    return datos


def leer_json(ruta):
    with open(ruta, "r", encoding="utf-8") as f:
        return neutralizar(json.load(f))


def seleccion_activa(d, clave):
    sel = d.get("seleccion") or {}
    secciones = sel.get("secciones")
    if not isinstance(secciones, list) or not secciones:
        return True
    return clave in secciones


def subtitulo_payload(d):
    sel = d.get("seleccion") or {}
    return sel.get("descripcion") or "Corte operativo · Trazabilidad FUNCAPEX"


def titulo(ws, texto, subtitulo=None, ancho=8):
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=ancho)
    c = ws.cell(row=1, column=1, value=texto)
    c.font = Font(name=FUENTE, size=18, bold=True, color="FFFFFF")
    c.fill = FILL_TITLE
    c.alignment = Alignment(vertical="center", horizontal="left", indent=1)
    ws.row_dimensions[1].height = 44
    if subtitulo:
        ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=ancho)
        c2 = ws.cell(row=2, column=1, value=subtitulo)
        c2.font = Font(name=FUENTE, size=10, color=GRIS)
        c2.alignment = Alignment(vertical="center", horizontal="left", indent=1)
        ws.row_dimensions[2].height = 22
    for col in range(1, ancho + 1):
        ws.cell(row=3, column=col).fill = FILL_SUAVE
    ws.row_dimensions[3].height = 6


def encabezados(ws, fila, columnas):
    for i, nombre in enumerate(columnas, start=1):
        c = ws.cell(row=fila, column=i, value=nombre)
        c.font = Font(name=FUENTE, size=10, bold=True, color="FFFFFF")
        c.fill = FILL_HEADER
        c.alignment = Alignment(vertical="center", horizontal="left", wrap_text=True, indent=1)
        c.border = Border(bottom=Side(style="medium", color=AZUL_OSCURO))
    ws.row_dimensions[fila].height = 28


def fila_datos(ws, fila, valores, formatos=None, colores=None):
    relleno = FILL_SUAVE if fila % 2 == 0 else FILL_BLANCO
    for i, valor in enumerate(valores, start=1):
        c = ws.cell(row=fila, column=i, value=valor)
        c.font = Font(name=FUENTE, size=10, color=TEXTO)
        es_numero = isinstance(valor, (int, float)) and not isinstance(valor, bool)
        c.alignment = Alignment(
            vertical="top",
            horizontal="right" if es_numero else "left",
            wrap_text=True,
        )
        c.border = BORDE
        c.fill = colores[i] if colores and i in colores else relleno
        if formatos and i in formatos:
            c.number_format = formatos[i]


def anchos(ws, valores):
    for i, ancho in enumerate(valores, start=1):
        ws.column_dimensions[get_column_letter(i)].width = ancho


def preparar_impresion(ws, columnas, ultima=None):
    ws.sheet_properties.tabColor = AZUL
    ws.sheet_view.zoomScale = 90
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    if ws.sheet_properties.pageSetUpPr is None:
        ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    else:
        ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_options.horizontalCentered = True
    ws.page_margins.left = 0.3
    ws.page_margins.right = 0.3
    ws.page_margins.top = 0.5
    ws.page_margins.bottom = 0.5
    if ultima:
        ws.print_area = f"A1:{get_column_letter(columnas)}{ultima}"


def hoja_tabla(wb, nombre, encabezado, filas, anchos_cols, formatos=None, payload=None):
    ws = wb.create_sheet(nombre)
    titulo(ws, f"Trazabilidad FUNCAPEX · {nombre}", subtitulo_payload(payload) if payload else "Corte operativo · Trazabilidad FUNCAPEX", len(encabezado))
    encabezados(ws, 4, encabezado)
    for r, valores in enumerate(filas, start=5):
        fila_datos(ws, r, valores, formatos)
    ws.freeze_panes = "A5"
    ws.auto_filter.ref = f"A4:{get_column_letter(len(encabezado))}{4 + len(filas)}"
    anchos(ws, anchos_cols)
    ws.sheet_view.showGridLines = False
    preparar_impresion(ws, len(encabezado), 4 + len(filas))
    ws.print_title_rows = "1:4"
    return ws


def crear_resumen(wb, d):
    ws = wb.active
    ws.title = "Resumen"
    ws.sheet_view.showGridLines = False
    titulo(ws, "Trazabilidad FUNCAPEX · Informe ejecutivo", subtitulo_payload(d), 8)

    c = d["cobertura"]
    r = d["resumen"]
    kpis = [
        ("Proyectos", r["proyectos"], "En cartera", AZUL),
        ("Cobertura de ficha", c["pctLleno"] / 100, "Campos con dato", VERDE),
        ("Verificado", c["pctVerificado"] / 100, "Campos verificados", CAPRI),
        ("Sin dato", c["sinDato"], f"De {c['total']} campos", GRIS),
        ("Vacíos abiertos", r["vaciosAbiertos"], f"De {r['vacios']} registrados", AMBAR),
        ("Discrepancias abiertas", r["discrepanciasAbiertas"], f"De {r['discrepancias']} detectadas", ROJO),
        ("Indicadores", r["indicadores"], f"{r['indicadoresCalculables']} calculables", VERDE),
        ("Fuentes documentales", r["fuentes"], f"{r['datos']} datos cargados", AZUL),
    ]
    for idx, (nombre, valor, detalle, color) in enumerate(kpis):
        fila = 4 if idx < 4 else 6
        base = 1 + (idx % 4) * 2
        ws.merge_cells(start_row=fila, start_column=base, end_row=fila, end_column=base + 1)
        etiqueta = ws.cell(row=fila, column=base, value=nombre.upper())
        etiqueta.font = Font(name=FUENTE, size=9, bold=True, color=GRIS)
        etiqueta.alignment = Alignment(vertical="center", horizontal="left", indent=1)
        numero = ws.cell(row=fila + 1, column=base, value=valor)
        numero.font = Font(name=FUENTE, size=20, bold=True, color=color)
        numero.alignment = Alignment(vertical="center", horizontal="left", indent=1)
        if isinstance(valor, float):
            numero.number_format = "0 %"
        detalle_celda = ws.cell(row=fila + 1, column=base + 1, value=detalle)
        detalle_celda.font = Font(name=FUENTE, size=9, color=GRIS)
        detalle_celda.alignment = Alignment(vertical="bottom", horizontal="right", indent=1)
        for rr in (fila, fila + 1):
            for cc in (base, base + 1):
                ws.cell(row=rr, column=cc).fill = FILL_SUAVE
                ws.cell(row=rr, column=cc).border = BORDE_TARJETA
        ws.row_dimensions[fila].height = 18
        ws.row_dimensions[fila + 1].height = 32

    ws.row_dimensions[8].height = 10
    cabecera = ws.cell(row=9, column=1, value="LECTURA DEL CORTE")
    cabecera.font = Font(name=FUENTE, size=12, bold=True, color=AZUL_OSCURO)
    for col in range(2, 9):
        ws.cell(row=9, column=col).fill = FILL_SUAVE
    ws.row_dimensions[9].height = 22

    fila = 10
    lineas = [
        "Cobertura, vacíos, discrepancias, fuentes e indicadores salen de la base operativa; cada cifra conserva su origen.",
        f"La ficha operativa tiene {c['total']} campos: {c['verificados']} verificados, {c['estimados']} estimados y {c['sinDato']} sin dato (F01–F22). El detalle de campos está en la hoja Diccionario v1.",
        "Los proyectos con menor cobertura son: " + ", ".join(f"{p['codigo']} ({p['pct']} %)" for p in d["proyectosMenorCobertura"]) + ".",
        f"Hay {r['vaciosAbiertos']} vacíos abiertos y {r['discrepanciasAbiertas']} discrepancias sin cerrar; cada vacío indica a quién preguntar.",
        "Inversión ejecutada sin dato en 14 de 17 proyectos: pedir el gasto por financiador antes de rendir cuentas.",
        "Los menores de edad solo se publican como totales agregados (Ley 172-13).",
        "Todo proyecto de Capex debe tener financiador o patrocinador identificado y cada dato debe tener fuente y ruta.",
    ]
    for linea in lineas:
        vineta = ws.cell(row=fila, column=1, value="•")
        vineta.font = Font(name=FUENTE, size=12, bold=True, color=AZUL)
        vineta.alignment = Alignment(vertical="center", horizontal="center")
        ws.merge_cells(start_row=fila, start_column=2, end_row=fila, end_column=8)
        celda = ws.cell(row=fila, column=2, value=linea)
        celda.font = Font(name=FUENTE, size=10, color=TEXTO)
        celda.alignment = Alignment(wrap_text=True, vertical="center")
        ws.row_dimensions[fila].height = 26
        fila += 1

    anchos(ws, [22, 14, 22, 14, 22, 14, 22, 14])
    preparar_impresion(ws, 8, fila - 1)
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
    doughnut.series[0].graphicalProperties.solidFill = CAPRI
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
        barras_cob.series[0].graphicalProperties.solidFill = AZUL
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
        barras_vacios.series[0].graphicalProperties.solidFill = AMBAR
        ws.add_chart(barras_vacios, "D42")

    anchos(ws, [18, 14, 4, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14])
    preparar_impresion(ws, 14, 45)
    return ws


def crear_cartera(wb, d):
    encabezado = ["Código", "Proyecto", "Línea", "Tipo", "Estado", "Financiador", "Dueño de datos", "Territorio", "Inicio", "Cierre", "Cobertura", "Verificados", "Estimados", "Sin dato"]
    filas = []
    for p in d["porProyecto"]:
        filas.append([p["codigo"], p["nombre"], p["linea"], p["tipo"], p["estado"], p["financiador"], p["dueno"], p["territorio"], p["inicio"], p["cierre"], p["pct"] / 100, p["verificados"], p["estimados"], p["sinDato"]])
    ws = hoja_tabla(wb, "Cartera", encabezado, filas, [13, 38, 20, 16, 46, 28, 28, 22, 12, 12, 12, 12, 12, 10], {11: "0 %"})
    ws.sheet_properties.tabColor = VERDE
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


def main():
    if len(sys.argv) < 3:
        raise SystemExit("Uso: python exportar_excel.py datos.json salida.xlsx")
    d = leer_json(sys.argv[1])
    salida = sys.argv[2]

    wb = Workbook()
    crear_resumen(wb, d)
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
        filas_ind = [
            [
                i["id"], i["indicador"], i.get("nivel", ""), i.get("pregunta", ""),
                i.get("linea_base_21_oct_2026", ""), i.get("meta_2027", ""),
                i.get("estado_dato", ""), i.get("dueno", ""),
                "Base operativa de la aplicación",
            ]
            for i in d["indicadores"]
        ]
        hoja_tabla(
            wb, "Indicadores",
            ["ID", "Indicador", "Nivel", "Pregunta", "Línea base", "Meta 2027", "Estado del dato", "Responsable", "Origen"],
            filas_ind, [10, 40, 14, 52, 24, 24, 18, 26, 30], payload=d,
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

    wb.properties.creator = "FUNCAPEX · Trazabilidad"
    wb.properties.title = "Informe operativo de trazabilidad"
    wb.properties.subject = "Datos operativos de la cartera de proyectos"
    wb.active = 0
    wb.save(salida)
    print(f"Excel generado: {salida}")


if __name__ == "__main__":
    main()
