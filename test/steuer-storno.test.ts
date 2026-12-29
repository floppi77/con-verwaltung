// Ein Storno allein ändert die Steuer schon gebuchter Zahlungen nicht.
import { expect, it } from 'vitest';
import { C, DB, call } from './hilfen-anmeldung';
import { Y, alt, satz, start } from './hilfen-steuer';

it('Storno verschiebt nichts still: Steuer seither geändert, Rechnung wegen falscher Anschrift storniert und neu erstellt', async () => {
  const { T, cfg, neu, tun, euer } = await start(), a = await neu('a@example.org'), b = await neu('b@example.org'), empf = { recipient: { name: 'Anna', address: 'Weg 2' } };
  const mach = async (id: string, extra = {}) => { const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: id, ...empf, ...extra }, T); expect(r.status, JSON.stringify(r.data)).toBeLessThan(300); return r.data; }, weg = async (id: string) => expect((await call(C + 'orga/rechnungen/' + id + '/stornieren', {}, T)).status).toBe(201);
  for (const id of [a, b]) await tun(id, { paid: true, paidAmount: id === a ? 11900 : 4000, paidOn: alt + '-11-30' });
  const voll = await mach(a), anz = await mach(b, { advance: true }), vorher = satz(await euer(alt)); expect(vorher).toEqual([[19, 13361, 2539, 15900]]);
  expect((await DB().prepare("SELECT json_extract(data, '$.app') AS v FROM invoices LIMIT 1").first()).v).toMatch(/^\d+\.\d+\.\d+$/); // mit welcher Version erstellt
  expect((await cfg({ taxMode: 'rate', taxRate: '7' })).status).toBe(200); // alles abgerechnet, also keine Rückfrage
  await weg(voll.id); expect(satz(await euer(alt))).toEqual(vorher); await weg(anz.id); expect(satz(await euer(alt))).toEqual(vorher); expect((await call(C + 'orga/rechnungen', undefined, T)).data.taxKept).toBe(2);
  // Neue Rechnung mit 7 %: Die App sagt vorher, was sich im Vorjahr ändert
  const f = await mach(a, { ask: true }); expect(f.ask[0].replace(/\u00a0/g, ' ')).toContain('(' + alt + ': −11,21 €)'); expect(satz(await euer(alt))).toEqual(vorher);
  const erstellt = async () => (await DB().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'Rechnung erstellt'").first()).n, n = await erstellt(); expect(n).toBe(2); // die Nachfrage allein steht nicht im Protokoll
  await mach(a); expect(satz(await euer(alt))).toEqual([[19, 3361, 639, 4000], [7, 11121, 779, 11900]]);
  // Geld, das nach dem Storno kommt, folgt der heutigen Einstellung
  await tun(b, { paid: true, paidAmount: 11900 }); expect(satz(await euer(alt))[0]).toEqual([19, 3361, 639, 4000]); expect((await euer(Y)).income.map((x: any) => [x.rate, x.gross])).toEqual([[7, 7900]]);
  // Auch wenn für a früher „nur für neue Zahlungen“ festgehalten war: Das Storno lässt den Stand der Rechnung stehen
  const zuvor = [satz(await euer(alt)), satz(await euer(Y))]; expect((await cfg({ taxMode: 'none', basis: 'other', taxNote: 'Test', taxFor: 'new' })).status).toBe(200); expect([satz(await euer(alt)), satz(await euer(Y))]).toEqual(zuvor);
  const f3 = await mach(b); const mit = [satz(await euer(alt)), satz(await euer(Y))]; expect(mit).not.toEqual(zuvor); // neue Rechnung ohne Steuer, über alles
  await weg(f3.id); expect([satz(await euer(alt)), satz(await euer(Y))]).toEqual(mit);
}, 60_000);
