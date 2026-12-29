// Pflichtangaben nur aus unsichtbaren Zeichen oder Emojis: Im PDF stünde dort nichts, also entsteht keine Rechnung.
import { expect, it } from 'vitest';
import { shows } from '../src/pdf';
import { C, DB, call } from './hilfen-anmeldung';
import { start } from './hilfen-steuer';
const LEER = ['\u200B', '🎲', ' \u200B\u2060 ', '\u00AD', '\u3164', '\u2800', '\u200E🎲\uFE0F'];

it('sichtbar oder nicht', () => {
  for (const s of [...LEER, '', ' \n\t', '\u00A0', '\u0301']) expect(shows(s), JSON.stringify(s)).toBe(false);
  for (const s of ['Anna', '.', '1', 'Ä', '\u200BAnna', '🎲 Spiel', '李', '€']) expect(shows(s), s).toBe(true);
});

it('Name, Anschrift, Grund, Position und Aussteller müssen sichtbar sein', async () => {
  const { T, cfg, neu, tun } = await start(), a = await neu('a@example.org'); expect((await call('admin/land', { land: 'DE' }, T)).status).toBe(200); await tun(a, { paid: true });
  const gut = { name: 'Anna', address: 'Weg 2' }, zahl = async () => (await DB().prepare('SELECT COUNT(*) AS n FROM invoices').first()).n;
  const mach = async (recipient: object, extra = {}) => (await call(C + 'orga/rechnungen/erstellen', { registrationId: a, recipient, ask: true, ...extra }, T)).status;
  for (const x of LEER) {
    expect(await mach({ ...gut, name: x }), 'Name ' + JSON.stringify(x)).toBe(400); expect(await mach({ ...gut, address: x }), 'Anschrift').toBe(400);
    expect(await mach(gut, { items: [{ desc: x, qty: 1, unit: 11900 }] }), 'Position').toBe(400);
  }
  for (const grund of LEER) {
    const c = await cfg({ taxMode: 'none', basis: 'other', taxNote: grund, taxFor: 'all' }); if (c.status === 200) expect(await mach(gut), 'Grund ' + JSON.stringify(grund)).toBe(409); else expect(c.status).toBe(400);
    const z = await cfg({ taxMode: 'rate', taxRate: '0', zeroNote: grund, taxFor: 'all' }); if (z.status === 200) expect(await mach(gut), '0 % ' + JSON.stringify(grund)).toBe(409); else expect(z.status).toBe(400);
  }
  expect((await cfg({ taxMode: 'rate', taxRate: '19', zeroNote: '', taxFor: 'all' })).status).toBe(200);
  const alt = (await DB().prepare("SELECT value FROM settings WHERE key = 'rechnung_aussteller'").first())?.value; expect(alt).toBeTruthy();
  await DB().prepare("UPDATE settings SET value = json_set(value, '$.name', ?) WHERE key = 'rechnung_aussteller'").bind('\u200B').run(); { const o = await call(C + 'orga/rechnungen/erstellen', { registrationId: a, recipient: gut, ask: true }, T); expect([o.status, o.data.error]).toEqual([400, expect.stringMatching(/Aussteller|Name und Anschrift/)]); } await DB().prepare("UPDATE settings SET value = ? WHERE key = 'rechnung_aussteller'").bind(alt).run();
  expect(await zahl()).toBe(0); expect(await mach(gut)).toBe(201);
}, 60_000);
