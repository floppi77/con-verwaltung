import type { ConRow } from './con';

/**
 * Module je Con: was es gibt, wozu es dient, was es braucht. Gespeichert wird in cons.settings.modules nur,
 * was ausgeschaltet ist ({ flohmarkt: false }); fehlt ein Eintrag, ist das Modul an (Standard: alles an).
 * Wirksam ist ein Modul nur, wenn auch alles an ist, was es braucht – „Anmeldung aus“ schaltet so z. B.
 * Zimmer, Konten, Einladungen und Rundmail mit aus, ohne deren eigene Einstellung zu ändern.
 * Daten bleiben beim Ausschalten erhalten. Module, die davon abhängen, gehen mit aus und müssen einzeln wieder eingeschaltet werden.
 * Ausnahme DEFAULT_OFF: Diese Module sind erst an, wenn jemand sie einschaltet (gespeichert wird dann { rechnung: true }) –
 * so bleibt eine neue Funktion nach „Update holen“ bei bestehenden Cons aus.
 */
export const MODULE_IDS = ['pinnwand', 'chat', 'spiele', 'wunschspiele', 'flohmarkt', 'statistik', 'spielpartner', 'programm', 'meinplan', 'schnellauswahl', 'raeume', 'anmeldung', 'zimmer', 'zahlung', 'konten', 'einladungen', 'rundmail',
  'essen', 'selbstversorger', 'rezepte', 'rechnung', 'ausgaben', 'protokoll'] as const;
export type ModuleId = typeof MODULE_IDS[number];
/** Module, die ohne ausdrückliches Einschalten aus sind. */
export const DEFAULT_OFF = new Set<ModuleId>(['rechnung', 'ausgaben']);
const defaultOn = (id: ModuleId) => !DEFAULT_OFF.has(id);
export interface ModuleInfo { id: ModuleId; area: string; title: string; ic: string; /** ein kurzer Satz für die Übersicht */ short: string; /** Einzelheiten, erst nach „Mehr“ */ desc: string; needs: ModuleId[]; needsAny?: ModuleId[] }

export const MODULE_INFO: ModuleInfo[] = [
  { id: 'pinnwand', area: 'Pinnwand', ic: '📌', title: 'Pinnwand', needs: [],
    short: 'Spieltische eröffnen und mitspielen',
    desc: 'Spieltische eröffnen und mitspielen, Warteliste, Räume, Schnellauswahl, Personen und PINs, Mitteilungen, Infos und Aushang, live auf allen Geräten und mit Push-Nachrichten. Aus: Die Con nutzt nur die Anmeldung.' },
  { id: 'chat', area: 'Pinnwand', ic: '💬', title: 'Tisch-Chat', needs: ['pinnwand'],
    short: 'Absprachen direkt am Spieltisch',
    desc: 'Kurze Absprachen direkt am Spieltisch, z. B. wer das Spiel mitbringt oder ob noch jemand Regeln erklärt.' },
  { id: 'spiele', area: 'Pinnwand', ic: '📦', title: 'Mitgebrachte Spiele', needs: ['pinnwand'],
    short: 'Wer bringt welches Spiel mit?',
    desc: 'Wer bringt welches Spiel mit? Mit „Will ich spielen“ zeigt eine Heatmap, worauf die meisten Lust haben.' },
  { id: 'wunschspiele', area: 'Pinnwand', ic: '🌟', title: 'Wunschspiele', needs: ['spiele'],
    short: 'Spiele wünschen und dafür abstimmen',
    desc: 'Welche Spiele wünscht ihr euch? Andere stimmen mit „Will ich auch“ ab; wer das Spiel hat, tippt „Bring ich mit“. Dann steht es bei den mitgebrachten Spielen und die Wünschenden bekommen Bescheid.' },
  { id: 'flohmarkt', area: 'Pinnwand', ic: '🏷️', title: 'Flohmarkt', needs: ['pinnwand'],
    short: 'Spiele verkaufen, verschenken, tauschen',
    desc: 'Spiele verkaufen, verschenken oder tauschen, mit privaten Nachrichten zwischen Anbietenden und Interessierten.' },
  { id: 'statistik', area: 'Pinnwand', ic: '📊', title: 'Statistik', needs: ['pinnwand'],
    short: 'Was gespielt wurde und wer mit wem',
    desc: 'Was kam auf den Tisch, wie viele haben mitgespielt, wer mit wem? Für alle sichtbar, besonders schön nach der Con.' },
  { id: 'spielpartner', area: 'Pinnwand', ic: '🤝', title: 'Spielpartner finden', needs: ['pinnwand'],
    short: 'Mitspielende und passende Tische finden',
    desc: '„Ich suche eine Runde“: Zeit, Spielarten, Schwierigkeit, Regelerklärung. Die Pinnwand schlägt passende Tische vor; wer einen Tisch eröffnet hat, sieht die Suchenden (mit Anzeigenamen) und lädt sie ein.' },
  { id: 'programm', area: 'Pinnwand', ic: '📅', title: 'Programm', needs: ['pinnwand'],
    short: 'Begrüßung, Turniere oder Quiz mit Uhrzeit',
    desc: 'Programmpunkte wie Begrüßung, Turniere oder Quiz stehen in den Infos, als kleine Banner zwischen den Tischen, in „Mein Plan“ und im Kalender. Aus: Wer kein festes Programm hat, sieht nichts davon.' },
  { id: 'meinplan', area: 'Pinnwand', ic: '🗓️', title: 'Mein Plan & Kalender', needs: ['pinnwand'],
    short: 'Eigene Partien, Essen und Programm',
    desc: '„Mein Plan“ auf der Pinnwand: eigene Partien, Warteliste, Essen und Programm auf einen Blick, auch offline, mit Kalender-Abo fürs Handy.' },
  { id: 'schnellauswahl', area: 'Pinnwand', ic: '⚡', title: 'Schnellauswahl', needs: ['pinnwand'],
    short: 'Knöpfe für häufige Spiele beim Eröffnen',
    desc: 'Knöpfe beim Tisch eröffnen für Kneipenquiz, Clocktower, Fillergames, Werwölfe und eigene Spiele mit Standardwerten. Aus: Tische werden nur von Hand eingetragen.' },
  { id: 'raeume', area: 'Pinnwand', ic: '🚪', title: 'Räume & Tische', needs: ['pinnwand'],
    short: 'Raum- und Tischliste, Raumpläne, QR-Codes',
    desc: 'Raum- und Tischliste beim Tisch eröffnen, Raumübersicht auf der Pinnwand, Tischaufsteller mit QR-Code, Raumpläne und Raumskizzen. Aus: Tische haben nur Spiel, Zeit und Plätze. Das genügt für einen Spieleabend in einem Raum.' },
  { id: 'anmeldung', area: 'Anmeldung', ic: '📝', title: 'Anmeldung', needs: [],
    short: 'Formular, Plätze, Warteliste, Ankunft',
    desc: 'Anmeldeformular mit Begleitpersonen, Plätzen, Warteliste, Preisen, Zahlung und Stornoregel; Anmeldungen bearbeiten, Ankunft abhaken, Listen und Namensschilder. Aus: Die Con nutzt nur die Pinnwand.' },
  { id: 'zimmer', area: 'Anmeldung', ic: '🛏️', title: 'Übernachtung & Zimmer', needs: ['anmeldung'],
    short: 'Zimmerarten, Zimmerwahl, Zimmerplan',
    desc: 'Anmeldung mit Übernachtung: Zimmerarten, Belegung, Zimmerwahl und Zimmerplan, auf Wunsch automatisch verteilt. Aus: Jeder kümmert sich selbst um die Übernachtung.' },
  { id: 'zahlung', area: 'Anmeldung', ic: '💶', title: 'Preise & Zahlung', needs: ['anmeldung'],
    short: 'Preise, Tarife, Zahlungswege, Storno',
    desc: 'Preise je Nacht oder Tag, mit und ohne Verpflegung, Tarife (z. B. Kinder, Mitglieder), Zahlungsinfo mit Verwendungszweck und QR-Code, „bezahlt“ abhaken oder mit dem Kontoauszug abgleichen, Stornoregel und Zahlungserinnerung. Aus: Die Teilnahme ist kostenlos, das Konto für die Pinnwand kommt schon mit der Zusage.' },
  { id: 'konten', area: 'Anmeldung', ic: '🪪', title: 'Teilnehmer-Konten', needs: ['anmeldung', 'pinnwand'],
    short: 'Zugang zur Pinnwand per Link aus der Mail',
    desc: 'Wer bezahlt hat (ohne „Preise & Zahlung“ schon mit der Zusage), bekommt per Mail einen Link, der direkt an der Pinnwand anmeldet. Dann kann die Pinnwand nur für Angemeldete offen sein. Gilt für künftige Cons weiter.' },
  { id: 'einladungen', area: 'Kommunikation', ic: '✉️', title: 'Einladungen', needs: ['anmeldung'],
    short: 'Frühere oder neue Leute per Mail einladen',
    desc: 'Frühere Teilnehmende (mit Einwilligung) oder neue Leute einladen; Einladungscon „nur mit Einladung“ bzw. „erst Einladung, dann alle“ mit Erinnerung.' },
  { id: 'rundmail', area: 'Kommunikation', ic: '📨', title: 'Rundmail', needs: ['anmeldung'],
    short: 'Mail an alle oder an eine Auswahl',
    desc: 'Mail an alle Angemeldeten oder eine Auswahl, z. B. Zahlungserinnerung oder Infos zur Anreise, mit Textbausteinen.' },
  { id: 'essen', area: 'Essen', ic: '🍽️', title: 'Essen', needs: [], needsAny: ['pinnwand', 'anmeldung'],
    short: 'Essensplan, Rückfragen, Übersicht für die Küche',
    desc: 'Essensplan mit Zeiten und Gerichten, Fragen zum Essen bei der Anmeldung und auf der Pinnwand, Übersicht für die Küche mit Allergien.' },
  { id: 'selbstversorger', area: 'Essen', ic: '🧑‍🍳', title: 'Kochen & Einkaufen', needs: ['essen'],
    short: 'Wer kocht, Rezepte, Einkaufsliste',
    desc: 'Für Selbstversorger-Cons: wer kocht oder bestellt je Mahlzeit, Rezepte, Einkaufsliste und Kochplan zum Drucken.' },
  { id: 'rezepte', area: 'Essen', ic: '📖', title: 'Rezeptsammlung', needs: ['selbstversorger'],
    short: 'Rezeptvorlagen und eigene Rezepte',
    desc: 'Rezeptvorlagen und eigene Rezepte mit Allergenen und kleiner Kochanleitung, direkt in „Kochen & Einkaufen“ übernehmen.' },
  { id: 'rechnung', area: 'Anmeldung', ic: '🧾', title: 'Rechnungen', needs: ['zahlung'],
    short: 'Nummerierte Rechnungen als PDF',
    desc: 'Rechnungen als PDF (deutsch, englisch für Großbritannien oder USA): fortlaufend nummeriert, mit Steuerhinweis, ansehen, drucken, per Mail verschicken und stornieren. Ausgestellte Rechnungen lassen sich nicht ändern, nur stornieren. Aus (Standard): keine Rechnungen. Keine Steuerberatung, bitte prüf die Angaben selbst.' },
  { id: 'ausgaben', area: 'Verwaltung', ic: '💶', title: 'Ausgaben', needs: [],
    short: 'Kosten und Belege erfassen, nur für Admins',
    desc: 'Kosten im Blick behalten, auch bei privaten Cons. Nur Admins. Unabhängig von Anmeldung und Rechnungen. Beim Ausschalten bleiben Ausgaben und Belege im Finanzexport erhalten.' },
  { id: 'protokoll', area: 'Verwaltung', ic: '📜', title: 'Protokoll', needs: [],
    short: 'Wer was geändert hat, nur für Admins',
    desc: 'Wer hat wann was geändert: Admins, Orga-Links und System. Nur Admins sehen es. Aus: Änderungen an dieser Con werden nicht protokolliert.' },
];
const BY = new Map(MODULE_INFO.map(m => [m.id, m]));
export const isModuleId = (v: unknown): v is ModuleId => typeof v === 'string' && BY.has(v as ModuleId);

/** Eigene Einstellung (an/aus) je Modul, ohne Abhängigkeiten. */
export function moduleChoice(con: Pick<ConRow, 'settings'>): Record<ModuleId, boolean> {
  let m: Record<string, unknown> = {};
  try { const s = JSON.parse(con.settings || '{}'); if (s.modules && typeof s.modules === 'object') m = s.modules; } catch { /* alles an */ }
  return Object.fromEntries(MODULE_IDS.map(id => [id, defaultOn(id) ? m[id] !== false : m[id] === true])) as Record<ModuleId, boolean>;
}
/** Wirksam an: selbst an und alles, was es braucht, ebenfalls wirksam an. */
export function effective(choice: Record<ModuleId, boolean>): Record<ModuleId, boolean> {
  const out = {} as Record<ModuleId, boolean>;
  const on = (id: ModuleId, seen = new Set<ModuleId>()): boolean => {
    if (id in out) return out[id];
    if (seen.has(id)) return false;
    seen.add(id);
    const m = BY.get(id)!;
    const v = choice[id] && m.needs.every(n => on(n, seen)) && (!m.needsAny || m.needsAny.some(n => on(n, seen)));
    return (out[id] = v);
  };
  for (const id of MODULE_IDS) on(id);
  return out;
}
/** Auswahl aus einer Anfrage (Modul → an/aus; fehlt = Standard). Ergebnis: nur die Abweichungen vom Standard (so wird
 *  gespeichert: ausgeschaltete Standard-Module als false, eingeschaltete DEFAULT_OFF-Module als true) und ob
 *  mindestens Pinnwand oder Anmeldung wirksam an bleibt. Unbekannte Schlüssel zählen nicht. */
export function choiceFromInput(raw: Record<string, unknown>): { off: Record<string, boolean>; ok: boolean } {
  const choice = Object.fromEntries(MODULE_IDS.map(id => [id, defaultOn(id) ? raw[id] !== false : raw[id] === true])) as Record<ModuleId, boolean>;
  const active = effective(choice);
  return { off: deviations(choice), ok: active.pinnwand || active.anmeldung };
}
/** Was von der Voreinstellung abweicht – das wird in cons.settings.modules gespeichert. */
export const deviations = (choice: Record<ModuleId, boolean>): Record<string, boolean> =>
  Object.fromEntries(MODULE_IDS.filter(id => choice[id] !== defaultOn(id)).map(id => [id, choice[id]]));
/** Wirksame Module einer Con (zum Prüfen, Ausblenden und für die Pinnwand-Daten). */
export const modulesOf = (con: Pick<ConRow, 'settings'>) => effective(moduleChoice(con));
export const moduleOn = (con: Pick<ConRow, 'settings'>, id: ModuleId) => modulesOf(con)[id];
/**
 * SQL: Zahlung erledigt – bezahlt, kostenlos, oder die Con nutzt „Preise & Zahlung“ nicht (dann zählt schon die Zusage;
 * auch für Anmeldungen, die noch aus der Zeit mit Preisen einen Betrag haben). r = Kürzel der Tabelle registrations mit Punkt, z. B. 'g.'.
 */
export const paidOkSql = (r: string) => `(${r}paid_ms IS NOT NULL OR COALESCE(${r}amount_override, ${r}amount) = 0
  OR (SELECT json_extract(COALESCE(NULLIF(pc.settings, ''), '{}'), '$.modules.zahlung') FROM cons pc WHERE pc.id = ${r}con_id) = 0)`;
/** Dasselbe für eine geladene Anmeldung. */
export const paidOk = (con: Pick<ConRow, 'settings'>, g: { paid_ms: number | null; amount: number; amount_override: number | null }) =>
  g.paid_ms !== null || (g.amount_override ?? g.amount) === 0 || !modulesOf(con).zahlung;

/**
 * Zu welchem Modul gehört eine Adresse der Con (/api/c/<kürzel>/<rest>)? null = Kern (immer erreichbar):
 * Con-Einstellungen, Orga-Links, Daten nach der Con, Textbausteine (für Zusagen und Rundmail), Stand der
 * Anmelde-Einstellungen für die Verwaltung (GET orga/anmeldung), Module selbst.
 * Reihenfolge zählt: das Genauere zuerst.
 */
const ROUTES: [RegExp, ModuleId][] = [
  // Chat, Spiele, Flohmarkt, Statistik
  [/^(tables\/[0-9a-f-]{36}\/chat|chat\/unread)$/, 'chat'],
  [/^games\/wish(\/|$)/, 'wunschspiele'],
  [/^games(\/|$)/, 'spiele'],
  [/^market(\/|$)/, 'flohmarkt'],
  [/^stats$/, 'statistik'],
  [/^runde(\/|$)/, 'spielpartner'],
  [/^orga\/historie(\/|$)/, 'protokoll'],
  [/^(raumplan|orga\/raumplan)\//, 'raeume'],
  [/^(orga\/rooms|orga\/tische)(\/|$)/, 'raeume'], // orga/qr bleibt Pinnwand: auch der Aushang braucht QR-Codes
  [/^orga\/programm(\/|$)/, 'programm'],
  [/^orga\/schnellauswahl(\/|$)/, 'schnellauswahl'],
  [/^plan(\/|$)/, 'meinplan'],
  // Essen
  [/^orga\/(kochen)(\/|$)/, 'selbstversorger'],
  [/^orga\/rezeptsammlung(\/|$)/, 'rezepte'],
  [/^(kueche|meals|orga\/meals|orga\/mealpolls|orga\/kueche|orga\/essensfragen)(\/|$)/, 'essen'],
  // Konten (Pinnwand-Zugang aus der Anmeldung)
  [/^(konto\/|anmeldung\/pinnwand$|orga\/anmeldung\/zugang-alle$|orga\/anmeldung\/reg\/[0-9a-f-]{36}\/zugang$|orga\/anmeldung\/person\/[0-9a-f-]{36}\/zugang-zuruecksetzen$)/, 'konten'],
  // Zimmer
  [/^orga\/anmeldung\/(zimmerarten|zimmer|zimmer-vorschlag|zimmer-zuweisen)(\/|$)/, 'zimmer'],
  [/^orga\/anmeldung\/person\/[0-9a-f-]{36}\/zimmer$/, 'zimmer'],
  // Einladungen, Rundmail
  [/^(orga\/einladungen|einladung)(\/|$)/, 'einladungen'],
  [/^orga\/rundmail(\/|$)/, 'rundmail'],
  // Rechnungen
  [/^(orga\/rechnungen|anmeldung\/rechnung)(\/|$)/, 'rechnung'],
  [/^orga\/ausgaben(\/|$)/, 'ausgaben'],
  // Anmeldung (GET orga/anmeldung ist Kern: Stand für die Verwaltung)
  [/^(anmeldung|orga\/anmeldung\/.+)(\/|$)/, 'anmeldung'],
  // Pinnwand
  // Direktnachrichten (an Tisch-Ersteller, zu mitgebrachten Spielen) gehören zur Pinnwand
  [/^(board|live|identify|me|seen|people|name|tables|dm|push|pin-reset|orga\/rooms|orga\/tische|orga\/messages|orga\/schnellauswahl|orga\/people|orga\/qr|orga\/programm|plan|ics)(\/|$)/, 'pinnwand'],
];
export function routeModule(rest: string): ModuleId | null {
  for (const [re, id] of ROUTES) if (re.test(rest)) return id;
  return null;
}
export const MODULE_OFF_MSG = (id: ModuleId) => '„' + BY.get(id)!.title + '“ ist bei dieser Con ausgeschaltet.';
