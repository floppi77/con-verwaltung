import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { base32Decode, codeAt, stepOf } from '../src/totp';

const call = async (path: string, body?: unknown, token?: string, ip = '203.0.113.90') => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': ip };
  if (token) headers.authorization = 'Bearer ' + token;
  const res = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: (await res.json()) as any };
};
const con = { name: 'Zugang', slug: 'zugang', subtitle: '', firstDay: '2027-11-25', lastDay: '2027-11-28', startTime: '14:00', endTime: '12:00' };
const PW = 'geheim-genug-123';
const DB = () => (env as any).DB;
const BASE = stepOf(Date.now()); // fester Zeitschritt: kein Wackeln an der 30-Sekunden-Grenze
const code = async (secret: string, offset = 0) => codeAt(base32Decode(secret), BASE + offset);

it('Passwort vergessen: Zurücksetzen mit Einrichtungscode, vorher nicht möglich', async () => {
  expect((await call('admin/reset', { setupCode: 'test-einrichtungscode', password: 'neues-passwort-1' })).status).toBe(409); // noch nicht eingerichtet
  const t0 = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Zugangstest', password: PW, con })).data.token;
  expect((await call('status')).data.resetPossible).toBe(true);
  // falscher Code
  const bad = await call('admin/reset', { setupCode: 'falscher-code-123', password: 'neues-passwort-1' });
  expect(bad.status).toBe(403);
  expect(bad.data.error).toMatch(/Einrichtungscode stimmt nicht/);
  expect((await call('admin/reset', { setupCode: 'test-einrichtungscode', password: 'kurz' })).data.error).toMatch(/mindestens 10/);
  // richtig: neues Passwort, alte Anmeldungen enden, neue Sitzung
  const ok = await call('admin/reset', { setupCode: 'test-einrichtungscode', password: 'neues-passwort-1' });
  expect(ok.status).toBe(200);
  expect(ok.data.token).toBeTruthy();
  expect((await call('admin/me', undefined, t0)).data.admin).toBe(false);
  expect((await call('admin/me', undefined, ok.data.token)).data.admin).toBe(true);
  expect((await call('admin/login', { password: PW })).status).toBe(403);
  expect((await call('admin/login', { password: 'neues-passwort-1' })).status).toBe(200);
  expect((await call('admin/reset', { setupCode: 'test-einrichtungscode', password: PW })).status).toBe(200); // für den nächsten Test
});

it('Zwei-Faktor: einrichten, anmelden nur mit Code, kein Code zweimal, Fehlversuche sperren, Zurücksetzen schaltet ab', async () => {
  const setup = await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Zugangstest', password: PW, con });
  const t = setup.status === 200 ? setup.data.token : (await call('admin/login', { password: PW })).data.token;
  const other = (await call('admin/login', { password: PW })).data.token; // zweites Gerät
  expect((await call('admin/2fa', undefined, t)).data.enabled).toBe(false);
  expect((await call('admin/2fa/start', {})).status).toBe(401);

  const st = await call('admin/2fa/start', {}, t);
  expect(st.status).toBe(200);
  expect(st.data.svg).toMatch(/^<svg/);
  expect(st.data.uri).toMatch(/^otpauth:\/\/totp\/Zugangstest:admin\?secret=[A-Z2-7]{32}&issuer=Zugangstest$/);
  const secret = st.data.secret.replace(/\s/g, '');
  expect((await call('admin/2fa/enable', { code: '000000' }, t)).status).toBe(403);
  await DB().prepare('DELETE FROM lockouts').run();
  expect((await call('admin/2fa/enable', { code: await code(secret) }, t)).status).toBe(200);
  expect((await call('admin/2fa', undefined, t)).data.enabled).toBe(true);
  expect((await call('admin/me', undefined, other)).data.admin).toBe(false); // anderes Gerät abgemeldet
  expect((await call('admin/me', undefined, t)).data.admin).toBe(true);

  // Anmelden: ohne Code keine Sitzung
  const step1 = await call('admin/login', { password: PW });
  expect(step1.status).toBe(200);
  expect(step1.data).toEqual({ need2fa: true });
  expect((await call('admin/login', { password: 'falsch-falsch', code: await code(secret) })).status).toBe(403); // Code ohne Passwort nützt nichts
  await DB().prepare('DELETE FROM lockouts').run();
  // derselbe Code wie beim Einschalten gilt nicht noch einmal; der nächste schon
  expect((await call('admin/login', { password: PW, code: await code(secret) })).data.error).toMatch(/schon benutzt/);
  const next = await code(secret, 1);
  const ok = await call('admin/login', { password: PW, code: next });
  expect(ok.status).toBe(200);
  expect(ok.data.token).toBeTruthy();
  expect((await call('admin/login', { password: PW, code: next })).status).toBe(403); // Wiederholung
  // Fehlversuche mit falschem Code zählen zur Sperre
  await DB().prepare('DELETE FROM lockouts').run();
  for (let i = 0; i < 5; i++) expect((await call('admin/login', { password: PW, code: '123456' }, undefined, '203.0.113.91')).status).toBe(403);
  expect((await call('admin/login', { password: PW, code: '123456' }, undefined, '203.0.113.91')).status).toBe(429);

  // Ausschalten braucht Passwort und Code
  expect((await call('admin/2fa/disable', { password: PW, code: '111111' }, t)).status).toBe(403);
  expect((await call('admin/2fa/disable', { password: 'falsch-falsch', code: '111111' }, t)).status).toBe(403);
  await DB().prepare('DELETE FROM lockouts').run();
  // erfolgreich ausschalten (verbrauchten Schritt zurücksetzen, damit ein Code im Fenster frei ist), dann wieder nur Passwort
  await DB().prepare('UPDATE admins SET totp_last = ?').bind(BASE - 5).run();
  const off = await call('admin/2fa/disable', { password: PW, code: await code(secret) }, t);
  expect(off.data).toEqual({ ok: true, enabled: false });
  expect((await call('admin/login', { password: PW })).data.token).toBeTruthy();
  // für den Rest des Tests wieder einschalten
  const st2 = await call('admin/2fa/start', {}, t), sec2 = st2.data.secret.replace(/\s/g, '');
  expect((await call('admin/2fa/enable', { code: await code(sec2) }, t)).status).toBe(200);
  expect((await call('admin/login', { password: PW })).data).toEqual({ need2fa: true });

  // Zurücksetzen mit Einrichtungscode schaltet 2FA ab und meldet alle ab
  const r = await call('admin/reset', { setupCode: 'test-einrichtungscode', password: PW });
  expect(r.status).toBe(200);
  expect((await call('admin/me', undefined, t)).data.admin).toBe(false);
  expect((await call('admin/2fa', undefined, r.data.token)).data.enabled).toBe(false);
  const row = await DB().prepare('SELECT totp_secret, totp_pending, totp_last FROM admins').first();
  expect(row).toEqual({ totp_secret: '', totp_pending: '', totp_last: 0 });
  expect((await call('admin/login', { password: PW })).data.token).toBeTruthy(); // wieder nur Passwort
});

it('Wiederherstellungscode: beim Einschalten einmal angezeigt, meldet an und schaltet Zwei-Faktor ab', async () => {
  const t = (await call('admin/login', { password: PW })).data.token;
  const st = await call('admin/2fa/start', {}, t), sec = st.data.secret.replace(/\s/g, '');
  const en = await call('admin/2fa/enable', { code: await code(sec) }, t);
  expect(en.data.recoveryCode).toMatch(/^[A-Z2-7]{5}(-[A-Z2-7]{5}){3}$/);
  await DB().prepare('DELETE FROM lockouts').run();
  expect((await call('admin/login', { password: PW, code: 'AAAAA-BBBBB-CCCCC-DDDDD' })).data.error).toMatch(/Wiederherstellungscode stimmt nicht/);
  expect((await call('admin/login', { password: 'falsch-falsch', code: en.data.recoveryCode })).status).toBe(403); // nur mit Passwort
  await DB().prepare('DELETE FROM lockouts').run();
  const r = await call('admin/login', { password: PW, code: en.data.recoveryCode.toLowerCase().replace(/-/g, ' ') });
  expect(r.data).toMatchObject({ recovered: true });
  expect(r.data.token).toBeTruthy();
  expect((await call('admin/2fa', undefined, r.data.token)).data.enabled).toBe(false);
  expect((await call('admin/login', { password: PW })).data.token).toBeTruthy(); // wieder nur Passwort
  expect((await DB().prepare('SELECT totp_recovery FROM admins').first()).totp_recovery).toBe('');
});
