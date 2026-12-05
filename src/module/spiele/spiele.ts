import type { Env } from '../../env';
import { modulesOf } from '../../modulkatalog';
import { ApiError, json, readBody } from '../../http';
import { sha256Hex } from '../../crypto';
import { type ConRow, type PersonRow, bump, logStmt, personOf, range, requireOrga, settingsOf } from '../../con';
import { line, multiline, nameKey, personName, nickname as nickInput } from '../../rules';
import { findPerson } from '../pinnwand/people';
import { findByFull, freeDisplayName, fullNameIn, nameModeOf } from '../../names';
import { logPromoted, waitIds, type TableRow } from '../pinnwand/tables';
import { cookInput, cookSettings, publicCooking } from '../selbstversorger/cooking';

const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };


/** Modul „Mitgebrachte Spiele“: wer bringt was mit, „Will ich spielen“. */
export async function broughtGames(_req: Request, env: Env, con: ConRow) {
  const { results: hot } = await env.DB.prepare('SELECT title_key, COUNT(*) AS n FROM game_interest WHERE con_id = ? GROUP BY title_key').bind(con.id).all<{ title_key: string; n: number }>();
  const { results } = await env.DB.prepare(
    `SELECT g.id, g.title, g.lendable, g.note, g.created_ms, p.id AS person_id, p.name, p.nickname FROM brought_games g JOIN people p ON p.id = g.person_id
     WHERE g.con_id = ? ORDER BY g.title_key, p.name_key`).bind(con.id).all<{ id: string; title: string; lendable: number; note: string; created_ms: number; person_id: string; name: string; nickname: string }>();
  return json({ games: results.map(g => ({ id: g.id, title: g.title, lendable: !!g.lendable, note: g.note, personId: g.person_id, name: g.name, nickname: g.nickname, createdMs: g.created_ms })),
    interest: Object.fromEntries(hot.map(h => [h.title_key, h.n])) });
}

/* Interesse an mitgebrachten Spielen: wer bestätigt angemeldet ist und bezahlt hat (kostenlos zählt als bezahlt).
   Hat die Con gar keine Anmeldungen (nutzt die Anmeldung nicht), dürfen alle, die auf der Pinnwand angemeldet sind.
   (Nicht am Schalter „Anmeldung ist offen“ festmachen – der geht nach Anmeldeschluss aus.) */
async function interestRight(env: Env, con: ConRow, personId: string): Promise<{ ok: boolean; why: string }> {
  const any = await env.DB.prepare('SELECT 1 AS ok FROM registrations WHERE con_id = ? LIMIT 1').bind(con.id).first();
  if (!any) return { ok: true, why: '' };
  const r = await env.DB.prepare(`SELECT g.status, (g.paid_ms IS NOT NULL OR COALESCE(g.amount_override, g.amount) = 0) AS paid
     FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.person_id = ? AND p.con_id = ?
     ORDER BY (g.status = 'confirmed') DESC, paid DESC LIMIT 1`).bind(personId, con.id).first<{ status: string; paid: number }>();
  if (!r) return { ok: false, why: 'Interesse zeigen können alle, die zur Con angemeldet sind und bezahlt haben. Verknüpfe dazu deine Anmeldung mit der Pinnwand: „Meine Anmeldung“ › „Auf die Pinnwand“.' };
  if (r.status !== 'confirmed') return { ok: false, why: 'Interesse zeigen geht, sobald deine Anmeldung bestätigt ist (nicht auf der Warteliste).' };
  if (!r.paid) return { ok: false, why: 'Interesse zeigen geht, sobald dein Beitrag bezahlt ist.' };
  return { ok: true, why: '' };
}
/** Eigener Stand: darf ich Interesse zeigen, und an welchen Spielen (Titel-Schlüssel)? */
export async function myGameInterest(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const right = await interestRight(env, con, p.id);
  const { results } = await env.DB.prepare('SELECT title_key FROM game_interest WHERE con_id = ? AND person_id = ?').bind(con.id, p.id).all<{ title_key: string }>();
  return json({ allowed: right.ok, why: right.why, keys: results.map(r => r.title_key) });
}
/** Interesse an einem Spiel zeigen oder zurücknehmen. */
export async function setGameInterest(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const b = await readBody(req);
  const key = nameKey(String(b.title ?? ''));
  if (!key) fail(400, 'Welches Spiel?');
  if (b.on !== false) {
    const right = await interestRight(env, con, p.id);
    if (!right.ok) fail(403, right.why);
    const g = await env.DB.prepare('SELECT 1 AS ok FROM brought_games WHERE con_id = ? AND title_key = ? LIMIT 1').bind(con.id, key).first();
    if (!g) fail(404, 'Dieses Spiel bringt niemand (mehr) mit.');
    await env.DB.batch([env.DB.prepare('INSERT OR IGNORE INTO game_interest (con_id, title_key, person_id, created_ms) VALUES (?, ?, ?, ?)').bind(con.id, key, p.id, Date.now()), bump(env, con.id)]);
  } else {
    await env.DB.batch([env.DB.prepare('DELETE FROM game_interest WHERE con_id = ? AND title_key = ? AND person_id = ?').bind(con.id, key, p.id), bump(env, con.id)]);
  }
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM game_interest WHERE con_id = ? AND title_key = ?').bind(con.id, key).first<{ n: number }>();
  return json({ ok: true, on: b.on !== false, count: n?.n || 0 });
}
/** Eintragen geht jederzeit (auch vor Con-Beginn); je Person höchstens 60 Spiele. */
export async function addBroughtGame(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const b = await readBody(req);
  const title = line(b.title, 100, 'den Namen des Spiels'), note = line(b.note, 120, 'eine Notiz', false);
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM brought_games WHERE con_id = ? AND person_id = ?').bind(con.id, p.id).first<{ n: number }>();
  if ((n?.n || 0) >= 60) fail(409, 'Du hast schon 60 Spiele eingetragen.');
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO brought_games (id, con_id, person_id, title, title_key, lendable, note, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(crypto.randomUUID(), con.id, p.id, title, nameKey(title), b.lendable === true ? 1 : 0, note, Date.now()),
      bump(env, con.id),
    ]);
  } catch (e) { if (/UNIQUE/i.test(String((e as Error)?.message))) fail(409, '„' + title + '“ hast du schon eingetragen.'); throw e; }
  return json({ ok: true }, 201);
}
async function ownGame(req: Request, env: Env, con: ConRow, id: string) {
  const g = await env.DB.prepare('SELECT * FROM brought_games WHERE id = ? AND con_id = ?').bind(id, con.id).first<{ id: string; person_id: string }>();
  if (!g) fail(404, 'Diesen Eintrag gibt es nicht mehr.');
  const p = await personOf(req, env, con, false);
  if (p?.id !== g!.person_id) await requireOrga(req, env, con);
  return g!;
}
export async function updateBroughtGame(req: Request, env: Env, con: ConRow, id: string) {
  const g = await ownGame(req, env, con, id), b = await readBody(req);
  const title = line(b.title, 100, 'den Namen des Spiels'), note = line(b.note, 120, 'eine Notiz', false);
  try {
    await env.DB.batch([env.DB.prepare('UPDATE brought_games SET title = ?, title_key = ?, lendable = ?, note = ? WHERE id = ?').bind(title, nameKey(title), b.lendable === true ? 1 : 0, note, g.id), bump(env, con.id)]);
  } catch (e) { if (/UNIQUE/i.test(String((e as Error)?.message))) fail(409, '„' + title + '“ hast du schon eingetragen.'); throw e; }
  return json({ ok: true });
}
export async function deleteBroughtGame(req: Request, env: Env, con: ConRow, id: string) {
  const g = await ownGame(req, env, con, id);
  await env.DB.batch([env.DB.prepare('DELETE FROM brought_games WHERE id = ?').bind(g.id), bump(env, con.id)]);
  return json({ ok: true });
}

/* ================= Orga: Personen umbenennen, PIN entfernen, löschen ================= */
