// Betrag weicht von den Preisen ab (von Hand festgelegt, Preise später geändert): Rechnung und Gewinnrechnung nehmen die richtigen Steuersätze.
// Dazu die Hinweise rund um Rechnungen: 0 %, Überzahlung, Widerspruch zu „Land & Recht“, Rechnung passt nicht mehr zur Anmeldung.
import { expect, it } from 'vitest';
import { sharesFor } from '../src/module/rechnung/leistung';
import { cfgOf, invoiceWarnings, loadIssuer } from '../src/module/rechnung/rechnung';
import { env } from 'cloudflare:test';
import { DB, call, con, day, gast } from './hilfen-anmeldung';

let T = {}, C = '', n = 0; // jede Prüfung bekommt ihre eigene Con

const rund = (a: bigint, b: bigint) => (2n * a + b) / (2n * b);
const netto = (brutto: number, satz: number) => Number(rund(BigInt(brutto) * 100n, 100n + BigInt(satz)));
const rec = { recipient: { name: 'Anna Test', address: 'Weg 2\n12345 Ort' } };
const CFG = { variant: 'de', taxMode: 'rate', taxRate: '19', nightRate: '7', dayRate: '', dueDays: 14, auto: 'off' };
const last = async () => JSON.parse((await DB().prepare('SELECT data FROM invoices ORDER BY seq DESC').first()).data);
const groups = (s: any) => Object.fromEntries(s.groups.map((g: any) => [g.rate, [g.gross, g.net, g.tax]]));
const euer = async () => (await call('admin/euer?von=' + day(-1) + '&bis=' + day(1), undefined, T)).data;
const list = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];

async function start() {
  if (!n) T = { token: await con() };
  const slug = 'fest-' + ++n; C = 'c/' + slug + '/';
  expect((await call('cons', { name: 'Fest', slug, firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00', status: 'active' }, T)).status).toBeLessThan(300);
  await call('cons/status', { slug, status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'Q', privacyText: 'D', dayGuests: true, overnight: true, nightPlaces: 50, meals: { offered: false }, prices: { dayGuest: 2000, night: 4000 } }, T);
  await call(C + 'orga/module', { modules: { rechnung: true } }, T);
  await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  const r = await call(C + 'orga/rechnungen/einstellungen', CFG, T); expect(r.status, JSON.stringify(r.data)).toBe(200);
  const f = (await call(C + 'anmeldung')).data, nights = f.nights.slice(0, 2).map((n: any) => n.day ?? n);
  const add = async (email: string, persons: any[]) => { const x = await call(C + 'anmeldung', { email, inviteOk: false, persons }); expect(x.status, JSON.stringify(x.data)).toBe(201);
    const g = (await list()).find(y => y.email === email); await call(C + 'orga/anmeldung/reg/' + g.id, { status: 'confirmed' }, T); return g; };
  const night = (n: string) => ({ ...gast(n), stay: 'night', days: nights, gender: 'w' });
  const make = (id: string, b = {}) => call(C + 'orga/rechnungen/erstellen', { registrationId: id, ...rec, ...b }, T);
  return { add, night, make };
}

it('Fester Betrag ohne Aufteilung nach Leistungen: Satz je Teilnahmeart, gemischt im Verhältnis der Preise, Gewinnrechnung gleich', async () => {
  const { add, night, make } = await start();
  const cases: [string, any[], number, Record<number, number>][] = [
    ['nacht@example.org', [night('Anna')], 5000, { 7: 5000 }],                             // vorher fälschlich 19 %
    ['tag@example.org', [gast('Ben')], 1500, { 19: 1500 }],
    ['beide@example.org', [night('Cleo'), gast('Dora')], 9999, { 7: Number(rund(9999n * 8000n, 10000n)), 19: 9999 - Number(rund(9999n * 8000n, 10000n)) }],
  ];
  let steuer = 0;
  for (const [mail, people, amount, want] of cases) {
    const g = await add(mail, people);
    expect((await call(C + 'orga/anmeldung/reg/' + g.id, { amountOverride: amount }, T)).status).toBe(200);
    await call(C + 'orga/anmeldung/reg/' + g.id, { paid: true, paidAmount: amount }, T);
    const vorher = await euer(), r = await make(g.id); expect(r.status, JSON.stringify(r.data)).toBe(201);
    const s = await last(), got = groups(s);
    expect(Object.keys(got).sort()).toEqual(Object.keys(want).sort());
    for (const [satz, brutto] of Object.entries(want)) expect(got[satz]).toEqual([brutto, netto(brutto, +satz), brutto - netto(brutto, +satz)]);
    steuer += s.tax; expect(vorher.vatIn).toBe(steuer); expect((await euer()).vatIn).toBe(steuer);
  }
});

it('Preise nach der Anmeldung geändert: bisheriger Betrag, aber der richtige Satz', async () => {
  const { add, night, make } = await start(), g = await add('alt@example.org', [night('Anna')]);
  await DB().prepare("UPDATE cons SET settings = json_set(settings, '$.anmeldung.prices.night', 9000) WHERE slug = ?").bind(C.split('/')[1]).run();
  expect((await make(g.id)).status).toBe(201); const s = await last();
  expect([s.gross, Object.keys(groups(s))]).toEqual([8000, ['7']]);
});

it('Satz nicht sicher bestimmbar: lieber keine Rechnung als eine geratene', () => {
  const c = { taxRate: 19, nightRate: 7 }, free = (stay: string) => ({ stay, lines: [], base: [], kept: false }) as any;
  expect(sharesFor(c, [free('night')], 1000)).toEqual([{ rate: 7, gross: 1000 }]);
  expect(sharesFor(c, [free('day'), free('day')], 1000)).toEqual([{ rate: 19, gross: 1000 }]);
  expect(sharesFor(c, [free('night'), free('day')], 1000)).toEqual([]);
  expect(sharesFor(c, [], 1000)).toEqual([]); expect(sharesFor({ taxRate: 19 }, [], 1000)).toEqual([{ rate: 19, gross: 1000 }]);
  expect(sharesFor(c, [free('night')], 0)).toEqual([]);
});

it('Betrag nach der Rechnung geändert: Warnung beim Ändern und Kennzeichen in der Übersicht, auch nach Storno der Anmeldung', async () => {
  const { add, night, make } = await start(), g = await add('a@example.org', [night('Anna')]);
  const r = await make(g.id); expect(r.status).toBe(201);
  const row = async () => (await call(C + 'orga/rechnungen', undefined, T)).data.invoices.find((x: any) => x.id === r.data.id);
  expect(await row()).not.toHaveProperty('regAmount'); expect(await row()).not.toHaveProperty('regCancelled');
  const same = await call(C + 'orga/anmeldung/reg/' + g.id, { amountOverride: 8000 }, T); expect(same.data.warnings || []).toEqual([]);
  const ch = await call(C + 'orga/anmeldung/reg/' + g.id, { amountOverride: 5000 }, T);
  expect(ch.data.warnings.join(' ')).toContain(r.data.number); expect((await row()).regAmount).toBe(5000);
  await call(C + 'orga/anmeldung/reg/' + g.id, { amountOverride: null }, T); expect(await row()).not.toHaveProperty('regAmount');
  await call(C + 'orga/anmeldung/reg/' + g.id, { status: 'cancelled' }, T); expect((await row()).regCancelled).toBe(true);
  await call(C + 'orga/rechnungen/' + r.data.id + '/stornieren', {}, T); expect(await row()).not.toHaveProperty('regCancelled');
});

it('Anzahlungsrechnung: passt, solange sie nicht höher ist als der heutige Betrag; mit Schlussrechnung zählt die Summe', async () => {
  const { add, night, make } = await start(), g = await add('b@example.org', [night('Anna')]);
  await call(C + 'orga/anmeldung/reg/' + g.id, { paid: true, paidAmount: 3000 }, T);
  expect((await make(g.id, { advance: true })).status).toBe(201);
  const off = async () => (await call(C + 'orga/rechnungen', undefined, T)).data.invoices.filter((x: any) => x.regAmount !== undefined).map((x: any) => [x.phase, x.regAmount]);
  expect(await off()).toEqual([]);
  await call(C + 'orga/anmeldung/reg/' + g.id, { amountOverride: 2000 }, T); expect(await off()).toEqual([['advance', 2000]]);
  await call(C + 'orga/anmeldung/reg/' + g.id, { amountOverride: null, paid: true, paidAmount: 8000 }, T);
  expect((await make(g.id)).status).toBe(201); expect(await off()).toEqual([]);
  await call(C + 'orga/anmeldung/reg/' + g.id, { amountOverride: 7000 }, T); expect(await off()).toEqual([['final', 7000]]);
});

it('0 %: Hinweis fehlt → Warnung, eingetragen → steht auf der Rechnung', async () => {
  const { add, make } = await start(), g = await add('n@example.org', [gast('Ben')]);
  const cfg = (b: object) => call(C + 'orga/rechnungen/einstellungen', { ...CFG, ...b }, T), warn = async () => (await call(C + 'orga/rechnungen', undefined, T)).data.warnings.de.join(' ');
  expect(await warn()).not.toContain('0 %');
  expect((await cfg({ dayRate: '0' })).status).toBe(200); expect(await warn()).toContain('0 %');
  expect((await cfg({ dayRate: '0', zeroNote: 'steuerfrei nach Beispielvorschrift' })).data.cfg.zeroNote).toBe('steuerfrei nach Beispielvorschrift'); expect(await warn()).not.toContain('0 %');
  expect((await make(g.id)).status).toBe(201); expect((await last()).zeroNote).toBe('steuerfrei nach Beispielvorschrift');
});

it('Widerspruch zwischen „Land & Recht“ und den Rechnungen wird gemeldet', async () => {
  await start(); const row = await DB().prepare('SELECT settings FROM cons WHERE slug = ?').bind(C.split('/')[1]).first(), cfg = cfgOf(row as any), iss = await loadIssuer(env as any);
  const has = (c: any, status: string) => invoiceWarnings('de', c, iss, status).some(x => x.includes('Land & Recht'));
  expect([has(cfg, 'klein'), has(cfg, 'frei'), has(cfg, 'regel'), has(cfg, 'offen'), has(cfg, '')]).toEqual([true, true, false, false, false]);
  const ohne = { ...cfg, taxMode: 'none' }; expect([has(ohne, 'klein'), has(ohne, 'regel')]).toEqual([false, true]);
});
