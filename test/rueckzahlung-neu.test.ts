import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, gast } from './hilfen-anmeldung';

/* Rückzahlung und Neubeginn: Gewinn & Verlust darf nie Geld abziehen, das nicht eingegangen ist. Sollwerte stehen fest im Test. */
it('stornieren, erstatten, wieder zusagen, neu zahlen: jeder Cent zählt genau einmal', async () => {
  const T = { token: await con({ admission: 'orga', prices: { dayGuest: 1000 } }) };
  expect((await anmelden('a@example.org', [gast('Anna')])).status).toBe(201);
  const reg = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0], id = (await reg()).id;
  const set = (b: object) => call(C + 'orga/anmeldung/reg/' + id, { notify: false, ...b }, T);
  const guv = async () => { const g = (await call('admin/guv?von=2000-01-01&bis=2099-12-31', undefined, T)).data.cons?.[0]; return [g?.paid || 0, g?.refunded || 0]; };
  await set({ status: 'confirmed' }); await set({ paid: true, paidAmount: 1000 }); expect(await guv()).toEqual([1000, 0]);

  // Rückzahlung ohne Zahlung gibt es nicht; mit Rückzahlung lässt sich „Bezahlt“ nicht einfach ausschalten
  await set({ paid: false }); await set({ status: 'cancelled' });
  expect((await set({ refunded: true })).status).toBe(400); expect(await guv()).toEqual([0, 0]);
  await set({ paid: true, paidAmount: 1000 }); await set({ refunded: true, refundAmount: 700 }); expect(await guv()).toEqual([1000, 700]);
  const off = await set({ paid: false }); expect(off.status).toBe(409); expect(off.data.error).toContain('Rückzahlung vermerkt'); expect(await guv()).toEqual([1000, 700]);
  expect((await set({ paid: true, paidAmount: 699 })).status).toBe(400); // weniger als schon zurückging
  expect((await set({ paid: true, paidAmount: 700 })).status).toBe(200); expect(await guv()).toEqual([700, 700]);
  await set({ paid: true, paidAmount: 1000 });

  // wieder zugesagt: 700 gingen hin und her, 300 bleiben auf der Anmeldung; dann kommen 700 dazu
  await set({ status: 'confirmed' }); expect(await guv()).toEqual([1000, 700]); expect(await reg()).toMatchObject({ status: 'confirmed', paidAmount: 300 });
  await set({ paid: true, paidAmount: 1000 }); expect(await guv()).toEqual([1700, 700]);

  // Altbestand: Rückzahlung ohne Zahlung an einer stornierten Anmeldung zählt nach der neuen Zusage nicht mehr
  await set({ status: 'cancelled' });
  await DB().prepare('UPDATE registrations SET paid_ms = NULL, paid_amount = NULL, refund_ms = 5, refund_amount = NULL WHERE id = ?').bind(id).run();
  await set({ status: 'confirmed' }); await set({ paid: true, paidAmount: 1000 }); expect(await guv()).toEqual([1700, 700]);
});
