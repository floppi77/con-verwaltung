// Freigabe vor dem Erstellen: Automatik bereitet nur vor, die Prüfliste zeigt genau das, was später auf der Rechnung steht, und ohne Freigabe
// geht eine Rechnung nur raus, wenn die Beispielrechnung mit den jetzigen Einstellungen bestätigt und nichts auffällig ist.
import { expect, it } from 'vitest';
import { lineText } from '../src/module/rechnung/rechnung';
import { DB, call, con, day, gast } from './hilfen-anmeldung';

let T = {}, C = '', n = 0;
const CFG = { variant: 'de', taxMode: 'rate', taxRate: '19', nightRate: '7', dayRate: '', dueDays: 14 };
const save = (o: object = {}) => call(C + 'orga/rechnungen/einstellungen', { ...CFG, ...o }, T);
const over = async () => (await call(C + 'orga/rechnungen', undefined, T)).data;
const reg = (id: string, b: object) => call(C + 'orga/anmeldung/reg/' + id, b, T);
const check = async (items: object[]) => (await call(C + 'orga/rechnungen/pruefen', { items }, T)).data.items as any[];
const waiting = (o: any) => Object.fromEntries(o.candidates.filter((c: any) => c.waiting).map((c: any) => [c.email, c.waiting]));
const billing = { want: true, name: 'Anna Test', address: 'Weg 2\n12345 Ort' };
const snapOf = async (id: string) => JSON.parse((await DB().prepare('SELECT data FROM invoices WHERE id = ?').bind(id).first()).data);
const prices = (dayGuest: number) => call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'F', privacyText: 'D', admission: 'orga', dayGuests: true, overnight: true, nightPlaces: 200, meals: { offered: false }, prices: { dayGuest, night: 4333 } }, T);
const settle = () => new Promise(r => setTimeout(r, 60));

async function start(cfg: object = {}) {
  if (!n) T = { token: await con() };
  const slug = 'frei-' + ++n; C = 'c/' + slug + '/';
  await call('cons', { name: 'Frei', slug, firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' }, T); await call('cons/status', { slug, status: 'active' }, T);
  await prices(2000);
  await call(C + 'orga/module', { modules: { rechnung: true } }, T);
  await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  const r = await save(cfg); expect(r.status, JSON.stringify(r.data)).toBe(200);
  const nights = (await call(C + 'anmeldung')).data.nights.slice(0, 2).map((x: any) => x.day ?? x);
  const night = (name: string) => ({ ...gast(name), stay: 'night', days: nights, gender: 'w' });
  const add = async (email: string, persons: any[], o: { bill?: object | null; confirm?: boolean } = {}) => {
    const x = await call(C + 'anmeldung', { email, inviteOk: false, persons, ...(o.bill === null ? {} : { billing: { ...billing, ...o.bill } }) }); expect(x.status, JSON.stringify(x.data)).toBe(201);
    const id = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((y: any) => y.email === email).id as string;
    if (o.confirm !== false) { const y = await reg(id, { status: 'confirmed', notify: false }); expect(y.status, JSON.stringify(y.data)).toBe(200); await settle(); }
    return id;
  };
  return { add, night };
}

it('Vorbereiten ist die Vorgabe: bei Zusage entsteht nichts, die Rechnung wartet und steht als Aufgabe im Überblick', async () => {
  const { add } = await start({ auto: 'confirm' });
  const a = await add('a@example.org', [gast('Anna')]); await add('ohne@example.org', [gast('Ohne')], { bill: null }); await add('offen@example.org', [gast('Offen')], { confirm: false });
  let o = await over(); expect(o.invoices).toEqual([]); expect(o.autoState).toBe('review'); expect(o.cfg.approve).toBe(true); expect(waiting(o)).toEqual({ 'a@example.org': 'whole' });
  const todo = async () => (await call(C + 'orga/ueberblick', undefined, T)).data.todo.map((t: any) => t.text).filter((t: string) => t.includes('Freigabe'));
  expect(await todo()).toEqual(['Eine Rechnung wartet auf deine Freigabe.']);
  const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: a, recipient: billing }, T); expect(r.status).toBe(201);
  o = await over(); expect(waiting(o)).toEqual({}); expect(await todo()).toEqual([]);
  // Storno: Die Rechnung fehlt wieder und wartet erneut
  await call(C + 'orga/rechnungen/' + r.data.id + '/stornieren', {}, T); expect(waiting(await over())).toEqual({ 'a@example.org': 'whole' });
  await save({ auto: 'off' }); o = await over(); expect(o.autoState).toBe('off'); expect(waiting(o)).toEqual({});
});

it('Bei Zahlungseingang: Teilzahlung wartet als Anzahlungsrechnung, danach erst wieder mit dem Rest', async () => {
  const { add } = await start({ auto: 'paid' });
  const a = await add('a@example.org', [gast('Anna')]); expect(waiting(await over())).toEqual({});
  await reg(a, { paid: true, paidAmount: 500 }); await settle(); expect(waiting(await over())).toEqual({ 'a@example.org': 'advance' });
  const [c] = await check([{ registrationId: a, advance: true }]); expect(c).toMatchObject({ gross: 500, flags: ['advance'], look: false });
  const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: a, recipient: billing, advance: true, check: c.check }, T); expect(r.status).toBe(201);
  expect((await snapOf(r.data.id)).phase).toBe('advance'); expect(waiting(await over())).toEqual({});
  await reg(a, { paid: true, paidAmount: 2000 }); await settle(); expect(waiting(await over())).toEqual({ 'a@example.org': 'whole' });
  const [f] = await check([{ registrationId: a }]); expect(f).toMatchObject({ gross: 1500, flags: ['final'] });
  // zurückgezahlt: keine Rechnung mehr fällig
  await reg(a, { paid: false }); expect(waiting(await over())).toEqual({});
});

it('Ohne Freigabe nur nach bestätigter Beispielrechnung; geänderte Einstellungen, Preise oder Aussteller heben sie auf', async () => {
  const { add, night } = await start(); const send = { auto: 'confirm', approve: false };
  const no = await save(send); expect(no.status).toBe(400); expect(no.data.error).toContain('Beispielrechnung'); expect((await over()).autoState).toBe('off');
  expect((await save({ ...send, checked: true })).status).toBe(200); expect((await over()).autoState).toBe('send');
  await add('a@example.org', [night('Anna')]); let o = await over(); expect(o.invoices).toHaveLength(1); expect(waiting(o)).toEqual({});
  expect((await save(send)).status, 'unverändert: Bestätigung gilt weiter').toBe(200); expect((await over()).autoState).toBe('send');
  expect((await save({ ...send, taxRate: '7' })).status, 'neuer Steuersatz: neu bestätigen').toBe(400);
  // Preise geändert
  await prices(2100); expect((await over()).autoState).toBe('stale'); await add('b@example.org', [gast('Ben')]);
  o = await over(); expect(o.invoices).toHaveLength(1); expect(waiting(o)).toEqual({ 'b@example.org': 'whole' });
  await prices(2000); expect((await over()).autoState, 'wieder wie bestätigt').toBe('send');
  // Aussteller geändert, nur die Vorsilbe der Nummer zählt nicht
  const issuer = (x: object) => call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-', ...x }, T);
  await issuer({ numberPrefix: 'X-' }); expect((await over()).autoState).toBe('send'); await issuer({ taxNo: '9/9/9' }); expect((await over()).autoState).toBe('stale');
  expect((await save({ ...send, checked: true })).status).toBe(200); expect((await over()).autoState).toBe('send');
  // Steuerstatus unter „Land & Recht“ geändert
  await DB().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('rechtsform', ?)").bind(JSON.stringify({ land: 'DE', form: 'ev', steuer: 'klein' })).run(); expect((await over()).autoState).toBe('stale');
  await DB().prepare("DELETE FROM settings WHERE key = 'rechtsform'").run(); expect((await over()).autoState).toBe('send');
  // „bestätigt“ lässt sich nicht als Einstellung unterschieben
  await issuer({}); expect((await save({ ...send, autoOk: 'x'.repeat(24) })).status).toBe(400);
});

it('Auffällige Rechnungen warten auch ohne Freigabe-Pflicht', async () => {
  const { add } = await start(); expect((await save({ auto: 'paid', approve: false, checked: true })).status).toBe(200);
  const pay = async (id: string, o: object) => { expect((await reg(id, { paid: true, ...o })).status).toBe(200); await settle(); };
  const fixed = await add('fest@example.org', [gast('Fest')]); await reg(fixed, { amountOverride: 1500 }); await pay(fixed, { paidAmount: 1500 });
  const more = await add('viel@example.org', [gast('Viel')]); await pay(more, { paidAmount: 2500 });
  const fine = await add('normal@example.org', [gast('Normal')]); await pay(fine, { paidAmount: 2000 });
  const o = await over(); expect(o.invoices.map((i: any) => i.registrationId)).toEqual([fine]); expect(waiting(o)).toEqual({ 'fest@example.org': 'whole', 'viel@example.org': 'whole' });
  const list = await check([fixed, more].map(registrationId => ({ registrationId }))); expect(list.map(x => [x.flags, x.look])).toEqual([[['fixed'], true], [['over'], true]]);
});

it('Cons von vor 0.98.5 schicken weiter wie bisher, bis jemand neu speichert', async () => {
  const { add } = await start(); await DB().prepare("UPDATE cons SET settings = json_remove(json_set(settings, '$.rechnung.auto', 'confirm'), '$.rechnung.approve') WHERE slug = ?").bind(C.split('/')[1]).run();
  expect((await over()).autoState).toBe('legacy'); await add('a@example.org', [gast('Anna')]); expect((await over()).invoices).toHaveLength(1);
});

it('Prüfliste: Auffälliges, Fehler und fremde Anmeldungen; seit der Prüfung geändert heißt noch einmal ansehen', async () => {
  const { add } = await start(); const other = await add('fremd@example.org', [gast('Fremd')]), old = C;
  await start({ taxRate: '0', nightRate: '7', zeroNote: 'Durchlaufender Posten' });
  const { add: put } = { add: async (mail: string, bill: object = {}) => { const x = await call(C + 'anmeldung', { email: mail, inviteOk: false, persons: [gast('Anna')], billing: { ...billing, ...bill } }); expect(x.status).toBe(201);
    const id = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((y: any) => y.email === mail).id; await reg(id, { status: 'confirmed', notify: false }); return id as string; } };
  const a = await put('a@example.org', { company: 'Muster GmbH' }), b = await put('b@example.org'); await prices(2500);
  expect((await check([{ registrationId: a }]))[0].flags).toEqual(['zero', 'company']); // andere Preisliste: Die vereinbarten Preise stehen fest, nichts zu fragen
  await DB().prepare('UPDATE registrations SET amount = 1900, agreed = NULL WHERE id = ?').bind(a).run(); // Stand von vor 0.98.7: nur der Betrag ist bekannt
  const list = await check([{ registrationId: a }, { registrationId: other }, { registrationId: b }]);
  expect(list[0]).toMatchObject({ gross: 1900, flags: ['prices', 'zero', 'company'], look: true, recipient: 'Muster GmbH, Anna Test' }); expect(list[1].error).toContain('gibt es nicht'); expect(list[0].warnings).toEqual([]); // „0 %“ gilt für alle und steht bei den Einstellungen
  // Betrag ändert sich nach der Prüfung: Die Rechnung entsteht nicht
  const make = (c: string) => call(C + 'orga/rechnungen/erstellen', { registrationId: b, recipient: billing, check: c }, T);
  await reg(b, { amountOverride: 1800 }); const no = await make(list[2].check); expect(no.status).toBe(409); expect(no.data.error).toContain('noch einmal an'); expect((await over()).invoices).toEqual([]);
  const [again] = await check([{ registrationId: b }]); expect((await make(again.check)).status).toBe(201);
  const [done] = await check([{ registrationId: b }]); expect(done.error).toContain('schon die Rechnung');
  // nur Admins, und nicht mehr als 50 auf einmal
  expect((await call(C + 'orga/rechnungen/pruefen', { items: [{ registrationId: a }] })).status).toBe(401); expect(await check(Array.from({ length: 60 }, () => ({ registrationId: a })))).toHaveLength(50); expect(await check([])).toEqual([]); expect(old).not.toBe(C);
});

it('Gegenrechnung: Prüfliste, Rechnung und eigene Rechnung stimmen auf den Cent überein', async () => {
  const { add, night } = await start(), rund = (a: bigint, b: bigint) => (2n * a + b) / (2n * b), steuer = (brutto: number, satz: number) => brutto - Number(rund(BigInt(brutto) * 100n, 100n + BigInt(satz)));
  let seed = 7; const zufall = (m: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % m, ids: string[] = [], soll: Record<number, number>[] = [];
  for (let i = 0; i < 12; i++) {
    const naechte = zufall(3), tage = naechte ? zufall(2) : 1; // Nachtgast 2 × 43,33 € zu 7 %, Tagesgast 20,00 € zu 19 %
    ids.push(await add('g' + i + '@example.org', [...Array.from({ length: naechte }, (_, k) => night('Nacht' + k)), ...Array.from({ length: tage }, (_, k) => gast('Tag' + k))]));
    const s: Record<number, number> = {}; if (naechte) s[7] = naechte * 8666; if (tage) s[19] = tage * 2000; soll.push(s);
  }
  const list = await check(ids.map(registrationId => ({ registrationId })));
  for (const [i, id] of ids.entries()) {
    const c = list[i], g = Object.fromEntries(c.groups.map((x: any) => [x.rate, x.gross])); expect(g).toEqual(soll[i]); expect(c.gross).toBe(Object.values(soll[i]).reduce((a, b) => a + b, 0));
    for (const x of c.groups) expect(x.tax).toBe(steuer(x.gross, x.rate));
    const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: id, recipient: billing, check: c.check }, T); expect(r.status, JSON.stringify(r.data)).toBe(201);
    const s = await snapOf(r.data.id); expect([s.gross, s.tax, s.groups.map((x: any) => [x.rate, x.gross, x.tax])]).toEqual([c.gross, c.tax, c.groups.map((x: any) => [x.rate, x.gross, x.tax])]);
  }
});

it('Englische Rechnung: Ermäßigungen ohne deutschen Text; Anmeldungen über 10.000 lassen sich als bezahlt buchen', async () => {
  const minus = '−', eur = (v: string) => minus + v;
  expect(lineText('Student (' + eur('15 %)'), 'en-GB')).toBe('Student (' + eur('15%)'));
  expect(lineText('Student (' + eur('1.007,50 €') + ' pro Nacht/Tag)', 'en-GB')).toBe('Student (' + eur('€1,007.50') + ' per night/day)');
  expect(lineText('Treue (Club) (' + eur('10,00 €') + ' einmal)', 'en-US')).toBe('Treue (Club) (' + eur('€10.00') + ' once)');
  expect(lineText('Student (' + eur('10,00 €') + ' einmal)', 'de')).toBe('Student (' + eur('10,00 €') + ' einmal)'); expect(lineText('Zimmer (Süd) pro Nacht', 'en-GB')).toBe('Zimmer (Süd) per night');
  const { add } = await start(), id = await add('gross@example.org', [gast('Gross')]);
  expect((await reg(id, { amountOverride: 1_250_000 })).status).toBe(200); expect((await reg(id, { paid: true, paidAmount: 1_250_000 })).status).toBe(200);
  const no = await reg(id, { amountOverride: 10_000_001 }); expect(no.status).toBe(400); expect(no.data.error).toContain('100.000');
});
