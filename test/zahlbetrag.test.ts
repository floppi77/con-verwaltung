import { expect, it } from 'vitest';
import { C, anmelden, call, con, gast } from './hilfen-anmeldung';

it('bezahlt, dann Person dazu: der Aufpreis bleibt offen und die Rückzahlung stimmt', async () => {
  const admin = await con();
  const r = await anmelden('a@example.org');
  const mine = (await call(C + 'anmeldung/meine', undefined, { reg: r.data.token })).data;
  const list = async () => (await call(C + 'orga/anmeldung/liste', undefined, { token: admin })).data;
  const id = (await list()).registrations[0].id;
  await call(C + 'orga/anmeldung/reg/' + id, { paid: true }, { token: admin }); // genau das sendet der Haken „Bezahlt“
  await call(C + 'anmeldung/meine', { email: 'a@example.org', persons: [{ ...gast('Anna'), id: mine.persons[0].id }, gast('Ben')] }, { reg: r.data.token });
  const l = await list();
  expect(l.summary.money, 'Orga-Summen: 25 € gezahlt, 25 € offen').toMatchObject({ due: 5000, paid: 2500, open: 2500 });
  expect(l.registrations[0]).toMatchObject({ open: 2500, over: 0 });
  expect((await call(C + 'anmeldung/meine', undefined, { reg: r.data.token })).data).toMatchObject({ paidAmount: 2500, openAmount: 2500 });
  expect((await call(C + 'orga/ueberblick', undefined, { token: admin })).data.pay).toEqual({ open: 1, sum: 2500 });
  await call(C + 'orga/anmeldung/reg/' + id, { paid: true, settle: true }, { token: admin }); // „Nachzahlung erhalten“
  expect((await list()).summary.money).toMatchObject({ due: 5000, paid: 5000, open: 0, openCount: 0 });
  await call(C + 'orga/anmeldung/reg/' + id, { paid: true, paidAmount: 2500 }, { token: admin });
  await call(C + 'anmeldung/meine/storno', {}, { reg: r.data.token });
  expect((await list()).registrations[0].refund.paid, 'zurückzuzahlen ist nur das Gezahlte').toBe(2500);
});
