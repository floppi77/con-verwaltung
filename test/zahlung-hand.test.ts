// Zahlungen von Hand: Tag des Eingangs, Raten, Papierkorb. Alte Zeilen in bank_bookings (früherer Abgleich mit dem Kontoauszug)
// wandern mit in den Papierkorb und zurück und verschwinden, wenn die Zahlung zurückgenommen wird.
import { expect, it } from 'vitest';
import { paymentParts } from '../src/geldfluss';
import { C, DB, anmelden, call, con, day, gast } from './hilfen-anmeldung';

const heute = day(0), gestern = day(-1), vorgestern = day(-2);
const berlin = (ms: number) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
it('Eingegangen am, Raten, Papierkorb, Zurücknehmen', async () => {
  const admin = await con({ admission: 'orga' }), T = { token: admin };
  for (const n of ['Anna', 'Ben']) expect((await anmelden(n.toLowerCase() + '@example.org', n === 'Ben' ? [gast('Ben'), gast('Bea')] : [gast(n)])).data.token).toBeTruthy();
  const alle = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[], reg = async (n: string) => (await alle()).find(r => r.email === n + '@example.org');
  const id: Record<string, string> = {}; for (const n of ['anna', 'ben']) id[n] = (await reg(n)).id;
  await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids: [id.anna, id.ben], subject: 'Z', body: 'Hallo' }, T);
  const hand = (n: string, b: Record<string, unknown>) => call(C + 'orga/anmeldung/reg/' + id[n], { paid: true, ...b }, T);
  const zeile = (n: string) => DB().prepare('SELECT paid_ms, paid_amount FROM registrations WHERE id = ?').bind(id[n]).first() as Promise<any>;
  const alt = async () => ((await DB().prepare('SELECT COUNT(*) AS n FROM bank_bookings WHERE registration_id = ?').bind(id.anna).first()) as any).n;

  // Ganze Zahlung: Tag des Eingangs, nicht der Tag des Eintragens; ein Tag in der Zukunft geht nicht
  expect((await hand('anna', { paidAmount: 2500, paidOn: day(3) })).status).toBe(400); expect((await zeile('anna')).paid_ms).toBeNull();
  expect((await hand('anna', { paidAmount: 2500, paidOn: gestern })).status).toBe(200);
  const a = await reg('anna'); expect(a.open).toBe(0); expect(berlin(a.paidMs)).toBe(gestern);

  // Raten: zusammen genau 50,00 €, jede an ihrem Tag; die ältere wird erst danach eingetragen
  expect((await hand('ben', { paidAmount: 2001, paidOn: heute })).status).toBe(200); expect((await reg('ben')).open).toBe(2999);
  expect((await hand('ben', { paidAmount: 5000, paidOn: vorgestern })).status).toBe(200); expect((await reg('ben')).open).toBe(0);
  const ev = (await DB().prepare('SELECT * FROM payment_events WHERE registration_id = ? ORDER BY seq').bind(id.ben).all()).results as any[];
  expect(paymentParts(5000, (await zeile('ben')).paid_ms, ev).map(p => [berlin(p.ms), p.amount])).toEqual([[heute, 2001], [vorgestern, 2999]]);
  const guv = async (von: string, bis: string) => JSON.stringify((await call('admin/guv?von=' + von + '&bis=' + bis, undefined, T)).data);
  expect(await guv(vorgestern, vorgestern)).toContain('2999'); expect(await guv(vorgestern, vorgestern)).not.toContain('5000');
  expect((await hand('ben', { paidOn: heute })).status).toBe(409); // zwei Zahlungen: welches Datum?

  // Papierkorb: Zahlung und alte Auszugs-Zeile kommen zurück
  await DB().prepare('INSERT INTO bank_bookings (con_id, key, registration_id, amount, day, created_ms) SELECT con_id, ?, id, 2500, ?, 0 FROM registrations WHERE id = ?').bind('a'.repeat(64), gestern, id.anna).run();
  const nr = a.ref.match(/\d+$/)![0]; expect((await call(C + 'orga/anmeldung/reg/' + id.anna + '/delete', { confirm: String(Number(nr)) }, T)).status).toBe(200);
  expect(await alt()).toBe(0);
  const t = (await call(C + 'orga/anmeldung/papierkorb', undefined, T)).data; const tid = (t.items || t.trash || t.entries || t)[0].id; expect((await call(C + 'orga/anmeldung/papierkorb/' + tid + '/zurueck', {}, T)).status).toBe(200);
  expect(await alt()).toBe(1); expect((await zeile('anna')).paid_amount).toBe(2500);

  // Zahlung zurücknehmen
  expect((await call(C + 'orga/anmeldung/reg/' + id.anna, { paid: false }, T)).status).toBe(200);
  expect((await zeile('anna')).paid_ms).toBeNull(); expect(await alt()).toBe(0);
}, 60000);
