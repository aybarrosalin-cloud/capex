#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Genera una presentación ejecutiva desde el payload que envía la app."""
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt
import json
import os
import re
import sys

COBALTO = RGBColor(0x00, 0x47, 0xAB)
MARINO = RGBColor(0x0B, 0x1F, 0x4D)
TEXTO = RGBColor(0x1B, 0x25, 0x40)
SUAVE = RGBColor(0x5A, 0x67, 0x85)
BLANCO = RGBColor(0xFF, 0xFF, 0xFF)
FONDO = RGBColor(0xF5, 0xF7, 0xFC)
BORDE = RGBColor(0xD6, 0xE0, 0xF5)
VERDE = RGBColor(0x1E, 0x7B, 0x4B)
NARANJA = RGBColor(0xB2, 0x6A, 0x00)
GRIS = RGBColor(0x8A, 0x93, 0xA8)
ROJO = RGBColor(0xB3, 0x26, 0x1E)

COLORES = {
    'verde': VERDE,
    'natural': VERDE,
    'cobalto': COBALTO,
    'azul': COBALTO,
    'primario': COBALTO,
    'naranja': NARANJA,
    'alerta': NARANJA,
    'gris': GRIS,
    'sin_dato': GRIS,
    'rojo': ROJO,
    'danger': ROJO,
    'marino': MARINO,
}


def visible(v):
    """Neutraliza términos que no se muestran; los datos originales no se tocan."""
    texto = str(v if v is not None else "")
    texto = re.sub(r'edición piloto', 'edición inicial', texto, flags=re.I)
    texto = re.sub(r'¿piloto\?', '¿iniciativa de prueba?', texto, flags=re.I)
    texto = re.sub(r'posibles? pilotos', 'proyectos de referencia', texto, flags=re.I)
    texto = re.sub(r'pilotos del', 'proyectos de referencia del', texto, flags=re.I)
    texto = re.sub(r'piloto del', 'proyecto de referencia del', texto, flags=re.I)
    texto = re.sub(r'\bpilotos\b', 'iniciativas iniciales', texto, flags=re.I)
    texto = re.sub(r'\bpiloto\b', 'inicial', texto, flags=re.I)
    texto = re.sub(r'\btandas\b', 'etapas', texto, flags=re.I)
    texto = re.sub(r'\btanda\b', 'etapa', texto, flags=re.I)
    return texto


def neutralizar(datos):
    if isinstance(datos, str):
        return visible(datos)
    if isinstance(datos, list):
        return [neutralizar(x) for x in datos]
    if isinstance(datos, dict):
        return {clave: neutralizar(valor) for clave, valor in datos.items()}
    return datos


def rgb(value, fallback=COBALTO):
    if isinstance(value, (list, tuple)) and len(value) >= 3:
        try:
            return RGBColor(int(value[0]), int(value[1]), int(value[2]))
        except Exception:
            return fallback
    if isinstance(value, str):
        key = value.strip().lower().replace('#', '')
        if len(key) == 6:
            try:
                return RGBColor(int(key[0:2], 16), int(key[2:4], 16), int(key[4:6], 16))
            except Exception:
                return fallback
        return COLORES.get(key, fallback)
    return fallback


def txt(slide, text, x, y, w, h, size=14, color=TEXTO, bold=False, align=PP_ALIGN.LEFT):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    frame = box.text_frame
    frame.clear()
    frame.word_wrap = True
    frame.margin_left = Inches(0.04)
    frame.margin_right = Inches(0.04)
    frame.margin_top = Inches(0.02)
    frame.margin_bottom = Inches(0.02)
    p = frame.paragraphs[0]
    p.alignment = align
    p.space_after = Pt(0)
    r = p.add_run()
    r.text = str(text if text is not None else '')
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.color.rgb = color
    r.font.name = 'Aptos'
    return box


def barra(slide, x, y, w, h, color):
    shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    shape.fill.solid()
    shape.fill.fore_color.rgb = color
    shape.line.fill.background()
    return shape


def tarjeta(slide, x, y, w, h, color=COBALTO, relleno=BLANCO):
    forma = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h)
    )
    forma.fill.solid()
    forma.fill.fore_color.rgb = relleno
    forma.line.color.rgb = BORDE
    forma.line.width = Pt(0.75)
    try:
        forma.adjustments[0] = 0.06
    except Exception:
        pass
    barra(slide, x + 0.02, y + 0.08, 0.06, max(0.1, h - 0.16), color)
    return forma


def fondo(slide):
    bg = slide.background.fill
    bg.solid()
    bg.fore_color.rgb = FONDO


def titulo(slide, titulo_texto, subtitulo_texto=''):
    fondo(slide)
    barra(slide, 0.52, 0.48, 0.08, 0.52, COBALTO)
    txt(slide, titulo_texto, 0.78, 0.42, 8.5, 0.48, 25, MARINO, True)
    if subtitulo_texto:
        txt(slide, subtitulo_texto, 0.78, 0.94, 11.4, 0.34, 12, SUAVE)


def pie(slide, payload, numero=None):
    scope = payload.get('alcance', {})
    txt(slide, 'FUNCAPEX · Capex Proyectos · Data y Trazabilidad', 0.55, 7.12, 6.2, 0.22, 9, SUAVE)
    if numero:
        txt(slide, f'{numero:02d}', 12.55, 7.12, 0.32, 0.22, 9, SUAVE, align=PP_ALIGN.RIGHT)
        scope_x, scope_w = 7.0, 5.4
    else:
        scope_x, scope_w = 6.7, 6.0
    txt(slide, scope.get('descripcion', '') or 'Capex Proyectos', scope_x, 7.12, scope_w, 0.22, 9, SUAVE, align=PP_ALIGN.RIGHT)


def normalizarItems(seccion):
    if isinstance(seccion, dict):
        for clave in ('items', 'filas', 'data', 'detalle', 'tabla'):
            valor = seccion.get(clave)
            if isinstance(valor, list):
                return valor, seccion.get('nota', '')
        return [], seccion.get('nota', '')
    if isinstance(seccion, list):
        return seccion, ''
    return [], ''


def portada(prs, payload):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    fondo(slide)
    barra(slide, 0, 0, 13.333, 0.18, COBALTO)
    barra(slide, 0, 0.18, 0.26, 7.32, MARINO)
    txt(slide, 'FUNCAPEX  ·  CAPEX PROYECTOS', 1.0, 0.72, 6, 0.3, 13, COBALTO, True)
    barra(slide, 1.0, 1.16, 1.1, 0.05, COBALTO)
    txt(slide, payload.get('titulo') or 'Informe operativo de trazabilidad', 1.0, 1.42, 11.2, 0.9, 36, MARINO, True)
    txt(slide, payload.get('subtitulo') or 'Datos operativos, cobertura, brechas y recorrido de cada fuente', 1.0, 2.4, 10.8, 0.4, 16, SUAVE)
    scope = payload.get('alcance', {})
    txt(slide, scope.get('descripcion', '') or 'Capex Proyectos', 1.0, 3.16, 10.8, 0.35, 14, COBALTO, True)
    txt(slide, payload.get('periodo', {}).get('descripcion', ''), 1.0, 3.55, 10.8, 0.3, 12, SUAVE)
    for i, kpi in enumerate(payload.get('kpis', [])[:4]):
        x = 1.0 + i * 2.85
        color = rgb(kpi.get('color'), COBALTO)
        tarjeta(slide, x, 4.32, 2.58, 1.28, color)
        txt(slide, str(kpi.get('valor', '')), x + 0.24, 4.46, 2.12, 0.5, 25, color, True)
        txt(slide, str(kpi.get('etiqueta', '')), x + 0.24, 5.04, 2.12, 0.34, 10.5, SUAVE)
    barra(slide, 1.0, 6.2, 11.2, 0.02, BORDE)
    fecha = str(payload.get('generado', ''))[:10]
    txt(slide, f'Generado: {fecha}', 1.0, 6.42, 5, 0.28, 10, SUAVE)
    txt(slide, 'Uso interno · Datos de proyectos FUNCAPEX', 7.0, 6.42, 5.2, 0.28, 10, SUAVE, align=PP_ALIGN.RIGHT)
    pie(slide, payload, len(prs.slides))


def resumen(prs, payload):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    titulo(slide, 'Resumen general', payload.get('subtitulo', ''))
    kpis = payload.get('kpis', [])[:6]
    for i, kpi in enumerate(kpis):
        col, row = i % 3, i // 3
        x, y = 0.55 + col * 4.12, 1.48 + row * 1.42
        color = rgb(kpi.get('color'), COBALTO)
        tarjeta(slide, x, y, 3.9, 1.24, color)
        txt(slide, str(kpi.get('valor', '')), x + 0.28, y + 0.15, 3.3, 0.52, 25, color, True)
        txt(slide, str(kpi.get('etiqueta', '')), x + 0.28, y + 0.76, 3.3, 0.32, 11, SUAVE)
    txt(slide, 'Hallazgos', 0.55, 4.56, 3, 0.3, 17, MARINO, True)
    barra(slide, 1.65, 4.79, 10.9, 0.02, BORDE)
    notas = [
        'La cobertura, las brechas, las fuentes y los indicadores vienen de la base operativa de la aplicación.',
        'La trazabilidad conecta fuentes, datos, ficha, validación e indicadores.',
        'Cada dato conserva su fuente original, responsable y nivel de confianza.',
        'Los montos se presentan siempre con su financiador; menores de 18 años solo como totales (Ley 172-13).',
    ]
    for i, nota in enumerate(notas):
        barra(slide, 0.55, 5.2 + i * 0.42, 0.08, 0.08, COBALTO)
        txt(slide, '• ' + nota, 0.78, 5.13 + i * 0.42, 11.8, 0.32, 12, TEXTO)
    pie(slide, payload, len(prs.slides))


def seccion_slide(prs, payload, seccion):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    titulo(slide, seccion.get('titulo', 'Detalle'), seccion.get('descripcion', ''))
    items, nota = normalizarItems(seccion)
    if items:
        cols = list(items[0].keys())[:6] if isinstance(items[0], dict) else []
        if cols:
            x0, y0, rowh = 0.55, 1.5, 0.35
            widths = [min(2.6, max(1.3, 12.2 / len(cols))) for _ in cols]
            total_w = sum(widths)
            filas = min(len(items), 12)
            tarjeta(slide, x0 - 0.12, y0 - 0.1, total_w + 0.24, rowh * (1 + filas) + 0.2, COBALTO)
            for j, col in enumerate(cols):
                x = x0 + sum(widths[:j])
                barra(slide, x, y0, widths[j] - 0.05, rowh, MARINO)
                txt(slide, str(col).replace('_', ' ').upper(), x + 0.1, y0 + 0.07, widths[j] - 0.2, 0.22, 9.5, BLANCO, True)
            for i, item in enumerate(items[:12]):
                y = y0 + rowh + i * rowh
                barra(slide, x0, y, total_w, rowh, FONDO if i % 2 == 0 else BLANCO)
                barra(slide, x0, y + rowh - 0.01, total_w, 0.01, BORDE)
                for j, col in enumerate(cols):
                    x = x0 + sum(widths[:j])
                    valor = item.get(col, '')
                    if isinstance(valor, (dict, list)):
                        valor = ', '.join(str(v) for v in valor) if isinstance(valor, list) else valor.get('valor', '')
                    txt(slide, str(valor)[:48], x + 0.1, y + 0.07, widths[j] - 0.2, 0.22, 9, TEXTO)
        else:
            filas = min(len(items), 12)
            tarjeta(slide, 0.55, 1.5, 12.2, filas * 0.42 + 0.25, COBALTO)
            for i, item in enumerate(items[:12]):
                barra(slide, 0.78, 1.66 + i * 0.42, 0.08, 0.08, COBALTO)
                txt(slide, str(item), 1.02, 1.58 + i * 0.42, 11.4, 0.3, 12, TEXTO)
    elif seccion.get('kpis'):
        for i, kpi in enumerate(seccion['kpis'][:6]):
            x, y = 0.55 + (i % 3) * 4.12, 1.6 + (i // 3) * 1.4
            color = rgb(kpi.get('color'), COBALTO)
            tarjeta(slide, x, y, 3.9, 1.15, color)
            txt(slide, str(kpi.get('valor', '')), x + 0.24, y + 0.15, 3.4, 0.5, 24, color, True)
            txt(slide, str(kpi.get('etiqueta', '')), x + 0.24, y + 0.7, 3.4, 0.3, 11, SUAVE)
    barra(slide, 0.55, 6.58, 12.2, 0.02, BORDE)
    txt(slide, nota or 'Información derivada de la base de datos de Capex.', 0.55, 6.65, 12, 0.3, 10, SUAVE)
    pie(slide, payload, len(prs.slides))


def cierre(prs, payload):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    fondo(slide)
    barra(slide, 0, 0, 13.333, 0.18, COBALTO)
    barra(slide, 0, 0.18, 0.26, 7.32, MARINO)
    txt(slide, 'Criterios y próximos pasos', 1.0, 0.72, 11, 0.5, 28, MARINO, True)
    barra(slide, 1.0, 1.32, 1.1, 0.05, COBALTO)
    txt(slide, 'Acciones para cerrar brechas y sostener la trazabilidad', 1.0, 1.46, 10.8, 0.32, 13, SUAVE)
    puntos = [
        'Atender los vacíos abiertos con responsable, prioridad y fecha definidos.',
        'Registrar la inversión ejecutada con su financiador en cada proyecto.',
        'Verificar los campos marcados como estimados o sin dato y cerrar las discrepancias abiertas.',
        'Usar el mapa de trazabilidad para auditar el recorrido de cada dato.',
    ]
    colores = [COBALTO, VERDE, NARANJA, MARINO]
    for i, punto in enumerate(puntos):
        x = 1.0 + (i % 2) * 5.75
        y = 1.95 + (i // 2) * 1.85
        color = colores[i]
        tarjeta(slide, x, y, 5.4, 1.5, color)
        txt(slide, f'{i + 1:02d}', x + 0.26, y + 0.2, 0.55, 0.38, 16, color, True)
        txt(slide, punto, x + 0.92, y + 0.18, 4.2, 1.1, 13, TEXTO)
    barra(slide, 1.0, 6.05, 11.2, 0.02, BORDE)
    txt(slide, 'Cada cifra conserva su origen, responsable y nivel de confianza.', 1.0, 6.25, 11.2, 0.3, 11, SUAVE)
    pie(slide, payload, len(prs.slides))


def main():
    if len(sys.argv) < 3:
        print(json.dumps({'ok': False, 'error': 'Uso: exportar_pptx.py <payload.json> <salida.pptx>'}, ensure_ascii=False))
        return 2
    payload_path, output_path = sys.argv[1], sys.argv[2]
    try:
        with open(payload_path, 'r', encoding='utf-8') as f:
            payload = neutralizar(json.load(f))
        prs = Presentation()
        prs.slide_width = Inches(13.333)
        prs.slide_height = Inches(7.5)
        portada(prs, payload)
        resumen(prs, payload)
        for seccion in payload.get('secciones', []):
            if seccion.get('id') == 'resumen':
                # La portada y la diapositiva "Resumen general" ya cubren esta sección.
                continue
            seccion_slide(prs, payload, seccion)
        cierre(prs, payload)
        os.makedirs(os.path.dirname(output_path) or '.', exist_ok=True)
        prs.save(output_path)
        print(json.dumps({'ok': True, 'archivo': output_path}, ensure_ascii=False))
        return 0
    except Exception as exc:
        print(json.dumps({'ok': False, 'error': str(exc)}, ensure_ascii=False))
        return 1


if __name__ == '__main__':
    sys.exit(main())
