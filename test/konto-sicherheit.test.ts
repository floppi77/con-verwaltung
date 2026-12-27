// Passwort-Reset und -Wechsel, Zwei-Faktor, Direktnachrichten an Konto-Personen.
import { expect, it } from 'vitest';
import { sha256Hex } from '../src/crypto';
import { con } from './hilfen-anmeldung';
import { C, DB, call, code, konten, kostenlos } from './hilfen-konto';

it('Zugangs-Link, Passwortwechsel, Zwei-Faktor und Nachrichten', async () => {
  const admin = await con(kostenlos);
  const [a, b] = await konten(admin, ['Anna', 'Ben']);
  const gilt = async (token: string) => (await call(C + 'me', { tokens: [token] })).data.people.length === 1;
  const link = async (username: string) => {
    const t = 'x'.repeat(42) + username.length + Math.random().toString(36).slice(2, 6);
    await DB().prepare('UPDATE accounts SET setup_hash = ?, setup_expires = ? WHERE username = ?').bind(await sha256Hex(t), Date.now() + 864e5, username).run();
    return t;
  };
  const login = () => call(C + 'konto/login', { username: a.username, password: a.password }, { ip: '198.51.100.99' });

  // Konto-Person hat keine PIN, kann aber Nachrichten empfangen
  expect((await call(C + 'dm', { toId: b.personId, text: 'Bringst du Azul mit?' }, { person: a.person })).status).toBe(201);

  // Passwortwechsel: das zweite Gerät fliegt auch von der Pinnwand, das handelnde bleibt
  const zwei = await login();
  expect(await gilt(zwei.data.person.token)).toBe(true);
  expect((await call('konto/passwort', { current: a.password, password: 'ganz-neues-passwort' }, { account: a.account, person: a.person })).data.ok).toBe(true);
  a.password = 'ganz-neues-passwort';
  expect(await gilt(a.person)).toBe(true);
  expect(await gilt(zwei.data.person.token)).toBe(false);

  // Zwei-Faktor einschalten beendet andere Anmeldungen ebenso
  const drei = await login();
  const start = await call('konto/2fa/start', {}, { account: a.account });
  expect((await call('konto/2fa/enable', { code: await code(start.data.secret) }, { account: a.account, person: a.person })).data.enabled).toBe(true);
  expect(await gilt(a.person)).toBe(true);
  expect(await gilt(drei.data.person.token)).toBe(false);

  // Neues Passwort per Link: keine Anmeldung ohne Code, alle alten Anmeldungen beendet
  const set = await call(C + 'konto/einrichten', { token: await link(a.username), password: 'neues-passwort-99' });
  expect(set.data).toEqual({ need2fa: true, username: a.username });
  expect((await call(C + 'konto/sitzung', {}, { account: a.account })).status).toBe(401);
  expect(await gilt(a.person)).toBe(false);

  // Ohne Zwei-Faktor meldet der Link weiter gleich an und beendet die alten Anmeldungen
  const neu = await call(C + 'konto/einrichten', { token: await link(b.username), password: 'neues-passwort-ben' });
  expect(neu.data.person?.token).toBeTruthy();
  expect(await gilt(neu.data.person.token)).toBe(true);
  expect(await gilt(b.person)).toBe(false);

  // Zugang entzogen: gilt weiter als „ohne Handy“
  const a2 = (await call(C + 'konto/login', { username: b.username, password: 'neues-passwort-ben' }, { ip: '198.51.100.98' })).data.person.token;
  await DB().prepare("UPDATE people SET account_id = '-' WHERE id = ?").bind(a.personId).run();
  expect((await call(C + 'dm', { toId: a.personId, text: 'Hallo' }, { person: a2 })).data.error).toMatch(/ohne Handy/);

  // Protokoll: „Angemeldet“ erst mit zweitem Faktor
  const T = { token: admin };
  const orga = await call('admin/2fa/start', {}, T);
  expect((await call('admin/2fa/enable', { code: await code(orga.data.secret) }, T)).status).toBe(200);
  const n = async () => (await DB().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'Angemeldet'").first()).n;
  const before = await n();
  expect((await call('admin/login', { password: 'geheim-genug-123' })).data).toEqual({ need2fa: true });
  expect(await n()).toBe(before);
});
