// Zahlungswege (Überweisung, PayPal, Wero, eigene): richtiger Betrag im Link, nichts Fremdes als Link, mehrere zugleich, nichts vor der Zusage.
import { expect, it } from 'vitest';
import { bis } from './hilfen-warten';
import { C, anmelden, call, con, gast } from './hilfen-anmeldung';
// @ts-ignore – reines JavaScript-Modul
import { linkIn, paypalIn, paypalLink, wayProblems, waysOn, weroIn } from '../public/zahlwege.js';
// @ts-ignore – reines JavaScript-Modul
import { regProblems } from '../public/pruefregeln.js';
import { waysText } from '../src/module/rechnung/layout';
import { invoiceMail } from '../src/module/rechnung/mailtext';
import { slipOf } from '../src/module/rechnung/zahlteil';
import { NO_WAYS, amountLinks, onlyTransfer, payWays, wayText, waysIn } from '../src/zahlwege';

it('PayPal-Link: Name, Betrag und Währung stimmen auf den Cent', () => {
  for (const v of ['MeinVerein', '@MeinVerein', 'paypal.me/MeinVerein', 'https://www.paypal.me/MeinVerein', 'https://paypal.me/MeinVerein/25EUR', 'https://www.paypal.com/paypalme/MeinVerein', 'https://www.paypal.com/de/paypalme/MeinVerein/']) expect(paypalIn(v), v).toEqual({ name: 'MeinVerein', mail: '' });
  expect(paypalIn('kasse@verein.example')).toEqual({ name: '', mail: 'kasse@verein.example' });
  for (const v of ['', 'Mein Verein', 'mein-verein', 'x'.repeat(21), 'https://paypal.me.evil.example/Verein', 'https://evil.example/paypal.me/Verein', 'https://paypal.me/Verein/../x', 'javascript:alert(1)', 'https://paypal.me/"onclick=x']) expect(paypalIn(v), v).toBeNull();
  // Gegenrechnung über Zeichenketten statt Division: jeder Betrag bis 300 € und große Beträge
  for (let c = 1; c <= 30_000; c++) { const t = String(c).padStart(3, '0'); expect(paypalLink('V', c, 'EUR')).toBe('https://paypal.me/V/' + t.slice(0, -2) + '.' + t.slice(-2) + 'EUR'); }
  expect(paypalLink('V', 123_456_789, 'USD')).toBe('https://paypal.me/V/1234567.89USD'); expect(paypalLink('V', 5, 'CHF')).toBe('https://paypal.me/V/0.05CHF'); expect(paypalLink('V', 0, 'EUR')).toBe('https://paypal.me/V');
});
it('Wero und Links: nur Nummer, E-Mail-Adresse oder https', () => {
  for (const v of ['+49 170 1234567', '0170 1234567', '0170/1234567', 'kasse@verein.example']) expect(weroIn(v), v).toBe(v);
  for (const v of ['170 1234567', '0170', '+49 170 abc', 'https://x.example', '<b>@x.de', '0'.repeat(20)]) expect(weroIn(v), v).toBeNull();
  expect(linkIn('https://bank.example/pay?x=1')).toBe('https://bank.example/pay?x=1');
  for (const v of ['http://bank.example', 'javascript:alert(1)', 'https://user:pw@bank.example/', 'https://localhost', 'https://a b.example', 'https://x.example/"onclick', 'data:text/html,x', '//x.example']) expect(linkIn(v), v).toBeNull();
});
it('Auswahl: mehrere zugleich, Wero nur in Euro, mindestens einer, gleiche Meldungen in Verwaltung und Server', async () => {
  const all = { ...NO_WAYS, payPaypal: true, paypalTo: 'V', payWero: true, weroTo: '0170 1234567', payOther: true, otherWays: [{ name: 'Bar', info: 'am Einlass' }] };
  expect(waysOn(all, 'EUR')).toEqual(['transfer', 'paypal', 'wero', 'other']); expect(waysOn(all, 'CHF')).toEqual(['transfer', 'paypal', 'other']); expect(waysOn({}, 'EUR')).toEqual(['transfer']);
  expect(wayProblems({}, 'EUR')).toEqual([]);
  const bad: [Record<string, unknown>, string][] = [[{ payTransfer: false }, 'payTransfer'], [{ payTransfer: false, payWero: true, weroTo: '0170 1234567' }, ''], [{ payPaypal: true }, 'paypalTo'], [{ payPaypal: true, paypalTo: 'Mein Verein' }, 'paypalTo'], [{ paypalTo: 'https://evil.example/x' }, 'paypalTo'],
    [{ payWero: true }, 'weroTo'], [{ payWero: true, weroTo: 'x' }, 'weroTo'], [{ payWero: true, weroLink: 'http://x.example' }, 'weroLink'], [{ payOther: true }, 'otherWays'], [{ payOther: true, otherWays: [{ name: '', info: 'x' }] }, 'other:0:name'], [{ payOther: true, otherWays: [{ name: 'Bar', info: '' }] }, 'other:0:info']];
  for (const [s, key] of bad) {
    const p = wayProblems(s, 'EUR') as [string, string][]; expect(p[0]?.[0] ?? '', JSON.stringify(s)).toBe(key);
    if (key) { expect(() => waysIn(s, NO_WAYS, true)).toThrow(p[0][1]); expect((regProblems({ ...s, currency: 'EUR' }) as any[]).map(x => x.text)).toContain(p[0][1]); } else expect(() => waysIn(s, NO_WAYS, true)).not.toThrow();
    expect(() => waysIn(s, NO_WAYS, false)).not.toThrow(); // Modul „Preise & Zahlung“ aus: nichts zu prüfen
  }
  // fehlende Felder (ältere Oberfläche) behalten ihren Wert
  expect(waysIn({}, all, true)).toEqual(all); expect(waysIn({ paypalTo: 'Neu' }, all, true)).toEqual({ ...all, paypalTo: 'Neu' });
  expect(waysIn({ payOther: true, otherWays: Array.from({ length: 9 }, (_, i) => ({ name: 'W' + i, info: 'x' })) }, NO_WAYS, true).otherWays).toHaveLength(3);
  expect(onlyTransfer({})).toBe(true); expect(onlyTransfer(all)).toBe(false); expect(onlyTransfer({ payTransfer: false, payOther: true, otherWays: [{ name: 'Bar', info: 'x' }] })).toBe(false);
});
it('Mailtext: jeder Weg einmal, Betrag im PayPal-Link, nicht doppelt zum eigenen Text', () => {
  const s = { payPaypal: true, paypalTo: 'Verein', payWero: true, weroTo: '0170 1234567', weroLink: 'https://bank.example/w', payOther: true, otherWays: [{ name: 'Bar', info: 'am Einlass' }, { name: 'Karte', info: 'https://kasse.example/k' }] };
  expect(payWays(s, 1999).map(w => w.link || w.info)).toEqual(['https://paypal.me/Verein/19.99EUR', 'https://bank.example/w', 'am Einlass', 'https://kasse.example/k']);
  const t = wayText(s, '', 'de').join('\n\n');
  expect(t).toMatch(/PayPal: https:\/\/paypal\.me\/Verein\n[^]*Wero: an 0170 1234567\nOder über diesen Link: https:\/\/bank\.example\/w[^]*Bar: am Einlass\n\nKarte: https:\/\/kasse\.example\/k$/);
  expect(wayText(s, 'Zahlt per paypal.me/Verein oder bar am Einlass', 'de').join(' ')).not.toMatch(/PayPal|Bar:/);
  expect(amountLinks(t, s, 4250)).toContain('PayPal: https://paypal.me/Verein/42.50EUR\n');
  expect(amountLinks('https://paypal.me/Verein/10EUR https://paypal.me/VereinAlt', s, 4250)).toBe('https://paypal.me/Verein/10EUR https://paypal.me/VereinAlt'); // eigener Betrag und fremder Name bleiben
});
it('Rechnung: nennt die anderen Wege; ohne Überweisung weder Konto noch QR-Zahlteil', () => {
  const s = { v: 1, currency: 'CHF', land: 'CH', variant: 'de', kind: 'invoice', number: 'RE-1', issueDate: '2026-12-26', dueDate: '2027-01-09', conName: 'Con', ref: 'Q-0001', periodFrom: '', periodTo: '', lines: [], gross: 5000, net: 5000, tax: 0, paid: null, taxMode: 'none', taxRate: 0, taxNote: '', intro: '', outro: '', payInfo: '',
    issuer: { name: 'Verein Q', address: 'Weg 1\n8000 Zürich', iban: 'CH93 0076 2011 6238 5295 7', bank: 'Bank Q', bic: '' }, recipient: { name: 'Anna Test', company: '', address: 'Gasse 2\n3000 Bern' } } as any;
  const text = (x: any) => invoiceMail(x, { host: 'h', code: '' } as any).body;
  expect(slipOf(s)).not.toBeNull(); expect(text(s)).toMatch(/Bitte überweise .*Bank Q/s); expect(text(s)).not.toMatch(/möglich/);
  const both = { ...s, ways: { names: 'PayPal, TWINT', only: false } }, only = { ...s, ways: { names: 'PayPal', only: true } };
  expect(slipOf(both)).not.toBeNull(); expect(text(both)).toMatch(/Bank Q.*Auch möglich: PayPal, TWINT\./s); expect(waysText(both)).toMatch(/^Auch möglich: PayPal, TWINT\./);
  expect(slipOf(only)).toBeNull(); expect(text(only)).toMatch(/Bitte zahle .*Zahlungsweg: PayPal\./s); expect(text(only)).not.toMatch(/Bank Q|überweise /); expect(waysText(only)).toMatch(/^Bitte zahlen Sie den Betrag bis zum 09\.01\.2027 unter Angabe von „Q-0001“ mit PayPal\./);
  expect(waysText({ ...only, variant: 'en-US' })).toMatch(/^Please pay by January 9, 2027 with PayPal, quoting “Q-0001”/);
});
it('Von der Einstellung bis zur Zusage: alle Wege erst mit Zusage, immer der offene Betrag', async () => {
  const admin = await con({ admission: 'orga', paymentText: 'Bitte bis zum 1. Mai zahlen.', payHolder: 'Spieleverein Q', payIban: 'DE89 3704 0044 0532 0130 00', payPaypal: true, paypalTo: 'https://paypal.me/VereinQ', payWero: true, weroTo: 'kasse@verein.example', payOther: true, otherWays: [{ name: 'Bar', info: 'am Einlass' }] }), T = { token: admin };
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: { to: string; subject: string; body: string }[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => {
    const u = typeof i === 'string' ? i : (i as Request).url;
    if (!u.startsWith('https://script.google.com/')) return orig(i as any, o);
    const m = JSON.parse(String(o?.body)); if (!m.to) return new Response(JSON.stringify({ ok: true, att: true }));
    mails.push({ to: m.to, subject: m.subject, body: String(m.body ?? m.text ?? '') }); return new Response('{"ok":true}');
  }) as typeof fetch;
  try {
    const save = (b: object) => call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'Q', privacyText: 'D {Zahlungsdienste}', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 2599 }, admission: 'orga', paymentText: 'Bitte bis zum 1. Mai zahlen.', ...b }, T);
    expect((await save({})).status).toBe(200); // ohne die neuen Felder: Auswahl bleibt
    expect(await save({ paypalTo: 'https://evil.example/VereinQ' })).toMatchObject({ status: 400 }); expect(await save({ payTransfer: false, payPaypal: false, payWero: false, payOther: false })).toMatchObject({ status: 400, data: { error: 'Bitte mindestens einen Zahlungsweg anbieten.' } });
    const form = (await call(C + 'anmeldung')).data;
    expect(form.payWay).toBe('Überweisung, PayPal, Wero oder Bar'); expect(form.privacyText).toMatch(/Bezahlung über PayPal \(PayPal \(Europe\).*, Wero \(nur wenn/);
    expect(JSON.stringify({ ...form, privacyText: '' })).not.toMatch(/VereinQ|kasse@verein/); // öffentlich stehen nur die Namen der Wege
    const tok = (await anmelden('anna@example.org')).data.token, tok2 = (await anmelden('ben@example.org', [gast('Ben'), gast('Bea')])).data.token;
    const meine = async (t = tok) => (await call(C + 'anmeldung/meine', undefined, { reg: t })).data;
    expect(await meine()).toMatchObject({ pay: null, ways: [] });
    const liste = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[], id = (m: string) => liste.find(r => r.email === m).id;
    expect((await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids: [id('anna@example.org'), id('ben@example.org')], subject: 'Zusage', body: 'Hallo {Vorname}\n\n{Zahlung}' }, T)).status).toBe(200);
    await bis(() => mails.filter(m => m.subject === 'Zusage').length === 2, 5000);
    const a = mails.find(m => m.to === 'anna@example.org' && m.subject === 'Zusage')!.body, ref = (await meine()).payRef;
    expect(a).toMatch(/Bitte bezahle 25,99\s€\.\nVerwendungszweck: /); expect(a.match(/https:\/\/paypal\.me\/VereinQ\/25\.99EUR/g)).toHaveLength(1); expect(a.match(/DE89 3704/g)).toHaveLength(1);
    expect(a).toMatch(/Such dir einen Weg aus – einer genügt\.\n\nÜberweisung\nEmpfänger: Spieleverein Q\nIBAN/); expect(a).toMatch(/Wero: an kasse@verein\.example/); expect(a).toMatch(/Bar: am Einlass/); expect(a).toContain(ref);
    expect(mails.find(m => m.to === 'ben@example.org' && m.subject === 'Zusage')!.body).toContain('https://paypal.me/VereinQ/51.98EUR');
    expect((await meine()).ways).toEqual([{ kind: 'paypal', name: 'PayPal', link: 'https://paypal.me/VereinQ/25.99EUR', to: '', info: '' }, { kind: 'wero', name: 'Wero', link: '', to: 'kasse@verein.example', info: '' }, { kind: 'other', name: 'Bar', link: '', to: '', info: 'am Einlass' }]);
    expect((await meine()).paymentText).toBe('Bitte bis zum 1. Mai zahlen.');
    // Teilzahlung: nur der Rest; ganz bezahlt oder Helfer: nichts mehr
    await call(C + 'orga/anmeldung/reg/' + id('ben@example.org'), { paid: true, paidAmount: 2000 }, T);
    expect(await meine(tok2)).toMatchObject({ openAmount: 3198, pay: { cents: 3198 } }); expect((await meine(tok2)).ways[0].link).toBe('https://paypal.me/VereinQ/31.98EUR');
    await call(C + 'orga/anmeldung/reg/' + id('anna@example.org'), { paid: true }, T); expect(await meine()).toMatchObject({ pay: null, ways: [] });
    // Überweisung aus: kein Konto und kein QR-Code mehr, das Konto bleibt aber gespeichert
    expect((await save({ payTransfer: false })).status).toBe(200);
    expect(await meine(tok2)).toMatchObject({ pay: null }); expect((await meine(tok2)).ways).toHaveLength(3); expect((await call(C + 'anmeldung')).data.payWay).toBe('PayPal, Wero oder Bar');
    const cfg = (await call(C + 'orga/anmeldung', undefined, T)).data; expect(JSON.stringify(cfg)).toMatch(/DE89 3704 0044 0532 0130 00/);
    const v = (await call(C + 'orga/anmeldung/texte-vorschau', { infoText: '', privacyText: '', paymentText: '', payPaypal: true, paypalTo: 'Neu', mailBody: '{Zahlung}' }, T)).data;
    expect(v.ways[0].link).toBe('https://paypal.me/Neu/45.00EUR'); expect(v.mail.text).toContain('https://paypal.me/Neu/42.00EUR');
  } finally { globalThis.fetch = orig; }
}, 60_000);
