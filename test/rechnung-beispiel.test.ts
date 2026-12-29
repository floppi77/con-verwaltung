// Beispielrechnung ohne Anmeldung, Voraussetzungen in der Übersicht und Doppelschutz beim Erstellen nacheinander.
import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, gast } from './hilfen-anmeldung';

const sample = async (body: unknown, token?: string) => {
  const r = await (exports as any).default.fetch('https://example.com/api/' + C + 'orga/rechnungen/beispiel', { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
  const pdf = (r.headers.get('content-type') || '').includes('pdf');
  // Das PDF schreibt Text als Hex-Folgen (WinAnsi): für den Vergleich zurückverwandeln
  const raw = pdf ? new TextDecoder('latin1').decode(new Uint8Array(await r.arrayBuffer())) : '';
  return { status: r.status, text: [...raw.matchAll(/<([0-9a-f]+)> Tj/g)].map(m => new TextDecoder('windows-1252').decode(Uint8Array.from(m[1].match(/../g)!, h => parseInt(h, 16)))).join('\n'), error: pdf ? '' : ((await r.json()) as any).error };
};
const state = async () => JSON.stringify([(await DB().prepare('SELECT * FROM settings ORDER BY key').all()).results, (await DB().prepare('SELECT * FROM cons').all()).results,
  (await DB().prepare('SELECT * FROM invoices').all()).results, (await DB().prepare('SELECT * FROM invoice_counters').all()).results]);
const CFG = { variant: 'de', taxMode: 'rate', taxRate: '19', dayRate: '', nightRate: '7', dueDays: 14, auto: 'off' };

it('Beispielrechnung, Übersicht und Doppelschutz', async () => {
  const token = await con({ overnight: true, nightPlaces: 10, prices: { dayGuest: 0, night: 0 } }), T = { token };
  await call(C + 'orga/module', { modules: { rechnung: true } }, T);
  const over = async () => (await call(C + 'orga/rechnungen', undefined, T)).data;
  expect((await over()).offers).toEqual({ night: 'none', day: 'none' });
  // ohne Preise und ohne Aussteller: Beispielposten mit 100,00 und Platzhaltern
  const before = await state();
  let r = await sample({}, token); expect(r.status, r.error).toBe(200);
  for (const s of ['Beispielposten', '100,00', '[Name des Ausstellers]', 'Anna Beispiel', 'Musterweg 1', 'BEISPIEL', 'ENTWURF']) expect(r.text, s).toContain(s);
  expect((await sample({})).status).toBe(401);
  expect(await state()).toBe(before);

  const set = (x: object) => call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'Q', privacyText: 'D', meals: { offered: false }, ...x }, T);
  await set({ dayGuests: true, overnight: true, nightPlaces: 10, prices: { dayGuest: 2500, night: 4000 } });
  expect((await over()).offers).toEqual({ night: 'ok', day: 'ok' });
  const saved = await state();
  // ungespeicherte Einstellungen und Entwurf des Ausstellers: Übernachtung an zwei Tagen (80,00) und ein Tagesgast (25,00)
  r = await sample({ cfg: { ...CFG, outro: 'Nur im Entwurf' }, issuer: { name: 'Entwurfsverein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3' } }, token);
  expect(r.status, r.error).toBe(200);
  for (const s of ['Entwurfsverein', 'Nur im Entwurf', '105,00', 'Ben Beispiel', '80,00', '25,00']) expect(r.text, s).toContain(s);
  r = await sample({ cfg: { ...CFG, variant: 'en-GB', taxMode: 'none' } }, token); expect(r.status, r.error).toBe(200); expect(r.text).toContain('SAMPLE');
  // dieselben Prüfungen wie beim Speichern und Erstellen
  expect((await sample({ cfg: { ...CFG, dueDays: 999 } }, token)).error).toContain('Zahlungsfrist');
  expect((await sample({ cfg: { ...CFG, taxRate: 'x' } }, token)).status).toBe(400);
  expect((await sample({ issuer: { name: 'V', address: 'A', iban: 'DE00' } }, token)).status).toBe(400);
  expect((await sample({ issuer: { name: 'V', address: 'Weg 1\n12345 Ort' } }, token)).error).toContain('Steuernummer');
  expect(await state()).toBe(saved);

  // Übersicht zählt, warum jemand nicht zur Auswahl steht
  await set({ dayGuests: true, overnight: false, prices: { dayGuest: 0 }, admission: 'orga' });
  const n = await anmelden('null@example.org', [gast('Nils')]); expect(n.status, JSON.stringify(n.data)).toBe(201);
  await set({ dayGuests: true, overnight: false, prices: { dayGuest: 2500 }, admission: 'orga' });
  expect((await anmelden('a@example.org', [gast('Anna')])).status).toBe(201);
  expect((await anmelden('b@example.org', [gast('Bea')])).status).toBe(201);
  const regs = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations, id = (m: string) => regs.find((x: any) => x.email === m).id;
  for (const m of ['null@example.org', 'a@example.org']) await call(C + 'orga/anmeldung/reg/' + id(m), { status: 'confirmed', notify: false }, T);
  expect((await over()).why).toEqual({ zero: 1, invoiced: 0, open: 1, payOff: false });
  // Doppelschutz: gleichzeitig und nacheinander entsteht nur eine Rechnung
  await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', dueDays: 14, auto: 'off', taxMode: 'none', basis: 'small' }, T)).status).toBe(200);
  const make = () => call(C + 'orga/rechnungen/erstellen', { registrationId: id('a@example.org'), recipient: { name: 'Anna', address: 'Weg 2\n12345 Ort' } }, T);
  const both = await Promise.all([make(), make()]);
  expect(both.map(x => x.status).sort()).toEqual([201, 409]);
  expect((await make()).status).toBe(409);
  expect((await DB().prepare('SELECT COUNT(*) AS n FROM invoices').first()).n).toBe(1);
  expect((await over()).why).toMatchObject({ zero: 1, invoiced: 1, open: 1 });
  // Helfer und erlassene Beträge zählen nicht als „0 €“
  await DB().prepare('UPDATE registrations SET helper = 1 WHERE id = ?').bind(id('null@example.org')).run();
  expect((await over()).why.zero).toBe(0);
}, 60_000);
