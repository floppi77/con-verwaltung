import type { Env } from './env';
import { ApiError, json, readBody } from './http';
import { type ConRow, requireOrga } from './con';
import { line, multiline } from './rules';
import type { RegSettings } from './module/anmeldung/registration';
import { loadRegSettings } from './module/anmeldung/registration';

/**
 * Platzhalter für Rundmails und Einladungen ({Vorname}, {Con-Datum} …) und gespeicherte Textbausteine.
 * Vor dem Versand wird geprüft: unbekannte Platzhalter und leere Werte (z. B. kein Anmeldeschluss eingetragen,
 * Adresse ohne Vornamen) verhindern den Versand mit einer klaren Meldung – es geht keine halbe Mail raus.
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
/** rundmail, einladung; zusage (Zusage mit Zahlungsaufforderung) und warteliste (Absage mit Wartelistenplatz) aus der Anmeldeliste */
export type Kind = 'rundmail' | 'einladung' | 'zusage' | 'warteliste';
export const KINDS: Kind[] = ['rundmail', 'einladung', 'zusage', 'warteliste'];

interface VarDef { key: string; label: string; person?: boolean; kinds: Kind[]; hint?: string }
const ALL: Kind[] = KINDS, REG: Kind[] = ['rundmail', 'zusage', 'warteliste'];
export const VARS: VarDef[] = [
  { key: 'Vorname', label: 'Vorname der Person', person: true, kinds: ALL },
  { key: 'Nachname', label: 'Nachname der Person', person: true, kinds: ALL },
  { key: 'Name', label: 'Vor- und Nachname', person: true, kinds: ALL },
  { key: 'Nummer', label: 'Anmeldenummer (Verwendungszweck)', person: true, kinds: REG },
  { key: 'Betrag', label: 'Betrag der Anmeldung', person: true, kinds: ['rundmail', 'zusage'] },
  { key: 'Zahlung', label: 'Betrag, Verwendungszweck und Text zur Zahlung – bei Helfern und kostenlosen Anmeldungen „nichts zu überweisen“', person: true, kinds: ['rundmail', 'zusage'] },
  { key: 'Con', label: 'Name der Con', kinds: ALL },
  { key: 'Con-Datum', label: 'Zeitraum, z. B. 25.–28. November 2027', kinds: ALL, hint: 'Für die Con ist kein Zeitraum eingetragen (Con › Zeitraum).' },
  { key: 'Anmeldeschluss', label: 'Anmeldeschluss mit Uhrzeit', kinds: ['rundmail', 'einladung'], hint: 'Es ist kein Anmeldeschluss eingetragen (Anmeldung einrichten › Anmeldeschluss).' },
  { key: 'Zahlungsinfo', label: 'Text zur Zahlung aus der Anmeldung', kinds: ['rundmail', 'zusage'], hint: 'Es gibt keinen Text zur Zahlung (Anmeldung einrichten › Texte › Zahlung).' },
  { key: 'Info', label: 'Infotext der Anmeldung (Anfang)', kinds: ['einladung'], hint: 'Es gibt keinen Infotext (Anmeldung einrichten › Texte › Info).' },
  { key: 'Storno-Frist', label: 'Stornoregel, z. B. „Stornierung bis 15. Oktober 2027, 23:59 Uhr kostenfrei. Danach …“', kinds: ['rundmail', 'einladung', 'zusage'], hint: 'Es ist keine Frist eingetragen (Anmeldung einrichten › Anmeldung › „Kostenlos stornieren bis“).' },
  { key: 'Anmeldelink', label: 'Adresse der Anmeldeseite', kinds: ['rundmail'] },
  { key: 'Pinnwand', label: 'Adresse der Pinnwand', kinds: ALL },
];
const norm = (k: string) => k.toLowerCase().replace(/[\s_]/g, '-');
const BY = new Map(VARS.map(v => [norm(v.key), v]));
const TOKEN = /\{([^{}\n]{1,40})\}/g;

/** Alle Platzhalter im Text (so geschrieben, wie sie dastehen). */
export const tokens = (t: string) => [...t.matchAll(TOKEN)].map(m => m[1]);
export const usesPerson = (texts: string[], keys: string[]) => texts.some(t => tokens(t).some(k => keys.includes(BY.get(norm(k))?.key || '')));

const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
/** „25.–28. November 2027“, „30. Oktober – 2. November 2027“ oder „25. November 2027“ */
export function conDate(con: ConRow): string {
  if (!con.first_day || !con.last_day) return '';
  const [y1, m1, d1] = con.first_day.split('-').map(Number), [y2, m2, d2] = con.last_day.split('-').map(Number);
  if (con.first_day === con.last_day) return d1 + '. ' + MON[m1 - 1] + ' ' + y1;
  if (y1 === y2 && m1 === m2) return d1 + '.–' + d2 + '. ' + MON[m2 - 1] + ' ' + y2;
  return d1 + '. ' + MON[m1 - 1] + (y1 !== y2 ? ' ' + y1 : '') + ' – ' + d2 + '. ' + MON[m2 - 1] + ' ' + y2;
}
const stampTxt = (s: string) => { if (!s) return ''; const [d, t] = s.split(' '), [y, m, dd] = d.split('-').map(Number); return dd + '. ' + MON[m - 1] + ' ' + y + ', ' + t + ' Uhr'; };
/** Stornoregel als Satz (leer = keine Frist eingetragen). */
export const cancelText = (s: RegSettings) => s.freeCancelUntil ? 'Stornierung bis ' + stampTxt(s.freeCancelUntil) + ' kostenfrei.' + (s.cancelNote ? ' ' + s.cancelNote : '') : '';
const infoShort = (s: string) => s.length > 700 ? s.slice(0, 700).replace(/\s+\S*$/, '') + ' …' : s;

/** Werte, die für die ganze Con gleich sind (leer = nicht eingetragen). */
export function conValues(con: ConRow, s: RegSettings, origin: string): Record<string, string> {
  return {
    'Con': con.name, 'Con-Datum': conDate(con), 'Anmeldeschluss': stampTxt(s.closesAt), 'Zahlungsinfo': s.paymentText || '',
    'Info': infoShort(s.infoText || ''), 'Storno-Frist': cancelText(s), 'Anmeldelink': origin + '/c/' + con.slug + '/anmeldung', 'Pinnwand': origin + '/c/' + con.slug,
  };
}
export type PersonVals = { Vorname?: string; Nachname?: string; Nummer?: string; Betrag?: string; Zahlung?: string };
export const personValues = (p: PersonVals): Record<string, string> => ({
  'Vorname': p.Vorname || '', 'Nachname': p.Nachname || '', 'Name': [p.Vorname, p.Nachname].filter(Boolean).join(' '), 'Nummer': p.Nummer || '', 'Betrag': p.Betrag || '',
  ...(p.Zahlung !== undefined ? { 'Zahlung': p.Zahlung } : {}),
});
/** {Zahlung}: was zu überweisen ist – oder, bei Helfern / kostenlos / schon bezahlt, dass nichts zu tun ist. */
export function paymentBlock(r: { amount: number; amount_override: number | null; paid_ms: number | null; helper?: number }, ref: string, s: RegSettings, euro: (c: number) => string): string {
  const amount = r.amount_override ?? r.amount;
  if (r.paid_ms) return 'Deine Zahlung ist schon bei uns eingegangen – danke!';
  const board = s.boardAccess !== false; // ohne Teilnehmer-Konten kein Pinnwand-Zugang per Mail
  if (r.helper || amount <= 0) return (r.helper ? 'Als Helfer bist du kostenlos dabei' : 'Deine Teilnahme ist kostenlos') + ' – du musst nichts überweisen.' + (board ? ' Dein Zugang zur Pinnwand kommt in einer separaten E-Mail.' : '');
  return 'Bitte überweise ' + euro(amount) + '.\nVerwendungszweck: ' + ref + (s.paymentText ? '\n\n' + s.paymentText : '') +
    '\n\nSobald deine Zahlung bei uns eingegangen ist, bekommst du eine Bestätigung' + (board ? ' mit deinem Zugang zur Pinnwand' : '') + '.' + (cancelText(s) ? '\n\n' + cancelText(s) : '');
}

/**
 * Prüft Betreff und Text vor dem Versand. Unbekannte Platzhalter und leere Con-Werte → Fehler 400.
 * people: Werte je Empfänger (mit Bezeichnung für die Meldung); leere Personenwerte → Fehler mit Anzahl und Beispiel.
 */
export function checkTexts(kind: Kind, texts: string[], con: Record<string, string>, people: { who: string; vals: Record<string, string> }[] = []) {
  const allowed = VARS.filter(v => v.kinds.includes(kind));
  const used = new Map<string, VarDef>(), unknown: string[] = [];
  for (const t of texts) for (const k of tokens(t)) {
    const v = BY.get(norm(k));
    if (!v || !v.kinds.includes(kind)) { if (!unknown.includes(k)) unknown.push(k); } else used.set(v.key, v);
  }
  if (unknown.length) fail(400, 'Nicht verschickt: ' + (unknown.length === 1 ? 'Unbekannter Platzhalter ' : 'Unbekannte Platzhalter ') + unknown.map(k => '{' + k + '}').join(', ') +
    '. Möglich sind: ' + allowed.map(v => '{' + v.key + '}').join(', ') + '.');
  const problems: string[] = [];
  for (const v of used.values()) {
    if (v.person) {
      const miss = people.filter(p => !p.vals[v.key]);
      if (miss.length) problems.push('{' + v.key + '} fehlt bei ' + (miss.length === 1 ? '1 Empfänger' : miss.length + ' Empfängern') + ' (z. B. ' + miss[0].who + ') – ergänzen oder {' + v.key + '} aus dem Text nehmen');
    } else if (!con[v.key]) problems.push('{' + v.key + '} ist leer: ' + (v.hint || 'kein Wert eingetragen.'));
  }
  if (problems.length) fail(400, 'Nicht verschickt: ' + problems.join('; ') + '.');
}

/** Platzhalter ersetzen (nach der Prüfung; Groß-/Kleinschreibung egal). */
export const fillText = (t: string, vals: Record<string, string>) =>
  t.replace(TOKEN, (all, k: string) => { const v = BY.get(norm(k)); return v ? (vals[v.key] ?? '') : all; });

/* ---------- Textbausteine (für die ganze Instanz, damit sie bei der nächsten Con wieder da sind) ---------- */
interface TplRow { id: string; kind: Kind; name: string; subject: string; body: string; updated_ms: number }
async function listTemplates(env: Env) {
  const { results } = await env.DB.prepare('SELECT id, kind, name, subject, body, updated_ms FROM text_templates ORDER BY kind, name COLLATE NOCASE').all<TplRow>();
  return results.map(t => ({ id: t.id, kind: t.kind, name: t.name, subject: t.subject, body: t.body, updatedMs: t.updated_ms }));
}
/** Orga: gespeicherte Textbausteine und die Platzhalter je Art – mit Hinweis, welche für diese Con gerade leer wären. */
export async function templatesOverview(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const vals = conValues(con, await loadRegSettings(env, con), new URL(req.url).origin);
  const vars = Object.fromEntries(KINDS.map(k => [k, VARS.filter(v => v.kinds.includes(k)).map(v => ({ key: v.key, label: v.label, person: !!v.person, empty: !v.person && !vals[v.key] ? (v.hint || 'leer') : '' }))]));
  return json({ templates: await listTemplates(env), vars });
}
/** Speichern (neu oder überschreiben; gleicher Name derselben Art = überschreiben). */
export async function templateSave(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req);
  const kind = String(b.kind ?? '') as Kind;
  if (!KINDS.includes(kind)) fail(400, 'Unbekannte Art.');
  const name = line(b.name, 60, 'einen Namen für den Textbaustein');
  const subject = line(b.subject, 120, 'einen Betreff', false), body = multiline(b.body, 8000);
  if (!body.trim()) fail(400, 'Der Textbaustein ist leer.');
  const unknown = [...subject.matchAll(TOKEN), ...body.matchAll(TOKEN)].map(m => m[1]).filter(k => { const v = BY.get(norm(k)); return !v || !v.kinds.includes(kind); });
  if (unknown.length) fail(400, 'Unbekannter Platzhalter {' + unknown[0] + '}. Möglich sind: ' + VARS.filter(v => v.kinds.includes(kind)).map(v => '{' + v.key + '}').join(', ') + '.');
  const now = Date.now();
  const old = await env.DB.prepare('SELECT id FROM text_templates WHERE kind = ? AND name = ? COLLATE NOCASE').bind(kind, name).first<{ id: string }>();
  if (old) await env.DB.prepare('UPDATE text_templates SET subject = ?, body = ?, updated_ms = ? WHERE id = ?').bind(subject, body, now, old.id).run();
  else {
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM text_templates').first<{ n: number }>();
    if ((n?.n || 0) >= 200) fail(409, 'Höchstens 200 Textbausteine – bitte alte löschen.');
    await env.DB.prepare('INSERT INTO text_templates (id, kind, name, subject, body, created_ms, updated_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), kind, name, subject, body, now, now).run();
  }
  return json({ ok: true, replaced: !!old, templates: await listTemplates(env) });
}
export async function templateDelete(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  await env.DB.prepare('DELETE FROM text_templates WHERE id = ?').bind(String((await readBody(req)).id ?? '')).run();
  return json({ ok: true, templates: await listTemplates(env) });
}
