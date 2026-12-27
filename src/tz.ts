import { shortWhen } from './i18n/i18n';
/** Zeitrechnung in der Zeitzone der Con (Sommer-/Winterzeit über Intl). */
const fmts = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string) {
  let f = fmts.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    fmts.set(tz, f);
  }
  return f;
}
export function zonedParts(ms: number, tz: string) {
  const p: Record<string, string> = {};
  for (const x of fmt(tz).formatToParts(new Date(ms))) p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, clock: `${p.hour}:${p.minute}`, y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}
export function datePlus(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
/** Datum + Uhrzeit (lokal in tz) → Zeitpunkt. 24:00 = 00:00 am Folgetag. */
export function zonedMs(date: string, clock: string, tz: string): number {
  const next = clock === '24:00';
  const [y, m, d] = (next ? datePlus(date, 1) : date).split('-').map(Number);
  const [h, mi] = (next ? '00:00' : clock).split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let t = guess;
  for (let i = 0; i < 3; i++) { // Versatz der Zone an dieser Stelle schätzen und korrigieren
    const p = zonedParts(t, tz);
    const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
    const diff = asUtc - guess;
    if (!diff) return t;
    t -= diff;
  }
  return t;
}
export const WD_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export function whenText(ms: number, tz: string, lang: 'de' | 'en' = 'de'): string {
  const p = zonedParts(ms, tz);
  if (lang === 'en') return shortWhen(p, 'en');
  const wd = WD_SHORT[new Date(p.date + 'T12:00:00Z').getUTCDay()];
  return `${wd} ${String(p.d).padStart(2, '0')}.${String(p.mo).padStart(2, '0')}., ${p.clock} Uhr`;
}
