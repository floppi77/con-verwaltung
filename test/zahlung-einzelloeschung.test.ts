import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con } from './hilfen-anmeldung';

it('Einzellöschung archiviert nur den betroffenen Zahlungsbeleg samt Rückzahlung', async () => {
  const admin = { token: await con() };
  await anmelden('a@example.org');
  await anmelden('b@example.org');
  const [a, b] = (await call(C + 'orga/anmeldung/liste', undefined, admin)).data.registrations;
  const path = C + 'orga/anmeldung/reg/';
  for (const r of [a, b]) expect((await call(path + r.id, { paid: true }, admin)).status).toBe(200);
  await call(path + a.id, { status: 'cancelled', refunded: true, refundAmount: 1250 }, admin);
  expect((await call(path + a.id + '/delete', { confirm: String(a.refNo) }, admin)).status).toBe(200);
  expect(await DB().prepare('SELECT id FROM registrations WHERE id = ?').bind(a.id).first()).toBeNull();
  expect((await DB().prepare('SELECT id, ref, amount, refund_amount FROM payment_records').all()).results)
    .toEqual([{ id: a.id, ref: a.ref, amount: 2500, refund_amount: 1250 }]);
});
