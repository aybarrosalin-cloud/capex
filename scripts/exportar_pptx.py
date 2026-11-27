#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Genera una presentación ejecutiva desde el payload que envía la app."""
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt
import json
import os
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
    p = frame.paragraphs[0]
    p.alignment = align
    r = p.add_run()
    r.text = str(text if text is not None else '')
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.color.rgb = color
    r.font.name = 'Aptos'
    return box


def barra(slide, x, y, w, h, color):
    shape = slide.shapes.add_shape(1, Inches(x), Inches(y), Inches(w), Inches(h))
    shape.fill.solid()
    shape.fill.fore_color.rgb = color
    shape.line.fill.background()
    return shape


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


def pie(slide, payload):
    scope = payload.get('alcance', {})
    txt(slide, 'FUNCAPEX · Capex · Data y Trazabilidad', 0.55, 7.12, 5, 0.22, 9, SUAVE)
    txt(slide, scope.get('descripcion', '') or 'Capex Proyectos', 6.7, 7.12, 6, 0.22, 9, SUAVE, align=PP_ALIGN.RIGHT)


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
    txt(slide, 'FUNCAPEX  ·  CAPEX', 0.85, 0.75, 5, 0.3, 13, COBALTO, True)
    txt(slide, payload.get('titulo') or 'Informe ejecutivo', 0.85, 1.45, 11.6, 0.85, 38, MARINO, True)
    txt(slide, payload.get('subtitulo') or 'Recolección, trazabilidad y presentación de datos', 0.85, 2.45, 11.2, 0.45, 18, SUAVE)
    scope = payload.get('alcance', {})
    txt(slide, scope.get('descripcion', '') or 'Capex Proyectos', 0.85, 3.15, 11, 0.35, 15, COBALTO, True)
    txt(slide, payload.get('periodo', {}).get('descripcion', ''), 0.85, 3.55, 11, 0.3, 13, SUAVE)
    for i, kpi in enumerate(payload.get('kpis', [])[:4]):
        x = 0.85 + i * 3.0
        barra(slide, x, 4.35, 2.75, 1.2, BLANCO)
        txt(slide, str(kpi.get('valor', '')), x + 0.2, 4.5, 2.4, 0.5, 27, rgb(kpi.get('color'), COBALTO), True)
        txt(slide, str(kpi.get('etiqueta', '')), x + 0.2, 5.05, 2.4, 0.35, 11, SUAVE)
    txt(slide, payload.get('generado', ''), 0.85, 6.6, 8, 0.3, 11, SUAVE)
    txt(slide, 'Uso interno · Datos de proyectos FUNCAPEX', 0.85, 6.95, 8, 0.25, 10, SUAVE)


def resumen(prs, payload):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    titulo(slide, 'Resumen general', payload.get('subtitulo', ''))
    kpis = payload.get('kpis', [])[:6]
    for i, kpi in enumerate(kpis):
        col, row = i % 3, i // 3
        x, y = 0.55 + col * 4.12, 1.55 + row * 1.5
        barra(slide, x, y, 3.9, 1.25, BLANCO)
        barra(slide, x, y, 0.07, 1.25, rgb(kpi.get('color'), COBALTO))
        txt(slide, str(kpi.get('valor', '')), x + 0.25, y + 0.14, 3.4, 0.55, 26, rgb(kpi.get('color'), COBALTO), True)
        txt(slide, str(kpi.get('etiqueta', '')), x + 0.25, y + 0.75, 3.4, 0.35, 11, SUAVE)
    txt(slide, 'Hallazgos', 0.55, 4.8, 3, 0.3, 17, MARINO, True)
    scope = payload.get('alcance', {})
    notas = [
        'Las decisiones y sus cifras vienen del entregable Sprint 2 v3; la cobertura y las brechas vienen de la base operativa.',
        'La trazabilidad conecta fuentes, datos, ficha, validación e indicadores.',
        'Cada dato conserva su fuente original, responsable y nivel de confianza.',
        'Los montos se presentan siempre con su financiador; menores de 18 años solo como totales (Ley 172-13).',
    ]
    for i, nota in enumerate(notas):
        barra(slide, 0.55, 5.2 + i * 0.42, 0.08, 0.08, COBALTO)
        txt(slide, '• ' + nota, 0.78, 5.13 + i * 0.42, 11.8, 0.32, 12, TEXTO)
    pie(slide, payload)


def seccion_slide(prs, payload, seccion):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    titulo(slide, seccion.get('titulo', 'Detalle'), seccion.get('descripcion', ''))
    items, nota = normalizarItems(seccion)
    if items:
        cols = list(items[0].keys())[:6] if isinstance(items[0], dict) else []
        if cols:
            x0, y0, rowh = 0.55, 1.5, 0.35
            widths = [min(2.6, max(1.3, 12.2 / len(cols))) for _ in cols]
            for j, col in enumerate(cols):
                x = x0 + sum(widths[:j])
                barra(slide, x, y0, widths[j] - 0.05, rowh, COBALTO)
                txt(slide, str(col).replace('_', ' ').upper(), x + 0.1, y0 + 0.07, widths[j] - 0.2, 0.22, 10, BLANCO, True)
            for i, item in enumerate(items[:12]):
                y = y0 + rowh + i * rowh
                if i % 2 == 0:
                    barra(slide, x0, y, sum(widths), rowh, BLANCO)
                for j, col in enumerate(cols):
                    x = x0 + sum(widths[:j])
                    valor = item.get(col, '')
                    if isinstance(valor, (dict, list)):
                        valor = ', '.join(str(v) for v in valor) if isinstance(valor, list) else valor.get('valor', '')
                    txt(slide, str(valor)[:48], x + 0.1, y + 0.07, widths[j] - 0.2, 0.22, 9, TEXTO)
        else:
            for i, item in enumerate(items[:12]):
                txt(slide, '• ' + str(item), 0.7, 1.6 + i * 0.42, 11.8, 0.3, 12, TEXTO)
    elif seccion.get('kpis'):
        for i, kpi in enumerate(seccion['kpis'][:6]):
            x, y = 0.55 + (i % 3) * 4.12, 1.6 + (i // 3) * 1.4
            barra(slide, x, y, 3.9, 1.15, BLANCO)
            txt(slide, str(kpi.get('valor', '')), x + 0.2, y + 0.15, 3.5, 0.5, 24, rgb(kpi.get('color'), COBALTO), True)
            txt(slide, str(kpi.get('etiqueta', '')), x + 0.2, y + 0.7, 3.5, 0.3, 11, SUAVE)
    txt(slide, nota or 'Información derivada de la base de datos de Capex.', 0.55, 6.65, 12, 0.3, 10, SUAVE)
    pie(slide, payload)


def decisiones_slide(prs, payload, seccion):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    dec = seccion.get('detalles') or payload.get('estrategia') or payload.get('decisiones') or {}
    origen = dec.get('origen') or {}
    res = dec.get('resumen') or {}
    sub = (
        f"{seccion.get('descripcion', '')} · {res.get('pendientes', 0)} pendientes, "
        f"{res.get('decididas', 0)} decididas · Fuente: {origen.get('archivo', 'Entregable Sprint 2 v3')}"
    )
    titulo(slide, seccion.get('titulo', 'Decisiones estratégicas'), sub)
    items, _ = normalizarItems(seccion)
    cols = list(items[0].keys())[:6] if items and isinstance(items[0], dict) else []
    if cols:
        x0, y0, rowh = 0.55, 1.45, 0.38
        widths = [min(3.2, max(1.1, 12.2 / len(cols))) for _ in cols]
        for j, col in enumerate(cols):
            x = x0 + sum(widths[:j])
            barra(slide, x, y0, widths[j] - 0.05, rowh, COBALTO)
            txt(slide, str(col).replace('_', ' ').upper(), x + 0.1, y0 + 0.09, widths[j] - 0.2, 0.22, 9.5, BLANCO, True)
        for i, item in enumerate(items[:12]):
            y = y0 + rowh + i * rowh
            if i % 2 == 0:
                barra(slide, x0, y, sum(widths), rowh, BLANCO)
            for j, col in enumerate(cols):
                x = x0 + sum(widths[:j])
                valor = str(item.get(col, ''))[:60]
                txt(slide, valor, x + 0.1, y + 0.08, widths[j] - 0.2, 0.24, 9, TEXTO, col == 'Estado')
    txt(slide, 'Las cifras de estas decisiones vienen del entregable Sprint 2 v3; la cobertura operativa se presenta por separado.', 0.55, 6.6, 12, 0.3, 9.5, SUAVE)
    pie(slide, payload)


def gestiones_slide(prs, payload, seccion):
    dec = seccion.get('detalles') or payload.get('estrategia') or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    titulo(slide, 'Qué hacer esta semana', 'Gestiones concretas, con dueño, fecha y motivo')
    acciones = dec.get('estaSemana') or []
    tono = {'Operaciones': COBALTO, 'Tecnología': COBALTO, 'Confianza': VERDE,
            'Medición': COBALTO, 'Estrategia': COBALTO, 'Finanzas': NARANJA}
    for i, accion in enumerate(acciones[:6]):
        y = 1.45 + i * 0.88
        barra(slide, 0.55, y, 0.08, 0.76, tono.get(accion.get('tipo'), COBALTO))
        txt(slide, str(accion.get('titulo', '')), 0.8, y, 9.2, 0.28, 12.5, MARINO, True)
        txt(slide, str(accion.get('por_que', '')), 0.8, y + 0.28, 9.2, 0.34, 9.5, TEXTO)
        txt(slide, f"{accion.get('quien', '')} · {accion.get('cuando', '')}", 10.1, y + 0.04, 2.6, 0.6, 9.5, SUAVE)
    pie(slide, payload)


def oportunidades_slide(prs, payload, seccion):
    dec = seccion.get('detalles') or payload.get('estrategia') or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    titulo(slide, 'Repetir, escalar e invertir', 'Ejemplos concretos del entregable · cifras del entregable, no de la base operativa')
    oportunidades = dec.get('oportunidades') or []
    colores = [VERDE, COBALTO, NARANJA]
    ancho, x0 = 3.95, 0.55
    for i, o in enumerate(oportunidades[:3]):
        x = x0 + i * (ancho + 0.2)
        barra(slide, x, 1.5, ancho, 4.95, BLANCO)
        barra(slide, x, 1.5, ancho, 0.12, colores[i % len(colores)])
        txt(slide, str(o.get('tipo', '')).upper(), x + 0.2, 1.75, ancho - 0.4, 0.25, 10, colores[i % len(colores)], True)
        txt(slide, str(o.get('titulo', '')), x + 0.2, 2.1, ancho - 0.4, 0.6, 17, MARINO, True)
        metricas = '\n'.join(f"• {m.get('valor', '')} · {m.get('etiqueta', '')}" for m in o.get('metricas', []))
        txt(slide, metricas, x + 0.2, 2.85, ancho - 0.4, 1.25, 10.5, TEXTO)
        txt(slide, str(o.get('por_que', '')), x + 0.2, 4.25, ancho - 0.4, 0.9, 10, SUAVE)
        txt(slide, 'Qué hacer: ' + str(o.get('que_hacer', '')), x + 0.2, 5.25, ancho - 0.4, 1.0, 10, TEXTO)
    pie(slide, payload)


def cierre(prs, payload):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    fondo(slide)
    barra(slide, 0, 0, 13.333, 0.18, COBALTO)
    txt(slide, 'Criterios y próximos pasos', 0.85, 0.8, 11, 0.5, 28, MARINO, True)
    puntos = [
        'Responder las decisiones pendientes con dueño y fecha definidos.',
        'Pedir la inversión ejecutada por financiador y fijar la meta propia de Futuros Empresarios.',
        'Verificar los campos marcados como estimados o sin dato y cerrar las discrepancias abiertas.',
        'Usar el mapa de trazabilidad para auditar el recorrido de cada dato.',
    ]
    for i, punto in enumerate(puntos):
        barra(slide, 0.9, 2.0 + i * 0.8, 0.1, 0.1, COBALTO)
        txt(slide, punto, 1.2, 1.9 + i * 0.8, 11.2, 0.4, 14, TEXTO)
    pie(slide, payload)


def main():
    if len(sys.argv) < 3:
        print(json.dumps({'ok': False, 'error': 'Uso: exportar_pptx.py <payload.json> <salida.pptx>'}, ensure_ascii=False))
        return 2
    payload_path, output_path = sys.argv[1], sys.argv[2]
    try:
        with open(payload_path, 'r', encoding='utf-8') as f:
            payload = json.load(f)
        prs = Presentation()
        prs.slide_width = Inches(13.333)
        prs.slide_height = Inches(7.5)
        portada(prs, payload)
        resumen(prs, payload)
        for seccion in payload.get('secciones', []):
            if seccion.get('id') == 'resumen':
                # La portada y la diapositiva "Resumen general" ya cubren esta sección.
                continue
            if seccion.get('id') == 'decisiones':
                det = seccion.get('detalles') or payload.get('estrategia') or {}
                decisiones_slide(prs, payload, seccion)
                if det.get('estaSemana'):
                    gestiones_slide(prs, payload, seccion)
                if det.get('oportunidades'):
                    oportunidades_slide(prs, payload, seccion)
            else:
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
