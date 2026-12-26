// Seite des Küchen-Links (/c/<kürzel>/kueche#k=…): Essen je Mahlzeit, Allergien, Gerichte, Kochplan und Einkauf – nur zum Ansehen und Drucken.
// Der Schlüssel steht hinter „#“ (kommt so in kein Protokoll) und wird nirgends gespeichert. Nach dem Ende der Con wird die Seite geleert.
import { combos, groupAllergies, persons } from './allergiegruppen.js';
import { kitchenKit } from './kueche-teile.js';
import { T, tf, clk } from './verwaltung-i18n.js';
import { ALLERGEN_NOTE } from './verwaltung-rezepte.js';

const $ = id => document.getElementById(id), SLUG = location.pathname.split('/')[2], EVERY = 2 * 60e3;
const el = (tag, a, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a || {})) if (v !== null && v !== undefined && v !== false) { if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
};
let d = null, offline = false, endTimer = 0, tick = 0, msg = '';
const toast = (t, ms = 3500) => { const x = $('toast'); x.textContent = t; x.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { x.hidden = true; }, ms); };
const K = kitchenKit(() => ({ kitchen: d.kitchen, cooking: d.cooking, name: d.con.name, tz: d.con.timeZone, toast, names: d.names }));
const key = () => new URLSearchParams(location.hash.slice(1)).get('k') || '';
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: d.con.timeZone }); // i18n-ok: JJJJ-MM-TT

/** Alles weg: Link gesperrt oder Con vorbei. */
function wipe(text) {
  d = null; msg = text; clearInterval(tick); clearTimeout(endTimer); tick = 0;
  $('con-name').textContent = T('Küche'); $('con-when').textContent = ''; document.title = T('Küche');
  $('main').replaceChildren(el('div', { class: 'card vw-sec', role: 'alert' }, el('h2', { text: T('Hier gibt es nichts (mehr) zu sehen') }), el('p', { text }), el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft', type: 'button', onclick: load, text: T('Noch einmal versuchen') }))));
}
const over = () => d && Date.now() >= d.endMs;
const ended = () => wipe(T('Diese Con ist vorbei. Der Küchen-Link zeigt deshalb nichts mehr an.'));
async function load() {
  if (!key()) { wipe(T('Dieser Link ist unvollständig. Bitte den ganzen Küchen-Link öffnen, den du bekommen hast.')); return; }
  let res, body;
  try { res = await fetch('/api/c/' + SLUG + '/kueche', { headers: { 'x-kueche': key() }, cache: 'no-store' }); body = await res.json(); }
  catch {
    if (over()) { ended(); return; }
    offline = true; if (d) draw(); else wipe(T('Keine Verbindung. Bitte das Netz prüfen.')); return;
  }
  // Störung beim Server: den letzten Stand stehen lassen. Alles andere (gesperrt, vorbei, ausgeschaltet): leeren.
  if (!res.ok) { if (res.status >= 500 && d && !over()) { offline = true; draw(); } else wipe(body.error || T('Das hat nicht geklappt.')); return; }
  const open = d ? null : 1; d = body; offline = false; msg = '';
  if (open) { clearInterval(tick); tick = setInterval(() => { if (!document.hidden) load(); }, EVERY); }
  // Wecker fürs Ende der Con (liegt es Wochen hin, stellt ihn ein späteres Laden)
  clearTimeout(endTimer); const left = d.endMs - Date.now(); if (left < 2 ** 30) endTimer = setTimeout(ended, Math.max(0, left));
  draw();
}

const DN = { normal: T('normal'), veg: T('vegetarisch'), vegan: T('vegan') };
function mealBox(day, c) {
  const time = (d.essen[day] || {})[c.meal], menu = ((d.menu || {})[day] || {})[c.meal] || {}, al = K.mealAllergies(c);
  const slot = d.cooking && d.cooking.selfCater ? d.cooking.slots.find(x => x.day === day && x.meal === c.meal) : null;
  const recs = d.cooking ? d.cooking.recipes.filter(r => r.day === day && r.meal === c.meal) : [], items = Object.keys(DN).filter(k => menu[k]);
  const MODE = { kochen: T('Wir kochen gemeinsam'), bestellen: T('Wird bestellt'), selbst: T('Jeder für sich') };
  const extra = [];
  if (items.length) extra.push(el('ul', { class: 'kue-menu' }, items.map(k => el('li', null, k !== 'normal' || items.length > 1 ? el('b', { text: DN[k] + ': ' }) : null, el('span', { translate: 'no', text: menu[k] })))));
  if (slot) {
    extra.push(el('p', { class: 'kue-small' }, el('b', { text: MODE[slot.mode] }), slot.note ? el('span', { translate: 'no', text: ' – ' + slot.note }) : null));
    const who = x => (x.team ? '👥 ' : '') + [x.name, x.text].filter(Boolean).join(': ');
    const l = (slot.mode === 'kochen' ? slot.cooks : slot.mode === 'bestellen' ? slot.orders : []), shown = l.filter(x => x.name || x.text);
    if (shown.length) extra.push(el('ul', { class: 'kue-menu' }, shown.map(x => el('li', { translate: 'no', text: who(x) }))));
  }
  for (const r of recs) {
    const n = K.eaters(day, c.meal, r.target), at = K.allergenTxt(r);
    extra.push(el('details', { class: 'kue-rec' }, el('summary', null, el('b', { translate: 'no', text: '🍲 ' + r.title }), el('small', { text: tf('für {*} ({*})', n, K.TARGET[r.target]) })),
      el('p', { class: 'kue-small', text: tf('Allergene: {*}', at || T('keine erkannt')) + '. ' + ALLERGEN_NOTE }),
      el('ul', { class: 'kue-menu' }, K.scaled(r, n).map(it => el('li', { translate: 'no', text: [K.qtyTxt(it.amount, it.unit), it.name].filter(Boolean).join(' ') }))),
      r.steps.length ? el('ol', { class: 'kue-menu' }, r.steps.map(t => el('li', { translate: 'no', text: t }))) : null, r.note ? el('p', { class: 'kue-small', translate: 'no', text: r.note }) : null));
  }
  return el('div', { class: 'kue-meal' },
    el('div', { class: 'kue-h' }, el('div', { class: 'kue-hl' }, el('h3', { text: K.KNAMES[c.meal] }), time ? el('span', { class: 'kue-time', translate: 'no', text: clk(time) }) : null),
      el('span', { class: 'kue-n' }, el('b', { text: String(c.total) }), ' ' + K.pers(c.total).replace(/^\d+\s/, ''))),
    c.total ? el('p', { class: 'kue-split' }, el('span', { text: tf('{*} normal', c.normal) }), el('span', { class: c.veg ? 'on' : '', text: tf('{*} vegetarisch', c.veg) }), el('span', { class: c.vegan ? 'on' : '', text: tf('{*} vegan', c.vegan) })) : null,
    al ? el('p', { class: 'kue-al' }, el('b', { text: '🌾 ' + tf('{*} davon mit Allergie:', al.n) }), ' ' + al.txt) : null, extra);
}
function dayCard(x) {
  const ms = x.meals.filter(c => c.offered || c.total); if (!ms.length) return null;
  const now = x.date === today();
  return el('section', { class: 'card vw-sec kue-day' + (now ? ' now' : '') }, el('h2', null, K.dayLong(x.date), now ? el('span', { class: 'badge', text: T('Heute') }) : null), ms.map(c => mealBox(x.date, c)));
}
function allergies() {
  const a = d.kitchen.allergies, ds = d.kitchen.diets, gs = groupAllergies(a), cs = combos(gs), sick = new Set(a.map(x => x.who));
  const by = x => el('li', null, el('span', { class: 'al-name', translate: 'no', text: x.name }), x.text ? el('b', { translate: 'no', text: ' ' + x.text }) : null, x.info || x.when ? el('small', { text: ' ' + [x.info, x.when].filter(Boolean).join(' · ') }) : null);
  const row = (t, n, also, kids, own) => el('li', { class: 'kue-row' }, el('span', null, el('b', { text: t, translate: own ? 'no' : null }), el('span', { class: 'al-n', text: K.pers(n) }), also.length ? el('small', { class: 'al-also', text: also.join(' · ') }) : null), kids);
  return [
    a.length ? el('section', { class: 'allergy-list' }, el('h2', { text: tf('🌾 Allergien – zusammen {*}', K.pers(persons(a))) }), el('p', { class: 'al-note', text: K.sumTxt() }),
      el('ul', { class: 'al' }, gs.map(g => row(K.gName(g), g.n, K.alsoTxt(g, cs), d.names ? el('ul', { class: 'kue-who' }, g.items.map(by)) : K.wording(g) ? el('small', { class: 'kue-txt' }, T('Angegeben: '), el('span', { translate: 'no', text: K.wording(g) })) : null, !!g.text))),
      cs.length ? el('p', { class: 'al-note' }, el('b', { text: T('Mehrere Allergien zugleich:') }), ' ' + cs.map(c => K.pers(c.n) + ': ' + c.groups.map(K.gName).join(' + ')).join(' · ') + '. ' + T('Diese Personen stehen oben in mehreren Zeilen.')) : null,
      d.names ? null : el('p', { class: 'al-note', text: T('Zusammengefasst nach Stichworten. Entscheidend ist der Wortlaut unter „Angegeben“.') }))
      : el('p', { class: 'help', text: T('🌾 Keine Allergien angegeben (Anmeldung und Essensabfragen).') }),
    ds.length ? el('section', { class: 'allergy-list diet-list' }, el('ul', { class: 'al' }, [['vegan', T('🌱 Vegan')], ['veg', T('🥕 Vegetarisch')]].map(([k, t]) => { const l = ds.filter(x => x.diet === k), s = persons(l.filter(x => sick.has(x.who))); /* i18n-ok: Datenwert */
      return l.length ? row(t, persons(l), s ? [tf('{*} davon mit Allergie', s)] : [], d.names ? el('ul', { class: 'kue-who' }, l.map(by)) : null) : null; }))) : null];
}
function draw() {
  if (over()) { ended(); return; }
  const open = new Set([...document.querySelectorAll('#main details[open]')].map(x => x.querySelector('summary').textContent)), y = scrollY;
  const loc = window.CV?.locale || 'de-DE', f = (x, o) => new Date(x + 'T12:00:00Z').toLocaleDateString(loc, { timeZone: 'UTC', ...o });
  $('con-name').textContent = d.con.name; document.title = T('Küche') + ' – ' + d.con.name;
  $('con-when').textContent = T('Küche') + ' · ' + f(d.con.firstDay, { day: 'numeric', month: 'numeric' }) + ' – ' + f(d.con.lastDay, { day: 'numeric', month: 'numeric', year: 'numeric' });
  const btn = (t, cls, fn) => el('button', { class: 'btn ' + cls, type: 'button', onclick: fn, text: t }), t0 = today(), past = d.kitchen.days.filter(x => x.date < t0), next = d.kitchen.days.filter(x => x.date >= t0);
  const stamp = clk(new Date(d.stampMs).toLocaleString(loc, { timeZone: d.con.timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit' })), pastCards = past.map(dayCard).filter(Boolean);
  const rec = d.cooking && d.cooking.recipes.length;
  $('main').replaceChildren(...[
    offline ? el('div', { class: 'warn', role: 'status', text: tf('Gerade keine Verbindung – Stand von {*}.', stamp) }) : null,
    el('div', { class: 'actions kue-top' }, btn(T('Übersicht drucken'), 'btn-primary', () => K.printKitchen(d.names)), rec || (d.cooking && d.cooking.selfCater) ? btn(T('Kochplan drucken'), 'btn-soft', K.printCookPlan) : null,
      rec ? btn(T('Einkaufsliste drucken'), 'btn-soft', K.printShopping) : null, el('span', { class: 'help', text: tf('Stand: {*}. Aktualisiert sich von selbst.', stamp) })),
    ...allergies(), ...next.map(dayCard),
    pastCards.length ? el('details', { class: 'kue-past' }, el('summary', { text: T('Vergangene Tage') }), pastCards) : null,
    d.kitchen.days.some(x => x.meals.some(c => c.offered || c.total)) ? null : el('p', { class: 'help', text: T('Noch kein Essen geplant.') }),
    el('p', { class: 'help', text: T('Nur zum Ansehen. Fehlt etwas oder stimmt etwas nicht? Bitte bei der Orga melden.') })].filter(Boolean));
  for (const x of document.querySelectorAll('#main details')) if (open.has(x.querySelector('summary').textContent)) x.open = true;
  scrollTo(0, y);
}
addEventListener('hashchange', () => { d = null; load(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && (d || msg)) { if (over()) ended(); load(); } });
addEventListener('pageshow', e => { if (e.persisted) { if (over()) ended(); load(); } });
load();
