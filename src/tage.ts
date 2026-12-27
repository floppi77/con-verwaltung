/** Tage lesbar aufzählen: ab drei aufeinanderfolgenden Tagen „erster – letzter“ statt jeden einzeln (lange Cons). */
const next = (d: string) => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
export function daysText(days: string[], show: (d: string) => string): string {
  const runs: string[][] = [];
  for (const d of [...days].sort()) { const r = runs[runs.length - 1]; if (r && next(r[r.length - 1]) === d) r.push(d); else runs.push([d]); }
  return runs.flatMap(r => r.length > 2 ? [show(r[0]) + ' – ' + show(r[r.length - 1])] : r.map(show)).join(', ');
}
