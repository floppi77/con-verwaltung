// Margenbesteuerung im Ablauf: Einstellungen, Rechnung mit Pflichthinweis, Anzahlung, Storno, Gewinnrechnung, Ausgaben, Abrechnung, Rechte, Löschen und Papierkorb.
import { expect, it } from 'vitest';
import { C, DB, call, con, day, gast } from './hilfen-anmeldung';

const st = (brutto: number, satz: number) => brutto - Number((2n * BigInt(brutto) * 100n + BigInt(100 + satz)) / (2n * BigInt(100 + satz)));
const rec = { recipient: { name: 'Anna Test', address: 'Weg 2\n12345 Ort' } };

it('Rechnung, Gewinnrechnung, Abrechnung und Löschen passen zusammen', async () => {
  const token = await con({ overnight: true, nightPlaces: 20, meals: { offered: true, overnight: 'optional', dayGuests: 'none' }, prices: { dayGuest: 2000, night: 4000, nightMeals: 5500 } }), T = { token };
  await call(C + 'orga/module', { modules: { rechnung: true, ausgaben: true } }, T); await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  const cfg = { variant: 'de', taxMode: 'margin', taxRate: '19', dayRate: '19', nightRate: '7', dueDays: 14, auto: 'off', split: {}, margin: { rate: '19', stay: 3000, meals: 1000 } };
  const r0 = await call(C + 'orga/rechnungen/einstellungen', cfg, T); expect(r0.status, JSON.stringify(r0.data)).toBe(200); expect(r0.data.cfg).toMatchObject({ taxMode: 'margin', margin: { rate: 19, stay: 3000, meals: 1000 } });
  expect((await call(C + 'orga/rechnungen/einstellungen', { ...cfg, margin: { stay: 3000 } }, T)).status).toBe(400);
  const f = (await call(C + 'anmeldung')).data, nights = f.nights.slice(0, 2).map((n: any) => n.day ?? n); expect(nights.length).toBe(2);
  const r = await call(C + 'anmeldung', { email: 'anna@example.org', inviteOk: false, persons: [{ ...gast('Anna'), stay: 'night', days: nights, gender: 'w', meals: true }, { ...gast('Ben'), stay: 'night', days: nights, gender: 'm' }, gast('Cleo')] }); expect(r.status, JSON.stringify(r.data)).toBe(201);
  // öffentliche Seite nennt keine Einkaufskosten
  expect(JSON.stringify((await call(C + 'anmeldung')).data)).not.toContain('"margin"');
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0], id = reg.id; expect(reg.amount).toBe(11000 + 8000 + 2000);
  await call(C + 'orga/anmeldung/reg/' + id, { status: 'confirmed' }, T);
  // Anna: 110 − 80 = 30 € Marge, Ben: 80 − 60 = 20 €; zusammen 50 €, Cleo 20 € normal mit 19 %
  const steuer = st(5000, 19) + st(2000, 19), euer = async () => (await call('admin/euer?von=' + day(-1) + '&bis=' + day(1), undefined, T)).data, sum = async () => { const e = await euer(); return [e.vatIn, e.open]; };
  const last = async () => JSON.parse((await DB().prepare('SELECT data FROM invoices ORDER BY seq DESC').first()).data), make = (b = {}) => call(C + 'orga/rechnungen/erstellen', { registrationId: id, ...rec, ...b }, T);
  await call(C + 'orga/anmeldung/reg/' + id, { paid: true, paidAmount: 10001 }, T); const e1 = await sum();
  expect((await make({ advance: true })).status).toBeLessThan(300); const adv = await last(); expect(adv.gross).toBe(10001); expect(adv.taxNote).toContain('Sonderregelung für Reisebüros'); expect(adv.margin.cover).toBe(Math.round(14000 * adv.groups.find((g: any) => g.rate === null).gross / 19000));
  expect(await sum()).toEqual(e1);
  await call(C + 'orga/anmeldung/reg/' + id, { paid: true, paidAmount: 21000 }, T); const e2 = await euer(); expect(e2.vatIn).toBe(steuer);
  expect(Object.fromEntries(e2.income.map((i: any) => [i.rate, i.net]))).toEqual({ reise: 14000, 'marge:19': 5000 - st(5000, 19), 19: 2000 - st(2000, 19) });
  const fin = await make(); expect(fin.status, JSON.stringify(fin.data)).toBeLessThan(300); const end = await last(); expect(adv.margin.cover + end.margin.cover).toBe(14000); expect((await euer()).vatIn).toBe(steuer);
  // Schlussrechnung und Anzahlung stornieren, dann eine gewöhnliche Rechnung: nur die Tagesgast-Zeile weist Steuer aus
  for (const x of (await call(C + 'orga/rechnungen', undefined, T)).data.invoices.filter((x: any) => x.kind === 'invoice')) expect((await call(C + 'orga/rechnungen/' + x.id + '/stornieren', {}, T)).status).toBeLessThan(300);
  expect((await last()).margin.cover).toBeLessThanOrEqual(0); expect((await make()).status).toBeLessThan(300); const s = await last();
  expect(s.groups.map((g: any) => [g.rate, g.gross, g.tax])).toEqual([[null, 19000, 0], [19, 2000, st(2000, 19)]]); expect([s.tax, s.gross, s.margin]).toEqual([st(2000, 19), 21000, { rate: 19, cover: 14000 }]); expect(s.taxNote).toBe('Für die Positionen ohne Steuerangabe gilt: Sonderregelung für Reisebüros');
  expect(JSON.stringify((await call(C + 'orga/rechnungen', undefined, T)).data.invoices)).not.toContain('cover');
  // Ausgaben: keine Vorsteuer aus dem eingekauften Teil
  const aus = (b: object) => call(C + 'orga/ausgaben', { payee: 'Haus', number: 'H1', category: 'venue', date: day(0), paidDate: day(0), note: '', amount: 16000, tax: 0, ...b }, T);
  expect((await aus({ travel: 16001 })).status).toBe(400); expect((await aus({ travel: 16000, tax: 100 })).status).toBe(400); expect((await aus({ travel: 15000, tax: 1000 })).status).toBe(400);
  const a = await aus({ travel: 15000, tax: 160 }); expect(a.status, JSON.stringify(a.data)).toBeLessThan(300);
  // geplant 140 € Einkauf, tatsächlich 150 € → im Verhältnis 80 : 60 verteilt: Anna 85,71, Ben 64,29 → Marge 24,29 + 15,71 = 40,00
  const rep = await call(C + 'orga/rechnungen/marge', undefined, T); expect(rep.status, JSON.stringify(rep.data)).toBe(200);
  expect(rep.data.report).toMatchObject({ guests: 2, regs: 1, noCost: 0, open: 0, kept: 0, bought: 15000, otherInvoices: 0, plan: { price: 19000, cost: 14000, margin: 5000, tax: st(5000, 19) }, real: { cost: 15000, margin: 4000, tax: st(4000, 19) } });
  expect(rep.data.report.rows).toBeUndefined(); expect(rep.data.csv).toContain('190,00;140,00;50,00;'); expect(rep.data.csv).not.toContain('Anna'); expect((await call(C + 'orga/rechnungen/marge')).status).toBe(401);
  const orga = (await call(C + 'orga/login', { key: (await call(C + 'orga/keys', { label: 'Vor Ort' }, T)).data.key })).data.token; expect(orga).toBeTruthy(); expect((await call(C + 'orga/rechnungen/marge', undefined, { token: orga })).status).toBe(403);
  expect(JSON.stringify((await call(C + 'orga/rechnungen', undefined, { token: orga })).data)).not.toContain('"stay":3000');
  const zip = (await call('admin/finanzamt', { conId: (await DB().prepare('SELECT id FROM cons').first()).id }, T)).data; expect(zip.marginFile).toBe('Margen-Abrechnung.csv'); expect(zip.marginCsv).toBe(rep.data.csv); expect(zip.sum.byTax.find((t: any) => t.travel).tax).toBe(0);
  // Löschen und Wiederherstellen, dann die ganze Con löschen: Abrechnung und Gewinnrechnung bleiben
  const vor = await euer(), n = async () => (await DB().prepare('SELECT COUNT(*) AS n FROM margin_records').first()).n, abr = async () => (await call(C + 'orga/rechnungen/marge', undefined, T)).data;
  const no = String((await DB().prepare('SELECT ref_no FROM registrations').first()).ref_no), del = await call(C + 'orga/anmeldung/reg/' + id + '/delete', { confirm: no }, T); expect(del.status, JSON.stringify(del.data)).toBe(200);
  expect(await n()).toBe(1); expect((await abr()).csv).toBe(rep.data.csv); expect((await euer()).vatIn).toBe(vor.vatIn);
  expect((await call(C + 'orga/anmeldung/papierkorb/' + id + '/zurueck', {}, T)).status).toBe(200); expect(await n()).toBe(0); expect((await abr()).csv).toBe(rep.data.csv); expect((await euer()).vatIn).toBe(vor.vatIn);
  // andere Steuerart: Einkaufskosten ruhen, bleiben aber gespeichert
  const small = await call(C + 'orga/rechnungen/einstellungen', { ...cfg, taxFor: 'all', taxMode: 'none', basis: 'small', margin: undefined }, T); expect(small.status, JSON.stringify(small.data)).toBe(200); expect(small.data.cfg.margin).toMatchObject({ stay: 3000 }); expect((await abr()).report).toBeNull();
  for (const x of (await call(C + 'orga/rechnungen', undefined, T)).data.invoices.filter((x: any) => x.kind === 'invoice' && !x.cancelledBy)) await call(C + 'orga/rechnungen/' + x.id + '/stornieren', {}, T);
  // Das Storno allein ändert an der Auswertung nichts, erst die neue Rechnung ohne Steuer
  expect((await euer()).vatIn).toBe(vor.vatIn); expect((await make()).status).toBeLessThan(300); expect((await euer()).vatIn).toBe(0); const klein = await last(); expect([klein.tax, klein.margin, klein.taxNote.includes('Reisebüros')]).toEqual([0, undefined, false]);
  for (const x of (await call(C + 'orga/rechnungen', undefined, T)).data.invoices.filter((x: any) => x.kind === 'invoice' && !x.cancelledBy)) await call(C + 'orga/rechnungen/' + x.id + '/stornieren', {}, T);
  expect((await call(C + 'orga/rechnungen/einstellungen', { ...cfg, taxFor: 'all' }, T)).status).toBe(200); expect((await euer()).vatIn).toBe(vor.vatIn);
  // stornierte Anmeldung: einbehaltener Betrag steht getrennt da
  await call(C + 'orga/anmeldung/reg/' + id, { status: 'cancelled', refunded: true, refundAmount: 20000 }, T); expect((await abr()).report).toMatchObject({ guests: 0, kept: 1000, keptCount: 1 });
  await DB().prepare("UPDATE registrations SET status = 'confirmed', refund_ms = NULL, refund_amount = NULL").run();
  const weg = await call('cons/delete', { slug: 'qa-con', confirm: 'qa-con' }, T); expect(weg.status, JSON.stringify(weg.data)).toBe(200);
  const nach = await euer(); expect([nach.vatIn, nach.surplus, nach.open]).toEqual([vor.vatIn, vor.surplus, 0]);
  const conId = (await DB().prepare('SELECT con_id FROM margin_records').first()).con_id, z2 = (await call('admin/finanzamt', { conId }, T)).data; expect(z2.marginCsv.split('\r\n').slice(1)).toEqual(zip.marginCsv.split('\r\n').slice(1));
  expect((await DB().prepare('SELECT data FROM margin_records').first()).data).not.toContain('Anna');
  expect((await call('admin/zahlungen/loeschen', { conId, confirm: 'LÖSCHEN' }, T)).status).toBe(200); expect((await DB().prepare('SELECT COUNT(*) AS n FROM margin_records').first()).n).toBe(0);
}, 60_000);
