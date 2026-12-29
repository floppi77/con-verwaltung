// Küche: alles, was Verwaltung und Küchen-Link gemeinsam brauchen – Mengen hochrechnen, Einkaufsliste, Kochplan, Zählung und die Ausdrucke dazu.
// C() liefert den jetzigen Stand: { kitchen, cooking, stampMs, name, tz, toast, names, fresh } (names: false = Seite ohne Namen; stampMs: von wann die Zahlen sind;
// fresh(mitKochen) lädt neu, false = ging nicht, der alte Stand bleibt).
import { ALLERGEN_NOTE, scaleNote } from './verwaltung-rezepte.js';
import { combos, groupAllergies, persons } from './allergiegruppen.js';
import { PAPER, T, tf, pluralT, tH, htmlLang, printBar, pageFootCss, clk } from './verwaltung-i18n.js';

export function kitchenKit(C) {
  const dayLong = d => new Date(d + 'T12:00:00Z').toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const AL_NAMES = { nuss: T('Nüsse'), milch: T('Milch & Laktose'), gluten: T('Gluten & Getreide'), ei: T('Ei'), fisch: T('Fisch'), meer: T('Meeresfrüchte'), soja: T('Soja'), sellerie: T('Sellerie'), senf: T('Senf'),
    sesam: T('Sesam'), lupine: T('Lupine'), sulfit: T('Sulfite'), fruktose: T('Fruktose'), histamin: T('Histamin'), sonst: T('Weitere Angaben') };
  const KNAMES = { fruehstueck: T('Frühstück'), mittag: T('Mittagessen'), abend: T('Abendessen') };
  const MEALN = { fruehstueck: T('Frühstück'), mittag: T('Mittagessen'), abend: T('Abendessen') };
  const TARGET = { alle: T('alle Mitessenden'), normal: T('nur „normal“ (ohne vegetarisch/vegan)'), veg: T('nur vegetarisch'), vegan: T('nur vegan'), vegveg: T('vegetarisch und vegan') };
  const COUNT_UNITS = ['Stück', 'Packung', 'Dose', 'Glas', 'Flasche', 'Bund']; // i18n-ok: Einheiten stehen so in den Rezepten; angezeigt wird T(einheit)
  /** Mitessende einer Mahlzeit laut Küchenzählung, je nach Zielgruppe des Rezepts. */
  function eaters(day, meal, target) {
    const d = C().kitchen && C().kitchen.days.find(x => x.date === day), c = d && d.meals.find(x => x.meal === meal);
    if (!c) return 0;
    return target === 'normal' ? c.normal : target === 'veg' ? c.veg : target === 'vegan' ? c.vegan : target === 'vegveg' ? c.veg + c.vegan : c.total;
  }
  /** Menge hochrechnen und sinnvoll runden: g/ml auf 5 bzw. 10, ab 1000 in kg/l; Stück, Dosen … ganze; EL/TL halbe. */
  const toBase = (a, u) => u === 'kg' ? [a * 1000, 'g'] : u === 'l' ? [a * 1000, 'ml'] : [a, u];
  /** Einheit in der Mehrzahl: 2 Dosen, 3 Zehen (Abkürzungen wie EL und g bleiben). */
  const UNITS = { Dose: 'Dosen', Zehe: 'Zehen', Packung: 'Packungen', Prise: 'Prisen', Handvoll: 'Handvoll', Flasche: 'Flaschen', Glas: 'Gläser', Tasse: 'Tassen', Scheibe: 'Scheiben', Beutel: 'Beutel', Becher: 'Becher', Kopf: 'Köpfe', Zweig: 'Zweige', Blatt: 'Blätter', Stange: 'Stangen', Knolle: 'Knollen' }; // i18n-ok: Einheiten
  const unitTxt = (n, u) => T(n > 1 && UNITS[u] || u);
  function qtyTxt(a, u) {
    if (u === 'nach Bedarf' /* i18n-ok: Einheit */) return T('nach Bedarf');
    if (a === null || a === undefined || Number.isNaN(a)) return u === 'Stück' /* i18n-ok: Einheit */ ? '' : T(u);
    let [x, v] = toBase(Math.max(0, a), u); if (!x) return '0 ' + unitTxt(0, v); // niemand isst mit
    if (v === 'g' || v === 'ml') { x = x >= 100 ? Math.ceil(x / 10 - 1e-9) * 10 : Math.ceil(x / 5 - 1e-9) * 5; return x >= 1000 ? (Math.ceil(x / 100 - 1e-9) / 10).toLocaleString((window.CV?.locale || 'de-DE')) + (v === 'g' ? ' kg' : ' l') : x + ' ' + T(v); }
    if (COUNT_UNITS.includes(v)) { const n = Math.ceil(x - 1e-9); return n + ' ' + unitTxt(n, v); }
    if (['EL', 'TL', 'Prise', 'Handvoll'].includes(v)) { const n = Math.ceil(x * 2 - 1e-9) / 2; return n.toLocaleString((window.CV?.locale || 'de-DE')) + ' ' + unitTxt(n, v); } // i18n-ok: Einheiten
    return (Math.ceil(x * 10 - 1e-9) / 10).toLocaleString((window.CV?.locale || 'de-DE')) + ' ' + T(v);
  }
  /** Zutaten eines Rezepts für n Personen (allgemeine Liste: feste Mengen). */
  const scaled = (r, n) => r.items.map(it => ({ name: it.name, unit: it.unit, pantry: !!it.pantry, amount: it.amount === null ? null : (r.base ? it.amount * n / r.base : it.amount) }));
  /** Alles zusammengezählt (gleicher Name und gleiche Einheit, g/kg und ml/l zusammen). */
  function totals(lists) {
    const m = new Map();
    for (const it of lists.flat()) {
      const [a, u] = it.amount === null ? [null, it.unit] : toBase(it.amount, it.unit), key = it.name.trim().toLowerCase() + '|' + u;
      const o = m.get(key) || { name: it.name.trim(), unit: u, amount: null };
      if (a !== null) o.amount = (o.amount || 0) + a;
      m.set(key, o);
    }
    // Dieselbe Zutat einmal mit und einmal ohne Menge („Salz“): nur eine Zeile
    const withQty = new Set([...m.values()].filter(o => o.amount !== null).map(o => o.name.toLowerCase()));
    return [...m.values()].filter(o => o.amount !== null || !withQty.has(o.name.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }
  const slotTitle = x => dayLong(x.day) + ' · ' + MEALN[x.meal];
  /** Einkaufsliste: je Mahlzeit (hochgerechnet), allgemein und gesamt. */
  function shoppingLists() {
    const per = C().cooking.slots.filter(x => x.mode === 'kochen').map(x => ({ x, recipes: C().cooking.recipes.filter(r => r.day === x.day && r.meal === x.meal).map(r => { const n = eaters(x.day, x.meal, r.target); return { r, n, items: scaled(r, n) }; }) })).filter(p => p.recipes.length);
    const general = C().cooking.recipes.filter(r => !r.day).map(r => ({ r, items: scaled(r, 0) }));
    const all = [...per.flatMap(p => p.recipes.map(q => q.items)), ...general.map(g => g.items)].flat();
    return { per, general, total: totals(all.filter(it => !it.pantry)), pantry: totals(all.filter(it => it.pantry)) };
  }
  /** Allergene einer Zeile für die Druckseiten: „Milch, Ei · kann enthalten: Sesam“ (Namen der Allergene übersetzt). */
  const allergenTxt = r => [r.allergens.map(T).join(', '), r.maybe.length ? tf('kann enthalten: {*}', r.maybe.map(T).join(', ')) : ''].filter(Boolean).join(' · ');
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const stampTxt = () => clk(new Date(C().stampMs || Date.now()).toLocaleString((window.CV?.locale || 'de-DE'), { timeZone: C().tz, day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
  /**
   * Ausdruck immer mit dem neuesten Stand: Das Fenster öffnet sich sofort (sonst sperrt es der Browser), dann kommen frische Daten.
   * Ohne Verbindung wird der ältere Stand gedruckt – mit seiner echten Uhrzeit und einem Hinweis auf dem Blatt.
   */
  async function printFresh(withCooking, write) {
    const { toast, fresh } = C(), w = window.open('', '_blank'); if (!w) { toast(T('Bitte Pop-ups für diese Seite erlauben.'), 6000); return; }
    w.document.write('<!doctype html><html lang="' + htmlLang() + '"><head><meta charset="utf-8"><title>' + esc(T('Lädt …')) + '</title></head><body><p style="font:12pt system-ui,sans-serif;margin:16px">' + esc(T('Lädt …')) + '</p></body></html>'); w.document.close();
    let old = false, timer = 0;
    try { old = (await Promise.race([fresh(withCooking), new Promise(ok => { timer = setTimeout(() => ok(false), 10e3); })])) === false; }
    catch (e) { if (e.status && e.status < 500) { w.close(); toast(e.message, 6000); return; } old = true; } // gesperrt oder abgemeldet: nichts drucken
    clearTimeout(timer); if (w.closed) return;
    w.document.open(); write(w, old ? '<p style="border:2px solid #b00020;color:#b00020;padding:6px 8px;margin:0 0 10px;font-size:11pt"><b>' + esc(tf('Achtung: Stand von {*}. Der neueste Stand ließ sich gerade nicht laden.', stampTxt())) + '</b></p>' : '');
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* Knopf */ } }, 300);
  }
  const printShopping = () => printFresh(true, (w, note) => {
    const L = shoppingLists(), row = it => '<tr><td class="box">☐</td><td>' + esc(qtyTxt(it.amount, it.unit)) + '</td><td>' + esc(it.name) + (it.pantry ? ' ' + tH('<span class="m">(Vorrat)</span>') : '') + '</td></tr>';
    const al = r => r.allergens && (r.allergens.length || r.maybe.length) ? tH('<p class="m">Allergene: {*}</p>', allergenTxt(r)) : '';
    const table = items => '<table><tbody>' + items.map(row).join('') + '</tbody></table>';
    w.document.write('<!doctype html><html lang="' + htmlLang() + '"><head><meta charset="utf-8"><title>' + esc(T('Einkaufsliste')) + '</title><style>body{font:11pt system-ui,sans-serif;margin:14mm}.m{color:#555}h1{font-size:16pt;margin:0 0 4px}h2{font-size:13pt;margin:16px 0 4px}h3{font-size:11pt;margin:10px 0 2px}table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #ccc;padding:4px 6px;vertical-align:top}td.box{width:18px}td:nth-child(2){width:110px;white-space:nowrap}.noprint{margin-bottom:10px}@media print{.noprint{display:none}body{margin:0}}@page{size:' + PAPER.size + ';margin:12mm}</style></head><body>' + printBar() + note +
      tH('<h1>Einkaufsliste · {*}</h1><p>Mengen hochgerechnet auf die Mitessenden (Stand {*}). Gerundet auf handliche Mengen.</p>', C().name, stampTxt()) +
      (L.per.length ? '<p class="m">' + esc(ALLERGEN_NOTE) + '</p>' : '') +
      '<h2>' + esc(T('Alles zusammen')) + '</h2>' + (L.total.length ? table(L.total) : tH('<p>Noch keine Rezepte.</p>')) +
      (L.pantry.length ? tH('<h2>Aus dem Vorrat: vorher prüfen</h2><p class="m">Salz, Öl, Gewürze … meist schon da; nur kaufen, was fehlt.</p>') + table(L.pantry) : '') +
      (L.general.length ? '<h2>' + esc(T('Allgemein')) + '</h2>' + L.general.map(g => '<h3>' + esc(g.r.title) + '</h3>' + table(g.items)).join('') : '') +
      (L.per.length ? '<h2>' + esc(T('Je Mahlzeit')) + '</h2>' + L.per.map(p => '<h3>' + esc(slotTitle(p.x)) + '</h3>' + p.recipes.map(q => tH('<p><b>{*}</b>: für {*} ({*}; Rezept für {*})</p>', q.r.title, pluralT(q.n, 'Person', 'Personen'), TARGET[q.r.target], q.r.base) + al(q.r) + table(q.items)).join('')).join('') : '') +
      '</body></html>');
  });
  const printCookPlan = () => printFresh(true, (w, note) => {
    const MODE = { kochen: T('Wir kochen gemeinsam'), bestellen: T('Wird bestellt'), selbst: T('Jeder für sich') };
    const recs = x => C().cooking.recipes.filter(r => r.day === x.day && r.meal === x.meal).map(r => { const n = eaters(x.day, x.meal, r.target);
      return '<div class="rec">' + tH('<h3>{*} <span class="m">für {*} ({*})</span></h3>', r.title, n, TARGET[r.target]) +
        (r.allergens.length || r.maybe.length ? tH('<p class="al">Allergene: {*}</p>', allergenTxt(r)) : '') +
        '<p>' + scaled(r, n).map(it => esc((qtyTxt(it.amount, it.unit) ? qtyTxt(it.amount, it.unit) + ' ' : '') + it.name)).join(' · ') + '</p>' +
        (r.steps.length ? '<ol>' + r.steps.map(t => '<li>' + esc(t) + '</li>').join('') + '</ol>' : '') + (r.note ? '<p class="m">' + esc(scaleNote(r.note, r.base, n)) + '</p>' : '') + '</div>'; }).join('');
    w.document.write('<!doctype html><html lang="' + htmlLang() + '"><head><meta charset="utf-8"><title>' + esc(T('Kochplan')) + '</title><style>body{font:11pt system-ui,sans-serif;margin:14mm}h1{font-size:16pt;margin:0 0 6px}h2{font-size:12pt;margin:14px 0 2px}h3{font-size:11pt;margin:8px 0 2px}.rec{border-left:3px solid #ccc;padding-left:8px;margin:6px 0;break-inside:avoid}.al{border:1px solid #e0a040;border-radius:6px;padding:2px 6px;display:inline-block;margin:2px 0}ol{margin:4px 0 0 18px;padding:0}ul{margin:4px 0 0 18px;padding:0}.m{color:#555}.noprint{margin-bottom:10px}@media print{.noprint{display:none}body{margin:0}}@page{size:' + PAPER.size + ';margin:12mm}</style></head><body>' + printBar() + note +
      tH('<h1>Kochplan und Bestellungen · {*}</h1>', C().name) + '<p class="m">' + esc(tf('Stand {*}', stampTxt())) + ' · ' + esc(ALLERGEN_NOTE) + '</p>' +
      C().cooking.slots.map(x => tH('<h2>{*} <span class="m">· {*} · {*} essen mit</span></h2>', slotTitle(x), MODE[x.mode], eaters(x.day, x.meal, 'alle')) + (x.note ? '<p>' + esc(x.note) + '</p>' : '') +
        (x.mode === 'kochen' ? (x.cooks.length ? '<ul>' + x.cooks.map(c => '<li>' + (c.team ? tH('<b>Kochteam:</b>') + ' ' : '') + esc(c.name) + (c.text ? ' – ' + esc(c.text) : '') + '</li>').join('') + '</ul>' : tH('<p class="m">Noch niemand eingetragen.</p>')) + recs(x) : '') +
        (x.mode === 'bestellen' ? (x.orders.length ? '<ul>' + x.orders.map(o => '<li>' + esc(o.name) + (o.text ? ': ' + esc(o.text) : '') + '</li>').join('') + '</ul>' : tH('<p class="m">Noch keine Bestellwünsche.</p>')) : '')).join('') +
      '</body></html>');
  });
  const cellTxt = c => !c.offered && !c.total ? '–' : c.total + (c.veg || c.vegan ? ' (' + [c.veg ? tf('{*} veg.', c.veg) : '', c.vegan ? tf('{*} vegan', c.vegan) : ''].filter(Boolean).join(', ') + ')' : '');
  const gName = g => g.text || AL_NAMES[g.key];
  const pers = n => pluralT(n, 'Person', 'Personen');
  /** „1 davon auch: Ei, Milch & Laktose“ – dieselbe Person steht dann in mehreren Zeilen. */
  const shorten = (l, max) => (l.length > max + 1 ? l.slice(0, max).join(', ') + ' ' + tf('und {*} weitere', l.length - max) : l.join(', '));
  /** max: am Bildschirm höchstens drei nennen – der ganze Wortlaut steht direkt darunter bzw. unter „Mehr“; auf dem Ausdruck alle. */
  const alsoTxt = (g, cs, max = 3) => cs.filter(c => c.groups.includes(g)).map(c => tf('{*} davon auch: {*}', c.n, shorten(c.groups.filter(x => x !== g).map(gName), max)));
  /* ---------- Je Tag statt über die ganze Con: Zusammengezählt wirkt es, als säßen alle gleichzeitig am Tisch ---------- */
  const dayShort = d => new Date(d + 'T12:00:00Z').toLocaleDateString((window.CV?.locale || 'de-DE'), { weekday: 'short', timeZone: 'UTC', ...(C().kitchen.days.length > 7 ? { day: 'numeric' } : {}) }).replace(',', '');
  /** Alles, was an einem Tag gegessen wird: Mahlzeiten und Rückfragen „stattdessen“ oder „zusätzlich“ (Pizza, Grillen). */
  const allOf = d => [...d.meals, ...(d.extras || [])];
  /** Die meisten bei einer Mahlzeit; at(Mahlzeit) → Anzahl. */
  const peak = at => Math.max(0, ...C().kitchen.days.flatMap(d => allOf(d).map(at)));
  /** Aufeinanderfolgende Tage mit gleicher Anzahl zusammengefasst: „Do: 1 · Fr: 2 · Sa–So: 1“ (je Tag die größte Mahlzeit). */
  function perDay(at, count = true) {
    const out = [];
    C().kitchen.days.forEach((d, i) => { const n = Math.max(0, ...allOf(d).map(at)), l = out[out.length - 1]; if (!n) return; if (l && l.n === n && l.to === i - 1) l.to = i; else out.push({ n, from: i, to: i }); });
    const name = i => dayShort(C().kitchen.days[i].date);
    return out.map(x => name(x.from) + (x.to > x.from ? '–' + name(x.to) : '') + (count ? ': ' + x.n : '')).join(count ? ' · ' : ', ');
  }
  /** Zählt bei einer Mahlzeit nur diese Einträge (Allergie-Gruppe, einzelne Person). */
  const among = items => { const w = new Set(items.map(x => x.who)); return c => (c.special || []).filter(x => w.has(x)).length; };
  const DIET = { veg: c => c.veg || 0, vegan: c => c.vegan || 0 };
  /** „2 Personen“ oder – an verschiedenen Tagen verschiedene Leute – „höchstens 2 je Mahlzeit“. */
  const howMany = (n, at) => { const m = peak(at); return m && m < n ? tf('höchstens {*} je Mahlzeit', m) : pers(n); };
  const whenTxt = (n, at) => { const m = peak(at); return (perDay(at) || T('zurzeit bei keiner Mahlzeit')) + (m && m < n ? ', ' + tf('zusammen {*} verschiedene Personen', n) : ''); };
  /** Wann eine Person mitisst: „isst Do–So mit“. */
  const eatsOn = x => { const t = perDay(among([x]), false); return t ? tf('isst mit: {*}', t) : T('isst zurzeit nicht mit'); };
  const alTitle = a => tf('🌾 Allergien · {*}', howMany(persons(a), among(a)));
  /** Gerichte in einer Zeile: „Gulasch, vegetarisch: Linsen-Dal“ */
  const DN = { normal: '', veg: T('vegetarisch') + ': ', vegan: T('vegan') + ': ' }, dishTxt = (menu, day, meal) => { const m = ((menu || {})[day] || {})[meal] || {}; return Object.keys(DN).filter(k => m[k]).map(k => DN[k] + m[k]).join(', '); };
  /** So wird gezählt, in einem Satz. */
  const countTxt = () => C().kitchen.fullDays ? T('Gezählt in vollen Tagen: Wer mit Essen angemeldet und an einem Tag da ist, zählt bei jeder Mahlzeit dieses Tages.') : T('Gezählt genau nach An- und Abreise.');
  const leftTxt = () => { const n = C().kitchen.pollOnly || 0; return n ? tf(n === 1 ? '{*} Person steht nur in einer Rückfrage ohne festgelegte Bedeutung und ist hier nicht mitgezählt.' : '{*} Personen stehen nur in Rückfragen ohne festgelegte Bedeutung und sind hier nicht mitgezählt.', n) : ''; };
  /** Wie die Zahl entsteht: „45 laut Anmeldung, 3 abgemeldet“. Leer, wenn keine Rückfrage etwas geändert hat. */
  const breakdown = c => !c.off && !c.moved && !c.plus ? '' : [c.reg ? tf('{*} laut Anmeldung', c.reg) : '', c.off ? tf('{*} abgemeldet', c.off) : '', c.moved ? tf(c.moved === 1 ? '{*} isst etwas anderes' : '{*} essen etwas anderes', c.moved) : '',
    c.plus ? tf(!c.reg ? '{*} laut Rückfrage' : c.plus === 1 ? '{*} kommt dazu' : '{*} kommen dazu', c.plus) : ''].filter(Boolean).join(', ');
  /** „statt Abendessen“, „zusätzlich, Mittagessen“ */
  const extraTxt = x => x.meal === 'ganztag' ? (x.kind === 'statt' ? T('statt aller Mahlzeiten an diesem Tag') : T('zusätzlich, ganzer Tag')) : tf(x.kind === 'statt' ? 'statt {*}' : 'zusätzlich, {*}', KNAMES[x.meal]);
  /** Kopf über Allergien und Ernährungsformen: wie viele wirklich essen, damit niemand die Zeilen zusammenzählt. */
  function sumTxt() {
    const a = C().kitchen.allergies || [], n = C().kitchen.eaters || 0, m = peak(c => c.total), out = persons(a) - persons(a.filter(x => x.eats));
    return [!n ? '' : m < n ? tf('Je Mahlzeit essen höchstens {*} Personen, über die ganze Con {*} verschiedene.', m, n) : tf(n === 1 ? 'Insgesamt isst {*} Person mit.' : 'Insgesamt essen {*} Personen mit.', n),
      T('Wer Allergien hat, vegetarisch oder vegan isst, ist darin schon enthalten. Das sind keine zusätzlichen Personen.'),
      out ? tf(out === 1 ? '{*} Person mit Allergie isst nach jetzigem Stand nicht mit.' : '{*} Personen mit Allergie essen nach jetzigem Stand nicht mit.', out) : ''].filter(Boolean).join(' ');
  }
  /**
   * Übersicht: je Tag ein Block, je Mahlzeit eine Zeile mit Personen, vegetarisch, vegan und Allergie in festen Spalten. Sind alle Mahlzeiten eines Tages gleich,
   * steht der Tag in einer Zeile. Antippen zeigt, wer worauf achten muss, und was o.extra zu dieser Mahlzeit liefert (Gerichte, Rezepte …).
   * o: { days, today, time(tag, mahlzeit), dishes(tag, mahlzeit), extra(tag, zelle) → Elemente, notes(zelle) → Texte, open: Map }
   */
  function overview(el, o) {
    const k = C().kitchen, sick = new Set((k.allergies || []).map(x => x.who)), any = f => k.days.some(d => allOf(d).some(f));
    const al = c => (c.special || []).filter(x => sick.has(x)).length;
    const cols = [any(c => c.veg) && ['veg', '🥕', T('veg.'), T('vegetarisch'), DIET.veg], any(c => c.vegan) && ['vegan', '🌱', T('vegan'), T('vegan'), DIET.vegan], any(al) && ['al', '🌾', T('Allergie'), T('mit Allergie'), al]].filter(Boolean);
    const sr = t => el('span', { class: 'sr-only', text: t }), li = (...x) => el('li', null, x);
    const who = c => {
      const at = new Set(c.special || []), sicks = (k.allergies || []).filter(x => at.has(x.who)), diet = d => (k.diets || []).filter(x => x.diet === d && at.has(x.who));
      if (C().names === false) return sicks.length ? el('p', { class: 'kue-al' }, el('b', { text: '🌾 ' + tf('{*} davon mit Allergie:', al(c)) }), ' ' + mealAllergies(c).txt) : null;
      const names = (icon, l) => l.length ? li(icon + ' ', el('span', { translate: 'no', text: [...new Map(l.map(x => [x.who, x.name])).values()].join(', ') })) : null;
      return at.size ? el('ul', { class: 'ko-who' }, sicks.map(x => li('🌾 ', el('span', { translate: 'no' }, x.name + ': ', el('b', { text: x.text })))), names('🥕', diet('veg')), names('🌱', diet('vegan'))) : null;
    };
    const answers = c => [c.no ? tf(c.no === 1 ? '{*} hat bei der Anmeldung „Nein“ gesagt' : '{*} haben bei der Anmeldung „Nein“ gesagt', c.no) : '', c.open ? tf(c.open === 1 ? '{*} hat noch nicht geantwortet und zählt mit' : '{*} haben noch nicht geantwortet und zählen mit', c.open) : ''];
    const row = (day, title, sub, ms, head) => {
      const c = ms[0], more = [...answers(c), ...(o.notes ? o.notes(c) : [])].filter(Boolean), body = [who(c), ...ms.flatMap(m => o.extra && !c.id ? o.extra(day, m) : [])].filter(Boolean), key = day + '|' + (head ? '' : c.id || c.meal);
      const line = [el('span', { class: 'ko-t' }, el(head ? 'h3' : 'b', { text: title, translate: c.id ? 'no' : null }), head && day === o.today ? el('span', { class: 'badge', text: T('Heute') }) : null, sub ? el('small', { translate: 'no', text: sub }) : null, more.length ? el('small', { text: more.join(' · ') }) : null),
        el('span', { class: 'ko-n' }, String(c.total), sr(' ' + pers(c.total).replace(/^\d+\s/, ''))), ...cols.map(([id, , , t, f]) => el('span', { class: 'ko-c ko-' + id + (f(c) ? ' on' : '') }, f(c) ? [String(f(c)), sr(' ' + t)] : el('span', { 'aria-hidden': 'true', text: '–' })))];
      if (!body.length) return el('div', { class: 'ko-r' }, line, el('span', { class: 'ko-x' }));
      const d = el('details', { class: 'ko-d', 'data-k': key }, el('summary', { class: 'ko-r' }, line, el('span', { class: 'ko-x', 'aria-hidden': 'true' })), el('div', { class: 'ko-b' }, body));
      if (o.open.get(key)) d.open = true; d.addEventListener('toggle', () => o.open.set(key, d.open)); return d;
    };
    const sig = c => JSON.stringify([c.total, c.veg, c.vegan, c.no, c.open, c.reg, c.off, c.moved, c.plus, c.offered, [...(c.special || [])].sort()]);
    const block = d => {
      const ms = d.meals.filter(c => c.offered || c.total), more = (d.extras || []).map(x => row(d.date, x.title, extraTxt(x), [x])); if (!ms.length && !more.length) return null;
      const time = c => { const t = o.time(d.date, c.meal); return t ? clk(t) : ''; }, dishes = c => o.dishes ? o.dishes(d.date, c.meal) : '';
      const one = ms.length && ms.every(c => sig(c) === sig(ms[0]) && !dishes(c) && !(o.extra && o.extra(d.date, c).length));
      return el('section', { class: 'ko-day' + (d.date === o.today ? ' now' : ''), 'aria-label': dayLong(d.date) }, one ? [row(d.date, dayLong(d.date), ms.map(c => [KNAMES[c.meal], time(c)].filter(Boolean).join(' ')).join(' · '), ms, true), more]
        : [el('div', { class: 'ko-h' }, el('h3', { text: dayLong(d.date) }), d.date === o.today ? el('span', { class: 'badge', text: T('Heute') }) : null), ms.map(c => row(d.date, KNAMES[c.meal], [time(c), dishes(c)].filter(Boolean).join(' · '), [c])), more]);
    };
    const blocks = o.days.map(block).filter(Boolean); if (!blocks.length) return null;
    return el('div', { class: 'ko' + (cols.length > 2 ? ' ko-w' : ''), style: '--kc:' + cols.length }, el('div', { class: 'ko-r ko-top', 'aria-hidden': 'true' }, el('span', { class: 'ko-t' }), el('span', { class: 'ko-n', text: T('Personen') }), cols.map(([, i, t]) => el('span', { class: 'ko-c' }, el('i', { text: i }), t)), el('span', { class: 'ko-x' })), blocks);
  }
  /** Allergien bei genau einer Mahlzeit: „🌾 3 Personen: Nüsse 2, Ei 2“ (leer: keine). */
  function mealAllergies(c, all = C().kitchen.allergies || []) {
    const at = new Set(c.special || []), l = all.filter(x => at.has(x.who));
    return l.length ? { n: persons(l), txt: groupAllergies(l).map(g => gName(g) + ' ' + g.n).join(', ') } : null;
  }
  /** Allergien für den Ausdruck ohne Namen: Namen im Freitext verdeckt (beim Küchen-Link macht das schon der Server). */
  const nameless = () => (C().kitchen.allergies || []).map(x => x.plain === undefined ? x : { ...x, text: x.plain });
  /** Wortlaut einer Gruppe: „Nüsse oder Erdbeeren“, „Erdnuss“. Leer, wenn die Zeile selbst schon der Wortlaut ist. */
  const same = (a, b) => a.trim().toLocaleLowerCase('de-DE') === b.trim().toLocaleLowerCase('de-DE');
  const wording = g => g.text && g.items.every(x => same(x.text, g.text)) ? '' : [...new Set(g.items.map(x => x.text))].map(t => (window.CV?.lang === 'en' ? '“' + t + '”' : '„' + t + '“')).join(', ');
  /** Ausdruck ohne Namen: Allergiegruppen und Ernährungsformen mit Anzahl. Der Wortlaut steht immer dabei: Stichworte allein könnten eine Allergie übersehen. */
  function countsHtml(esc) {
    const a = nameless(), ds = C().kitchen.diets || [], gs = groupAllergies(a), cs = combos(gs), sick = new Set(a.map(x => x.who)), cnt = (n, at) => [howMany(n, at), whenTxt(n, at)];
    const tab = (head, color, bg, rows) => '<h2 style="font-size:14pt;margin:16px 0 6px;color:' + color + '">' + esc(head) + '</h2><table style="width:auto;min-width:55%"><tbody>' +
      rows.map(([t, c, also, more]) => '<tr><td style="background:' + bg + '"><b>' + esc(t) + '</b>' + (more ? '<br><small>' + esc(T('Angegeben: ')) + esc(more) + '</small>' : '') + '</td><td><span style="white-space:nowrap">' + esc(c[0]) + '</span><br><small>' + esc(c[1]) + '</small></td>' + (rows.some(r => r[2].length) ? '<td><small>' + also.map(esc).join('<br>') + '</small></td>' : '') + '</tr>').join('') + '</tbody></table>';
    return (a.length ? tab(alTitle(a), '#7a3e00', '#fff3e0', gs.map(g => [gName(g), cnt(g.n, among(g.items)), alsoTxt(g, cs, Infinity), wording(g)])) +
        (cs.length ? '<p style="margin-top:6px;color:#111"><b>' + esc(T('Mehrere Allergien zugleich:')) + '</b> ' + cs.map(c => esc(pers(c.n) + ': ' + c.groups.map(gName).join(' + '))).join(' · ') + '. ' + esc(T('Diese Personen stehen oben in mehreren Zeilen.')) + '</p>' : '') +
        '<p style="margin-top:6px">' + esc(T('Zusammengefasst nach Stichworten. Entscheidend ist der Wortlaut unter „Angegeben“.') + (C().names === false ? '' : ' ' + T('Wer es ist, steht auf dem Ausdruck mit Namen.'))) + '</p>' : tH('<p>Keine Allergien angegeben.</p>')) +
      (ds.length ? tab(T('🌱 Vegan und 🥕 vegetarisch'), '#2e6b1f', '#eaf5e4', ['vegan', 'veg'].map(d => { const l = ds.filter(x => x.diet === d), s = persons(l.filter(x => sick.has(x.who))); return [d === 'vegan' ? T('vegan') : T('vegetarisch'), persons(l) ? cnt(persons(l), DIET[d]) : null, s ? [tf('{*} davon mit Allergie', s)] : []]; }).filter(x => x[1])) : ''); /* i18n-ok: Datenwert */
  }
  /** Ausdruck: Rückfragen „stattdessen“ und „zusätzlich“ als eigene Tabelle unter den Mahlzeiten. */
  function extrasHtml(names, plainA) {
    const l = C().kitchen.days.flatMap(d => (d.extras || []).map(x => ({ d, x }))); if (!l.length) return '';
    return '<h2 style="font-size:14pt;margin:16px 0 6px">' + esc(T('Stattdessen und zusätzlich')) + '</h2><table><tbody>' + l.map(({ d, x }) => { const al = !names && mealAllergies(x, plainA);
      return '<tr><td><b>' + esc(x.title) + '</b><br><small>' + esc(dayLong(d.date) + ' · ' + extraTxt(x)) + '</small></td><td><b>' + x.total + '</b>' + (x.total ? '<br><small>' + esc(tf('{*} normal · {*} veg. · {*} vegan', x.normal, x.veg, x.vegan)) + '</small>' : '') + (al ? '<br><small>🌾 ' + esc(pers(al.n) + ': ' + al.txt) + '</small>' : '') + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  /** Ausdruck der Küche: mit Namen (Listen je Person) oder ohne (nur Gruppe und Anzahl, z. B. für fremdes Küchenpersonal). */
  const printKitchen = names => printFresh(false, (w, note) => {
    const plainA = nameless();
    const stamp = stampTxt();
    w.document.write('<!doctype html><html lang="' + htmlLang() + '"><head><meta charset="utf-8"><title>' + esc(T('Küche')) + '</title><style>@page{size:' + PAPER.size + ' landscape;margin:12mm 12mm 14mm;' + pageFootCss(tf('{*} · Küche · Stand {*}', C().name, stamp)) + '}tr{break-inside:avoid}body{font:11pt/1.35 system-ui,sans-serif;color:#111;margin:16px}h1{font-size:17pt;margin:0 0 2px}p{margin:0 0 12px;color:#555;font-size:9.5pt}' + /* i18n-ok: Druckseite */
      'table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:7px;text-align:left}th{background:#eee}td.na{color:#999;text-align:center}.noprint{margin:0 0 12px}@media print{.noprint{display:none}body{margin:0}}</style></head><body>' +
      tH('<div class="noprint"><script src="/druckseite.js" defer></script><button data-drucken>Drucken / als PDF sichern</button> <span style="font-size:12px;color:#555">{*} quer. Zeigt der Druckdialog hochkant (z. B. Safari am iPad), dort „Querformat“ wählen.</span></div>', PAPER.size) + note + tH('<h1>Küche: Essen je Mahlzeit</h1><p>{*} · Stand {*} · normal + vegetarisch + vegan = gesamt</p>', C().name, stamp) +
      '<table><thead><tr><th>' + esc(T('Tag')) + '</th>' + Object.values(KNAMES).map(n => '<th>' + esc(n) + '</th>').join('') + '</tr></thead><tbody>' +
      C().kitchen.days.map(d => '<tr><th>' + esc(dayLong(d.date)) + '</th>' + d.meals.map(c => cellTxt(c) === '–' ? '<td class="na">–</td>' : '<td><b>' + c.total + '</b>' + (c.total ? '<br><small>' + esc(tf('{*} normal · {*} veg. · {*} vegan', c.normal, c.veg, c.vegan)) + '</small>' : '') + (breakdown(c) ? '<br><small>' + esc(breakdown(c)) + '</small>' : '') + (!names && mealAllergies(c, plainA) ? '<br><small>🌾 ' + esc(pers(mealAllergies(c, plainA).n) + ': ' + mealAllergies(c, plainA).txt) + '</small>' : '') + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>' + extrasHtml(names, plainA) + '<p style="margin:10px 0 0;color:#111"><b>' + esc(sumTxt()) + '</b> ' + esc([countTxt(), leftTxt()].filter(Boolean).join(' ')) + (!names && plainA.length ? ' ' + esc(T('Genaue Angaben zu den Allergien stehen weiter unten.')) : '') + '</p>' + (!names ? countsHtml(esc) : ((C().kitchen.allergies || []).length ? '<h2 style="font-size:14pt;margin:16px 0 6px;color:#7a3e00">' + esc(alTitle(C().kitchen.allergies)) + '</h2><table><thead><tr><th>' + esc(T('Name')) + '</th><th>' + esc(T('Allergie')) + '</th><th>' + esc(T('Wann / Essen')) + '</th></tr></thead><tbody>' +
        C().kitchen.allergies.map(x => '<tr><td><b>' + esc(x.name) + '</b></td><td style="background:#fff3e0"><b>' + esc(x.text) + '</b></td><td>' + esc(x.info) + '</td></tr>').join('') + '</tbody></table>' : tH('<p>Keine Allergien angegeben.</p>')) +
      ((C().kitchen.diets || []).length ? '<h2 style="font-size:14pt;margin:16px 0 6px;color:#2e6b1f">' + esc(T('🌱 Vegan und 🥕 vegetarisch')) + '</h2><table><thead><tr><th>' + esc(T('Name')) + '</th><th>' + esc(T('Essen')) + '</th><th>' + esc(T('Wann')) + '</th></tr></thead><tbody>' +
        C().kitchen.diets.map(x => '<tr><td><b>' + esc(x.name) + '</b></td><td style="background:#eaf5e4"><b>' + esc(x.diet === 'vegan' ? T('vegan') : T('vegetarisch')) + '</b></td><td>' + esc(x.info) + '</td></tr>').join('') + '</tbody></table>' : '')) + '</body></html>');
  });
  return { AL_NAMES, KNAMES, MEALN, TARGET, dayLong, gName, pers, alsoTxt, sumTxt, countTxt, leftTxt, alTitle, howMany, whenTxt, eatsOn, among, DIET, dishTxt, overview, breakdown, extraTxt, wording, mealAllergies, eaters, qtyTxt, scaled, slotTitle, shoppingLists, allergenTxt, printShopping, printCookPlan, printKitchen };
}
