// Farbschemata zur Auswahl (Con › Name & Aussehen, Startseite › Einstellungen): gleiche Schlüssel und Farben wie src/theme.ts.
export const SINGLE = [['gruen', 'Grün', '#1e6b3c'], ['petrol', 'Petrol', '#0f766e'], ['blau', 'Blau', '#1f5fa8'], ['lila', 'Lila', '#6b3fa0'], ['pink', 'Beere', '#a8306b'], ['rot', 'Rot', '#b3261e'], ['orange', 'Orange', '#b45309'], ['grau', 'Anthrazit', '#44505c']];
/** Kombinationen: Schlüssel, Name, Hauptfarbe, zweite Farbe (nur fürs Farbfeld) */
export const PASTEL = [['minze-flieder', 'Minze & Flieder', '#9fdcc2', '#cfbff2'], ['flieder-vanille', 'Flieder & Vanille', '#c9b8ee', '#f7e08c'], ['himmel-minze', 'Himmel & Minze', '#a9d0f2', '#a5e3c6'], ['rose-himmel', 'Rosé & Himmel', '#f5bccd', '#aed5f5'], ['pfirsich-salbei', 'Pfirsich & Salbei', '#fac5a5', '#b5d3a8']];
export const STRONG = [['hafen', 'Hafen', '#1d4e89', '#e2a32e'], ['herbstlaub', 'Herbstlaub', '#a5420f', '#2b9095'], ['lavendelfeld', 'Lavendelfeld', '#6b3fa0', '#86ad62'], ['beerengarten', 'Beerengarten', '#a02c63', '#a3b44c']];
export const isHex = t => /^#[0-9a-f]{6}$/i.test(t || '');
const ALL = [...SINGLE, ...PASTEL, ...STRONG];
/** Hauptfarbe eines Schemas (Startwert für „Eigene Farbe“) */
export const baseOf = t => isHex(t) ? t.toLowerCase() : (ALL.find(x => x[0] === t) || ALL[0])[2];

/** Farbfelder nach Gruppen. o: { el, T, name, value, pick, first?, custom? } – first/custom: weitere Zeilen davor und danach */
export function schemePicker({ el, T, name, value, pick, first, custom }) {
  const swatch = ([key, label, main, second]) => {
    const dot = el('i', { class: second ? 'duo' : null, style: 'background-color:' + main + (second ? ';--second:' + second : '') });
    return el('label', { class: 'swatch' }, el('input', { type: 'radio', name, value: key, checked: value === key ? true : null, onchange: () => pick(key) }), dot, el('span', { text: T(label) }));
  };
  const group = (title, kids) => el('div', { class: 'scheme-g' }, el('span', { class: 'lbl', text: title }), el('div', { class: 'swatches' }, kids));
  return el('div', { class: 'schemes', role: 'radiogroup', 'aria-label': T('Farbschema') }, first || null,
    group(T('Eine Farbe'), SINGLE.map(swatch)), group(T('Pastell – zwei Farben'), PASTEL.map(swatch)), group(T('Kräftig – zwei Farben'), STRONG.map(swatch)), custom ? group(T('Selbst wählen'), custom) : null);
}
