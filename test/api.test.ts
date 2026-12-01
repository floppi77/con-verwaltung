import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

const call = async (path: string, body?: unknown, token?: string, ip = '203.0.113.1') => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': ip };
  if (token) headers.authorization = 'Bearer ' + token;
  const res = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: (await res.json()) as any };
};
const con = { name: 'VPS Con 2027', slug: 'vps-2027', subtitle: '', firstDay: '2027-11-25', lastDay: '2027-11-28', startTime: '14:00', endTime: '12:00' };
const setup = (over: Record<string, unknown> = {}) => call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'VPS Spieletreffen', password: 'geheim-genug-123', con, ...over });

describe('Einrichtung', () => {
  it('Status vor der Einrichtung', async () => {
    const r = await call('status');
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ setupDone: false, setupPossible: true, instanceName: '' });
    expect(r.data.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('falscher Code wird abgelehnt, nach 5 Versuchen gesperrt', async () => {
    for (let i = 0; i < 5; i++) expect((await setup({ setupCode: 'falsch' })).status).toBe(403);
    const locked = await setup();
    expect(locked.status).toBe(429);
    expect(locked.data.error).toMatch(/Fehlversuche/);
    await (env as any).DB.prepare('DELETE FROM lockouts').run();
  });

  it('prüft Eingaben', async () => {
    expect((await setup({ password: 'kurz' })).data.error).toMatch(/mindestens 10/);
    expect((await setup({ con: { ...con, slug: 'API' } })).data.error).toMatch(/reserviert/);
    expect((await setup({ con: { ...con, slug: 'a' } })).data.error).toMatch(/3–40 Zeichen/);
    expect((await setup({ con: { ...con, lastDay: '2027-11-20' } })).data.error).toMatch(/vor dem ersten/);
    expect((await setup({ con: { ...con, lastDay: '2027-12-20' } })).data.error).toMatch(/14 Tage/);
    expect((await setup({ con: { ...con, firstDay: '2027-02-30' } })).data.error).toMatch(/ersten Con-Tag/);
    expect((await call('status')).data.setupDone).toBe(false);
  });

  it('richtet ein, danach nicht noch einmal', async () => {
    const r = await setup();
    expect(r.status).toBe(200);
    expect(r.data.token).toBeTruthy();
    expect((await call('status')).data).toMatchObject({ setupDone: true, setupPossible: false, instanceName: 'VPS Spieletreffen' });
    expect((await setup()).status).toBe(409);
    const row = await (env as any).DB.prepare('SELECT pw_hash, iterations FROM admin').first();
    expect(row.pw_hash).not.toContain('geheim');
    expect(row.iterations).toBe(20000);
    const s = await (env as any).DB.prepare('SELECT token_hash FROM sessions').first();
    expect(s.token_hash).not.toBe(r.data.token);
  });
});

describe('Admin und Cons', () => {
  it('Anmeldung, Cons anlegen, Entwürfe nur für Admins', async () => {
    await setup();
    expect((await call('admin/login', { password: 'falsch-falsch' })).status).toBe(403);
    const login = await call('admin/login', { password: 'geheim-genug-123' });
    expect(login.status).toBe(200);
    const t = login.data.token;
    // alter Hash mit 100.000 Runden wird beim Anmelden umgestellt
    const { hashPassword } = await import('../src/crypto');
    const old = await hashPassword('geheim-genug-123', undefined, 100000);
    await (env as any).DB.prepare('UPDATE admin SET pw_hash = ?, pw_salt = ?, iterations = ?').bind(old.hash, old.salt, old.iterations).run();
    expect((await call('admin/login', { password: 'geheim-genug-123' })).status).toBe(200);
    expect((await (env as any).DB.prepare('SELECT iterations FROM admin').first()).iterations).toBe(20000);
    expect((await call('admin/login', { password: 'geheim-genug-123' })).status).toBe(200);
    expect((await call('admin/me', undefined, t)).data.admin).toBe(true);
    expect((await call('admin/me', undefined, 'unsinn')).data.admin).toBe(false);

    expect((await call('cons', { ...con, slug: 'treffen-2028' })).status).toBe(401);
    const created = await call('cons', { ...con, name: 'Sommertreffen', slug: 'sommer-2027', firstDay: '2027-07-01', lastDay: '2027-07-03' }, t);
    expect(created.status).toBe(201);
    expect(created.data.con.status).toBe('draft');
    expect((await call('cons', { ...con }, t)).status).toBe(409);

    const pub = (await call('cons')).data.cons.map((c: any) => c.slug);
    expect(pub).toEqual(['vps-2027']);
    const adm = (await call('cons', undefined, t)).data.cons.map((c: any) => c.slug);
    expect(adm.sort()).toEqual(['sommer-2027', 'vps-2027']);

    await call('admin/logout', {}, t);
    expect((await call('admin/me', undefined, t)).data.admin).toBe(false);
  });

  it('Admin-Login nach 5 Fehlversuchen gesperrt', async () => {
    await setup();
    for (let i = 0; i < 5; i++) await call('admin/login', { password: 'falsch-falsch' });
    expect((await call('admin/login', { password: 'geheim-genug-123' })).status).toBe(429);
    // Ein anderes Gerät wird dadurch nicht ausgesperrt
    expect((await call('admin/login', { password: 'geheim-genug-123' }, undefined, '198.51.100.7')).status).toBe(200);
  });

  it('unbekannte Adresse und kaputter Körper', async () => {
    await (env as any).DB.prepare('DELETE FROM lockouts').run(); // Speicher wird je Datei, nicht je Test zurückgesetzt
    expect((await call('gibtsnicht')).status).toBe(404);
    const res = await (exports as any).default.fetch('https://example.com/api/admin/login', { method: 'POST', body: '{kaputt' });
    expect(res.status).toBe(400);
  });
});

describe('ohne Einrichtungscode', () => {
  it('Einrichtung gesperrt', async () => {
    const saved = (env as any).SETUP_CODE;
    (env as any).SETUP_CODE = '';
    try {
      expect((await call('status')).data.setupPossible).toBe(false);
      expect((await setup()).status).toBe(503);
    } finally { (env as any).SETUP_CODE = saved; }
  });
});
