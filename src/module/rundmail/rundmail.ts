import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, requireDecider, requireOrga } from '../../con';
import { line, multiline } from '../../rules';
import { plain } from '../../richtext';
import { EMAIL, mailBudget, mailDown, mailCfg, mailLeft, sendMail, sendWithImage } from '../../mail';
import { PAY_IMAGE_NOTE, payImage } from '../../girocode';
import { onlyWay } from '../../zahlwege';
import { euro, loadRegSettings } from '../anmeldung/registration';
import { reserveOf } from '../einladungen/invites';
import { type Kind, checkTexts, conVals, euroL, fillSubject, fillText, paymentBlock, paymentInfo, payRef, personValues, refNo, sampleName, samplePerson, usesPerson } from '../../textvars';
import { randomToken, sha256Hex } from '../../crypto';
import type { RegSettings } from '../anmeldung/registration';
import { kickAccess } from '../konten/accounts';
import { contractText, openAmount } from '../anmeldung/signup';
import { capacityWarnings, waitlistWarnings } from '../anmeldung/regadmin';
import { defaultLang, keep, langOf, mailT, t, type Lang } from '../../i18n/i18n';
import { modulesOf } from '../../modulkatalog';

/**
 * Rundmail der Orga an angemeldete Teilnehmende einer Con (je Anmeldung eine Mail an die Anmelde-Adresse).
 * Versand über eine Warteschlange in kleinen Portionen; was heute nicht mehr geht, folgt automatisch an den nächsten Tagen.
 * Platzhalter ({Vorname}, {Nummer}, {Con-Datum} … siehe textvars.ts) werden vor dem Einreihen geprüft und beim Versand gefüllt.
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const MAILING_BATCH = 10;
const STALE_MS = 10 * 60e3, MAX_TRIES = 3, MAX_RECIPIENTS = 1000;
export const AUDIENCES = {
  confirmed: 'Alle Angemeldeten',
  unpaid: 'Mit zugesagtem Platz, noch nicht bezahlt',
  waitlist: 'Warteliste',
  all: 'Zugesagter Platz und Warteliste',
  pending: 'Zu entscheiden (noch keine Zusage oder Warteliste)',
} as const;
/** Mails aus der Anmeldeliste (ausgewählte Anmeldungen): Zusage mit Zahlungsaufforderung bzw. Warteliste. */
export const DECISIONS = { zusage: 'Zusage mit Zahlungsaufforderung', warteliste: 'Warteliste (Absage)' } as const;
type Audience = keyof typeof AUDIENCES | keyof typeof DECISIONS;

interface Reg { id: string; email: string; status: string; ref_no: number; amount: number; amount_override: number | null; paid_ms: number | null; paid_amount: number | null; helper?: number; pay_way?: string }
const inAudience = (r: Reg, a: Audience) =>
  a === 'confirmed' || a === 'zusage' ? r.status === 'confirmed'
  : a === 'waitlist' || a === 'warteliste' ? r.status === 'waitlist'
  : a === 'pending' ? r.status === 'pending'
  : a === 'all' ? r.status === 'confirmed' || r.status === 'waitlist'
  : r.status === 'confirmed' && openAmount(r) > 0;
const kindOf = (a: Audience): Kind => a === 'zusage' ? 'zusage' : a === 'warteliste' ? 'warteliste' : 'rundmail';
const regsOf = async (env: Env, con: ConRow) =>
  (await env.DB.prepare("SELECT id, email, status, ref_no, amount, amount_override, paid_ms, paid_amount, helper FROM registrations WHERE con_id = ? AND status IN ('confirmed', 'waitlist', 'pending')").bind(con.id).all<Reg>()).results;

/** Orga: Empfängerzahlen je Auswahl, Versandlage, bisherige Rundmails mit Fortschritt. */
export async function mailingOverview(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const regs = await regsOf(env, con), pay = modulesOf(con).zahlung;
  // „Preise & Zahlung“ aus: keine Auswahl „noch nicht bezahlt“, Zusage ohne Zahlungsaufforderung
  const audiences = pay ? AUDIENCES : Object.fromEntries(Object.entries(AUDIENCES).filter(([k]) => k !== 'unpaid'));
  const decisions = pay ? DECISIONS : { ...DECISIONS, zusage: 'Zusage' };
  const counts = Object.fromEntries((Object.keys(audiences) as Audience[]).map(a => [a, new Set(regs.filter(r => inAudience(r, a)).map(r => r.email)).size]));
  const { results } = await env.DB.prepare(`SELECT m.id, m.subject, m.audience, m.created_ms,
      SUM(r.status = 'sent') AS sent, SUM(r.status IN ('queued', 'sending')) AS waiting, SUM(r.status = 'failed') AS failed, SUM(r.status = 'skipped') AS skipped, COUNT(r.id) AS total
    FROM mailings m LEFT JOIN mailing_recipients r ON r.mailing_id = m.id WHERE m.con_id = ? GROUP BY m.id ORDER BY m.created_ms DESC LIMIT 30`).bind(con.id)
    .all<{ id: string; subject: string; audience: string; created_ms: number; sent: number; waiting: number; failed: number; skipped: number; total: number }>();
  return json({
    mailReady: !!(await mailCfg(env)), left: Math.max(0, (await mailLeft(env)) - (await reserveOf(env))), audiences, decisions, counts,
    mailings: results.map(m => ({ id: m.id, subject: m.subject, audience: m.audience, createdMs: m.created_ms, total: m.total, sent: m.sent || 0, waiting: m.waiting || 0, failed: m.failed || 0, skipped: m.skipped || 0 })),
  });
}

function input(b: Record<string, unknown>) {
  const subject = line(b.subject, 120, 'einen Betreff');
  const body = multiline(b.body, 8000);
  if (!body.trim()) fail(400, 'Bitte einen Text schreiben.');
  const audience = String(b.audience ?? '') as Audience;
  if (!(audience in AUDIENCES)) fail(400, 'Bitte auswählen, wer die Rundmail bekommt.');
  return { subject, body, audience };
}

/** Rundmail anlegen: Empfänger einreihen (je Adresse einmal) und gleich eine erste Portion verschicken. */
export async function mailingCreate(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  if (!(await mailCfg(env))) fail(503, 'Der E-Mail-Versand ist noch nicht eingerichtet: Startseite der Con-Verwaltung (als Admin) › Einstellungen › System › E-Mail-Versand.');
  const m = input(await readBody(req));
  if (m.audience === 'unpaid' && !modulesOf(con).zahlung) fail(400, 'Bitte auswählen, wer die Rundmail bekommt.');
  const seen = new Set<string>(), to = (await regsOf(env, con)).filter(r => inAudience(r, m.audience) && !seen.has(r.email) && !!seen.add(r.email));
  if (!to.length) fail(409, 'Für diese Auswahl gibt es keine Empfänger.');
  if (to.length > MAX_RECIPIENTS) fail(409, 'Höchstens ' + MAX_RECIPIENTS + ' Empfänger je Rundmail.');
  const origin = new URL(req.url).origin, s = await loadRegSettings(env, con);
  const names = await mainNames(env, con);
  checkTexts('rundmail', [m.subject, m.body], await mailValues(env, con, s, origin, 42), to.map(r => ({ who: r.email, vals: personValues(valsOf(r, s, names.get(r.id))) })));
  const id = crypto.randomUUID(), now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO mailings (id, con_id, subject, body, audience, origin, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, con.id, m.subject, m.body, m.audience, origin, now),
    ...to.map((r, i) => env.DB.prepare('INSERT INTO mailing_recipients (id, mailing_id, con_id, registration_id, email, created_ms) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), id, con.id, r.id, r.email, now + i)),
  ]);
  const sent = await processMailings(env, MAILING_BATCH);
  return json({ ok: true, id, recipients: to.length, ...sent }, 201);
}

/** Probemail an eine Adresse (Platzhalter mit Beispielwerten). */
export async function mailingTest(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), m = input(b), to = String(b.to ?? '').trim().toLowerCase();
  if (!EMAIL.test(to)) fail(400, 'Bitte eine gültige E-Mail-Adresse für die Probe eingeben.');
  if ((await mailBudget(env)) <= 0) fail(429, 'Das Tageskontingent für Mails ist aufgebraucht. Bitte morgen noch einmal.');
  const p = await sampleMail(req, env, con, m);
  const note = t('Probemail mit Beispieldaten: Durch diesen Versand wurde niemand angemeldet.', await defaultLang(env));
  await sendMail(env, { kind: 'sonstige', con: con.id }, to, '[Probe] ' + p.subject, note + '\n\n—\n\n' + p.text);
  return json({ ok: true });
}

/** Die beiden Zahlungsplatzhalter verwenden denselben einmal aufgelösten Text. */
async function mailValues(env: Env, con: ConRow, s: RegSettings, origin: string, number: number, L?: Lang, name = '') {
  const vals = await conVals(env, con, s, origin, L);
  vals.Zahlungsinfo = plain(paymentInfo(s, vals, number, name));
  return vals;
}

/** Rundmail mit Beispielwerten (Anna Beispiel, Nummer 42, 42 €) füllen – für Probe und Vorschau. */
async function sampleMail(req: Request, env: Env, con: ConRow, m: { subject: string; body: string }) {
  const origin = new URL(req.url).origin, s = await loadRegSettings(env, con);
  const L = await defaultLang(env), vals = await mailValues(env, con, s, origin, 42, L, sampleName(L));
  const sample = { ...vals, ...samplePerson({ ...s, paymentText: vals.Zahlungsinfo }, L) };
  checkTexts('rundmail', [m.subject, m.body], sample);
  return { subject: fillSubject(m.subject, sample), text: mailT(keep(fillText(m.body, sample)) + footer(con, origin), L) };
}

/** Orga: Vorschau der Rundmail, so wie sie bei einer Beispielperson ankäme (nichts wird verschickt). */
export async function mailingPreview(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  return json(await sampleMail(req, env, con, input(await readBody(req))));
}

/**
 * Orga wählt Anmeldungen aus: Zusage (→ angemeldet, Mail mit Zahlungsaufforderung) oder Warteliste (→ Mail mit Entschuldigung).
 * Texte mit Platzhaltern (Textbausteine „zusage“/„warteliste“) werden vorher geprüft; die Mails laufen über die Warteschlange.
 * Ohne Mailversand ändert sich nur der Status. Kostenlose/Helfer bekommen nach der Zusage gleich ihren Pinnwand-Zugang.
 */
export async function decide(req: Request, env: Env, con: ConRow) {
  await requireDecider(req, env, con);
  const b = await readBody(req), decision = String(b.decision ?? '') as keyof typeof DECISIONS;
  if (!(decision in DECISIONS)) fail(400, 'Bitte Zusage oder Warteliste wählen.');
  const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(String))] : [];
  if (!ids.length) fail(400, 'Bitte mindestens eine Anmeldung auswählen.');
  if (ids.length > MAX_RECIPIENTS) fail(400, 'Höchstens ' + MAX_RECIPIENTS + ' auf einmal.');
  const all = await env.DB.prepare("SELECT id, email, status, ref_no, amount, amount_override, paid_ms, paid_amount, helper FROM registrations WHERE con_id = ? AND status NOT IN ('purged')").bind(con.id).all<Reg>();
  const byId = new Map(all.results.map(r => [r.id, r]));
  const allowed = decision === 'zusage' ? ['pending', 'waitlist', 'ghost'] : ['pending'];
  const regs = ids.map(id => byId.get(id)).filter((r): r is Reg => !!r && allowed.includes(r.status));
  if (!regs.length) fail(409, decision === 'zusage' ? 'Keine der ausgewählten Anmeldungen wartet noch auf eine Zusage.' : 'Auf die Warteliste kommen nur Anmeldungen, über die noch zu entscheiden ist.');
  const mail = !!(await mailCfg(env)), origin = new URL(req.url).origin, s = await loadRegSettings(env, con), kind = decision as Kind;
  const subject = mail ? line(b.subject, 120, 'einen Betreff') : '', body = mail ? multiline(b.body, 8000) : '';
  if (mail && !body.trim()) fail(400, 'Bitte einen Text schreiben.');
  const names = await mainNames(env, con);
  if (mail) checkTexts(kind, [subject, body], await mailValues(env, con, s, origin, 42), regs.map(r => ({ who: r.email, vals: personValues(valsOf(r, s, names.get(r.id))) })));
  // Hinweis, wenn die Zusagen die Plätze überschreiten (Übernachtung laut Belegung, Tagesgäste je Tag) – die Orga darf das bewusst
  const warnings = decision === 'zusage' ? await capacityWarnings(env, con, regs.map(r => r.id)) : await waitlistWarnings(env, con, regs.map(r => r.id), await langOf(req, env));
  // Statuswechsel und Mailaufträge in EINER Transaktion: entweder alle Ausgewählten bekommen Status und Mail, oder (bei einem Fehler)
  // ändert sich gar nichts und die Orga kann es einfach noch einmal versuchen. Mengenbasiert, damit es auch bei großen Gruppen ein Schritt bleibt.
  const now = Date.now(), status = decision === 'zusage' ? 'confirmed' : 'waitlist', idsJson = JSON.stringify(regs.map(r => r.id));
  const stmts: D1PreparedStatement[] = [env.DB.prepare(`UPDATE registrations SET status = ?1, status_ms = ?2, updated_ms = ?2, wait_sort = NULL
      WHERE con_id = ?3 AND id IN (SELECT value FROM json_each(?4)) AND status IN (SELECT value FROM json_each(?5))`).bind(status, now, con.id, idsJson, JSON.stringify(allowed))];
  if (mail) {
    const id = crypto.randomUUID();
    stmts.push(env.DB.prepare('INSERT INTO mailings (id, con_id, subject, body, audience, origin, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, con.id, subject, body, decision, origin, now));
    // je Adresse eine Mail (zwei Anmeldungen mit derselben Adresse: eine Mail)
    stmts.push(env.DB.prepare(`INSERT OR IGNORE INTO mailing_recipients (id, mailing_id, con_id, registration_id, email, created_ms)
      SELECT lower(hex(randomblob(16))), ?1, ?2, r.id, r.email, ?3 + j.key FROM json_each(?4) j JOIN registrations r ON r.id = j.value
      WHERE r.con_id = ?2 AND r.status = ?5 AND r.status_ms = ?3`).bind(id, con.id, now, idsJson, status));
  }
  const res = await env.DB.batch(stmts);
  const changed = res[0].meta.changes, queued = mail ? res[2].meta.changes : 0;
  const sent = mail ? await processMailings(env, MAILING_BATCH) : { sent: 0, left: 0 };
  if (decision === 'zusage') await kickAccess(env, origin); // kostenlos/Helfer: Pinnwand-Zugang gleich
  return json({ ok: true, changed, skipped: ids.length - changed, mailed: mail, queued, sent: sent.sent, left: sent.left, warnings });
}

/** Orga: Mail an eine einzelne Anmeldung (Hauptadresse oder eine eigene Adresse einer Person darin) – sofort, mit Platzhaltern. */
export async function regMail(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  // preview: nur den fertigen Text liefern (Vorschau, oder zum Kopieren ohne Mailversand)
  const b = await readBody(req), preview = b.preview === true;
  if (!preview && !(await mailCfg(env))) throw new ApiError(409, 'Der E-Mail-Versand ist noch nicht eingerichtet.', { noMail: true });
  const subject = line(b.subject, 120, 'einen Betreff'), body = multiline(b.body, 8000);
  if (!body.trim()) fail(400, 'Bitte einen Text schreiben.');
  const reg = await env.DB.prepare("SELECT id, email, status, ref_no, amount, amount_override, paid_ms, paid_amount, helper, (SELECT pay_way FROM registrants p WHERE p.registration_id = registrations.id ORDER BY p.sort LIMIT 1) AS pay_way FROM registrations WHERE id = ? AND con_id = ? AND status != 'purged'").bind(id, con.id).first<Reg>();
  if (!reg) return fail(404, 'Diese Anmeldung gibt es nicht mehr.');
  const people = (await env.DB.prepare('SELECT first_name, last_name, email FROM registrants WHERE registration_id = ? ORDER BY sort').bind(reg.id).all<{ first_name: string; last_name: string; email: string | null }>()).results;
  const to = String(b.to ?? reg.email).trim().toLowerCase();
  const who = to === reg.email.toLowerCase() ? people[0] : people.find(p => (p.email || '').toLowerCase() === to);
  if (!who) fail(400, 'An diese Adresse geht es nur, wenn sie zur Anmeldung gehört.');
  if (!preview && (await mailBudget(env)) <= 0) fail(429, 'Das Tageskontingent für Mails ist aufgebraucht. Bitte morgen noch einmal.');
  const origin = new URL(req.url).origin, s = onlyWay(await loadRegSettings(env, con), reg.pay_way || '');
  const L = await defaultLang(env), common = await mailValues(env, con, s, origin, reg.ref_no, L, fullName(people[0]));
  const person = personValues(valsOf(reg, { ...s, paymentText: common.Zahlungsinfo }, who, L, fullName(people[0])));
  checkTexts('rundmail', [subject, body], common, [{ who: to, vals: person }]);
  const vals = { ...common, ...person };
  if (preview) return json({ to, subject: fillSubject(subject, vals), text: mailT(keep(fillText(body, vals)) + footer(con, origin), L) });
  await sendWithImage(env, { kind: 'rundmail', con: con.id }, to, keep(fillSubject(subject, vals)), qr => keep(fillText(body, vals)) + (qr ? '\n\n' + PAY_IMAGE_NOTE : '') + footer(con, origin), L, await imageFor(s, reg, body, fullName(people[0])));
  return json({ ok: true, to });
}

export async function mailingSendNow(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  return json({ ok: true, ...(await processMailings(env, MAILING_BATCH)) });
}

/** Vor- und Nachname der anmeldenden Person (erste Person) je Anmeldung. */
async function mainNames(env: Env, con: ConRow) {
  const { results } = await env.DB.prepare('SELECT registration_id, first_name, last_name FROM registrants WHERE con_id = ? AND sort = 0').bind(con.id).all<{ registration_id: string; first_name: string; last_name: string }>();
  return new Map(results.map(r => [r.registration_id, r]));
}
const fullName = (n?: { first_name: string; last_name: string } | null) => n ? (n.first_name + ' ' + n.last_name).trim() : '';
export const valsOf = (r: Reg, s: RegSettings, n?: { first_name: string; last_name: string }, L: Lang = 'de', payer = fullName(n)) => // payer: wer angemeldet hat (steht auf Wunsch im Verwendungszweck)
  ({ Vorname: n?.first_name || '', Nachname: n?.last_name || '', Nummer: refNo(s, r.ref_no), Zweck: payRef(s, r.ref_no, payer), Betrag: euroL(r.paid_ms && openAmount(r) > 0 ? openAmount(r) : r.amount_override ?? r.amount, L), Zahlung: paymentBlock(r, payRef(s, r.ref_no, payer), s, c => euroL(c, L), L) });
/** QR-Code zum Überweisen: nur, wenn der Text die Zahlung nennt und bei dieser Anmeldung wirklich etwas offen ist. */
const imageFor = (s: RegSettings, r: Reg, body: string, payer: string) => {
  const due = s.payment === false || r.helper || r.status !== 'confirmed' ? 0 : openAmount(r);
  return due > 0 && usesPerson([body], ['Zahlung', 'Zahlungsinfo']) ? payImage(s, due, payRef(s, r.ref_no, payer)) : Promise.resolve(null);
};
/** Fußzeile (deutsch; wird beim Versand in die Sprache der Instanz übersetzt – der Text der Orga davor ist mit keep geschützt) */
const footer = (con: ConRow, origin: string) => '\n\n—\n' + keep(con.name) + '\nDu bekommst diese Mail, weil du dich für ' + keep(con.name) + ' angemeldet hast. Deine Anmeldung ansehen oder ändern: über deinen persönlichen Link (aus der Mail mit der Zusage) oder auf der Anmeldeseite mit „Link neu schicken“ (' + origin + '/c/' + con.slug + '/anmeldung).';

/**
 * Warteschlange abarbeiten (alle Cons, wie bei den Einladungen). Vor jeder Mail wird geprüft, ob die Anmeldung noch
 * zur Auswahl passt (z. B. inzwischen storniert oder bezahlt) – dann wird sie übersprungen.
 */
export async function processMailings(env: Env, max = MAILING_BATCH): Promise<{ sent: number; skipped: number; failed: number; left: number }> {
  const res = { sent: 0, skipped: 0, failed: 0, left: 0 };
  if (!(await mailCfg(env))) return res;
  const room = Math.min(max, (await mailLeft(env)) - (await reserveOf(env)));
  if (room > 0) {
    const claim = crypto.randomUUID(), now = Date.now();
    const rows = (await env.DB.prepare(`UPDATE mailing_recipients SET status = 'sending', claim_id = ?1, claim_ms = ?2
        WHERE id IN (SELECT id FROM mailing_recipients WHERE status = 'queued' OR (status = 'sending' AND claim_ms < ?3) ORDER BY created_ms LIMIT ?4)
        RETURNING *`).bind(claim, now, now - STALE_MS, room).all<{ id: string; mailing_id: string; con_id: string; registration_id: string; email: string; tries: number }>()).results;
    const mailings = new Map<string, { subject: string; body: string; audience: Audience; origin: string } | null>(), cons = new Map<string, ConRow | null>();
    for (const r of rows) {
      const done = (st: string, extra = '', ...vals: unknown[]) => env.DB.prepare(`UPDATE mailing_recipients SET status = ?, claim_id = NULL${extra} WHERE id = ? AND claim_id = ?`).bind(st, ...vals, r.id, claim).run();
      if (!mailings.has(r.mailing_id)) mailings.set(r.mailing_id, await env.DB.prepare('SELECT subject, body, audience, origin FROM mailings WHERE id = ?').bind(r.mailing_id).first());
      if (!cons.has(r.con_id)) cons.set(r.con_id, await env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(r.con_id).first<ConRow>());
      const m = mailings.get(r.mailing_id), con = cons.get(r.con_id);
      const reg = await env.DB.prepare('SELECT id, email, status, ref_no, amount, amount_override, paid_ms, paid_amount, helper, (SELECT pay_way FROM registrants p WHERE p.registration_id = registrations.id ORDER BY p.sort LIMIT 1) AS pay_way FROM registrations WHERE id = ?').bind(r.registration_id).first<Reg>();
      if (!m || !con || !reg || !inAudience(reg, m.audience)) { await done('skipped'); res.skipped++; continue; }
      if ((await mailBudget(env)) <= 0) { await done('queued'); break; }
      const s = onlyWay(await loadRegSettings(env, con), reg.pay_way || ''); // gewählter Zahlungsweg: nur der passt zum Betrag
      const first = await env.DB.prepare('SELECT first_name, last_name FROM registrants WHERE registration_id = ? ORDER BY sort LIMIT 1').bind(reg.id).first<{ first_name: string; last_name: string }>();
      const L = await defaultLang(env), common = await mailValues(env, con, s, m.origin, reg.ref_no, L, fullName(first));
      const vals = { ...common, ...personValues(valsOf(reg, { ...s, paymentText: common.Zahlungsinfo }, first || undefined, L)) };
      let undoLink: (() => Promise<unknown>) | null = null;
      try {
        // Zusage/Warteliste: persönlicher Link zum Ansehen, Ändern und Stornieren (eigener Mail-Link, der Link auf dem Gerät bleibt gültig)
        let foot = footer(con, m.origin);
        if (kindOf(m.audience) !== 'rundmail') {
          const token = randomToken(), hash = await sha256Hex(token);
          const before = (await env.DB.prepare('SELECT mail_token_hash AS h FROM registrations WHERE id = ?').bind(reg.id).first<{ h: string | null }>())?.h ?? null;
          await env.DB.prepare('UPDATE registrations SET mail_token_hash = ? WHERE id = ?').bind(hash, reg.id).run();
          // geht die Mail nicht raus, gilt der Link aus der letzten Mail weiter
          undoLink = () => env.DB.prepare('UPDATE registrations SET mail_token_hash = ? WHERE id = ? AND mail_token_hash = ?').bind(before, reg.id, hash).run();
          const contract = kindOf(m.audience) === 'zusage' ? await contractText(env, con, reg.id, m.origin, L) : '';
          foot = '\n\n—\n' + (contract ? contract + '\n\n' : '') + 'Deine Anmeldung ansehen, ändern oder stornieren:\n' + m.origin + '/c/' + con.slug + '/anmeldung#t=' + token + '\nDiesen Link bitte nicht weitergeben.';
        }
        await sendWithImage(env, { kind: kindOf(m.audience) === 'rundmail' ? 'rundmail' : 'zusage', con: con.id }, reg.email, keep(fillSubject(m.subject, vals)), qr => keep(fillText(m.body, vals)) + (qr ? '\n\n' + PAY_IMAGE_NOTE : '') + foot, L, await imageFor(s, reg, m.body, fullName(first))); // Text der Orga bleibt, Fußzeile in der Sprache der Instanz
        await done('sent', ', sent_ms = ?, tries = tries + 1', Date.now()); res.sent++;
      } catch (e) {
        console.error('rundmail', e);
        await undoLink?.();
        if (mailDown(e)) { await done('queued'); break; } // Versand gestört: später weiter, zählt nicht
        await done(r.tries + 1 >= MAX_TRIES ? 'failed' : 'queued', ', tries = tries + 1'); res.failed++;
      }
    }
  }
  res.left = (await env.DB.prepare("SELECT COUNT(*) AS n FROM mailing_recipients WHERE status IN ('queued', 'sending')").first<{ n: number }>())?.n || 0;
  return res;
}
