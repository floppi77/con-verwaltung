// Küchen-Link: eine eigene Seite nur zum Lesen – Essen je Mahlzeit, Allergien, Gerichte, Kochplan und Einkauf. Sonst darf der Link nichts:
// Er ist keine Anmeldung und keine Sitzung, sondern gilt ausschließlich für „GET kueche“. Nach dem Ende der Con liefert der Server nichts mehr.
import type { Env } from '../../env';
import type { ConRow } from '../../con';
import { orgaOf, range, settingsOf } from '../../con';
import { ApiError, json, readBody } from '../../http';
import { randomToken, sha256Hex } from '../../crypto';
import { openSecret, sealSecret } from '../../mailsend';
import { checkLock, clearFails, clientIp, recordFail } from '../../lock';
import { line } from '../../rules';
import { langOf, t } from '../../i18n/i18n';
import { modulesOf } from '../../modulkatalog';
import { mealPlanOf } from './plan';
import { mealTimeMode } from '../pinnwand/programm';
import { kitchenData } from '../anmeldung/regadmin';
import { cookingData } from '../selbstversorger/cooking';
// @ts-ignore – reines JavaScript-Modul der Oberfläche
import { hideNames } from '../../../public/allergiegruppen.js';

const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
const MAX = 10, USE = 'kuechen-link';
async function requireAdmin(req: Request, env: Env, con: ConRow) { if (!(await orgaOf(req, env, con)).admin) fail(401, 'Nur für den Admin.'); }
type KeyRow = { key_hash: string; label: string; names: number; created_ms: number; last_ms: number | null; key_enc: string | null };
const list = async (env: Env, con: ConRow) => (await env.DB.prepare('SELECT * FROM kitchen_keys WHERE con_id = ? ORDER BY created_ms').bind(con.id).all<KeyRow>()).results
  .map(k => ({ id: k.key_hash.slice(0, 16), label: k.label, names: !!k.names, createdMs: k.created_ms, lastMs: k.last_ms, viewable: !!k.key_enc }));
const idOf = async (req: Request) => { const id = String((await readBody(req)).id ?? ''); if (!/^[0-9a-f]{16}$/.test(id)) fail(400, 'Ungültiger Zugang.'); return id; };

export async function kitchenLinks(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  return json({ links: await list(env, con), endMs: range(con).endMs });
}
export async function createKitchenLink(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  const b = await readBody(req), label = line(b.label, 40, 'eine Bezeichnung', false);
  if (typeof b.names !== 'boolean') fail(400, 'Bitte wählen: mit Namen oder ohne Namen.');
  if (Date.now() >= range(con).endMs) fail(409, 'Die Con ist vorbei, ein Küchen-Link würde nichts mehr anzeigen.');
  const key = randomToken(24), enc = await sealSecret(env.SETUP_CODE, key, USE).catch(() => null);
  const r = await env.DB.prepare(`INSERT INTO kitchen_keys (key_hash, con_id, label, names, created_ms, key_enc)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE (SELECT COUNT(*) FROM kitchen_keys WHERE con_id = ?2) < ${MAX}`).bind(await sha256Hex(key), con.id, label, b.names ? 1 : 0, Date.now(), enc).run();
  if (!r.meta.changes) fail(409, 'Es gibt schon 10 Küchen-Links. Bitte zuerst einen sperren.');
  return json({ key, links: await list(env, con), endMs: range(con).endMs }, 201);
}
export async function showKitchenLink(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  const k = await env.DB.prepare('SELECT key_enc FROM kitchen_keys WHERE con_id = ? AND substr(key_hash, 1, 16) = ?').bind(con.id, await idOf(req)).first<{ key_enc: string | null }>();
  if (!k) return fail(404, 'Diesen Zugang gibt es nicht mehr.');
  try { return json({ key: await openSecret(env.SETUP_CODE, k.key_enc!, USE) }); }
  catch { return fail(409, 'Der Link lässt sich nicht mehr lesen (wurde der Einrichtungscode geändert?). Bitte einen neuen Küchen-Link erstellen.'); }
}
export async function lockKitchenLink(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  const id = await idOf(req), [, r] = await env.DB.batch([env.DB.prepare('INSERT INTO erased (id, at_ms) SELECT key_hash, ? FROM kitchen_keys WHERE con_id = ? AND substr(key_hash, 1, 16) = ? ON CONFLICT(id) DO NOTHING').bind(Date.now(), con.id, id), // bleibt gesperrt, auch wenn eine Sicherung zurückgespielt wird
    env.DB.prepare('DELETE FROM kitchen_keys WHERE con_id = ? AND substr(key_hash, 1, 16) = ?').bind(con.id, id)]);
  if (!r.meta.changes) fail(404, 'Diesen Zugang gibt es nicht mehr.');
  return json({ links: await list(env, con), endMs: range(con).endMs });
}

/** Die Küchen-Seite. Schlüssel in der Kopfzeile x-kueche (in der Adresse steht er hinter „#“ und kommt so in kein Protokoll). */
export async function kitchenView(req: Request, env: Env, con: ConRow) {
  const lk = 'kueche:' + con.id + ':' + clientIp(req);
  await checkLock(env, lk);
  const key = req.headers.get('x-kueche') || '';
  const hit = key.length >= 24 ? await env.DB.prepare('SELECT * FROM kitchen_keys WHERE key_hash = ? AND con_id = ?').bind(await sha256Hex(key), con.id).first<KeyRow>() : null;
  if (!hit) { await recordFail(env, lk, 10); return fail(403, 'Dieser Küchen-Link gilt nicht (mehr). Bitte die Orga nach einem neuen fragen.'); }
  await clearFails(env, lk);
  const r = range(con), now = Date.now();
  if (con.status === 'archived' || now >= r.endMs) fail(410, 'Diese Con ist vorbei. Der Küchen-Link zeigt deshalb nichts mehr an.');
  if (con.status === 'draft') fail(403, 'Diese Con ist noch nicht veröffentlicht. Der Küchen-Link gilt, sobald sie es ist.');
  if ((hit.last_ms || 0) < now - 10 * 60e3) await env.DB.prepare('UPDATE kitchen_keys SET last_ms = ? WHERE key_hash = ?').bind(now, hit.key_hash).run();
  const names = !!hit.names, mods = modulesOf(con), lang = await langOf(req, env), ask = t('[verdeckt: bitte bei der Orga nachfragen]', lang), contact = t('[Kontakt]', lang);
  const [k, cook] = await Promise.all([kitchenData(env, con, lang), mods.selbstversorger ? cookingData(env, con) : Promise.resolve(null)]);
  // Kennungen durch laufende Nummern ersetzen: Die Seite muss nur wissen, welche Angaben zur selben Person gehören
  const ids = new Map<string, number>(), no = (w: string) => { if (!ids.has(w)) ids.set(w, ids.size + 1); return ids.get(w)!; };
  const st = settingsOf(con) as unknown as { essen?: Record<string, Record<string, string>>; menu?: unknown; mealTimeMode?: string };
  return json({
    names, stampMs: now, endMs: r.endMs, con: { name: con.name, slug: con.slug, place: settingsOf(con).place, firstDay: con.first_day, lastDay: con.last_day, timeZone: r.tz },
    essen: st.essen || {}, menu: st.menu || {}, plan: mealPlanOf(con), timeMode: mealTimeMode(st),
    kitchen: { planSet: k.planSet, regMeals: k.regMeals, fullDays: k.fullDays, pollOnly: k.pollOnly, eaters: k.eaters,
      days: k.days.map(d => ({ date: d.date, meals: d.meals.map(m => ({ ...m, special: m.special.map(no) })), extras: d.extras.map((x, i) => ({ ...x, id: d.date + '-' + i, special: x.special.map(no) })) })),
      allergies: k.allergies.map(a => ({ who: no(a.who), eats: a.eats, ...(names ? { name: a.name, text: a.text, info: a.info, when: a.when } : { text: hideNames(a.text, a.words, ask, contact) as string }) })),
      diets: k.diets.map(d => ({ who: no(d.who), diet: d.diet, ...(names ? { name: d.name, info: d.info, when: d.when } : {}) })) },
    cooking: cook && { selfCater: cook.selfCater, recipes: cook.recipes,
      slots: cook.slots.map(s => ({ day: s.day, meal: s.meal, mode: s.mode, note: s.note,
        cooks: s.cooks.map(c => names ? { name: c.name, text: c.text, team: c.team } : { name: '', text: hideNames(c.text, c.name.split(/[\s(),-]+/), ask, contact) as string, team: c.team }),
        orders: s.orders.map(o => names ? { name: o.name, text: o.text } : { name: '', text: hideNames(o.text, o.name.split(/[\s(),-]+/), ask, contact) as string }) })) },
  });
}
