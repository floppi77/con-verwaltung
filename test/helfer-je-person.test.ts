// „Helfer, ohne Kosten“ je Person: Betrag, Finanzübersicht, eigene Ansicht, Bearbeiten, Einladung, Rechnung, Rechte.
import { beforeAll, expect, it } from 'vitest';
import { C, DB, anmelden, call, con, day } from './hilfen-anmeldung';
let T: { token: string }, doppel = '';
const N = [30, 31].map(day), R = C + 'orga/anmeldung/reg/', P = C + 'orga/anmeldung/person/';
const gast = (name: string, x = {}) => ({ firstName: name, lastName: 'Test', stay: 'night', days: N, lodgingTypeId: doppel, ...x }) as any;
const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
const finde = async (mail: string) => (await liste()).registrations.find((r: any) => r.email === mail);
const neu = async (mail: string, persons: any[]) => { const r = await anmelden(mail, persons); expect(r.status, JSON.stringify(r.data)).toBe(201); return { r: await finde(mail), reg: r.data.token as string }; };
const helfer = async (id: string, helper: boolean, o: any = T) => call(P + id + '/helfer', { helper }, o);

beforeAll(async () => {
  T = { token: await con({ overnight: true, roomChoice: true, priceByType: true, askGender: false, askSmoker: false }) };
  await DB().prepare("UPDATE cons SET last_day = ? WHERE slug = 'qa-con'").bind(day(32)).run();
  expect((await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 9, priceNight: 3000, priceNightMeals: 3000 }, T)).status).toBeLessThan(300);
  doppel = (await liste()).lodgingTypes[0].id;
});

it('Eine von zwei Personen hilft: nur sie zahlt nichts; beide: ganz kostenlos; zurück: wieder der alte Betrag', async () => {
  const { r, reg } = await neu('paar@example.org', [gast('Anna'), gast('Ben')]), [a, b] = r.persons;
  expect(r).toMatchObject({ amount: 12000, helper: false, waived: 0 });
  const x = await helfer(b.id, true);
  expect(x.data).toMatchObject({ ok: true, fixed: false, warnings: [] }); expect(x.data.amountText).toMatch(/60,00/);
  let n = await finde('paar@example.org');
  expect(n).toMatchObject({ amount: 6000, amountOverride: null, helper: false, waived: 6000 });
  expect(n.persons.map((p: any) => p.helper)).toEqual([false, true]);
  let S = (await liste()).summary; expect(S.helpers).toBe(1); expect(S.money).toMatchObject({ due: 6000, open: 6000, openCount: 1 });
  // eigene Ansicht: Zeilen nur für die zahlende Person
  const v = (await call(C + 'anmeldung/meine', undefined, { reg })).data;
  expect(v).toMatchObject({ amount: 6000, helper: false, linesMatch: true });
  expect(v.persons.map((p: any) => [p.helper, p.cost.length])).toEqual([[false, 1], [true, 0]]);
  await helfer(a.id, true);
  n = await finde('paar@example.org'); expect(n).toMatchObject({ amount: 0, helper: true, waived: 12000 });
  S = (await liste()).summary; expect(S.helpers).toBe(2); expect(S.money.openCount).toBe(0);
  // Preise steigen später: „alle zahlen wieder“ bringt den Preis von der Anmeldung zurück, ein Teil rechnet neu und sagt es
  await DB().prepare('UPDATE lodging_types SET price_night = 4000, price_night_meals = 4000 WHERE id = ?').bind(doppel).run();
  const d = await helfer(a.id, false); expect(d.data.warnings.join(' ')).toContain('Preise haben sich'); expect((await finde('paar@example.org')).amount).toBe(8000);
  await DB().prepare('UPDATE lodging_types SET price_night = 3000, price_night_meals = 3000 WHERE id = ?').bind(doppel).run();
  await helfer(b.id, false);
  expect(await finde('paar@example.org')).toMatchObject({ helper: false, waived: 0 });
  // Protokoll nennt Person und Betrag
  expect(JSON.stringify((await call('admin/protokoll', undefined, T)).data)).toContain('Ben Test: Helfer geändert');
});

it('Selbst ändern: Helfer bleibt Helfer, niemand macht sich selbst dazu, neue Begleitperson zahlt', async () => {
  const { r, reg } = await neu('selbst@example.org', [gast('Cora'), gast('Dirk')]);
  await helfer(r.persons[1].id, true);
  const body = (persons: any[]) => ({ email: 'selbst@example.org', inviteOk: false, consent: true, persons });
  const u = await call(C + 'anmeldung/meine', body([gast('Cora', { id: r.persons[0].id, helper: true }), gast('Dirk', { id: r.persons[1].id, days: N.slice(1) }), gast('Eva', { helper: true })]), { reg });
  expect(u.status, JSON.stringify(u.data)).toBe(200);
  expect(await finde('selbst@example.org')).toMatchObject({ amount: 12000, waived: 3000, helper: false });
  expect((await finde('selbst@example.org')).persons.map((p: any) => p.helper)).toEqual([false, true, false]);
  // nur der Helfer bleibt übrig: ganze Anmeldung kostenlos
  const e = await call(C + 'anmeldung/meine', body([gast('Dirk', { id: r.persons[1].id })]), { reg });
  expect(e.data).toMatchObject({ amount: 0, helper: true });
});

it('Von Hand festgelegter Betrag bleibt, solange jemand zahlt; Tarifwechsel und „alle auf einmal“', async () => {
  const { r } = await neu('hand@example.org', [gast('Finn'), gast('Gabi')]);
  await call(R + r.id, { amountOverride: 5000 }, T);
  const x = await helfer(r.persons[0].id, true);
  expect(x.data.fixed).toBe(true); expect(x.data.warnings.join(' ')).toContain('von Hand');
  expect(await finde('hand@example.org')).toMatchObject({ amount: 5000, amountOverride: 5000, waived: 6000 });
  await helfer(r.persons[1].id, true);
  expect(await finde('hand@example.org')).toMatchObject({ amount: 0, amountOverride: null, helper: true });
  await call(R + r.id, { helper: false }, T);
  expect(await finde('hand@example.org')).toMatchObject({ amount: 12000, helper: false, waived: 0 });
  await call(R + r.id, { helper: true }, T);
  expect((await finde('hand@example.org')).persons.every((p: any) => p.helper)).toBe(true);
});

it('Bearbeiten durch Admins: Helfer mit neuem Betrag und Hinweis-Mail, Überzahlung wird genannt', async () => {
  const { r } = await neu('mail@example.org', [gast('Hanna'), gast('Ingo')]), ids = r.persons.map((p: any) => p.id);
  const v = await call(R + r.id + '/buchung/vorschau', { persons: [{ id: ids[0] }, { id: ids[1], helper: true }] }, T);
  expect(v.data).toMatchObject({ before: 12000, after: 6000, booking: true, warnings: [] });
  expect(v.data.changes).toEqual(['Ingo Test ist jetzt als Helfer kostenlos dabei']);
  expect(v.data.mail.body).toContain('als Helfer kostenlos'); expect(v.data.mail.body).toContain('{Zahlung}');
  expect((await finde('mail@example.org')).amount, 'Vorschau speichert nichts').toBe(12000);
  await call(R + r.id, { paid: true }, T);
  const s = await call(R + r.id + '/buchung', { persons: [{ id: ids[0], helper: true }, { id: ids[1], helper: true }] }, T);
  expect(s.data).toMatchObject({ before: 12000, after: 0 }); expect(s.data.mail.body).toContain('zu viel');
  expect(await finde('mail@example.org')).toMatchObject({ amount: 0, helper: true, over: 12000 });
});

it('Helfer-Einladung: die eingeladene Person ist kostenlos, die Begleitung zahlt', async () => {
  const l = await call(C + 'orga/einladungen/manuell', { mode: 'link', helper: true, entries: [{ email: 'jan@example.org', firstName: 'Jan', lastName: 'Test' }] }, T);
  const a = await call(C + 'anmeldung', { email: 'jan@example.org', inviteOk: false, consent: true, persons: [gast('Jan'), gast('Kim')] }, { invite: String(l.data.url).split('#i=')[1] });
  expect(a.status, JSON.stringify(a.data)).toBe(201);
  const r = await finde('jan@example.org');
  expect(r.persons.map((p: any) => p.helper)).toEqual([true, false]); expect(r).toMatchObject({ amount: 6000, waived: 6000, helper: false });
});

it('Rechte und Finanzübersicht: ohne Zugang gesperrt, gezählt werden Personen', async () => {
  const r = await finde('jan@example.org');
  expect((await helfer(r.persons[1].id, true, {})).status).toBeGreaterThanOrEqual(401);
  expect((await call(P + r.persons[1].id + '/helfer', { helper: 'ja' }, T)).status).toBe(400);
  const all = (await liste()).registrations.filter((x: any) => x.status === 'confirmed'), groups = (await call('admin/finanzamt', undefined, T)).data.groups;
  const f = (await call('admin/finanzamt', { conId: groups[0].conId }, T)).data.sum;
  expect(f.helpers).toBe(all.flatMap((x: any) => x.persons).filter((p: any) => p.helper).length);
  expect(f.waived).toBe(all.reduce((n: number, x: any) => n + x.waived, 0));
});

it('Rechnung: nur die zahlende Person als Position, Zeitraum ohne den Helfer; nach dem Umschalten Hinweis auf die alte Rechnung', async () => {
  const { r } = await neu('rechnung@example.org', [gast('Lena', { days: N.slice(0, 1) }), gast('Mika')]);
  expect((await helfer(r.persons[1].id, true)).status).toBe(200);
  expect((await call(C + 'orga/module', { modules: { rechnung: true } }, T)).status).toBe(200);
  expect((await call(C + 'orga/rechnungen/aussteller', { name: 'Verein e. V.', address: 'Weg 1\n12345 Ort', numberPrefix: 'RE-{JJJJ}-', taxNo: '12/345/678' }, T)).status).toBe(200);
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', dueDays: 14, auto: 'off', taxMode: 'none', basis: 'small' }, T)).status).toBe(200);
  const c = (await call(C + 'orga/rechnungen', undefined, T)).data.candidates.find((x: any) => x.id === r.id);
  expect(c.amount).toBe(3000);
  const x = await call(C + 'orga/rechnungen/erstellen', { registrationId: r.id, variant: 'de', recipient: { name: 'Lena Test', address: 'Gasse 1\n12345 Ort' } }, T);
  expect(x.status, JSON.stringify(x.data)).toBeLessThan(300);
  const row = await DB().prepare('SELECT number, data FROM invoices WHERE registration_id = ?').bind(r.id).first(), d = JSON.parse(row.data);
  expect(d.lines).toHaveLength(1);
  expect(d.lines[0].desc).toContain('Lena Test'); expect(d.lines[0].total).toBe(3000); expect(d.gross).toBe(3000);
  expect([d.periodFrom, d.periodTo]).toEqual([N[0], N[1]]);
  const w = await helfer(r.persons[1].id, false);
  expect(w.data.warnings.join(' ')).toContain(row.number);
  // ganz kostenlose Anmeldungen stehen nicht zur Rechnung an
  await call(R + (await finde('mail@example.org')).id, { paid: false }, T);
  const free = (await finde('hand@example.org')).id;
  expect((await call(C + 'orga/rechnungen', undefined, T)).data.candidates.some((y: any) => y.id === free)).toBe(false);
});
