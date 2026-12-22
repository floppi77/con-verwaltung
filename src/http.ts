import { t, type Lang } from './i18n/i18n';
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

export const errorResponse = (e: unknown, lang: Lang = 'de'): Response => {
  if (e instanceof ApiError) return json({ error: t(e.message, lang), ...(e.data || {}) }, e.status);
  console.error(e);
  return json({ error: t('Interner Fehler. Bitte später noch einmal versuchen.', lang) }, 500);
};

/** JSON-Körper lesen; standardmäßig max. 64 KB. */
export async function readBody(req: Request, limit = 65536): Promise<Record<string, unknown>> {
  if (Number(req.headers.get('content-length')) > limit * 4) throw new ApiError(413, 'Die Anfrage ist zu groß.');
  const text = await req.text();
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
