// Margenbesteuerung je Land: Österreich mit eigenem Pflichthinweis, Schweiz und Großbritannien lehnen ab.
import { expect, it } from 'vitest';
import { C, DB, call, con, gast } from './hilfen-anmeldung';

it('Österreich 20 % mit eigenem Hinweis, englische Ausführung, andere Länder nicht', async () => {
  const token = await con({ admission: 'auto', overnight: true, nightPlaces: 20, meals: { offered: false }, prices: { dayGuest: 2000, night: 6000 } }), T = { token };
  await call(C + 'orga/module', { modules: { rechnung: true } }, T); expect((await call('admin/land', { land: 'AT' }, T)).status).toBe(200);
  await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n1010 Wien', vatId: 'ATU12345675', numberPrefix: 'RE-' }, T);
  const cfg = { variant: 'de', taxMode: 'margin', taxRate: '20', dayRate: '20', nightRate: '', dueDays: 14, auto: 'off', split: {}, margin: { rate: '20', stay: 4800, meals: 0 } }, save = (o = {}) => call(C + 'orga/rechnungen/einstellungen', { ...cfg, ...o }, T);
  const s0 = await save(); expect(s0.status, JSON.stringify(s0.data)).toBe(200);
  const f = (await call(C + 'anmeldung')).data, r = await call(C + 'anmeldung', { email: 'a@example.org', inviteOk: false, persons: [{ ...gast('Anna'), stay: 'night', days: [f.nights[0].day ?? f.nights[0]], gender: 'w' }] }); expect(r.status, JSON.stringify(r.data)).toBe(201);
  const id = (await DB().prepare('SELECT id FROM registrations').first()).id, make = (variant: string) => call(C + 'orga/rechnungen/erstellen', { registrationId: id, variant, recipient: { name: 'A', address: 'Weg 2\n1010 Wien' } }, T), last = async () => JSON.parse((await DB().prepare('SELECT data FROM invoices ORDER BY seq DESC').first()).data);
  const a = await make('de'); expect(a.status, JSON.stringify(a.data)).toBeLessThan(300); expect(await last()).toMatchObject({ taxNote: 'Reiseleistungen/Sonderregelung', tax: 0, taxMode: 'none', margin: { rate: 20, cover: 4800 } });
  expect((await call(C + 'orga/rechnungen/marge', undefined, T)).data.report.plan).toEqual({ price: 6000, cost: 4800, margin: 1200, base: 1000, tax: 200 });
  await call(C + 'orga/rechnungen/' + a.data.id + '/stornieren', {}, T); expect((await make('en-GB')).status).toBeLessThan(300); expect((await last()).taxNote).toBe('Margin scheme – Travel agents (Reiseleistungen/Sonderregelung)');
  await call(C + 'orga/rechnungen/' + (await DB().prepare("SELECT id FROM invoices WHERE kind = 'invoice' ORDER BY seq DESC").first()).id + '/stornieren', {}, T);
  for (const land of ['CH', 'GB']) { expect((await call('admin/land', { land }, T)).status).toBe(200); expect((await save()).status, land).toBe(400); expect((await make('de')).status, land).toBe(409); }
}, 60_000);
