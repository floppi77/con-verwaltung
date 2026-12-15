import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con } from './hilfen-anmeldung';

const orga = C + 'orga/anmeldung/';

it('Reaktivierung verrechnet volle und teilweise Rückzahlungen genau einmal', async () => {
  const admin = { token: await con() };
  const list = async () => (await call(orga + 'liste', undefined, admin)).data;
  for (const amount of [2500, 1000]) {
    const email = amount + '@example.org';
    await anmelden(email);
    const id = (await list()).registrations.find((r: { email: string }) => r.email === email).id;
    for (const change of [{ paid: true }, { status: 'cancelled' }, { refunded: true, refundAmount: amount },
      { status: 'waitlist' }, { status: 'confirmed' }]) {
      expect((await call(orga + 'reg/' + id, change, admin)).status).toBe(200);
    }
    const row = (await list()).registrations.find((r: { id: string }) => r.id === id);
    expect(row.refund).toBeNull();
    if (amount === 2500) expect(row.paidMs).toBeNull();
    else expect(row).toMatchObject({ paidAmount: 1500, open: 1000 });
  }
  expect((await list()).summary.money).toMatchObject({ paid: 1500, open: 3500, openCount: 2 });
  expect(await DB().prepare('SELECT SUM(refund_amount) AS refunded FROM payment_records').first()).toEqual({ refunded: 3500 });
});
