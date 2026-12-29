import { symbol } from '../../currency';
import type { Env } from '../../env';
import type { ConRow } from '../../con';
import type { Module, Scope } from '../../module';
import { ApiError, json, readBody } from '../../http';
import { sha256Hex } from '../../crypto';
import { loadRegSettings } from '../anmeldung/registration';
import { modulesOf } from '../../modulkatalog';
import { type Undo, type UndoKind, diffState, listHistory, readState, restoreHistory } from './historie';
import { DEMO_USER, isDemo } from '../../demo/demo-basis';
import { langOf } from '../../i18n/i18n';
import { auditLines, auditText } from './englisch';
// @ts-ignore – reines JavaScript-Modul, gemeinsam mit der Oberfläche
import { LAND } from '../../../public/laender.js';

/**
 * Modul „Protokoll“: Wer hat wann was geändert – Admins, Orga-Links und das System (zeitgesteuerte Mails, Archiv).
 * Mitgeschrieben wird jede erfolgreiche Änderung (POST) der Orga, zentral in der Hülle um die Anfrage; Funktionen
 * können mit note() Einzelheiten beisteuern (z. B. welche Einstellung von was auf was). Nie gespeichert:
 * Passwörter, Codes, Schlüssel, Zugangsdaten – es wird nie die ganze Anfrage abgelegt, nur ausgewählte Felder.
 * Sehen nur Admins (Verwaltung › Admin › Protokoll und Startseite › Einstellungen › Protokoll). Alte Einträge löscht die Zeitsteuerung (Standard 12 Monate).
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const KEEP_DAYS = [90, 180, 365, 730] as const;
const DEFAULT_DAYS = 365;

/* ---------- Einzelheiten aus den Funktionen ---------- */
/** Einzelheit für den Protokolleintrag dieser Anfrage (ohne Protokoll-Hülle: wirkungslos). */
export function note(env: Env, text: string) { if (env.AUDIT && text) env.AUDIT.push(text); }
const SECRET = /pass|secret|token|code|key|hash|salt|smtp|api/i;
type Labels = Record<string, string>;
const show = (v: unknown): string => {
  if (v === true) return 'an'; if (v === false) return 'aus';
  if (v === null || v === undefined || v === '') return 'leer';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') {
    const d = v.match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}:\d{2}))?$/); // Datum (mit Uhrzeit) wie in der Verwaltung
    if (d) return Number(d[3]) + '.' + Number(d[2]) + '.' + d[1] + (d[4] ? ', ' + d[4] + ' Uhr' : '');
    return v.length > 60 || v.includes('\n') ? '' : '„' + v + '“';
  }
  return '';
};
/**
 * Was sich geändert hat, als Zeilen „Bezeichnung: alt → neu“. Eine Ebene tiefer (z. B. meals.veg) wird mitgeprüft.
 * Lange Texte nur als „geändert“, geheime Felder nie. Ohne Bezeichnung in labels: Feldname.
 */
export function noteChanges(env: Env, old: Record<string, unknown>, neu: Record<string, unknown>, labels: Labels = {}, prefix = '') {
  for (const k of new Set([...Object.keys(old || {}), ...Object.keys(neu || {})])) {
    if (SECRET.test(k)) continue;
    const a = (old || {})[k], b = (neu || {})[k], key = prefix + k;
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a)) { noteChanges(env, a as Record<string, unknown>, b as Record<string, unknown>, labels, key + '.'); continue; }
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    // Listen (Räume, Tische, Zimmer …): was dazukam und was wegfiel, statt nur „geändert“
    if (Array.isArray(a) && Array.isArray(b)) {
      const name = (x: unknown) => typeof x === 'string' || typeof x === 'number' ? String(x) : String((x as Record<string, unknown>)?.name ?? (x as Record<string, unknown>)?.label ?? (x as Record<string, unknown>)?.title ?? '');
      const na = a.map(name).filter(Boolean), nb = b.map(name).filter(Boolean), plus = nb.filter(x => !na.includes(x)), minus = na.filter(x => !nb.includes(x)), few = (l: string[]) => l.slice(0, 5).map(x => '„' + x.slice(0, 40) + '“').join(', ') + (l.length > 5 ? ' …' : '');
      const what = [plus.length ? 'neu ' + few(plus) : '', minus.length ? 'entfernt ' + few(minus) : ''].filter(Boolean).join(', ');
      note(env, (labels[key] || key) + ': ' + (what || 'geändert')); continue;
    }
    // Bezeichnung „…|€“: Betrag in Cent als Euro zeigen
    const raw = labels[key] || key, money = raw.endsWith('|€'), label = money ? raw.slice(0, -2) : raw;
    const sa = money && typeof a === 'number' ? euro(a) : show(a), sb = money && typeof b === 'number' ? euro(b) : show(b);
    if (sa && sa === sb) continue; // z. B. Feld neu dazugekommen, aber leer: nichts, was jemand geändert hat
    note(env, sa && sb ? label + ': ' + sa + ' → ' + sb : label + ': geändert');
  }
}

/* ---------- Wer ---------- */
interface Actor { kind: 'admin' | 'orga' | 'system'; name: string }
export async function actorOf(req: Request, env: Env): Promise<Actor | null> {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!t) return null;
  const r = await env.DB.prepare(`SELECT s.kind, s.label, a.username FROM sessions s
      LEFT JOIN admins a ON s.kind = 'admin' AND a.id = COALESCE(s.admin_id, 1) AND a.pw_hash != ''
      WHERE s.token_hash = ? AND s.expires_ms > ?`).bind(await sha256Hex(t), Date.now()).first<{ kind: string; label: string | null; username: string | null }>();
  if (r?.kind === 'admin' && r.username) return { kind: 'admin', name: r.username };
  if (r?.kind === 'orga') return { kind: 'orga', name: r.label ? 'Orga-Link „' + r.label + '“' : 'Orga-Link' };
  return null;
}

/* ---------- Was: Regeln je Adresse ---------- */
type B = Record<string, any>;
interface Ctx { env: Env; con?: ConRow; m: RegExpMatchArray; b: B; res?: B }
interface Rule {
  re: RegExp; area: string;
  /** Text des Eintrags (darf Ziel und Felder aus der Anfrage nennen) */
  action: string | ((c: Ctx) => string | Promise<string>);
  /** Ziel vor der Anfrage ermitteln (danach ist es z. B. gelöscht) */
  target?: (c: Ctx) => Promise<string>;
  /** Einzelheiten aus ausgewählten Feldern der Anfrage bzw. der Antwort */
  detail?: (c: Ctx) => string;
  /** auch ohne Sitzung mitschreiben (Einrichtung, Passwort mit Einrichtungscode, Admin-Einladung annehmen, Anmeldung) */
  open?: (c: Ctx) => string;
  /** Einstellungen: Stand vorher/nachher merken, damit „Wiederherstellen“ geht (Änderungshistorie) */
  undo?: UndoKind;
}
const yn = (v: unknown) => v ? 'ja' : 'nein';
const euro = (c: unknown) => typeof c === 'number' ? (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + symbol() : '';
const quote = (s: unknown) => s ? '„' + String(s).slice(0, 80) + '“' : '';
const STATUS: Record<string, string> = { pending: 'eingegangen', confirmed: 'angemeldet', waitlist: 'Warteliste', ghost: 'geghostet', cancelled: 'storniert' };
const regTarget = async (c: Ctx) => {
  const r = await c.env.DB.prepare(`SELECT g.ref_no, p.first_name, p.last_name FROM registrations g LEFT JOIN registrants p ON p.registration_id = g.id AND p.sort = 0 WHERE g.id = ?`)
    .bind(c.m[1]).first<{ ref_no: number; first_name: string; last_name: string }>();
  if (!r || !c.con) return 'Anmeldung';
  const pre = (await loadRegSettings(c.env, c.con)).refPrefix;
  return 'Anmeldung ' + (pre ? pre + '-' : '') + String(r.ref_no).padStart(4, '0') + (r.first_name ? ' (' + r.first_name + ' ' + r.last_name + ')' : '');
};
const regPersonTarget = async (c: Ctx) => {
  const r = await c.env.DB.prepare('SELECT first_name, last_name FROM registrants WHERE id = ?').bind(c.m[1]).first<{ first_name: string; last_name: string }>();
  return r ? r.first_name + ' ' + r.last_name : 'Person';
};
const boardTarget = async (c: Ctx) => (await c.env.DB.prepare('SELECT name FROM people WHERE id = ?').bind(c.m[1]).first<{ name: string }>())?.name || 'Person';
const accountTarget = async (c: Ctx) => {
  const a = await c.env.DB.prepare('SELECT username, first_name, last_name FROM accounts WHERE id = ?').bind(String(c.b.id ?? '')).first<{ username: string; first_name: string; last_name: string }>();
  return a ? a.first_name + ' ' + a.last_name + ' (' + a.username + ')' : 'unbekannt';
};
const conTarget = async (c: Ctx) => {
  const r = c.b.slug ? await c.env.DB.prepare('SELECT name FROM cons WHERE slug = ?').bind(String(c.b.slug)).first<{ name: string }>() : null;
  return r ? '„' + r.name + '“' : quote(c.b.slug);
};
const regFields = (b: B) => [
  b.status !== undefined ? 'Status: ' + (STATUS[b.status] || b.status) : '',
  b.paid !== undefined ? 'Bezahlt: ' + yn(b.paid) + (b.paid && typeof b.paidAmount === 'number' ? ' (' + euro(b.paidAmount) + ')' : '') : '',
  b.helper !== undefined ? 'Helfer, ohne Kosten: ' + yn(b.helper) : '',
  b.amountOverride !== undefined ? 'Betrag: ' + (b.amountOverride === null || b.amountOverride === '' ? 'berechnet' : euro(b.amountOverride)) : '',
  b.orgaNote !== undefined ? 'Orga-Bemerkung geändert' : '',
  b.billing !== undefined ? 'Rechnungsadresse geändert' : '', // ohne die Anschrift selbst
  b.refunded !== undefined ? 'Zurückgezahlt: ' + yn(b.refunded) + (b.refunded && typeof b.refundAmount === 'number' ? ' (' + euro(b.refundAmount) + ')' : '') : '',
].filter(Boolean).join('\n');

const CON_RULES: Rule[] = [
  // Anmeldung
  { re: /^orga\/anmeldung\/einstellungen$/, area: 'Anmeldung', action: 'Einstellungen der Anmeldung gespeichert', undo: 'reg' },
  { re: /^orga\/anmeldung\/entscheiden$/, area: 'Anmeldung', action: c => (c.b.decision === 'zusage' ? 'Zusage' : c.b.decision === 'warteliste' ? 'Warteliste' : 'Entscheidung') + ' für ' + (n => n + (n === 1 ? ' Anmeldung' : ' Anmeldungen'))(Array.isArray(c.b.ids) ? c.b.ids.length : 0), detail: c => c.b.subject ? 'Betreff: ' + quote(c.b.subject) : '' },
  { re: /^orga\/anmeldung\/warteliste$/, area: 'Anmeldung', action: c => c.b.reset ? 'Warteliste wieder nach Anmeldezeitpunkt sortiert' : 'Warteliste umsortiert' },
  { re: /^orga\/anmeldung\/reg\/([0-9a-f-]{36})\/delete$/, area: 'Anmeldung', target: regTarget, action: c => (c as any).t + ' gelöscht' },
  { re: /^orga\/anmeldung\/reg\/([0-9a-f-]{36})\/mail$/, area: 'Anmeldung', target: regTarget, action: c => 'Mail an ' + (c as any).t, detail: c => c.b.subject ? 'Betreff: ' + quote(c.b.subject) : '' },
  { re: /^orga\/anmeldung\/reg\/([0-9a-f-]{36})\/auskunft\/senden$/, area: 'Anmeldung', target: regTarget, action: c => 'Datenauskunft geschickt: ' + (c as any).t, detail: c => c.res?.to ? 'an ' + c.res.to : '' },
  { re: /^orga\/anmeldung\/reg\/([0-9a-f-]{36})\/zugang$/, area: 'Anmeldung', target: regTarget, action: c => 'Pinnwand-Zugang geschickt: ' + (c as any).t },
  { re: /^orga\/anmeldung\/reg\/([0-9a-f-]{36})\/buchung$/, area: 'Anmeldung', target: regTarget, action: c => (c as any).t + ' bearbeitet' },
  { re: /^orga\/anmeldung\/reg\/([0-9a-f-]{36})\/eingang$/, area: 'Anmeldung', target: regTarget, action: c => (c as any).t + ': Zahlung aus dem Kontoauszug übernommen', detail: c => 'Eingang: ' + euro(c.b.cents) + ' am ' + String(c.b.day).split('-').reverse().join('.') },
  { re: /^orga\/anmeldung\/reg\/([0-9a-f-]{36})$/, area: 'Anmeldung', target: regTarget, action: c => (c as any).t + ' geändert', detail: c => regFields(c.b) },
  { re: /^orga\/anmeldung\/person\/([0-9a-f-]{36})\/zugang-zuruecksetzen$/, area: 'Anmeldung', target: regPersonTarget, action: c => 'Pinnwand-Zugang zurückgesetzt: ' + (c as any).t },
  { re: /^orga\/anmeldung\/person\/([0-9a-f-]{36})\/(zimmer|checkin|pinnwand|angaben|essen|helfer)$/, area: 'Anmeldung', target: regPersonTarget,
    action: c => (c as any).t + ': ' + ({ zimmer: 'Zimmer zugewiesen', checkin: 'Ankunft', pinnwand: 'Pinnwand verknüpft', angaben: 'Angaben geändert', essen: 'Essen geändert', helfer: 'Helfer geändert' } as Record<string, string>)[c.m[2]] },
  // Rechnungen (Einzelheiten mit Nummer kommen aus rechnung.ts)
  { re: /^orga\/rechnungen\/(aussteller|einstellungen)$/, area: 'Rechnungen', action: c => c.m[1] === 'aussteller' ? 'Rechnungsaussteller geändert' : 'Rechnungs-Einstellungen geändert' },
  { re: /^orga\/rechnungen\/hinweis$/, area: 'Rechnungen', action: 'Hinweis zu den Finanzfunktionen bestätigt' },
  { re: /^orga\/rechnungen\/erstellen$/, area: 'Rechnungen', action: 'Rechnung erstellt' },
  { re: /^orga\/rechnungen\/[0-9a-f-]{36}\/(stornieren|senden)$/, area: 'Rechnungen', action: c => c.m[1] === 'senden' ? 'Rechnung per Mail verschickt' : 'Rechnung storniert' },
  { re: /^orga\/anmeldung\/zimmer-zuweisen$/, area: 'Übernachtung & Zimmer', action: 'Zimmer zugeordnet (Zimmerplan)' },
  { re: /^orga\/anmeldung\/(zimmerarten|zimmer)\/([0-9a-f-]{36})\/delete$/, area: 'Übernachtung & Zimmer', action: c => (c.m[1] === 'zimmer' ? 'Zimmer' : 'Zimmerart') + ' gelöscht' },
  { re: /^orga\/anmeldung\/(zimmerarten|zimmer)(\/[0-9a-f-]{36})?$/, area: 'Übernachtung & Zimmer', action: c => (c.m[1] === 'zimmer' ? 'Zimmer' : 'Zimmerart') + (c.m[2] ? ' geändert' : ' angelegt') + (c.b.name ? ': ' + quote(c.b.name) : '') },
  { re: /^orga\/anmeldung\/nachrechnen$/, area: 'Anmeldung', action: c => c.b.keep === true ? 'Betrag 0 festgelegt' : 'Beträge nachgerechnet' },
  { re: /^orga\/anmeldung\/zugang-alle$/, area: 'Anmeldung', action: 'Pinnwand-Zugänge an alle Bezahlten geschickt' },
  // Einladungen, Rundmail, Textbausteine
  { re: /^orga\/einladungen$/, area: 'Einladungen', action: c => 'Einladungen in die Warteschlange' + (typeof c.res?.queued === 'number' ? ': ' + c.res.queued : ''), detail: c => (c.b.from ? 'Quelle: ' + c.b.from + '\n' : '') + (c.b.subject ? 'Betreff: ' + quote(c.b.subject) : '') },
  { re: /^orga\/einladungen\/senden$/, area: 'Einladungen', action: c => 'Einladungen weiter verschickt' + (typeof c.res?.sent === 'number' ? ': ' + c.res.sent : '') },
  { re: /^orga\/einladungen\/manuell$/, area: 'Einladungen', action: c => c.b.mode === 'link' ? 'Einladungslink erzeugt' : 'Von Hand eingeladen' + (typeof c.res?.queued === 'number' ? ': ' + c.res.queued : ''),
    detail: c => [Array.isArray(c.b.entries) ? c.b.entries.slice(0, 10).map((e: B) => String(e?.email ?? '')).join(', ') + (c.b.entries.length > 10 ? ' …' : '') : '', c.b.helper ? 'als Helfer' : ''].filter(Boolean).join('\n') },
  { re: /^orga\/rundmail\/probe$/, area: 'Rundmail', action: 'Probemail an sich selbst', detail: c => c.b.subject ? 'Betreff: ' + quote(c.b.subject) : '' },
  { re: /^orga\/rundmail\/senden$/, area: 'Rundmail', action: 'Rundmail weiter verschickt' },
  { re: /^orga\/rundmail$/, area: 'Rundmail', action: c => 'Rundmail verschickt' + (typeof c.res?.queued === 'number' ? ' an ' + c.res.queued : ''), detail: c => c.b.subject ? 'Betreff: ' + quote(c.b.subject) : '' },
  { re: /^orga\/textbausteine\/loeschen$/, area: 'Textbausteine', action: 'Textbaustein gelöscht' },
  { re: /^orga\/textbausteine$/, area: 'Textbausteine', action: c => 'Textbaustein gespeichert' + (c.b.name ? ': ' + quote(c.b.name) : '') },
  // Pinnwand
  { re: /^orga\/settings$/, area: 'Con', action: 'Con-Einstellungen gespeichert', undo: 'con' },
  { re: /^orga\/module$/, area: 'Module', action: 'Module geändert', undo: 'con' },
  { re: /^orga\/rooms$/, area: 'Pinnwand', action: 'Raumliste gespeichert', undo: 'places' },
  { re: /^orga\/tische$/, area: 'Pinnwand', action: 'Tischliste gespeichert', undo: 'places' },
  { re: /^orga\/raumplan\/(bild|loeschen|plaetze|skizze)$/, area: 'Pinnwand', action: c => ({ bild: 'Raumplan hochgeladen', loeschen: 'Raumplan gelöscht', plaetze: 'Tische auf dem Raumplan platziert', skizze: 'Raumskizze gespeichert' } as Record<string, string>)[c.m[1]]
    + (c.res?.room ? ': ' + quote(c.res.room) : '') },
  { re: /^orga\/messages\/delete$/, area: 'Pinnwand', action: 'Mitteilung gelöscht' },
  { re: /^orga\/messages$/, area: 'Pinnwand', action: c => 'Mitteilung ' + (c.b.id ? 'geändert' : 'veröffentlicht'), detail: c => c.b.title ? quote(c.b.title) : '' },
  { re: /^orga\/meals$/, area: 'Con', action: 'Essensplan gespeichert', undo: 'con' },
  { re: /^orga\/mealpolls\/([0-9a-f-]{36})\/delete$/, area: 'Pinnwand', action: 'Rückfrage zum Essen gelöscht' },
  { re: /^orga\/mealpolls$/, area: 'Pinnwand', action: c => (c.b.signup ? 'Mahlzeiten-Abfrage der Anmeldung ' : 'Rückfrage zum Essen ') + (c.b.id ? 'geändert' : 'angelegt') + (c.b.title ? ': ' + quote(c.b.title) : '') },
  { re: /^orga\/schnellauswahl$/, area: 'Pinnwand', action: 'Schnellauswahl gespeichert', undo: 'con' },
  { re: /^orga\/people\/create$/, area: 'Pinnwand', action: c => 'Person angelegt' + (c.b.name ? ': ' + quote(c.b.name) : '') },
  { re: /^orga\/people\/([0-9a-f-]{36})\/(pin|rename|remove-pin|delete)$/, area: 'Pinnwand', target: boardTarget,
    action: c => (c as any).t + ': ' + ({ pin: 'PIN gesetzt', rename: 'umbenannt', 'remove-pin': 'PIN entfernt', delete: 'gelöscht' } as Record<string, string>)[c.m[2]] },
  // Kochen, Rezepte
  { re: /^orga\/kochen\/(eintrag|eintrag-loeschen|rezept|rezept-loeschen)$/, area: 'Kochen & Einkaufen',
    action: c => ({ eintrag: 'Eintrag gespeichert', 'eintrag-loeschen': 'Eintrag gelöscht', rezept: 'Rezept gespeichert', 'rezept-loeschen': 'Rezept gelöscht' } as Record<string, string>)[c.m[1]] + (c.b.title ? ': ' + quote(c.b.title) : '') },
  { re: /^orga\/kueche\/links$/, area: 'Küche', action: c => 'Küchen-Link erstellt (' + (c.b.names ? 'mit' : 'ohne') + ' Namen)' + (c.b.label ? ': ' + quote(c.b.label) : '') },
  { re: /^orga\/kueche\/links\/delete$/, area: 'Küche', action: 'Küchen-Link gesperrt' },
  { re: /^orga\/kueche\/zaehlung$/, area: 'Küche', action: c => c.b.full === true ? 'Küche zählt in vollen Tagen' : 'Küche zählt genau nach An- und Abreise' },
  { re: /^orga\/kueche\/allergie$/, area: 'Küche', action: 'Allergie-Angabe geändert' }, // ohne Inhalt: Gesundheitsangaben gehören nicht ins Protokoll
  { re: /^orga\/kueche\/allergie-loeschen$/, area: 'Küche', action: 'Allergie-Angabe gelöscht' },
  { re: /^orga\/rezeptsammlung\/(speichern|loeschen|zuruecksetzen)$/, area: 'Rezeptsammlung',
    action: c => 'Rezept ' + ({ speichern: 'gespeichert', loeschen: 'gelöscht bzw. ausgeblendet', zuruecksetzen: 'auf das Original zurückgesetzt' } as Record<string, string>)[c.m[1]] + (c.b.title ? ': ' + quote(c.b.title) : '') },
  // Admin-Bereich der Con
  { re: /^orga\/keys$/, area: 'Orga-Links', action: c => 'Orga-Link erstellt' + (c.b.label ? ': ' + quote(c.b.label) : '') },
  { re: /^orga\/keys\/delete$/, area: 'Orga-Links', action: 'Orga-Link gesperrt' },
  { re: /^orga\/keys\/show$/, area: 'Orga-Links', action: 'Orga-Link angezeigt' },
  { re: /^orga\/datenschutz\/automatik$/, area: 'Daten nach der Con', action: c => ({ regs: 'Anmeldedaten', board: 'Pinnwand-Daten', sensitive: 'Sensible Daten', messages: 'Private Nachrichten' } as Record<string, string>)[String(c.b.step)] +
    ' automatisch löschen: ' + (Number(c.b.days) ? Number(c.b.days) + (Number(c.b.days) === 1 ? ' Tag' : ' Tage') + ' nach der Con' : 'aus') },
  { re: /^orga\/datenschutz\/(anmeldungen|pinnwand|sensibel|nachrichten)$/, area: 'Daten nach der Con', action: c => ({ anmeldungen: 'Anmeldedaten', pinnwand: 'Pinnwand-Daten', sensibel: 'Sensible Daten', nachrichten: 'Private Nachrichten' } as Record<string, string>)[c.m[1]] + ' gelöscht' },
];
const API_RULES: Rule[] = [
  { re: /^\/api\/setup$/, area: 'Admin', action: 'Instanz eingerichtet', open: c => String(c.b.username || 'admin').toLowerCase() },
  { re: /^\/api\/admin\/login$/, area: 'Admin', action: 'Angemeldet', open: c => String(c.b.username || '').toLowerCase() },
  { re: /^\/api\/admin\/reset$/, area: 'Admin', action: 'Passwort des Haupt-Admins mit dem Einrichtungscode zurückgesetzt', open: () => 'Einrichtungscode' },
  { re: /^\/api\/admin\/invite\/accept$/, area: 'Admins', action: 'Admin-Einladung angenommen', open: c => String(c.b.username || 'neuer Admin').toLowerCase() },
  { re: /^\/api\/admin\/auskunft$/, area: 'Datenauskunft', action: c => 'Selbstauskunft: ' + (c.b.mode === 'ask' ? 'ein Admin verschickt sie' : 'geht sofort automatisch raus') },
  { re: /^\/api\/admin\/auskunft\/(senden|erledigt)$/, area: 'Datenauskunft', action: c => c.m[1] === 'senden' ? 'Angeforderte Datenauskunft geschickt' : 'Anfrage zur Datenauskunft als erledigt abgehakt', detail: c => c.res?.to ? 'an ' + c.res.to : '' },
  { re: /^\/api\/admin\/password$/, area: 'Admin', action: 'Eigenes Passwort geändert' },
  { re: /^\/api\/admin\/username$/, area: 'Admin', action: c => 'Benutzername geändert' + (c.b.username ? ' in ' + quote(c.b.username) : '') },
  { re: /^\/api\/admin\/2fa\/(enable|disable|recovery)$/, area: 'Admin', action: c => ({ enable: 'Zwei-Faktor eingeschaltet', disable: 'Zwei-Faktor ausgeschaltet', recovery: 'Neue Wiederherstellungscodes' } as Record<string, string>)[c.m[1]] },
  { re: /^\/api\/admin\/admins\/(add|relink|delete)$/, area: 'Admins', action: c => ({ add: 'Admin eingeladen', relink: 'Neuer Einladungslink für Admin', delete: 'Admin entfernt' } as Record<string, string>)[c.m[1]] + (c.b.username ? ': ' + quote(c.b.username) : '') },
  { re: /^\/api\/admin\/konten\/modus$/, area: 'Teilnehmer-Konten', action: c => 'Zwei-Faktor für Teilnehmende: ' + (({ off: 'aus', optional: 'freiwillig', required: 'Pflicht' } as Record<string, string>)[String(c.b.mode)] || '') },
  { re: /^\/api\/admin\/konten\/(zuruecksetzen|loeschen)$/, area: 'Teilnehmer-Konten', target: accountTarget,
    action: c => (c.m[1] === 'loeschen' ? 'Konto gelöscht: ' : 'Zugang zurückgesetzt: ') + (c as any).t },
  { re: /^\/api\/admin\/mail$/, area: 'E-Mail-Versand', action: c => c.b.off === true ? 'E-Mail-Versand ausgeschaltet' : 'E-Mail-Versand eingerichtet' + (c.b.kind ? ' (' + c.b.kind + ')' : ''), detail: c => typeof c.b.perDay === 'number' ? 'Tagesgrenze: ' + c.b.perDay : '' },
  { re: /^\/api\/admin\/mail\/test$/, area: 'E-Mail-Versand', action: 'Testmail verschickt' },
  { re: /^\/api\/admin\/theme$/, area: 'Admin', action: c => 'Farbschema der Startseite' + (c.b.theme ? ': ' + c.b.theme : '') },
  { re: /^\/api\/admin\/leistung$/, area: 'Admin', action: c => {
    const h = c.b.hours;
    if (!h) return 'Datenbank-Turbo ausgeschaltet';
    return 'Datenbank-Turbo eingeschaltet: ' + (h === 'unlimited' ? 'unbegrenzt' : h === 1 ? '1 Stunde' : h === 24 ? '1 Tag' : Number(h) / 24 + ' Tage');
  } },
  { re: /^\/api\/admin\/land$/, area: 'Admin', action: c => c.b.land ? 'Land des Veranstalters: ' + ((LAND as Record<string, { name: string }>)[String(c.b.land)]?.name || '') : 'Postanschrift für Einladungs-Mails geändert' },
  { re: /^\/api\/admin\/sprache$/, area: 'Admin', action: c => 'Sprache für alle: ' + (c.b.lang === 'en' ? 'Englisch' : 'Deutsch') },
  { re: /^\/api\/admin\/github$/, area: 'Admin', action: 'GitHub-Verknüpfung (Update holen) geändert' },
  { re: /^\/api\/admin\/update-ausblenden$/, area: 'Admin', action: c => c.b.version ? 'Update-Hinweis für Version ' + c.b.version + ' ausgeblendet' : 'Update-Hinweis wieder eingeblendet' },
  { re: /^\/api\/admin\/verbrauch$/, area: 'Admin', action: c => c.b.limits ? 'Grenzen für die Verbrauchsanzeige geändert' : c.b.off === true ? 'Schlüssel für die Verbrauchsanzeige entfernt' : 'Schlüssel für die Verbrauchsanzeige hinterlegt' },
  { re: /^\/api\/admin\/finanzhinweis$/, area: 'Rechnungen', action: 'Hinweis zu den Finanzfunktionen bestätigt' },
  { re: /^\/api\/admin\/finanzamt\/stornieren$/, area: 'Rechnungen', action: 'Rechnung storniert' },
  { re: /^\/api\/admin\/sicherung\/monatlich$/, area: 'Admin', action: c => 'Zusätzlich je eine Sicherung pro Monat: ' + (c.b.on === true ? 'an' : 'aus') },
  { re: /^\/api\/admin\/archiv-loeschen$/, area: 'Admin', action: c => 'Archivierte Cons automatisch löschen: ' + (c.b.months ? 'nach ' + c.b.months + ' Monaten' : 'aus') },
  { re: /^\/api\/admin\/protokoll\/einstellungen$/, area: 'Protokoll', action: c => 'Protokoll aufbewahren: ' + (c.b.days ? Math.round(Number(c.b.days) / 30) + ' Monate' : '') },
  { re: /^\/api\/cons$/, area: 'Cons', action: c => 'Con angelegt: ' + quote(c.b.name) },
  { re: /^\/api\/cons\/status$/, area: 'Cons', target: conTarget, action: c => 'Con ' + (c as any).t + ': ' + (({ active: 'veröffentlicht', draft: 'Entwurf', archived: 'archiviert' } as Record<string, string>)[String(c.b.status)] || String(c.b.status)) },
  { re: /^\/api\/cons\/delete$/, area: 'Cons', target: conTarget, action: c => 'Con ' + (c as any).t + ' gelöscht' },
];

/* ---------- Schreiben ---------- */
async function write(env: Env, e: { actor: Actor; con?: { id: string; name: string } | null; area: string; action: string; detail?: string; undo?: Undo | null }): Promise<number> {
  const r = await env.DB.prepare('INSERT INTO audit_log (ms, actor_kind, actor, con_id, con_name, area, action, detail, undo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(Date.now(), e.actor.kind, e.actor.name.slice(0, 120), e.con?.id ?? null, e.con?.name ?? '', e.area, e.action.slice(0, 300), (e.detail || '').slice(0, 2000),
      e.undo ? JSON.stringify(e.undo) : null).run();
  return Number(r.meta.last_row_id) || 0;
}
/** Eintrag des Systems (Zeitsteuerung): z. B. „Erinnerung an 5 Eingeladene verschickt“. Fehler werden nur geloggt. */
export async function logSystem(env: Env, area: string, action: string, detail = '', con?: { id: string; name: string } | null, undo?: Undo | null) {
  try { await write(env, { actor: { kind: 'system', name: 'System' }, con, area, action, detail, undo }); } catch (e) { console.error('Protokoll', e); }
}

async function around(req: Request, env: Env, scope: Scope, run: () => Promise<Response>): Promise<Response> {
  if (req.method !== 'POST') return run();
  // Modul „Protokoll“ bei dieser Con ausgeschaltet: nichts mitschreiben
  if (scope.con && !modulesOf(scope.con).protokoll) return run();
  const rules = scope.kind === 'con' ? CON_RULES : API_RULES;
  let rule: Rule | undefined, m: RegExpMatchArray | null = null;
  for (const r of rules) { m = scope.path.match(r.re); if (m) { rule = r; break; } }
  if (!rule || !m) return run();
  let ctx: Ctx & { t?: string }, actor: Actor | null = null;
  try {
    let b: B = {};
    try { b = await req.clone().json() as B; } catch { /* kein JSON */ }
    ctx = { env, con: scope.con, m, b: b && typeof b === 'object' ? b : {} };
    actor = await actorOf(req, env);
    if (!actor && !rule.open) return run();   // Teilnehmende und Fremde: nicht ins Protokoll
    if (rule.target) ctx.t = await rule.target(ctx);
  } catch (e) { console.error('Protokoll', e); return run(); }
  // Einstellungen: Stand vorher (für „Wiederherstellen“); scheitert das, wird trotzdem gespeichert
  let before: Record<string, unknown> | null = null;
  if (rule.undo && scope.con) { try { before = await readState(env, scope.con.id, rule.undo); } catch (e) { console.error('Protokoll', e); } }
  env.AUDIT = [];
  const res = await run();
  if (!res.ok) return res;
  try {
    if (/json/.test(res.headers.get('content-type') || '')) { try { ctx.res = await res.clone().json() as B; } catch { /* egal */ } }
    if (ctx.res?.need2fa || (ctx.res?.ok === false && (ctx.res.ask || ctx.res.years))) return res; // Passwort stimmte, angemeldet ist noch niemand; Rechnungen: nur nachgefragt, nichts geändert
    const who = actor || { kind: 'admin' as const, name: rule.open!(ctx) || 'unbekannt' };
    const action = typeof rule.action === 'string' ? rule.action : await rule.action(ctx);
    const detail = [rule.detail ? rule.detail(ctx) : '', ...env.AUDIT].filter(Boolean).join('\n');
    const undo = before && rule.undo && scope.con ? diffState(rule.undo, before, await readState(env, scope.con.id, rule.undo)) : null;
    await write(env, { actor: who, con: scope.con ? { id: scope.con.id, name: scope.con.name } : null, area: rule.area, action, detail, undo });
  } catch (e) { console.error('Protokoll', e); }
  return res;
}

/* ---------- Änderungshistorie (Admins und Orga-Links der Con) ---------- */
export const historyList = listHistory;
/** Wiederherstellen; der Eintrag dazu ist selbst wieder rückgängig zu machen. Nur, wenn das Modul Protokoll an ist (siehe Modul-Adressen). */
export const historyRestore = (req: Request, env: Env, con: ConRow) => restoreHistory(req, env, con, async (u, action) => {
  const who = (await actorOf(req, env)) || { kind: 'orga' as const, name: 'Orga' };
  return write(env, { actor: who, con: { id: con.id, name: con.name }, area: 'Änderungshistorie', action, undo: u });
});

/* ---------- Ansehen (nur Admins) ---------- */
async function requireAdmin(req: Request, env: Env) {
  const a = await actorOf(req, env);
  if (a?.kind !== 'admin') fail(401, 'Das Protokoll sehen nur Admins.');
}
const keepDays = async (env: Env) => {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'audit_days'").first<{ value: string }>();
  const n = Number(r ? JSON.parse(r.value) : DEFAULT_DAYS);
  return (KEEP_DAYS as readonly number[]).includes(n) ? n : DEFAULT_DAYS;
};
const PAGE = 100, CHUNK = 1000, SCAN = 5000;
/** Für die Suche: Groß/klein, Umlaute und ß gleich behandeln (wie fold() in der Verwaltung). */
const foldText = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/([aou])e/g, '$1');
async function list(req: Request, env: Env, url: URL) {
  await requireAdmin(req, env);
  const lang = await langOf(req, env);
  const p = url.searchParams, where: string[] = [], vals: unknown[] = [];
  // Demo-Besucher sehen nicht, was die echten Admins getan haben (sonst stünden deren Namen da)
  const visitor = isDemo(env) && (await actorOf(req, env))?.name === DEMO_USER;
  if (visitor) { where.push("(actor_kind != 'admin' OR actor = ?)"); vals.push(DEMO_USER); }
  let con = p.get('con') || '';
  // aus der Verwaltung einer Con: Kürzel statt id
  if (p.get('slug')) con = (await env.DB.prepare('SELECT id FROM cons WHERE slug = ?').bind(p.get('slug')).first<{ id: string }>())?.id || '_keine';
  if (con === '_instanz') where.push('con_id IS NULL'); else if (con) { where.push('con_id = ?'); vals.push(con); }
  if (p.get('area')) { where.push('area = ?'); vals.push(p.get('area')); }
  if (p.get('actor')) { where.push('actor = ?'); vals.push(p.get('actor')); }
  const q = foldText((p.get('q') || '').trim().slice(0, 80));
  const before = Number(p.get('before') || 0);
  if (before > 0) { where.push('id < ?'); vals.push(before); }
  type Row = { id: number; ms: number; actor_kind: string; actor: string; con_id: string | null; con_name: string; area: string; action: string; detail: string };
  const read = async (limit: number, below = 0) => { const c = below ? [...where, 'id < ?'] : where;
    return (await env.DB.prepare(`SELECT id, ms, actor_kind, actor, con_id, con_name, area, action, detail FROM audit_log ${c.length ? 'WHERE ' + c.join(' AND ') : ''} ORDER BY id DESC LIMIT ${limit}`)
      .bind(...vals, ...(below ? [below] : [])).all<Row>()).results; };
  // Gesucht wird hier statt in der Datenbank: Gespeichert ist Deutsch, auf Englisch sieht man die Übersetzung – gefunden wird beides, auch ohne Umlaute.
  // Höchstens SCAN Einträge je Abruf; bleibt etwas übrig, geht es mit „Ältere laden“ (next) dort weiter.
  let rows: Row[] = [], next = 0;
  if (!q) { rows = await read(PAGE + 1); if (rows.length > PAGE) next = rows[PAGE - 1].id; }
  else for (let seen = 0, below = 0; ;) {
    const part = await read(CHUNK, below); seen += part.length;
    for (const r of part) if (rows.length <= PAGE && foldText([r.action, r.detail, r.actor, r.con_name, r.area, ...(lang === 'en' ? [auditText(r.action, lang), auditLines(r.detail || '', lang), auditText(r.area, lang), r.actor_kind === 'admin' ? '' : auditText(r.actor, lang)] : [])].join('\n')).includes(q)) rows.push(r);
    if (rows.length > PAGE) { next = rows[PAGE - 1].id; break; }
    if (part.length < CHUNK) break;
    below = part[part.length - 1].id; if (seen >= SCAN) { next = below; break; }
  }
  const [areas, actors, cons] = await Promise.all([
    env.DB.prepare('SELECT DISTINCT area FROM audit_log ORDER BY area').all<{ area: string }>(),
    env.DB.prepare('SELECT DISTINCT actor FROM audit_log' + (visitor ? " WHERE actor_kind != 'admin' OR actor = '" + DEMO_USER + "'" : '') + ' ORDER BY actor').all<{ actor: string }>(),
    env.DB.prepare("SELECT con_id, MAX(con_name) AS name FROM audit_log WHERE con_id IS NOT NULL GROUP BY con_id ORDER BY MAX(ms) DESC").all<{ con_id: string; name: string }>(),
  ]);
  return json({
    entries: rows.slice(0, PAGE).map(r => ({ id: r.id, ms: r.ms, actorKind: r.actor_kind, actor: r.actor_kind === 'admin' ? r.actor : auditText(r.actor, lang), conId: r.con_id, conName: r.con_name,
      area: auditText(r.area, lang), action: auditText(r.action, lang), detail: auditLines(r.detail || '', lang) })),
    // Filter: gesucht wird nach dem gespeicherten (deutschen) Wert, angezeigt die Übersetzung
    more: next > 0, next, areas: areas.results.map(x => x.area), actors: actors.results.map(x => x.actor),
    names: Object.fromEntries([...areas.results.map(x => x.area), ...actors.results.map(x => x.actor).filter(a => /^(Orga-Link|System)/.test(a))].map(x => [x, auditText(x, lang)])),
    cons: cons.results.map(x => ({ id: x.con_id, name: x.name })), keepDays: await keepDays(env), keepOptions: KEEP_DAYS,
  });
}
async function saveKeep(req: Request, env: Env) {
  await requireAdmin(req, env);
  const n = Number((await readBody(req)).days);
  if (!(KEEP_DAYS as readonly number[]).includes(n)) fail(400, 'Aufbewahrung: ungültige Auswahl.');
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('audit_days', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(n)).run();
  return json({ ok: true, keepDays: n });
}
/** Zeitsteuerung: Einträge älter als die Aufbewahrung löschen. */
export async function purgeOld(env: Env, now = Date.now()) {
  const r = await env.DB.prepare('DELETE FROM audit_log WHERE ms < ?').bind(now - (await keepDays(env)) * 864e5).run();
  return r.meta.changes || 0;
}

export const protokoll: Module = {
  id: 'protokoll',
  title: 'Protokoll',
  api: { 'GET /api/admin/protokoll': list, 'POST /api/admin/protokoll/einstellungen': saveKeep },
  around,
  scheduled: async env => { await purgeOld(env); },
};
