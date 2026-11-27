"""Congela el Excel del entregable Sprint 2 en un JSON UTF-8 para la app.

Uso:
  python scripts/congelar_entregable.py "ruta/al/entregable.xlsx"

El JSON resultante se usa en `src/entregable.js`; la aplicación no necesita
abrir el Excel original (que puede estar en OneDrive o bloqueado).
"""
import json
import sys
from datetime import date, datetime
from pathlib import Path

from openpyxl import load_workbook


def valor(celda):
    if isinstance(celda, (datetime, date)):
        return celda.isoformat()
    if celda is None:
        return ""
    if isinstance(celda, float) and celda.is_integer():
        return int(celda)
    return celda


def main():
    if len(sys.argv) < 2:
        raise SystemExit("Uso: python congelar_entregable.py <archivo.xlsx>")
    origen = Path(sys.argv[1])
    destino = Path(__file__).resolve().parent.parent / "data" / "seed" / "entregable-v3.json"
    wb = load_workbook(origen, data_only=True, read_only=True)
    hojas = {}
    for ws in wb.worksheets:
        filas = []
        for fila in ws.iter_rows(values_only=True):
            vals = [valor(c) for c in fila]
            while vals and (vals[-1] == "" or vals[-1] is None):
                vals.pop()
            if any(v != "" and v is not None for v in vals):
                filas.append(vals)
        hojas[ws.title] = filas
    payload = {
        "origen": origen.name,
        "congelado_en": datetime.now().isoformat(timespec="seconds"),
        "hojas": hojas,
    }
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Entregable congelado: {destino} ({len(hojas)} hojas)")


if __name__ == "__main__":
    main()
