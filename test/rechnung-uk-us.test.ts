// Rechnungen für Großbritannien und die USA: Kontofelder (Sort Code, Routing, Kontonummer) mit Prüfung, im Kontrollcode und auf der Prüfseite,
// VAT-Hinweis ohne VAT-Nummer, Finanzamt-Export in englischer Schreibweise (Komma, Dezimalpunkt, Datum je Land).
import { env as rawEnv, exports } from 'cloudflare:workers';
import type { Env } from '../src/env';
import { expect, it } from 'vitest';
import { checkCode } from '../src/module/rechnung/echtheit';
import { cleanAccountNo, cleanRouting, cleanSortCode } from '../src/module/rechnung/rechnung';
import type { Snapshot } from '../src/module/rechnung/layout';

const env = rawEnv as unknown as Env;
const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, data: ct.includes('json') ? ((await r.json()) as any) : null };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Kontofelder: Prüfung von Sort Code, Routingnummer (ABA-Prüfsumme) und Kontonummer', () => {
  expect(cleanSortCode('123456')).toBe('12-34-56'); expect(cleanSortCode('12 34 56')).toBe('12-34-56'); expect(cleanSortCode('')).toBe('');
  expect(() => cleanSortCode('12-34-5')).toThrow(); expect(() => cleanSortCode('ab-cd-ef')).toThrow();
  expect(cleanRouting('021000021')).toBe('021000021'); expect(cleanRouting('')).toBe('');
  expect(() => cleanRouting('021000022')).toThrow(); expect(() => cleanRouting('12345')).toThrow();
  expect(cleanAccountNo('12345678')).toBe('12345678'); expect(cleanAccountNo('')).toBe('');
  expect(() => cleanAccountNo('12')).toThrow(); expect(() => cleanAccountNo('abcd1234')).toThrow();
});

it('Kontrollcode: neue Kontofelder gehen ein, Codes älterer Rechnungen (ohne diese Felder) bleiben gleich', async () => {
  const base: Snapshot = { v: 1, variant: 'en-GB', kind: 'invoice', number: 'RE-2027-0001', issueDate: '2027-01-02', conName: 'X', ref: 'X-1', periodFrom: '2027-01-01', periodTo: '2027-01-02', dueDate: '2027-01-16',
    issuer: { name: 'Club', address: 'a', email: '', phone: '', website: '', taxNo: '', vatId: '', bank: 'Bank', iban: '', bic: '', footer: '' }, recipient: { name: 'A', company: '', address: '', vatId: '', reference: '' },
    lines: [], taxMode: 'none', taxRate: 0, taxNote: '', gross: 2000, net: 2000, tax: 0, paid: null, intro: '', outro: '', payInfo: '' };
  const old = await checkCode(env, base);
  expect(old).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
  expect(await checkCode(env, { ...base, issuer: { ...base.issuer, sortCode: '', accountNo: '', routing: '' } })).toBe(old); // leer = wie früher
  const a = await checkCode(env, { ...base, issuer: { ...base.issuer, sortCode: '12-34-56', accountNo: '12345678' } });
  expect(a).not.toBe(old);
  expect(await checkCode(env, { ...base, issuer: { ...base.issuer, sortCode: '12-34-56', accountNo: '12345679' } })).not.toBe(a); // geänderte Kontonummer = anderer Code
});

it('UK/USA: Aussteller mit Sort Code und Konto, VAT-Hinweis, Prüfseite, englischer Finanzamt-Export', async () => {
  const T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'UK Con', slug: 'ukcon', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token };
  const C = 'c/ukcon/';
  await call('cons/status', { slug: 'ukcon', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'UK', dayGuests: true, overnight: false, admission: 'auto', prices: { dayGuest: 1000 } }, T);
  await call(C + 'orga/module', { modules: { rechnung: true } }, T);
  // Kontofelder werden geprüft
  const issuer = { name: 'Games Club Ltd', address: '1 High Street\nLondon\nUnited Kingdom', bank: 'Barclays', numberPrefix: 'INV-{JJJJ}-', taxNo: '1234567890' };
  expect((await call(C + 'orga/rechnungen/aussteller', { ...issuer, sortCode: '12-3' }, T)).status).toBe(400);
  expect((await call(C + 'orga/rechnungen/aussteller', { ...issuer, routing: '021000022' }, T)).status).toBe(400);
  expect((await call(C + 'orga/rechnungen/aussteller', { ...issuer, accountNo: 'x' }, T)).status).toBe(400);
  const sv = await call(C + 'orga/rechnungen/aussteller', { ...issuer, sortCode: '123456', accountNo: '12345678' }, T);
  expect(sv.status).toBe(200); expect(sv.data.issuer).toMatchObject({ sortCode: '12-34-56', accountNo: '12345678', routing: '', iban: '' });
  // britische Rechnung mit VAT, aber ohne VAT-Nummer: Hinweis (keine Sperre)
  await call(C + 'orga/rechnungen/einstellungen', { variant: 'en-GB', taxMode: 'rate', taxRate: 20, dueDays: 14, auto: 'off' }, T);
  let ov = (await call(C + 'orga/rechnungen', undefined, T)).data;
  expect(ov.warnings['en-GB']).toEqual([expect.stringContaining('GBP'), expect.stringContaining('VAT-Nummer')]);
  expect(ov.warnings.de).toHaveLength(0); expect(ov.warnings['en-US']).toHaveLength(0);
  const sign = (mail: string, name: string) => call(C + 'anmeldung', { inviteOk: false, email: mail, persons: [{ firstName: name, lastName: 'Guest', stay: 'day', days: [day(30), day(31)] }] });
  await sign('a@example.org', 'Ann'); await sign('b@example.org', 'Bob');
  const regs = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];
  const id = (m: string) => regs.find(r => r.email === m).id;
  for (const m of ['a@example.org', 'b@example.org']) await call(C + 'orga/anmeldung/reg/' + id(m), { paid: true }, T);
  const mk = (m: string) => call(C + 'orga/rechnungen/erstellen', { registrationId: id(m), recipient: { name: m[0].toUpperCase() + ' Guest', address: 'Street 1\nTown' } }, T);
  expect((await mk('a@example.org')).status).toBe(400);
  await call(C + 'orga/rechnungen/einstellungen', { variant: 'en-GB', taxMode: 'rate', taxRate: 20, gbpRate: '0.85', rateDate: day(0), rateSource: 'Test' }, T);
  ov = (await call(C + 'orga/rechnungen', undefined, T)).data;
  expect(ov.warnings['en-GB']).toEqual([expect.stringContaining('VAT-Nummer')]);
  const c1 = await mk('a@example.org');
  expect(c1.status).toBe(201); expect(c1.data.warnings).toEqual(ov.warnings['en-GB']);
  // mit VAT-Nummer und Kurs entfällt der Hinweis
  await call(C + 'orga/rechnungen/aussteller', { ...issuer, sortCode: '123456', accountNo: '12345678', vatId: 'GB123456789' }, T);
  ov = (await call(C + 'orga/rechnungen', undefined, T)).data;
  expect(ov.warnings['en-GB']).toEqual([]);
  const c2 = await mk('b@example.org'); expect(c2.status).toBe(201); expect(c2.data.warnings).toEqual(ov.warnings['en-GB']);
  // Prüfseite zeigt die Kontofelder; mit anderem Code nichts
  const inv = (await call(C + 'orga/rechnungen', undefined, T)).data.invoices.find((i: any) => i.id === c2.data.id);
  const row = await env.DB.prepare('SELECT data FROM invoices WHERE id = ?').bind(c2.data.id).first<{ data: string }>();
  expect(JSON.parse(row!.data).gbp).toMatchObject({amount:283,rate:0.85});
  const code = await checkCode(env, JSON.parse(row!.data));
  expect(inv.number).toMatch(/^INV-\d{4}-0002$/);
  const pr = await call('rechnung-pruefen?nr=' + inv.number + '&code=' + code);
  expect(pr.status).toBe(200); expect(pr.data).toMatchObject({ sortCode: '12-34-56', accountNo: '12345678', routing: '', gross: 2000, variant: 'en-GB' });
  expect((await call('rechnung-pruefen?nr=' + inv.number + '&code=AAAA-AAAA-AAAA-AAAA')).status).toBe(404);

  // Finanzamt-Export auf Englisch (Großbritannien): Komma, Dezimalpunkt, Datum TT/MM/JJJJ, englische Überschriften und Dateinamen
  const conId = (await call('admin/finanzamt', undefined, T)).data.groups[0].conId;
  const gb = (await call('admin/finanzamt', { conId }, T)).data;
  expect(gb.variant).toBe('en-GB'); expect(gb.base).toBe('tax-summary-uk-con'); expect(gb.names).toMatchObject({ summary: 'Summary.pdf', payments: 'Payments.csv', invoices: 'Invoices.csv', dir: 'Invoices' });
  const prow = gb.paymentsCsv.split('\r\n').filter(Boolean);
  expect(prow[0]).toContain('Reference (registration no.),Name,Paid on,Amount paid (EUR)');
  expect(prow[1]).toMatch(/,20\.00,/); expect(prow[1]).toContain('Place confirmed');
  const d = day(0), dGB = d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
  expect(prow[1]).toContain(dGB);
  const irow = gb.invoicesCsv.split('\r\n').filter(Boolean);
  expect(irow[0]).toContain('Invoice number,Type,Date,Recipient');
  expect(irow[1]).toContain(',Invoice,'); expect(irow[1]).toContain('with VAT'); expect(irow[1]).toMatch(/,16\.67,3\.33,20\.00,/);
  expect(gb.sum.byTax).toEqual([expect.objectContaining({ rate: 20 })]);
  // USA: Datum MM/TT/JJJJ, „Tax“ statt „VAT“
  await call(C + 'orga/rechnungen/einstellungen', { variant: 'en-US', taxMode: 'rate', taxRate: 8, dueDays: 14, auto: 'off' }, T);
  const us = (await call('admin/finanzamt', { conId }, T)).data;
  expect(us.variant).toBe('en-US');
  const dUS = d.slice(5, 7) + '/' + d.slice(8, 10) + '/' + d.slice(0, 4);
  expect(us.paymentsCsv.split('\r\n')[1]).toContain(dUS);
  expect(us.invoicesCsv.split('\r\n')[1]).toContain('with tax'); // Schreibweise der Con gilt für den Export (USA: „tax“, nicht „VAT“)
  // Deutsch bleibt unverändert (Semikolon, Dezimalkomma)
  await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 7, dueDays: 14, auto: 'off' }, T);
  const de = (await call('admin/finanzamt', { conId }, T)).data;
  expect(de.variant).toBe('de'); expect(de.base).toBe('finanzamt-uk-con'); expect(de.paymentsCsv.split('\r\n')[1]).toMatch(/;20,00;/);
});
