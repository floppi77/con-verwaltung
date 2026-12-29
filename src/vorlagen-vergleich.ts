import { settingsOf, type ConRow } from './con';
import { money, moneyLocale } from './currency';
import { type Lang, tf, to12h } from './i18n/i18n';
import { CON_LABELS } from './orga';
import { AUTO_DAYS, STEPS, STEP_NAME } from './purge';
import { nameKey } from './rules';
import { themeOf, SCHEMES } from './theme';
import { zonedParts } from './tz';
import { MODULE_INFO, modulesOf } from './modulkatalog';
import { DEFAULT_CANCEL_NOTE, REG_LABELS, defaultRegSettings, remindList, type RegSettings } from './module/anmeldung/registration';
import { EMPTY_TRAVEL } from './module/anmeldung/recht';
import { MEALS } from './module/pinnwand/extras';
import { MEAL_LABEL, mealTimeMode } from './module/pinnwand/programm';
import { BUILTINS, quickPicksOf } from './module/pinnwand/quickpicks';
import { partLabel } from './module/protokoll/historie';
import { backupTermText } from './sicherung-texte';
import { wayName } from './zahlwege';
import type { Snapshot } from './vorlagen';
// @ts-ignore – reines JavaScript-Modul (auch im Browser)
import { REISE_FRAGEN } from '../public/laender.js';

/**
 * Zwei Vorlagen bzw. Cons vergleichen (nur lesend, rein: ohne Datenbank).
 * Termine zählen relativ zum ersten Tag, weil eine Vorlage beim Anlegen verschoben wird.
 * Verglichen wird, was beim Anlegen übernommen wird; fehlende Werte gelten wie die Vorgabe.
 */
type Row = Record<string, any>;
/** only: gibt es nur auf einer Seite (side); switch: Schalter, nur auf einer Seite an (side) */
export interface CompareRow { what: string; a: string; b: string; long?: boolean; kind?: 'only' | 'switch'; side?: 'a' | 'b' }
export interface CompareGroup { /** deutscher Titel als feste Kennung, unabhängig von der Sprache */ key: string; title: string; rows: CompareRow[] }

const TITLES = ['Allgemeines', 'Module', 'Anmeldung', 'Preise & Zahlung', 'Übernachtung & Zimmer', 'Essen', 'Räume & Tische', 'Programm', 'Texte'] as const;
type Title = typeof TITLES[number];
const DIET: Record<string, string> = { normal: 'Normal', veg: 'vegetarisch', vegan: 'vegan' };
const MODE: Record<string, string> = { kochen: 'gemeinsam kochen', bestellen: 'wird bestellt', selbst: 'jeder für sich' };
const ACCESS: Record<string, string> = { all: 'Alle', invite: 'Nur mit Einladung', phase: 'Erst Einladung, dann alle' };
const MEAL_RULE: Record<string, string> = { included: 'immer dabei', required: 'immer dabei', optional: 'wählbar', none: 'keine' };

const dayNo = (d: string) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5);
const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x) ?? '';

export function compareSnapshots(a: Snapshot, b: Snapshot, L: Lang, clock12 = false): { groups: CompareGroup[]; same: number } {
  const groups = new Map<Title, CompareRow[]>(TITLES.map(t => [t, []]));
  let same = 0;
  const T = (s: string, ...v: (string | number)[]) => tf(s, L, ...v);
  const onOff = (v: unknown) => T(v ? 'an' : 'aus');
  const leer = () => T('leer');
  const num = (n: number) => n.toLocaleString(moneyLocale(L));
  const eur = (c: unknown) => money(Number(c) || 0, L);
  const list = (v: string[]) => v.join(', ') || T('keine');
  const clock = (s: string) => clock12 ? to12h(s) : s;
  const days = (s: Snapshot) => dayNo(s.lastDay) - dayNo(s.firstDay) + 1;
  const nDays = (n: number) => n === 1 ? T('1 Tag') : T('{*} Tage', n);

  /** Eine Angabe vergleichen: ka/kb entscheiden über Gleichheit, ta/tb werden angezeigt. */
  const cmp = (g: Title, what: string, ka: unknown, kb: unknown, ta: string, tb: string, long = false) => {
    const x = stable(ka ?? ''), y = stable(kb ?? '');
    if (x === y) { if (x !== '""') same++; return; }
    const on = T('an'), off = T('aus'), sw = (ta === on && tb === off) || (ta === off && tb === on);
    groups.get(g)!.push({ what, a: ta, b: tb, ...(long ? { long: true } : {}), ...(sw && !long ? { kind: 'switch' as const, side: ta === on ? 'a' as const : 'b' as const } : {}) });
  };
  /** Angabe, bei der die Anzeige selbst der Vergleichswert ist. */
  const txt = (g: Title, what: string, ta: string, tb: string) => cmp(g, what, ta, tb, ta, tb);
  /** Freier Text von Menschen. */
  const free = (g: Title, what: string, x: unknown, y: unknown, long = false) => {
    const s = (v: unknown) => String(v ?? '').replace(/\r\n?/g, '\n').trim();
    cmp(g, what, s(x), s(y), s(x) || leer(), s(y) || leer(), long);
  };
  /** Nur auf einer Seite vorhanden. */
  const only = (g: Title, what: string, inA: boolean) => groups.get(g)!.push({ what, a: T(inA ? 'dabei' : 'nicht dabei'), b: T(inA ? 'nicht dabei' : 'dabei'), kind: 'only', side: inA ? 'a' : 'b' });
  /** Listen über den Namen zuordnen; gleiche Namen mehrfach: der Reihe nach. */
  const byName = <X>(g: Title, x: X[], y: X[], key: (i: X) => string, label: (i: X) => string, fields: (p: X, q: X, what: (f: string) => string) => void) => {
    const index = (l: X[]) => { const n = new Map<string, number>(); return new Map(l.map(i => { const k = key(i), c = n.get(k) || 0; n.set(k, c + 1); return [k + '\u0000' + c, i]; })); };
    const A = index(x), B = index(y);
    for (const [k, p] of A) {
      const q = B.get(k);
      if (q === undefined) only(g, label(p), true); else { same++; fields(p, q, f => label(p) + ': ' + T(f)); }
    }
    for (const [k, q] of B) if (!A.has(k)) only(g, label(q), false);
  };

  /* ---------- Termine relativ zum ersten Tag ---------- */
  const offset = (s: Snapshot, date: string) => dayNo(date) - dayNo(s.firstDay);
  const dayTxt = (off: number) => off >= 0 ? T('{*}. Tag', off + 1) : off === -1 ? T('1 Tag vorher') : T('{*} Tage vorher', -off);
  const atTxt = (s: Snapshot, date: string, time: string) => T('{*}, {*}', dayTxt(offset(s, date)), clock(T('{*} Uhr', time)));
  /** „JJJJ-MM-TT HH:MM“ */
  const stamp = (s: Snapshot, v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v) ? atTxt(s, v.slice(0, 10), v.slice(11)) : leer();
  const msTxt = (s: Snapshot, v: unknown) => { if (typeof v !== 'number' || v <= 0) return leer(); const p = zonedParts(v, s.tz); return atTxt(s, p.date, p.clock); };

  const sa = a.settings, sb = b.settings, ca = settingsOf({ settings: JSON.stringify(sa) }), cb = settingsOf({ settings: JSON.stringify(sb) });
  const reg = (s: Snapshot): RegSettings => {
    const d = defaultRegSettings({ slug: '' }), r = (s.reg || {}) as Row;
    return { ...d, ...r, meals: { ...d.meals, ...(r.meals || {}) }, prices: { ...d.prices, ...(r.prices || {}) }, travel: { ...EMPTY_TRAVEL, ...(r.travel || {}) }, remindDays: remindList(r.remindDays ?? d.remindDays) } as RegSettings;
  };
  const ra = reg(a), rb = reg(b);
  const regLabel = (k: string) => T((REG_LABELS[k] || k).replace('|€', ''));
  const conLabel = (k: string) => T(CON_LABELS[k] || partLabel('set.' + k));

  /* ---------- Allgemeines ---------- */
  const G: Title = 'Allgemeines';
  txt(G, T('Dauer'), nDays(days(a)), nDays(days(b)));
  free(G, conLabel('subtitle'), a.subtitle, b.subtitle);
  free(G, conLabel('place'), ca.place, cb.place);
  txt(G, T('Zeitzone'), a.tz, b.tz);
  const theme = (v: string) => { const t = themeOf(v); return SCHEMES[t] ? T(SCHEMES[t].label) : T('eigene Farben ({*})', t.split(',').join(', ')); };
  cmp(G, conLabel('theme'), themeOf(ca.theme), themeOf(cb.theme), theme(ca.theme), theme(cb.theme));
  for (const k of ['logoUrl', 'faviconUrl'] as const) {
    const x = ca[k], y = cb[k], name = k === 'logoUrl' ? 'eigenes Logo' : 'eigenes Favicon';
    cmp(G, conLabel(k), x, y, T(x ? name : 'keins'), T(!y ? 'keins' : x ? 'anderes ' + name : name));
  }
  const nameMode = (s: Row) => T(s.nameMode === 'nick' ? 'Nicknamen' : 'Vor- und Nachname');
  txt(G, conLabel('nameMode'), nameMode(sa), nameMode(sb));
  const closed = (s: Row) => typeof s.boardClosed === 'boolean' ? onOff(s.boardClosed) : T('automatisch');
  txt(G, conLabel('boardClosed'), closed(sa), closed(sb));
  free(G, T('Ansprechpersonen (Aushang)'), sa.printContact, sb.printContact);
  for (const k of STEPS) {
    const d = (s: Row) => { const n = Number(s.autoPurge?.[k]); return (AUTO_DAYS as readonly number[]).includes(n) ? (n === 1 ? T('1 Tag nach der Con') : T('{*} Tage nach der Con', n)) : T('aus'); };
    txt(G, T('Automatisch löschen') + ': ' + T(STEP_NAME[k]), d(sa), d(sb));
  }

  /* ---------- Module ---------- */
  const ma = modulesOf({ settings: JSON.stringify(sa) }), mb = modulesOf({ settings: JSON.stringify(sb) });
  for (const m of MODULE_INFO) txt('Module', T(m.title), onOff(ma[m.id]), onOff(mb[m.id]));

  /* ---------- Anmeldung ---------- */
  const R: Title = 'Anmeldung';
  const flag = (g: Title, k: keyof RegSettings, dflt: boolean) => txt(g, regLabel(k), onOff(ra[k] === undefined ? dflt : ra[k]), onOff(rb[k] === undefined ? dflt : rb[k]));
  const count = (g: Title, k: 'maxDayGuests' | 'nightPlaces' | 'maxWaitlist', none: string) => {
    const f = (r: RegSettings) => r[k] === null || r[k] === undefined ? T(none) : num(r[k]!);
    txt(g, regLabel(k), f(ra), f(rb));
  };
  for (const k of ['opensAt', 'closesAt', 'editUntil'] as const) txt(R, regLabel(k), stamp(a, ra[k]), stamp(b, rb[k]));
  txt(R, regLabel('access'), T(ACCESS[ra.access] || ACCESS.all), T(ACCESS[rb.access] || ACCESS.all));
  txt(R, regLabel('publicFrom'), stamp(a, ra.publicFrom), stamp(b, rb.publicFrom));
  txt(R, regLabel('remindDays'), list(ra.remindDays.map(String)), list(rb.remindDays.map(String)));
  txt(R, regLabel('admission'), onOff(ra.admission !== 'auto'), onOff(rb.admission !== 'auto'));
  for (const k of ['dayGuests', 'overnight', 'minors'] as const) flag(R, k, true);
  count(R, 'maxDayGuests', 'ohne Grenze');
  count(R, 'nightPlaces', 'aus den Zimmern');
  count(R, 'maxWaitlist', 'ohne Grenze');
  flag(R, 'genderDiverse', false);
  flag(R, 'askGender', true);
  flag(R, 'askSmoker', true);
  flag(R, 'privacyOff', false);

  /* ---------- Preise & Zahlung ---------- */
  const P: Title = 'Preise & Zahlung';
  for (const k of ['dayGuest', 'dayGuestMeals', 'night', 'nightMeals'] as const) cmp(P, regLabel('prices.' + k), ra.prices[k] || 0, rb.prices[k] || 0, eur(ra.prices[k]), eur(rb.prices[k]));
  flag(P, 'priceByType', true);
  const tariff = (t: Row) => t.kind === 'percent' ? '−' + t.amount + ' %' : T(t.per === 'once' ? '−{*} einmal' : '−{*} pro Nacht/Tag', eur(t.amount));
  byName(P, ra.tariffs || [], rb.tariffs || [], t => nameKey(t.label), t => T('Tarif „{*}“', t.label), (p, q, what) => {
    txt(P, what('Ermäßigung'), tariff(p), tariff(q));
    free(P, what('Hinweis'), p.hint, q.hint);
  });
  const percent = (v: unknown) => num(Number(v) || 0) + ' %';
  txt(P, regLabel('salesTax'), percent(ra.salesTax), percent(rb.salesTax));
  txt(P, regLabel('freeCancelUntil'), stamp(a, ra.freeCancelUntil), stamp(b, rb.freeCancelUntil));
  free(P, regLabel('payWay'), ra.payWay, rb.payWay);
  const bank: [keyof RegSettings, string][] = [['payHolder', 'Kontoinhaber'], ['payIban', 'IBAN'], ['payBic', 'BIC'], ['payAddress', 'Anschrift zum Konto'], ['paySort', 'Sort Code'], ['payRouting', 'Routingnummer'], ['payAccount', 'Kontonummer']];
  for (const [k, l] of bank) free(P, T(l), ra[k], rb[k]);
  flag(P, 'payTransfer', true);
  for (const k of ['payPaypal', 'payWero', 'payByCard', 'payOther'] as const) flag(P, k, false);
  for (const k of ['paypalTo', 'weroTo', 'weroLink', 'cardLink'] as const) free(P, regLabel(k), ra[k], rb[k]);
  byName(P, ra.otherWays || [], rb.otherWays || [], w => nameKey(w.name), w => T('Zahlungsweg „{*}“', w.name), (p, q, what) => free(P, what('Angaben'), p.info, q.info));
  const wd = (r: RegSettings, k: string) => { const d = r.wayDiscounts?.[k]; return !d ? T('keiner') : '−' + (d.kind === 'percent' ? num(d.amount / 100) + ' %' : eur(d.amount)); };
  for (const k of [...new Set([...Object.keys(ra.wayDiscounts || {}), ...Object.keys(rb.wayDiscounts || {})])].sort()) txt(P, T('Rabatt') + ': ' + wayName(k, L), wd(ra, k), wd(rb, k));
  flag(P, 'refName', false);
  const withdraw = (r: RegSettings) => T(r.withdraw === 'own' ? 'Eigener Text' : r.withdraw === 'off' ? 'Kein Hinweis' : 'Automatisch');
  txt(P, regLabel('withdraw'), withdraw(ra), withdraw(rb));
  const va = ra.travel!, vb = rb.travel!;
  for (const k of ['organiser', 'insurerName', 'insurerAddress', 'insurerPhone', 'insurerEmail', 'certificate', 'contact', 'mobility', 'entry'] as const) free(P, regLabel('travel.' + k), va[k], vb[k], k === 'mobility' || k === 'entry' || k === 'certificate');
  const people = (n: unknown) => n === null || n === undefined ? leer() : num(Number(n));
  txt(P, regLabel('travel.minPeople'), people(va.minPeople), people(vb.minPeople));
  txt(P, regLabel('travel.noAdvance'), onOff(va.noAdvance), onOff(vb.noAdvance));
  for (const [k, [question]] of Object.entries(REISE_FRAGEN as Record<string, [string, string]>)) {
    const f = (v: unknown) => T(v === true ? 'ja' : v === false ? 'nein' : 'nicht beantwortet');
    txt(P, T('Pauschalreise-Prüfung') + ': ' + T(question), f((va.answers as Row)?.[k]), f((vb.answers as Row)?.[k]));
  }

  /* ---------- Zimmer ---------- */
  const Z: Title = 'Übernachtung & Zimmer';
  flag(Z, 'roomChoice', true);
  flag(Z, 'roommateWish', true);
  byName(Z, a.types, b.types, t => nameKey(t.name), t => T('Zimmerart „{*}“', t.name), (p, q, what) => {
    free(Z, what('Kurzname'), p.short, q.short);
    txt(Z, what('Belegung'), num(p.beds), num(q.beds));
    txt(Z, what('Betten im Zimmer'), num(p.max_beds ?? p.beds), num(q.max_beds ?? q.beds));
    cmp(Z, what('Preis pro Nacht'), p.price_night || 0, q.price_night || 0, eur(p.price_night), eur(q.price_night));
    cmp(Z, what('Preis pro Nacht mit Verpflegung'), p.price_night_meals || 0, q.price_night_meals || 0, eur(p.price_night_meals), eur(q.price_night_meals));
    const rooms = (t: Row) => (t.rooms as Row[]).map(r => r.label + (r.beds != null && r.beds !== (t.max_beds ?? t.beds) ? ' (' + (r.beds === 1 ? T('1 Bett') : T('{*} Betten', r.beds)) + ')' : '')).sort((x, y) => x.localeCompare(y, 'de', { numeric: true }));
    txt(Z, what('Zimmerliste'), list(rooms(p)), list(rooms(q)));
  });

  /* ---------- Essen ---------- */
  const E: Title = 'Essen';
  txt(E, regLabel('meals.offered'), onOff(ra.meals.offered), onOff(rb.meals.offered));
  for (const k of ['overnight', 'dayGuests'] as const) txt(E, regLabel('meals.' + k), T(MEAL_RULE[ra.meals[k]] || 'keine'), T(MEAL_RULE[rb.meals[k]] || 'keine'));
  for (const k of ['veg', 'vegan'] as const) txt(E, regLabel('meals.' + k), onOff(ra.meals[k]), onOff(rb.meals[k]));
  free(E, regLabel('meals.kitchenNote'), ra.meals.kitchenNote, rb.meals.kitchenNote, true);
  const timeMode = (s: Row) => T(mealTimeMode(s) === 'span' ? 'Zeitraum' : 'Zeitpunkt');
  txt(E, T('Essenszeiten als'), timeMode(sa), timeMode(sb));
  const full = (s: Row) => T(s.mealCount === 'exact' ? 'nach An- und Abreise' : 'alle Con-Tage voll');
  txt(E, T('Zählung der Küche'), full(sa), full(sb));
  txt(E, conLabel('selfCater'), onOff(sa.selfCater), onOff(sb.selfCater));
  // Angaben je Tag: nach dem Abstand zum ersten Tag; Tage außerhalb der eigenen Con fallen beim Anlegen weg
  const byOffset = (s: Snapshot, key: string) => new Map(Object.entries((s.settings[key] || {}) as Row).map(([d, v]) => [offset(s, d), v] as const).filter(([o]) => o >= 0 && o < days(s)));
  const na = days(a), nb = days(b), pa = byOffset(a, 'mealPlan'), pb = byOffset(b, 'mealPlan');
  const planned = (s: Snapshot, m: Map<number, any>, o: number): string[] => !s.settings.mealPlan ? [...MEALS] : MEALS.filter(x => (m.get(o) || []).includes(x));
  for (let o = 0; o < Math.min(na, nb); o++) txt(E, T('Essensplan') + ', ' + dayTxt(o), list(planned(a, pa, o).map(m => T(MEAL_LABEL[m]))), list(planned(b, pb, o).map(m => T(MEAL_LABEL[m]))));
  const perMeal = (key: string, label: string, show: (v: unknown) => string, dflt: string, extra: string[] = []) => {
    const x = byOffset(a, key), y = byOffset(b, key);
    for (const o of [...new Set([...x.keys(), ...y.keys()])].sort((p, q) => p - q)) for (const m of [...MEALS, ...extra]) {
      const v = (s: Map<number, any>) => String(s.get(o)?.[m] || dflt);
      txt(E, T(label) + ', ' + dayTxt(o) + ', ' + T(MEAL_LABEL[m]), show(v(x)), show(v(y)));
    }
  };
  const plain = (v: unknown) => v ? clock(String(v)) : leer();
  perMeal('essen', 'Essenszeit', plain, '');
  const dishes = (v: Row | undefined) => Object.entries(DIET).filter(([k]) => v?.[k]).map(([k, n]) => T(n) + ': ' + v![k]).join(', ') || leer();
  const xa = byOffset(a, 'menu'), xb = byOffset(b, 'menu');
  for (const o of [...new Set([...xa.keys(), ...xb.keys()])].sort((p, q) => p - q)) for (const m of MEALS) txt(E, T('Speiseplan') + ', ' + dayTxt(o) + ', ' + T(MEAL_LABEL[m]), dishes(xa.get(o)?.[m]), dishes(xb.get(o)?.[m]));
  if (sa.selfCater || sb.selfCater) {
    const x = byOffset(a, 'mealModes'), y = byOffset(b, 'mealModes');
    for (let o = 0; o < Math.min(na, nb); o++) for (const m of MEALS) txt(E, T('Kochen') + ', ' + dayTxt(o) + ', ' + T(MEAL_LABEL[m]), T(MODE[x.get(o)?.[m] || 'kochen']), T(MODE[y.get(o)?.[m] || 'kochen']));
    perMeal('mealNotes', 'Hinweis zum Essen', v => String(v || leer()), '');
  }
  const slots = (s: Snapshot, p: Row) => (p.slots as Row[]).filter(x => offset(s, x.day) >= 0 && offset(s, x.day) < days(s))
    .sort((x, y) => x.day.localeCompare(y.day) || MEALS.indexOf(x.meal) - MEALS.indexOf(y.meal))
    .map(x => T('{*} {*}, Schluss {*}', dayTxt(offset(s, x.day)), T(x.meal === 'ganztag' ? 'Ganzer Tag' : MEAL_LABEL[x.meal] || x.meal), msTxt(s, x.deadline_ms))).join('; ') || T('keine');
  byName(E, a.polls, b.polls, p => (p.signup ? 's' : 'p') + nameKey(p.title), p => T(p.signup ? 'Mahlzeiten-Abfrage der Anmeldung „{*}“' : 'Rückfrage zum Essen „{*}“', p.title), (p, q, what) => {
    if (p.signup) txt(E, what('eingeschaltet'), onOff(p.active), onOff(q.active)); // Abfragen auf der Pinnwand kommen ohnehin ausgeschaltet
    txt(E, what('Mahlzeiten'), slots(a, p), slots(b, q));
    if (!p.signup) {
      const KIND: Record<string, string> = { mit: 'Wer isst mit?', statt: 'Etwas anderes stattdessen', extra: 'Zusätzlich' }, kind = (r: Row) => T(KIND[r.kind] || 'noch nicht festgelegt');
      txt(E, what('Bedeutung für die Küche'), kind(p), kind(q));
      txt(E, what('sichtbar ab'), msTxt(a, p.open_from_ms), msTxt(b, q.open_from_ms));
      const diets = (r: Row) => list(Object.keys(DIET).filter(k => String(r.diets || '').split(',').includes(k)).map(k => T(DIET[k])));
      txt(E, what('Ernährungsformen'), diets(p), diets(q));
    }
    txt(E, what('Ändern bis'), msTxt(a, p.edit_until_ms), msTxt(b, q.edit_until_ms));
    free(E, what('Hinweis'), p.note, q.note);
  });

  /* ---------- Räume & Tische ---------- */
  const RT: Title = 'Räume & Tische';
  byName(RT, a.rooms, b.rooms, r => nameKey(r.name), r => T('Raum „{*}“', r.name), (p, q, what) => free(RT, what('Hinweis'), p.hint, q.hint));
  byName(RT, a.spots, b.spots, r => nameKey(r.name), r => T('Tisch „{*}“', r.name), (p, q, what) => {
    free(RT, what('Hinweis'), p.hint, q.hint);
    free(RT, what('Raum'), p.room, q.room);
    const pos = (s: Row) => typeof s.x === 'number' && typeof s.y === 'number' ? [Math.round(s.x * 100), Math.round(s.y * 100)] : null;
    const x = pos(p), y = pos(q);
    cmp(RT, what('Platz auf dem Raumplan'), x, y, T(x ? 'gesetzt' : 'nicht gesetzt'), T(!y ? 'nicht gesetzt' : x ? 'an anderer Stelle' : 'gesetzt'));
  });
  const fa = ca.tableFields as unknown as Row, fb = cb.tableFields as unknown as Row;
  for (const k of ['room', 'spot', 'duration', 'description', 'level', 'explains', 'explainer', 'multiDayAll', 'roomPlan']) txt(RT, conLabel('tableFields.' + k), onOff(fa[k]), onOff(fb[k]));
  for (const [i, k] of ['extra', 'extra2', 'extra3'].entries()) {
    const f = (x: Row) => x.on ? T(x.required ? '„{*}“ (Pflichtfeld)' : '„{*}“', x.label) : T('aus');
    txt(RT, T('Eigenes Feld {*}', i + 1), f(fa[k]), f(fb[k]));
  }
  txt(RT, conLabel('signupOnlyDuring'), onOff(ca.signupOnlyDuring), onOff(cb.signupOnlyDuring));
  txt(RT, conLabel('tablesFrom'), ca.tablesFrom ? stamp(a, ca.tablesFrom) : T('sofort'), cb.tablesFrom ? stamp(b, cb.tablesFrom) : T('sofort'));
  const qa = quickPicksOf({ settings: JSON.stringify(sa) } as ConRow), qb = quickPicksOf({ settings: JSON.stringify(sb) } as ConRow);
  for (const [k, v] of Object.entries(BUILTINS)) txt(RT, T('Schnellauswahl') + ': ' + T(v.label), onOff(qa.builtins[k as keyof typeof BUILTINS]), onOff(qb.builtins[k as keyof typeof BUILTINS]));
  byName(RT, qa.custom, qb.custom, p => nameKey(p.title), p => T('Schnellauswahl „{*}“', p.title), (p, q, what) => {
    free(RT, what('Symbol'), p.icon, q.icon);
    const min = (n: number) => T('{*} Minuten', n);
    txt(RT, what('Dauer'), min(p.durationMin), min(q.durationMin));
    txt(RT, what('Plätze'), num(p.maxPlayers), num(q.maxPlayers));
    free(RT, what('Beschreibung'), p.description, q.description, true);
    txt(RT, what('Ersteller spielt mit'), onOff(p.hostPlays), onOff(q.hostPlays));
  });

  /* ---------- Programm ---------- */
  const PR: Title = 'Programm';
  const when = (s: Snapshot, p: Row) => {
    const x = zonedParts(p.start_ms, s.tz), y = zonedParts(p.end_ms, s.tz), next = offset(s, y.date) - offset(s, x.date);
    return T('{*}, {*}', dayTxt(offset(s, p.day)), clock(T('{*}–{*} Uhr', x.clock, y.clock))) + (next > 0 ? ' ' + T('(bis zum nächsten Tag)') : '');
  };
  const items = (s: Snapshot) => (s.programme || []).filter(p => offset(s, p.day) >= 0 && offset(s, p.day) < days(s))
    .map(p => ({ title: String(p.title), at: when(s, p), order: p.start_ms - dayNo(s.firstDay) * 864e5, room: String(p.room || ''), note: String(p.note || '') }))
    .sort((x, y) => x.order - y.order);
  const ia = items(a), ib = items(b);
  // Völlig gleiche Punkte zuerst abgleichen, damit bei gleichen Titeln nichts verrutscht
  const id = (p: (typeof ia)[number]) => stable([nameKey(p.title), p.at, p.room, p.note]);
  for (let i = ia.length - 1; i >= 0; i--) { const j = ib.findIndex(q => id(q) === id(ia[i])); if (j >= 0) { ib.splice(j, 1); ia.splice(i, 1); same++; } }
  byName(PR, ia, ib, p => nameKey(p.title), p => T('Programmpunkt „{*}“', p.title), (p, q, what) => {
    txt(PR, what('Zeit'), p.at, q.at);
    free(PR, what('Raum'), p.room, q.room);
    free(PR, what('Hinweis'), p.note, q.note, true);
  });

  /* ---------- Texte ---------- */
  const X: Title = 'Texte';
  free(X, regLabel('infoText'), ra.infoText, rb.infoText, true);
  free(X, regLabel('privacyText'), backupTermText(ra.privacyText || ''), backupTermText(rb.privacyText || ''), true);
  free(X, regLabel('paymentText'), ra.paymentText, rb.paymentText, true);
  // unsere Vorgabe zeigt die App in der Sprache der Oberfläche, eigene Worte bleiben
  const note = (v: string) => v === DEFAULT_CANCEL_NOTE ? T(DEFAULT_CANCEL_NOTE) : v || leer();
  cmp(X, regLabel('cancelNote'), ra.cancelNote, rb.cancelNote, note(ra.cancelNote), note(rb.cancelNote), true);
  free(X, regLabel('withdrawText'), ra.withdrawText, rb.withdrawText, true);

  return { groups: TITLES.filter(t => groups.get(t)!.length).map(t => ({ key: t, title: T(t), rows: groups.get(t)! })), same };
}
