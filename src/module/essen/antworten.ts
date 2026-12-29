import type { Env } from '../../env';
import type { ConRow } from '../../con';

/**
 * Antworten auf Rückfragen zum Essen (Pinnwand) und was sie für eine Mahlzeit bedeuten. Küche und „Mein Plan“ rechnen beide hiermit.
 * Art der Rückfrage: mit = Wer isst mit? (Ja zählt dazu, Nein zieht ab), statt = etwas anderes stattdessen (Ja zählt dort und nicht beim normalen Essen),
 * extra = zusätzlich (ändert keine Mahlzeit), '' = von vor der Einführung der Arten (Ja zählt dazu, Nein ändert nichts).
 */
export const POLL_KINDS = ['mit', 'statt', 'extra'] as const;
export type PollKind = '' | typeof POLL_KINDS[number];
export interface Answer { person_id: string; slot_id: string; poll_id: string; title: string; kind: PollKind; diets: string; day: string; meal: string; yes: number; at: number; diet: string }

/** Alle Zu- und Absagen auf eingeschaltete Rückfragen (personId: nur diese Person). */
export async function boardAnswers(env: Env, con: ConRow, personId = ''): Promise<Answer[]> {
  const part = (table: string, yes: number) => `SELECT c.person_id, c.slot_id, s.poll_id, m.title, m.kind, m.diets, s.day, s.meal, ${yes} AS yes, c.created_ms AS at, coalesce(e.diet, 'normal') AS diet
    FROM ${table} c JOIN meal_slots s ON s.id = c.slot_id JOIN meal_polls m ON m.id = s.poll_id LEFT JOIN meal_entries e ON e.poll_id = s.poll_id AND e.person_id = c.person_id
    WHERE m.con_id = ?1 AND m.active = 1 AND m.signup = 0${personId ? ' AND c.person_id = ?2' : ''}`;
  return (await env.DB.prepare(part('meal_choices', 1) + ' UNION ALL ' + part('meal_refusals', 0)).bind(...(personId ? [con.id, personId] : [con.id])).all<Answer>()).results;
}

export type Verdict = { how: 'in' | 'out' | 'instead'; a: Answer };
/** Was für jede Mahlzeit („Tag|Mahlzeit“) einer Person gilt: ihre neueste Antwort. mealsOf: Mahlzeiten, die eine Rückfrage betrifft („Ganzer Tag“ aufgelöst). */
export function verdicts(answers: Answer[], mealsOf: (x: { day: string; meal: string }) => readonly string[]): Map<string, Map<string, Verdict>> {
  const out = new Map<string, Map<string, Verdict>>();
  for (const a of answers) {
    if (a.kind === 'extra' || (!a.yes && a.kind !== 'mit')) continue; // ändert an der Mahlzeit nichts
    const how = a.kind === 'statt' ? 'instead' : a.yes ? 'in' : 'out';
    if (!out.has(a.person_id)) out.set(a.person_id, new Map());
    const mine = out.get(a.person_id)!;
    for (const m of mealsOf(a)) {
      const key = a.day + '|' + m, old = mine.get(key);
      if (!old || a.at > old.a.at || (a.at === old.a.at && a.poll_id > old.a.poll_id)) mine.set(key, { how, a });
    }
  }
  return out;
}

/** Zeitpunkte zu den Antworten der Anmeldung: nur neue oder geänderte Antworten bekommen den jetzigen. */
export function stampAnswers(next: Record<string, boolean>, old?: { meal_answers?: string; meal_answers_at?: string } | null, now = Date.now()): string {
  const was = JSON.parse(old?.meal_answers || '{}') as Record<string, boolean>, at = JSON.parse(old?.meal_answers_at || '{}') as Record<string, number>, out: Record<string, number> = {};
  for (const [id, yes] of Object.entries(next)) { if (was[id] !== yes) out[id] = now; else if (at[id]) out[id] = at[id]; }
  return JSON.stringify(out);
}
