/*
 * Platzhalter für den Datenschutztext, die die App aus den Einstellungen füllt (statt [eckiger Klammern] zum Ausfüllen):
 * Abfragen bei Übernachtung, Tarife, Selbstversorger, Namensregel der Pinnwand, Erinnerungen, Mail-Anbieter, Standort der Datenbank,
 * automatisches Löschen archivierter Cons, Aufbewahrung des Protokolls und „Stand“.
 * Ändert die Orga später eine Einstellung, stimmt der Text sofort wieder. Leere Werte (Stelle trifft nicht zu)
 * lassen Satzteile weg; besteht eine Aufzählungszeile nur daraus, fällt sie ganz weg (siehe fillText).
 */
import type { Env } from './env';
import { type ConRow } from './con';
import type { RegSettings } from './module/anmeldung/registration';
import { modulesOf } from './modulkatalog';
import { nameModeOf } from './names';
import { cookSettings } from './module/selbstversorger/cooking';
import { parseCfg } from './mailsend';
import { payWays } from './zahlwege';
import { land } from './land';
import { isDemo, DEMO_MAIL } from './demo/demo-basis';
import { type Lang, tf } from './i18n/i18n';

const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MON_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Einstellungen der Instanz, die der Text braucht – in einer Abfrage. */
async function instance(env: Env) {
  const { results, meta } = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('mail', 'archive_delete_months', 'audit_days', 'finanz_aufbewahrung', 'backup_monthly')").all<{ key: string; value: string }>();
  const get = (k: string) => results.find(r => r.key === k)?.value;
  const months = Number(get('archive_delete_months') || 0), days = Number(get('audit_days') ? JSON.parse(get('audit_days')!) : 365);
  let ret = 0; try { ret = Number(JSON.parse(get('finanz_aufbewahrung') || '{}').years); } catch { /* keine Frist */ }
  return { region: String((meta as { served_by_region?: string })?.served_by_region || ''), monthly: !!get('backup_monthly'), retention: Number.isInteger(ret) && ret >= 1 && ret <= 30 ? ret : 0, mail: isDemo(env) ? DEMO_MAIL : parseCfg(get('mail')), archiveMonths: Number.isInteger(months) && months > 0 ? months : 0, auditDays: [90, 180, 365, 730].includes(days) ? days : 365 };
}

/** Wo Cloudflare die Datenbank gerade betreibt (meta.served_by_region) – das ist noch keine Zusage. */
export const DB_REGIONS: Record<string, string> = { WEUR: 'Westeuropa', EEUR: 'Osteuropa', ENAM: 'Osten Nordamerikas', WNAM: 'Westen Nordamerikas', APAC: 'Asien und Pazifik', OC: 'Ozeanien' };
/** „Die Datenbank ist …“: „fest in der EU“ nur, wenn der Rechtsraum beim Veröffentlichen nachgesehen wurde (tools/veroeffentlichen.mjs). Sonst nur, was sicher ist: die momentane Region; leer = selbst eintragen. */
function databasePlace(env: Env, region: string, T: (k: string, ...a: (string | number)[]) => string): string {
  if (env.DB_JURISDICTION === 'eu') return T('fest in der EU gespeichert');
  if (!DB_REGIONS[region]) return '';
  return env.DB_JURISDICTION === 'none' ? T('zurzeit in dieser Region gespeichert: {*}. Der Ort ist nicht fest zugesichert', T(DB_REGIONS[region])) : T('zurzeit in dieser Region gespeichert: {*}', T(DB_REGIONS[region]));
}

export async function privacyValues(env: Env, con: ConRow, s: RegSettings, L: Lang): Promise<Record<string, string>> {
  const T = (k: string, ...a: (string | number)[]) => tf(k, L, ...a), inst = await instance(env), mods = modulesOf(con);
  // Übernachtung: Geschlecht (mit „divers“, falls angeboten) und Rauchen – nur, was wirklich abgefragt wird
  const gender = s.overnight && s.askGender !== false, smoker = s.overnight && s.askSmoker !== false;
  const zimmer = gender && smoker ? T(s.genderDiverse ? 'bei Übernachtung: Geschlecht (weiblich, männlich, divers) und – freiwillig – ob du rauchst; beides nur für die Zimmerverteilung' : 'bei Übernachtung: Geschlecht (weiblich, männlich) und – freiwillig – ob du rauchst; beides nur für die Zimmerverteilung')
    : gender ? T(s.genderDiverse ? 'bei Übernachtung: Geschlecht (weiblich, männlich, divers) – nur für die Zimmerverteilung' : 'bei Übernachtung: Geschlecht (weiblich, männlich) – nur für die Zimmerverteilung')
    : smoker ? T('bei Übernachtung – freiwillig –, ob du rauchst; nur für die Zimmerverteilung') : '';
  // Tarife: Namen wie eingetragen (Eingabe der Orga, nicht übersetzt)
  const tariffs = mods.zahlung && s.payment !== false ? (s.tariffs || []).map(t => t.label).filter(Boolean) : [];
  const cook = !!mods.selbstversorger && cookSettings(con).selfCater;
  const invoicing = !!mods.rechnung && !!mods.zahlung && s.payment !== false;
  const nick = nameModeOf(con) === 'nick';
  const reminders = s.access === 'phase' ? (s.remindDays || []).length : 0;
  const m = inst.mail;
  const mailer = !m ? '' : m.kind === 'appsscript' ? T('das Google-Konto der Orga (Google Ireland Ltd. bzw. Google LLC, USA; Data Privacy Framework)')
    : m.kind === 'brevo' ? T('Brevo (Sendinblue SAS, Frankreich)') : m.kind === 'mailjet' ? T('Mailjet SAS (Frankreich)')
    : m.kind === 'mailgun' ? T(m.region === 'us' ? 'Mailgun Technologies Inc. (USA; Data Privacy Framework)' : 'Mailgun Technologies Inc. (Server in der EU)')
    : m.kind === 'smtp' && m.host === 'smtp.protonmail.ch' ? T(['DE', 'AT'].includes(land()) ? 'Proton AG (Schweiz; Angemessenheitsbeschluss der EU-Kommission)' : 'Proton AG (Schweiz)') : ''; // SMTP sonst: Anbieter unbekannt
  // PayPal, Wero, eigene Wege: eigene Verantwortliche. Sitz von PayPal nur nennen, wo er belegt ist (EWR: Luxemburg)
  const ways = mods.zahlung && s.payment !== false ? payWays(s, 0) : [], services = ways.filter(w => w.kind !== 'other').map(w => w.kind === 'card' ? T('Kartenzahlung über {*}', new URL(w.link).hostname) : w.name + (w.kind === 'paypal' && ['DE', 'AT'].includes(land()) ? ' (PayPal (Europe) S.à r.l. et Cie, S.C.A., Luxemburg)' : ''));
  const linked = [...services, ...ways.filter(w => w.kind === 'other' && w.link).map(w => w.name)];
  const auditMonths = Math.round(inst.auditDays / 30.4);
  const stand = s.privacyStand && /^\d{4}-\d{2}$/.test(s.privacyStand) ? s.privacyStand : '';
  return {
    'Angaben Zimmer': zimmer,
    'Angaben Tarif': tariffs.length ? T('den Tarif, den du wählst ({*}) – nur für den Preis', tariffs.join(', ')) : '',
    'Tarif sensibel': tariffs.length ? T(' und der gewählte Tarif') : '',
    // Rechnungen (Modul „Rechnungen“ an): Rechnungsadresse und ausgestellte Rechnung; Aufbewahrung
    'Angaben Rechnung': invoicing ? T('auf Wunsch für eine Rechnung: Name, Firma oder Verein, Anschrift, USt-IdNr. und deine Referenz; dazu die ausgestellte Rechnung (Nummer, Datum, Positionen, Beträge, Empfänger)') : '',
    'Aufbewahrung Rechnungen': invoicing ? (inst.retention ? T('Rechnungen (Nummer, Datum, Beträge, Name und Anschrift des Empfängers) bewahren wir {*} auf (gerechnet ab dem Ende des Kalenderjahres, in dem sie ausgestellt wurden) und löschen sie danach automatisch. Die Rechnungsadresse in deiner Anmeldung löschen wir wie die übrigen Anmeldedaten nach der Con; die ausgestellte Rechnung bleibt für die Aufbewahrungsfrist erhalten und kann nicht geändert werden.', inst.retention === 1 ? T('ein Jahr') : T('{*} Jahre', inst.retention)) : T('Rechnungen (Nummer, Datum, Beträge, Name und Anschrift des Empfängers) bewahren wir auf, solange das Gesetz es verlangt (in Deutschland meist 8 bis 10 Jahre). Die Rechnungsadresse in deiner Anmeldung löschen wir wie die übrigen Anmeldedaten nach der Con; die ausgestellte Rechnung bleibt für die Aufbewahrungsfrist erhalten und kann nicht geändert werden.')) : '',
    'Angaben Mitkochen': cook ? T(', ob du mitkochst und was bzw. was du mitbestellst') : '',
    'Hinweis Mitkochen': cook ? ' ' + T('Wer bei einer Mahlzeit mitkocht und was, steht für alle auf der Pinnwand; Bestellwünsche mit Namen sieht nur die Orga.') : '',
    'Angaben Pinnwand-Name': nick ? T('ein Nickname – er ist dein Name auf der Pinnwand; Vor- und Nachname werden dort nicht abgefragt')
      : T('dein Vor- und Nachname (damit dich die Pinnwand wiedererkennt) und freiwillig ein Nickname; angezeigt werden nur dein Vorname mit den ersten Buchstaben des Nachnamens (z. B. „Anna Al.“) und der Nickname'),
    'Anzeige Pinnwand-Name': nick ? T('auf der Pinnwand erscheinst du mit deinem Nickname') : T('auf der Pinnwand erscheinst du als Vorname mit den ersten Buchstaben des Nachnamens (z. B. „Anna Al.“), mit Nickname in Klammern'),
    'Einladungs-Erinnerungen': reminders === 1 ? T(' (je Con höchstens eine Erinnerung, solange die Anmeldung nur für Eingeladene offen ist)')
      : reminders > 1 ? T(' (je Con höchstens {*} Erinnerungen, solange die Anmeldung nur für Eingeladene offen ist)', reminders) : '',
    'Mail-Anbieter': mailer,
    'Standort Datenbank': databasePlace(env, inst.region, T),
    'Zahlungsdienste': linked.length ? T('Bezahlung über {*} (nur wenn du diesen Weg wählst): Dabei verarbeitet der Anbieter deine Zahlungsdaten in eigener Verantwortung, nach seiner Datenschutzerklärung. Die App überträgt nichts dorthin, erst dein Tipp auf den Link öffnet die Seite des Anbieters. Wir sehen Name, Betrag und Nachricht deiner Zahlung.', linked.join(', ')) : '',
    'Löschung Archiv': inst.archiveMonths ? ' ' + T(inst.archiveMonths === 1 ? 'Die ganze Con wird einen Monat nach dem Archivieren automatisch gelöscht; nur Zahlungsunterlagen bleiben erhalten.' : 'Die ganze Con wird {*} Monate nach dem Archivieren automatisch gelöscht; nur Zahlungsunterlagen bleiben erhalten.', ...(inst.archiveMonths === 1 ? [] : [inst.archiveMonths])) : '',
    'Löschung Protokoll': T('nach {*} Monaten', auditMonths),
    'Löschung Sicherungen': T(inst.monthly ? 'nach 7 Tagen (eine je Monat nach 6 Monaten)' : 'nach 7 Tagen'),
    'Stand': stand ? T('Stand: {*}', (L === 'en' ? MON_EN : MON)[Number(stand.slice(5, 7)) - 1] + ' ' + stand.slice(0, 4)) : '',
  };
}
