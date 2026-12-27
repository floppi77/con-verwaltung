// Betrag von Hand festgelegt: „Meine Anmeldung“ sagt es dazu; sonst stehen die Einzelposten da.
import { expect, it } from 'vitest';
import { C, anmelden, call, con } from './hilfen-anmeldung';
it('agreed nur bei festgelegtem Betrag', async () => {
  const T = { token: await con({ admission: 'orga' }) }, reg = (await anmelden('a@example.org')).data.token, meine = async () => (await call(C + 'anmeldung/meine', undefined, { reg })).data;
  expect(await meine()).toMatchObject({ amount: 2500, linesMatch: true, agreed: false }); const id = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0].id;
  expect((await call(C + 'orga/anmeldung/reg/' + id, { amountOverride: 1000 }, T)).status).toBe(200); expect(await meine()).toMatchObject({ amount: 1000, linesMatch: false, agreed: true });
  expect((await call(C + 'orga/anmeldung/reg/' + id, { amountOverride: null }, T)).status).toBe(200); expect(await meine()).toMatchObject({ amount: 2500, linesMatch: true, agreed: false });
});
