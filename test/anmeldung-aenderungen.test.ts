import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, gast } from './hilfen-anmeldung';

const mine = C + 'anmeldung/meine', orga = C + 'orga/anmeldung/';

it('Wartelistenlimit, Adresswechsel und Zahlung gegen gleichzeitiges Löschen', async () => {
  const admin = { token: await con({ maxDayGuests: 1, maxWaitlist: 1 }) };
  const a = await anmelden('a@example.org'), b = await anmelden('b@example.org');
  expect(b.data.status).toBe('waitlist');
  const waiting = { reg: b.data.token };
  const form = (await call(mine, undefined, waiting)).data;
  expect((await call(mine, { ...form, persons: [...form.persons, gast('Ben')] }, waiting)).status).toBe(409);
  expect((await call(mine, { ...form, note: 'Hinweis' }, waiting)).status).toBe(200);
  const changes = await Promise.all([a, b].map(r => call(mine, { email: 'neu@example.org', persons: [gast('Anna')] }, { reg: r.data.token })));
  expect(changes.map(r => r.status).sort()).toEqual([200, 409]);
  const id = (await DB().prepare("SELECT id FROM registrations WHERE status = 'confirmed'").first()).id;
  const [pay, del] = await Promise.all([
    call(orga + 'reg/' + id, { paid: true }, admin),
    call(mine + '/loeschen', { confirm: 'LÖSCHEN' }, { reg: a.data.token }),
  ]);
  const row = await DB().prepare('SELECT paid_ms FROM registrations WHERE id = ?').bind(id).first();
  if (pay.status === 200) {
    expect(del.status).toBe(409);
    expect(row.paid_ms).toBeTruthy();
    expect(await DB().prepare('SELECT id FROM registrants WHERE registration_id = ?').bind(id).first()).toBeTruthy();
  } else {
    expect([pay.status, del.status]).toEqual([404, 200]);
    expect(row).toBeNull();
  }
});
