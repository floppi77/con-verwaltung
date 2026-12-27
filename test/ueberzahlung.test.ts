// Zu viel gezahlt, der Platz bleibt: Rückzahlung vermerken – Grenzen, Anzeige und Auswertungen, gegengerechnet mit einem eigenen Kassenbuch.
import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, day, gast } from './hilfen-anmeldung';

it('Rückzahlung höchstens bis zum Überschuss; Kasse, Anzeige und Löschen stimmen', async () => {
  const T = { token: await con({ admission: 'orga' }) }, buch: [string, number][] = [];
  const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[], tun = (id: string, b: object) => call(C + 'orga/anmeldung/reg/' + id, b, T);
  await anmelden('a@example.org', [gast('Anna')]); await anmelden('b@example.org', [gast('Ben')]); const [a, b] = (await liste()).sort((x, y) => x.refNo - y.refNo); expect([a.amount, b.amount]).toEqual([2500, 2500]);
  expect((await tun(a.id, { overRefund: 100 })).status).toBe(409); // noch nicht zugesagt
  await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids: [a.id, b.id], subject: 'Z', body: 'Hallo' }, T);
  expect((await tun(a.id, { overRefund: 100 })).status).toBe(409); // nichts bezahlt
  const am = day(-400), am2 = day(-20), zurueck = day(-3);
  expect((await tun(a.id, { paid: true, paidAmount: 2000, paidOn: am })).status).toBe(200); buch.push([am, 2000]);
  expect((await tun(a.id, { overRefund: 1 })).status).toBe(409); // zu wenig bezahlt
  expect((await tun(a.id, { paid: true, paidAmount: 3333, paidOn: am2 })).status).toBe(200); buch.push([am2, 1333]);
  for (const [x, s] of [[0, 400], [-5, 400], [834, 400], [1.5, 400], ['x', 400]] as const) expect([x, (await tun(a.id, { overRefund: x })).status]).toEqual([x, s]);
  expect((await tun(a.id, { overRefund: 333, refundedOn: zurueck })).status).toBe(200); buch.push([zurueck, -333]);
  expect((await tun(a.id, { overRefund: 501 })).status).toBe(400); // nur noch 5,00 € zu viel
  expect((await tun(a.id, { overRefund: 500, refundedOn: zurueck })).status).toBe(200); buch.push([zurueck, -500]);
  expect((await tun(a.id, { overRefund: 1 })).status).toBe(409);
  const nun = (await liste()).find(r => r.id === a.id); expect(nun).toMatchObject({ status: 'confirmed', amount: 2500, open: 0, over: 0 }); expect((await DB().prepare('SELECT paid_amount FROM registrations WHERE id = ?').bind(a.id).first()).paid_amount).toBe(2500);
  // beide gleichzeitig: es wird nur einmal zurückgezahlt
  await tun(b.id, { paid: true, paidAmount: 3000, paidOn: am2 }); buch.push([am2, 3000]);
  const zwei = await Promise.all([1, 2].map(() => tun(b.id, { overRefund: 500, refundedOn: zurueck }))); expect(zwei.filter(r => r.status === 200).length).toBe(1); buch.push([zurueck, -500]);

  const kasse = async (von: string, bis: string) => { const q = '?von=' + von + '&bis=' + bis, mein = buch.filter(x => x[0] >= von && x[0] <= bis).reduce((s, x) => s + x[1], 0);
    const g = (await call('admin/guv' + q, undefined, T)).data.cons.reduce((s: number, c: any) => s + c.paid - c.refunded - c.spent, 0), e = (await call('admin/euer' + q, undefined, T)).data.surplus; expect([von, g, e]).toEqual([von, mein, mein]); };
  const alles = async () => { for (const d of [am, am2, zurueck]) await kasse(d, d); await kasse('2000-01-01', '2099-12-31'); };
  await alles(); expect(buch.reduce((s, x) => s + x[1], 0)).toBe(5000);
  expect((await call(C + 'orga/anmeldung/reg/' + a.id + '/delete', { confirm: String(a.refNo) }, T)).status).toBe(200); await alles(); // die Unterlagen überstehen das Löschen
});
