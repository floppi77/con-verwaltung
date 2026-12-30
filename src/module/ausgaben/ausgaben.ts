import type { Env } from '../../env';
import { orgaOf, type ConRow } from '../../con';
import { ApiError, json, readBody } from '../../http';
import { currency } from '../../currency';
import { clean } from '../../rules';
import { zonedParts } from '../../tz';
import { isDemo } from '../../demo/demo-basis';
import { collect } from '../../finanzamt';
import { categories, expenseFile, removeReceipts } from './records';
import { cfgOf } from '../rechnung/rechnung';

// handleConApi prüft das Modul. Auch mit Orga-Link kein Zugriff auf Finanzdaten.
async function admin(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).admin) throw new ApiError(401, 'Nur für den Admin.');
}
export async function expenseList(req: Request, env: Env, con: ConRow) {
  await admin(req,env,con);
  const { expenses, sum, currency } = await collect(env,con.id);
  return json({ margin: cfgOf(con).taxMode === 'margin', expenses, sum, currency, demo: isDemo(env), today: zonedParts(Date.now(),con.time_zone).date });
}

function text(value: unknown, limit: number, optional = false) {
  const raw = typeof value === 'string' ? value.trim() : '', t = clean(raw);
  if ((!optional && !t) || t.length > limit || /[\x00-\x1f]/.test(raw)) throw new ApiError(400,'Bitte Belegdaten und Eingabelängen prüfen.');
  return t;
}
function date(value: unknown, con: ConRow) {
  const s = String(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0,10) !== s ||
    s < '1900-01-01' || s > zonedParts(Date.now(),con.time_zone).date) throw new ApiError(400,'Bitte ein gültiges Datum bis einschließlich heute wählen.');
  return s;
}
async function attachment(value: unknown, env: Env) {
  if (value === undefined || value === '') return { ext:'', hash:'', content:'' };
  if (isDemo(env)) throw new ApiError(403,'In der Demo sind Beleg-Uploads gesperrt.');
  if (typeof value !== 'string' || value.length > 1398104) throw new ApiError(413,'Die Anfrage ist zu groß.');
  let raw = '';
  try { raw = atob(value); } catch { /* unten */ }
  const ext = raw.startsWith('%PDF-') && raw.includes('%%EOF') ? 'pdf' :
    raw.startsWith('\x89PNG\r\n\x1a\n') && raw.includes('IEND') ? 'png' :
    raw.startsWith('\xff\xd8\xff') && raw.endsWith('\xff\xd9') ? 'jpg' : '';
  if (!ext || raw.length > 1048576) throw new ApiError(400,'Beleg: PDF, JPEG oder PNG bis 1 MiB.');
  const bytes = new Uint8Array(raw.length);
  for (let i=0; i<raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  return { ext, hash, content:value };
}

const TWICE = 'Diese Belegnummer gibt es bei diesem Empfänger schon. Ist es ein anderer Bon, häng das Datum an die Nummer an.';
export async function expenseCreate(req: Request, env: Env, con: ConRow) {
  await admin(req,env,con);
  // Nur dieser Endpunkt akzeptiert das größere JSON mit Belegkopie.
  const b = await readBody(req, 1410000);
  const category = String(b.category), amount = b.amount;
  if (!Object.hasOwn(categories,category) || typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0 || amount > 999999999)
    throw new ApiError(400,'Bitte Kategorie und positiven Betrag prüfen.');
  // enthaltene Umsatzsteuer, nur wenn sie als Vorsteuer abgezogen wird; sonst zählt der ganze Betrag als Ausgabe
  const tax = b.tax === undefined || b.tax === '' || b.tax === null ? 0 : b.tax;
  if (typeof tax !== 'number' || !Number.isSafeInteger(tax) || tax < 0 || tax >= amount || (tax && category === 'vat')) throw new ApiError(400,'Die enthaltene Umsatzsteuer muss kleiner als der Gesamtbetrag sein.');
  // Reisevorleistung (Margenbesteuerung): dieser Teil bringt keine Vorsteuer, die enthaltene Umsatzsteuer kann nur aus dem Rest stammen
  const travel = b.travel === undefined || b.travel === '' || b.travel === null ? 0 : b.travel;
  if (typeof travel !== 'number' || !Number.isSafeInteger(travel) || travel < 0 || travel > amount || (travel && category === 'vat')) throw new ApiError(400,'Der Teil für Übernachtungsgäste darf nicht höher sein als der Gesamtbetrag.');
  if (travel && tax && tax >= amount - travel) throw new ApiError(400,'Aus dem Teil für Übernachtungsgäste gibt es keine Vorsteuer. Bitte nur die Umsatzsteuer aus dem übrigen Betrag eintragen.');
  const payee = text(b.payee,120), number = text(b.number,80), note = text(b.note,500,true);
  const paid = b.paidDate ? date(b.paidDate,con) : '', issued = date(b.date,con);
  // Der Index der Datenbank kennt nur A–Z in groß und klein. „Müller“ und „MÜLLER“, „Straße“ und „STRASSE“ sind derselbe Empfänger.
  // Zeichen, die niemand sieht (Verbinder, Füllzeichen, Darstellungswähler), kommen beim Kopieren mit und machen keinen anderen Beleg.
  const same = (s: string) => s.normalize('NFKC').replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800]/gu,'').toLowerCase().replace(/ß/g,'ss').replace(/\s+/g,' ').trim();
  const active = await env.DB.prepare('SELECT payee,number FROM expenses WHERE con_id=? AND cancelled_ms IS NULL').bind(con.id).all<{payee:string;number:string}>();
  if (active.results.some(x => same(x.payee) === same(payee) && same(x.number) === same(number))) throw new ApiError(409,TWICE,{ field: 'number' });
  const { ext, hash, content } = await attachment(b.base64,env);
  const id = crypto.randomUUID(), now = Date.now();
  // Der eindeutige Index schützt auch bei gleichzeitigem Speichern oder Wiederholen.
  const insert = env.DB.prepare(`INSERT INTO expenses
    (id,con_id,con_name,category,date,number,payee,note,amount,tax,travel,currency,paid_date,paid_recorded_ms,created_ms,receipt,receipt_hash)
    SELECT ?,id,name,?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM cons WHERE id=? AND json_extract(settings,'$.modules.ausgaben')=1
    AND COALESCE((SELECT json_extract(value,'$') FROM settings WHERE key='currency'),'EUR')=? ON CONFLICT DO NOTHING`)
    .bind(id,category,issued,number,payee,note,amount,tax,travel,currency(),paid,paid ? now : null,now,ext,hash,con.id,currency());
  const stmts = [insert];
  if (ext) stmts.push(env.DB.prepare('INSERT INTO expense_files SELECT id,? FROM expenses WHERE id=?').bind(content,id));
  const [result] = await env.DB.batch(stmts);
  if (!result.meta.changes) {
    const twice = await env.DB.prepare('SELECT 1 FROM expenses WHERE con_id=? AND payee=? COLLATE NOCASE AND number=? COLLATE NOCASE AND cancelled_ms IS NULL').bind(con.id,payee,number).first();
    if (twice) throw new ApiError(409,TWICE,{ field: 'number' });
    throw new ApiError(409,'Die Einstellungen wurden inzwischen geändert. Bitte lade die Seite neu.');
  }
  return json({id},201);
}

export async function expenseChange(req: Request, env: Env, con: ConRow, action: 'pay'|'cancel') {
  await admin(req,env,con);
  const b = await readBody(req), id = String(b.id), now = Date.now();
  const stmt = action === 'pay' ? env.DB.prepare(`UPDATE expenses SET paid_date=?,paid_recorded_ms=?
    WHERE id=? AND con_id=? AND cancelled_ms IS NULL AND paid_date=''`).bind(date(b.paidDate,con),now,id,con.id)
    : env.DB.prepare(`UPDATE expenses SET cancel_reason=?, cancelled_ms=? WHERE id=? AND con_id=? AND cancelled_ms IS NULL`)
      .bind(text(b.reason,300),now,id,con.id);
  if (!(await stmt.run()).meta.changes) throw new ApiError(409,'Ausgabe nicht gefunden oder bereits geändert. Bitte neu laden.');
  return json({ok:true});
}

/** Heruntergeladene Belege aus der Datenbank nehmen (Verwaltung › Ausgaben › „Belege auslagern“). */
export async function receiptsRemove(req: Request, env: Env, con: ConRow) {
  await admin(req,env,con);
  if (isDemo(env)) throw new ApiError(403,'In der Demo lassen sich Belege nicht entfernen.');
  return removeReceipts(env,con.id,await readBody(req));
}
export async function receiptDownload(req: Request, env: Env, con: ConRow) {
  await admin(req,env,con);
  const f = await expenseFile(env, con.id, new URL(req.url).searchParams.get('id') || '');
  return new Response(Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0)),{headers:{'content-type':'application/octet-stream',
    'content-disposition':`attachment; filename="Beleg.${f.ext}"`, 'cache-control':'no-store','x-content-type-options':'nosniff'}});
}
