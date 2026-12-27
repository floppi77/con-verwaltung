/**
 * Allergendatenbank: die 14 Hauptallergene der EU-Lebensmittelinformationsverordnung (LMIV, Anhang II)
 * und eine Zuordnung typischer Zutaten. „allergens“ = steckt sicher drin, „maybe“ = steckt oft drin (Fertigprodukte: Packung prüfen).
 * Die Zuordnung ist eine Hilfe beim Eintragen, keine Garantie – maßgeblich ist immer die Zutatenliste auf der Packung.
 */
export const ALLERGENS = [
  { key: 'Gluten', label: 'Glutenhaltiges Getreide', info: 'Weizen, Dinkel, Roggen, Gerste, Hafer – Nudeln, Brot, Mehl, Paniermehl, Spätzle, Couscous, Bulgur, Bier' },
  { key: 'Krebstiere', label: 'Krebstiere', info: 'Garnelen, Shrimps, Krabben, Hummer, Scampi' },
  { key: 'Ei', label: 'Eier', info: 'Eier, Mayonnaise, Eiernudeln, Spätzle, Pfannkuchenteig, manche Backwaren' },
  { key: 'Fisch', label: 'Fisch', info: 'Fisch, Thunfisch, Sardellen, Fischsoße, Worcestersoße' },
  { key: 'Erdnüsse', label: 'Erdnüsse', info: 'Erdnüsse, Erdnussbutter, Erdnussöl, manche asiatischen Soßen' },
  { key: 'Soja', label: 'Soja', info: 'Tofu, Sojasoße, Sojadrink, Tempeh, Miso, Edamame' },
  { key: 'Milch', label: 'Milch (einschließlich Laktose)', info: 'Milch, Sahne, Butter, Käse, Quark, Joghurt, Frischkäse, Schmand' },
  { key: 'Schalenfrüchte', label: 'Schalenfrüchte (Nüsse)', info: 'Mandeln, Haselnüsse, Walnüsse, Cashews, Pistazien, Pekannüsse, Macadamia, Paranüsse' },
  { key: 'Sellerie', label: 'Sellerie', info: 'Knollen- und Stangensellerie, Brühe, Gewürzmischungen, Würstchen' },
  { key: 'Senf', label: 'Senf', info: 'Senf, Dressings, Mayonnaise, Currypulver, Würstchen' },
  { key: 'Sesam', label: 'Sesam', info: 'Sesam, Tahin, Sesamöl, Brötchen und Fladenbrot mit Sesam' },
  { key: 'Sulfite', label: 'Schwefeldioxid und Sulfite', info: 'Wein, Essig, Trockenobst, manche Fertigprodukte' },
  { key: 'Lupinen', label: 'Lupinen', info: 'Lupinenmehl, Lupinenprodukte (z. B. in glutenfreiem Gebäck)' },
  { key: 'Weichtiere', label: 'Weichtiere', info: 'Muscheln, Tintenfisch, Calamari, Oktopus, Austern' },
] as const;
export type AllergenKey = typeof ALLERGENS[number]['key'];
export const ALLERGEN_KEYS: string[] = ALLERGENS.map(a => a.key);

/** Zutat → Allergene. Muster gegen den kleingeschriebenen Zutatennamen (ohne die Ausnahmen in „not“). */
export const ALLERGEN_RULES: { re: string; not?: string; a?: string[]; m?: string[] }[] = [
  { re: 'nudel|spaghetti|penne|fusilli|farfalle|makkaroni|maccheroni|tagliatelle|lasagne|pasta|spätzle|gnocchi|knödel|weizen|dinkel|roggen|gerste|hafer|couscous|bulgur|grieß|paniermehl|semmel|brezel|brezn|croissant|brioche|ciabatta|focaccia|pumpernickel|pita\\b|bagel|brot|baguette|brötchen|toast|tortilla|wraps?\\b|pizzateig|blätterteig|croutons|röstzwiebel|seitan|\\bbier\\b|keks|zwieback', not: 'glutenfrei|kichererbsenmehl|reismehl|maismehl', a: ['Gluten'] },
  { re: '(?<!kichererbsen|reis|mais|mandel|buchweizen)mehl', not: 'glutenfrei', a: ['Gluten'] },
  { re: 'garnele|shrimp|krabbe|hummer|scampi|languste|krebs', a: ['Krebstiere'] },
  { re: 'eier|\\bei\\b|eigelb|eiweiß|mayonnaise|\\bmayo\\b|spätzle|pfannkuchen', a: ['Ei'] },
  { re: 'fisch|lachs|thunfisch|sardelle|sardine|hering|forelle|kabeljau|seelachs|makrele|anchovis', not: 'tintenfisch', a: ['Fisch'] },
  { re: 'worcester', m: ['Fisch'] },
  { re: 'erdnuss', a: ['Erdnüsse'] },
  { re: 'soja|tofu|tempeh|edamame|miso', a: ['Soja'] },
  { re: 'sojaso(ß|ss)e|sojasauce|teriyaki', m: ['Gluten'] },
  { re: 'milch|sahne|butter|käse|quark|joghurt|jogurt|schmand|crème fraîche|creme fraiche|mozzarella|feta|parmesan|pecorino|emmentaler|gouda|mascarpone|ricotta|kefir|ghee|molke|rahm|cheddar|halloumi|gorgonzola|camembert|\\bbrie\\b|gruy[eè]re|raclette|manchego|roquefort|provolone|burrata|edamer|tilsiter|emmental|grana padano|skyr',
    not: 'kokosmilch|hafermilch|sojamilch|mandelmilch|reismilch|erbsenmilch|pflanzen|vegan|erdnussbutter|kokosrahm|mandelbutter|cashewbutter', a: ['Milch'] },
  { re: 'mandel|haselnuss|walnuss|cashew|pistazie|pekannuss|macadamia|paranuss|nussmus', a: ['Schalenfrüchte'] },
  { re: 'sellerie', a: ['Sellerie'] },
  { re: 'brühe|bouillon|fond\\b|gewürzmischung|curry(pulver)?|würstchen|wurst|speck|gyros|suppengrün', m: ['Sellerie'] },
  { re: 'senf', a: ['Senf'] },
  { re: 'currypulver|würstchen|wurst|mayonnaise|dressing|remoulade|ketchup', m: ['Senf'] },
  { re: 'sesam|tahin', a: ['Sesam'] },
  { re: 'fladenbrot|brötchen|burger|bagel', m: ['Sesam'] },
  { re: '(?<!sch)wein|sherry', not: 'weintraube|weinbeere', a: ['Sulfite'] },
  { re: 'essig|trockenobst|getrocknete (aprikosen|tomaten)|rosinen|balsamico', not: 'weinessig', m: ['Sulfite'] },
  { re: 'lupine', a: ['Lupinen'] },
  { re: 'muschel|tintenfisch|calamar|oktopus|auster|schnecke|sepia', a: ['Weichtiere'] },
];
const compiled = ALLERGEN_RULES.map(r => ({ re: new RegExp(r.re, 'iu'), not: r.not ? new RegExp(r.not, 'iu') : null, a: r.a || [], m: r.m || [] }));
const order = (xs: Iterable<string>) => ALLERGEN_KEYS.filter(k => new Set(xs).has(k));

/** Allergene einer Zutat nach der Tabelle. */
export function allergensFor(name: string): { allergens: string[]; maybe: string[] } {
  const n = name.toLocaleLowerCase('de-DE'), a = new Set<string>(), m = new Set<string>();
  for (const r of compiled) if (r.re.test(n) && !(r.not && r.not.test(n))) { r.a.forEach(x => a.add(x)); r.m.forEach(x => m.add(x)); }
  return { allergens: order(a), maybe: order([...m].filter(x => !a.has(x))) };
}
/** Liste aus der Eingabe: nur bekannte Allergene, in fester Reihenfolge. */
export const allergenList = (v: unknown): string[] | null => Array.isArray(v) ? order(v.map(String).filter(x => ALLERGEN_KEYS.includes(x))) : null;
/** Allergene eines Rezepts: was sicher drin ist, und was nur vielleicht (ohne das Sichere). */
export function recipeAllergens(items: { allergens?: string[]; maybe?: string[] }[]) {
  const a = order(items.flatMap(i => i.allergens || [])), m = order(items.flatMap(i => i.maybe || []).filter(x => !a.includes(x)));
  return { allergens: a, maybe: m };
}
