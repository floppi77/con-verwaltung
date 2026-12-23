// Zahl-QR-Code in Mails und unter „Meine Anmeldung“: immer der wirklich offene Betrag mit dem Verwendungszweck genau dieser Anmeldung.
import { expect, it } from 'vitest';
import { giroText, payImage, qrPng } from '../src/girocode';
import { bis } from './hilfen-warten';
import { C, anmelden, call, con, gast } from './hilfen-anmeldung';

const IBAN = 'DE89 3704 0044 0532 0130 00', konto = { payHolder: 'Spieleverein Q', payIban: IBAN, payBic: 'COBADEFFXXX' };
const b64 = (b: Uint8Array) => btoa(Array.from(b, x => String.fromCharCode(x)).join(''));
const bild = async (cents: number, ref: string) => b64(await qrPng(giroText({ holder: konto.payHolder, iban: IBAN.replace(/ /g, ''), bic: konto.payBic }, cents, ref)!));

it('QR-Code: richtiger Betrag und Zweck je Mail, nichts bei Helfern, Bezahltem und Mails ohne Zahlung; altes Skript geht ohne Anhang', async () => {
  const admin = await con({ ...konto, admission: 'orga', paymentText: 'Bitte bis zum 1. Mai überweisen.', refName: true }), T = { token: admin };
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  let kannAnhang = true; const mails: { to: string; subject: string; body: string; att: { name: string; b64: string }[] }[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => {
    const u = typeof i === 'string' ? i : (i as Request).url;
    if (!u.startsWith('https://script.google.com/')) return orig(i as any, o);
    const m = JSON.parse(String(o?.body));
    if (!m.to) return new Response(JSON.stringify(m.caps && kannAnhang ? { ok: true, att: true } : { ok: false, error: 'to' }));
    mails.push({ to: m.to, subject: m.subject, body: String(m.body ?? m.text ?? ''), att: m.attachments || [] }); return new Response('{"ok":true}');
  }) as typeof fetch;
  const an = (to: string, re = /./) => mails.filter(m => m.to === to && re.test(m.subject)), HINWEIS = /QR-Code für die Überweisung/;
  const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[], reg = async (mail: string) => (await liste()).find(r => r.email === mail);
  const zusage = async (ids: string[], body: string) => expect((await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids, subject: 'Zusage', body }, T)).status).toBe(200);
  try {
    const tok: Record<string, string> = {};
    for (const n of ['Anna', 'Ben', 'Hugo', 'Ida', 'Olga']) tok[n] = (await anmelden(n.toLowerCase() + '@example.org', n === 'Ben' ? [gast('Ben'), gast('Bea')] : [gast(n)])).data.token;
    const meine = async (n: string) => (await call(C + 'anmeldung/meine', undefined, { reg: tok[n] })).data;
    const id = async (n: string) => (await reg(n.toLowerCase() + '@example.org')).id as string;
    expect((await meine('Anna')).pay).toBeNull(); // noch nicht zugesagt: nichts zu überweisen
    expect((await call(C + 'orga/anmeldung/reg/' + await id('Hugo'), { helper: true }, T)).status).toBe(200);

    await zusage([await id('Anna'), await id('Ben'), await id('Hugo')], 'Hallo {Vorname}, du bist dabei.\n\n{Zahlung}');
    await zusage([await id('Ida')], 'Hallo {Vorname}, du bist dabei.');
    await bis(() => ['anna', 'ben', 'hugo', 'ida'].every(n => an(n + '@example.org', /Zusage/).length === 1), 5000);
    const [a] = an('anna@example.org', /Zusage/), [b] = an('ben@example.org', /Zusage/);
    const refA = (await meine('Anna')).payRef as string, refB = (await meine('Ben')).payRef as string;
    expect(refA).toMatch(/Anna Test$/); expect(refB).not.toBe(refA);
    expect(a.att).toEqual([{ name: 'QR-Code-Ueberweisung.png', type: 'image/png', b64: await bild(2500, refA) }]);
    expect(b.att[0].b64).toBe(await bild(5000, refB)); expect(b.att[0].b64).not.toBe(a.att[0].b64);
    for (const m of [a, b]) { expect(m.body).toMatch(HINWEIS); expect(m.body.match(/DE89 3704 0044 0532 0130 00/g)).toHaveLength(1); }
    for (const n of ['hugo', 'ida']) { const [m] = an(n + '@example.org', /Zusage/); expect(m.att, n).toEqual([]); expect(m.body, n).not.toMatch(HINWEIS); }

    // „Meine Anmeldung“: derselbe Betrag und Zweck wie in der Mail
    expect((await meine('Ben')).pay).toMatchObject({ holder: 'Spieleverein Q', iban: IBAN, cents: 5000, ref: refB });
    expect((await meine('Ben')).pay.qr).toMatch(/^<svg/); expect((await meine('Hugo')).pay).toBeNull();

    // Teilzahlung: nur noch der Rest; ganz bezahlt: nichts mehr
    expect((await call(C + 'orga/anmeldung/reg/' + await id('Ben'), { paid: true, paidAmount: 2000 }, T)).status).toBe(200);
    expect((await meine('Ben')).pay.cents).toBe(3000);
    expect((await call(C + 'orga/anmeldung/reg/' + await id('Anna'), { paid: true }, T)).status).toBe(200);
    expect((await meine('Anna')).pay).toBeNull();
    const n0 = mails.length;
    expect((await call(C + 'orga/rundmail', { subject: 'Erinnerung', body: 'Hallo {Vorname}\n\n{Zahlung}', audience: 'confirmed', confirm: true }, T)).status).toBe(201);
    await call(C + 'orga/rundmail/senden', {}, T); await bis(() => an('ben@example.org', /Erinnerung/).length > 0, 5000);
    expect(an('ben@example.org', /Erinnerung/)[0].att[0].b64).toBe(await bild(3000, refB));
    for (const m of an('anna@example.org', /Erinnerung/)) expect(m.att).toEqual([]);
    expect(mails.length).toBeGreaterThan(n0);

    // Altes Google-Skript ohne Anhänge: Die Mail kommt trotzdem an, ohne auf ein Bild zu verweisen
    kannAnhang = false; await zusage([await id('Olga')], 'Hallo {Vorname}\n\n{Zahlung}'); await bis(() => an('olga@example.org', /Zusage/).length === 1, 5000);
    const [o] = an('olga@example.org', /Zusage/); expect(o.att).toEqual([]); expect(o.body).not.toMatch(HINWEIS); expect(o.body).toMatch(/DE89 3704/);
  } finally { globalThis.fetch = orig; }

  // Speichern: falsche oder widersprüchliche Konten werden abgelehnt, ältere Oberflächen löschen das Konto nicht
  const s = (await call(C + 'orga/anmeldung', undefined, T)).data.settings, save = (x: Record<string, unknown>) => call(C + 'orga/anmeldung/einstellungen', { ...s, ...x }, T);
  for (const [x, re] of [[{ payIban: 'DE89 3704 0044 0532 0130 01' }, /IBAN stimmt nicht/], [{ payHolder: '' }, /Kontoinhaber/], [{ payBic: 'ABC' }, /BIC/], [{ paymentText: 'IBAN AT61 1904 3002 3457 3201' }, /andere IBAN/]] as const) { const r = await save(x); expect(r.status).toBe(400); expect(r.data.error).toMatch(re); }
  const { payHolder, payIban, payBic, ...alt } = s; expect((await call(C + 'orga/anmeldung/einstellungen', alt, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung', undefined, T)).data.settings).toMatchObject({ payHolder, payIban, payBic });
  expect(await payImage({ ...konto, payIban: '' }, 100, 'X')).toBeNull();
}, 60000);
