import { expect, it } from 'vitest';
import { C, DB, call, con, day } from './hilfen-anmeldung';
import { Y, alt } from './hilfen-steuer';

// Zufällige Änderungen an Preisen, Zimmerarten, Modulen und Buchungen, nachdem im Vorjahr Geld eingegangen ist (fester Startwert).
// Regel 1: Die Auswertung des Vorjahrs bleibt auf den Cent gleich, auch bei neuer Steuer „nur für neue Zahlungen“ und beim Storno einer Rechnung.
//          Nur das Erstellen einer Rechnung darf sie ändern: Es gilt, was auf dem Beleg steht. Danach gilt der neue Stand als Soll.
// Regel 2: Die Einnahmen dieses Jahres sind genau das Geld, das in diesem Jahr gebucht wurde.
// Mehr Läufe: SEEDS ergänzen, STEPS hochsetzen; ONLY = 7 spielt nur diesen Startwert nach.
const SEEDS = [1, 2, 3, 4, 5, 110], STEPS = 40, ONLY = 0 as number; // 110: Anzahlungsrechnung und mehrere Steuerwechsel, damals falsch
let seed = 1;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (n: number) => Math.floor(rnd() * n), pick = <T,>(a: T[]) => a[int(a.length)], chance = (p: number) => rnd() < p, price = () => 500 + int(20000);
type Obj = Record<string, any>;
const TAX: Obj[] = [
  { taxMode: 'rate', taxRate: '19', dayRate: '19', nightRate: '7' },
  { taxMode: 'rate', taxRate: '19', nightRate: '7', split: { night: { meals: { kind: 'fixed', amount: 1500, rate: 7, drinks: 3000, drinksRate: 19 } }, day: { meals: { kind: 'fixed', amount: 900, rate: 7 } } } },
  { taxMode: 'margin', taxRate: '19', margin: { rate: 19, stay: 3000, meals: 1000 } },
];
let token = '', ipNo = 0;
async function run(no: number) {
  seed = no * 7919; const slug = 'steuer-' + no, base = 'c/' + slug + '/', log: string[] = [], T = { token };
  const api = async (path: string, body?: unknown, o: Obj = {}) => { const r = await call(path, body, { ...o, ip: '10.9.' + ((ipNo >> 8) & 255) + '.' + (ipNo++ & 255) }); if (r.status >= 500) throw new Error(path + ' ' + r.status + ' ' + log.join(' | ')); return r; };
  const orga = (path: string, body?: unknown) => api(base + path, body, T), must = async (p: Promise<Obj>) => { const r = await p; if (r.status >= 300) throw new Error(r.status + ' ' + JSON.stringify(r.data)); return r.data as Obj; };
  await must(api('cons', { name: slug, slug, firstDay: day(30), lastDay: day(33), startTime: '14:00', endTime: '13:00', status: 'active' }, T)); await must(orga('orga/module', { modules: { rechnung: true } })); await must(orga('orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'S' + no + '-' }));
  let set: Obj = { enabled: true, refPrefix: 'S' + no, privacyText: 'D', dayGuests: true, overnight: true, admission: 'orga', meals: { offered: true, overnight: 'optional', dayGuests: 'optional' }, askGender: false, askSmoker: false,
    prices: { dayGuest: price(), dayGuestMeals: price() }, tariffs: [{ label: 'Kind', kind: 'percent', amount: 33 }, { label: 'Einmal', kind: 'fixed', amount: 900, per: 'once' }] };
  const save = async (x: Obj) => { const s = (await must(orga('orga/anmeldung'))).settings; set = { ...s, ...x }; return orga('orga/anmeldung/einstellungen', set); };
  await must(orga('orga/anmeldung/einstellungen', set));
  for (const name of ['Doppel', 'Vierer']) await must(orga('orga/anmeldung/zimmerarten', { name, beds: 4, maxBeds: 4, count: 20, priceNight: price(), priceNightMeals: price() }));
  await must(orga('orga/rechnungen/einstellungen', { variant: 'de', dueDays: 14, auto: 'off', ...TAX[no % TAX.length] }));
  const first = await must(orga('orga/anmeldung/liste')), types = first.lodgingTypes.map((t: Obj) => t.id) as string[], tariffs = first.tariffs.map((t: Obj) => t.id) as string[], N = [day(30), day(31), day(32)];
  const some = (a: string[]) => { const x = a.filter(() => chance(.5)); return x.length ? x : [pick(a)]; };
  const person = (i: number): Obj => ({ firstName: 'Vor' + i, lastName: 'Nach', ...(chance(.6) ? { stay: 'night', days: some(N), lodgingTypeId: pick(types) } : { stay: 'day', days: some(N) }), meals: chance(.5), tariffId: chance(.3) ? pick(tariffs) : '' });
  const tokens = new Map<string, string>(), invoices: string[] = [];
  for (let i = 0; i < 5; i++) { const r = await must(api(base + 'anmeldung', { email: i + '@example.org', inviteOk: false, persons: Array.from({ length: 1 + int(3) }, (_, n) => person(n)) })); tokens.set(i + '@example.org', r.token); }
  let list = (await must(orga('orga/anmeldung/liste'))).registrations as Obj[], now = 0;
  const reg = (id: string, b: Obj) => orga('orga/anmeldung/reg/' + id, b);
  for (const r of list) { await must(reg(r.id, { status: 'confirmed', notify: false })); if (chance(.3)) await must(orga(`orga/anmeldung/person/${r.persons[0].id}/helfer`, { helper: r.persons.length > 1 })); }
  list = (await must(orga('orga/anmeldung/liste'))).registrations;
  for (const r of list) if (r.amount > 1) await must(reg(r.id, { paid: true, paidAmount: chance(.5) ? r.amount : 1 + int(r.amount - 1), paidOn: alt + '-11-' + (10 + int(15)) }));
  const euer = async (y: number) => (await must(api('admin/euer?von=' + y + '-01-01&bis=' + y + '-12-31', undefined, T))), zeilen = (e: Obj) => e.income.map((x: Obj) => [String(x.rate), x.gross, x.tax]).filter((x: any[]) => x[1] || x[2]);
  const start = await euer(alt); let soll = JSON.stringify(zeilen(start)); const vorher = (await euer(Y)).incomeSum; expect(start.incomeSum).toBeGreaterThan(0);
  const buchung = (r: Obj) => r.persons.map((p: Obj) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, stay: p.stay, days: p.days, lodgingTypeId: p.lodgingTypeId, meals: p.meals, diet: p.diet, helper: p.helper, tariffId: p.tariffId }));
  const anders = (persons: Obj[]) => { const p = pick(persons), w = int(5); if (w === 0) p.days = some(N); else if (w === 1) Object.assign(p, p.stay === 'night' ? { stay: 'day', lodgingTypeId: null } : { stay: 'night', lodgingTypeId: pick(types) }); else if (w === 2) p.meals = !p.meals; else if (w === 3 && persons.length > 1) persons.splice(int(persons.length), 1); else if (p.stay === 'night') p.lodgingTypeId = pick(types); return persons; };
  const acts: [string, (r: Obj) => Promise<Obj | void>][] = [
    ['Preise', () => save({ prices: { dayGuest: price(), dayGuestMeals: price() } })],
    ['Zimmerart', async () => { const t = pick((await must(orga('orga/anmeldung/liste'))).lodgingTypes) as Obj; return orga('orga/anmeldung/zimmerarten', { id: t.id, name: t.name, beds: 4, maxBeds: 4, count: 20, priceNight: price(), priceNightMeals: price() }); }],
    ['Tarif', async () => { const s = (await must(orga('orga/anmeldung'))).settings; return save({ tariffs: s.tariffs.map((t: Obj) => ({ ...t, amount: t.kind === 'percent' ? 10 + int(80) : price() })) }); }],
    ['Essen', () => save({ meals: { ...set.meals, overnight: pick(['included', 'optional', 'none']), dayGuests: pick(['required', 'optional', 'none']) } })],
    ['Modul', async () => { const m = pick(['zahlung', 'zimmer']); const r = await orga('orga/module', { modules: { [m]: false } }); await check('Modul ' + m + ' aus'); await orga('orga/module', { modules: { [m]: true } }); return r; }],
    ['Buchung', async r => orga('orga/anmeldung/reg/' + r.id + '/buchung', { persons: anders(buchung(r)) })],
    ['Gast', async r => api(base + 'anmeldung/meine', { email: r.email, inviteOk: false, persons: chance(.5) ? buchung(r) : anders(buchung(r)) }, { reg: tokens.get(r.email) })],
    ['Betrag', r => reg(r.id, { amountOverride: chance(.3) ? null : price() })],
    ['Helfer', r => orga(`orga/anmeldung/person/${(pick(r.persons) as Obj).id}/helfer`, { helper: chance(.5) })],
    ['Zahlung', async r => { if (!r.paidMs || r.amount <= r.paidAmount) return; const n = r.paidAmount + 1 + int(r.amount - r.paidAmount), x = await reg(r.id, { paid: true, paidAmount: n }); if (x.status === 200) now += n - r.paidAmount; return x; }],
    ['Storno', async r => { const x = await reg(r.id, { status: 'cancelled', notify: false }); await check('Storno'); await reg(r.id, { status: 'confirmed', notify: false }); return x; }],
    ['Satzwechsel', async () => { const b = { variant: 'de', dueDays: 14, auto: 'off', zeroNote: 'Durchlaufender Posten', ...pick(TAX) }, x = await orga('orga/rechnungen/einstellungen', b); if (x.status !== 409) return x; await check('Satzwechsel, nur gefragt'); return orga('orga/rechnungen/einstellungen', { ...b, taxFor: 'new' }); }],
    ['Rechnung', async r => { const x = await orga('orga/rechnungen/erstellen', { registrationId: r.id, recipient: { name: 'Gast', address: 'Weg 2' }, ask: false, ...(chance(.6) ? { advance: true } : {}) }); if (x.status < 300) { invoices.push(x.data.id); soll = JSON.stringify(zeilen(await euer(alt))); } return x; }],
    ['Rechnungsstorno', async () => { if (invoices.length) return orga('orga/rechnungen/' + invoices.splice(int(invoices.length), 1)[0] + '/stornieren', {}); }],
    ['Papierkorb', async r => { const x = await orga(`orga/anmeldung/reg/${r.id}/delete`, { confirm: String(r.refNo) }); await check('gelöscht'); await orga(`orga/anmeldung/papierkorb/${r.id}/zurueck`, {}); return x; }],
  ];
  async function check(what: string) {
    const a = await euer(alt), b = await euer(Y); if (JSON.stringify(zeilen(a)) !== soll) throw new Error(`Startwert ${no}, ${what}: Vorjahr ${soll} → ${JSON.stringify(zeilen(a))}\n ${log.slice(-12).join(' | ')}`);
    if (b.incomeSum - vorher !== now) throw new Error(`Startwert ${no}, ${what}: dieses Jahr ${b.incomeSum - vorher}, gebucht ${now}\n ${log.join(' | ')}`);
  }
  for (let i = 0; i < STEPS; i++) { list = (await must(orga('orga/anmeldung/liste'))).registrations; const [name, run] = pick(acts), r = pick(list); const x = await run(r); log.push(name + (x ? ' ' + x.status : ' –') + ' #' + r.refNo); if (x && x.status < 300) done.set(name, (done.get(name) || 0) + 1); else if (x) nein.set(name + ': ' + x.data?.error, (nein.get(name + ': ' + x.data?.error) || 0) + 1); await check(name); }
  // Sensible Daten, dann alle Anmeldungen löschen
  await must(orga('orga/datenschutz/sensibel', { confirm: 'LÖSCHEN' })); await check('sensible Daten gelöscht'); await save({ prices: { dayGuest: price(), dayGuestMeals: price() } }); await check('danach neue Preise');
  await must(orga('orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' })); await check('Anmeldungen gelöscht');
  await DB().prepare('DELETE FROM payment_records WHERE con_id = (SELECT id FROM cons WHERE slug = ?)').bind(slug).run(); // nächster Lauf fängt bei null an
}
const done = new Map<string, number>(), nein = new Map<string, number>(); // geklappt, abgelehnt
it('Preise, Module und Buchungen ändern sich, die Steuer des Vorjahrs nicht', async () => {
  token = await con(); void C;
  for (const n of ONLY ? [ONLY] : SEEDS) await run(n);
  for (const a of ['Preise', 'Zimmerart', 'Tarif', 'Essen', 'Modul', 'Buchung', 'Gast', 'Betrag', 'Helfer', 'Zahlung', 'Storno', 'Satzwechsel', 'Rechnung', 'Rechnungsstorno', 'Papierkorb']) expect(done.get(a) || 0, a + ' kam nicht vor. Abgelehnt: ' + JSON.stringify([...nein])).toBeGreaterThan(ONLY ? -1 : 0);
}, 120_000);
