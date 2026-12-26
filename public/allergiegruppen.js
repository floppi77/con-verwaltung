// Küche: Freitext-Angaben zu Allergien nach Stichwort zusammenfassen („Erdnuss“, „Walnüsse“ → Nüsse). Für die Anzeige und den Ausdruck ohne Namen –
// der Wortlaut jeder Angabe steht immer dabei („Mehr“, „Angegeben: …“), denn Stichworte allein können etwas übersehen. Was zu keiner Gruppe passt, behält eine eigene Zeile.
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
/** „keine“, „nein“, „-“: ausdrücklich keine Allergie. „keine Nüsse“ dagegen heißt: verträgt keine Nüsse. */
const NONE = /^(?:nein|nö|no|nope|nichts?|nix|nothing|n\s*\/?\s*a|x|(?:(?:ich habe|habe|hab|i have)\s+)?(?:keine?r?l?e?i?|none|no|not any)(?:\s+(?:mir\s+)?(?:bekannt(?:en?)?|known))?(?:\s+(?:allergien?|allergy|allergies|unverträglichkeit(?:en)?|intolerances?|besonderheiten?))*(?:\s+(?:bekannt|vorhanden|known))?)$/iu; // i18n-ok: Suchmuster
export const noAllergy = text => { const t = String(text ?? '').replace(/[.!?,;:()\-–—_*]+/g, ' ').replace(/\b(?:und|oder|and|or)\b/giu, ' ').replace(/\s+/g, ' ').trim(); return !t || NONE.test(t); };
/** Übrig gebliebene Klammer nach dem Trennen („Kirsche)“) weg. */
const tidy = s => { const t = s.trim(); return t.includes('(') === t.includes(')') ? t : t.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim(); };
const fold = s => s.toLocaleLowerCase('de-DE').replace(/[.!?\s]+/g, ' ').trim();

/* Trennung innerhalb eines Teils: „Nüsse oder Erdbeeren“, „Nüsse und Kiwi“, „Nüsse. Kiwi“ (nicht nach Abkürzungen wie „evtl.“) */
const WEAK = '\\s(?:und|sowie|oder|and|or)\\s|\\s*\\|\\s*|(?<=\\p{L}{3})(?<!(?<!\\p{L})(?:evtl|bzw|inkl|insb|usw|etc|ggf|max|min|allg|bes))[.!]\\s+'; // i18n-ok: Suchmuster
const FILLER = /^(?:so|so weiter|usw|etc|ähnlich(?:e[mnrs]?)?|similar)[.!]*$/iu; // i18n-ok: Suchmuster
/* Lebensmittel, die auch Nachname oder Nickname sein können: verdeckt hideNames nicht, wenn sie allein stehen */
const FOOD = /^(?:apfel|äpfel|birnen?|kirschen?|pflaumen?|pfirsich|erdbeeren?|himbeeren?|beeren?|kiwis?|mangos?|ananas|bananen?|orangen?|zitronen?|limetten?|oliven?|tomaten?|paprika|zwiebeln?|knoblauch|pfeffer|kümmel|zimt|ingwer|curry|hafer|hirse|reis|mais|linsen?|bohnen?|erbsen?|kohl|karotten?|möhren?|rettich|spinat|pilze?|honig|zucker|kakao|hopfen|wein|huhn|hahn|lamm|speck|apples?|cherry|cherries|pears?|plums?|berry|berries|olives?|rice|corn|beans?|pepper|ginger|honey|mushrooms?)$/iu; // i18n-ok: Suchmuster
/** Gruppen einer Angabe: bekannte Schlüssel, sonst der Text selbst (kurz) bzw. „sonst“ (ganzer Satz). */
export function groupsOf(text) {
  const out = new Map();
  for (const part of String(text).split(new RegExp('[,;/+&\\n]|' + WEAK, 'iu')).map(tidy).filter(x => /[\p{L}\d]/u.test(x) && !noAllergy(x) && !FILLER.test(x))) {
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
  for (const x of list.filter(y => !noAllergy(y.text))) for (const [key, text] of groupsOf(x.text)) { if (!g.has(key)) g.set(key, { key, text, items: [] }); g.get(key).items.push(x); }
  return [...g.values()].map(x => ({ ...x, n: persons(x.items) })).sort((a, b) => (a.key === 'sonst') - (b.key === 'sonst') || b.n - a.n || (a.text || a.key).localeCompare(b.text || b.key, 'de'));
}
/** Personen mit mehreren Allergien: [{ groups, n }] je Kombination, häufigste zuerst. So ist klar, dass dieselbe Person in mehreren Zeilen steht. */
export function combos(groups) {
  const by = new Map(), out = new Map();
  for (const g of groups) for (const x of g.items) { const w = x.who || x.name; if (!by.has(w)) by.set(w, new Set()); by.get(w).add(g); }
  for (const s of by.values()) if (s.size > 1) { const l = groups.filter(g => s.has(g)), k = l.map(g => g.key).join('|'); if (!out.has(k)) out.set(k, { groups: l, n: 0 }); out.get(k).n++; }
  return [...out.values()].sort((a, b) => b.n - a.n);
}
/**
 * Namen im Freitext verdecken („Max verträgt keine Nüsse“ → „[Name] verträgt keine Nüsse“), für Küchen-Links ohne Namen.
 * Wörter, die selbst ein Allergen sind (Nachname „Fisch“), und Angaben, die nur aus solchen Wörtern bestehen („Apfel“, „Nüsse oder Apfel“), bleiben: Eine Allergie darf nie verschwinden.
 */
export function hideNames(text, words) {
  const w = [...new Set((words || []).map(x => String(x || '').trim()).filter(x => x.length > 1 && !RULES.some(([, re]) => re.test(x))))].sort((a, b) => b.length - a.length);
  if (!w.length) return String(text || '');
  const re = new RegExp('(?<![\\p{L}\\d])(?:' + w.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')s?(?![\\p{L}\\d])', 'giu');
  const only = x => /[\p{L}\d]/u.test(x) && !/[\p{L}\d]/u.test(x.replace(re, '')), weak = new RegExp('(' + WEAK + ')', 'iu');
  return String(text || '').split(/([,;/+&\n])/).map(part => only(part) ? part
    : part.split(weak).map(x => only(x) && x.match(re).every(y => FOOD.test(y)) ? x : x.replace(re, '[Name]')).join('')).join(''); // i18n-ok: in beiden Sprachen gleich
}
export const persons = items => new Set(items.map(x => x.who || x.name)).size;
