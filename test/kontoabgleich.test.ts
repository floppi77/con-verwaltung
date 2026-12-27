// Zahlungen aus dem Kontoauszug verbuchen: Der Server prüft alles selbst, bucht nichts doppelt und hält den Tag der Bank fest.
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { paymentParts } from '../src/geldfluss';
import { C, DB, anmelden, call, con, day, gast } from './hilfen-anmeldung';

const K = (c: string) => c.repeat(64), heute = day(0), gestern = day(-1), vorgestern = day(-2);
it('Buchen, Raten, Wiederholung, Sperren, Zurücknehmen, Papierkorb', async () => {
  const admin = await con({ admission: 'orga' }), T = { token: admin };
  for (const n of ['Anna', 'Ben', 'Hugo', 'Ida']) expect((await anmelden(n.toLowerCase() + '@example.org', n === 'Ben' ? [gast('Ben'), gast('Bea')] : [gast(n)])).data.token).toBeTruthy();
  const alle = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[], reg = async (n: string) => (await alle()).find(r => r.email === n + '@example.org');
  const id: Record<string, string> = {}; for (const n of ['anna', 'ben', 'hugo', 'ida']) id[n] = (await reg(n)).id;
  await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids: [id.anna, id.ben, id.hugo], subject: 'Z', body: 'Hallo' }, T);
  await call(C + 'orga/anmeldung/reg/' + id.hugo, { helper: true }, T);
  const buche = (n: string, b: Record<string, unknown>, o: Record<string, unknown> = T) => call(C + 'orga/anmeldung/reg/' + id[n] + '/eingang', { key: K('a'), cents: 2500, day: gestern, paidBefore: 0, ...b }, o);
  const zeile = (n: string) => DB().prepare('SELECT paid_ms, paid_amount, booking_details FROM registrations WHERE id = ?').bind(id[n]).first() as Promise<any>;

  // Nur Admins
  expect((await buche('anna', {}, {})).status).toBe(401);
  const key = (await call(C + 'orga/links', { label: 'Helfer' }, T)).data; const orga = key?.url || key?.link ? (await call(C + 'orga/login', { key: new URL(key.url || key.link, 'https://x').searchParams.get('admin') })).data?.token : '';
  if (orga) { expect((await buche('anna', {}, { token: orga })).status).toBe(403); expect((await call(C + 'orga/anmeldung/kontoabgleich', undefined, { token: orga })).status).toBe(403); }

  // Unsinn wird abgelehnt und ändert nichts
  for (const b of [{ key: 'x' }, { key: K('A') }, { cents: 0 }, { cents: -5 }, { cents: 12.5 }, { cents: '2500' }, { cents: 2000000 }, { day: 'morgen' }, { day: '2026-02-31' }, { day: day(2) }]) expect((await buche('anna', b)).status, JSON.stringify(b)).toBe(400);
  expect((await buche('ida', {})).status).toBe(409); expect((await buche('hugo', {})).status).toBe(409); expect((await buche('anna', { paidBefore: 100 })).status).toBe(409);
  for (const n of ['anna', 'hugo', 'ida']) expect((await zeile(n)).paid_ms, n).toBeNull();

  // Ganze Zahlung: Tag der Bank, nicht der Tag des Eintragens
  expect((await buche('anna', {})).data).toMatchObject({ ok: true, paidAmount: 2500 });
  const a = await reg('anna'); expect(a.open).toBe(0); expect(new Date(a.paidMs).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })).toBe(gestern); expect((await zeile('anna')).booking_details).toBeNull();
  // Dieselbe Zeile noch einmal – auch bei einer anderen Anmeldung – und eine zweite Zahlung auf eine bezahlte Anmeldung
  for (const n of ['anna', 'ben']) { const r = await buche(n, { paidBefore: n === 'anna' ? 2500 : 0 }); expect(r.status).toBe(409); expect(r.data.error).toMatch(/schon verbucht/); }
  expect((await buche('anna', { key: K('b'), paidBefore: 2500 })).data.error).toMatch(/vollständig bezahlt/);
  expect((await call(C + 'orga/anmeldung/kontoabgleich', undefined, T)).data.booked).toEqual([K('a')]);

  // Raten: zusammen genau 50,00 €, jede an ihrem Tag; die ältere Zeile kommt erst danach
  expect((await buche('ben', { key: K('c'), cents: 2001, day: heute })).data.paidAmount).toBe(2001); expect((await reg('ben')).open).toBe(2999);
  expect((await buche('ben', { key: K('d'), cents: 2999, day: vorgestern, paidBefore: 2001 })).data.paidAmount).toBe(5000); expect((await reg('ben')).open).toBe(0);
  const ev = (await DB().prepare('SELECT * FROM payment_events WHERE registration_id = ? ORDER BY seq').bind(id.ben).all()).results as any[];
  const tage = paymentParts(5000, (await zeile('ben')).paid_ms, ev).map(p => [new Date(p.ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }), p.amount]);
  expect(tage).toEqual([[heute, 2001], [vorgestern, 2999]]);
  const guv = async (von: string, bis: string) => (await call('admin/guv?von=' + von + '&bis=' + bis, undefined, T)).data;
  const summe = (g: any) => JSON.stringify(g); expect(summe(await guv(vorgestern, vorgestern))).toContain('2999'); expect(summe(await guv(vorgestern, vorgestern))).not.toContain('5000');

  // Gleichzeitig: Von zwei Buchungen derselben Zeile gewinnt genau eine
  await call(C + 'orga/anmeldung/reg/' + id.anna, { paid: false }, T); expect((await call(C + 'orga/anmeldung/kontoabgleich', undefined, T)).data.booked).not.toContain(K('a'));
  const beide = await Promise.all([buche('anna', { cents: 1000 }), buche('anna', { cents: 1000 })]); expect(beide.map(r => r.status).sort()).toEqual([200, 409]); expect((await zeile('anna')).paid_amount).toBe(1000);

  // Papierkorb: Nach dem Zurückholen ist die Zeile weiter gesperrt
  const nr = (await reg('anna')).ref.match(/\d+$/)![0]; expect((await call(C + 'orga/anmeldung/reg/' + id.anna + '/delete', { confirm: String(Number(nr)) }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/kontoabgleich', undefined, T)).data.booked).not.toContain(K('a'));
  const t = (await call(C + 'orga/anmeldung/papierkorb', undefined, T)).data; const tid = (t.items || t.trash || t.entries || t)[0].id; expect((await call(C + 'orga/anmeldung/papierkorb/' + tid + '/zurueck', {}, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/kontoabgleich', undefined, T)).data.booked).toContain(K('a')); expect((await zeile('anna')).paid_amount).toBe(1000);

  // Von Hand: „Eingegangen am“
  const hand = (b: Record<string, unknown>) => call(C + 'orga/anmeldung/reg/' + id.anna, { paid: true, ...b }, T);
  expect((await hand({ paidAmount: 2500, paidOn: day(3) })).status).toBe(400);
  expect((await hand({ paidAmount: 2500, paidOn: vorgestern })).status).toBe(200);
  expect((await hand({ paidOn: heute })).status).toBe(409); // zwei Zahlungen: welches Datum?
  expect((env as any).DB).toBeTruthy();
}, 60000);
