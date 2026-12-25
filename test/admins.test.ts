import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { base32Decode, codeAt, stepOf } from '../src/totp';

const call = async (path: string, body?: unknown, token?: string, ip = '203.0.113.120') => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': ip };
  if (token) headers.authorization = 'Bearer ' + token;
  const res = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: (await res.json()) as any };
};
const DB = () => (env as any).DB;
const con = { name: 'Admins', slug: 'admins-test', firstDay: '2027-11-25', lastDay: '2027-11-28', startTime: '14:00', endTime: '12:00' };

it('Weitere Admins: einladen, annehmen, anmelden mit Benutzername, Rechte, neuer Link, entfernen', async () => {
  const setup = await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Mehrere', username: 'Flo', password: 'haupt-passwort-1', con });
  expect(setup.data.username).toBe('flo');
  const owner = setup.data.token;
  expect((await call('admin/me', undefined, owner)).data).toEqual({ admin: true, id: 1, username: 'flo', owner: true, currencyLocked: false });
  // ohne Benutzernamen geht es, solange es nur einen Admin gibt
  expect((await call('admin/login', { password: 'haupt-passwort-1' })).data.username).toBe('flo');

  // einladen
  expect((await call('admin/admins/add', { username: 'x y' }, owner)).status).toBe(400);
  const inv = await call('admin/admins/add', { username: 'Kim' }, owner);
  expect(inv.status).toBe(200);
  expect((await call('admin/admins/add', { username: 'kim' }, owner)).status).toBe(409);
  // noch nicht angenommen: Anmeldung unmöglich, ohne Benutzername weiter nur der Haupt-Admin
  for (const [password, status] of [['', 400], ['egal-egal-egal', 403]] as const) { const r = await call('admin/login', { username: 'kim', password }); expect(r.status).toBe(status); expect(r.data.token).toBeUndefined(); } // noch kein Passwort: kein Weg hinein
  expect((await call('admin/login', { password: 'haupt-passwort-1' })).status).toBe(200);
  expect((await call('admin/invite/check', { token: inv.data.token })).data.username).toBe('kim');
  expect((await call('admin/invite/check', { token: 'x'.repeat(43) })).status).toBe(404);
  expect((await call('admin/invite/accept', { token: inv.data.token, password: 'kurz' })).status).toBe(400);
  const acc = await call('admin/invite/accept', { token: inv.data.token, password: 'kims-passwort-1' });
  expect(acc.status).toBe(200);
  const kim = acc.data.token;
  expect((await call('admin/invite/accept', { token: inv.data.token, password: 'nochmal-passwort' })).status).toBe(404); // nur einmal
  expect((await call('admin/me', undefined, kim)).data).toMatchObject({ admin: true, username: 'kim', owner: false });

  // jetzt zwei Admins: ohne Benutzername keine Anmeldung; falscher Name wie falsches Passwort
  expect((await call('admin/login', { password: 'haupt-passwort-1' })).data.error).toMatch(/Benutzernamen/);
  expect((await call('admin/login', { username: 'niemand', password: 'haupt-passwort-1' })).data.error).toMatch(/Benutzername oder Passwort/);
  await DB().prepare('DELETE FROM lockouts').run();
  const kim2 = (await call('admin/login', { username: 'KIM', password: 'kims-passwort-1' })).data.token;
  expect(kim2).toBeTruthy();

  // Rechte: Kim legt Cons an, verwaltet aber keine Admins
  expect((await call('cons', { ...con, name: 'Von Kim', slug: 'von-kim' }, kim)).status).toBeLessThan(300);
  expect((await call('admin/admins/add', { username: 'eve' }, kim)).status).toBe(403);
  expect((await call('admin/admins/delete', { id: 1 }, kim)).status).toBe(403);
  expect((await call('admin/admins', undefined, kim)).data.admins.map((a: any) => a.username)).toEqual(['flo', 'kim']);

  // Kim schaltet Zwei-Faktor ein: nur Kims andere Geräte werden abgemeldet, nicht der Haupt-Admin
  const st = await call('admin/2fa/start', {}, kim);
  expect(st.data.uri).toMatch(/:kim\?secret=/);
  const code = await codeAt(base32Decode(st.data.secret.replace(/\s/g, '')), stepOf(Date.now()));
  expect((await call('admin/2fa/enable', { code }, kim)).status).toBe(200);
  expect((await call('admin/me', undefined, kim2)).data.admin).toBe(false);
  expect((await call('admin/me', undefined, owner)).data.admin).toBe(true);
  expect((await call('admin/2fa', undefined, owner)).data.enabled).toBe(false);

  // Passwort ändern beendet nur eigene andere Sitzungen
  const kim3 = (await call('admin/login', { username: 'kim', password: 'kims-passwort-1', code: 'falsch' })).status;
  expect(kim3).toBe(403);

  // neuer Link: Passwort und Zwei-Faktor weg, Kim sofort abgemeldet, alter Link ungültig
  expect((await call('admin/admins/relink', { id: 1 }, owner)).status).toBe(400);
  const kimId = (await call('admin/me', undefined, kim)).data.id;
  const rl = await call('admin/admins/relink', { id: kimId }, owner);
  expect(rl.status).toBe(200);
  expect((await call('admin/me', undefined, kim)).data.admin).toBe(false);
  expect([401, 404]).toContain((await call('c/von-kim/orga/keys', undefined, kim)).status); // Entwurf: für Nicht-Admins unsichtbar
  const row = await DB().prepare('SELECT pw_hash, totp_secret FROM admins WHERE id = ?').bind(kimId).first();
  expect(row).toEqual({ pw_hash: '', totp_secret: '' });
  const kim4 = (await call('admin/invite/accept', { token: rl.data.token, password: 'neues-kim-pass' })).data.token;
  expect((await call('admin/me', undefined, kim4)).data.admin).toBe(true);

  // abgelaufene Einladung
  const old = await call('admin/admins/add', { username: 'alt' }, owner);
  await DB().prepare("UPDATE admins SET invite_expires = 1 WHERE username = 'alt'").run();
  expect((await call('admin/invite/accept', { token: old.data.token, password: 'irgendein-pass' })).status).toBe(404);

  // Benutzername ändern
  expect((await call('admin/username', { username: 'kim' }, owner)).status).toBe(409);
  expect((await call('admin/username', { username: 'florian' }, owner)).data.username).toBe('florian');

  // entfernen: Sitzungen enden sofort; Haupt-Admin nicht entfernbar
  expect((await call('admin/admins/delete', { id: 1 }, owner)).status).toBe(400);
  expect((await call('admin/admins/delete', { id: kimId }, owner)).status).toBe(200);
  expect((await call('admin/me', undefined, kim4)).data.admin).toBe(false);
  expect((await DB().prepare('SELECT count(*) AS n FROM sessions WHERE admin_id = ?').bind(kimId).first()).n).toBe(0);
  expect((await call('admin/login', { username: 'kim', password: 'neues-kim-pass' })).status).toBe(403);

  // Passwort vergessen (Einrichtungscode): Haupt-Admin, Antwort nennt den Benutzernamen
  const r = await call('admin/reset', { setupCode: 'test-einrichtungscode', password: 'haupt-passwort-2' });
  expect(r.data.username).toBe('florian');
});

it('GitHub-Projekt der Instanz: Adresse oder name/projekt, nur für Admins', async () => {
  const t = (await call('admin/login', { username: 'florian', password: 'haupt-passwort-2' })).data.token;
  expect((await call('admin/github', { repo: 'anna/con-verwaltung' })).status).toBe(401);
  expect((await call('admin/github', { repo: 'https://github.com/Anna-B/con-verwaltung.git' }, t)).data.repo).toBe('Anna-B/con-verwaltung');
  expect((await call('admin/github', { repo: 'https://github.com/anna/con-verwaltung/actions?x=1' }, t)).data.repo).toBe('anna/con-verwaltung');
  expect((await call('admin/github', { repo: 'nur-ein-teil' }, t)).status).toBe(400);
  expect((await call('admin/github', undefined, t)).data.repo).toBe('anna/con-verwaltung');
  expect((await call('admin/github', { repo: '-' }, t)).data.repo).toBe('-');
  expect((await call('admin/github', undefined, t)).data.repo).toBe('-');
  expect((await call('admin/github', { repo: '' }, t)).data.repo).toBe('');
});

it('„Zuletzt aktiv“: zählt jeden Besuch mit angemeldetem Gerät, nicht nur die Anmeldung', async () => {
  const t = (await call('admin/login', { username: 'florian', password: 'haupt-passwort-2' })).data.token, alt = Date.now() - 9 * 864e5;
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sitzung-von-lea-0123456789')))].map(b => b.toString(16).padStart(2, '0')).join('');
  await DB().prepare("INSERT INTO admins (id, username, pw_hash, created_ms, last_login_ms, last_active_ms) VALUES (77, 'lea', 'x', ?1, ?1, ?1)").bind(alt).run();
  const lea = async () => (await call('admin/admins', undefined, t)).data.admins.find((a: any) => a.username === 'lea').lastActiveMs;
  expect(await lea()).toBe(alt);
  await DB().prepare("INSERT INTO sessions (token_hash, kind, expires_ms, created_ms, admin_id) VALUES (?, 'admin', ?, ?, 77)").bind(hash, Date.now() + 864e5, alt).run();
  expect((await call('admin/me', undefined, 'sitzung-von-lea-0123456789')).data.admin).toBe(true); // angemeldet geblieben, nur vorbeigeschaut
  expect(await lea()).toBeGreaterThan(Date.now() - 60e3);
});
