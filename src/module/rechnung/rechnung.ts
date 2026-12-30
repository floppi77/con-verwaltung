import { type EventRow, paymentParts } from '../../geldfluss';
import { modulesOf } from '../../modulkatalog';
import { addedTotals, totals, taxOptions, invoiceDate, manualLines, deductAdvance, optionalRate, type TaxOptions } from './tax';
import { currency, money } from '../../currency';
/**
 * Modul „Rechnungen“: ordentliche Rechnungen als PDF (deutsch, englisch für Großbritannien oder USA).
 *  - Aussteller (Verein/Firma) gilt für die ganze Instanz (settings 'rechnung_aussteller'), Steuer, Ausführung und Texte je Con (cons.settings.rechnung).
 *  - Jede Rechnung ist ein unveränderlicher Schnappschuss in `invoices`; Korrektur nur per Stornorechnung. Die Nummer wird
 *    in derselben Abfolge vergeben wie die Rechnung angelegt wird (fortlaufend je Jahr, keine Lücken, keine Doppelten).
 *  - Rechnungen bleiben beim Löschen von Anmeldungen, „Daten nach der Con“ und beim Löschen einer Con erhalten.
 * Keine Steuerberatung: Die Angaben (Steuerart, Hinweistexte) prüft der Aussteller selbst.
 */
import type { Env } from '../../env';
import { sha256Hex } from '../../crypto';
import { ApiError, json, needSeen, readBody } from '../../http';
import { type ConRow, orgaOf, requireOrga } from '../../con';
import { line, multiline } from '../../rules';
import { datePlus, zonedParts } from '../../tz';
import { actorOf, note } from '../protokoll/protokoll';
import { refText, regOf, registrationsForInvoice, billOf, typesOf } from '../anmeldung/signup';
import { loadRegSettings } from '../anmeldung/registration';
import { type InvLine, type Issuer, type Recipient, type Snapshot, type Variant, VARIANTS, hasAccount, invoicePdf } from './layout';
import { checkCode } from './echtheit';
import { certFingerprint, cmsSign, signingKey } from './signatur';
import { billingOf } from './billing';
import { invoiceMail } from './mailtext';
import { cleanAccountNo, cleanRouting, cleanSortCode, isQrIban } from '../../girocode';
import { land, landChosen, rules } from '../../land';
import { confirmNotice, noticeState, requireNotice } from '../../finanz-hinweis';
import { loadForm } from '../../rechtsform';
import { payWays } from '../../zahlwege';
import { addedTax, basePersonCost, mealRule, personCost } from '../anmeldung/registration';
import { type MarginCfg, type Rates, type TaxSplit, TRAVEL, coverOf, marginIn, ratedLines, ratesIn, sharesFor, splitIn, spread, travelOf } from './leistung';
import { slipOf } from './zahlteil';
import { eInvoiceHint, toBusiness } from './erechnung';
import pkg from '../../../package.json';
import { shows, unprintable } from '../../pdf';
import { isDemo } from '../../demo/demo-basis';
import { marginCsv, marginFile } from '../../finanzamt';
import { marginView } from '../../marge';
import { keptTax, taxChange, taxOnCancel, taxShift } from '../../euer';
import { EMAIL, mailBudget, mailCfg, sendMail } from '../../mail';

/* ---------- Einstellungen ---------- */
const ISSUER_KEY = 'rechnung_aussteller';
export interface IssuerCfg extends Issuer { numberPrefix: string }
const EMPTY_ISSUER: IssuerCfg = { name: '', address: '', email: '', phone: '', website: '', taxNo: '', vatId: '', bank: '', iban: '', bic: '', footer: '', sortCode: '', accountNo: '', routing: '', numberPrefix: 'RE-{JJJJ}-' };
export interface InvoiceCfg extends TaxOptions { variant: Variant; taxMode: 'none' | 'rate' | 'margin'; taxRate: number; taxNote: string; zeroNote?: string; dueDays: number; intro: string; outro: string; auto: 'off' | 'confirm' | 'paid';
  /** Automatik: true = vorbereiten und auf die Freigabe warten, false = gleich raus (nur mit gültigem autoOk), leer = Con von vor 0.98.5, rechnet weiter wie bisher */
  approve?: boolean; autoOk?: string; split?: TaxSplit; margin?: MarginCfg }
const DEFAULT_CFG: InvoiceCfg = { variant: 'de', taxMode: 'none', taxRate: 19, taxNote: '', dueDays: 14, intro: '', outro: '', auto: 'off' };
/** Vorgaben, solange nichts gespeichert ist: Ausführung und Steuersatz passend zum Land des Veranstalters. */
const defaultCfg = (): InvoiceCfg => ({ ...DEFAULT_CFG, variant: land() === 'GB' ? 'en-GB' : land() === 'US' ? 'en-US' : 'de', taxRate: rules().tax.rate || DEFAULT_CFG.taxRate });
const INTRO: Record<Variant, string> = {
  de: 'Vielen Dank für Ihre Anmeldung. Wir stellen Ihnen die Teilnahme wie folgt in Rechnung:',
  'en-GB': 'Thank you for registering. We are invoicing your participation as follows:',
  'en-US': 'Thank you for registering. We are invoicing your participation as follows:' };

export async function loadIssuer(env: Env): Promise<IssuerCfg> {
  const r = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(ISSUER_KEY).first<{ value: string }>();
  const empty = { ...EMPTY_ISSUER, numberPrefix: rules().prefix };
  try { return { ...empty, ...(JSON.parse(r?.value || '{}')) }; } catch { return empty; }
}
export function cfgOf(con: Pick<ConRow, 'settings'>): InvoiceCfg {
  let r: Partial<InvoiceCfg> = {};
  try { r = JSON.parse(con.settings || '{}').rechnung || {}; } catch { /* Standard */ }
  const d = defaultCfg();
  return { ...d, ...r, variant: VARIANTS.includes(r.variant as Variant) ? r.variant as Variant : d.variant, auto: r.auto === 'confirm' || r.auto === 'paid' ? r.auto : 'off' };
}
/** Schlüssel gleich sortiert, leere Angaben weggelassen: gleicher Inhalt ergibt immer denselben Text. */
const canon = (x: unknown): string => JSON.stringify(x, (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(e => e[1] !== undefined).sort((a, b) => a[0] < b[0] ? -1 : 1)) : v);
const shortHash = async (x: unknown) => (await sha256Hex(canon(x))).slice(0, 24);
/**
 * Worauf sich „Beispielrechnung geprüft“ bezieht: Rechnungs-Einstellungen, Aussteller, Preise, Land und Steuerstatus. Ändert sich davon etwas,
 * passt die Bestätigung nicht mehr, und neue Rechnungen warten wieder auf die Freigabe.
 */
async function setupHash(env: Env, con: ConRow, cfg: InvoiceCfg, issuer: IssuerCfg) {
  const s = await loadRegSettings(env, con), { night, day } = await priceList(env, con, s);
  const { auto: _a, approve: _b, autoOk: _c, ...rest } = cfgOf({ settings: JSON.stringify({ rechnung: cfg }) }), { numberPrefix: _d, ...from } = issuer; void [_a, _b, _c, _d];
  return shortHash([con.id, landChosen() ? land() : '', currency(), (await loadForm(env))?.steuer || '', rest, from, night, day, s.tariffs, s.wayDiscounts, s.salesTax]);
}
/** Was die Automatik gerade tut: aus · wartet auf Freigabe · schickt gleich · Bestätigung veraltet (wartet) · von früher, schickt ohne Bestätigung. */
export type AutoState = 'off' | 'review' | 'send' | 'stale' | 'legacy';
export async function autoState(env: Env, con: ConRow, cfg = cfgOf(con), issuer?: IssuerCfg): Promise<AutoState> {
  if (cfg.auto === 'off') return 'off';
  if (cfg.approve === undefined) return 'legacy';
  if (cfg.approve) return 'review';
  return cfg.autoOk && cfg.autoOk === await setupHash(env, con, cfg, issuer ?? await loadIssuer(env)) ? 'send' : 'stale';
}
/**
 * Rechnungen, die nach der Automatik schon entstanden sein müssten und noch fehlen: Sie warten auf die Freigabe. Nichts wird dafür gespeichert,
 * die Liste ergibt sich aus den Anmeldungen und ist damit nie veraltet. advance: Teilzahlung, es entsteht die Anzahlungsrechnung.
 */
export async function waitingInvoices(env: Env, con: ConRow, auto = cfgOf(con).auto): Promise<Map<string, { advance: boolean }>> {
  if (auto === 'off') return new Map();
  const { results } = await env.DB.prepare(`SELECT r.id, r.paid_ms IS NOT NULL AND r.refund_ms IS NULL AND r.paid_amount < COALESCE(r.amount_override, r.amount) AS partial
    FROM registrations r WHERE r.con_id = ?1 AND r.status = 'confirmed' AND COALESCE(r.billing, '') != '' AND COALESCE(r.amount_override, r.amount) > 0
      AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.registration_id = r.id AND i.kind = 'invoice' AND i.cancelled_by IS NULL)
      AND (?2 = 'confirm' OR (r.paid_ms IS NOT NULL AND r.refund_ms IS NULL AND COALESCE(r.paid_amount, 1) > 0 AND (COALESCE(r.paid_amount, r.amount_override, r.amount) >= COALESCE(r.amount_override, r.amount)
        OR NOT EXISTS (SELECT 1 FROM invoices i WHERE i.advance_for = r.id AND i.kind = 'invoice' AND i.cancelled_by IS NULL))))
    ORDER BY r.ref_no LIMIT 2000`).bind(con.id, auto).all<{ id: string; partial: number | null }>();
  return new Map(results.map(x => [x.id, { advance: auto === 'paid' && !!x.partial }]));
}
/** Margenbesteuerung für Reiseleistungen kennt die App für Deutschland (§ 25 UStG) und Österreich (§ 23 UStG 1994). */
const marginLand = () => land() === 'DE' || land() === 'AT';
const isMargin = (c: InvoiceCfg) => c.taxMode === 'margin' && !!c.margin;
/** Steuersätze für Kostenzeilen; Einkaufskosten zählen nur, solange die Margenbesteuerung eingeschaltet ist. */
const ratesFor = (c: InvoiceCfg): Rates => ({ taxRate: c.taxRate, nightRate: c.nightRate, dayRate: c.dayRate, split: c.split, margin: isMargin(c) ? c.margin : null });
/** Pflichtangabe auf der Rechnung: § 14a Abs. 6 UStG, § 23 Abs. 8 UStG 1994, englisch nach Art. 226 Nr. 13 MwStSystRL. */
function marginNote(v: Variant, mixed: boolean) {
  const own = land() === 'AT' ? 'Reiseleistungen/Sonderregelung' : 'Sonderregelung für Reisebüros';
  return v === 'de' ? (mixed ? 'Für die Positionen ohne Steuerangabe gilt: ' : '') + own : (mixed ? 'For items without tax: ' : '') + 'Margin scheme – Travel agents (' + own + ')';
}
const issuerReady = (i: IssuerCfg) => shows(i.name) && shows(i.address);

export { cleanAccountNo, cleanRouting, cleanSortCode };
/** Britische VAT gibt es nur mit Land Großbritannien – oder wenn noch kein Land gewählt ist (so galt es vor dieser Einstellung). */
const ukVat = (variant: Variant) => variant === 'en-GB' && (land() === 'GB' || !landChosen());
/**
 * Pflichtnummer des Ausstellers. Ohne sie wird keine Rechnung erstellt:
 *  DE Steuernummer oder USt-IdNr. (§ 14 UStG) · AT UID über 400 € mit Umsatzsteuer (§ 11 UStG) · CH und GB: Steuer darf nur ausweisen, wer registriert ist
 *  (Art. 27 MWSTG; Finance Act 2008, Schedule 41, para. 2).
 */
function needIssuerNo(variant: Variant, cfg: InvoiceCfg, i: IssuerCfg, amount: number) {
  const c = land(), rate = cfg.taxMode !== 'none', vat = i.vatId.trim();
  if (c === 'DE' && (variant === 'de' || landChosen()) && !shows(i.taxNo) && !vat) throw new ApiError(400, 'Für Rechnungen aus Deutschland verlangt die App die Steuernummer oder USt-IdNr. des Ausstellers. Bitte trag sie oben beim Aussteller ein.');
  if (c === 'AT' && rate && !vat && amount > 40000) throw new ApiError(400, 'Rechnungen über 400 € mit Umsatzsteuer brauchen in Österreich die UID-Nummer des Ausstellers. Bitte trag sie oben beim Aussteller ein.');
  if (c === 'CH' && rate && !vat) throw new ApiError(400, 'Mehrwertsteuer darf nur ausweisen, wer im Register der Steuerpflichtigen eingetragen ist. Bitte die MWST-Nummer beim Aussteller eintragen oder „Ohne Steuer“ wählen.');
  if (c === 'GB' && landChosen() && rate && !vat) throw new ApiError(400, 'VAT darf nur ausweisen, wer dafür registriert ist. Bitte die VAT-Nummer beim Aussteller eintragen oder „Ohne Steuer“ wählen.');
}
/**
 * Wer unter „Land & Recht“ angibt, keine Umsatzsteuer auszuweisen (Kleinunternehmer, nicht registriert, steuerfrei), schreibt sie nicht auf Rechnungen: Ein falscher Ausweis kann
 * eine Steuerschuld auslösen (§ 14c UStG, § 11 Abs. 12 und 14 UStG 1994, Art. 27 Abs. 2 MWSTG). Bis der Widerspruch geklärt ist, entsteht keine Rechnung.
 */
const taxClash = (cfg: InvoiceCfg, status: string) => (status === 'klein' || status === 'frei') && cfg.taxMode !== 'none';
function noForbiddenTax(cfg: InvoiceCfg, status = '') {
  if (taxClash(cfg, status)) throw new ApiError(409, 'Unter „Land & Recht“ steht, dass du keine Umsatzsteuer ausweist, in den Rechnungseinstellungen dieser Con ist aber eine Steuer eingestellt. Bitte berichtige eines von beiden, dann geht es weiter.');
}
/** Deutschland und Österreich: Eine Rechnung ohne Umsatzsteuer nennt den Grund (§ 14 Abs. 4 Nr. 8 UStG, § 11 Abs. 1 UStG 1994). In Deutschland gilt das auch für kleine Beträge (§ 33 UStDV). */
const mustSayWhy = (v: Variant) => (land() === 'DE' && (v === 'de' || landChosen())) || land() === 'AT';
const noReason = (cfg: InvoiceCfg) => cfg.taxMode === 'none' && cfg.basis !== 'small' && !shows(cfg.taxNote);
function needReason(cfg: InvoiceCfg, s: Pick<Snapshot, 'variant' | 'groups'>) {
  if (!mustSayWhy(s.variant)) return;
  if (noReason(cfg)) throw new ApiError(409, 'Auf der Rechnung fehlt der Grund, warum sie keine Umsatzsteuer enthält. Bitte wähl ihn in den Rechnungseinstellungen bei „Steuerbefreiung“ oder trag ihn als Hinweis zur Steuer ein.');
  if (s.groups?.some(g => g.rate === 0) && !shows(cfg.zeroNote)) throw new ApiError(409, 'Eine Position steht mit 0 % auf der Rechnung, der Grund dafür fehlt. Bitte trag ihn in den Rechnungseinstellungen bei „Grund für 0 %“ ein.');
}
/** Steht irgendwo 0 %? Dann gehört der Grund auf die Rechnung (§ 14 Abs. 4 Nr. 8 UStG, § 11 Abs. 1 UStG 1994, Art. 226 Nr. 11 MwStSystRL). In den USA steht die Steuer nicht im Preis. */
const needsZeroNote = (c: InvoiceCfg) => land() !== 'US' && (c.taxMode === 'rate' || isMargin(c)) && ratesIn(ratesFor(c)).includes(0);
/** Hinweise ohne Sperre, z. B. eine britische Rechnung mit VAT ohne VAT-Nummer des Ausstellers. */
/** Kein Konto und kein anderer Zahlungsweg. Nur ein Hinweis: Automatische Rechnungen hält er nicht an, die Zahlungsangaben können auch in der Zusage stehen. */
const accountHint = (issuer: IssuerCfg, otherWays: boolean) => issuerReady(issuer) && !hasAccount(issuer) && !otherWays ? ['Beim Rechnungsaussteller fehlt die Kontonummer. Auf offenen Rechnungen steht deshalb nicht, wohin das Geld überwiesen werden soll. Bitte trag sie dort ein.'] : [];
export function invoiceWarnings(variant: Variant, cfg: InvoiceCfg, issuer: IssuerCfg, status = ''): string[] {
  const w: string[] = [];
  if (taxClash(cfg, status)) w.push('Unter „Land & Recht“ steht, dass du keine Umsatzsteuer ausweist, hier ist aber eine Steuer eingestellt. Ein falscher Steuerausweis kann eine Steuerschuld auslösen. Bis das geklärt ist, entsteht keine Rechnung.');
  if (status === 'regel' && cfg.taxMode === 'none') w.push('Unter „Land & Recht“ steht, dass du Umsatzsteuer ausweist, hier ist aber „Ohne Umsatzsteuer“ eingestellt. Bitte klär das vor der nächsten Rechnung.');
  if (needsZeroNote(cfg) && !shows(cfg.zeroNote)) w.push(mustSayWhy(variant) ? 'Eine Leistung steht mit 0 % auf der Rechnung. Dann gehört der Grund dazu, zum Beispiel die Steuerbefreiung oder „durchlaufender Posten“. Bitte trag ihn unter „Steuer“ ein. Vorher entsteht keine Rechnung.' : 'Eine Leistung steht mit 0 % auf der Rechnung. Dann gehört der Grund dazu, zum Beispiel die Steuerbefreiung oder „durchlaufender Posten“. Bitte trag ihn unter „Steuer“ ein.');
  if (mustSayWhy(variant) && noReason(cfg)) w.push('Bitte den Grund für die Steuerbefreiung angeben, er gehört auf die Rechnung. Gemeinnützigkeit allein genügt nicht. Vorher entsteht keine Rechnung.');
  if (isMargin(cfg) && !cfg.margin!.stay && !Object.values(cfg.margin!.types || {}).some(Boolean)) w.push('Es fehlen die Einkaufskosten für die Übernachtung. Ohne sie zählt der ganze Preis als Marge.');
  if (land() === 'AT' && cfg.taxMode !== 'none' && !issuer.vatId.trim()) w.push('Mit Umsatzsteuer gehört in Österreich die UID-Nummer des Ausstellers auf die Rechnung, spätestens über 400 €. Bitte beim Aussteller eintragen.');
  if (currency() === 'CHF' && issuerReady(issuer) && !slipOf(sampleSlip(issuer))) w.push('Für den Schweizer Zahlteil mit QR-Code fehlt etwas: Der Aussteller braucht eine Schweizer IBAN und eine Anschrift mit Postleitzahl und Ort in einer eigenen Zeile.');
  if (ukVat(variant) && cfg.taxMode === 'rate' && currency() !== 'GBP' && !cfg.gbpRate) w.push('Bei britischer VAT in Fremdwährung muss der Steuerbetrag auch in GBP ausgewiesen werden. Bitte vor dem Erstellen den GBP-Kurs eintragen.');
  if (ukVat(variant) && cfg.taxMode === 'rate' && !issuer.vatId.trim()) w.push('Eine britische Rechnung mit VAT braucht die VAT-Nummer des Ausstellers (VAT reg. no.). Bitte trag sie beim Aussteller ein, sonst fehlt sie auf der Rechnung.');
  return w;
}
/** Kleinste Rechnung zum Prüfen, ob ein Zahlteil möglich ist. */
const sampleSlip = (i: IssuerCfg) => ({ kind: 'invoice', gross: 100, paid: null, currency: currency(), land: land(), issuer: i, recipient: { name: '', company: '', address: '' }, number: '1', ref: '' }) as unknown as Snapshot;
/** IBAN prüfen (Länge und Prüfziffer, Modulo 97). Leer ist erlaubt. */
export function cleanIban(v: unknown): string {
  const t = String(v ?? '').replace(/\s+/g, '').toUpperCase();
  if (!t) return '';
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(t)) throw new ApiError(400, 'Die IBAN sieht nicht richtig aus (Länderkennung, 2 Prüfziffern, bis zu 30 Stellen).');
  const n = (t.slice(4) + t.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  let rest = 0; for (const ch of n) rest = (rest * 10 + Number(ch)) % 97;
  if (rest !== 1) throw new ApiError(400, 'Die Prüfziffer der IBAN stimmt nicht. Bitte prüf sie noch einmal.');
  if (isQrIban(t)) throw new ApiError(400, 'Das ist eine QR-IBAN. Bitte die normale IBAN des Kontos eintragen, sonst lehnt die Bank die Zahlung ab.');
  return t.replace(/(.{4})/g, '$1 ').trim();
}
const oneLine = (v: unknown, max: number, label: string) => line(v, max, label, false);

/* ---------- Übersicht und Einstellungen ---------- */
export interface InvRow { advance_for?: string | null; id: string; con_id: string; con_name: string; registration_id: string | null; number: string; year: number; seq: number; kind: string; cancels_id: string | null; cancelled_by: string | null;
  variant: Variant; issued_ms: number; total: number; recipient: string; data: string; sent_ms: number | null; sent_to: string | null; created_ms: number }
const summary = (r: InvRow) => ({ currency: JSON.parse(r.data).currency ?? 'EUR', id: r.id, number: r.number, kind: r.kind, phase: JSON.parse(r.data).phase, registrationId: r.registration_id ?? r.advance_for, issuedMs: r.issued_ms, total: r.total, recipient: r.recipient, variant: r.variant,
  cancelsId: r.cancels_id, cancelledBy: r.cancelled_by, sentMs: r.sent_ms, sentTo: r.sent_to });

/** Preise der Con je Nacht und Tag, mit und ohne Verpflegung: für die Beispielrechnung der Aufteilung nach Leistung. */
async function priceList(env: Env, con: ConRow, s: Awaited<ReturnType<typeof loadRegSettings>>) {
  const types = await typesOf(env, con), map = new Map(types.map(t => [t.id, t])), seen = new Set<string>();
  const of = (stay: 'night' | 'day') => (stay === 'night' && s.overnight === false ? [] : stay === 'day' && s.overnight !== false && !s.dayGuests ? [] : stay === 'night' ? types.map(t => t.id).concat('') : [''])
    .flatMap(lodgingTypeId => (mealRule(s, stay) === 'optional' ? [false, true] : [mealRule(s, stay) === 'required']).map(meals => ({ fed: meals, type: lodgingTypeId, l: basePersonCost(s, map, { stay, days: [con.first_day], lodgingTypeId, meals })[0] })))
    .filter(x => x.l?.sum > 0 && !seen.has(x.l.label) && seen.add(x.l.label)).map(x => ({ label: x.l.label, cents: x.l.unit, fed: x.fed, ...(x.type ? { type: x.type } : {}) }));
  return { night: of('night'), day: of('day'), types: types.map(t => ({ id: t.id, name: t.name })) };
}
/** Welche Teilnahmearten bietet die Con an, und hat jede einen Preis? */
function offersOf(s: Awaited<ReturnType<typeof loadRegSettings>>, prices: Awaited<ReturnType<typeof priceList>>) {
  const of = (on: boolean, list: unknown[]) => !on ? 'off' : list.length ? 'ok' : 'none';
  return { night: of(s.overnight !== false, prices.night), day: of(s.overnight === false || !!s.dayGuests, prices.day) };
}
/** Hinweis zu den Finanzfunktionen bestätigen (finanz-hinweis.ts), von der Seite „Rechnungen“ oder beim Einschalten des Moduls. */
export async function rechnungNotice(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con), b = await readBody(req); if (!who.admin) throw new ApiError(403, 'Das bestätigt nur ein Admin.');
  return confirmNotice(req, env, b);
}
export async function rechnungOverview(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con), issuer = await loadIssuer(env), cfg = cfgOf(con);
  const { results } = await env.DB.prepare('SELECT * FROM invoices WHERE con_id = ? ORDER BY issued_ms DESC, seq DESC LIMIT 2000').bind(con.id).all<InvRow>();
  // Zugesagte Anmeldungen mit Betrag, für die es noch keine gültige Rechnung gibt (Vorschlag für den Empfänger: erste Person)
  const cand = await env.DB.prepare(`SELECT r.id, r.ref_no, r.email,
      CASE WHEN r.paid_ms IS NOT NULL AND r.refund_ms IS NULL THEN r.paid_amount END AS partial, COALESCE(r.amount_override, r.amount) AS amount,
      (SELECT trim(p.first_name || ' ' || p.last_name) FROM registrants p WHERE p.registration_id = r.id ORDER BY p.sort LIMIT 1) AS name
    , r.billing FROM registrations r WHERE r.con_id = ? AND r.status = 'confirmed' AND COALESCE(r.amount_override, r.amount) > 0
      AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.registration_id = r.id AND i.kind = 'invoice' AND i.cancelled_by IS NULL)
    ORDER BY r.ref_no LIMIT 2000`).bind(con.id).all<{ id: string; ref_no: number; partial: number | null; email: string; amount: number; name: string; billing: string }>();
  const regs = await loadRegSettings(env, con), state = regs.payment === false ? 'off' : await autoState(env, con, cfg, issuer), waiting = state === 'off' ? new Map() : await waitingInvoices(env, con, cfg.auto);
  const status = (await loadForm(env))?.steuer || '', others = regs.payment === false || payWays(regs, 0).length > 0, host = new URL(req.url).host;
  // Selbst betrieben und im eigenen Netz geöffnet: Diese Adresse käme als Prüfadresse auf die Rechnung, Gäste erreichen sie nicht
  const lan = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) ? ['Auf neuen Rechnungen stünde ' + host + ' als Adresse zum Prüfen. Sie funktioniert nur in deinem eigenen Netz. Öffne die Con-Verwaltung vor dem Erstellen über ihre öffentliche Adresse.'] : [];
  const warnings = Object.fromEntries(VARIANTS.map(v => [v, [...invoiceWarnings(v, cfg, issuer, status), ...accountHint(issuer, others), ...lan]]));
  // Rechnungen, die nicht mehr zur Anmeldung passen (Betrag geändert, storniert): Anzahlung und Schlussrechnung zählen zusammen
  const amounts = new Map((await env.DB.prepare(`SELECT id, status, COALESCE(amount_override, amount) AS amount FROM registrations WHERE con_id = ?1 AND id IN (SELECT COALESCE(registration_id, advance_for) FROM invoices WHERE con_id = ?1)`)
    .bind(con.id).all<{ id: string; status: string; amount: number }>()).results.map(x => [x.id, x]));
  const billed = new Map<string, { sum: number; whole: boolean }>();
  for (const i of results) if (i.kind === 'invoice' && !i.cancelled_by) { const id = i.registration_id ?? i.advance_for ?? '', b = billed.get(id) || { sum: 0, whole: false }; b.sum += i.total; b.whole ||= !!i.registration_id; billed.set(id, b); }
  const mismatch = (i: InvRow) => { const id = i.registration_id ?? i.advance_for ?? '', reg = amounts.get(id), b = billed.get(id); if (i.kind !== 'invoice' || i.cancelled_by || !reg || !b || regs.payment === false) return {};
    return reg.status === 'cancelled' || reg.status === 'purged' ? (reg.status === 'cancelled' ? { regCancelled: true } : {}) : b.whole ? (i.registration_id && b.sum !== reg.amount ? { regAmount: reg.amount } : {}) : b.sum > reg.amount ? { regAmount: reg.amount } : {}; };
  const prices = await priceList(env, con, regs);
  // Warum gibt es (vielleicht) keine Anmeldung zur Auswahl? Helfer und erlassene Beträge zählen nicht als „0 €“
  const why = await env.DB.prepare(`SELECT
      COALESCE(SUM(status = 'confirmed' AND amount = 0 AND amount_override IS NULL AND helper = 0), 0) AS zero,
      COALESCE(SUM(status = 'confirmed' AND EXISTS (SELECT 1 FROM invoices i WHERE i.registration_id = r.id AND i.kind = 'invoice' AND i.cancelled_by IS NULL)), 0) AS invoiced,
      COALESCE(SUM(status IN ('pending', 'waitlist', 'ghost')), 0) AS open
    FROM registrations r WHERE con_id = ?`).bind(con.id).first<{ zero: number; invoiced: number; open: number }>();
  return json({ canEdit: who.admin, notice: await noticeState(env), taxKept: who.admin ? await keptTax(env, con.id) : 0, issuer, cfg: who.admin ? cfg : { ...cfg, margin: undefined }, prices, offers: offersOf(regs, prices), why: { ...why, payOff: regs.payment === false }, land: landChosen() ? land() : '', salesTax: addedTax(regs), warnings, ready: issuerReady(issuer), defaults: { intro: INTRO }, autoState: state, invoices: results.map(i => ({ ...summary(i), ...mismatch(i) })), mailReady: !!(await mailCfg(env)),
    fingerprint: who.admin ? await certFingerprint(env, issuer.name || 'Con-Verwaltung').catch(() => '') : '',
    draft: con.status === 'draft', candidates: regs.payment === false ? [] : cand.results.map(c => ({ id: c.id, partial: c.partial, ref: refText(regs, c.ref_no), email: c.email, amount: c.amount, name: c.name || '', billing: billingOf(c.billing), ...(waiting.has(c.id) ? { waiting: waiting.get(c.id)!.advance ? 'advance' : 'whole' } : {}) })) });
}

/** Ersetzt wird nur {JJJJ}. Alles andere in Klammern stünde für immer in der Nummer; geprüft wird auch vor jeder Rechnung, weil ältere Versionen es angenommen haben. */
function needPrefix(prefix: string) {
  if (/[{}]/.test(prefix.replace(/\{(JJJJ|YYYY)\}/g, ''))) throw new ApiError(400, 'Vorsilbe der Rechnungsnummer: In geschweiften Klammern geht nur {JJJJ} für das Jahr. Bitte ändere sie beim Rechnungsaussteller, zum Beispiel in RE-{JJJJ}-.');
}

/** Grober Aufbau einer USt-IdNr.: bekanntes Länderkürzel und passende Länge – ob es sie gibt, prüft die App nicht. */
const VAT_LANDS = 'AT BE BG CY CZ DE DK EE EL ES FI FR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK XI GB CHE NO'.split(' '); // i18n-ok: Länderkürzel
export function vatIdOk(v: string): boolean {
  const s = v.toUpperCase().replace(/[\s.\-]/g, ''), land = VAT_LANDS.find(l => s.startsWith(l));
  if (!land) return currency() === 'USD' && /^\d{9}$/.test(s); // USA: EIN mit neun Ziffern; sonst fehlt nur das „DE“
  const rest = s.slice(land.length);
  return land === 'DE' ? /^\d{9}$/.test(rest) : land === 'AT' ? /^U\d{8}$/.test(rest) : /^[A-Z0-9+*]{2,15}$/.test(rest) && /\d/.test(rest);
}
export async function rechnungSaveIssuer(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).admin) throw new ApiError(403, 'Die Angaben zum Rechnungsaussteller ändert nur ein Admin.');
  const next = issuerFrom(await readBody(req));
  await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(ISSUER_KEY, JSON.stringify(next)).run();
  return json({ ok: true, issuer: next, ready: issuerReady(next) });
}
/** Angaben zum Aussteller prüfen (Speichern und Beispielrechnung). draft: Name und Anschrift dürfen noch fehlen. */
function issuerFrom(b: Record<string, unknown>, draft = false): IssuerCfg {
  const next: IssuerCfg = { name: line(b.name, 120, 'den Namen des Ausstellers', !draft), address: multiline(b.address, 300), email: oneLine(b.email, 120, 'die E-Mail-Adresse'), phone: oneLine(b.phone, 40, 'die Telefonnummer'),
    website: oneLine(b.website, 120, 'die Webseite'), taxNo: oneLine(b.taxNo, 40, 'die Steuernummer'), vatId: oneLine(b.vatId, 30, 'die USt-IdNr.'), bank: oneLine(b.bank, 80, 'die Bank'),
    iban: cleanIban(b.iban), bic: oneLine(b.bic, 15, 'den BIC').toUpperCase(), sortCode: cleanSortCode(b.sortCode), accountNo: cleanAccountNo(b.accountNo), routing: cleanRouting(b.routing), footer: oneLine(b.footer, 160, 'die Fußzeile'), numberPrefix: String(b.numberPrefix ?? rules().prefix).trim() };
  if (!draft && !next.address.trim()) throw new ApiError(400, 'Bitte die Anschrift des Ausstellers eintragen.');
  if (next.email && !EMAIL.test(next.email)) throw new ApiError(400, 'Bitte eine gültige E-Mail-Adresse eingeben (z. B. kasse@example.org) oder das Feld leer lassen.');
  if (next.vatId && !vatIdOk(next.vatId)) throw new ApiError(400, 'Die USt-IdNr. passt nicht: Sie beginnt mit dem Länderkürzel, z. B. „DE123456789“ (neun Ziffern) oder „ATU12345678“. Ohne USt-IdNr. das Feld leer lassen.');
  if (!/^[A-Za-z0-9\-_/{}ÄÖÜäöü]{0,20}$/.test(next.numberPrefix)) throw new ApiError(400, 'Die Vorsilbe der Rechnungsnummer darf nur Buchstaben, Ziffern, - _ / und {JJJJ} enthalten (höchstens 20 Zeichen).');
  needPrefix(next.numberPrefix); return next;
}

/** Abrechnung der Margenbesteuerung (nur Admins: enthält Einkaufskosten). */
export async function rechnungMarge(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).admin) throw new ApiError(403, 'Die Abrechnung der Marge sieht nur ein Admin.');
  const v = cfgOf(con).variant; return marginView(env, con, r => ({ name: marginFile(v), csv: marginCsv(r, v, con.name, isDemo(env)) }));
}

/** Einstellungen der Con mit neuen Rechnungs-Einstellungen. */
const withCfg = (con: Pick<ConRow, 'settings'>, cfg: InvoiceCfg) => JSON.stringify({ ...JSON.parse(con.settings || '{}'), rechnung: cfg });
/** Der Teil der Einstellungen, aus dem sich Steuerbeträge ergeben. */
const taxOf = (c: InvoiceCfg) => canon(c.taxMode === 'none' ? 'none' : [c.taxMode, ratesFor(c)]);
const taxNote = (years: [string, number][]) => 'Neue Steuer gilt auch für bisherige Zahlungen ohne Rechnung' + (years.length ? ' (Umsatzsteuer ' + yearSums(years) + ')' : '');
export const yearSums = (years: [string, number][]) => years.map(([y, c]) => y + ': ' + (c < 0 ? '−' : '+') + money(Math.abs(c))).join(', ');
export async function rechnungSaveCfg(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).admin) throw new ApiError(403, 'Die Rechnungs-Einstellungen ändert nur ein Admin.');
  const b = await readBody(req);
  if (b.recalc === true) { // früher festgehaltene Steuer aufheben: Alle Zahlungen ohne Rechnung rechnen mit den heutigen Einstellungen
    const change = await taxChange(env, con.id, con.settings || '{}');
    if (b.ask === true) return json({ ok: false, years: change?.years || [] }); // erst zeigen, was sich ändert
    if (change) { await env.DB.batch(change.stmts('all')); note(env, taxNote(change.years)); }
    return json({ ok: true });
  }
  const next = await cfgFrom(env, con, b);
  if (next.auto !== 'off' && next.approve === false) {
    // Ohne Freigabe erst, wenn jemand die Beispielrechnung mit genau diesen Angaben geprüft hat
    const hash = await setupHash(env, con, next, await loadIssuer(env));
    if (b.checked !== true && cfgOf(con).autoOk !== hash) throw new ApiError(400, 'Bitte sieh dir zuerst die Beispielrechnung an und bestätige, dass sie stimmt. Erst dann gehen Rechnungen ohne Freigabe raus.');
    next.autoOk = hash;
  }
  // Zahlungen ohne vollständige Rechnung: Die EÜR rechnet ihre Steuer aus diesen Einstellungen. Ob frühere mitziehen, entscheidet der Admin.
  const change = await taxChange(env, con.id, withCfg(con, next)), other = taxOf(cfgOf(con)) !== taxOf(next), asked = b.taxFor === 'all' || b.taxFor === 'new' ? b.taxFor : null, who = asked ?? (other ? 'auto' : null);
  if (change?.count && other && !asked) throw new ApiError(409, 'Für bisherige Zahlungen fehlt noch die Angabe, welche Steuer gilt.', { taxFor: { count: change.count, sum: change.sum, years: change.years } });
  // nur diesen Teil schreiben: gleichzeitig gespeicherte andere Einstellungen der Con bleiben
  await env.DB.batch([env.DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.rechnung', json(?)), rev = rev + 1 WHERE id = ?").bind(JSON.stringify(next), con.id),
    ...(change && who ? change.stmts(who) : [])]);
  if (change?.count && who && who !== 'auto') note(env, who === 'all' ? taxNote(change.years) : 'Bisherige Zahlungen ohne Rechnung behalten ihre Steuer');
  return json({ ok: true, cfg: next });
}
/** Einstellungen der Con prüfen (Speichern und Beispielrechnung). */
async function cfgFrom(env: Env, con: ConRow, sent: Record<string, unknown>): Promise<InvoiceCfg> {
  // Was in der Anfrage fehlt, bleibt, wie es ist: Sonst stellte eine unvollständige Anfrage die Steuer still auf „keine“
  const b: Record<string, unknown> = { ...cfgOf(con), ...Object.fromEntries(Object.entries(sent).filter(([, v]) => v !== undefined)) };
  if (!['none', 'rate', 'margin'].includes(b.taxMode as string)) throw new ApiError(400, 'Diese Steuerart gibt es nicht.');
  const variant = VARIANTS.includes(b.variant as Variant) ? b.variant as Variant : 'de';
  const taxed = b.taxMode === 'rate' || b.taxMode === 'margin', rate = taxed ? optionalRate(b.taxRate) : undefined;
  if (taxed && rate === undefined) throw new ApiError(400, 'Bitte einen Steuersatz zwischen 0 und 30 % eintragen.');
  const dueDays = Number(b.dueDays ?? 14);
  if (!Number.isInteger(dueDays) || dueDays < 0 || dueDays > 365) throw new ApiError(400, 'Die Zahlungsfrist liegt zwischen 0 und 365 Tagen.');
  const margin = b.taxMode === 'margin';
  if (margin && !marginLand()) throw new ApiError(400, 'Die Margenbesteuerung für Reiseleistungen gibt es hier nur für Deutschland und Österreich.');
  const added = addedTax(await loadRegSettings(env, con)); // USA: Der Satz kommt aus „Preise“, damit Anmeldung und Rechnung dasselbe rechnen
  const next: InvoiceCfg = { ...taxOptions(added ? { ...b, taxMode: 'rate', dayRate: '', nightRate: '' } : taxed ? { ...b, taxMode: 'rate' } : b), variant, taxMode: added ? 'rate' : margin ? 'margin' : taxed ? 'rate' : 'none', taxRate: added || (taxed ? rate! : defaultCfg().taxRate), taxNote: multiline(b.taxNote, 400), zeroNote: multiline(b.zeroNote, 200), dueDays,
    intro: multiline(b.intro, 600), outro: multiline(b.outro, 600), auto: b.auto === 'confirm' || b.auto === 'paid' ? b.auto : 'off', approve: b.approve !== false,
    // Aufteilung nach Leistung: ohne Umsatzsteuer ruht sie, bleibt aber für später stehen; fehlt sie in der Anfrage, ebenso
    split: added ? undefined : taxed && b.split !== undefined ? splitIn(b.split) : cfgOf(con).split || undefined,
    margin: margin && !added ? marginIn(b.margin) : cfgOf(con).margin || undefined };
  return next;
}

/* ---------- Rechnung aufbauen ---------- */
const LABEL_EN: Record<string, string> = { 'Übernachtung': 'Overnight stay', 'Tagesgast': 'Day guest', 'Teilnahme': 'Participation', Verpflegung: 'Meals', Speisen: 'Food', 'Getränke': 'Drinks', Programm: 'Programme' };
/** Zeile der Kostenübersicht („Haupthaus inkl. Verpflegung pro Nacht“) in der Sprache der Rechnung; Namen von Zimmerarten und Tarifen bleiben. */
export function lineText(label: string, v: Variant): string {
  if (v === 'de') return label;
  // Ermäßigung: „Student (−15 %)“, „Student (−7,57 £ pro Nacht/Tag)“, „Student (−10,00 £ einmal)“; Beträge haben immer zwei Nachkommastellen
  const t = /^(.*) \(−(\d+ %|.*\d.*?( pro Nacht\/Tag| einmal))\)$/.exec(label);
  if (t) return lineText(t[1], v) + ' (−' + (t[3] ? money(Number(t[2].replace(/\D/g, '')), 'en') + (t[3] === ' einmal' ? ' once' : ' per night/day') : t[2].replace(' ', '')) + ')';
  const off = /^Rabatt: (.*)$/.exec(label); if (off) return 'Discount: ' + ({ 'Überweisung': 'Bank transfer', Karte: 'Card' }[off[1]] || off[1]);
  const m = /^(.*?)( inkl\. Verpflegung| mit Verpflegung)? pro (Nacht|Tag)$/.exec(label);
  if (!m) return label;
  return (LABEL_EN[m[1]] || m[1]) + (m[2] === ' inkl. Verpflegung' ? ' incl. meals' : m[2] ? ' with meals' : '') + (m[3] === 'Nacht' ? ' per night' : ' per day');
}
const cleanRecipient = (b: Record<string, unknown>): Recipient => {
  const r = { name: oneLine(b.name, 120, 'den Namen'), company: oneLine(b.company, 120, 'die Firma'), address: multiline(b.address, 300), vatId: oneLine(b.vatId, 30, 'die USt-IdNr.'), reference: oneLine(b.reference, 60, 'die Referenz') };
  // Emojis und unsichtbare Zeichen druckt das PDF nicht: Ein Name nur daraus stünde dort leer
  if (!shows(r.name) && !shows(r.company)) throw new ApiError(400, 'Bitte einen Namen oder eine Firma für den Empfänger eintragen.');
  if (!shows(r.address)) throw new ApiError(400, 'Bitte die Anschrift des Empfängers eintragen.');
  return r;
};
const sign = (n: number) => -n;

/** Neue Rechnung (oder Stornorechnung) anlegen: Nummer vergeben und Schnappschuss speichern – in einem Schritt. */
async function insertInvoice(env: Env, con: Pick<ConRow, 'id' | 'name'>, o: { registrationId: string | null; snap: Omit<Snapshot, 'number'>; kind: 'invoice' | 'cancellation'; cancels?: InvRow; prefix: string; recipient: string; also?: D1PreparedStatement[] }) {
  const id = crypto.randomUUID(), now = Date.now(), year = Number(o.snap.issueDate.slice(0, 4));
  needPrefix(o.prefix); const prefix = o.prefix.replace(/\{(JJJJ|YYYY)\}/g, String(year));
  const stmts = [
    // Weitergezählt wird ab dem höchsten Stand aus Zähler des Jahres und vorhandenen Nummern mit dieser Vorsilbe. Ohne {JJJJ}
    // („RE-“, „RE-2026-“) beginnt die Zählung im neuen Jahr nicht von vorn – sonst wäre RE-0001 schon vergeben.
    env.DB.prepare(`INSERT INTO invoice_counters (year, last) VALUES (?1, 1 + MAX(
        COALESCE((SELECT last FROM invoice_counters WHERE year = ?1), 0),
        COALESCE((SELECT MAX(seq) FROM invoices WHERE number >= ?2 AND number < ?2 || ':' AND number = ?2 || printf('%04d', seq)), 0),
        CASE WHEN ?3 THEN COALESCE((SELECT MAX(last) FROM invoice_counters), 0) ELSE 0 END))
      ON CONFLICT(year) DO UPDATE SET last = excluded.last`).bind(year, prefix, prefix === o.prefix ? 1 : 0),
    // die Nummer kommt aus dem Zähler derselben Abfolge (ein Schritt, alles oder nichts): fortlaufend, ohne Lücken, nie doppelt (Eindeutigkeit zusätzlich per Index);
    // sie wird gleich in den Schnappschuss geschrieben
    env.DB.prepare(`INSERT INTO invoices (id, con_id, con_name, registration_id, number, year, seq, kind, cancels_id, variant, issued_ms, total, recipient, data, created_ms, advance_for)
      SELECT ?1, ?2, ?3, ?4, ?5 || printf('%04d', c.last), ?6, c.last, ?7, ?8, ?9, ?10, ?11, ?12, json_set(?14, '$.currency', COALESCE((SELECT json_extract(value,'$') FROM settings WHERE key='currency'),'EUR'), '$.number', ?5 || printf('%04d', c.last)), ?13, ?15 FROM invoice_counters c WHERE c.year = ?6`)
      .bind(id, con.id, con.name, o.snap.phase === 'advance' ? null : o.registrationId, prefix, year, o.kind, o.cancels?.id ?? null, o.snap.variant, now, o.snap.gross, o.recipient, now, JSON.stringify({ ...o.snap, app: pkg.version }), o.snap.phase === 'advance' ? o.registrationId : null),
  ];
  if (o.cancels) stmts.push(env.DB.prepare('UPDATE invoices SET cancelled_by = ? WHERE id = ? AND cancelled_by IS NULL').bind(id, o.cancels.id));
  try { await env.DB.batch([...stmts, ...(o.also || [])]); }
  catch (e) {
    const m = String((e as Error)?.message || e);
    if (m.includes('advance conflict')) throw new ApiError(409, 'Bitte zuerst die Schlussrechnung stornieren oder die Seite neu laden.');
    if (m.includes('already cancelled')) throw new ApiError(409, 'Diese Rechnung ist schon storniert.');
    if (m.includes('invoices.number')) throw new ApiError(409, 'Die Rechnungsnummer ist schon vergeben. Bitte versuch es noch einmal.');
    if (m.includes('UNIQUE')) throw new ApiError(409, 'Für diese Anmeldung gibt es schon eine gültige Rechnung. Bitte lade neu.');
    throw e;
  }
  const row = await env.DB.prepare('SELECT number FROM invoices WHERE id = ?').bind(id).first<{ number: string }>();
  return { id, number: row!.number };
}

type InvoiceInput = { registrationId: string; recipient: Recipient; variant?: Variant; advance?: boolean; ask?: boolean; check?: string; items?: unknown; taxPoint?: unknown; periodFrom?: unknown; periodTo?: unknown };
type Registration = NonNullable<ReturnType<Awaited<ReturnType<typeof registrationsForInvoice>>['get']>>;
type InvoiceData = Pick<Registration, 'ref' | 'amount' | 'persons' | 'exact'> & {
  ways?: Snapshot['ways']; parts?: { ms: number; amount: number }[]; // parts: die einzelnen Zahlungen
  reg: Pick<Registration['reg'], 'paid_ms' | 'paid_amount' | 'refund_ms' | 'email'>;
};

/** Was eingegangen ist, ohne die ersten `skip` Cent (sie stehen schon auf der Anzahlungsrechnung). date: Tag, an dem der Betrag vollständig war; parts: jede Zahlung mit ihrem Tag, wenn es mehrere Tage waren. */
function paidOf(list: { ms: number; amount: number }[], tz: string, skip = 0): Snapshot['paid'] {
  const days = new Map<string, number>(); let gone = skip;
  for (const p of list) { const cut = Math.min(gone, p.amount), day = zonedParts(p.ms, tz).date; gone -= cut; if (p.amount > cut) days.set(day, (days.get(day) || 0) + p.amount - cut); }
  const parts = [...days].map(([date, amount]) => ({ date, amount })).sort((a, b) => a.date.localeCompare(b.date));
  return parts.length ? { date: parts.at(-1)!.date, amount: parts.reduce((a, p) => a + p.amount, 0), ...(parts.length > 1 ? { parts } : {}) } : null;
}
/** Kam die Version nach dieser? Ohne Angabe (Rechnungen vor 0.98.6): nein. */
const since = (app: string | undefined, v: string) => !!app && app.localeCompare(v, 'en', { numeric: true }) >= 0;
/**
 * Nennt der Beleg noch die Zahlungen, die jetzt vermerkt sind (Beträge und Tage)? skip: Cent, die auf der Anzahlungsrechnung davor stehen. Spätere Zahlungen stören nicht.
 * Wer eine Zahlung nach der Rechnung berichtigt, hat sonst zwei verschiedene Angaben zum selben Geld.
 */
function sameMoney(snap: Pick<Snapshot, 'paid' | 'app'>, list: { ms: number; amount: number }[], tz: string, skip = 0) {
  if (!snap.paid) return true;
  let left = skip + snap.paid.amount; const head: typeof list = [];
  for (const p of list) { const n = Math.min(left, p.amount); left -= n; if (n) head.push({ ms: p.ms, amount: n }); }
  const now = paidOf(head, tz, skip), days = (x: NonNullable<Snapshot['paid']>) => JSON.stringify(x.parts ?? [{ date: x.date, amount: x.amount }]);
  if (!now || left > 0) return false;
  if (now.parts && !snap.paid.parts && !since(snap.app, '0.98.10')) return true; // ältere Rechnungen nennen bei Raten nur einen Tag
  return days(now) === days(snap.paid);
}
/** Gültige Rechnungen einer Anmeldung, die andere Zahlungen nennen als `list` (Nummern) – für den Hinweis beim Berichtigen einer Zahlung. */
export async function staleInvoices(env: Env, con: ConRow, regId: string, list: { ms: number; amount: number }[]): Promise<string[]> {
  if (!modulesOf(con).rechnung) return [];
  const rows = (await env.DB.prepare("SELECT number, advance_for, data FROM invoices WHERE COALESCE(registration_id, advance_for) = ? AND kind = 'invoice' AND cancelled_by IS NULL ORDER BY seq").bind(regId)
    .all<{ number: string; advance_for: string | null; data: string }>()).results.map(x => ({ ...x, snap: JSON.parse(x.data) as Snapshot }));
  const before = rows.find(x => x.advance_for)?.snap.gross ?? 0;
  return rows.filter(x => !sameMoney(x.snap, list, con.time_zone, x.advance_for ? 0 : before)).map(x => x.number);
}
/**
 * Alle Lesezugriffe für Vorschau, Prüfliste und Ausstellung. Keine Nummernvergabe und keine Archivierung. Für viele Anmeldungen gemeinsam, damit
 * die Prüfliste wenige Abfragen braucht; eine einzelne Rechnung geht denselben Weg, Prüfung und Rechnung rechnen also immer gleich.
 */
async function prepareInvoices(env: Env, con: ConRow, list: InvoiceInput[]): Promise<(InvoiceDraft | ApiError)[]> {
  const issuer = await loadIssuer(env), cfg = cfgOf(con);
  if (!issuerReady(issuer)) throw new ApiError(400, 'Bitte zuerst die Angaben zum Rechnungsaussteller eintragen (Name und Anschrift).');
  needPrefix(issuer.numberPrefix);
  const ids = JSON.stringify(list.map(o => o.registrationId)), IN = '(SELECT value FROM json_each(?))'; // i18n-ok: SQL
  const [regs, made, events, form, kept] = await Promise.all([registrationsForInvoice(env, con, list.map(o => o.registrationId)),
    env.DB.prepare(`SELECT number, registration_id, advance_for, CASE WHEN advance_for IS NOT NULL THEN data END AS data FROM invoices WHERE kind = 'invoice' AND cancelled_by IS NULL AND (registration_id IN ${IN} OR advance_for IN ${IN})`)
      .bind(ids, ids).all<{ number: string; registration_id: string | null; advance_for: string | null; data: string | null }>(),
    env.DB.prepare(`SELECT registration_id, paid, paid_ms, recorded_ms, details FROM payment_events WHERE registration_id IN ${IN} ORDER BY seq`).bind(ids)
      .all<EventRow>(), loadForm(env),
    env.DB.prepare(`SELECT id FROM payment_tax_fixed WHERE id IN ${IN}`).bind(ids).all<{ id: string }>()]);
  const drafts = list.map(o => {
    try {
      const variant = o.variant && VARIANTS.includes(o.variant) ? o.variant : cfg.variant, regId = o.registrationId, found = regs.get(regId);
      if (!found) throw new ApiError(404, 'Diese Anmeldung gibt es nicht (mehr).');
      const d: Registration & Pick<InvoiceData, 'parts'> = { ...found, reg: { ...found.reg } };
      if (d.reg.status !== 'confirmed') throw new ApiError(409, 'Eine Rechnung gibt es erst nach der Zusage.');
      needIssuerNo(variant, cfg, issuer, d.amount); if (!isDemo(env)) noForbiddenTax(cfg, form?.steuer); // Demo: Land & Recht steht fest, Rechnungen mit Steuer darf jeder ausprobieren
      if (d.amount <= 0) throw new ApiError(409, 'Diese Anmeldung kostet nichts, eine Rechnung ist nicht nötig.');
      const dup = made.results.find(i => i.registration_id === regId);
      if (dup) throw new ApiError(409, 'Es gibt schon die Rechnung ' + dup.number + ' für diese Anmeldung. Für eine neue erst diese stornieren.');
      // Dieselben Zahlungen wie in Zahlungsliste und Auswertung: Eine Berichtigung ist kein neuer Eingang, und jede Rate behält ihren Tag
      if (d.reg.paid_ms) d.parts = paymentParts(d.reg.paid_amount ?? d.amount, d.reg.paid_ms, events.results.filter(e => e.registration_id === regId));
      const row = made.results.find(i => i.advance_for === regId), prior: Snapshot | null = row?.data ? JSON.parse(row.data) : null;
      const draft = invoiceDraft(con, o, d, cfg, issuer, prior, isDemo(env), form?.steuer); needReason(cfg, draft.snap);
      return { ...draft, exact: d.exact, fixed: d.reg.amount_override !== null, prior, billing: d.reg.billing || '' };
    } catch (e) { if (e instanceof ApiError) return e; throw e; }
  });
  // Die Steuer dieser Rechnung gilt auch für Geld, das schon da ist. Weicht sie von der bisherigen Auswertung ab, ändern sich vielleicht gemeldete Zeiträume: vorher sagen.
  const own = new Set(list.filter(o => Array.isArray(o.items) && o.items.length).map(o => o.registrationId)), look: Parameters<typeof taxShift>[3] = new Map();
  for (const d of drafts) if (!(d instanceof ApiError) && (d.prior || own.has(d.registrationId) || kept.results.some(k => k.id === d.registrationId)))
    look.set(d.registrationId, { advance: d.snap.phase === 'advance', list: [...(d.prior ? [d.prior] : []), d.snap].map(x => ({ groups: x.groups || [], margin: x.margin })) });
  const shift = look.size ? await taxShift(env, con.id, zonedParts(Date.now(), con.time_zone).date.slice(0, 8) + '01', look) : new Map<string, [string, number][]>();
  for (const d of drafts) {
    const years = d instanceof ApiError ? null : shift.get(d.registrationId); if (!years || d instanceof ApiError) continue;
    const text = 'Diese Rechnung ändert die Steuer schon gebuchter Zahlungen (' + yearSums(years) + '). Hast du diese Zeit schon gemeldet, klär das vorher mit deiner Steuerberatung.';
    d.hints.push(text); d.warnings.push(text);
  }
  return drafts;
}
type InvoiceDraft = ReturnType<typeof invoiceDraft> & { exact: boolean; fixed: boolean; prior: Snapshot | null; billing: string };
export async function prepareInvoice(env: Env, con: ConRow, o: InvoiceInput): Promise<InvoiceDraft> {
  const [d] = await prepareInvoices(env, con, [o]);
  if (d instanceof ApiError) throw d;
  return d;
}
/** Fingerabdruck der geprüften Rechnung ohne die Angaben, die sich allein durch das Datum ändern. Dazu die Rechnungsadresse der Anmeldung: Hat sie sich geändert, steht im offenen Formular noch die alte. */
const draftCheck = (d: InvoiceDraft) => {
  const { issueDate, dueDate, taxPoint: _auto, ...snap } = d.snap;
  const dueDays = (Date.parse(dueDate) - Date.parse(issueDate)) / 86_400_000;
  return shortHash({ ...snap, dueDays, taxPoint: d.manualTaxPoint, billing: d.billing });
};

/** Was an einer Rechnung einen zweiten Blick verdient. „look“: gehört in jedem Fall vorher angesehen, auch bei eingeschalteter Automatik. Hinweise, die für alle Rechnungen gelten, zählen nicht dazu, sie stehen schon bei den Einstellungen. */
export type Flag = 'fixed' | 'prices' | 'over' | 'zero' | 'discount' | 'advance' | 'final' | 'company';
export function reviewOf(d: InvoiceDraft): { flags: Flag[]; look: boolean } {
  const s = d.snap, own = s.phase !== 'advance', flags: Flag[] = [];
  if (d.fixed) flags.push('fixed'); else if (!d.exact) flags.push('prices');
  if (own && s.paid && s.paid.amount > s.gross) flags.push('over');
  if (s.groups?.some(g => g.rate === 0)) flags.push('zero');
  if (s.phase === 'regular' && s.lines.some(l => l.total < 0)) flags.push('discount');
  if (s.phase === 'advance' || s.phase === 'final') flags.push(s.phase);
  if (toBusiness(s.recipient)) flags.push('company');
  return { flags, look: d.hints.length > 0 || flags.some(f => f === 'fixed' || f === 'prices' || f === 'over') };
}
/** Prüfliste vor dem Erstellen: je Anmeldung Betrag, Steuer, Empfänger und Auffälliges. Schreibt nichts und vergibt keine Nummer. */
export async function rechnungCheck(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), list = (Array.isArray(b.items) ? b.items : []).slice(0, 50).map(x => (x && typeof x === 'object' ? x : {}) as Record<string, unknown>);
  const inputs = list.map(x => ({ registrationId: String(x.registrationId ?? ''), advance: x.advance === true, variant: b.variant as Variant, recipient: {} as Recipient }));
  if (!inputs.length) return json({ items: [] });
  const billing = new Map((await env.DB.prepare('SELECT id, billing FROM registrations WHERE con_id = ? AND id IN (SELECT value FROM json_each(?))').bind(con.id, JSON.stringify(inputs.map(i => i.registrationId))).all<{ id: string; billing: string }>()).results.map(x => [x.id, billingOf(x.billing)]));
  for (const i of inputs) i.recipient = billing.get(i.registrationId) || i.recipient;
  const drafts = await prepareInvoices(env, con, inputs);
  return json({ items: await Promise.all(drafts.map(async (d, n) => {
    const id = inputs[n].registrationId;
    if (d instanceof ApiError) return { id, error: d.message };
    const s = d.snap;
    return { id, gross: s.gross, tax: s.tax, taxMode: s.taxMode, addOn: !!s.addOn, margin: !!s.margin, groups: (s.groups || []).map(g => ({ rate: g.rate, gross: g.gross, tax: g.tax })), from: s.periodFrom, to: s.periodTo,
      paid: s.paid?.amount ?? null, recipient: [s.recipient.company, s.recipient.name].filter(Boolean).join(', '), warnings: d.hints, ...reviewOf(d), check: await draftCheck(d) };
  })) });
}

/** Die Demo benutzt dieselbe Berechnung mit Beispieldaten und eigenen Steuersätzen je Beleg. */
export function invoiceDraft(con: ConRow, o: InvoiceInput, d: InvoiceData, cfg: InvoiceCfg, issuer: IssuerCfg, prior: Snapshot | null, sample: boolean, status = '') {
  const variant = o.variant && VARIANTS.includes(o.variant) ? o.variant : cfg.variant;
  const recipient = cleanRecipient(o.recipient as unknown as Record<string, unknown>);
  // Name und Anschrift sind Pflichtangaben. Kann das PDF sie nicht darstellen, entsteht keine Rechnung mit Fragezeichen.
  for (const [who, x] of [['beim Empfänger', recipient], ['beim Rechnungsaussteller', pickIssuer(issuer)]] as const) {
    const field = Object.keys(x).find(f => typeof x[f as keyof typeof x] === 'string' && unprintable(x[f as keyof typeof x] as string).length), lost = field ? unprintable(x[field as keyof typeof x] as string) : [];
    if (lost.length) throw new ApiError(400, 'Das PDF kann diese Schriftzeichen nicht darstellen: ' + lost.slice(0, 12).join(' ') + '. Bitte trag Name und Anschrift ' + who + ' in lateinischen Buchstaben ein.', { letters: field, of: x === recipient ? 'recipient' : 'issuer' });
  }
  // Positionen wie auf der Anmeldeseite; weicht der Betrag ab (von Hand geändert), eine Pauschalzeile über den Betrag
  const margin = isMargin(cfg), taxable = cfg.taxMode === 'rate' || margin, rates = ratesFor(cfg);
  if (cfg.taxMode === 'margin' && !(margin && marginLand())) throw new ApiError(409, 'Die Margenbesteuerung passt nicht zum Land des Veranstalters. Bitte die Steuer in den Rechnungs-Einstellungen neu wählen.');
  if (ukVat(variant) && taxable && currency() !== 'GBP' && !cfg.gbpRate)
    throw new ApiError(400,'Bitte einen positiven GBP-Kurs mit Datum und Quelle angeben.');
  const baseRate = taxable ? cfg.taxRate : null;
  // Zeitraum der Personen, die auf der Rechnung stehen (Helfer sind kostenlos dabei und haben keine Zeilen)
  const billed = d.exact ? d.persons.filter(p => p.lines.length) : d.persons;
  const dates = (billed.length ? billed : d.persons).flatMap(p => p.days.map(day => [day, p.stay === 'night' ? datePlus(day,1) : day]));
  const periodFrom = invoiceDate(o.periodFrom) || dates.map(a => a[0]).sort()[0] || con.first_day;
  const periodTo = invoiceDate(o.periodTo) || dates.map(a => a[1]).sort().at(-1) || con.last_day;
  if (periodFrom > periodTo) throw new ApiError(400,'Ungültiges Belegdatum.');
  // USA: Steuer wurde bei der Anmeldung je Person aufgeschlagen. Die gewöhnliche Rechnung zeigt sie genauso (Preise netto, Steuer, Gesamt);
  // bei Teilrechnungen, eigenen Positionen oder festem Betrag steht der Endbetrag, die Steuer wird herausgerechnet.
  const own = manualLines(o.items, d.amount, taxable, margin), all = d.persons.flatMap(p => p.lines), added = d.exact && all.some(l => l.tax);
  const addOn = added && taxable && !own && !o.advance && !prior;
  const flat = variant === 'de' ? 'Teilnahme an „' + con.name + '“' : 'Participation in “' + con.name + '”';
  // Ein abweichender Betrag (von Hand festgelegt, Preise inzwischen anders) verteilt sich im selben Verhältnis auf die Steuersätze
  const other = !own && taxable && !added && !d.exact, shares = other ? sharesFor(rates, d.persons, d.amount) : [];
  if (other && !shares.length) throw new ApiError(409, 'Für den festgelegten Betrag lässt sich der Steuersatz nicht sicher bestimmen. Bitte erstell die Rechnung einzeln und trag die Positionen selbst ein.');
  const rateOf = (x: number | string | null) => x === TRAVEL ? null : x as number | null; // Reiseleistung: keine Steuer ausweisen
  let lines: InvLine[] = own ?? (d.exact && (!added || addOn)
    ? d.persons.flatMap(p => (taxable ? ratedLines(rates, p) : p.lines.filter(l => !l.tax).map(l => ({ ...l, rate: null }))).map(l => ({
        serviceDays: o.periodFrom || o.periodTo ? undefined : p.days.slice().sort(),
        rate: rateOf(l.rate), desc: (d.persons.length > 1 ? p.name + ' – ' : '') + lineText(l.label, variant), qty: l.qty, unit: l.unit, total: l.sum })))
    : shares.length ? shares.map(x => ({ desc: flat, qty: 1, unit: x.gross, total: x.gross, rate: rateOf(x.rate) }))
    : [{ desc: flat, qty: 1, unit: d.amount, total: d.amount, rate: baseRate }]);
  const issueDate = zonedParts(Date.now(), con.time_zone).date;
  const received = d.reg.paid_ms ? d.parts ?? [{ ms: d.reg.paid_ms, amount: d.reg.paid_amount ?? d.amount }] : [];
  let paid = paidOf(received, con.time_zone);
  const de = variant === 'de';
  const addedSum = all.reduce((n, l) => n + (l.tax ? l.sum : 0), 0);
  let groups = addOn ? addedTotals(lines, addedSum, d.amount) : totals(lines);
  // Schlussrechnung USA: Anzahlung und Schluss ergeben zusammen genau die Steuer, die bei der Anmeldung je Person aufgeschlagen wurde
  if (added && taxable && !own && prior) for (const x of [groups[0], lines[0]]) { x.tax = addedSum; x.net = d.amount - addedSum; }
  // Margenbesteuerung: Preis der Reiseleistung und der durch Einkauf gedeckte Teil. Beides steht nur im Datensatz, nicht auf der Rechnung.
  const travel = margin ? groups.find(g => g.rate === null)?.gross || 0 : 0;
  let cover = travel ? coverOf(own ? spread(travelOf(rates, d.persons, d.amount).trips, travel) : travelOf(rates, d.persons, d.amount).trips) : 0;
  if (prior && !!prior.groups?.some(g => g.rate === null) && !!prior.margin !== !!travel) throw new ApiError(409, 'Die Anzahlung passt nicht mehr. Bitte zuerst die Anzahlung stornieren.');
  if (o.advance) {
    if (prior || !paid || paid.amount <= 0 || paid.amount >= d.amount || d.reg.refund_ms)
      throw new ApiError(409,'Für eine Anzahlung ist eine gebuchte Teilzahlung ohne Rückzahlung erforderlich.');
    let allocated = 0, running = 0;
    lines = groups.map(g => {
      running += g.gross;
      const next = Math.round(running * paid!.amount / d.amount), part = next - allocated;
      allocated = next;
      return { desc: (de ? 'Anzahlung für ' : 'Advance for ') + con.name, qty: 1, unit: part, total: part, rate: g.rate };
    }).filter(l => l.total);
    groups = totals(lines);
    if (travel) cover = Math.round(cover * (groups.find(g => g.rate === null)?.gross || 0) / travel);
  } else if (prior) {
    if (!paid || paid.amount < prior.gross || d.reg.refund_ms || prior.currency !== currency())
      throw new ApiError(409,'Die Anzahlung passt nicht mehr. Bitte zuerst die Anzahlung stornieren.');
    if (!sameMoney(prior, received, con.time_zone))
      throw new ApiError(409, 'Die Anzahlungsrechnung ' + prior.number + ' nennt andere Zahlungen, als jetzt vermerkt sind. Bitte storniere sie zuerst. Danach kannst du neu abrechnen.');
    deductAdvance(lines,prior,de); cover -= prior.margin?.cover || 0;
    for (const a of prior.groups!) {
      const g = groups.find(x => x.rate === a.rate)!;
      g.gross -= a.gross; g.tax -= a.tax; g.net -= a.net;
    }
    paid = paidOf(received, con.time_zone, prior.gross);
  }
  const gross = groups.reduce((n,g) => n+g.gross,0), tax = groups.reduce((n,g) => n+g.tax,0);
  const manualTaxPoint = invoiceDate(o.taxPoint), taxPoint = manualTaxPoint || (o.advance ? (paid!.parts ? '' : paid!.date) : ukVat(variant) ? [periodTo, issueDate, paid?.date || issueDate].sort()[0] : '');
  const snap: Omit<Snapshot, 'number'> = { v: 1, currency: currency(), variant, kind: 'invoice', issueDate, conName: con.name, ref: d.ref, periodFrom, periodTo, dueDate: datePlus(issueDate, cfg.dueDays),
    phase: o.advance ? 'advance' : prior ? 'final' : 'regular', advanceNumber: prior?.number, taxPoint, groups,
    jurisdiction: variant === 'en-US' ? cfg.jurisdiction : undefined,
    ...(landChosen() ? { land: land() } : {}), ...(addOn ? { addOn: true } : {}),
    gbp: ukVat(variant) && taxable && currency() !== 'GBP' && cfg.gbpRate ? { rate: cfg.gbpRate, source: cfg.rateSource!, date: cfg.rateDate!, amount: Math.round(tax*cfg.gbpRate) } : undefined,
    issuer: pickIssuer(issuer), recipient, lines, taxMode: taxable && (!travel || groups.some(g => g.rate !== null)) ? 'rate' : 'none', taxRate: cfg.taxRate, ...(travel ? { margin: { rate: cfg.margin!.rate, cover } } : {}),
    taxNote: travel ? marginNote(variant, groups.some(g => g.rate !== null)) : taxable ? '' : cfg.basis === 'small' ? (de ? rules().tax.smallNote : rules().tax.smallNoteEn) : cfg.taxNote,
    gross, net: gross-tax, tax, paid, ...(groups.some(g => g.rate === 0) && shows(cfg.zeroNote) && land() !== 'US' ? { zeroNote: cfg.zeroNote!.trim() } : {}), intro: cfg.intro || INTRO[variant], outro: cfg.outro, payInfo: '', ...(sample ? { sample: true } : {}), ...(d.ways ? { ways: d.ways } : {}) };
  // Eigene Positionen: Sätze, die in den Einstellungen nicht vorkommen, und 0 % ohne Begründung verdienen einen zweiten Blick
  const odd = own && taxable ? own.filter(l => l.rate != null && l.rate !== 0 && !ratesIn(rates).includes(l.rate)) : [];
  const hints = [eInvoiceHint(snap as unknown as Snapshot),
    odd.length ? 'Eine Position hat einen Steuersatz, den es in den Rechnungseinstellungen dieser Con nicht gibt. Bitte prüf, ob er stimmt.' : '',
    land() !== 'US' && groups.some(g => g.rate === 0) && !shows(cfg.zeroNote) && !needsZeroNote(cfg) ? 'Eine Position steht mit 0 % auf der Rechnung, der Grund dafür fehlt. Er gehört dazu, zum Beispiel die Steuerbefreiung. Trag ihn in den Rechnungseinstellungen unter „Steuer“ ein.' : '',
    unprintable(lines.map(l => l.desc).join(' ')).length ? 'In den Positionen stehen Schriftzeichen, die das PDF nicht darstellen kann. Dort erscheinen Fragezeichen.' : '',
  ].filter(Boolean); // nur für diese Rechnung, der Rest gilt für alle
  return { snap, manualTaxPoint, registrationId: o.registrationId, prefix: issuer.numberPrefix, email: d.reg.email, hints, warnings: [...invoiceWarnings(variant, cfg, issuer, status), ...hints], account: accountHint(issuer, !!d.ways || (!!paid && paid.amount >= gross)) };
}

export async function issueDraft(env: Env, con: ConRow, draft: ReturnType<typeof invoiceDraft>) {
  const { registrationId, snap, prefix, email } = draft, warnings = [...draft.warnings, ...draft.account];
  const r = await insertInvoice(env, con, { registrationId, snap, kind: 'invoice', prefix, recipient: snap.recipient.company || snap.recipient.name });
  note(env, 'Rechnung ' + r.number + ' erstellt (' + snap.ref + ')');
  return { ...r, email, warnings };
}

const CHANGED = 'Seit der Prüfung hat sich etwas geändert, zum Beispiel der Betrag, eine Zahlung oder die Einstellungen. Bitte sieh dir diese Rechnung noch einmal an.';
export async function createInvoice(env: Env, con: ConRow, o: InvoiceInput) {
  const draft = await prepareInvoice(env, con, o);
  if (o.check && o.check !== await draftCheck(draft)) throw new ApiError(409, CHANGED, { changed: true });
  return issueDraft(env, con, draft);
}

async function invoiceInput(req: Request): Promise<InvoiceInput> {
  const b = await readBody(req);
  return { registrationId: String(b.registrationId ?? ''), variant: b.variant as Variant, advance: b.advance === true, ask: b.ask === true, check: typeof b.check === 'string' ? b.check : undefined, items: b.items, taxPoint: b.taxPoint, periodFrom: b.periodFrom, periodTo: b.periodTo, recipient: (b.recipient && typeof b.recipient === 'object' ? b.recipient : {}) as Recipient };
}

export async function rechnungPreview(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const draft = await prepareInvoice(env, con, await invoiceInput(req)), res = previewPdf({ ...draft.snap, number: draft.snap.variant === 'de' ? 'ENTWURF' : 'DRAFT' });
  res.headers.set('x-cv-check', await draftCheck(draft)); // beim Erstellen zurückgeschickt: Es entsteht nur die Rechnung, die in der Vorschau stand
  return res;
}

/**
 * Beispielrechnung mit erfundenen Personen und den Preisen der Con, ohne Anmeldung: zeigt die eingetragenen (auch ungespeicherten)
 * Einstellungen. Vergibt keine Nummer und schreibt nichts.
 */
export async function rechnungSample(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).admin) throw new ApiError(403, 'Die Rechnungs-Einstellungen ändert nur ein Admin.');
  const b = await readBody(req), obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null) as Record<string, unknown> | null;
  const cfg = obj(b.cfg) ? await cfgFrom(env, con, obj(b.cfg)!) : cfgOf(con);
  const issuer = obj(b.issuer) ? issuerFrom(obj(b.issuer)!, true) : await loadIssuer(env), ready = issuerReady(issuer);
  const variant = cfg.variant, de = variant === 'de';
  const [anna, ben, street] = ['Anna Beispiel', 'Ben Beispiel', 'Musterweg 1\n12345 Musterstadt']; // erfunden, in jeder Sprache gleich
  const s = await loadRegSettings(env, con), prices = await priceList(env, con, s), types = new Map((await typesOf(env, con)).map(t => [t.id, t]));
  const second = datePlus(con.first_day, 1), nights = second <= con.last_day ? [con.first_day, second] : [con.first_day];
  const persons: InvoiceData['persons'] = (['night', 'day'] as const).flatMap(stay => {
    const price = prices[stay].find(x => x.fed) ?? prices[stay][0];
    if (!price) return [];
    const p = { stay, days: stay === 'night' ? nights : [con.first_day], lodgingTypeId: price.type || '', meals: price.fed } as Parameters<typeof billOf>[2];
    return [{ days: p.days, name: stay === 'night' ? anna : ben, ...billOf(s, types, p, personCost(s, types, p)) }];
  });
  if (!persons.length) {
    const item = [{ label: de ? 'Beispielposten' : 'Example item', qty: 1, unit: 10000, sum: 10000 }];
    persons.push({ days: [con.first_day], name: anna, stay: 'day', nights: 1, type: '', fed: false, lines: item, base: item, kept: false });
  }
  const amount = persons.flatMap(p => p.lines).reduce((a, l) => a + l.sum, 0);
  if (ready) needIssuerNo(variant, cfg, issuer, amount);
  const shown = ready ? issuer : { ...issuer, name: issuer.name.trim() || (de ? '[Name des Ausstellers]' : '[Name of the issuer]'), address: issuer.address.trim() || (de ? '[Anschrift des Ausstellers]' : '[Address of the issuer]') };
  const { snap } = invoiceDraft(con, { registrationId: '', recipient: { name: anna, company: '', address: street, vatId: '', reference: '' } },
    { ref: de ? 'BEISPIEL' : 'SAMPLE', amount, persons, exact: true, reg: { paid_ms: null, paid_amount: null, refund_ms: null, email: '' } }, cfg, shown, null, isDemo(env));
  return previewPdf({ ...snap, number: de ? 'BEISPIEL' : 'SAMPLE' });
}
function previewPdf(snap: Snapshot) {
  return new Response(invoicePdf(snap, { preview: true }).build(), { headers: {
    'content-type': 'application/pdf', 'content-disposition': 'inline; filename="preview.pdf"', 'cache-control': 'private, no-store',
  } });
}

export async function rechnungCreate(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con); await requireNotice(env);
  const o = await invoiceInput(req);
  if (o.ask) { // erst nachfragen: Eine erstellte Rechnung lässt sich nicht mehr ändern
    const d = await prepareInvoice(env, con, o), check = await draftCheck(d);
    if (o.check && o.check !== check) throw new ApiError(409, CHANGED, { changed: true });
    // Ohne Vorschau dieser Fassung zeigt die Seite erst Betrag, Steuer und Empfänger
    if (d.hints.length || !o.check) return json({ ok: false, ask: d.hints, sum: { gross: d.snap.gross, tax: d.snap.tax, to: [d.snap.recipient.company, d.snap.recipient.name].filter(Boolean).join(', ') }, check });
  } else needSeen(req, o.check);
  const r = await createInvoice(env, con, o);
  return json({ ok: true, id: r.id, number: r.number, warnings: r.warnings }, 201);
}
const pickIssuer = (i: IssuerCfg): Issuer => { const { numberPrefix: _p, ...rest } = i; void _p; return rest; };

/** Stornorechnung zu einer Rechnung anlegen (Verwaltung und Demo-Daten). */
export async function cancelInvoice(env: Env, con: Pick<ConRow, 'id' | 'name' | 'time_zone'>, id: string) {
  const orig = await env.DB.prepare('SELECT * FROM invoices WHERE id = ? AND con_id = ?').bind(id, con.id).first<InvRow>();
  if (!orig) throw new ApiError(404, 'Diese Rechnung gibt es nicht (mehr).');
  if (orig.kind !== 'invoice') throw new ApiError(409, 'Eine Stornorechnung lässt sich nicht stornieren.');
  if (orig.cancelled_by) throw new ApiError(409, 'Diese Rechnung ist schon storniert.');
  const snap = JSON.parse(orig.data) as Snapshot, issuer = await loadIssuer(env), issueDate = zonedParts(Date.now(), con.time_zone).date;
  const credit: Omit<Snapshot, 'number'> = { ...snap, currency: snap.currency ?? 'EUR', kind: 'cancellation', issueDate, dueDate: '', gross: sign(snap.gross), net: sign(snap.net), tax: sign(snap.tax), paid: null,
    groups: snap.groups?.map(g => ({ ...g, gross: -g.gross, net: -g.net, tax: -g.tax })), ...(snap.margin ? { margin: { ...snap.margin, cover: -snap.margin.cover } } : {}),
    gbp: snap.gbp && { ...snap.gbp, amount: -snap.gbp.amount },
    lines: snap.lines.map(l => ({ ...l, net: l.net == null ? undefined : -l.net, tax: l.tax == null ? undefined : -l.tax, unit: -l.unit, total: sign(l.total), qty: l.qty })), intro: '', outro: '', payInfo: '', cancels: { number: orig.number, date: snap.issueDate } };
  // Mengen bleiben positiv, Beträge negativ (Gutschrift)
  const regId = orig.registration_id ?? orig.advance_for ?? null;
  const r = await insertInvoice(env, con, { registrationId: regId, also: regId ? await taxOnCancel(env, con.id, regId, orig.number) : [], snap: credit, kind: 'cancellation', cancels: orig, prefix: issuer.numberPrefix, recipient: orig.recipient });
  note(env, 'Rechnung ' + orig.number + ' storniert (' + r.number + ')');
  return r;
}
export async function rechnungCancel(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const r = await cancelInvoice(env, con, id);
  return json({ ok: true, id: r.id, number: r.number }, 201);
}

/* ---------- PDF (signiert) und Versand ---------- */
export const pdfName = (r: Pick<InvRow, 'number' | 'variant'>) => (r.variant === 'de' ? 'Rechnung-' : 'Invoice-') + r.number.replace(/[^A-Za-z0-9._-]+/g, '_') + '.pdf';
/** PDF einer Rechnung aus dem Schnappschuss: mit Kontrollcode/QR und digitaler Signatur (wenn der Einrichtungscode da ist). */
async function hashPdf(pdf: Uint8Array) {
  const digest = await crypto.subtle.digest('SHA-256', pdf.slice());
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
}
type FileRow = { pdf: ArrayBuffer; sha256: string; code: string; archived_ms: number };
export async function archivedPdf(env: Env, r: Pick<InvRow,'id'|'data'>, origin: string) {
  const get = () => env.DB.prepare('SELECT * FROM invoice_files WHERE invoice_id=?').bind(r.id).first<FileRow>();
  let file = await get();
  if (!file) {
    const snap = JSON.parse(r.data) as Snapshot, code = await checkCode(env,snap);
    const bytes = await renderPdf(env,snap,origin,code);
    await env.DB.prepare('INSERT INTO invoice_files(invoice_id,pdf,sha256,code,archived_ms) VALUES(?,?,?,?,?) ON CONFLICT(invoice_id) DO NOTHING')
      .bind(r.id,bytes,await hashPdf(bytes),code,Date.now()).run();
    file = await get(); // Auch bei gleichzeitigem Erstabruf immer dieselbe signierte Datei liefern.
  }
  if (!file || await hashPdf(new Uint8Array(file.pdf)) !== file.sha256)
    throw new ApiError(409,'Die Prüfsumme der archivierten Rechnung stimmt nicht.');
  return { ...file, pdf: new Uint8Array(file.pdf) };
}
export async function pdfBytes(env: Env, r: Pick<InvRow,'id'|'data'>, origin: string) {
  return (await archivedPdf(env,r,origin)).pdf;
}
async function renderPdf(env: Env, snap: Snapshot, origin: string, code: string) {
  const pdf = invoicePdf(snap, { origin, code });
  const key = await signingKey(env, snap.issuer.name);
  if (!key) return pdf.build();
  const now = new Date();
  return pdf.buildSigned(data => cmsSign(key, data, now), { name: snap.issuer.name, reason: (snap.kind === 'cancellation' ? 'Stornorechnung ' : 'Rechnung ') + snap.number, time: now });
}
export async function pdfResponse(env: Env, r: InvRow, origin: string) {
  return new Response(await pdfBytes(env, r, origin), { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="' + pdfName(r) + '"', 'cache-control': 'private, no-store' } });
}
/** PDF einer Rechnung (Orga). */
export async function rechnungPdf(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const r = await env.DB.prepare('SELECT * FROM invoices WHERE id = ? AND con_id = ?').bind(id, con.id).first<InvRow>();
  if (!r) throw new ApiError(404, 'Diese Rechnung gibt es nicht (mehr).');
  return pdfResponse(env, r, new URL(req.url).origin);
}

/** Rechnung per Mail mit PDF verschicken (an die Mailadresse der Anmeldung oder eine andere). Wirft ApiError, wenn der Versand nicht geht. */
export async function sendInvoice(env: Env, r: InvRow, to: string, origin: string) {
  if (!EMAIL.test(to) || to.length > 254) throw new ApiError(400, 'Bitte eine gültige E-Mail-Adresse eintragen.');
  if (!(await mailCfg(env))) throw new ApiError(503, 'Der E-Mail-Versand ist noch nicht eingerichtet (Einstellungen › System › E-Mail-Versand).');
  if ((await mailBudget(env)) <= 0) throw new ApiError(429, 'Die Tagesgrenze für E-Mails ist heute erreicht. Bitte morgen noch einmal senden.');
  const snap = JSON.parse(r.data) as Snapshot, file = await archivedPdf(env,r,origin), code = file.code, host = new URL(origin).host;
  const m = invoiceMail(snap, { host, code });
  await sendMail(env, { kind: 'rechnung', con: r.con_id }, to, m.subject, m.body, 'de', snap.issuer.email || undefined, [{ name: pdfName(r), type: 'application/pdf', data: file.pdf }]);
  await env.DB.prepare('UPDATE invoices SET sent_ms = ?, sent_to = ? WHERE id = ?').bind(Date.now(), to, r.id).run();
}
export async function rechnungSend(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const b = await readBody(req), r = await env.DB.prepare('SELECT * FROM invoices WHERE id = ? AND con_id = ?').bind(id, con.id).first<InvRow>();
  if (!r) throw new ApiError(404, 'Diese Rechnung gibt es nicht (mehr).');
  let to = String(b.to ?? '').trim();
  if (!to && (r.registration_id || r.advance_for)) to = (await env.DB.prepare('SELECT email FROM registrations WHERE id = ?').bind(r.registration_id ?? r.advance_for).first<{ email: string }>())?.email || '';
  if (!to) throw new ApiError(400, 'Bitte die E-Mail-Adresse für den Versand eintragen.');
  await sendInvoice(env, r, to, new URL(req.url).origin);
  note(env, 'Rechnung ' + r.number + ' per Mail verschickt');
  return json({ ok: true, to });
}

/** Rechnung als PDF für die Person selbst (über den Anmeldelink, direkt von dieser Instanz per HTTPS – der sicherste Weg). */
export async function myInvoicePdf(req: Request, env: Env, con: ConRow, id: string) {
  const reg = await regOf(req, env, con);
  const inv = await env.DB.prepare('SELECT * FROM invoices WHERE id = ? AND COALESCE(registration_id,advance_for) = ?').bind(id, reg.id).first<InvRow>();
  if (!inv) throw new ApiError(404, 'Diese Rechnung gibt es nicht (mehr).');
  return pdfResponse(env, inv, new URL(req.url).origin);
}
