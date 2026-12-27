import { zonedMs, zonedParts } from './tz';
import { ApiError } from './http';

const bad = (msg: string): never => { throw new ApiError(400, msg); };

/** Einzeiliger Text: Steuerzeichen raus, Leerraum zusammenfassen. */
export function text(value: unknown, max: number, label: string, required = true): string {
  const v = String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!v && required) bad('Bitte ' + label + ' eingeben.');
  if ([...v].length > max) bad('Bitte ' + label + ' kürzen (höchstens ' + max + ' Zeichen).');
  return v;
}

export function date(value: unknown, label: string): string {
  const v = String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + 'T12:00:00Z')) || new Date(v + 'T12:00:00Z').toISOString().slice(0, 10) !== v)
    bad('Bitte ' + label + ' wählen.');
  return v;
}

export function clock(value: unknown, label: string): string {
  const m = String(value ?? '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) bad('Bitte eine Uhrzeit für ' + label + ' wählen.');
  return m![1].padStart(2, '0') + ':' + m![2];
}

const RESERVED = new Set(['api', 'admin', 'setup', 'einrichtung', 'static', 'assets', 'neu', 'passwort-vergessen', 'e-mail-versand', 'admin-einladung', 'feedback']);
/** Kürzel für die Adresse: 3–40 Zeichen, Kleinbuchstaben, Ziffern, Bindestriche. */
export function slug(value: unknown): string {
  const v = String(value ?? '').trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/.test(v) || v.includes('--'))
    bad('Das Kürzel braucht 3–40 Zeichen: Kleinbuchstaben, Ziffern und einzelne Bindestriche, z. B. „spiele-2027“.');
  if (RESERVED.has(v)) bad('Das Kürzel „' + v + '“ ist reserviert. Bitte ein anderes wählen.');
  return v;
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

export interface ConInput { slug: string; name: string; subtitle: string; place?: string; firstDay: string; lastDay: string; startTime: string; endTime: string; timeZone: string; }
/** Zeitzone wie „Europe/Berlin“ (Namen der IANA-Liste, keine Kürzel und festen Abstände). */
export function zone(value: unknown): string {
  const v = String(value ?? '').trim();
  if (/^[A-Za-z]+(\/[A-Za-z0-9_+-]+){1,2}$/.test(v) && !v.startsWith('Etc/')) { try { new Intl.DateTimeFormat('en', { timeZone: v }); return v; } catch { /* unbekannt */ } }
  return bad('Bitte eine Zeitzone aus der Liste wählen.');
}
/** tz: gilt, wenn die Eingabe keine Zeitzone nennt. */
export function conInput(d: Record<string, unknown>, tz = 'Europe/Berlin'): ConInput {
  tz = d.timeZone === undefined ? tz : zone(d.timeZone);
  // Ort: gern mehrzeilig wie auf einem Brief (Haus, Straße, PLZ und Ort); leere Zeilen fallen weg
  const place = d.place === undefined ? undefined : String(d.place ?? '').split(/\r\n?|\n/).map(l => l.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  if (place && place.length > 120) bad('Der Ort darf höchstens 120 Zeichen haben.');
  if (place && place.split('\n').length > 6) bad('Der Ort darf höchstens 6 Zeilen haben.');
  const c = {
    place, timeZone: tz,
    slug: slug(d.slug),
    name: text(d.name, 60, 'einen Namen für die Con'),
    subtitle: text(d.subtitle, 200, 'einen Untertitel', false),
    firstDay: date(d.firstDay, 'den ersten Con-Tag'),
    lastDay: date(d.lastDay, 'den letzten Con-Tag'),
    startTime: clock(d.startTime, 'den Beginn'),
    endTime: clock(d.endTime, 'das Ende'),
  };
  const days = dayDiff(c.firstDay, c.lastDay);
  if (days < 0) bad('Der letzte Con-Tag liegt vor dem ersten.');
  if (days > 13) bad('Eine Con darf höchstens 14 Tage dauern.');
  if (days === 0 && c.endTime <= c.startTime) bad('Das Ende muss nach dem Beginn liegen.');
  for (const [day, time] of [[c.firstDay, c.startTime], [c.lastDay, c.endTime]]) {
    const local = zonedParts(zonedMs(day, time, tz), tz);
    if (local.date !== day || local.clock !== time) bad('Diese Uhrzeit gibt es wegen der Zeitumstellung nicht. Bitte wähle eine andere Uhrzeit.');
  }
  return c;
}

export function password(value: unknown): string {
  const v = String(value ?? '');
  if (v.length < 10) bad('Das Passwort braucht mindestens 10 Zeichen.');
  if (v.length > 200) bad('Das Passwort ist zu lang.');
  return v;
}
