import type { Env } from './env';
import { ApiError } from './http';
import { type ConRow, type PersonRow, settingsOf } from './con';
import { NAME_MAX, nameKey, nickname as nickIn, personName } from './rules';

/**
 * Namen auf der Pinnwand – je Con einstellbar (Pinnwand › Personen & PINs):
 *  - „voll“ (Standard): Vor- und Nachname werden abgefragt, angezeigt wird „Anna Al.“ (bei Gleichstand „Anna Alb.“ …),
 *    ein Nickname steht freiwillig in Klammern dahinter.
 *  - „nick“: Es gibt nur Nicknamen – der Nickname ist der Name, Vor- und Nachname werden nicht abgefragt.
 */
export type NameMode = 'voll' | 'nick' | 'frei';
/** „frei“: frühere Regel (Name frei gewählt, max. 12 Zeichen) – nicht in der Verwaltung wählbar, nur für ältere Abläufe und Tests. */
export const nameModeOf = (c: ConRow): NameMode => { const m = settingsOf(c).nameMode as string | undefined; return m === 'nick' ? 'nick' : m === 'frei' ? 'frei' : 'voll'; };
export const FIRST_MAX = 20, LAST_MAX = 30, NICKNAME_NAME_MAX = 12;

const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };
const clean = (v: unknown) => String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
export const NEED_FULL = 'Bitte Vor- und Nachnamen eingeben – daraus wird der Name auf der Pinnwand (z. B. „Anna Al.“).';

/** Vorschlag für den Pinnwand-Namen (höchstens 12 Zeichen): „Vorname N.“, sonst der Vorname gekürzt. */
export function boardNameOf(first: string, last: string): string {
  const f = [...first.trim()], l = [...last.trim()];
  const full = f.join('') + (l.length ? ' ' + l[0] + '.' : '');
  return [...full].length <= NAME_MAX ? full : f.slice(0, NAME_MAX).join('');
}

/** Anzeigenamen in Reihenfolge: „Anna Al.“, „Anna Alb.“, … „Anna Albers“, „Anna Albers 2“ … */
export function nameCandidates(first: string, last: string): string[] {
  const f = first.trim().replace(/\s+/g, ' '), l = [...last.trim().replace(/\s+/g, ' ')], out: string[] = [];
  if (!l.length) out.push(f);
  else for (let n = 2; n <= Math.max(2, l.length); n++) out.push(f + ' ' + (n >= l.length ? l.join('') : l.slice(0, n).join('') + '.'));
  const full = l.length ? f + ' ' + l.join('') : f;
  for (let i = 2; i <= 50; i++) out.push(full + ' ' + i);
  return out;
}
/** Freier Anzeigename in dieser Con (gegen alle Personen, auch die mit PIN; die eigene Person zählt nicht). */
export async function freeDisplayName(env: Env, conId: string, first: string, last: string, exceptId = ''): Promise<string> {
  const taken = new Set((await env.DB.prepare('SELECT name_key FROM people WHERE con_id = ? AND id != ?').bind(conId, exceptId).all<{ name_key: string }>()).results.map(r => r.name_key));
  return nameCandidates(first, last).find(n => !taken.has(nameKey(n))) || first + ' ' + crypto.randomUUID().slice(0, 4);
}
/** Freier Name aus einem Nickname („Hobbit“, „Hobbit 2“ …) – für Konten in einer Con mit „nur Nicknamen“. */
export async function freeNickName(env: Env, conId: string, nick: string, exceptId = ''): Promise<string> {
  const taken = new Set((await env.DB.prepare('SELECT name_key FROM people WHERE con_id = ? AND id != ?').bind(conId, exceptId).all<{ name_key: string }>()).results.map(r => r.name_key));
  for (let i = 1; i <= 50; i++) { const n = i === 1 ? nick : nick + ' ' + i; if (!taken.has(nameKey(n))) return n; }
  return nick + ' ' + crypto.randomUUID().slice(0, 4);
}

export interface FullName { first: string; last: string }
/** Vor- und Nachname aus der Eingabe (firstName/lastName) – null, wenn keiner von beiden mitkommt. */
export function fullNameIn(b: Record<string, unknown>): FullName | null {
  if (b.firstName === undefined && b.lastName === undefined) return null;
  const first = clean(b.firstName), last = clean(b.lastName);
  if (!first || !last) fail(400, NEED_FULL, { needFull: true });
  if ([...first].length > FIRST_MAX) fail(400, 'Der Vorname darf höchstens ' + FIRST_MAX + ' Zeichen haben.');
  if ([...last].length > LAST_MAX) fail(400, 'Der Nachname darf höchstens ' + LAST_MAX + ' Zeichen haben.');
  if (!/[\p{L}\p{N}]/u.test(first) || !/[\p{L}\p{N}]/u.test(last)) fail(400, 'Vor- und Nachname brauchen mindestens einen Buchstaben.');
  return { first, last };
}
/** Pinnwand-Person mit genau diesem Vor- und Nachnamen (Groß/klein, Akzente egal). */
export async function findByFull(env: Env, conId: string, f: FullName): Promise<PersonRow | null> {
  const { results } = await env.DB.prepare("SELECT * FROM people WHERE con_id = ? AND first_name != '' AND last_name != ''").bind(conId).all<PersonRow>();
  const fk = nameKey(f.first), lk = nameKey(f.last);
  return results.find(p => nameKey(p.first_name || '') === fk && nameKey(p.last_name || '') === lk) || null;
}
/** Welcher Name auf der Pinnwand gehört zu diesem Vor- und Nachnamen? Vorhandene Person → ihr Name, sonst der nächste freie. */
export async function resolveFull(env: Env, con: ConRow, f: FullName) {
  const p = await findByFull(env, con.id, f);
  return { name: p ? p.name : await freeDisplayName(env, con.id, f.first, f.last), exists: !!p };
}
/** Name einer neuen Person je nach Modus: { name (angezeigt), first, last, nick (in Klammern) }. */
export async function newPersonName(env: Env, con: ConRow, b: Record<string, unknown>, freeMax = 12) {
  if (nameModeOf(con) === 'frei') return { name: personName(b.name, freeMax), first: '', last: '', nick: nickIn(b.nickname) };
  if (nameModeOf(con) === 'nick') {
    const name = personName(b.nickname !== undefined && clean(b.nickname) ? b.nickname : b.name, NICKNAME_NAME_MAX);
    return { name, first: '', last: '', nick: '' };
  }
  const f = fullNameIn(b) || fail(400, NEED_FULL, { needFull: true });
  return { name: await freeDisplayName(env, con.id, f!.first, f!.last), first: f!.first, last: f!.last, nick: nickIn(b.nickname) };
}
