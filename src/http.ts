import { t, tf, type Lang } from './i18n/i18n';
/** Fehler, deren Text so an die Oberfläche geht (deutsch, verständlich). */
export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: Record<string, unknown>) {
    super(message);
  }
}

const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

export const json = (data: unknown, status = 200): Response => new Response(JSON.stringify(data), { status, headers: HEADERS });
/** Antwort aus schon fertigem JSON-Text. */
export const jsonText = (text: string): Response => new Response(text, { headers: HEADERS });

/** Datenbank kurz überlastet oder Verbindung zu ihr abgerissen (D1): kein Programmfehler, gleich noch einmal versuchen hilft. */
export const dbBusy = (e: unknown) => /D1 DB is overloaded|queued for too long|object to be reset|Network connection lost/i.test(String((e as Error)?.message ?? e));
/** Tageslimit des kostenlosen Cloudflare-Tarifs erreicht: Bis Mitternacht UTC beantwortet die Datenbank gar nichts mehr. */
export const dbLimit = (e: unknown) => /exceeded D1's free tier daily row (read|write) limit/i.test(String((e as Error)?.message ?? e));
/** Verständlicher Text, wenn die Datenbank gerade nicht will (sonst ''). Uhrzeit in der Zeitzone des Geräts – die der Con steht in der Datenbank. */
export function dbDownText(e: unknown, lang: Lang, req?: Request, now = Date.now()): string {
  if (dbBusy(e)) return t('Unsere Server sind gerade überlastet, weil sehr viele gleichzeitig zugreifen. Bitte probiere es in ein paar Sekunden noch einmal.', lang);
  if (!dbLimit(e)) return '';
  const at = new Date((Math.floor(now / 864e5) + 1) * 864e5), clock = (timeZone: string) => new Intl.DateTimeFormat('de-DE', { timeZone, hour: '2-digit', minute: '2-digit' }).format(at);
  let when: string; try { when = clock(String(req?.cf?.timezone || 'Europe/Berlin')); } catch { when = clock('Europe/Berlin'); }
  const team = !!req && /\/(verwaltung|orga|admin)(\/|$)/.test(new URL(req.url).pathname); // wer selbst zur Orga gehört, muss ihr nicht Bescheid geben
  return tf('Für heute ist das Tageslimit unserer Datenbank erreicht. Ab {*} Uhr geht es von selbst weiter, alles Gespeicherte bleibt erhalten.', lang, when) + (team ? '' : ' ' + t('Bitte gib der Orga Bescheid.', lang));
}

export const errorResponse = (e: unknown, lang: Lang = 'de', req?: Request): Response => {
  if (e instanceof ApiError) return json({ error: t(e.message, lang), ...(e.data || {}) }, e.status);
  console.error(e);
  const down = dbDownText(e, lang, req);
  if (down) return json({ error: down, ...(dbLimit(e) ? { limit: true } : { busy: true }) }, 503);
  return json({ error: t('Interner Fehler. Bitte später noch einmal versuchen.', lang) }, 500);
};

/** Inhalt einer Anfrage, höchstens max Bytes. Bricht beim Überschreiten sofort ab: Ohne Längenangabe landete sonst erst alles im Arbeitsspeicher. */
/**
 * Angaben zum gezeigten Stand (Preis, Zahlung, Prüfung einer Rechnung) schickt jede Seite mit. Fehlen sie bei einer Anfrage aus dem Browser (nur der setzt Origin),
 * war die Seite schon vor dem Update offen und zeigt womöglich einen alten Stand: nichts speichern, neu laden lassen.
 */
export function needSeen(req: Request, seen: unknown) {
  if (seen === undefined && req.headers.get('origin')) throw new ApiError(409, 'Diese Seite war schon vor dem letzten Update offen. Es wurde nichts gespeichert. Bitte lade sie neu und versuch es dann noch einmal.', { reload: true });
}

export async function readBytes(req: Request, max: number, tooBig = 'Die Anfrage ist zu groß.'): Promise<Uint8Array> {
  if (Number(req.headers.get('content-length')) > max) throw new ApiError(413, tooBig);
  if (!req.body) return new Uint8Array();
  const parts: Uint8Array[] = [], reader = req.body.getReader(); let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => {}); throw new ApiError(413, tooBig); }
    parts.push(value);
  }
  if (parts.length === 1 && parts[0].byteLength === parts[0].buffer.byteLength) return parts[0];
  const all = new Uint8Array(size); let at = 0; for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return all;
}
/** JSON-Körper lesen; standardmäßig max. 64 KB. */
export async function readBody(req: Request, limit = 65536): Promise<Record<string, unknown>> {
  const text = new TextDecoder().decode(await readBytes(req, limit * 4));
  if (text.length > limit) throw new ApiError(413, 'Die Anfrage ist zu groß.');
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch { /* unten */ }
  throw new ApiError(400, 'Ungültige Anfrage.');
}

export function bearer(req: Request): string {
  const h = req.headers.get('authorization') || '';
  return h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : '';
}
