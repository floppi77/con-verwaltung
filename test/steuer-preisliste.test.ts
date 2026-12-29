// Preisliste, Buchung und Anzahlungsrechnung: Was schon gebucht ist, behält seine Steuer. Beträge von Hand gerechnet.
import { env } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { C, call, con, day, gast } from './hilfen-anmeldung';
import { Y, alt, satz } from './hilfen-steuer';

const DB = (env as any).DB as D1Database, st = (g: number, r: number) => g - Math.round(g * 100 / (100 + r));
it('Preise, Buchung, Anzahlungsrechnung: gebuchte Steuer bleibt', async () => {
  const T = { token: await con({ admission: 'orga', overnight: true, roomChoice: false, nightPlaces: 50, askGender: false, askSmoker: false, roommateWish: false, prices: { dayGuest: 17850, night: 16050 } }) };
  await call(C + 'orga/module', { modules: { rechnung: true } }, T); await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', dueDays: 14, auto: 'off', taxMode: 'rate', taxRate: '19', dayRate: '19', nightRate: '7' }, T)).status).toBe(200);
  const euer = async (y: number) => (await call('admin/euer?von=' + y + '-01-01&bis=' + y + '-12-31', undefined, T)).data, tun = (id: string, b: object) => call(C + 'orga/anmeldung/reg/' + id, b, T);
  const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];
  const neu = async (mail: string, persons: object[]) => { const r = await call(C + 'anmeldung', { email: mail, inviteOk: false, persons }); expect(r.status, JSON.stringify(r.data)).toBe(201); const id = (await liste()).find(x => x.email === mail).id; await tun(id, { status: 'confirmed' }); return { id, token: r.data.token as string }; };
  const preise = async (dayGuest: number, night: number) => { const s = (await call(C + 'orga/anmeldung', undefined, T)).data.settings, r = await call(C + 'orga/anmeldung/einstellungen', { ...s, prices: { ...s.prices, dayGuest, night } }, T); expect(r.status, JSON.stringify(r.data)).toBe(200); };
  const nacht = { ...gast('Nora'), stay: 'night', days: [day(30)] }, tag = { ...gast('Tim'), stay: 'day', days: [day(30)] };
  const a = await neu('a@example.org', [tag, nacht]), vor = { paid: true, paidOn: alt + '-11-10' };
  expect((await tun(a.id, vor)).status).toBe(200);
  // 178,50 zu 19 % = 28,50 und 160,50 zu 7 % = 10,50
  const soll = [[19, 15000, 2850, 17850], [7, 15000, 1050, 16050]]; expect(satz(await euer(alt))).toEqual(soll);
  // Andere Preise mit derselben Summe, dann eine Erhöhung: Das Vorjahr bleibt, ebenso „Meine Anmeldung“ und die Rechnung
  await preise(19990, 13910); expect(satz(await euer(alt))).toEqual(soll);
  await preise(39900, 13910); expect(satz(await euer(alt))).toEqual(soll);
  const mein = async (x: { token: string }) => (await call(C + 'anmeldung/meine', undefined, { reg: x.token } as any)).data;
  const rec = { recipient: { name: 'Anna', address: 'Weg 2' } }, zeig = async (id: string, b = {}) => { const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: id, ...rec, ...b }, T); expect(r.status, JSON.stringify(r.data)).toBe(201); return { id: r.data.id, snap: JSON.parse((await DB.prepare('SELECT data FROM invoices WHERE id = ?').bind(r.data.id).first<{ data: string }>())!.data) }; };
  const re = await zeig(a.id); expect(re.snap.groups.map((g: any) => [g.rate, g.gross, g.tax])).toEqual([[19, 17850, 2850], [7, 16050, 1050]]); expect(re.snap.lines.map((l: any) => l.unit)).toEqual([17850, 16050]);
  // Neue Anmeldungen zahlen die neuen Preise
  const b = await neu('b@example.org', [tag, nacht]); expect((await liste()).find(x => x.id === b.id).amount).toBe(53810);
  expect((await call(C + 'orga/rechnungen/' + re.id + '/stornieren', {}, T)).status).toBe(201); expect(satz(await euer(alt))).toEqual(soll);

  // Gast berichtigt nur den Namen: Der vereinbarte Betrag bleibt. Bucht er um, gelten die jetzigen Preise, das Vorjahr bleibt trotzdem stehen
  const m1 = await mein(a); expect([m1.amount, m1.linesMatch, m1.priceHeld]).toEqual([33900, true, true]); expect(m1.persons.map((p: any) => p.cost[0].sum)).toEqual([17850, 16050]);
  const speichern = (x: { token: string }, m: any, persons: object[]) => call(C + 'anmeldung/meine', { email: m.email, inviteOk: false, persons }, { reg: x.token });
  const s1 = await speichern(a, m1, m1.persons.map((p: any) => ({ ...p, lastName: 'Neuname' }))); expect(s1.status, JSON.stringify(s1.data)).toBe(200);
  expect((await liste()).find(x => x.id === a.id).amount).toBe(33900); expect(satz(await euer(alt))).toEqual(soll);
  const s2 = await speichern(a, m1, [m1.persons[0]]); expect(s2.status, JSON.stringify(s2.data)).toBe(200); // nur noch der Tagesgast
  expect((await liste()).find(x => x.id === a.id).amount).toBe(39900); expect(satz(await euer(alt))).toEqual(soll);
  // Die nächste Rechnung sagt vorher, was sich verschiebt, und gilt dann: 339,00 zu 19 %
  expect((await tun(a.id, { billing: rec.recipient })).status).toBe(200);
  const probe = (await call(C + 'orga/rechnungen/pruefen', { items: [{ registrationId: a.id }] }, T)).data.items[0]; expect(probe.warnings?.join(' ') ?? JSON.stringify(probe)).toContain(alt + ': +' + ((st(33900, 19) - 3900) / 100).toFixed(2).replace('.', ','));

  // Betrag von Hand geändert: Das Vorjahr bleibt auf den Cent
  await tun(b.id, { ...vor, paidAmount: 10001 }); const vorher = satz(await euer(alt)); expect((await tun(b.id, { amountOverride: 41234 })).status).toBe(200); expect(satz(await euer(alt))).toEqual(vorher);
  // Modul „Preise & Zahlung“ aus und wieder an, Zimmer und Preise zurück: ebenso
  for (const an of [false, true]) { expect((await call(C + 'orga/module', { modules: { zahlung: an } }, T)).status).toBe(200); expect(satz(await euer(alt)), 'Modul ' + an).toEqual(vorher); }
  await preise(17850, 16050); expect(satz(await euer(alt))).toEqual(vorher);

  // Anzahlungsrechnung mit eigener Position zu 7 %: Der Beleg zählt, 107,00 mit 7,00 Steuer
  const c = await neu('c@example.org', [tag]); await tun(c.id, { paid: true, paidAmount: 10700 }); const eins = satz(await euer(Y)); expect(eins).toEqual([[19, 8992, 1708, 10700]]);
  const an = await zeig(c.id, { advance: true, items: [{ desc: 'Anzahlung Verpflegung', qty: 1, unit: 17850, rate: '7' }] }); expect([an.snap.gross, an.snap.tax]).toEqual([10700, 700]);
  expect(satz(await euer(Y))).toEqual([[7, 10000, 700, 10700]]);
  // Der Rest danach folgt wieder den Einstellungen. Nach dem Storno bleibt die Auswertung, bis neu abgerechnet wird
  await tun(c.id, { paid: true, paidAmount: 17850 }); const rest = st(17850, 19) - st(10700, 19); expect(satz(await euer(Y))).toEqual([[19, 7150 - rest, rest, 7150], [7, 10000, 700, 10700]]);
  expect((await call(C + 'orga/rechnungen/' + an.id + '/stornieren', {}, T)).status).toBe(201); expect((await euer(Y)).vatIn).toBe(700 + rest);
}, 60_000);
