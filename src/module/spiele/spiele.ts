import type { Env } from '../../env';
import { modulesOf, paidOkSql } from '../../modulkatalog';
import { ApiError, json, readBody } from '../../http';
import { onceId } from '../../folge';
import { sha256Hex } from '../../crypto';
import { type ConRow, type PersonRow, bump, logStmt, personOf, range, requireOrga, settingsOf } from '../../con';
import { gameKey, line, multiline, personName, nickname as nickInput } from '../../rules';
import { findPerson } from '../pinnwand/people';
import { findByFull, freeDisplayName, fullNameIn, nameModeOf } from '../../names';
import { logPromoted, waitIds, type TableRow } from '../pinnwand/tables';
import { cookInput, cookSettings, publicCooking } from '../selbstversorger/cooking';
import { pushTo } from '../pinnwand/push';
import { defaultLang, tf } from '../../i18n/i18n';

const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };


/** Modul „Mitgebrachte Spiele“: wer bringt was mit, „Will ich spielen“. */
export async function broughtGames(_req: Request, env: Env, con: ConRow) {
  // Wunschspiele (eigenes Modul): nur solche, die noch niemand mitbringt
  const wishes = !modulesOf(con).wunschspiele ? [] : (await env.DB.prepare(
    `SELECT w.title, w.title_key, w.created_ms, p.id AS person_id, p.name, p.nickname FROM game_wishes w JOIN people p ON p.id = w.person_id
     WHERE w.con_id = ? AND NOT EXISTS (SELECT 1 FROM brought_games g WHERE g.con_id = w.con_id AND g.title_key = w.title_key) ORDER BY w.created_ms`)
    .bind(con.id).all<{ title: string; title_key: string; created_ms: number; person_id: string; name: string; nickname: string }>()).results
    .map(w => ({ title: w.title, key: w.title_key, personId: w.person_id, name: w.name, nickname: w.nickname, createdMs: w.created_ms }));
  const { results: hot } = await env.DB.prepare('SELECT title_key, COUNT(*) AS n FROM game_interest WHERE con_id = ? GROUP BY title_key').bind(con.id).all<{ title_key: string; n: number }>();
  const { results } = await env.DB.prepare(
    `SELECT g.id, g.title, g.title_key, g.lendable, g.note, g.created_ms, p.id AS person_id, p.name, p.nickname FROM brought_games g JOIN people p ON p.id = g.person_id
     WHERE g.con_id = ? ORDER BY g.title_key, p.name_key`).bind(con.id).all<{ id: string; title: string; title_key: string; lendable: number; note: string; created_ms: number; person_id: string; name: string; nickname: string }>();
  return json({ games: results.map(g => ({ id: g.id, title: g.title, key: g.title_key, lendable: !!g.lendable, note: g.note, personId: g.person_id, name: g.name, nickname: g.nickname, createdMs: g.created_ms })),
    interest: Object.fromEntries(hot.map(h => [h.title_key, h.n])), wishes });
}

/* Interesse an mitgebrachten Spielen: wer bestätigt angemeldet ist und bezahlt hat (kostenlos zählt als bezahlt).
   Hat die Con gar keine Anmeldungen (nutzt die Anmeldung nicht), dürfen alle, die auf der Pinnwand angemeldet sind.
   (Nicht am Schalter „Anmeldung ist offen“ festmachen – der geht nach Anmeldeschluss aus.) */
async function interestRight(env: Env, con: ConRow, personId: string): Promise<{ ok: boolean; why: string }> {
  const any = await env.DB.prepare('SELECT 1 AS ok FROM registrations WHERE con_id = ? LIMIT 1').bind(con.id).first();
  if (!any) return { ok: true, why: '' };
  const r = await env.DB.prepare(`SELECT g.status, ${paidOkSql('g.')} AS paid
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
  const key = gameKey(String(b.title ?? ''));
  if (!key) fail(400, 'Welches Spiel?');
  if (b.on !== false) {
    const right = await interestRight(env, con, p.id);
    if (!right.ok) fail(403, right.why);
    const g = await env.DB.prepare(`SELECT 1 AS ok FROM brought_games WHERE con_id = ?1 AND title_key = ?2
      UNION ALL SELECT 1 FROM game_wishes WHERE con_id = ?1 AND title_key = ?2 LIMIT 1`).bind(con.id, key).first();
    if (!g) fail(404, 'Dieses Spiel bringt niemand (mehr) mit.');
    await env.DB.batch([env.DB.prepare('INSERT OR IGNORE INTO game_interest (con_id, title_key, person_id, created_ms) VALUES (?, ?, ?, ?)').bind(con.id, key, p.id, Date.now()), bump(env, con.id)]);
  } else {
    await env.DB.batch([env.DB.prepare('DELETE FROM game_interest WHERE con_id = ? AND title_key = ? AND person_id = ?').bind(con.id, key, p.id), bump(env, con.id)]);
  }
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM game_interest WHERE con_id = ? AND title_key = ?').bind(con.id, key).first<{ n: number }>();
  return json({ ok: true, on: b.on !== false, count: n?.n || 0 });
}
/** Stern (Favorit) an einem Spielnamen, z. B. auf der Tischkarte: Bringt jemand das Spiel mit (oder ist es schon gewünscht),
 *  zählt der Stern als „Will ich spielen“; sonst legt er ein neues Wunschspiel an (nur mit Modul „Wunschspiele“).
 *  Stern weg: Interesse zurück; ein eigener Wunsch ohne weitere Stimmen fällt dabei mit weg. */
export async function setFavorite(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const b = await readBody(req), title = line(b.title, 100, 'den Namen des Spiels'), key = gameKey(title);
  const on = b.on !== false, now = Date.now();
  if (!on) {
    const stmts = [env.DB.prepare('DELETE FROM game_interest WHERE con_id = ? AND title_key = ? AND person_id = ?').bind(con.id, key, p.id)];
    const w = await env.DB.prepare('SELECT person_id FROM game_wishes WHERE con_id = ? AND title_key = ?').bind(con.id, key).first<{ person_id: string }>();
    if (w?.person_id === p.id) {
      const others = await env.DB.prepare('SELECT 1 AS ok FROM game_interest WHERE con_id = ? AND title_key = ? AND person_id != ? LIMIT 1').bind(con.id, key, p.id).first();
      if (!others) stmts.push(env.DB.prepare('DELETE FROM game_wishes WHERE con_id = ? AND title_key = ?').bind(con.id, key));
    }
    await env.DB.batch([...stmts, bump(env, con.id)]);
    return json({ ok: true, on: false });
  }
  const right = await interestRight(env, con, p.id);
  if (!right.ok) fail(403, right.why);
  const known = await env.DB.prepare(`SELECT 1 AS ok FROM brought_games WHERE con_id = ?1 AND title_key = ?2
      UNION ALL SELECT 1 FROM game_wishes WHERE con_id = ?1 AND title_key = ?2 LIMIT 1`).bind(con.id, key).first();
  const stmts = [env.DB.prepare('INSERT OR IGNORE INTO game_interest (con_id, title_key, person_id, created_ms) VALUES (?, ?, ?, ?)').bind(con.id, key, p.id, now), bump(env, con.id)];
  let wished = false;
  if (!known) {
    if (!modulesOf(con).wunschspiele) fail(404, 'Dieses Spiel bringt niemand mit – merken geht nur bei mitgebrachten Spielen.');
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM game_wishes WHERE con_id = ? AND person_id = ?').bind(con.id, p.id).first<{ n: number }>();
    if ((n?.n || 0) >= 30) fail(409, 'Du hast dir schon 30 Spiele gewünscht.');
    stmts.unshift(env.DB.prepare('INSERT OR IGNORE INTO game_wishes (con_id, title_key, title, person_id, created_ms) VALUES (?, ?, ?, ?, ?)').bind(con.id, key, title, p.id, now));
    wished = true;
  }
  await env.DB.batch(stmts);
  return json({ ok: true, on: true, wished });
}
/** Eintragen geht jederzeit (auch vor Con-Beginn); je Person höchstens 60 Spiele. */
export async function addBroughtGame(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const b = await readBody(req);
  const title = line(b.title, 100, 'den Namen des Spiels'), note = line(b.note, 120, 'eine Notiz', false);
  const id = await onceId(b.once, con.id, p.id, 'spiel'); // derselbe Vorgang noch einmal: nichts doppelt, kein Fehler
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM brought_games WHERE con_id = ? AND person_id = ? AND id != ?').bind(con.id, p.id, id).first<{ n: number }>();
  if ((n?.n || 0) >= 60) fail(409, 'Du hast schon 60 Spiele eingetragen.');
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO brought_games (id, con_id, person_id, title, title_key, lendable, note, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, con.id, p.id, title, gameKey(title), b.lendable === true ? 1 : 0, note, Date.now()),
      bump(env, con.id),
    ]);
  } catch (e) {
    if (!/UNIQUE/i.test(String((e as Error)?.message))) throw e;
    if (!b.once || !(await env.DB.prepare('SELECT 1 AS ok FROM brought_games WHERE id = ? AND con_id = ? AND person_id = ?').bind(id, con.id, p.id).first())) fail(409, '„' + title + '“ hast du schon eingetragen.');
  }
  await wishFulfilled(env, con, gameKey(title), title, p).catch(e => console.error('Wunsch erfüllt', e)); // i18n-ok: Konsole; eingetragen ist das Spiel schon
  return json({ ok: true }, 201);
}

/* ---------- Wunschspiele (Modul „wunschspiele“) ---------- */
/** Jemand bringt ein gewünschtes Spiel mit: Wunsch fällt weg (die Stimmen bleiben als „Will ich spielen“), die Wünschenden bekommen Bescheid. */
async function wishFulfilled(env: Env, con: ConRow, key: string, title: string, by: PersonRow) {
  const w = await env.DB.prepare('SELECT person_id FROM game_wishes WHERE con_id = ? AND title_key = ?').bind(con.id, key).first<{ person_id: string }>();
  if (!w) return;
  const { results } = await env.DB.prepare('SELECT person_id FROM game_interest WHERE con_id = ? AND title_key = ?').bind(con.id, key).all<{ person_id: string }>();
  await env.DB.prepare('DELETE FROM game_wishes WHERE con_id = ? AND title_key = ?').bind(con.id, key).run();
  const ids = [...new Set([w.person_id, ...results.map(r => r.person_id)])].filter(id => id !== by.id);
  const origin = env.ORIGIN || '', L = await defaultLang(env), job = pushTo(env, ids, {
    title: tf('Wunschspiel kommt mit! 🎲', L), body: tf('„{*}“ bringt {*} mit.', L, title, by.name), url: origin + '/c/' + con.slug + '#spiele', tag: 'wunsch-' + key }, origin);
  if (env.CTX) env.CTX.waitUntil(job); else await job;
}
/** Spiel wünschen (gleiche Hürde wie „Will ich spielen“); der Wünschende stimmt selbst mit. Je Person höchstens 30 Wünsche. */
export async function addWish(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const b = await readBody(req), title = line(b.title, 100, 'den Namen des Spiels'), key = gameKey(title);
  const right = await interestRight(env, con, p.id);
  if (!right.ok) fail(403, right.why.replace('Interesse zeigen', 'Spiele wünschen'));
  if (await env.DB.prepare('SELECT 1 AS ok FROM brought_games WHERE con_id = ? AND title_key = ? LIMIT 1').bind(con.id, key).first())
    fail(409, '„' + title + '“ bringt schon jemand mit – tippe dort auf „Will ich spielen“.');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM game_wishes WHERE con_id = ? AND person_id = ?').bind(con.id, p.id).first<{ n: number }>();
  if ((n?.n || 0) >= 30) fail(409, 'Du hast dir schon 30 Spiele gewünscht.');
  const now = Date.now();
  await env.DB.batch([
    // gibt es den Wunsch schon (von jemand anderem), zählt er einfach als Stimme
    env.DB.prepare('INSERT OR IGNORE INTO game_wishes (con_id, title_key, title, person_id, created_ms) VALUES (?, ?, ?, ?, ?)').bind(con.id, key, title, p.id, now),
    env.DB.prepare('INSERT OR IGNORE INTO game_interest (con_id, title_key, person_id, created_ms) VALUES (?, ?, ?, ?)').bind(con.id, key, p.id, now),
    bump(env, con.id),
  ]);
  return json({ ok: true }, 201);
}
/** Wunsch zurückziehen: wer ihn eingetragen hat (oder die Orga). Die Stimmen dazu fallen mit weg. */
export async function deleteWish(req: Request, env: Env, con: ConRow) {
  const key = gameKey(String((await readBody(req)).title ?? ''));
  const w = await env.DB.prepare('SELECT person_id FROM game_wishes WHERE con_id = ? AND title_key = ?').bind(con.id, key).first<{ person_id: string }>();
  if (!w) fail(404, 'Diesen Wunsch gibt es nicht mehr.');
  const p = await personOf(req, env, con, false);
  if (p?.id !== w!.person_id) await requireOrga(req, env, con);
  const stmts = [env.DB.prepare('DELETE FROM game_wishes WHERE con_id = ? AND title_key = ?').bind(con.id, key)];
  if (!(await env.DB.prepare('SELECT 1 AS ok FROM brought_games WHERE con_id = ? AND title_key = ? LIMIT 1').bind(con.id, key).first()))
    stmts.push(env.DB.prepare('DELETE FROM game_interest WHERE con_id = ? AND title_key = ?').bind(con.id, key));
  await env.DB.batch([...stmts, bump(env, con.id)]);
  return json({ ok: true });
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
    await env.DB.batch([env.DB.prepare('UPDATE brought_games SET title = ?, title_key = ?, lendable = ?, note = ? WHERE id = ?').bind(title, gameKey(title), b.lendable === true ? 1 : 0, note, g.id), bump(env, con.id)]);
  } catch (e) { if (/UNIQUE/i.test(String((e as Error)?.message))) fail(409, '„' + title + '“ hast du schon eingetragen.'); throw e; }
  return json({ ok: true });
}
export async function deleteBroughtGame(req: Request, env: Env, con: ConRow, id: string) {
  const g = await ownGame(req, env, con, id);
  await env.DB.batch([env.DB.prepare('DELETE FROM brought_games WHERE id = ?').bind(g.id), bump(env, con.id)]);
  return json({ ok: true });
}

/* ================= Orga: Personen umbenennen, PIN entfernen, löschen ================= */
