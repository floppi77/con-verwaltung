import type { Env } from './env';
import { isDemo } from './demo/demo-basis';
import { ApiError, json } from './http';
import { type Lang, t } from './i18n/i18n';
import { openSecret, sealSecret } from './mailsend';
import { DB_REGIONS } from './datenschutz-werte';
import { taskFailed } from './stoerungen';
import { datePlus, zonedMs, zonedParts } from './tz';
import { type Counts, type UsageDay, saveUsage, usageDays, usageZone, zero } from './zaehler';

/**
 * Verbrauch bei Cloudflare (Einstellungen › System): Tageswerte der letzten 7 Tage, im bezahlten Tarif dazu der laufende Abrechnungsmonat.
 * Abgerufen mit einem eigenen Schlüssel, der Statistiken und Abrechnungsdaten nur lesen darf. Aus den Abrechnungsdaten nutzt die App
 * allein Tarif und Abrechnungsmonat; nichts davon wird gespeichert. Der Schlüssel liegt verschlüsselt in den Einstellungen und geht nur
 * an Cloudflare; die Oberfläche bekommt ihn nie zurück. Die Größe der Datenbank kennt die App auch ohne ihn.
 *
 * Selbst gehostet (Docker) gibt es das alles nicht: Die App zählt selbst mit (src/zaehler.ts), Grenzen trägt nur ein, wer welche hat.
 */
const KEY = 'cloudflare_usage', PURPOSE = 'cloudflare-verbrauch', API = 'https://api.cloudflare.com/client/v4', DAY = 864e5, KEEP_MS = 60_000;
export type { UsageDay };
/** Kostenlos: Grenzen pro Tag. Workers Paid: pro Abrechnungsmonat enthalten, danach kostet es extra. size: höchste Größe einer Datenbank. Stand 27.12.2026. */
const PLANS: Record<'free' | 'paid', { limits: Counts; size: number }> = {
  free: { limits: { read: 5_000_000, written: 100_000, requests: 100_000, live: 100_000 }, size: 500e6 },
  paid: { limits: { read: 25e9, written: 50_000_000, requests: 10_000_000, live: 1_000_000 }, size: 10e9 },
};
/** planFrom: woher der Tarif bekannt ist – Abrechnung, Verbrauch (weit über dem kostenlosen Tageslimit) oder gar nicht (dann gelten die kostenlosen Grenzen). */
type Usage = { days: UsageDay[]; plan: 'free' | 'paid'; planFrom: 'billing' | 'usage' | 'unknown'; month?: Counts & { from: string }; resetMs: number };
type Saved = { enc: string; account: string };
type Reply = { status: number; data: any };

const REJECTED = 'Cloudflare hat den Schlüssel nicht angenommen. Bitte prüfe, ob er vollständig kopiert ist und die Rechte „Account Analytics: Read“ und „Billing: Read“ hat.';
const QUERY = /* i18n-ok: Abfrage */ `query($account:string!,$from:Date!,$to:Date!){viewer{accounts(filter:{accountTag:$account}){
  db:d1AnalyticsAdaptiveGroups(limit:40,filter:{date_geq:$from,date_leq:$to}){sum{rowsRead rowsWritten} dimensions{date}}
  app:workersInvocationsAdaptive(limit:40,filter:{date_geq:$from,date_leq:$to}){sum{requests} dimensions{date}}
  live:durableObjectsInvocationsAdaptiveGroups(limit:40,filter:{date_geq:$from,date_leq:$to}){sum{requests} dimensions{date}}}}}`;

async function ask(path: string, token: string, body?: unknown): Promise<Reply> {
  try {
    const res = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
    return { status: res.status, data: await res.json().catch(() => null) };
  } catch { throw new ApiError(502, 'Cloudflare antwortet gerade nicht. Bitte versuche es später noch einmal.'); }
}
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const count = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);

/** Werte je Tag von … bis heute, Tage ohne Werte mit 0. Cloudflares Tage beginnen um Mitternacht UTC. */
async function perDay(token: string, account: string, fromMs: number, now: number): Promise<UsageDay[]> {
  const r = await ask('/graphql', token, { query: QUERY, variables: { account, from: isoDay(fromMs), to: isoDay(now) } });
  const a = r.data?.data?.viewer?.accounts?.[0];
  if (!a) {
    if ([400, 401, 403].includes(r.status) || (r.data?.errors || []).some((e: any) => /authori|authenti/i.test(String(e?.message)))) throw new ApiError(400, REJECTED);
    throw new ApiError(502, 'Cloudflare antwortet gerade nicht. Bitte versuche es später noch einmal.');
  }
  const days = new Map<string, UsageDay>();
  for (let d = Math.floor(fromMs / DAY); d <= Math.floor(now / DAY); d++) { const date = isoDay(d * DAY); days.set(date, { date, read: 0, written: 0, requests: 0, live: 0 }); }
  const each = (list: any, fn: (d: UsageDay, sum: any) => void) => { for (const x of Array.isArray(list) ? list : []) { const d = days.get(String(x?.dimensions?.date)); if (d) fn(d, x.sum || {}); } };
  each(a.db, (d, s) => { d.read += count(s.rowsRead); d.written += count(s.rowsWritten); });
  each(a.app, (d, s) => { d.requests += count(s.requests); });
  each(a.live, (d, s) => { d.live += count(s.requests); });
  return [...days.values()];
}

/**
 * Tarif aus den Abos des Kontos. Cloudflare nennt den genauen Kennnamen von „Workers Paid“ in der Doku nicht, deshalb zählt jedes laufende Abo,
 * das „Workers“ heißt und nicht kostenlos ist. null: nicht feststellbar (fehlendes Recht, Störung).
 */
async function planOf(token: string, account: string, now: number): Promise<{ paid: boolean; from?: number; to?: number } | null> {
  const r = await ask('/accounts/' + account + '/subscriptions', token).catch(() => null);
  if (!Array.isArray(r?.data?.result) || r!.data.success !== true) return null;
  const time = (v: unknown) => { const t = Date.parse(String(v ?? '')); return Number.isFinite(t) ? t : undefined; };
  for (const x of r!.data.result) {
    const name = [x?.rate_plan?.id, x?.rate_plan?.public_name].join(' '), from = time(x?.current_period_start), to = time(x?.current_period_end);
    if (!/workers/i.test(name) || /free/i.test(name)) continue;
    if (/^(Failed|Expired)$/.test(x.state) || (x.state === 'Cancelled' && !(to && to > now))) continue; // gekündigt gilt noch bis zum Ende des Monats
    return { paid: true, from, to };
  }
  return { paid: false };
}
/** Laufender Abrechnungsmonat; ohne brauchbare Angabe (z. B. Jahresabo) der Kalendermonat. */
function periodOf(p: { from?: number; to?: number } | null, now: number): { from: number; to: number } {
  if (p?.from && p.to && p.from <= now && p.to > now && p.to - p.from <= 32 * DAY) return { from: p.from, to: p.to };
  const d = new Date(now); return { from: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), to: Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) };
}

async function load(token: string, account: string, now: number): Promise<Usage> {
  const [days, known] = await Promise.all([perDay(token, account, now - 6 * DAY, now), planOf(token, account, now)]);
  // Im kostenlosen Tarif ist am Limit Schluss: Wer weit darüber liegt, nutzt den bezahlten
  const far = days.some(d => (['read', 'written', 'requests'] as const).some(k => d[k] > PLANS.free.limits[k] * 1.5));
  if (!known?.paid && !far) return { days, plan: 'free', planFrom: known ? 'billing' : 'unknown', resetMs: (Math.floor(now / DAY) + 1) * DAY };
  const { from, to } = periodOf(known, now), month = { from: isoDay(from), read: 0, written: 0, requests: 0, live: 0 };
  for (const d of await perDay(token, account, from, now)) for (const k of ['read', 'written', 'requests', 'live'] as const) month[k] += d[k];
  return { days, plan: 'paid', planFrom: known?.paid ? 'billing' : 'usage', month, resetMs: to };
}

let cache: { enc: string; atMs: number; usage: Usage } | null = null; // je Server-Instanz: schont die Schnittstelle, wenn mehrere Admins nachsehen
const saved = async (env: Env): Promise<Saved | null> => {
  const r = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(KEY).first<{ value: string }>();
  try { const v = r ? JSON.parse(r.value) : null; return v && v.enc && v.account ? v : null; } catch { return null; }
};
/** Demo ohne Schlüssel: feste Beispielwerte. Hinterlegt der echte Haupt-Admin der Demo einen, sehen alle dort die echten Werte. */
const example = (now: number): UsageDay[] => [[412_000, 5_100, 6_900, 1_900], [365_000, 4_300, 6_100, 1_500], [598_000, 8_800, 9_400, 3_100], [1_240_000, 21_500, 19_800, 9_700], [2_950_000, 52_300, 38_600, 24_400], [3_870_000, 71_900, 47_200, 33_800], [2_260_000, 38_400, 29_500, 17_600]]
  .map(([read, written, requests, live], i) => ({ date: isoDay(now - (6 - i) * DAY), read, written, requests, live }));

/* ---------- Selbst gehostet: eigene Zählung, eigene Grenzen ---------- */
const LIMITS_KEY = 'usage_limits';
const LIMIT_FIELDS = ['read', 'written', 'requests', 'live', 'sizeMb'] as const;
type Limits = Record<typeof LIMIT_FIELDS[number], number | null> & { period: 'day' | 'month' };
const LIMIT_ERRORS: Record<typeof LIMIT_FIELDS[number], string> = {
  read: 'Gelesene Zeilen: Bitte eine ganze Zahl von mindestens 1 eintragen oder das Feld leer lassen.',
  written: 'Geschriebene Zeilen: Bitte eine ganze Zahl von mindestens 1 eintragen oder das Feld leer lassen.',
  requests: 'Aufrufe der App: Bitte eine ganze Zahl von mindestens 1 eintragen oder das Feld leer lassen.',
  live: 'Live-Verbindung: Bitte eine ganze Zahl von mindestens 1 eintragen oder das Feld leer lassen.',
  sizeMb: 'Größe der Datenbank: Bitte eine ganze Zahl von mindestens 1 eintragen oder das Feld leer lassen.',
};
async function ownLimits(env: Env): Promise<Limits> {
  const r = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(LIMITS_KEY).first<{ value: string }>();
  const none: Limits = { read: null, written: null, requests: null, live: null, sizeMb: null, period: 'day' };
  try { return { ...none, ...(r ? JSON.parse(r.value) : {}) }; } catch { return none; }
}
async function ownStatus(env: Env, owner: boolean, now: number) {
  // Klappt das Speichern gerade nicht, zeigt die Seite die Werte trotzdem: Sie bleiben im Zähler
  await saveUsage(env).catch(e => taskFailed(env, 'Verbrauch speichern', e));
  const zone = await usageZone(env), today = zonedParts(now, zone).date, first = today.slice(0, 8) + '01';
  const [all, { sizeMb, period, ...limits }, size] = await Promise.all([usageDays(env, zone), ownLimits(env), env.DB.prepare('SELECT 1').run().then(r => r.meta?.size_after || 0)]);
  const days: UsageDay[] = Array.from({ length: 7 }, (_, i) => { const date = datePlus(today, i - 6); return { date, ...zero(), ...all[date] }; });
  const month: Counts & { from: string } = { from: first, ...zero() };
  for (const [date, c] of Object.entries(all)) if (date >= first && date <= today) for (const k of ['read', 'written', 'requests', 'live'] as const) month[k] += c[k] || 0;
  const next = period === 'month' ? datePlus(first, 32).slice(0, 8) + '01' : datePlus(today, 1);
  return json({ self: true, owner, configured: true, days, month, limits, period, size, sizeLimit: sizeMb ? sizeMb * 1e6 : null, atMs: now, resetMs: zonedMs(next, '00:00', zone) });
}
/** Eigene Grenzen speichern. Leere Felder heißen „keine Grenze“; sind alle leer, wird nichts aufbewahrt. */
async function saveLimits(env: Env, b: Record<string, unknown>, now: number) {
  const input = b.limits as Record<string, unknown> | null;
  if (!input || typeof input !== 'object') throw new ApiError(400, 'Selbst gehostet braucht die App keinen Schlüssel von Cloudflare. Hier lassen sich nur eigene Grenzen speichern.');
  const period = b.period ?? 'day';
  if (period !== 'day' && period !== 'month') throw new ApiError(400, 'Bitte wähle „Pro Tag“ oder „Pro Kalendermonat“.');
  const limits = { period } as Limits;
  for (const k of LIMIT_FIELDS) {
    const text = String(input[k] ?? '').trim(), n = /^\d+$/.test(text) ? Number(text) : NaN;
    if (text && !(n >= 1 && n <= 1e15)) throw new ApiError(400, LIMIT_ERRORS[k], { field: k });
    limits[k] = text ? n : null;
  }
  if (LIMIT_FIELDS.every(k => limits[k] === null)) await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(LIMITS_KEY).run();
  else await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(LIMITS_KEY, JSON.stringify(limits)).run();
  return ownStatus(env, true, now);
}

export async function usageStatus(env: Env, owner: boolean, lang: Lang, now = Date.now()) {
  if (env.SELF_HOSTED) return ownStatus(env, owner, now);
  const cfg = await saved(env), meta = (await env.DB.prepare('SELECT 1').run()).meta, size = meta?.size_after || 0;
  const base = { owner, configured: !!cfg, limits: PLANS.free.limits, size, sizeLimit: PLANS.free.size,
    region: meta?.served_by_region || '', place: DB_REGIONS[meta?.served_by_region || ''] || '', jurisdiction: env.DB_JURISDICTION || '' };
  const show = (u: Usage, atMs: number) => json({ ...base, limits: PLANS[u.plan].limits, sizeLimit: PLANS[u.plan].size, ...u, atMs });
  if (!cfg) return json(isDemo(env) ? { ...base, example: true, days: example(now), plan: 'free', planFrom: 'billing', resetMs: (Math.floor(now / DAY) + 1) * DAY, atMs: now } : base);
  if (cache && cache.enc === cfg.enc && now - cache.atMs < KEEP_MS && isoDay(cache.atMs) === isoDay(now)) return show(cache.usage, cache.atMs);
  try {
    let token: string;
    try { token = await openSecret(env.SETUP_CODE, cfg.enc, PURPOSE); } catch { throw new ApiError(400, 'Der gespeicherte Schlüssel lässt sich nicht mehr lesen. Bitte entferne ihn und trage ihn neu ein.'); }
    const usage = await load(token, cfg.account, now);
    cache = { enc: cfg.enc, atMs: now, usage };
    return show(usage, now);
  } catch (e) { if (e instanceof ApiError) return json({ ...base, error: t(e.message, lang) }); throw e; } // die Seite zeigt trotzdem die Größe der Datenbank
}

/**
 * Ein Schlüssel, der auch an Datenbank oder App herankommt, gehört nicht in die Datenbank – auch nicht verschlüsselt.
 * Ob eine Liste „erfolgreich“ ist, sagt dabei nichts: Ohne das Recht kann Cloudflare auch mit einer leeren Liste antworten. In diesem Konto
 * gibt es aber mindestens die Datenbank und die App dieser Instanz, wer sie lesen darf, sieht also Einträge. Bei der App genügt auch das
 * nicht (die bloße Liste ist harmlos), erst ihre Einstellungen zeigen echten Zugriff.
 */
async function onlyStatistics(token: string, account: string) {
  const list = async (path: string) => { const r = await ask('/accounts/' + account + path, token); return r.data?.success === true && Array.isArray(r.data.result) ? r.data.result as { id?: unknown }[] : []; };
  const [dbs, apps] = await Promise.all([list('/d1/database?per_page=10'), list('/workers/scripts')]);
  if (dbs.length) throw new ApiError(400, 'Dieser Schlüssel darf mehr als nötig: Er kommt auch an die Datenbank. Bitte lege einen eigenen an, der nur die Rechte „Account Analytics: Read“ und „Billing: Read“ hat.');
  const id = String(apps[0]?.id ?? '');
  if (id && (await ask('/accounts/' + account + '/workers/scripts/' + encodeURIComponent(id) + '/settings', token)).data?.success === true) throw new ApiError(400, 'Dieser Schlüssel darf mehr als nötig: Er kommt auch an die App bei Cloudflare. Bitte lege einen eigenen an, der nur die Rechte „Account Analytics: Read“ und „Billing: Read“ hat.');
}

/** Schlüssel prüfen und verschlüsselt speichern (nur Haupt-Admin). Angenommen wird nur einer, der sonst nichts darf. */
export async function saveUsageKey(env: Env, b: Record<string, unknown>, lang: Lang, now = Date.now()) {
  if (env.SELF_HOSTED) return saveLimits(env, b, now);
  if (b.off === true) { await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(KEY).run(); cache = null; return usageStatus(env, true, lang, now); }
  const token = String(b.token ?? '').trim(); let account = String(b.account ?? '').trim().toLowerCase();
  if (!/^[\w-]{30,200}$/.test(token)) throw new ApiError(400, 'Bitte füge den ganzen Schlüssel ein, den Cloudflare dir nach dem Anlegen zeigt.');
  if (account && !/^[0-9a-f]{32}$/.test(account)) throw new ApiError(400, 'Die Konto-ID besteht aus 32 Zeichen: Ziffern und die Buchstaben a bis f.', { needAccount: true });
  if (!account) {
    const r = await ask('/accounts?per_page=5', token), list = Array.isArray(r.data?.result) ? r.data.result : [];
    if ((r.data?.errors || []).some((e: any) => e?.code === 9109)) throw new ApiError(400, REJECTED);
    if (list.length !== 1 || !/^[0-9a-f]{32}$/.test(String(list[0]?.id))) throw new ApiError(400, 'Bitte trage zusätzlich die Konto-ID ein. Welches Cloudflare-Konto gemeint ist, ließ sich nicht von selbst feststellen.', { needAccount: true });
    account = String(list[0].id);
  }
  const usage = await load(token, account, now);
  await onlyStatistics(token, account);
  let enc: string;
  try { enc = await sealSecret(env.SETUP_CODE, token, PURPOSE); } catch (e) { throw new ApiError(400, (e as Error).message); }
  await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(KEY, JSON.stringify({ enc, account } satisfies Saved)).run();
  cache = { enc, atMs: now, usage };
  return usageStatus(env, true, lang, now);
}
