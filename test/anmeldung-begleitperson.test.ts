// Begleitperson nachträglich ergänzt: die Zugangs-Mail wird wieder fällig.
import { expect, it } from 'vitest';
import { con } from './hilfen-anmeldung';
import { C, DB, call, kostenlos, person } from './hilfen-konto';

it('neue Person in schon verschickter Anmeldung → Versand wieder vorgemerkt', async () => {
  await con(kostenlos);
  const r = await call(C + 'anmeldung', { email: 'fam@example.org', inviteOk: false, persons: [person('Anna')] });
  expect(r.data.status).toBe('confirmed');
  const reg = r.data.token as string;
  await DB().prepare('UPDATE registrations SET access_sent_ms = ?').bind(Date.now()).run(); // wie nach dem Versand
  const first = (await call(C + 'anmeldung/meine', undefined, { reg })).data.persons[0];
  // nur Daten ändern, niemand neu: bleibt „verschickt“
  expect((await call(C + 'anmeldung/meine', { email: 'fam@example.org', inviteOk: false, persons: [{ ...first, firstName: 'Anne' }] }, { reg })).status).toBe(200);
  expect((await DB().prepare('SELECT access_sent_ms AS a FROM registrations').first()).a).toBeGreaterThan(1);
  // zweite Person: wieder fällig
  const up = await call(C + 'anmeldung/meine', { email: 'fam@example.org', inviteOk: false, persons: [{ ...first }, person('Ben')] }, { reg });
  expect(up.status).toBe(200);
  expect((await DB().prepare('SELECT COUNT(*) AS n FROM registrants').first()).n).toBe(2);
  expect((await DB().prepare('SELECT access_sent_ms AS a FROM registrations').first()).a).toBeNull();
});
