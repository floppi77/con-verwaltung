import { env as rawEnv, exports } from 'cloudflare:workers';
import type { Env } from '../src/env';
import { expect, it } from 'vitest';
import { withCurrency } from '../src/currency';
import { euroL } from '../src/textvars';
import { invoiceMail } from '../src/module/rechnung/mailtext';
import { checkCode } from '../src/module/rechnung/echtheit';
const env = rawEnv as unknown as Env;
const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? ((await r.json()) as any) : null;
  return { status: r.status, data };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Währung: nur Admin, Wechsel vor Zahlung, GBP auf Rechnung und in beiden CSVs', async () => {
  const T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Finanz', slug: 'finanz', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token };
  const C = 'c/finanz/';

  const set = (currency: string) => call('admin/currency', { currency }, T);
  expect((await call('admin/currency', { currency: 'USD' })).status).toBe(401);
  expect((await set('CHF')).status).toBe(400);
  expect((await call('status')).data.currency).toBe('EUR');
  expect((await set('USD')).data.currency).toBe('USD');
  expect((await call('status')).data.currency).toBe('USD');
  await withCurrency(env, async () => {
    expect(euroL(1299, 'de')).toContain('$');
    expect(euroL(1299, 'en')).toContain('$');
  });
  expect((await set('GBP')).data.currency).toBe('GBP');
  await call('cons/status', { slug: 'finanz', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'FA', dayGuests: true, overnight: false, admission: 'auto', prices: { dayGuest: 1000 } }, T);
  await call(C + 'orga/module', { modules: { rechnung: true } }, T);
  await call(C + 'orga/rechnungen/aussteller', { name: 'Verein e. V.', address: 'Weg 1\n12345 Ort', iban: 'DE89 3704 0044 0532 0130 00', numberPrefix: 'RE-{JJJJ}-', taxNo: '12/345/678' }, T);
  await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 7, dueDays: 14, auto: 'off' }, T);
  const sign = (mail: string, name: string) => call(C + 'anmeldung', { inviteOk: false, email: mail, persons: [{ firstName: name, lastName: 'Gast', stay: 'day', days: [day(30), day(31)] }] });

  expect((await sign('a@example.org','Anna')).status).toBe(201);
  const registrationId = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0].id;
  expect((await call(C + 'orga/anmeldung/reg/' + registrationId, { paid: true }, T)).status).toBe(200);
  expect((await set('USD')).status).toBe(409);
  expect((await set('GBP')).status).toBe(200);
  const inv = await call(C + 'orga/rechnungen/erstellen', { registrationId, recipient: { name: 'Anna Gast', address: 'Weg 1' } }, T);
  expect(inv.status).toBe(201);
  const row = await env.DB.prepare('SELECT con_id,data FROM invoices WHERE id=?').bind(inv.data.id).first<{con_id:string;data:string}>();
  const snap = JSON.parse(row!.data);
  expect(snap.currency).toBe('GBP');
  const code = await checkCode(env, snap);
  expect(invoiceMail(snap, { host: 'example.com', code }).body).toContain('£');
  expect((await call('rechnung-pruefen?nr=' + snap.number + '&code=' + code)).data.currency).toBe('GBP');
  const x = (await call('admin/finanzamt', { conId: row!.con_id }, T)).data;
  expect(x.paymentsCsv).toContain('(GBP)');
  expect(x.invoicesCsv).toContain('(GBP)');
  expect(x.invoicesCsv).toContain('Leistung von;Leistung bis;Steuerhinweis');
  expect(await env.DB.prepare('SELECT paid_currency FROM registrations WHERE id=?').bind(registrationId).first('paid_currency')).toBe('GBP');
  expect((await call('admin/me', undefined, T)).data.currencyLocked).toBe(true);
  await call('cons/status', { slug: 'finanz', status: 'archived' }, T);
  expect((await call('cons/delete', { slug: 'finanz', confirm: 'finanz' }, T)).status).toBe(200);
  const archived = (await call('admin/finanzamt', { conId: row!.con_id }, T)).data;
  expect(archived.currency).toBe('GBP');
  expect(archived.paymentsCsv).toContain('(GBP)');
  expect(await env.DB.prepare('SELECT currency FROM payment_records WHERE id=?').bind(registrationId).first('currency')).toBe('GBP');
  expect((await set('EUR')).status).toBe(409);
});
