// Teilrückzahlung und erneute Zusage: Der abgetrennte Teil behält Steuer und Rechnungsnummer. Dazu der Hinweis auf Zahlungen, zu denen noch keine Rechnung gehört.
import { expect, it } from 'vitest';
import { C, call, day } from './hilfen-anmeldung';
import { Y, alt, satz, start } from './hilfen-steuer';

it('Ein Wechsel des Status verschiebt keine Steuer zwischen Jahren, Sätzen und Rechnungen', async () => {
  const { T, cfg, neu, tun, euer } = await start(), D = (m: string) => alt + '-' + m, ok = async (id: string, ...schritte: object[]) => { for (const s of schritte) { const r = await tun(id, s); expect(r.status, JSON.stringify(r.data)).toBe(200); } };
  const steuer = async (rate: number, b: object = {}) => { const r = await cfg({ taxMode: 'rate', taxRate: String(rate), ...b }); return r; };
  const beleg = async (id: string, advance = false) => { const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: id, advance, ask: true, recipient: { name: 'Anna', address: 'Weg 2' } }, T); expect(r.status, JSON.stringify(r.data)).toBe(201); return r.data as { id: string; number: string }; };
  /** Beide Jahre: je Satz netto, Steuer, brutto; dazu die Beträge je Rechnungsnummer aus der Buchungsliste. */
  const stand = async () => { const out: any[] = []; for (const y of [alt, Y]) { const e = await euer(y), csv = (await call('admin/euer/buchungsliste?von=' + y + '-01-01&bis=' + y + '-12-31', undefined, T)).data.csv as string; out.push([satz(e), (csv.match(/RE-[\w-]*\d+/g) || []).filter((x, i, a) => a.indexOf(x) === i), e.unbilled]); } return out; };
  const zurueck = { refunded: true, refundAmount: 4000, refundedOn: day(0) }, weg = { status: 'cancelled', notify: false }, da = { status: 'confirmed', notify: false };

  // Rechnung zu 7 %, danach stellt die Con auf 19 % um
  expect((await steuer(7, { taxFor: 'all' })).status).toBe(200);
  const a = await neu('a@example.org'); await ok(a, { paid: true, paidOn: D('12-01') }); const re = await beleg(a); expect((await steuer(19, { taxFor: 'all' })).status).toBe(200);
  await ok(a, weg, zurueck); const vorher = await stand(); expect(vorher[0][0]).toEqual([[7, 11121, 779, 11900]]); expect(vorher[1][0]).toEqual([[7, -3738, -262, -4000]]); expect(vorher[0][2]).toEqual({ count: 0, sum: 0, final: 0 });
  await ok(a, da); expect(await stand()).toEqual(vorher);
  // Rechnung danach storniert, und alles auf einen neuen Satz gestellt: Der zurückgezahlte Teil bleibt bei seiner Rechnung, das übrige Geld folgt der Wahl
  expect((await call(C + 'orga/rechnungen/' + re.id + '/stornieren', {}, T)).status).toBe(201); expect((await stand()).map(x => x[0])).toEqual(vorher.map(x => x[0]));
  expect((await steuer(19, { taxFor: 'all' })).status).toBe(200); expect((await stand())[1][0]).toEqual([[7, -3738, -262, -4000]]);
  expect((await stand())[0][0]).toEqual([[19, 6639, 1261, 7900], [7, 3738, 262, 4000]]);
  await ok(a, { paid: false }); const ruhe = await stand();

  // Ohne Rechnung und mit krummen Beträgen: kein Cent wandert zwischen den Jahren
  const ids: string[] = [];
  for (let i = 0; i < 8; i++) {
    const id = await neu('k' + i + '@example.org'), eins = 1003 + i * 517; ids.push(id);
    await ok(id, { paid: true, paidAmount: eins, paidOn: D('03-0' + (i + 1)) }, { paid: true, paidAmount: eins + 3331 + i * 7, paidOn: D('11-1' + i) }, weg, { ...zurueck, refundAmount: 3337 + i * 113 });
    const v = await stand(); await ok(id, da); const n = await stand(); expect(n.map(x => x[0]), 'Fall ' + i).toEqual(v.map(x => x[0]));
  }
  // Abgetrennte Teile gelten nicht als „frühere Steuer behalten“, und dieselbe Einstellung noch einmal zu speichern ändert und fragt nichts
  const lauf = await stand(); expect((await call(C + 'orga/rechnungen', undefined, T)).data.taxKept).toBe(0); expect((await steuer(19)).status).toBe(200); expect(await stand()).toEqual(lauf);
  // Ein anderer Satz: Die App fragt. „Alle“ rechnet neu, was auf keiner Rechnung stand, auch die abgetrennten Teile
  expect((await steuer(7)).status).toBe(409); expect((await steuer(7, { taxFor: 'all' })).status).toBe(200);
  expect((await stand())[0][0].map((x: number[]) => x[0])).toEqual([7]); expect((await steuer(19, { taxFor: 'new' })).status).toBe(200); expect((await stand())[0][0].map((x: number[]) => x[0])).toEqual([7]);
  expect((await steuer(19, { taxFor: 'all' })).status).toBe(200); for (const id of ids) await ok(id, { paid: false });
  expect((await stand())[1][0].find((x: number[]) => x[0] === 7)).toEqual(ruhe[1][0].find((x: number[]) => x[0] === 7));

  // Anzahlungsrechnung: Was sie abdeckt, zählt nicht als „ohne Rechnung“
  const z = await neu('z@example.org'), basis = (await euer(alt)).unbilled, plus = async () => { const u = (await euer(alt)).unbilled; return [u.count - basis.count, u.sum - basis.sum, u.final - basis.final]; };
  await ok(z, { paid: true, paidAmount: 5000, paidOn: D('08-03') }); expect(await plus()).toEqual([1, 5000, 0]);
  await beleg(z, true); expect(await plus()).toEqual([0, 0, 1]);
  await ok(z, { paid: true, paidAmount: 7000, paidOn: D('08-05') }); expect(await plus()).toEqual([1, 2000, 1]);
  await ok(z, { paid: true, paidAmount: 11900, paidOn: D('08-06') }); await beleg(z); expect(await plus()).toEqual([0, 0, 0]);
}, 90_000);
