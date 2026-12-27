/**
 * Versandwege für E-Mails: Google Apps Script (wie bisher), eigenes Postfach per SMTP oder ein Versanddienst
 * (Brevo, Mailjet, Mailgun). Zugangsdaten (Passwort, API-Schlüssel) liegen verschlüsselt in der Datenbank;
 * der Schlüssel dazu wird aus dem Einrichtungscode (Secret SETUP_CODE) abgeleitet und steht nie in der Datenbank.
 */
import { connect } from 'cloudflare:sockets';
type Socket = ReturnType<typeof connect>;
import { fromB64u, toB64u } from './crypto';

export type MailKind = 'appsscript' | 'smtp' | 'brevo' | 'mailjet' | 'mailgun';
export const MAIL_KINDS: MailKind[] = ['appsscript', 'smtp', 'brevo', 'mailjet', 'mailgun'];
/** Vorauswahl für die Tagesgrenze (Gratis-Tarife laut Anbieter, Stand Dezember 2026). */
export const DEFAULT_PER_DAY: Record<MailKind, number> = { appsscript: 90, smtp: 100, brevo: 300, mailjet: 200, mailgun: 100 };

/** Gespeicherte Einstellung (settings.mail). Alte Einträge {url, secret} ohne kind sind Apps Script. */
export interface MailCfg {
  kind: MailKind;
  perDay: number;
  url?: string; secret?: string;                     // Apps Script (geteiltes Geheimnis mit dem Skript)
  next?: string[];                                   // Apps Script: Schlüssel aus kopiertem Code; gilt, sobald das Skript ihn verlangt (mail.ts)
  preset?: string; host?: string; port?: number; security?: 'tls' | 'starttls'; user?: string; // SMTP
  label?: string;                                    // SMTP „Anderer Anbieter“: Name zum Wiedererkennen, sonst ohne Bedeutung
  apiKey?: string; region?: 'eu' | 'us'; domain?: string; // Dienste (Mailjet: öffentlicher Schlüssel; Mailgun: Region, Domain)
  from?: string; fromName?: string;                  // Absender
  enc?: string;                                      // verschlüsselt: SMTP-Passwort bzw. API-Schlüssel / geheimer Schlüssel
}
export function parseCfg(raw: string | null | undefined): MailCfg | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(raw);
    if (!c || typeof c !== 'object') return null;
    const kind: MailKind = MAIL_KINDS.includes(c.kind) ? c.kind : 'appsscript';
    if (kind === 'appsscript' && !(c.url && c.secret)) return null;
    const perDay = Number.isInteger(c.perDay) && c.perDay > 0 ? c.perDay : DEFAULT_PER_DAY[kind];
    return { ...c, kind, perDay };
  } catch { return null; }
}

/* ---------- Verschlüsselung der Zugangsdaten (AES-GCM, zufälliger IV je Wert) ---------- */
async function keyOf(setupCode: string | undefined, purpose = 'mail-zugang'): Promise<CryptoKey> {
  if (!setupCode || setupCode.length < 12) throw new MailError('Der Einrichtungscode (SETUP_CODE) fehlt – ohne ihn können Zugangsdaten nicht sicher gespeichert werden.', true);
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('con-verwaltung/' + purpose + '/v1\n' + setupCode));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function sealSecret(setupCode: string | undefined, plain: string, purpose?: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(setupCode, purpose), new TextEncoder().encode(plain));
  return 'v1:' + toB64u(iv) + ':' + toB64u(ct);
}
export async function openSecret(setupCode: string | undefined, sealed: string | undefined, purpose?: string): Promise<string> {
  const m = /^v1:([\w-]+):([\w-]+)$/.exec(sealed || '');
  if (!m) throw new MailError('Zugangsdaten fehlen – bitte unter „E-Mail-Versand“ neu eintragen.', true);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64u(m[1]) }, await keyOf(setupCode, purpose), fromB64u(m[2]));
    return new TextDecoder().decode(pt);
  } catch (e) {
    if (e instanceof MailError) throw e;
    throw new MailError('Die gespeicherten Zugangsdaten lassen sich nicht mehr lesen (wurde der Einrichtungscode geändert?). Bitte unter „E-Mail-Versand“ neu eintragen.', true);
  }
}

/**
 * Fehler mit einem Hinweis, den der Admin versteht (wird nur dem Admin gezeigt, z. B. bei der Testmail).
 * down: Der Versandweg selbst ist gestört (Zugangsdaten, Dienst nicht erreichbar), es liegt also nicht an dieser einen Mail.
 */
export class MailError extends Error { constructor(message: string, public down = false) { super(message); } }

/** replyTo: Antwort-an (z. B. Absender des Kontaktformulars) – nur eine geprüfte Adresse */
/** Anhang (z. B. Rechnung als PDF): Dateiname ohne Pfad, Typ, Bytes. */
export interface Attachment { name: string; type: string; data: Uint8Array }
export interface Mail { to: string; subject: string; body: string; replyTo?: string; attachments?: Attachment[] }
const attName = (n: string) => String(n || 'anhang').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'anhang';
const attType = (t: string) => (/^[a-z]+\/[a-z0-9.+-]+$/i.test(t || '') ? t : 'application/octet-stream');
const bytesB64 = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
/** Das Google-Skript muss Anhänge können; ältere Skripte würden die Mail ohne Anhang verschicken – das darf nie unbemerkt passieren. */
export const RELAY_OLD_MSG = 'Das Google-Skript für den Mailversand ist noch die ältere Fassung und kann keine Anhänge verschicken. Unter E-Mail-Versand den neuen Code kopieren, im Skript ersetzen und neu bereitstellen (Version erhöhen).';
export const RELAY_KEY_MSG = 'Der Schlüssel im Google-Skript passt nicht zu dem in der Con-Verwaltung. Unter „E-Mail-Versand“ auf „Code kopieren“ tippen, den Code im Skript ersetzen und als neue Version bereitstellen.';
export const RELAY_SILENT_MSG = 'Das Google-Skript hat nicht geantwortet wie erwartet. Web-App-URL und Bereitstellung („Zugriff: Jeder“) prüfen.';
/** Google-Skript ohne Mail prüfen: Fehler, wenn der Schlüssel nicht passt oder nichts Brauchbares kommt; sonst, ob es Anhänge kann (ältere Fassung: nein). */
export async function probeRelay(cfg: MailCfg, f: typeof fetch = fetch): Promise<boolean> {
  const r = await f(cfg.url!, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ secret: cfg.secret, caps: true }), redirect: 'follow' }), txt = await r.text();
  if (/"error"\s*:\s*"secret"/.test(txt)) throw new MailError(RELAY_KEY_MSG, true);
  if (!/"ok"\s*:\s*true|"error"\s*:\s*"to"/.test(txt)) throw new MailError(RELAY_SILENT_MSG, true);
  return /"att"\s*:\s*true/.test(txt);
}
/** Zeilenumbrüche raus (keine eingeschleusten Kopfzeilen). */
const oneLine = (s: string) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();

/** Eine Mail über den eingestellten Weg verschicken. secret = entschlüsseltes Passwort bzw. API-Schlüssel. */
export async function deliver(cfg: MailCfg, secret: string, mail: Mail, o: { helo?: string; open?: Opener; fetcher?: typeof fetch } = {}) {
  const to = oneLine(mail.to), subject = oneLine(mail.subject), fromName = oneLine(cfg.fromName || ''), from = oneLine(cfg.from || '');
  const replyTo = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[A-Za-z]{2,}$/.test(oneLine(mail.replyTo || '')) ? oneLine(mail.replyTo!) : '';
  const f = o.fetcher || fetch;
  const atts = (mail.attachments || []).map(a => ({ ...a, name: attName(a.name), type: attType(a.type) }));
  if (cfg.kind === 'appsscript') {
    if (atts.length) { // vorher fragen, ob das Skript Anhänge kann (ein altes antwortet mit „to“-Fehler und verschickt nichts)
      if (!(await probeRelay(cfg, f))) throw new MailError(RELAY_OLD_MSG);
    }
    const res = await f(cfg.url!, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ secret: cfg.secret, to, subject, body: mail.body, ...(fromName ? { name: fromName } : {}), ...(replyTo ? { replyTo } : {}), ...(atts.length ? { attachments: atts.map(a => ({ name: a.name, type: a.type, b64: bytesB64(a.data) })) } : {}) }), redirect: 'follow' });
    const txt = await res.text();
    if (/"error"\s*:\s*"secret"/.test(txt)) throw new MailError(RELAY_KEY_MSG, true);
    if (/"error"\s*:\s*"to"/.test(txt)) throw new MailError('Das Google-Skript hat die Adresse des Empfängers nicht angenommen.');
    if (/"error"\s*:\s*"quota"/.test(txt)) throw new MailError('Google verschickt heute keine Mails mehr aus diesem Konto (Tagesgrenze erreicht). Morgen geht es weiter.', true);
    if (!res.ok || !/"ok"\s*:\s*true/.test(txt)) {
      // Antwortet das Skript sonst richtig, lag es an dieser einen Mail
      const works = await probeRelay(cfg, f).then(() => true, () => false);
      throw works ? new MailError('Google hat diese eine Mail nicht angenommen (Adresse falsch oder Tagesgrenze erreicht).') : new MailError(RELAY_SILENT_MSG, true);
    }
    return;
  }
  if (cfg.kind === 'smtp') return smtpSend(o.open || cloudflareOpener(), { host: cfg.host!, port: cfg.port!, security: cfg.security!, user: cfg.user!, pass: secret, from, fromName, to, subject, body: mail.body, replyTo, attachments: atts, helo: o.helo || 'localhost' });
  if (cfg.kind === 'brevo') {
    const res = await f('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': secret, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: fromName || from, email: from }, to: [{ email: to }], subject, textContent: mail.body, ...(replyTo ? { replyTo: { email: replyTo } } : {}), ...(atts.length ? { attachment: atts.map(a => ({ name: a.name, content: bytesB64(a.data) })) } : {}) }) });
    if (res.status === 201 || res.status === 200 || res.status === 202) return;
    const j = await res.json().catch(() => ({})) as { message?: string; code?: string };
    if (res.status === 401) throw new MailError('Brevo: Der API-Schlüssel stimmt nicht (oder wurde gelöscht).', true);
    if (/sender/i.test(j.message || '')) throw new MailError('Brevo: Die Absenderadresse ist dort noch nicht bestätigt – erst unter „Absender“ hinzufügen und bestätigen. (' + (j.message || res.status) + ')', true);
    throw new MailError('Brevo hat den Versand abgelehnt: ' + (j.message || 'Fehler ' + res.status));
  }
  if (cfg.kind === 'mailjet') {
    const res = await f('https://api.mailjet.com/v3.1/send', { method: 'POST', headers: { authorization: 'Basic ' + btoa(cfg.apiKey + ':' + secret), 'content-type': 'application/json' },
      body: JSON.stringify({ Messages: [{ From: { Email: from, Name: fromName || from }, To: [{ Email: to }], Subject: subject, TextPart: mail.body, ...(replyTo ? { ReplyTo: { Email: replyTo } } : {}), ...(atts.length ? { Attachments: atts.map(a => ({ ContentType: a.type, Filename: a.name, Base64Content: bytesB64(a.data) })) } : {}) }] }) });
    const j = await res.json().catch(() => ({})) as { Messages?: { Status?: string; Errors?: { ErrorMessage?: string }[] }[]; ErrorMessage?: string };
    if (res.ok && j.Messages?.[0]?.Status === 'success') return;
    if (res.status === 401) throw new MailError('Mailjet: API-Schlüssel oder geheimer Schlüssel stimmen nicht.', true);
    const msg = j.Messages?.[0]?.Errors?.[0]?.ErrorMessage || j.ErrorMessage || 'Fehler ' + res.status;
    if (/sender|from/i.test(msg)) throw new MailError('Mailjet: Die Absenderadresse ist dort noch nicht bestätigt – erst unter „Absenderadressen & Domains“ hinzufügen und bestätigen. (' + msg + ')', true);
    throw new MailError('Mailjet hat den Versand abgelehnt: ' + msg);
  }
  if (cfg.kind === 'mailgun') {
    const base = cfg.region === 'us' ? 'https://api.mailgun.net' : 'https://api.eu.mailgun.net';
    const fields: Record<string, string> = { from: fromName ? '"' + fromName.replace(/"/g, '') + '" <' + from + '>' : from, to, subject, text: mail.body, ...(replyTo ? { 'h:Reply-To': replyTo } : {}) };
    let form: URLSearchParams | FormData = new URLSearchParams(fields);
    if (atts.length) { // mit Anhang: multipart (Kopfzeile content-type setzt fetch selbst samt Grenze)
      const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.append(k, v);
      for (const a of atts) fd.append('attachment', new Blob([a.data], { type: a.type }), a.name);
      form = fd;
    }
    const res = await f(base + '/v3/' + encodeURIComponent(cfg.domain || '') + '/messages', { method: 'POST', headers: { authorization: 'Basic ' + btoa('api:' + secret) }, body: form });
    if (res.ok) return;
    const t = await res.text().catch(() => '');
    if (res.status === 401) throw new MailError('Mailgun: Der API-Schlüssel stimmt nicht.', true);
    if (res.status === 404) throw new MailError('Mailgun: Die Domain „' + cfg.domain + '“ gibt es in der gewählten Region (' + (cfg.region === 'us' ? 'USA' : 'EU') + ') nicht. Domain und Region prüfen.', true);
    if (res.status === 403) throw new MailError('Mailgun: Versand nicht erlaubt – ist die Domain schon bestätigt (DNS-Einträge)? Ohne bestätigte Domain gehen Mails nur an freigegebene Testadressen.');
    throw new MailError('Mailgun hat den Versand abgelehnt: ' + (t.slice(0, 200) || 'Fehler ' + res.status));
  }
  throw new MailError('Unbekannter Versandweg.', true);
}

/* ---------- SMTP (eigenes Postfach) über eine TCP-Verbindung von Cloudflare ---------- */
export interface Conn { read(): Promise<Uint8Array | null>; write(d: Uint8Array): Promise<void>; startTls(): Conn; close(): Promise<void> }
export type Opener = (host: string, port: number, mode: 'on' | 'starttls') => Conn;
/** Echte Verbindung (Port 25 ist bei Cloudflare gesperrt; 465 = TLS, 587 = STARTTLS). */
export function cloudflareOpener(): Opener {
  return (host, port, mode) => wrap(connect({ hostname: host, port }, { secureTransport: mode, allowHalfOpen: false }));
}
function wrap(s: Socket): Conn {
  const r = s.readable.getReader(), w = s.writable.getWriter();
  const free = () => { try { r.releaseLock(); } catch { /* schon frei */ } try { w.releaseLock(); } catch { /* schon frei */ } };
  return {
    async read() { const x = await r.read(); return x.done ? null : x.value; },
    write: d => w.write(d),
    startTls() { free(); return wrap(s.startTls()); },
    async close() { free(); try { await s.close(); } catch { /* egal */ } },
  };
}

const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) => { let s = ''; for (const x of bytes) s += String.fromCharCode(x); return btoa(s); };
const b64s = (s: string) => b64(enc.encode(s));
/** RFC 2047: Nicht-ASCII als =?UTF-8?B?…?=, in Stücken (je höchstens 45 Byte → 72 Zeichen pro Wort). */
export function encodeWord(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  const words: string[] = [];
  let cur = '';
  for (const ch of s) {
    if (enc.encode(cur + ch).length > 45) { words.push(cur); cur = ''; }
    cur += ch;
  }
  if (cur) words.push(cur);
  return words.map(w => '=?UTF-8?B?' + b64s(w) + '?=').join('\r\n ');
}
/** Komplette Nachricht (Kopf + base64-Text, kein Punkt am Zeilenanfang möglich). */
export function buildMessage(m: { from: string; fromName: string; to: string; subject: string; body: string; replyTo?: string; attachments?: Attachment[]; now?: Date; id?: string; boundary?: string }): string {
  const name = m.fromName ? (/^[\x20-\x7e]*$/.test(m.fromName) ? '"' + m.fromName.replace(/["\\]/g, '') + '"' : encodeWord(m.fromName)) + ' ' : '';
  const domain = m.from.split('@')[1] || 'localhost';
  const body = b64s(m.body.replace(/\r?\n/g, '\r\n')).replace(/.{1,76}/g, '$&\r\n');
  const head = ['From: ' + name + '<' + m.from + '>', 'To: <' + m.to + '>', ...(m.replyTo ? ['Reply-To: <' + m.replyTo + '>'] : []), 'Subject: ' + encodeWord(m.subject),
    'Date: ' + (m.now || new Date()).toUTCString().replace('GMT', '+0000'), 'Message-ID: <' + (m.id || crypto.randomUUID()) + '@' + domain + '>', 'MIME-Version: 1.0'];
  if (!m.attachments?.length) return [...head, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', body].join('\r\n');
  // mit Anhang: multipart/mixed – Text, dann jede Datei in base64 (Zeilen zu 76 Zeichen)
  const bd = m.boundary || '=_cv_' + crypto.randomUUID().replace(/-/g, '');
  const parts = ['--' + bd, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', body.replace(/\r\n$/, '')];
  for (const a of m.attachments) {
    const n = attName(a.name);
    parts.push('--' + bd, 'Content-Type: ' + attType(a.type) + '; name="' + n + '"', 'Content-Transfer-Encoding: base64', 'Content-Disposition: attachment; filename="' + n + '"', '', bytesB64(a.data).replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, ''));
  }
  parts.push('--' + bd + '--');
  return [...head, 'Content-Type: multipart/mixed; boundary="' + bd + '"', '', parts.join('\r\n')].join('\r\n');
}

interface SmtpOpts { host: string; port: number; security: 'tls' | 'starttls'; user: string; pass: string; from: string; fromName: string; to: string; subject: string; body: string; replyTo?: string; attachments?: Attachment[]; helo: string }
const STEP_MS = 15_000;
export async function smtpSend(open: Opener, o: SmtpOpts, stepMs = STEP_MS) {
  let conn: Conn;
  try { conn = open(o.host, o.port, o.security === 'tls' ? 'on' : 'starttls'); }
  catch { throw new MailError('Keine Verbindung zu ' + o.host + ':' + o.port + ' – Server und Port prüfen.', true); }
  let buf = '';
  const dec = new TextDecoder();
  const timed = <T>(p: Promise<T>, what: string) => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new MailError('Der Mailserver antwortet nicht (' + what + '). Server, Port und Verschlüsselung prüfen.', true)), stepMs))]);
  /** Eine (ggf. mehrzeilige) Antwort lesen: „250-…“ … „250 …“. */
  const reply = async (what: string): Promise<{ code: number; text: string }> => {
    const lines: string[] = [];
    for (;;) {
      const i = buf.indexOf('\n');
      if (i < 0) {
        const chunk = await timed(conn.read(), what);
        if (!chunk) throw new MailError('Der Mailserver hat die Verbindung beendet (' + what + ').', true);
        buf += dec.decode(chunk, { stream: true });
        continue;
      }
      const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
      lines.push(line);
      if (!/^\d{3}-/.test(line)) return { code: Number(line.slice(0, 3)) || 0, text: lines.join('\n') };
    }
  };
  const send = (line: string) => timed(conn.write(enc.encode(line + '\r\n')), 'Senden');
  const expect = async (what: string, ok: number[], hint?: (code: number, text: string) => string) => {
    const r = await reply(what);
    if (!ok.includes(r.code)) throw new MailError((hint ? hint(r.code, r.text) : 'Der Mailserver lehnt ab (' + what + ')') + ' – Antwort: ' + r.text.split('\n').pop(), what !== 'Empfänger' && what !== 'Nachricht');
    return r;
  };
  try {
    try { await expect('Begrüßung', [220]); }
    catch (e) { throw e instanceof MailError && /antwortet nicht|beendet/.test(e.message) ? new MailError('Keine Verbindung zu ' + o.host + ':' + o.port + ' – Server, Port und Verschlüsselung (465 = SSL/TLS, 587 = STARTTLS) prüfen.', true) : e; }
    await send('EHLO ' + o.helo);
    let ehlo = await expect('EHLO', [250]);
    if (o.security === 'starttls') {
      if (!/^250[ -]STARTTLS\b/im.test(ehlo.text)) throw new MailError('Der Server bietet auf Port ' + o.port + ' kein STARTTLS an – mit Port 465 (SSL/TLS) versuchen.', true);
      await send('STARTTLS');
      await expect('STARTTLS', [220], () => 'Der Server bietet kein STARTTLS – mit Port 465 (SSL/TLS) versuchen');
      conn = conn.startTls(); buf = '';
      await send('EHLO ' + o.helo);
      ehlo = await expect('EHLO nach STARTTLS', [250]);
    }
    const authHint = () => 'Anmeldung abgelehnt: Benutzername oder Passwort stimmen nicht. Bei GMX und WEB.DE zuerst „POP3/IMAP-Zugriff“ erlauben; bei Gmail ein App-Passwort, bei der Telekom das „Passwort für E-Mail-Programme“, bei Proton Mail ein SMTP-Token verwenden';
    const methods = (/^250[ -]AUTH[ =](.*)$/im.exec(ehlo.text)?.[1] || 'PLAIN LOGIN').toUpperCase();
    if (methods.includes('PLAIN')) {
      await send('AUTH PLAIN ' + b64s('\u0000' + o.user + '\u0000' + o.pass));
      await expect('Anmeldung', [235], authHint);
    } else {
      await send('AUTH LOGIN'); await expect('Anmeldung', [334], authHint);
      await send(b64s(o.user)); await expect('Anmeldung', [334], authHint);
      await send(b64s(o.pass)); await expect('Anmeldung', [235], authHint);
    }
    await send('MAIL FROM:<' + o.from + '>');
    await expect('Absender', [250], () => 'Der Server nimmt diese Absenderadresse nicht an – sie muss zum Postfach passen (meist genau die Adresse, mit der du dich anmeldest)');
    await send('RCPT TO:<' + o.to + '>');
    await expect('Empfänger', [250, 251], () => 'Der Server nimmt den Empfänger nicht an');
    await send('DATA');
    await expect('Nachricht', [354]);
    await timed(conn.write(enc.encode(buildMessage(o) + '\r\n.\r\n')), 'Senden');
    await expect('Nachricht', [250], () => 'Der Server hat die Nachricht nicht angenommen (Tagesgrenze erreicht oder als Spam eingestuft?)');
    try { await send('QUIT'); } catch { /* egal */ }
  } catch (e) {
    // Netzwerkfehler (Name unbekannt, Verbindung abgelehnt, TLS) verständlich machen
    if (e instanceof MailError) throw e;
    throw new MailError('Keine Verbindung zu ' + o.host + ':' + o.port + ' – Server, Port und Verschlüsselung (465 = SSL/TLS, 587 = STARTTLS) prüfen. (' + (e instanceof Error ? e.message : String(e)) + ')', true);
  } finally {
    await conn!.close().catch(() => {});
  }
}
