#!/usr/bin/env python3
"""Rezeptvorlagen für die Con-Verwaltung erzeugen.

Quelle: tools/rezepte/rezepte-quelle.json (20 Standardrezepte + Kochanleitung, eigene Zusammenstellung, keine Fremdlizenz).
Ziel:   src/data/rezepte.json – Einheiten wie in der App (Stück, Prise, nach Bedarf …), Felder auf Englisch.
Allergene: wie in der Quelle je Zutat; die App ergänzt beim Laden zusätzlich aus ihrer Allergen-Tabelle (src/module/rezepte/allergens.ts).

Aufruf: python3 tools/rezepte/build.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
src = json.loads((ROOT / 'tools/rezepte/rezepte-quelle.json').read_text(encoding='utf-8'))
UNIT = {'Stk': 'Stück', 'nach Geschmack': 'nach Bedarf', '1 Prise': 'Prise', 'Topf/Bund': 'Bund'}
OK_UNITS = {'g', 'kg', 'ml', 'l', 'Stück', 'Packung', 'Dose', 'Glas', 'Flasche', 'Bund', 'EL', 'TL', 'Prise', 'Handvoll', 'nach Bedarf'}


def item(z):
    unit = UNIT.get(z['einheit'], z['einheit'])
    amount = z['menge']
    if z['einheit'] == '1 Prise' and amount is None:
        amount = 1
    if unit == 'nach Bedarf':
        amount = None
    assert unit in OK_UNITS, unit
    return {'name': z['name'], 'amount': amount, 'unit': unit, 'allergens': sorted(z['allergene']),
            'maybe': sorted(set(z['allergene_moeglich']) - set(z['allergene'])), 'pantry': bool(z['basis'])}


out = {
    'version': 1,
    'guide': [{'title': s['titel'], 'points': s['punkte']} for s in src['kochanleitung']],
    'recipes': [{
        'id': r['id'], 'title': r['name'], 'category': r['kategorie'], 'diet': r['ernaehrung'], 'minutes': r['zeit_min'],
        'base': r['portionen_basis'], 'items': [item(z) for z in r['zutaten']], 'steps': r['schritte'], 'note': r.get('hinweis') or '',
    } for r in src['rezepte']],
}
assert all(r['diet'] in ('fleisch', 'vegetarisch', 'vegan') and 1 <= r['base'] <= 4 for r in out['recipes'])
(ROOT / 'src/data/rezepte.json').write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
print(len(out['recipes']), 'Rezepte,', len(out['guide']), 'Abschnitte Kochanleitung -> src/data/rezepte.json')
