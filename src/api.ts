import pkg from '../package.json';
import type { Env } from './env';
import { ApiError, bearer, json, readBody } from './http';
import { hashPassword, randomToken, safeEqual, sha256Hex, verifyPassword } from './crypto';
import { conInput, password, text } from './validate';

export const VERSION: string = pkg.version;
const SESSION_MS = 30 * 864e5;           // Admin bleibt 30 Tage angemeldet
const MAX_FAILS = 5, LOCK_MS = 15 * 60e3; // 5 Fehlversuche → 15 Minuten gesperrt

type Handler = (req: Request, env: Env, url: URL) => Promise<Response>;

/* ---------- Sperren nach Fehlversuchen (je Ziel und Absender-IP, damit Fremde niemanden aussperren können) ---------- */
const lockKey = (req: Request, target: string) => target + ':' + (req.headers.get('cf-connecting-ip') || 'unbekannt');
async function checkLock(env: Env, key: string) {
  const r = await env.DB.prepare('SELECT locked_until FROM lockouts WHERE key = ?').bind(key).first<{ locked_until: number }>();
  const left = r ? r.locked_until - Date.now() : 0;
  if (left > 0) throw new ApiError(429, 'Zu viele Fehlversuche. Bitte in ' + Math.ceil(left / 60e3) + ' Minuten noch einmal versuchen.');
}
async function recordFail(env: Env, key: string) {
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO lockouts (key, fails, locked_until, last_ms) VALUES (?1, 1, 0, ?2)
     ON CONFLICT(key) DO UPDATE SET fails = fails + 1, last_ms = ?2`).bind(key, now).run();
  await env.DB.prepare('UPDATE lockouts SET fails = 0, locked_until = ?2 WHERE key = ?1 AND fails >= ?3').bind(key, now + LOCK_MS, MAX_FAILS).run();
}
const clearFails = (env: Env, key: string) => env.DB.prepare('DELETE FROM lockouts WHERE key = ?').bind(key).run();

/* ---------- Sitzungen ---------- */
async function newSession(env: Env, kind: string) {
  const token = randomToken(), now = Date.now();
  const stmt = env.DB.prepare('INSERT INTO sessions (token_hash, kind, con_id, expires_ms, created_ms) VALUES (?, ?, NULL, ?, ?)')
    .bind(await sha256Hex(token), kind, now + SESSION_MS, now);
  return { token, expiresMs: now + SESSION_MS, stmt };
}
async function isAdmin(req: Request, env: Env): Promise<boolean> {
  const t = bearer(req);
  if (!t) return false;
  const r = await env.DB.prepare("SELECT 1 AS ok FROM sessions WHERE token_hash = ? AND kind = 'admin' AND expires_ms > ?")
    .bind(await sha256Hex(t), Date.now()).first();
  return !!r;
}
async function requireAdmin(req: Request, env: Env) {
  if (!(await isAdmin(req, env))) throw new ApiError(401, 'Bitte als Admin anmelden.');
}
const setupDone = async (env: Env) => !!(await env.DB.prepare('SELECT 1 AS ok FROM admin WHERE id = 1').first());
async function instanceName(env: Env): Promise<string> {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'instance_name'").first<{ value: string }>();
  return r ? JSON.parse(r.value) : '';
}

/* ---------- Cons ---------- */
interface ConRow { id: string; slug: string; name: string; subtitle: string; first_day: string; last_day: string; start_time: string; end_time: string; time_zone: string; status: string; }
const publicCon = (c: ConRow) => ({
  slug: c.slug, name: c.name, subtitle: c.subtitle, firstDay: c.first_day, lastDay: c.last_day,
  startTime: c.start_time, endTime: c.end_time, timeZone: c.time_zone, status: c.status,
});
function insertCon(env: Env, c: ReturnType<typeof conInput>, status: string) {
  return env.DB.prepare(
    `INSERT INTO cons (id, slug, name, subtitle, first_day, last_day, start_time, end_time, status, created_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), c.slug, c.name, c.subtitle, c.firstDay, c.lastDay, c.startTime, c.endTime, status, Date.now());
}
const isUniqueError = (e: unknown) => /UNIQUE constraint failed: cons\.slug/i.test(String((e as Error)?.message || e));

/* ---------- Endpunkte ---------- */
const routes: Record<string, Handler> = {
  'GET /api/status': async (_req, env) => {
    const done = await setupDone(env);
    return json({ version: VERSION, setupDone: done, setupPossible: !done && !!env.SETUP_CODE && env.SETUP_CODE.length >= 12, instanceName: await instanceName(env) });
  },

  /** Einrichtung: einmalig, nur mit Einrichtungscode. Legt Admin-Passwort, Namen der Instanz und die erste Con an. */
  'POST /api/setup': async (req, env) => {
    if (!env.SETUP_CODE || env.SETUP_CODE.length < 12)
      throw new ApiError(503, 'Die Einrichtung ist gesperrt: Der Einrichtungscode (SETUP_CODE) fehlt oder ist kürzer als 12 Zeichen. Bitte im Cloudflare-Dashboard als Secret hinterlegen.');
    if (await setupDone(env)) throw new ApiError(409, 'Diese Instanz ist schon eingerichtet. Bitte als Admin anmelden.');
    const lk = lockKey(req, 'setup');
    await checkLock(env, lk);
    const b = await readBody(req);
    if (!(await safeEqual(String(b.setupCode ?? ''), env.SETUP_CODE))) {
      await recordFail(env, lk);
      throw new ApiError(403, 'Der Einrichtungscode stimmt nicht.');
    }
    const pw = password(b.password);
    const name = text(b.instanceName, 60, 'einen Namen für eure Con-Verwaltung');
    const con = conInput((b.con as Record<string, unknown>) || {});
    const h = await hashPassword(pw), s = await newSession(env, 'admin'), now = Date.now();
    try {
      await env.DB.batch([ // eine Transaktion: alles oder nichts
        env.DB.prepare('INSERT INTO admin (id, pw_hash, pw_salt, iterations, created_ms) VALUES (1, ?, ?, ?, ?)').bind(h.hash, h.salt, h.iterations, now),
        env.DB.prepare("INSERT INTO settings (key, value) VALUES ('instance_name', ?)").bind(JSON.stringify(name)),
        insertCon(env, con, 'active'),
        s.stmt,
      ]);
    } catch (e) {
      if (/UNIQUE constraint failed: admin\.id|PRIMARY KEY/i.test(String((e as Error)?.message))) throw new ApiError(409, 'Diese Instanz wurde gerade schon eingerichtet.');
      throw e;
    }
    await clearFails(env, lk);
    return json({ token: s.token, expiresMs: s.expiresMs });
  },

  'POST /api/admin/login': async (req, env) => {
    const lk = lockKey(req, 'admin');
    await checkLock(env, lk);
    const b = await readBody(req);
    const a = await env.DB.prepare('SELECT pw_hash, pw_salt, iterations FROM admin WHERE id = 1').first<{ pw_hash: string; pw_salt: string; iterations: number }>();
    if (!a) throw new ApiError(409, 'Diese Instanz ist noch nicht eingerichtet.');
    if (!(await verifyPassword(String(b.password ?? ''), { hash: a.pw_hash, salt: a.pw_salt, iterations: a.iterations }))) {
      await recordFail(env, lk);
      throw new ApiError(403, 'Das Passwort stimmt nicht.');
    }
    await clearFails(env, lk);
    const s = await newSession(env, 'admin');
    await env.DB.batch([s.stmt, env.DB.prepare('DELETE FROM sessions WHERE expires_ms < ?').bind(Date.now())]);
    return json({ token: s.token, expiresMs: s.expiresMs });
  },

  'POST /api/admin/logout': async (req, env) => {
    const t = bearer(req);
    if (t) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(t)).run();
    return json({ ok: true });
  },

  'GET /api/admin/me': async (req, env) => json({ admin: await isAdmin(req, env) }),

  /** Öffentlich: laufende und archivierte Cons; Admin sieht auch Entwürfe. */
  'GET /api/cons': async (req, env) => {
    const admin = await isAdmin(req, env);
    const { results } = await env.DB.prepare(
      `SELECT * FROM cons ${admin ? '' : "WHERE status != 'draft'"} ORDER BY first_day DESC, name`).all<ConRow>();
    return json({ cons: results.map(publicCon) });
  },

  'POST /api/cons': async (req, env) => {
    await requireAdmin(req, env);
    const b = await readBody(req);
    const c = conInput(b);
    const status = b.status === 'active' ? 'active' : 'draft';
    try { await insertCon(env, c, status).run(); }
    catch (e) { if (isUniqueError(e)) throw new ApiError(409, 'Das Kürzel „' + c.slug + '“ ist schon vergeben.'); throw e; }
    return json({ ok: true, con: { ...c, status } }, 201);
  },
};

export async function handleApi(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const h = routes[req.method + ' ' + url.pathname];
  if (!h) throw new ApiError(404, 'Unbekannte Adresse.');
  return h(req, env, url);
}
