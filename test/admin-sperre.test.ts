// Admin-Login: Fehlversuche zählen je Benutzername – ein anderer Admin oder wechselnde Adressen umgehen die Sperre nicht.
import { expect, it } from 'vitest';
import { con } from './hilfen-anmeldung';
import { call } from './hilfen-konto';

it('Sperre beim Admin-Login je Anschluss und je Benutzername, Notwege heben sie auf', async () => {
  const T = { token: await con() }, haupt = (await call('admin/admins', undefined, T)).data.admins.find((a: any) => a.owner).username as string;
  const kimPw = 'kims-passwort-1', kim = (ip: string, password = kimPw) => call('admin/login', { username: 'kim', password }, { ip });
  const falsch = async (ip: string) => (await call('admin/login', { username: haupt, password: 'falsch-falsch' }, { ip })).status;
  const inv = await call('admin/admins/add', { username: 'kim' }, T);
  expect((await call('admin/invite/accept', { token: inv.data.token, password: kimPw })).status).toBe(200);

  // Kim meldet sich zwischendurch selbst an: Der Zähler des Haupt-Admins bleibt
  const st: number[] = [];
  for (let i = 0; i < 3; i++) { st.push(await falsch('192.0.2.5'), await falsch('192.0.2.5')); expect((await kim('192.0.2.5')).status).toBe(200); }
  expect(st).toEqual([403, 403, 403, 403, 403, 429]);

  // IPv6: ein Anschluss (/64) zählt als eine Adresse, ein anderer Anschluss ist noch frei
  const v6: number[] = [];
  for (let i = 1; i <= 6; i++) v6.push(await falsch('2001:db8:1:2::' + i));
  expect(v6).toEqual([403, 403, 403, 403, 403, 429]);
  expect(await falsch('2001:db8:1:3::1')).toBe(403);

  // Über viele Anschlüsse verteilt: nach 30 Versuchen ist der Benutzername gesperrt, andere Admins nicht
  let n = 0; while (n < 40 && (await falsch('198.51.100.' + (n + 20))) === 403) n++;
  expect(n).toBeLessThan(30);
  const zu = await call('admin/login', { username: haupt, password: 'geheim-genug-123' }, { ip: '203.0.113.200' });
  expect(zu.status).toBe(429); expect(zu.data.error).toMatch(/in einer Stunde/);
  expect((await kim('203.0.113.201')).status).toBe(200);
  expect((await call('admin/me', undefined, T)).data.admin).toBe(true); // wer angemeldet ist, bleibt es

  // Haupt-Admin: Der Einrichtungscode hebt die Sperre auf
  expect((await call('admin/reset', { setupCode: 'test-einrichtungscode', password: 'neues-geheimnis-1' }, { ip: '203.0.113.202' })).status).toBe(200);
  const neu = await call('admin/login', { username: haupt, password: 'neues-geheimnis-1' }, { ip: '203.0.113.203' });
  expect(neu.status).toBe(200);

  // Weiterer Admin: Ein neuer Einladungslink hebt seine Sperre auf
  for (let i = 0; i < 6; i++) await kim('192.0.2.77', 'falsch-falsch');
  expect((await kim('192.0.2.77')).status).toBe(429);
  const T2 = { token: neu.data.token }, id = (await call('admin/admins', undefined, T2)).data.admins.find((a: any) => a.username === 'kim').id;
  const link = await call('admin/admins/relink', { id }, T2);
  expect((await call('admin/invite/accept', { token: link.data.token, password: kimPw })).status).toBe(200);
  expect((await kim('192.0.2.77')).status).toBe(200);
}, 60000);
