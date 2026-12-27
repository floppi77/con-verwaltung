import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

const call = async (path: string, body?: unknown, token?: string, ip = '203.0.113.1') => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': ip };
  if (token) headers.authorization = 'Bearer ' + token;
  const res = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: (await res.json()) as any };
};
const con = { name: 'Spiele-Con 2027', slug: 'spiele-2027', subtitle: '', firstDay: '2027-11-25', lastDay: '2027-11-28', startTime: '14:00', endTime: '12:00' };
const setup = (over: Record<string, unknown> = {}) => call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Spieletreffen Musterstadt', password: 'geheim-genug-123', con, ...over });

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

  it('Schritt 1: nur den Code prüfen – zählt als Fehlversuch, legt nichts an', async () => {
    const chk = (code: string) => call('setup', { setupCode: code, checkOnly: true });
    expect((await chk('test-einrichtungscode')).data).toEqual({ ok: true });
    expect((await call('status')).data.setupDone).toBe(false);
    for (let i = 0; i < 5; i++) expect((await chk('falsch')).status).toBe(403);
    expect((await chk('test-einrichtungscode')).status).toBe(429); // gleiche Sperre wie die Einrichtung
    expect((await setup()).status).toBe(429);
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
    expect((await call('status')).data).toMatchObject({ setupDone: true, setupPossible: false, instanceName: 'Spieletreffen Musterstadt' });
    expect((await setup()).status).toBe(409);
    const row = await (env as any).DB.prepare('SELECT pw_hash, iterations FROM admins').first();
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
    await (env as any).DB.prepare('UPDATE admins SET pw_hash = ?, pw_salt = ?, iterations = ?').bind(old.hash, old.salt, old.iterations).run();
    expect((await call('admin/login', { password: 'geheim-genug-123' })).status).toBe(200);
    expect((await (env as any).DB.prepare('SELECT iterations FROM admins').first()).iterations).toBe(20000);
    expect((await call('admin/login', { password: 'geheim-genug-123' })).status).toBe(200);
    expect((await call('admin/me', undefined, t)).data.admin).toBe(true);
    expect((await call('admin/me', undefined, 'unsinn')).data.admin).toBe(false);

    expect((await call('cons', { ...con, slug: 'treffen-2028' })).status).toBe(401);
    const created = await call('cons', { ...con, name: 'Sommertreffen', slug: 'sommer-2027', firstDay: '2027-07-01', lastDay: '2027-07-03' }, t);
    expect(created.status).toBe(201);
    expect(created.data.con.status).toBe('draft');
    expect((await call('cons', { ...con }, t)).status).toBe(409);

    const pub = (await call('cons')).data.cons.map((c: any) => c.slug);
    expect(pub).toEqual(['spiele-2027']);
    const adm = (await call('cons', undefined, t)).data.cons.map((c: any) => c.slug);
    expect(adm.sort()).toEqual(['sommer-2027', 'spiele-2027']);

    // Passwort ändern: altes nötig, andere Anmeldungen enden, diese bleibt
    const other = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
    expect((await call('admin/password', { current: 'falsch-falsch', password: 'neues-passwort-42' }, t)).status).toBe(403);
    expect((await call('admin/password', { current: 'geheim-genug-123', password: 'kurz' }, t)).data.error).toMatch(/mindestens 10/);
    expect((await call('admin/password', { current: 'geheim-genug-123', password: 'neues-passwort-42' }, t)).status).toBe(200);
    expect((await call('admin/me', undefined, other)).data.admin).toBe(false);
    expect((await call('admin/me', undefined, t)).data.admin).toBe(true);
    expect((await call('admin/login', { password: 'geheim-genug-123' }, undefined, '198.51.100.99')).status).toBe(403);
    expect((await call('admin/login', { password: 'neues-passwort-42' }, undefined, '198.51.100.99')).status).toBe(200);
    await call('admin/password', { current: 'neues-passwort-42', password: 'geheim-genug-123' }, t);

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

describe('Mehrere Cons', () => {
  it('Vorlage übernimmt Räume und Aussehen, Status ändern, Con löschen', async () => {
    await setup();
    const t = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
    await (exports as any).default.fetch('https://example.com/api/c/spiele-2027/orga/rooms', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: JSON.stringify({ rooms: [{ name: 'Saal' }, { name: 'Kapelle', hint: 'oben' }] }) });
    await (exports as any).default.fetch('https://example.com/api/c/spiele-2027/orga/settings', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t },
      body: JSON.stringify({ name: 'Spiele-Con 2027', subtitle: 'Vier Tage', firstDay: '2027-11-25', lastDay: '2027-11-28', startTime: '14:00', endTime: '12:00', logoUrl: 'https://x.de/l.png', signupOnlyDuring: false, tablesFrom: '2027-11-20 10:00' }) });
    const r = await call('cons', { ...con, name: 'Spiele-Con 2028', slug: 'spiele-2028', firstDay: '2028-11-23', lastDay: '2028-11-26', copyFrom: 'spiele-2027', status: 'active' }, t);
    expect(r.status).toBe(201);
    const b = (await call('c/spiele-2028/board')).data;
    expect(b.rooms.map((x: any) => x.name)).toEqual(['Saal', 'Kapelle']);
    expect(b.con).toMatchObject({ subtitle: 'Vier Tage', logoUrl: 'https://x.de/l.png', signupOnlyDuring: false, tablesFrom: '2028-11-18 10:00' }); // um den Abstand der ersten Tage verschoben
    expect((await call('cons/status', { slug: 'spiele-2028', status: 'archived' })).status).toBe(401);
    expect((await call('cons/status', { slug: 'spiele-2028', status: 'archived' }, t)).data.status).toBe('archived');
    // archiviert: nur noch der Admin sieht sie (nur ansehen); alle anderen bekommen „vorbei“
    const arch = await (exports as any).default.fetch('https://example.com/api/c/spiele-2028/identify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'X', pin: '4826' }) });
    expect(arch.status).toBe(410);
    expect(((await arch.json()) as any).archived).toBe(true);
    expect((await call('c/spiele-2028/board')).status).toBe(410);
    expect((await call('c/spiele-2028/board', undefined, t)).status).toBe(200);
    expect((await call('cons')).data.cons.map((c: any) => c.slug)).not.toContain('spiele-2028');
    expect((await call('c/spiele-2028/seen', {}, t)).status).not.toBe(403); // Ungelesen-Zähler stört beim Admin nicht
    expect((await call('c/spiele-2028/identify', { name: 'X', pin: '4826' }, t)).status).toBe(403); // Admin: nur ansehen
    await call('cons/status', { slug: 'spiele-2028', status: 'active' }, t);
    const p = await (exports as any).default.fetch('https://example.com/api/c/spiele-2028/identify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Anna', pin: '4826' }) }).then((x: Response) => x.json());
    await (exports as any).default.fetch('https://example.com/api/c/spiele-2028/games', { method: 'POST', headers: { 'content-type': 'application/json', 'x-person': p.token }, body: JSON.stringify({ title: 'Azul' }) });
    expect((await call('cons/delete', { slug: 'spiele-2028', confirm: 'falsch' }, t)).data.error).toMatch(/Kürzel/);
    expect((await call('cons/delete', { slug: 'spiele-2028', confirm: 'spiele-2028' }, t)).status).toBe(200);
    expect((await call('c/spiele-2028/board')).status).toBe(404);
    expect((await call('cons', undefined, t)).data.cons.map((c: any) => c.slug)).not.toContain('spiele-2028');
  });
});
