import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { randomToken, sha256Hex } from '../../crypto';
import { attempt, giveBack, checkLock, clearFails, clearPrefixStmt, clientIp, dropResets } from '../../lock';
import { type ConRow, type PersonRow, CLOSED_PIN_MSG, boardClosed, bump, logStmt, needBoard, orgaOf, personOf, reauthLive, requireOrga } from '../../con';
import { nameKey, nickname, pinDigits, pinHash, strongPin } from '../../rules';
import { findByFull, fullNameIn, nameCandidates, nameModeOf, newPersonName, resolveFull } from '../../names';
import { touchAccount } from '../konten/aktiv';


const PIN_FAILS = 5, PIN_LOCK_MS = 15 * 60e3;          // je Name + Gerät/IP
const PIN_DAY_FAILS = 30, PIN_DAY_LOCK_MS = 24 * 3600e3; // je Name insgesamt (Schutz gegen verteiltes Raten)

export const publicPerson = (p: PersonRow) => ({ id: p.id, name: p.name, nickname: p.nickname, firstName: p.first_name || '', lastName: p.last_name || '', hasPin: !!p.pin_hash, hasEmail: !!p.email, account: !!p.account_id && p.account_id !== '-' });

async function newPersonSession(env: Env, con: ConRow, personId: string) {
  const token = randomToken(), now = Date.now();
  return { token, stmt: env.DB.prepare('INSERT INTO person_sessions (token_hash, person_id, con_id, created_ms, last_ms) VALUES (?, ?, ?, ?, ?)').bind(await sha256Hex(token), personId, con.id, now, now) };
}
/** Sperren nach falschen PINs für einen Namen aufheben (Anweisungen für env.DB.batch). */
export const clearPinLocks = (env: Env, conId: string, key: string) =>
  [env.DB.prepare('DELETE FROM lockouts WHERE key = ?').bind('pinday:' + conId + ':' + key), clearPrefixStmt(env, 'pin:' + conId + ':' + key + ':')];
/** Meldet sich diese Person nur mit Benutzername und Passwort an? (Konto ohne PIN, Konto mit Passwort oder Zugang beendet) */
async function accountOnly(env: Env, p: PersonRow) {
  if (!p.account_id) return false;
  if (!p.pin_hash || p.account_id === '-') return true;
  return !!(await env.DB.prepare("SELECT pw_hash != '' AS pw FROM accounts WHERE id = ?").bind(p.account_id).first<{ pw: number }>())?.pw;
}
export const findPerson = (env: Env, con: ConRow, name: string) =>
  env.DB.prepare('SELECT * FROM people WHERE con_id = ? AND name_key = ?').bind(con.id, nameKey(name)).first<PersonRow>();

/**
 * Anmelden oder neu eintragen mit Name + PIN (je Con).
 *  - Name neu: Person anlegen (Name ≤ 12, Nickname ≤ 8, sichere PIN).
 *  - Name mit PIN: PIN prüfen (Sperren je Name+IP und je Name am Tag).
 *  - Name ohne PIN (von Gastgeber/Orga „ohne Handy“ eingetragen): Rückfrage; mit claim=true PIN festlegen und übernehmen.
 */
export async function identify(req: Request, env: Env, con: ConRow) {
  return json(await identifyCore(req, env, con, await readBody(req)));
}
/** Kern von „identify“ – auch für den Pinnwand-Zugang aus der Anmeldung (gleiche Regeln und Sperren). */
export async function identifyCore(req: Request, env: Env, con: ConRow, b: Record<string, unknown>) {
  // Vor- und Nachname (Standard) bzw. Nickname („nur Nicknamen“); ein schon bekannter Pinnwand-Name geht immer
  const nickOnly = nameModeOf(con) === 'nick', full = nickOnly || nameModeOf(con) === 'frei' ? null : fullNameIn(b);
  let raw = String(b.name ?? '').trim();
  if (!raw && nickOnly) raw = String(b.nickname ?? '').trim();
  const byFull = full ? await findByFull(env, con.id, full) : null;
  if (byFull) raw = byFull.name; else if (full && !raw) raw = (await resolveFull(env, con, full)).name;
  if (!raw) throw new ApiError(400, nickOnly ? 'Bitte deinen Nickname eingeben.' : 'Bitte Vor- und Nachnamen eingeben.');
  const key = nameKey(raw), ipKey = 'pin:' + con.id + ':' + key + ':' + clientIp(req), dayKey = 'pinday:' + con.id + ':' + key;
  const existing = byFull || await findPerson(env, con, raw), closed = await boardClosed(env, con);
  const dayMsg = closed || !existing ? 'Für diesen Namen gab es heute zu viele falsche PINs. Bitte die Orga fragen.' : 'Für „' + existing.name + '“ gab es heute zu viele falsche PINs. Bitte die Orga fragen.';
  // vor dem Prüfen zählen: gleichzeitige Versuche dürfen die Sperren nicht umgehen (erst je Gerät, dann je Name am Tag)
  const tryPin = async () => {
    await checkLock(env, dayKey, dayMsg);
    const pin = pinDigits(b.pin), left = await attempt(env, ipKey, PIN_FAILS, PIN_LOCK_MS);
    await attempt(env, dayKey, PIN_DAY_FAILS, PIN_DAY_LOCK_MS, dayMsg);
    return { pin, left };
  };
  // Geschlossene Pinnwand: niemand trägt sich selbst neu ein oder übernimmt Einträge (Konto oder Orga). Die Antwort ist immer dieselbe,
  // egal ob es den Namen gibt – sonst ließe sich ohne Anmeldung abfragen, wer dabei ist.
  if (closed && !(existing?.pin_hash && !(await accountOnly(env, existing)))) {
    needBoard(con);
    await pinHash((await tryPin()).pin, 'niemand'); // gleich viel Arbeit wie bei falscher PIN
    throw new ApiError(403, CLOSED_PIN_MSG, { closed: true });
  }
  // Personen mit Konto: nie per „Bist du das?“ übernehmbar; mit Passwort nur noch per Benutzername (PIN geht weiter, bis das Passwort festgelegt ist)
  if (existing && await accountOnly(env, existing)) {
    throw new ApiError(409, existing.account_id === '-' ? '„' + existing.name + '“ ist vergeben. Bitte einen anderen, eindeutigen Namen wählen.'
      : '„' + existing.name + '“ hat ein Konto. Bist du das? Dann unten unter „Anmelden & Benachrichtigungen“ anmelden, dort kommt auch ein neuer Anmelde-Link per Mail. Bist du jemand anderes? Dann bitte einen eindeutigen Namen wählen.', { accountName: existing.name });
  }

  if (existing?.pin_hash) {
    const { pin, left } = await tryPin();
    if ((await pinHash(pin, existing.pin_salt!)) !== existing.pin_hash) {
      if (closed) throw new ApiError(403, CLOSED_PIN_MSG, { closed: true });
      throw new ApiError(403, 'Der Name „' + existing.name + '“ ist schon vergeben und die PIN stimmt nicht.' +
        (left ? ' Noch ' + left + (left === 1 ? ' Versuch.' : ' Versuche.') : ' Jetzt 15 Minuten gesperrt.') +
        ' Bist du jemand anderes? Dann bitte einen eindeutigen Namen wählen, z. B. „' + existing.name.slice(0, 9) + ' P.“.', { pinWrong: true });
    }
    await clearFails(env, ipKey); await giveBack(env, dayKey, PIN_DAY_FAILS);
    const s = await newPersonSession(env, con, existing.id);
    await s.stmt.run();
    return { token: s.token, person: publicPerson(existing), created: false };
  }

  needBoard(con);
  if (existing && !existing.pin_hash) {
    if (b.claim !== true) throw new ApiError(409, '„' + existing.name + '“ wurde ohne Handy eingetragen. Bist du das? Dann lege jetzt deine PIN fest und übernimm die Einträge.', { claimName: existing.name });
    const pin = strongPin(b.pin), salt = randomToken(12), s = await newPersonSession(env, con, existing.id);
    const nick = b.nickname === undefined ? existing.nickname : nickname(b.nickname);
    await env.DB.batch([
      env.DB.prepare('UPDATE people SET pin_hash = ?, pin_salt = ?, nickname = ? WHERE id = ? AND pin_hash IS NULL').bind(await pinHash(pin, salt), salt, nick, existing.id),
      s.stmt, logStmt(env, { con: con.id, action: 'uebernommen', person: existing.name, actor: existing.name }), bump(env, con.id),
    ]);
    return { token: s.token, person: { ...publicPerson(existing), nickname: nick, hasPin: true }, created: false, claimed: true };
  }

  // Neu: Name nach dem Schema der Con („Anna Al.“ aus Vor- und Nachname, sonst der Nickname)
  const n = await newPersonName(env, con, nickOnly ? { ...b, name: raw } : b), pin = strongPin(b.pin), salt = randomToken(12), id = crypto.randomUUID();
  const s = await newPersonSession(env, con, id);
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO people (id, con_id, name, name_key, nickname, pin_hash, pin_salt, created_ms, first_name, last_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, con.id, n.name, nameKey(n.name), n.nick, await pinHash(pin, salt), salt, Date.now(), n.first, n.last),
      s.stmt,
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String((e as Error)?.message))) throw new ApiError(409, 'Den Namen „' + n.name + '“ hat gerade jemand anderes bekommen. Bitte noch einmal versuchen.');
    throw e;
  }
  return { token: s.token, person: { id, name: n.name, nickname: n.nick, firstName: n.first, lastName: n.last, hasPin: true, hasEmail: false, account: false }, created: true };
}
/** Neue Anmeldung auf diesem Gerät für eine bekannte Person (Pinnwand-Zugang aus „Meine Anmeldung“). */
export async function sessionFor(env: Env, con: ConRow, p: PersonRow) {
  const s = await newPersonSession(env, con, p.id);
  await s.stmt.run();
  return { token: s.token, person: publicPerson(p) };
}

/** Welche der gespeicherten Tokens gelten noch? (Ein Gerät kann mehrere Personen halten.) */
export async function me(req: Request, env: Env, con: ConRow) {
  const b = await readBody(req);
  const tokens = Array.isArray(b.tokens) ? b.tokens.slice(0, 10).map(String) : [];
  const out: { index: number; person: ReturnType<typeof publicPerson> }[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const h = await sha256Hex(tokens[i]);
    const p = await env.DB.prepare('SELECT p.* FROM person_sessions s JOIN people p ON p.id = s.person_id WHERE s.token_hash = ? AND s.con_id = ?').bind(h, con.id).first<PersonRow>();
    if (p) { out.push({ index: i, person: publicPerson(p) }); await touchAccount(env, p.account_id); } // Pinnwand geöffnet = Konto aktiv
  }
  return json({ people: out });
}

export async function updateMe(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const b = await readBody(req);
  const nick = nickname(b.nickname);
  await env.DB.batch([env.DB.prepare('UPDATE people SET nickname = ? WHERE id = ?').bind(nick, p.id), bump(env, con.id)]);
  return json({ person: { ...publicPerson(p), nickname: nick } });
}

/** PIN ändern: alle anderen Anmeldungen dieser Person enden (diese bleibt). */
export async function changePin(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const b = await readBody(req);
  const pin = strongPin(b.pin), salt = randomToken(12);
  await env.DB.batch([
    env.DB.prepare('UPDATE people SET pin_hash = ?, pin_salt = ? WHERE id = ?').bind(await pinHash(pin, salt), salt, p.id),
    env.DB.prepare('DELETE FROM person_sessions WHERE person_id = ? AND token_hash != ?').bind(p.id, p.tokenHash), dropResets(env, p.id),
    logStmt(env, { con: con.id, action: 'pin-geaendert', person: p.name, actor: p.name }),
  ]);
  await reauthLive(env, [con.id]); // andere Geräte sind abgemeldet: offene Live-Verbindungen neu prüfen
  return json({ ok: true });
}

export async function logoutPerson(req: Request, env: Env, con: ConRow) {
  const p = await personOf(req, env, con, false);
  if (p) await env.DB.prepare('DELETE FROM person_sessions WHERE token_hash = ?').bind(p.tokenHash).run();
  return json({ ok: true });
}

/** Personen dieser Con zum Auswählen (Mitspieler eintragen) – nur für Angemeldete und die Orga. */
export async function peopleList(req: Request, env: Env, con: ConRow) {
  const p = await personOf(req, env, con, false);
  if (!p && !(await orgaOf(req, env, con)).orga) throw new ApiError(401, 'Bitte zuerst anmelden.');
  const { results } = await env.DB.prepare("SELECT id, name, nickname FROM people WHERE con_id = ? AND (account_id IS NULL OR account_id != '-') ORDER BY name_key LIMIT 2000").bind(con.id).all<{ id: string; name: string; nickname: string }>();
  return json({ people: results, closed: await boardClosed(env, con), nameMode: nameModeOf(con) });
}
/** Welcher Pinnwand-Name gehört zu Vor- und Nachnamen? („Anna Albers“ → „Anna Al.“; gibt es den schon für jemand anderen: „Anna Alb.“) */
export async function resolveName(req: Request, env: Env, con: ConRow) {
  const f = fullNameIn(await readBody(req));
  if (!f) throw new ApiError(400, 'Bitte Vor- und Nachnamen eingeben.', { needFull: true });
  // Geschlossene Pinnwand, niemand angemeldet: nur die Schreibweise, ohne nachzusehen – sonst ließe sich abfragen, wer dabei ist
  if (await boardClosed(env, con) && !(await personOf(req, env, con, false)) && !(await orgaOf(req, env, con)).orga) return json({ name: nameCandidates(f.first, f.last)[0] });
  return json(await resolveFull(env, con, f));
}

/* ---------- Orga ---------- */
/** Orga legt eine Person an (Helfer, Gäste ohne Anmeldung) – mit PIN, die sie der Person sagt. */
export async function orgaCreatePerson(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  needBoard(con);
  const b = await readBody(req);
  const nickOnly = nameModeOf(con) === 'nick', full = nickOnly || nameModeOf(con) === 'frei' ? null : fullNameIn(b);
  if (full && await findByFull(env, con.id, full)) throw new ApiError(409, full.first + ' ' + full.last + ' gibt es auf dieser Pinnwand schon.');
  if (nickOnly && await findPerson(env, con, String(b.nickname ?? b.name ?? ''))) throw new ApiError(409, 'Den Nickname „' + String(b.nickname ?? b.name).trim() + '“ gibt es schon. Bitte einen anderen wählen.');
  if (nameModeOf(con) === 'frei' && await findPerson(env, con, String(b.name ?? ''))) throw new ApiError(409, 'Den Namen „' + String(b.name).trim() + '“ gibt es schon. Bitte eindeutig wählen, z. B. „' + String(b.name).trim() + ' H.“.');
  const n = await newPersonName(env, con, b, 30), pin = strongPin(b.pin), salt = randomToken(12), id = crypto.randomUUID();
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO people (id, con_id, name, name_key, nickname, pin_hash, pin_salt, created_ms, first_name, last_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, con.id, n.name, nameKey(n.name), n.nick, await pinHash(pin, salt), salt, Date.now(), n.first, n.last),
      logStmt(env, { con: con.id, action: 'angelegt', person: n.name, actor: 'Orga' }), bump(env, con.id),
    ]);
  } catch (e) { if (/UNIQUE/i.test(String((e as Error)?.message))) throw new ApiError(409, 'Den Namen „' + n.name + '“ gibt es schon. Bitte noch einmal versuchen.'); throw e; }
  return json({ ok: true, person: { id, name: n.name, nickname: n.nick, firstName: n.first, lastName: n.last } }, 201);
}
/** Personenliste der Verwaltung. Tische, Plätze und Anmeldungen der Con je einmal lesen und hier zuordnen – je Person gezählt läse die Datenbank jedes Mal alle Tische (Tagesgrenze). */
export async function orgaPeople(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const [people, seats, hosts, regs] = await env.DB.batch<any>([
    env.DB.prepare('SELECT * FROM people WHERE con_id = ? ORDER BY name_key').bind(con.id),
    env.DB.prepare("SELECT s.person_id AS id, SUM(s.kind = 'player') AS games, SUM(s.kind = 'wait') AS waiting FROM game_tables t JOIN seats s ON s.table_id = t.id WHERE t.con_id = ? AND t.status != 'deleted' GROUP BY s.person_id").bind(con.id),
    env.DB.prepare("SELECT host_id AS id, COUNT(*) AS n FROM game_tables WHERE con_id = ? AND status != 'deleted' GROUP BY host_id").bind(con.id),
    // storniert: nur, wenn keine andere Anmeldung dieser Person mehr gilt
    env.DB.prepare(`SELECT r.person_id AS id FROM registrants r JOIN registrations g ON g.id = r.registration_id WHERE r.con_id = ? AND r.person_id IS NOT NULL
      GROUP BY r.person_id HAVING MAX(g.status = 'cancelled') = 1 AND MAX(g.status NOT IN ('cancelled', 'purged')) = 0`).bind(con.id),
  ]);
  const by = <T extends { id: string }>(l: T[]) => new Map(l.map(x => [x.id, x]));
  const seat = by(seats.results as { id: string; games: number; waiting: number }[]), host = by(hosts.results as { id: string; n: number }[]), gone = new Set(regs.results.map((x: { id: string }) => x.id));
  return json({ people: (people.results as PersonRow[]).map(p => ({ ...publicPerson(p), games: seat.get(p.id)?.games || 0, waiting: seat.get(p.id)?.waiting || 0, hosting: host.get(p.id)?.n || 0, ...(gone.has(p.id) ? { cancelled: true } : {}) })) });
}

/** Orga setzt eine neue PIN; alle Anmeldungen der Person enden, Sperren werden aufgehoben. */
export async function orgaSetPin(req: Request, env: Env, con: ConRow, personId: string) {
  await requireOrga(req, env, con);
  const b = await readBody(req);
  const pin = strongPin(b.pin), salt = randomToken(12);
  const p = await env.DB.prepare('SELECT * FROM people WHERE id = ? AND con_id = ?').bind(personId, con.id).first<PersonRow>();
  if (!p) throw new ApiError(404, 'Diese Person gibt es nicht.');
  await env.DB.batch([
    env.DB.prepare('UPDATE people SET pin_hash = ?, pin_salt = ? WHERE id = ?').bind(await pinHash(pin, salt), salt, p.id),
    env.DB.prepare('DELETE FROM person_sessions WHERE person_id = ?').bind(p.id), dropResets(env, p.id),
    ...clearPinLocks(env, con.id, p.name_key),
    logStmt(env, { con: con.id, action: 'pin-zurueckgesetzt', person: p.name, actor: 'Orga' }),
    bump(env, con.id),
  ]);
  await reauthLive(env, [con.id]); // alte Geräte sind abgemeldet: offene Live-Verbindungen neu prüfen
  return json({ ok: true, name: p.name });
}
