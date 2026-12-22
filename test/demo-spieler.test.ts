// Demo: Der Demo-Admin spielt mit (eigene Partien, Mitspielen, Warteliste, Suche mit passenden Tischen, Spielnachrichten)
// und es gibt schon angekommene Gäste.
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { demoReset } from '../src/demo/demo';

const call = async (path: string, body?: unknown, h: Record<string, string> = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)), ...h };
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const DB = () => (env as any).DB;

it('Demo-Admin als Mitspieler, Suche mit passenden Tischen, Ankunft', async () => {
  const E = env as any, saved = E.DEMO_MODE;
  E.DEMO_MODE = '1';
  try {
    await demoReset(E);
    // ohne Admin-Sitzung keine Person
    expect((await call('demo/person', {})).status).toBe(401);
    const admin = (await call('demo/login', {})).data.token;
    const r = await call('demo/person', {}, { authorization: 'Bearer ' + admin });
    expect(r.status).toBe(200);
    expect(r.data.person.name).toBe('Demo-Admin');
    const P = { 'x-person': r.data.person.token }, me = r.data.person.id;
    // Pinnwand aus Sicht des Demo-Admins
    const b = (await call('c/demo/board', undefined, P)).data;
    const mine = b.tables.filter((t: any) => t.host?.id === me);
    expect(mine.map((t: any) => t.game).sort()).toEqual(['Azul', 'Die Burgen von Burgund', 'Heat']);
    // Erklärt bei Azul und morgen an einem weiteren Tisch, ohne mitzuspielen.
    const teach = b.tables.filter((t: any) => t.explainer?.id === me);
    expect(teach).toHaveLength(2);
    expect(teach).toContainEqual(expect.objectContaining({ game: 'Azul', clock: '20:00', explains: false }));
    for (const t of teach) {
      expect(t.host.id).not.toBe(me);
      expect([...t.players, ...t.waitlist].some(s => s.personId === me)).toBe(false);
    }
    const seated = b.tables.filter((t: any) => t.host?.id !== me && (t.players || []).some((s: any) => s.personId === me));
    expect(seated.length).toBeGreaterThanOrEqual(2);
    expect(b.tables.some((t: any) => (t.waitlist || []).some((s: any) => s.personId === me))).toBe(true);
    // Suche morgen 13–18 Uhr, Worker Placement, mittel, mit Regelerklärung – und es gibt passende Tische (wie im Browser: Start in der Zeit, Platz frei, nicht schon dabei)
    const s = (b.seekers || []).find((x: any) => x.personId === me);
    expect(s).toMatchObject({ kindText: 'Worker Placement', level: 'mittel', explain: true });
    const free = (t: any) => t.maxPlayers - (t.players || []).length;
    const fit = b.tables.filter((t: any) => t.startMs >= s.fromMs - 15 * 60000 && t.startMs < s.untilMs && free(t) >= 1 && !(t.players || []).some((x: any) => x.personId === me));
    expect(fit.length).toBeGreaterThan(0);
    // Spielnachrichten an, Favoriten, Einladung mit Nachricht
    expect(await DB().prepare('SELECT fav_new, fav_free, remind_min FROM notify_prefs WHERE person_id = ?').bind(me).first()).toEqual({ fav_new: 1, fav_free: 1, remind_min: 30 });
    expect((await DB().prepare('SELECT COUNT(*) AS n FROM game_interest WHERE person_id = ?').bind(me).first()).n).toBe(3);
    expect((await DB().prepare('SELECT COUNT(*) AS n FROM direct_messages WHERE to_id = ?').bind(me).first()).n).toBe(1);
    // Angekommen: einige, aber nicht alle Zugesagten; niemand in der Zukunft
    const ci = await DB().prepare(`SELECT COUNT(*) AS n, SUM(CASE WHEN r.checked_in_ms > ? THEN 1 ELSE 0 END) AS future FROM registrants r JOIN registrations g ON g.id = r.registration_id
      JOIN cons c ON c.id = g.con_id WHERE c.slug = 'demo' AND r.checked_in_ms IS NOT NULL AND g.status = 'confirmed'`).bind(Date.now()).first();
    expect(ci.n).toBeGreaterThan(5);
    expect(ci.future).toBe(0);
    expect((await DB().prepare(`SELECT COUNT(*) AS n FROM registrants r JOIN registrations g ON g.id = r.registration_id WHERE g.status != 'confirmed' AND r.checked_in_ms IS NOT NULL`).first()).n).toBe(0);
  } finally { E.DEMO_MODE = saved; }
});
