// Küche: Freitext-Angaben zu Allergien nach Stichwort zusammenfassen („Erdnuss“, „Walnüsse“ → Nüsse). Für die Anzeige und den Ausdruck ohne Namen –
// die genaue Angabe jeder Person bleibt unter „Mehr“ und auf dem Ausdruck mit Namen. Was zu keiner Gruppe passt, behält eine eigene Zeile.
const W = '(?<!\\p{L})', E = '(?!\\p{L})';
const RULES = [
  ['nuss', '(?<!muskat|kokos|butter)(nuss|nüss|nuß)|(?<!coco|do|butter)nuts?' + E + '|schalenfr|mandel|almond|cashew|pistazi|pistachio|macadamia|pekan|pecan'], // i18n-ok: Suchmuster
  ['milch', '(?<!kokos|hafer|soja|mandel|reis|erbsen)milch|la[kc]tos|' + W + 'milk|dairy|käse|sahne|joghurt|quark|[kc]asein|molke'], // i18n-ok: Suchmuster
  ['gluten', 'gluten|zöliakie|c(o?e)liac|(?<!buch)weizen|(?<!buck)wheat|dinkel|roggen|gerste|getreide'], // i18n-ok: Suchmuster
  ['ei', W + 'ei(er)?' + E + '|hühnerei|' + W + 'eiweiß|eigelb|eiklar|' + W + 'eggs?' + E], // i18n-ok: Suchmuster
  ['fisch', '(?<!tinten)fisch|lachs|' + W + 'fish' + E], // i18n-ok: Suchmuster
  ['meer', 'meeresfr|krebs|krusten|schalentier|weichtier|garnele|shrimp|prawn|scampi|krabbe|hummer|muschel|tintenfisch|calamar|auster|shellfish|seafood|crustacean|mollus'], // i18n-ok: Suchmuster
  ['soja', 'soja|' + W + 'soya?' + E], ['sellerie', 'sellerie|celery|celeriac'], ['senf', W + 'senf|mustard'], ['sesam', 'sesam'], ['lupine', 'lupin'], // i18n-ok: Suchmuster
  ['sulfit', 'sulfit|sulphit|schwefel'], ['fruktose', 'fru[kc]tose'], ['histamin', 'histamin'], // i18n-ok: Suchmuster
].map(([key, re]) => [key, new RegExp(re, 'iu')]);
const fold = s => s.toLocaleLowerCase('de-DE').replace(/[.!?\s]+/g, ' ').trim();

/** Gruppen einer Angabe: bekannte Schlüssel, sonst der Text selbst (kurz) bzw. „sonst“ (ganzer Satz). */
export function groupsOf(text) {
  const out = new Map();
  for (const part of String(text).split(/[,;/+&\n]|\s(?:und|sowie|and)\s/iu).map(x => x.trim()).filter(x => /[\p{L}\d]/u.test(x))) {
    const hit = RULES.filter(([, re]) => re.test(part));
    if (hit.length) for (const [key] of hit) out.set(key, '');
    else if (part.split(/\s+/).length <= 3) out.set('=' + fold(part), part);
    else out.set('sonst', '');
  }
  if (!out.size) out.set('=' + fold(String(text)), String(text).trim());
  return out;
}
/** [{ name, text, who }] → [{ key, text, n, items }], häufigste zuerst; „sonst“ am Schluss. n zählt Personen, nicht Einträge. */
export function groupAllergies(list) {
  const g = new Map();
  for (const x of list) for (const [key, text] of groupsOf(x.text)) { if (!g.has(key)) g.set(key, { key, text, items: [] }); g.get(key).items.push(x); }
  return [...g.values()].map(x => ({ ...x, n: persons(x.items) })).sort((a, b) => (a.key === 'sonst') - (b.key === 'sonst') || b.n - a.n || (a.text || a.key).localeCompare(b.text || b.key, 'de'));
}
export const persons = items => new Set(items.map(x => x.who || x.name)).size;
