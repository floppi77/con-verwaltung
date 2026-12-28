// Fester Rabatt bei zwei Steuersätzen: 7 % für Übernachtungsgäste, 19 % für Tagesgäste – Rechnung, Steuer und Gewinnrechnung passen zusammen.
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { C, call, con, day, gast } from './hilfen-anmeldung';

const DB = () => (env as any).DB as D1Database;
it('Rabatt verteilt sich auf beide Sätze, Netto und Steuer ergeben den Betrag', async () => {
  const token = await con({ overnight: true, nightPlaces: 20, prices: { dayGuest: 3000, night: 7000 }, payPaypal: true, paypalTo: 'V', wayDiscounts: { transfer: { kind: 'fixed', amount: 1000 } } }), T = { token };
  const f = (await call(C + 'anmeldung')).data, night = f.nights[0].day ?? f.nights[0];
  const r = await call(C + 'anmeldung', { email: 'anna@example.org', inviteOk: false, payWay: 'transfer', persons: [{ ...gast('Anna'), stay: 'night', days: [night], gender: 'w' }, gast('Ben')] }); expect(r.status, JSON.stringify(r.data)).toBe(201);
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0]; expect(reg.amount).toBe(7000 + 3000 - 1000); // 700 + 300 Rabatt
  await call(C + 'orga/anmeldung/reg/' + reg.id, { status: 'confirmed' }, T); await call(C + 'orga/module', { modules: { rechnung: true } }, T);
  await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: '19', dayRate: '19', nightRate: '7', dueDays: 14, auto: 'off' }, T)).status).toBe(200);
  const inv = await call(C + 'orga/rechnungen/erstellen', { registrationId: reg.id, recipient: { name: 'Anna Test', address: 'Weg 2\n12345 Ort' } }, T); expect(inv.status, JSON.stringify(inv.data)).toBeLessThan(300);
  const s = JSON.parse((await DB().prepare('SELECT data FROM invoices').first<{ data: string }>())!.data), g = Object.fromEntries(s.groups.map((x: any) => [x.rate, [x.gross, x.net, x.tax]]));
  expect(g).toEqual({ 7: [6300, 5888, 412], 19: [2700, 2269, 431] }); expect([s.gross, s.net + s.tax]).toEqual([9000, 9000]); // 6300/1,07 = 5887,85 · 2700/1,19 = 2268,91
}, 30_000);
