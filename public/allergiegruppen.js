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
const NONE = /^(?:nein|nö|no|nope|nichts?|nix|nothing|n\s*\/?\s*a|x|alles\s+(?:gut|bestens|ok(?:ay)?)|(?:(?:ich habe|habe|hab|i have)\s+)?(?:keine?r?l?e?i?|none|no|not any)(?:\s+(?:mir\s+)?(?:bekannt(?:en?)?|known))?(?:\s+(?:allergien?|allergy|allergies|unverträglichkeit(?:en)?|intolerances?|besonderheiten?))*(?:\s+(?:bekannt|vorhanden|known))?)$/iu; // i18n-ok: Suchmuster
/* „Nein danke“, „keine, vielen Dank 🙂“: Höflichkeit und Smileys zählen nicht. Nur Gesichter und Gesten, nie Lebensmittel („keine 🥜“ ist eine Angabe). */
const POLITE = /(?<!\p{L})(?:(?:vielen|besten|herzlichen|lieben)\s+dank|dankeschön|danke(?:\s+(?:schön|sehr|dir|euch|der\s+nachfrage))?|thank\s+you|thanks|thx)(?!\p{L})|[\u{1F600}-\u{1F64F}\u{1F44C}\u{1F44D}\u{2764}\u{263A}\u{FE0F}\u{1F3FB}-\u{1F3FF}]/giu; // i18n-ok: Suchmuster
export const noAllergy = text => { const t = String(text ?? '').replace(POLITE, ' ').replace(/[.!?,;:()\-–—_*]+/g, ' ').replace(/\b(?:und|oder|and|or)\b/giu, ' ').replace(/\s+/g, ' ').trim(); return !t || NONE.test(t); };
/** Übrig gebliebene Klammer nach dem Trennen („Kirsche)“) weg. */
const tidy = s => { const t = s.trim(); return t.includes('(') === t.includes(')') ? t : t.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim(); };
const fold = s => s.toLocaleLowerCase('de-DE').replace(/[.!?\s–-]+/g, ' ').trim();

/* Trennung innerhalb eines Teils: „Nüsse oder Erdbeeren“, „Nüsse und Kiwi“, „Nüsse. Kiwi“ (nicht nach Abkürzungen wie „evtl.“) */
const WEAK = '\\s(?:und|sowie|oder|and|or)\\s|\\s*\\|\\s*|(?<=\\p{L}{3})(?<!(?<!\\p{L})(?:evtl|bzw|inkl|insb|usw|etc|ggf|max|min|allg|bes))[.!]\\s+'; // i18n-ok: Suchmuster
const FILLER = /^(?:so|so weiter|usw|etc|ähnlich(?:e[mnrs]?)?|similar)[.!]*$/iu; // i18n-ok: Suchmuster
/* Lebensmittel, die auch Name oder Nickname sein können: verdeckt hideNames nie still */
const FOOD = /^(?:apfel|äpfel|birnen?|kirschen?|pflaumen?|pfirsich|erdbeeren?|himbeeren?|beeren?|kiwis?|mangos?|ananas|bananen?|orangen?|zitronen?|limetten?|oliven?|tomaten?|paprika|zwiebeln?|knoblauch|pfeffer|kümmel|zimt|ingwer|curry|hafer|hirse|reis|mais|linsen?|bohnen?|erbsen?|kohl|karotten?|möhren?|rettich|spinat|pilze?|honig|zucker|kakao|hopfen|wein|huhn|hahn|lamm|speck|apples?|cherry|cherries|pears?|plums?|berry|berries|olives?|rice|corn|beans?|pepper|ginger|honey|mushrooms?|rosmarin|basilikum|thymian|petersilie|dill|salbei|minze|lavendel|vanille|safran|majoran|oregano|koriander|chilis?|kurkuma|anis|fenchel|lauch|porree|salat|gurken?|kürbis(?:se)?|brokkoli|spargel|rosinen?|trauben?|datteln?|feigen?|melonen?|papayas?|avocados?|quitten?|aprikosen?|holunder|brombeeren?|heidelbeeren?|johannisbeeren?|kastanien?|maronen?|hefe|essig|rind|schwein|ente|gans|pute|hase|hirsch|reh|wild|wurst|schinken|butter|bier|kaffee|tee|tofu|quinoa|kokos|rosemary|basil|thyme|parsley|sage|mint|lavender|vanilla|saffron|onions?|garlic|leeks?|grapes?|peach(?:es)?|lemons?|limes?|oranges?|melons?|dates?|figs?|raisins?|pork|beef|lamb|chicken|duck|goose|ham|yeast|vinegar|beer|coffee|tea)$/iu; // i18n-ok: Suchmuster
/* „Nüsse (auch Kiwi)“: Zutaten in Klammern zählen zusätzlich als eigene Angabe */
const inBrackets = (all, x) => [all, ...(x.match(/\p{L}+/gu) || []).filter(w => FOOD.test(w))].join(', ');
/** Gruppen einer Angabe: bekannte Schlüssel, sonst der Text selbst (kurz) bzw. „sonst“ (ganzer Satz). */
export function groupsOf(text) {
  const out = new Map();
  // „<b>fett</b>“: Auszeichnung zählt nicht zum Lebensmittel (der Schrägstrich darin ist kein Trenner)
  for (const part of String(text).replace(/<\/?[a-z][^<>]*>/giu, ' ').replace(/\(([^()]*)\)/gu, inBrackets).split(new RegExp('[,;/+&\\n]|' + WEAK, 'iu')).map(tidy).filter(x => /[\p{L}\d]/u.test(x) && !noAllergy(x) && !FILLER.test(x))) {
    if (HIDDEN.test(part)) continue;
    if (/^\[[^\]]*\]$/.test(part)) { out.set('sonst', ''); continue; } // verdeckte Stelle: als „Weitere Angaben“ zeigen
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
/* Selbst ein Lebensmittel („Fisch“, „Mandeln“) – nicht nur ein Name, der so anfängt („Fischer“, „Mandelbaum“) */
const isFood = w => FOOD.test(w) || RULES.some(([, re]) => { const m = w.match(re); return !!m && /^(?:e|n|en|s|es)?$/iu.test(w.slice(m.index + m[0].length)); });
const NAME = '[Name]', HIDDEN = /^\[(?:Name|Kontakt|Contact)\]$/; // i18n-ok: „[Name]“ ist in beiden Sprachen gleich; verdeckte Stellen sind keine Allergie
const PARTICLE = 'von|vom|van|zu|zum|zur|de|der|den|di|da|del|la|le'; // i18n-ok: Suchmuster
const TIGHT = new RegExp('^\\s*[-–]?\\s*(?:(?:' + PARTICLE + ')\\s+)*$', 'iu'), LOOSE = /^\s*(?:[,/&+]|und|and)\s*$/iu; // i18n-ok: Suchmuster
const AGAINST = /(?<!\p{L})(?:kein(?:e[mnrs]?)?|ohne|gegen|auf|no|without|against|to)\s+$/iu, BEARS = /^(?:\s*:|\s+(?:verträgt|leidet|reagiert|hat|ist|tolerates|suffers|has|is)(?!\p{L}))/iu, TITLE = /(?<!\p{L})(?:Frau|Herrn?|Familie|Mrs?|Ms)\.?\s+$/iu; // i18n-ok: Suchmuster
/* Kontaktdaten: Webadresse, E-Mail (auch „(at)“ und mit Leerzeichen um das @), @Name, Telefonnummer (mit +/0 am Anfang, amerikanisch, nach „Tel.“ oder ab 7 Ziffern am Stück) */
const CONTACT = new RegExp(['(?:https?:\\/\\/|www\\.)[^\\s,;]+', '[\\p{L}\\d._%+-]+\\s{0,3}@\\s{0,3}[\\p{L}\\d-]+(?:\\.[\\p{L}\\d-]+)*\\.\\p{L}{2,}', '[\\p{L}\\d._%+-]+(?:@|\\s?[(\\[{]\\s?at\\s?[)\\]}]\\s?)[\\p{L}\\d-]+(?:\\.[\\p{L}\\d-]+)*', W + '(?<!\\d)@[\\p{L}\\d._]{2,}', // i18n-ok: Suchmuster
  W + '(?<!\\d)(?:\\+|\\(?0)\\d?(?:[ \\u00a0()/.–-]{0,3}\\d){6,}', W + '(?<!\\d)\\(?\\d{3}\\)?[ .-]\\d{3}[ .-]\\d{4}(?!\\d)', W + '(?<!\\d)\\d{7,}(?!\\d)', // i18n-ok: Suchmuster
  '(?<=' + W + '(?:tel|telefon|handy|mobil|mobile|phone|whatsapp)[.: ]{0,3})\\d[\\d ()/.-]{2,}\\d'].join('|'), 'giu'); // i18n-ok: Suchmuster
const DATE = /^\d{1,2}\.\d{1,2}(?:\.(?:\d{4}|\d{2})?)?(?:\s*[-–]\s*\d{1,2}\.\d{1,2}(?:\.(?:\d{4}|\d{2})?)?)?$/; // „01.02.2027“, „09.30-12.00“ // i18n-ok: Suchmuster
/* Schreibweisen: „Müller“ = „Mueller“, „Weiß“ = „Weiss“, „René“ = „Rene“. Nur die Punkte weggelassen („Muller“, „Rüben“ bei Ruben) zählt als unsicher. */
const LIKE = { a: 'aàáâãåāăąä', e: 'eèéêëēėęě', i: 'iìíîïīı', o: 'oòóôõōőøö', u: 'uùúûūůűü', c: 'cçćč', n: 'nñńň', s: 'sśšş', z: 'zźżž', y: 'yýÿ', l: 'lł', d: 'dďđ', r: 'rř', t: 'tť', g: 'gğ' }; // i18n-ok: Suchmuster
const TWO = { ae: 'ae|ä|æ', oe: 'oe|ö|ø', ue: 'ue|ü', ss: 'ss|ß', ß: 'ss|ß', ä: 'ä|ae|a', æ: 'æ|ae|ä', ö: 'ö|oe|o', ø: 'ø|oe|ö|o', ü: 'ü|ue|u' }; // i18n-ok: Suchmuster
const PLAIN = Object.fromEntries(Object.entries(LIKE).flatMap(([k, l]) => [...l].map(c => [c, k])));
const lettersOf = w => w.toLocaleLowerCase('de-DE').match(/ae|oe|ue|ss|./gsu) || [];
const spellings = w => lettersOf(w).map(c => TWO[c] ? '(?:' + TWO[c] + ')' : LIKE[PLAIN[c]] ? '[' + LIKE[PLAIN[c]] + ']' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('');
const canon = w => lettersOf(w).map(c => ({ ä: 'ae', æ: 'ae', ö: 'oe', ø: 'oe', ü: 'ue', ß: 'ss' })[c] || PLAIN[c] || c).join(''); // i18n-ok: Suchmuster
/**
 * Namen und Kontaktdaten im Freitext verdecken („Max verträgt keine Nüsse“ → „[Name] verträgt keine Nüsse“), für Ausdruck und Küchen-Link ohne Namen.
 * Eine Allergie darf nie still verschwinden und ein Name nie still stehen bleiben: Lebensmittel („Apfel“) bleiben lesbar; steht ein Namenswort
 * allein oder ist unklar, ob es Name oder Zutat ist („Rosmarin, Nüsse“, „Lena Fisch“), kommt dort ask hin – die Küche fragt dann nach.
 * Fremde Namen, Spitznamen und Tippfehler kann die App nicht erkennen: Vor dem Weitergeben zeigt die Küchenseite deshalb die Fassung ohne Namen.
 */
export function hideNames(text, words, ask = '[verdeckt: bitte bei der Orga nachfragen]', contact = '[Kontakt]') { // i18n-ok: der Server gibt ask und contact übersetzt mit
  const raw = String(text || '').normalize('NFC').replace(/[\uE000-\uE002]/g, '');
  // Steckt ein Lebensmittel in der Adresse („nussfrei-lena@…“, „www.nussallergie.de“), verschwindet es nicht still
  const t = raw.replace(CONTACT, x => DATE.test(x) ? x : (/^(?:https?:|www\.)/iu.test(x) ? RULES.some(([, re]) => re.test(x)) : (x.match(/\p{L}+/gu) || []).some(isFood)) ? '\uE001' : '\uE002');
  const done = s => (/[\p{L}\d\uE001]/u.test(s) ? s : '\uE001').replace(/\uE000/g, NAME).replace(/\uE002/g, () => contact).replace(/\uE001/g, () => ask); // nur Name oder Kontakt angegeben: nachfragen
  const w = [...new Set((words || []).map(x => String(x || '').normalize('NFC').trim()).filter(x => x.length > 1 && !new RegExp('^(?:' + PARTICLE + ')$', 'iu').test(x)))].sort((a, b) => b.length - a.length);
  if (!w.length) return t === raw ? t : done(t);
  const exact = new Set(w.map(canon)), plainKey = x => canon(x).replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
  const re = new RegExp('(?<![\\p{L}\\d])(' + w.map(spellings).join('|') + ')s?(?![\\p{L}\\d])', 'giu');
  const hits = [...t.matchAll(re)].map(m => ({ at: m.index, end: m.index + m[0].length, key: plainKey(m[1]), food: isFood(m[0]) || isFood(m[1]), loose: !exact.has(canon(m[1])) }));
  if (!hits.length) return t === raw ? t : done(t);
  hits.forEach((a, i) => { const b = hits[i + 1], gap = b && t.slice(a.end, b.at); if (!b || a.key === b.key) return;
    if (!a.food && !b.food && (TIGHT.test(gap) || LOOSE.test(gap))) a.sure = b.sure = true; // „Lena Weber“, „Weber, Lena“, „Anna und Max“
    else if (a.food !== b.food && TIGHT.test(gap)) (a.food ? a : b).unsure = true; }); // „Lena Fisch“: ganzer Name oder Lena und Fisch?
  const seps = [...t.matchAll(new RegExp('[,;/+&\\n]|' + WEAK, 'giu'))].map(m => [m.index, m.index + m[0].length]);
  let out = '', pos = 0;
  for (const h of hits) {
    const left = Math.max(0, ...seps.filter(s => s[1] <= h.at).map(s => s[1])), right = Math.min(t.length, ...seps.filter(s => s[0] >= h.end).map(s => s[0]));
    const alone = !/[\p{L}\d]/u.test(t.slice(left, h.at) + t.slice(h.end, right));
    const to = h.food ? (h.unsure || BEARS.test(t.slice(h.end)) || TITLE.test(t.slice(0, h.at)) ? '\uE001' : t.slice(h.at, h.end)) : h.sure || !(h.loose || alone || AGAINST.test(t.slice(left, h.at))) ? '\uE000' : '\uE001';
    out += t.slice(pos, h.at) + to; pos = h.end;
  }
  out = (out + t.slice(pos)).replace(/[\uE000\uE001](?:\s*[-–]?\s*[\uE000\uE001])+/g, x => x.includes('\uE001') ? '\uE001' : '\uE000');
  return done(out);
}
export const persons = items => new Set(items.map(x => x.who || x.name)).size;
