import { expect, it } from 'vitest';
import { C, DB, call, con, day } from './hilfen-anmeldung';

// Zufällige Abläufe (immer dieselben, fester Startwert je Con) über die echte API: anmelden, ändern, stornieren, zusagen, bezahlen,
// erstatten, Admin-Änderungen, Zimmer, Löschen und Zurückholen, Rechnungen. Nach jedem Schritt gelten feste Regeln.
// Sollbeträge und Geldstand werden hier unabhängig von der App mitgeführt.
// Mehr Läufe: SEEDS und STEPS hochsetzen; ONLY = 7 spielt nur diesen Startwert nach.
// Auffälliges (knownBug) nennt der Test je Art nur einmal, bricht ihn aber genauso ab wie jede andere verletzte Regel.
const SEEDS = 10, STEPS = 60, ONLY = 0 as number;

let seed = 1;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (n: number) => Math.floor(rnd() * n), pick = <T,>(a: T[]) => a[int(a.length)], chance = (p: number) => rnd() < p;

/* ---------- Preise (unabhängig von der App nachgerechnet) ---------- */
const PRICE = { dayGuest: 2500, dayGuestMeals: 3300 };
const TYPES = [{ name: 'Doppel', beds: 2, maxBeds: 3, count: 2, priceNight: 2199, priceNightMeals: 3399 }, { name: 'Vierer', beds: 4, maxBeds: 4, count: 1, priceNight: 1501, priceNightMeals: 2601 }];
const TARIFFS = [{ label: 'Kind', kind: 'percent', amount: 33 }, { label: 'Ermaessigt', kind: 'fixed', amount: 700, per: 'unit' }, { label: 'Einmal', kind: 'fixed', amount: 9000, per: 'once' }];
const DAY_LIMIT = 4;
type Obj = Record<string, any>;
/** nights: Zimmerart-ID → Preise; tariffs: Tarif-ID → Vorgabe */
function priceOf(p: Obj, types: Map<string, Obj>, tariffs: Map<string, Obj>) {
  const n = p.days.length;
  const unit = p.stay === 'night' ? (p.meals ? types.get(p.lodgingTypeId)!.priceNightMeals : types.get(p.lodgingTypeId)!.priceNight) : p.meals ? PRICE.dayGuestMeals : PRICE.dayGuest;
  const sum = n * unit, t = tariffs.get(p.tariffId);
  return !t ? sum : sum - Math.min(sum, t.kind === 'percent' ? Math.round(sum * t.amount / 100) : t.per === 'once' ? t.amount : n * t.amount);
}

/* ---------- Gemerkter Sollstand je Anmeldung ---------- */
/** paid: null = nicht bezahlt, sonst gespeicherter Zahlbetrag; refund: null = keine, 'all' = alles, sonst Betrag. */
interface Money { paid: number | null; refund: number | 'all' | null }
interface Reg extends Money { id: string; email: string; token: string; ref: number }
const netOf = (m: Money) => m.paid ? m.paid - (m.refund === null ? 0 : m.refund === 'all' ? m.paid : m.refund) : 0;

const problems: string[] = [], known = new Map<string, string>(), messages = new Map<string, number>(), done = new Map<string, number>();
let ipNo = 0, grandNet = 0, admin = '';
const ip = () => { ipNo++; return '10.' + ((ipNo >> 16) & 255) + '.' + ((ipNo >> 8) & 255) + '.' + (ipNo & 255); };
const count = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) || 0) + 1);

async function run(no: number) {
  seed = no * 7919;
  const slug = 'zufall-' + no, base = 'c/' + slug + '/', log: string[] = [];
  let step = 0, action = 'Aufbau';
  const bad = (text: string) => { if (problems.length < 40) problems.push(`Startwert ${no}, Schritt ${step} (${action}): ${text}\n    zuletzt: ${log.slice(-6).join(' | ')}`); };
  const knownBug = (key: string, text: string) => { if (!known.has(key)) known.set(key, `Startwert ${no}, Schritt ${step} (${action}): ${text}\n    Ablauf: ${log.slice(-10).join(' | ')}`); };
  /** Aufruf mit Regel 1: nie Status 500, immer JSON. */
  const api = async (path: string, body?: unknown, o: { token?: string; reg?: string } = {}) => {
    const r = await call(path, body, { ...o, ip: ip() });
    if (r.status >= 500 || r.data === null) bad(`${path} → Status ${r.status}, ${JSON.stringify(r.data)}, Anfrage ${JSON.stringify(body)}`);
    if (r.status >= 400) count(messages, r.status + ' ' + action + ': ' + String(r.data?.error).replace(/\d+/g, 'N').replace(/„[^“]*“/g, '„…“'));
    return r;
  };
  const orga = (path: string, body?: unknown) => api(base + path, body, { token: admin });

  /* ---------- Con aufbauen ---------- */
  const must = async (p: Promise<{ status: number; data: any }>) => { const r = await p; if (r.status >= 300) throw new Error('Aufbau: ' + r.status + ' ' + JSON.stringify(r.data)); return r.data; };
  await must(api('cons', { name: 'Zufall ' + no, slug, firstDay: day(30), lastDay: day(33), startTime: '14:00', endTime: '13:00', status: 'active' }, { token: admin }));
  await must(orga('orga/module', { modules: { rechnung: true } }));
  const auto = no % 2 === 0, maxWaitlist = no % 3 === 0 ? 5 : null;
  const settings = { enabled: true, refPrefix: 'Z' + no, privacyText: 'D', dayGuests: true, overnight: true, minors: true, admission: auto ? 'auto' : 'orga', maxDayGuests: DAY_LIMIT, maxWaitlist,
    meals: { offered: true, overnight: 'optional', dayGuests: 'optional', veg: true }, prices: PRICE, tariffs: TARIFFS };
  await must(orga('orga/anmeldung/einstellungen', settings));
  for (const t of TYPES) await must(orga('orga/anmeldung/zimmerarten', t));
  await must(orga('orga/rechnungen/einstellungen', no % 3 === 1 ? { variant: 'de', taxMode: 'rate', taxRate: 19, nightRate: 7, dayRate: 19 } : { variant: 'de', taxMode: 'none', basis: 'small' }));
  const first = await must(orga('orga/anmeldung/liste'));
  const conId = (await DB().prepare('SELECT id FROM cons WHERE slug = ?').bind(slug).first()).id as string;
  const types = new Map<string, Obj>(first.lodgingTypes.map((t: Obj) => [t.id, { ...TYPES.find(x => x.name === t.name)!, rooms: t.rooms }]));
  const rooms = new Map<string, Obj>([...types].flatMap(([id, t]) => t.rooms.map((r: Obj) => [r.id, { ...r, type: id, std: t.beds, max: t.maxBeds }])));
  const tariffs = new Map<string, Obj>(first.tariffs.map((t: Obj) => [t.id, TARIFFS.find(x => x.label === t.label)!]));
  const nightDays = [day(30), day(31), day(32)], allDays = [...nightDays, day(33)];

  const regs = new Map<string, Reg>(), trash = new Map<string, { reg: Reg; snap: Obj }>(), refs = new Set<number>(), invoices: string[] = [], bankKeys: string[] = [];
  let list: Obj[] = [], data: Obj = first, mailNo = 0, personNo = 0, excess = { beds: 0, wait: 0 }, conNet = 0;

  /* ---------- Zufällige Eingaben ---------- */
  const somePick = (a: string[]) => { const x = a.filter(() => chance(0.5)); return x.length ? x : [pick(a)]; };
  const person = (): Obj => {
    const n = personNo++, night = chance(0.6);
    return { firstName: 'Vor' + n, lastName: 'Nach' + n, stay: night ? 'night' : 'day', days: somePick(night ? nightDays : allDays),
      ...(night ? { lodgingTypeId: pick([...types.keys()]), gender: pick(['m', 'w']), smoker: pick(['', 'nein', 'ja']), roomGroup: pick([0, 0, 1, 2, 3]) } : {}),
      meals: chance(0.5), diet: pick(['normal', 'veg']), tariffId: chance(0.3) ? pick([...tariffs.keys()]) : '' };
  };
  const group = (size: number) => {
    const out = [person()];
    while (out.length < size) { const p = person(); if (chance(0.35)) { p.minor = true; p.guardian = out[0].firstName + ' ' + out[0].lastName; } out.push(p); }
    return out;
  };
  const any = () => list.length ? pick(list) : null;
  const some = (f: (r: Obj) => boolean) => { const a = list.filter(f); return a.length ? pick(a) : null; };
  const reload = async () => { data = (await orga('orga/anmeldung/liste')).data; list = data.registrations; };

  /** Statuswechsel weg von „storniert“: der erstattete Teil ist abgeschlossen (so beschreibt es regUpdate). */
  const reactivate = (m: Reg) => { if (m.refund !== null && m.paid !== null) { const back = m.refund === 'all' ? m.paid : Math.min(m.refund, m.paid); m.paid = m.paid - back || null; m.refund = null; } };

  /* ---------- Die Abläufe: [Gewicht, Name, Teilnehmende?, Aktion] ---------- */
  const actions: [number, string, boolean, () => Promise<unknown>][] = [
    [14, 'anmelden', true, async () => {
      // Manchmal eine schon benutzte Adresse (nach Storno/Löschen erlaubt)
      const old = [...regs.values(), ...[...trash.values()].map(t => t.reg)];
      const email = old.length && chance(0.15) ? pick(old).email : `a${no}-${mailNo++}@example.org`;
      const persons = group(pick([1, 1, 2, 2, 3, 4]));
      const r = await api(base + 'anmeldung', { email, inviteOk: false, persons });
      if (r.status !== 201) return;
      await reload();
      const x = list.find(y => y.email === email && !regs.has(y.id));
      if (!x) return bad('Neue Anmeldung fehlt in der Liste: ' + email);
      if (refs.has(x.refNo)) bad('Meldenummer ein zweites Mal vergeben: ' + x.refNo);
      refs.add(x.refNo);
      regs.set(x.id, { id: x.id, email, token: r.data.token, ref: x.refNo, paid: null, refund: null });
    }],
    [7, 'selbst ändern', true, async () => {
      const x = some(r => r.status !== 'cancelled'); if (!x) return;
      const m = regs.get(x.id)!, mine = await api(base + 'anmeldung/meine', undefined, { reg: m.token });
      if (mine.status !== 200) return bad('„Meine Anmeldung“ geht nicht: ' + JSON.stringify(mine.data));
      let persons: Obj[] = mine.data.persons.map((p: Obj) => ({ ...p }));
      const what = pick(['gleich', 'tage', 'weg', 'dazu', 'essen', 'tarif', 'art', 'zimmer']), p = pick(persons);
      if (what === 'tage') p.days = somePick(p.stay === 'night' ? nightDays : allDays);
      else if (what === 'weg' && persons.length > 1) persons.splice(int(persons.length), 1);
      else if (what === 'dazu' && persons.length < 4) persons.push(person());
      else if (what === 'essen') p.meals = !p.meals;
      else if (what === 'tarif') p.tariffId = chance(0.5) ? pick([...tariffs.keys()]) : '';
      else if (what === 'art') Object.assign(p, p.stay === 'night' ? { stay: 'day', days: somePick(allDays) } : { stay: 'night', days: somePick(nightDays), lodgingTypeId: pick([...types.keys()]), gender: 'w' });
      else if (what === 'zimmer' && p.stay === 'night') { p.lodgingTypeId = pick([...types.keys()]); p.roomGroup = int(4); }
      log[log.length - 1] += ` ${what} #${x.refNo}`;
      const r = await api(base + 'anmeldung/meine', { email: m.email, persons }, { reg: m.token });
      // Hat die Orga bewusst überbucht, muss unverändertes Speichern trotzdem gehen (signup.ts, fits mit „had“).
      if (what === 'gleich' && r.status !== 200 && r.status !== 403) knownBug('gleich:' + r.data?.error, `unverändert gespeichert (#${x.refNo}, ${x.status}) → ${r.status} ${r.data?.error}`);
    }],
    [3, 'selbst stornieren', true, async () => { const x = any(); if (!x) return; log[log.length - 1] += ' #' + x.refNo; await api(base + 'anmeldung/meine/storno', {}, { reg: regs.get(x.id)!.token }); }],
    [2, 'selbst löschen', true, async () => {
      const x = any(); if (!x) return;
      const m = regs.get(x.id)!;
      log[log.length - 1] += ' #' + x.refNo;
      const r = await api(base + 'anmeldung/meine/loeschen', { confirm: 'LÖSCHEN' }, { reg: m.token });
      if (r.status === 200) { if (m.paid !== null) bad('Bezahlte Anmeldung ließ sich selbst löschen'); regs.delete(x.id); }
    }],
    [8, 'entscheiden', false, async () => {
      const open = list.filter(r => ['pending', 'waitlist', 'ghost'].includes(r.status)); if (!open.length) return;
      const ids = open.filter(() => chance(0.4)).map(r => r.id); if (!ids.length) ids.push(pick(open).id);
      const decision = chance(0.8) ? 'zusage' : 'warteliste';
      log[log.length - 1] += ` ${decision} ${ids.map(i => '#' + list.find(r => r.id === i)!.refNo)}`;
      return orga('orga/anmeldung/entscheiden', { decision, ids });
    }],
    [7, 'Status setzen', false, async () => {
      const x = any(); if (!x) return;
      const status = pick(['cancelled', 'cancelled', 'confirmed', 'waitlist', 'ghost', 'pending']);
      if (status === x.status) return;
      log[log.length - 1] += ` #${x.refNo} ${x.status}→${status}`;
      const r = await orga('orga/anmeldung/reg/' + x.id, { status, notify: false });
      if (r.status === 200 && x.status === 'cancelled') reactivate(regs.get(x.id)!);
      return r;
    }],
    [9, 'Zahlung erfassen', false, async () => {
      const x = any(); if (!x) return;
      const m = regs.get(x.id)!, how = pick(['voll', 'teil', 'zuviel', 'ohne', 'rest']);
      const paidAmount = how === 'voll' ? x.amount : how === 'teil' ? int(x.amount + 1) : how === 'zuviel' ? x.amount + 1 + int(3000) : undefined;
      log[log.length - 1] += ` #${x.refNo} ${how} ${paidAmount ?? ''}`;
      const r = await orga('orga/anmeldung/reg/' + x.id, { paid: true, paidAmount, settle: how === 'rest' });
      if (r.status === 200) m.paid = paidAmount ?? (how === 'rest' ? x.amount : m.paid ?? x.amount);
    }],
    [3, 'Kontoauszug', false, async () => {
      const x = some(r => r.status === 'confirmed'); if (!x) return;
      const m = regs.get(x.id)!, again = bankKeys.length > 0 && chance(0.2);
      const key = again ? pick(bankKeys) : [...Array(64)].map(() => int(16).toString(16)).join(''), cents = 1 + int(5000);
      log[log.length - 1] += ` #${x.refNo} +${cents}`;
      const r = await orga(`orga/anmeldung/reg/${x.id}/eingang`, { key, cents, day: day(-int(3)), paidBefore: m.paid ?? 0 });
      if (r.status === 200) { m.paid = (m.paid ?? 0) + cents; bankKeys.push(key); }
    }],
    [3, 'Zahlung zurücknehmen', false, async () => {
      const x = some(r => !!r.paidMs); if (!x) return;
      log[log.length - 1] += ' #' + x.refNo;
      const r = await orga('orga/anmeldung/reg/' + x.id, { paid: false });
      if (r.status === 200) regs.get(x.id)!.paid = null;
    }],
    [6, 'erstatten', false, async () => {
      const x = chance(0.85) ? some(r => r.status === 'cancelled') : any(); if (!x) return;
      const m = regs.get(x.id)!, refunded = chance(0.85);
      const refundAmount = chance(0.5) ? undefined : int((m.paid ?? 0) + 500);
      log[log.length - 1] += ` #${x.refNo} ${refunded ? 'ja ' + (refundAmount ?? 'alles') : 'nein'}`;
      const r = await orga('orga/anmeldung/reg/' + x.id, { refunded, refundAmount });
      if (r.status === 200) m.refund = refunded ? refundAmount ?? 'all' : null;
    }],
    [4, 'Überzahlung zurück', false, async () => {
      const x = some(r => r.over > 0 && r.status === 'confirmed') || any(); if (!x) return;
      const m = regs.get(x.id)!, back = chance(0.6) ? x.over : 1 + int((x.over || 100) + 100);
      log[log.length - 1] += ` #${x.refNo} ${back}`;
      const r = await orga('orga/anmeldung/reg/' + x.id, { overRefund: back });
      if (r.status === 200) m.paid = (m.paid ?? 0) - back || null;
    }],
    [2, 'Betrag festlegen', false, async () => {
      const x = any(); if (!x) return;
      const amountOverride = chance(0.6) ? int(20000) : null;
      log[log.length - 1] += ` #${x.refNo} ${amountOverride}`;
      return orga('orga/anmeldung/reg/' + x.id, { amountOverride });
    }],
    [2, 'Helfer', false, async () => { const x = any(); if (!x) return; const p = pick(x.persons) as Obj; log[log.length - 1] += ' #' + x.refNo; return orga(`orga/anmeldung/person/${p.id}/helfer`, { helper: !p.helper }); }],
    [2, 'Tarif nachtragen', false, async () => { const x = any(); if (!x) return; const p = pick(x.persons) as Obj; log[log.length - 1] += ' #' + x.refNo; return orga(`orga/anmeldung/person/${p.id}/angaben`, { tariffId: chance(0.6) ? pick([...tariffs.keys()]) : '' }); }],
    [8, 'Admin ändert Buchung', false, async () => {
      const x = some(r => r.status !== 'cancelled'); if (!x) return;
      let persons: Obj[] = x.persons.map((p: Obj) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, stay: p.stay, days: p.days, lodgingTypeId: p.lodgingTypeId, meals: p.meals, diet: p.diet, helper: p.helper }));
      const what = pick(['weniger', 'mehr', 'weg', 'dazu', 'art', 'zimmer']), p = pick(persons);
      const all = p.stay === 'night' ? nightDays : allDays;
      if (what === 'weniger' && p.days.length > 1) p.days = p.days.slice(1);
      else if (what === 'mehr') p.days = [...new Set([...p.days, pick(all)])];
      else if (what === 'weg' && persons.length > 1) persons.splice(int(persons.length), 1);
      else if (what === 'dazu' && persons.length < 4) persons.push(person());
      else if (what === 'art') Object.assign(p, p.stay === 'night' ? { stay: 'day', days: somePick(allDays) } : { stay: 'night', days: somePick(nightDays), lodgingTypeId: pick([...types.keys()]) });
      else if (what === 'zimmer' && p.stay === 'night') p.lodgingTypeId = pick([...types.keys()]);
      log[log.length - 1] += ` #${x.refNo} ${what}`;
      const path = 'orga/anmeldung/reg/' + x.id + '/buchung';
      const pre = await orga(path + '/vorschau', { persons });
      await reload();
      if (JSON.stringify(list.find(r => r.id === x.id)) !== JSON.stringify(x)) bad('Die Vorschau hat etwas gespeichert');
      const r = await orga(path, { persons });
      if (pre.status === 200 && r.status === 200 && pre.data.after !== r.data.after) bad(`Vorschau nennt ${pre.data.after}, gespeichert wird ${r.data.after}`);
      return r;
    }],
    [7, 'Zimmervorschlag', false, async () => {
      const r = await orga('orga/anmeldung/zimmer-vorschlag'); if (r.status !== 200) return;
      checkProposal(r.data);
      if (r.data.proposal.length && chance(0.8)) {
        const assignments = r.data.proposal.map((x: Obj) => ({ personId: x.personId, lodgingId: x.lodgingId }));
        const a = await orga('orga/anmeldung/zimmer-zuweisen', { assignments });
        if (a.status !== 200) bad('Der eigene Vorschlag lässt sich nicht übernehmen: ' + a.data?.error);
      }
    }],
    [6, 'Zimmer von Hand', false, async () => {
      const x = chance(0.8) ? some(r => r.status === 'confirmed') : any(); if (!x) return;
      const p = pick(x.persons) as Obj, lodgingId = chance(0.75) ? pick([...rooms.keys()]) : null;
      log[log.length - 1] += ` #${x.refNo} ${p.firstName}→${lodgingId ? rooms.get(lodgingId)!.label : '–'}`;
      return orga(`orga/anmeldung/person/${p.id}/zimmer`, { lodgingId });
    }],
    [2, 'Warteliste sortieren', false, async () => { const x = some(r => r.status === 'waitlist'); if (!x) return; return orga('orga/anmeldung/warteliste', chance(0.3) ? { reset: true } : { id: x.id, before: some(r => r.status === 'waitlist')!.id }); }],
    [5, 'löschen', false, async () => {
      const x = any(); if (!x) return;
      log[log.length - 1] += ' #' + x.refNo;
      const r = await orga(`orga/anmeldung/reg/${x.id}/delete`, { confirm: String(x.refNo) });
      if (r.status === 200) { trash.set(x.id, { reg: regs.get(x.id)!, snap: x }); regs.delete(x.id); }
    }],
    [6, 'zurückholen', false, async () => {
      if (!trash.size) return;
      const [id, t] = pick([...trash]);
      log[log.length - 1] += ' #' + t.snap.refNo;
      const r = await orga(`orga/anmeldung/papierkorb/${id}/zurueck`, {});
      if (r.status !== 200) return;
      trash.delete(id); regs.set(id, t.reg);
      await reload();
      // Regel 5: nach dem Zurückholen inhaltlich wie vorher
      const now = list.find(y => y.id === id);
      // … nur ein inzwischen volles Zimmer bleibt offen (mit Hinweis)
      const same = (x: Obj | undefined) => JSON.stringify(x, r.data.roomsFull ? (k, v) => (k === 'lodgingId' || k === 'lodging' || k === 'room' ? undefined : v) : undefined);
      if (r.data.roomsFull && !r.data.warnings.some((w: string) => w.includes('inzwischen belegt'))) bad('Zimmer geräumt, aber kein Hinweis');
      if (same(now) !== same(t.snap)) bad(`Nach dem Zurückholen anders.\n vorher ${JSON.stringify(t.snap)}\n jetzt ${JSON.stringify(now)}`);
      const mine = await api(base + 'anmeldung/meine', undefined, { reg: t.reg.token });
      if (mine.status !== 200 || mine.data.persons.length !== t.snap.persons.length) bad('Der Anmelde-Link geht nach dem Zurückholen nicht');
      return r;
    }],
    [4, 'Rechnung erstellen', false, async () => {
      const x = some(r => r.status === 'confirmed' && r.amount > 0); if (!x) return;
      log[log.length - 1] += ' #' + x.refNo;
      const r = await orga('orga/rechnungen/erstellen', { registrationId: x.id, recipient: { name: 'Empfang', address: 'Gasse 1\n12345 Ort' } });
      if (r.status === 201) {
        invoices.push(r.data.id);
        const total = (await DB().prepare('SELECT total FROM invoices WHERE id = ?').bind(r.data.id).first()).total;
        if (total !== x.amount) bad(`Rechnung über ${total}, Anmeldung ${x.amount}`);
      }
    }],
    [2, 'Rechnung stornieren', false, async () => { if (invoices.length) return orga(`orga/rechnungen/${pick(invoices)}/stornieren`, {}); }],
  ];
  const weight = actions.reduce((a, x) => a + x[0], 0);

  /* ---------- Regel 4: Zimmervorschlag ---------- */
  function checkProposal(v: { proposal: Obj[]; open: Obj[] }) {
    const people = list.filter(r => r.status === 'confirmed').flatMap(r => r.persons.map((p: Obj) => ({ ...p, reg: r.id }))).filter((p: Obj) => p.stay === 'night');
    const byId = new Map<string, Obj>(people.map((p: Obj) => [p.id, p]));
    const fixed = new Set(people.filter((p: Obj) => p.lodgingId).map((p: Obj) => p.id));
    const where = new Map<string, string>(people.filter((p: Obj) => p.lodgingId).map((p: Obj) => [p.id, p.lodgingId]));
    const seen = new Set<string>();
    for (const x of [...v.proposal, ...v.open]) { if (!byId.has(x.personId) || fixed.has(x.personId) || seen.has(x.personId)) bad('Vorschlag: Person doppelt oder nicht einzuteilen'); seen.add(x.personId); }
    for (const x of v.proposal) where.set(x.personId, x.lodgingId);
    if (people.some((p: Obj) => !fixed.has(p.id) && !seen.has(p.id))) bad('Vorschlag: jemand fehlt');
    const added = new Set(v.proposal.map(x => x.lodgingId));
    for (const [id, room] of rooms) {
      const inside = people.filter((p: Obj) => where.get(p.id) === id);
      if (added.has(id) && (inside.length > room.max || (inside.length > room.std && !inside.some((p: Obj) => p.minor)))) bad(`Vorschlag: ${room.label} mit ${inside.length} belegt`);
    }
    const head = (p: Obj): Obj => (p.minor && people.find((x: Obj) => x.reg === p.reg && !x.minor && x.firstName + ' ' + x.lastName === p.guardian)) || p;
    for (const a of people) {
      const h = head(a);
      if (h !== a) {
        const x = where.get(a.id), y = where.get(h.id);
        if (seen.has(a.id) && seen.has(h.id) && x !== y) bad(`Vorschlag trennt Kind ${a.firstName} und Aufsicht ${h.firstName}`);
        // Schritt 0/0a im Vorschlag: Kind kommt zur Aufsicht und umgekehrt, bis zu den Betten im Zimmer.
        else if (x && y && x !== y && !(fixed.has(a.id) && fixed.has(h.id))) knownBug('aufsicht-halb', `Vorschlag legt ${fixed.has(a.id) ? 'die Aufsicht' : 'das Kind'} in ein anderes Zimmer als die schon eingeteilte Person (${a.firstName}/${h.firstName}, Zimmer ${rooms.get(x)!.label}/${rooms.get(y)!.label})`);
      }
      for (const b of people) if (a.id < b.id && a.reg === b.reg && where.get(a.id) && where.get(a.id) === where.get(b.id) && !(fixed.has(a.id) && fixed.has(b.id))) {
        const x = head(a).roomGroup, y = head(b).roomGroup;
        if (x && y && x !== y) bad(`Vorschlag legt getrennt Gewünschte zusammen: ${a.firstName} (${x}) und ${b.firstName} (${y})`);
      }
    }
  }

  /* ---------- Regeln nach jedem Schritt ---------- */
  async function check(participant: boolean, response: Obj | null, full: boolean) {
    await reload();
    if (list.length !== regs.size) bad(`Liste hat ${list.length} Anmeldungen, erwartet ${regs.size}`);
    // Regel 6
    if (new Set(list.map(r => r.refNo)).size !== list.length) bad('Meldenummern doppelt');
    let due = 0, paid = 0, open = 0, openCount = 0;
    for (const r of list) {
      const m = regs.get(r.id);
      if (!m) { bad('Unerwartete Anmeldung #' + r.refNo); continue; }
      if (r.refNo !== m.ref) bad(`Nummer geändert: ${m.ref} → ${r.refNo}`);
      // Regel 2: Betrag aus Preisen × Nächten/Tagen; Helfer zahlen nichts
      const want = (r.persons as Obj[]).reduce((a, p) => a + (p.helper ? 0 : priceOf(p, types, tariffs)), 0);
      if (r.amountCalc !== want) bad(`#${r.refNo}: gerechneter Betrag ${r.amountCalc}, nachgerechnet ${want}: ${JSON.stringify(r.persons.map((p: Obj) => [p.stay, p.days.length, p.meals, tariffs.get(p.tariffId)?.label, p.helper]))}`);
      if (r.amount !== (r.amountOverride ?? r.amountCalc)) bad('#' + r.refNo + ': Betrag passt nicht zu festgelegt/gerechnet');
      for (const v of [r.amount, r.paidAmount ?? 0, r.open, r.over]) if (!Number.isSafeInteger(v) || v < 0) bad(`#${r.refNo}: kein ganzer Cent-Betrag ${v}`);
      if (!!r.paidMs !== (m.paid !== null) || (m.paid !== null && r.paidAmount !== m.paid)) bad(`#${r.refNo}: bezahlt ${r.paidMs ? r.paidAmount : null}, erwartet ${m.paid}`);
      if (r.status === 'confirmed') {
        due += r.amount;
        const o = m.paid !== null ? Math.max(0, r.amount - m.paid) : r.amount;
        paid += m.paid ?? 0; open += o; if (o > 0) openCount++;
      }
    }
    const money = data.summary.money;
    if (money.due !== due || money.paid !== paid || money.open !== open || money.openCount !== openCount) bad(`Summen der Liste ${JSON.stringify(money)}, erwartet ${JSON.stringify({ due, paid, open, openCount })}`);

    // Erstattung nur an stornierten Anmeldungen und nie mehr als eingegangen
    // Wer wieder zugesagt ist, trägt keine alte Rückzahlung mehr (regUpdate)
    // (ohne Zahlung als erstattet vermerkt oder Zahlung danach zurückgenommen). Die nächste Zahlung zählt dann als schon zurückgezahlt.
    const stray = (await DB().prepare("SELECT ref_no, status, refund_amount, paid_amount FROM registrations WHERE con_id = ? AND refund_ms IS NOT NULL AND status != 'cancelled'").bind(conId).all()).results as Obj[];
    if (stray.length) knownBug('erstattung-bleibt', `#${stray[0].ref_no} ist „${stray[0].status}“, trägt aber weiter eine Rückzahlung (bezahlt ${stray[0].paid_amount}) – Gewinn & Verlust zieht sie ab`);
    const every = [...regs.values(), ...[...trash.values()].map(t => t.reg)];
    // „Höchstens, was eingegangen ist“ gilt auch bei späterer Berichtigung der Zahlung.
    const over = every.find(m => netOf(m) < 0);
    if (over) knownBug('mehr-erstattet', `#${over.ref}: eingegangen ${over.paid}, zurückgezahlt ${over.refund} – mehr zurück als eingegangen`);

    // Geld: gleich in Gewinn & Verlust, EÜR, Finanzamt und Überblick (gelöschte bleiben in den Zahlungsunterlagen)
    const net = every.reduce((a, m) => a + netOf(m), 0);
    const span = '?von=2000-01-01&bis=2099-12-31';
    const guv = (await api('admin/guv' + span, undefined, { token: admin })).data;
    const row = guv?.cons?.find((c: Obj) => c.id === conId), guvNet = row ? row.paid - row.refunded : 0;
    if (guvNet !== net) bad(`Gewinn & Verlust ${guvNet} (${row?.paid} − ${row?.refunded}), erwartet ${net}`);
    const euer = (await api('admin/euer' + span, undefined, { token: admin })).data;
    if (euer?.incomeSum !== grandNet + net) bad(`EÜR Einnahmen ${euer?.incomeSum}, erwartet ${grandNet + net}`);
    for (const x of euer?.income || []) if (!Number.isSafeInteger(x.gross) || !Number.isSafeInteger(x.net) || x.gross !== x.net + x.tax) bad('EÜR: keine ganzen Cent ' + JSON.stringify(x));
    const view = (await orga('orga/ueberblick')).data;
    if (view?.pay?.open !== openCount || view?.pay?.sum !== open) bad(`Überblick ${JSON.stringify(view?.pay)}, erwartet ${openCount}/${open}`);
    if (full) {
      const fin = await api('admin/finanzamt', { conId }, { token: admin });
      if (fin.status !== 200) bad('Finanzamt: ' + fin.data?.error);
      else {
        const s = fin.data.sum;
        if (s.paid - s.refunded !== net) bad(`Finanzamt ${s.paid} − ${s.refunded}, erwartet ${net}`);
        if (s.open !== open || s.openCount !== openCount) bad(`Finanzamt offen ${s.openCount}/${s.open}, erwartet ${openCount}/${open}`);
      }
      const dup = (await DB().prepare("SELECT registration_id FROM invoices WHERE con_id = ? AND kind = 'invoice' AND cancelled_by IS NULL AND registration_id IS NOT NULL GROUP BY registration_id HAVING COUNT(*) > 1").bind(conId).all()).results;
      if (dup.length) bad('Zwei gültige Rechnungen für eine Anmeldung');
    }

    // Regel 3: Zimmer
    const inRoom = new Map<string, Obj[]>();
    for (const r of list) for (const p of r.persons) if (p.lodgingId) {
      if (r.status !== 'confirmed' || p.stay !== 'night') bad(`#${r.refNo}: Zimmer trotz ${r.status}/${p.stay}`);
      inRoom.set(p.lodgingId, [...(inRoom.get(p.lodgingId) || []), p]);
    }
    for (const [id, people] of inRoom) if (people.length > rooms.get(id)!.max) {
      const text = `${rooms.get(id)!.label}: ${people.length} Personen, ${rooms.get(id)!.max} Betten`;
      bad(text);
    }

    for (const t of data.lodgingTypes) for (const r of t.rooms) if (r.used !== (inRoom.get(r.id)?.length || 0)) bad(`${r.label}: Liste meldet ${r.used} belegt, ${inRoom.get(r.id)?.length || 0} Personen haben das Zimmer`);

    // Regel 3: Plätze und Warteliste
    const conf = list.filter(r => r.status === 'confirmed').flatMap(r => r.persons as Obj[]);
    let beds = 0;
    for (const [id, t] of types) beds += Math.max(0, conf.filter(p => p.stay === 'night' && p.lodgingTypeId === id).length - t.beds * t.count);
    for (const d of allDays) beds += Math.max(0, conf.filter(p => p.stay === 'day' && p.days.includes(d)).length - DAY_LIMIT);
    const wait = maxWaitlist === null ? 0 : Math.max(0, list.filter(r => r.status === 'waitlist').reduce((a, r) => a + r.persons.length, 0) - maxWaitlist);
    if (beds > excess.beds) {
      if (participant) bad(`Teilnehmende überbuchen: ${excess.beds} → ${beds} über den Plätzen`);
      else if (!(response?.data?.warnings?.length)) {
        knownBug('ohne-hinweis:' + action, `Überbuchung ohne Hinweis (${excess.beds} → ${beds}), Antwort ${JSON.stringify(response?.data?.warnings)}`);
      }
    }
    if (wait > excess.wait && participant) bad(`Teilnehmende überfüllen die Warteliste: ${excess.wait} → ${wait}`);
    excess = { beds, wait };
    conNet = net;
  }

  for (step = 1; step <= STEPS; step++) {
    let n = rnd() * weight;
    const [, name, participant, act] = actions.find(a => (n -= a[0]) < 0) || actions[0];
    action = name; log.push(name); count(done, name);
    const response = (await act() as Obj | undefined) ?? null; // Antwort der Orga-Aktion, für die Hinweise bei Überbuchung
    await check(participant, response, step % 4 === 0 || step === STEPS);
  }
  grandNet += conNet;
}

it('zufällige Abläufe halten die Regeln zu Geld, Plätzen, Zimmern, Nummern und Papierkorb', async () => {
  admin = await con();
  // Aussteller gilt für alle Cons; dafür in der Aufbau-Con das Modul „Rechnungen“ einschalten
  await call(C + 'orga/module', { modules: { rechnung: true } }, { token: admin });
  const issuer = await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, { token: admin });
  expect(issuer.status).toBe(200);
  for (let i = ONLY || 1; i <= (ONLY || SEEDS); i++) await run(i);
  console.log('Schritte je Ablauf: ' + [...done].sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', '));
  console.log('Abgelehnte Anfragen:\n' + [...messages].sort((a, b) => b[1] - a[1]).map(([k, v]) => v + '× ' + k).join('\n'));
  expect([...problems, ...[...known].map(([k, v]) => '[' + k + '] ' + v)]).toEqual([]);
}, Math.max(120000, SEEDS * STEPS * 200));
