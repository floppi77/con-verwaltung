import { type ConRow, range, settingsOf } from '../../con';

/** Mahlzeiten, die eine Con anbietet, und bis bzw. ab wann sie zu Beginn und Ende der Con noch sinnvoll sind (Minuten ab Mitternacht). */
const LATEST_START: Record<string, number> = { fruehstueck: 10 * 60, mittag: 13 * 60 + 30, abend: 21 * 60 }, EARLIEST_END: Record<string, number> = { fruehstueck: 8 * 60, mittag: 12 * 60, abend: 18 * 60 };
const min = (t: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

/**
 * Essensplan der Con: Tag → angebotene Mahlzeiten. Solange nichts gespeichert ist, gelten alle Mahlzeiten – außer denen, die vor Beginn oder
 * nach Ende der Con lägen (Frühstück am Anreisetag um 14 Uhr). Steht dort schon eine Uhrzeit, zählt die Mahlzeit trotzdem.
 */
export function mealPlanOf(con: ConRow): Record<string, string[]> {
  const st = settingsOf(con) as unknown as { mealPlan?: Record<string, string[]> | null; essen?: Record<string, Record<string, string>> };
  if (st.mealPlan) return st.mealPlan;
  const from = min(con.start_time), to = min(con.end_time);
  return Object.fromEntries(range(con).days.map(({ date }) => [date, Object.keys(LATEST_START).filter(m => (st.essen?.[date]?.[m] || '').trim()
    || !((date === con.first_day && from !== null && from > LATEST_START[m]) || (date === con.last_day && to !== null && to < EARLIEST_END[m])))]));
}
