// Rabatt je Zahlungsweg und Kartenzahlung über einen Zahlungslink: jeder Betrag unabhängig nachgerechnet, überall derselbe.
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { bis } from './hilfen-warten';
import { C, anmelden, call, con, day, gast } from './hilfen-anmeldung';
// @ts-ignore – reines JavaScript-Modul
import { cardUrl, discountProblems, discountShares, wayProblems } from '../public/zahlwege.js';
import { NO_WAYS, onlyWay, waysIn, wayText, amountLinks } from '../src/zahlwege';
import { costOf, type PersonIn, type TypeRow } from '../src/module/anmeldung/signup';
import type { RegSettings } from '../src/module/anmeldung/registration';

const DB = () => (env as any).DB as D1Database;
const WAYS = { payTransfer: true, payHolder: 'Spieleverein Q', payIban: 'DE89 3704 0044 0532 0130 00', payPaypal: true, paypalTo: 'VereinQ', payByCard: true, cardLink: 'https://buy.stripe.com/test_abc' };
const reg = (persons: any[], payWay?: string, mail = 'anna@example.org') => call(C + 'anmeldung', { email: mail, inviteOk: false, persons, ...(payWay === undefined ? {} : { payWay }) });
const meine = async (t: string) => (await call(C + 'anmeldung/meine', undefined, { reg: t })).data;

it('Rabatt: 60.000 Zufallsfälle stimmen mit einer eigenen Rechnung in ganzen Zahlen überein', () => {
  let bad = 0; const R = (n: number) => Math.floor(Math.random() * n);
  for (let i = 0; i < 60_000; i++) {
    const sums = Array.from({ length: 1 + R(6) }, () => R(5) ? R(60_000) : 0), free = sums.map(() => !R(5)), kind = R(2) ? 'percent' : 'fixed', amount = 1 + R(kind === 'percent' ? 5000 : 20_000), g = discountShares({ kind, amount }, sums, free) as number[];
    if (g.some((x, k) => !Number.isInteger(x) || x < 0 || x > sums[k])) bad++;
    if (kind === 'percent') sums.forEach((x, k) => { const p = BigInt(x) * BigInt(amount), q = p / 10000n + (p % 10000n >= 5000n ? 1n : 0n); if (BigInt(g[k]) !== q) bad++; });
    else if (g.reduce((a, x) => a + x, 0) !== Math.min(amount, sums.reduce((a, x, k) => a + (free[k] ? 0 : x), 0)) || g.some((x, k) => free[k] && x)) bad++;
    else { const all = sums.reduce((a, x, k) => a + (free[k] ? 0 : x), 0); if (all) g.forEach((x, k) => { if (!free[k] && Math.abs(x - sums[k] * Math.min(amount, all) / all) > 1) bad++; }); } // anteilig, höchstens 1 Cent Rundung
  }
  expect(bad).toBe(0);
});
it('Einstellungen: nur Rabatt, höchstens 50 %, nichts Fremdes; Kartenlink nur mit https', () => {
  const dis = (wayDiscounts: unknown) => waysIn({ wayDiscounts }, { ...NO_WAYS, payPaypal: true, paypalTo: 'V' }, true).wayDiscounts;
  expect(dis({ transfer: { kind: 'percent', amount: 300 }, paypal: { kind: 'fixed', amount: 0 }, __proto__x: { kind: 'fixed', amount: 5 } })).toEqual({ transfer: { kind: 'percent', amount: 300 } });
  for (const amount of [-300, 1.5, NaN, 'x']) expect(() => dis({ transfer: { kind: 'percent', amount } }), String(amount)).toThrow(/Rabatt/);
  expect(() => dis({ transfer: { kind: 'percent', amount: 5001 } })).toThrow(/50 %/); expect(discountProblems({ wayDiscounts: { transfer: { kind: 'percent', amount: 5000 } } }, 'EUR')).toEqual([]);
  expect((wayProblems({ payByCard: true }, 'EUR') as any)[0][0]).toBe('cardLink'); expect((wayProblems({ payByCard: true, cardLink: 'http://x.example' }, 'EUR') as any)[0][0]).toBe('cardLink'); expect(wayProblems({ payByCard: true, cardLink: 'https://pay.example/x' }, 'EUR')).toEqual([]);
});
it('Kartenlink: Betrag und Nummer nur bei Stripe, eigene Angaben bleiben', () => {
  expect(cardUrl('https://buy.stripe.com/abc?locale=de', 4205, 'Q-0042')).toBe('https://buy.stripe.com/abc?locale=de&prefilled_amount=4205&client_reference_id=Q-0042');
  expect(cardUrl('https://pay.example/x', 4205, 'Q-0042')).toBe('https://pay.example/x'); expect(cardUrl('https://buy.stripe.com.evil.example/x', 4205, 'Q-1')).toBe('https://buy.stripe.com.evil.example/x');
  expect(cardUrl('https://buy.stripe.com/a', 5, 'a&b=c')).toBe('https://buy.stripe.com/a?prefilled_amount=5'); expect(cardUrl('javascript:alert(1)', 5, 'x')).toBe('');
  const s = { payByCard: true, cardLink: 'https://buy.stripe.com/abc' }, t = wayText(s, '', 'de').join('\n');
  expect(amountLinks(t, s, 4205, 'Q-0042')).toContain('https://buy.stripe.com/abc?prefilled_amount=4205&client_reference_id=Q-0042\n');
  expect(amountLinks('https://buy.stripe.com/abcdef', s, 4205, 'Q-1')).toBe('https://buy.stripe.com/abcdef'); // anderer Link bleibt
});
it('Preis: vor der Sales Tax, je Anmeldung nur einmal, Helfer hin und zurück ohne Verlust', () => {
  const p = (n: number, x: Partial<PersonIn> = {}) => ({ stay: 'day', days: Array.from({ length: n }, (_, i) => '2027-01-0' + (i + 1)), meals: false, payWay: 'transfer', ...x }) as unknown as PersonIn;
  const s = (wayDiscounts: unknown, x = {}) => ({ overnight: false, dayGuests: true, meals: { offered: false }, prices: { dayGuest: 3333, dayGuestMeals: 0 }, salesTax: 0, payPaypal: true, paypalTo: 'V', wayDiscounts, ...x }) as unknown as RegSettings;
  const T = new Map<string, TypeRow>(), pct = s({ transfer: { kind: 'percent', amount: 300 } }), fix = s({ transfer: { kind: 'fixed', amount: 500 } });
  expect(costOf(pct, T, [p(2), p(1)]).total).toBe(6666 - 200 + 3333 - 100); expect(costOf(fix, T, [p(2), p(1)]).total).toBe(9999 - 500); expect(costOf(fix, T, [p(2, { payWay: 'paypal' })]).total).toBe(6666);
  expect(costOf(s({ transfer: { kind: 'fixed', amount: 500 } }, { payment: false }), T, [p(1)]).total).toBe(3333);
  for (const c of [pct, fix]) { // Summe aus Betrag und Erlass bleibt gleich, egal wer hilft
    const all = costOf(c, T, [p(2), p(1)]); for (const h of [[true, false], [false, true], [true, true]]) { const x = costOf(c, T, [p(2, { helper: h[0] }), p(1, { helper: h[1] })]); expect(x.total + x.waived, JSON.stringify(h)).toBe(all.total); }
  }
  const kept = costOf(fix, T, [p(2, { kept: 6166 }), p(1, { kept: 3333 })]); expect(kept.total).toBe(9499);
});
it('Anmeldung bis Rechnung: Wahl nötig, überall derselbe Betrag, nur der gewählte Weg', async () => {
  const mails: { to: string; subject: string; body: string }[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (_u: any, i: any) => { const b = JSON.parse(String(i?.body || '{}')); if (b.to) mails.push({ to: String(b.to), subject: b.subject, body: b.body }); return new Response('{"ok":true}'); }) as typeof fetch;
  try {
    const token = await con({ ...WAYS, prices: { dayGuest: 3333 }, wayDiscounts: { transfer: { kind: 'percent', amount: 300 } } }), T = { token };
    await call('verwaltung/mail', { url: 'https://script.google.com/macros/s/abc/exec', secret: 'geheim' }, T).catch(() => null);
    const save = (x: object) => call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'Q', privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 3333 }, ...x }, T);
    const form = (await call(C + 'anmeldung')).data;
    expect(form.payChoice.map((w: any) => [w.key, w.discount?.amount ?? 0])).toEqual([['transfer', 300], ['paypal', 0], ['card', 0]]); expect(JSON.stringify(form.payChoice)).not.toMatch(/VereinQ|stripe/);
    expect(await reg([gast('Anna')])).toMatchObject({ status: 400, data: { error: 'Bitte wählen, wie du bezahlen möchtest.' } }); expect((await reg([gast('Anna')], 'wero')).status).toBe(400);
    const a = (await reg([gast('Anna'), gast('Ari')], 'transfer')).data.token, b = (await reg([gast('Ben')], 'paypal', 'ben@example.org')).data.token, c = (await reg([gast('Cem')], 'card', 'cem@example.org')).data.token;
    expect(await meine(a)).toMatchObject({ amount: 2 * (3333 - 100), linesMatch: true, payWay: 'transfer', payWayName: 'Überweisung' }); expect((await meine(a)).persons[0].cost[1]).toMatchObject({ label: 'Rabatt: Überweisung', sum: -100 });
    expect((await meine(b)).amount).toBe(3333);
    const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[], id = Object.fromEntries((await liste()).map(r => [r.email.split('@')[0], r.id]));
    for (const k of ['anna', 'ben', 'cem']) await call(C + 'orga/anmeldung/reg/' + id[k], { status: 'confirmed' }, T);
    expect(await meine(a)).toMatchObject({ ways: [], pay: { cents: 6466 } });
    expect(await meine(b)).toMatchObject({ pay: null, ways: [{ kind: 'paypal', link: 'https://paypal.me/VereinQ/33.33EUR' }] }); expect((await meine(b)).ways).toHaveLength(1);
    expect((await meine(c)).ways).toEqual([{ kind: 'card', name: 'Karte', link: 'https://buy.stripe.com/test_abc?prefilled_amount=3333&client_reference_id=' + (await meine(c)).ref, to: '', info: '', filled: true }]);
    // Mails nennen nur den gewählten Weg
    const txt = async (k: string) => (await call(C + 'orga/anmeldung/reg/' + id[k] + '/mail', { preview: true, subject: 'x', body: '{Betrag} {Zahlung}' }, T)).data.text as string;
    expect(await txt('anna')).toMatch(/64,66\s€[^]*DE89/); expect(await txt('anna')).not.toMatch(/paypal|stripe/i); expect(await txt('ben')).toContain('paypal.me/VereinQ/33.33EUR'); expect(await txt('ben')).not.toMatch(/DE89|stripe/); expect(await txt('cem')).toMatch(/Karte: https:\/\/buy\.stripe\.com\/test_abc\?prefilled_amount=3333&client_reference_id=Q-0003/);
    // selbst ändern: andere Zahlungsart, anderer Betrag
    const m = await meine(b), body = (payWay?: string) => ({ email: m.email, inviteOk: false, note: '', persons: m.persons.map((p: any) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, stay: p.stay, days: p.days })), ...(payWay === undefined ? {} : { payWay }) });
    expect((await call(C + 'anmeldung/meine', body('transfer'), { reg: b })).data).toMatchObject({ amount: 3233, payWay: 'transfer' }); expect((await call(C + 'anmeldung/meine', body(), { reg: b })).data.amount).toBe(3233); expect((await call(C + 'anmeldung/meine', body('unsinn'), { reg: b })).status).toBe(400);
    // Admin ändert: erst Vorschau, dann speichern; zurück auf den alten Weg = alter Betrag
    const P = (k: string, payWay: string, e = '') => call(C + 'orga/anmeldung/reg/' + id[k] + '/buchung' + e, { persons: m.persons.map((p: any) => ({ id: p.id })), payWay }, T);
    expect((await P('ben', 'paypal', '/vorschau')).data).toMatchObject({ before: 3233, after: 3333, changes: ['Zahlungsart: Überweisung → PayPal'], warnings: [] }); expect((await meine(b)).amount).toBe(3233);
    expect((await P('ben', 'paypal')).data.after).toBe(3333); expect((await liste()).find(r => r.id === id.ben).payWay).toBe('paypal');
    // Rechnung: Positionen ergeben genau den Betrag
    await call(C + 'orga/module', { modules: { rechnung: true } }, T); await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T); await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: '7', dueDays: 14, auto: 'off' }, T);
    const inv = await call(C + 'orga/rechnungen/erstellen', { registrationId: id.anna, recipient: { name: 'Anna Test', address: 'Weg 2\n12345 Ort' } }, T); expect(inv.status, JSON.stringify(inv.data)).toBeLessThan(300);
    const snap = JSON.parse((await DB().prepare('SELECT data FROM invoices').first<{ data: string }>())!.data);
    expect(snap.lines.map((l: any) => l.total)).toEqual([3333, -100, 3333, -100]); expect([snap.gross, snap.net + snap.tax, snap.net]).toEqual([6466, 6466, Math.round(6466 / 1.07)]); expect(snap.ways).toBeUndefined();
    // bezahlt: Zahlungsart steht fest; später abgeschalteter Rabatt ändert keinen Betrag
    await call(C + 'orga/anmeldung/reg/' + id.ben, { paid: true }, T); expect((await call(C + 'anmeldung/meine', body('transfer'), { reg: b })).data).toMatchObject({ amount: 3333, payWay: 'paypal', payWayFixed: true });
    expect((await save({ wayDiscounts: {} })).status).toBe(200); expect((await call(C + 'anmeldung')).data.payChoice).toEqual([]); expect((await meine(a)).amount).toBe(6466); expect(await meine(a)).toMatchObject({ linesMatch: true, priceHeld: true }); // vereinbart mit Rabatt, dabei bleibt es
    expect((await reg([gast('Dora')], undefined, 'dora@example.org')).status).toBe(201); // ohne Rabatt fragt niemand
  } finally { globalThis.fetch = orig; }
}, 60_000);
it('Eigener Weg bleibt richtig zugeordnet, wenn ein anderer dazukommt; abgeschalteter Weg zeigt wieder alle', () => {
  const s = { payTransfer: true, payOther: true, otherWays: [{ name: 'Neu', info: 'x' }, { name: 'Bar', info: 'am Einlass' }], wayDiscounts: { 'other:Bar': { kind: 'fixed' as const, amount: 100 } } };
  expect(onlyWay(s, 'other:Bar')).toMatchObject({ payTransfer: false, payOther: true, otherWays: [{ name: 'Bar', info: 'am Einlass' }] }); expect(onlyWay(s, 'paypal')).toBe(s); expect(onlyWay(s, '')).toBe(s);
});
