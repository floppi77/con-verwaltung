// Zugang nach langer Pause: abgelaufener Link schickt sich selbst neu, eine Woche vor der Con kommt automatisch ein frischer – je Person einmal.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { bis } from './hilfen-warten';
import { C, con, DB, day } from './hilfen-anmeldung';
import { call, kostenlos, person } from './hilfen-konto';
import { processFreshLinks } from '../src/module/konten/frischer-link';
import { zonedMs } from '../src/tz';

const T = 864e5, tok = (body: string) => [...body.matchAll(/#konto=([\w-]+)/g)].map(m => m[1]);
let admin = '', kaputt = false, nr = 0;
let mails: { to: string; subject: string; body: string }[] = [];
const orig = globalThis.fetch;
beforeEach(async () => {
  if (!admin) {
    admin = await con(kostenlos);
    await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, { token: admin });
  }
  mails = []; kaputt = false;
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => { const u = typeof i === 'string' ? i : (i as Request).url;
    if (!u.startsWith('https://script.google.com/')) return orig(i as any, o);
    if (kaputt) return new Response('{"ok":false,"error":"to"}');
    const m = JSON.parse(String(o?.body)); mails.push({ to: m.to, subject: m.subject, body: String(m.body ?? m.text ?? '') }); return new Response('{"ok":true}'); }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = orig; });

/** Anmeldung samt Zugangs-Link; danach so zurückdatiert, als läge alles fünf Monate zurück. */
async function alt(namen: string[], email: string, tage = 150) {
  const r = await call(C + 'anmeldung', { email, inviteOk: false, persons: namen.map(person) }, { ip: '203.0.113.' + (++nr) }); expect(r.data.status).toBe('confirmed');
  const id = (await DB().prepare('SELECT id FROM registrations WHERE email = ?').bind(email).first('id')) as string;
  // Nach der Zusage schickt die App im Hintergrund Bestätigung und Zugang. Beides abwarten, sonst käme der erste Zugangs-Link (gleich überholt) später dazwischen
  const fertig = async () => mails.length >= 2 && Number(await DB().prepare('SELECT access_sent_ms FROM registrations WHERE id = ?').bind(id).first('access_sent_ms')) > 0;
  await bis(fertig); expect(await fertig()).toBe(true); mails = [];
  expect((await call(C + 'orga/anmeldung/reg/' + id + '/zugang', {}, { token: admin })).status).toBe(200);
  await bis(() => mails.some(m => tok(m.body).length), 3000); const links = tok(mails.find(m => tok(m.body).length)!.body); expect(links).toHaveLength(namen.length); mails = [];
  const war = Date.now() - tage * T;
  await DB().prepare('UPDATE accounts SET last_active_ms = ?1, setup_expires = ?1 + 14 * 86400000 WHERE id IN (SELECT account_id FROM registrants WHERE registration_id = ?2)').bind(war, id).run();
  await DB().prepare('UPDATE access_mails SET sent_ms = ? WHERE registration_id = ?').bind(war, id).run();
  return { id, links };
}
/** Con beginnt heute in n Tagen (Ortszeit); Uhrzeit für den Lauf. */
const beginn = (n: number, dauer = 3) => DB().prepare("UPDATE cons SET first_day = ?, last_day = ?").bind(day(n), day(n + dauer)).run();
const um = (clock: string) => zonedMs(day(0), clock, 'Europe/Berlin');
const lauf = (now = um('12:00')) => processFreshLinks(env as any, now);
/** Neuer Test: bisherige Personen abgehakt, Mail-Kontingent frisch, Con weit weg (Anmeldung offen). */
const weg = async () => { await DB().prepare('UPDATE access_mails SET fresh_ms = 1').run(); await DB().prepare("DELETE FROM lockouts WHERE key LIKE 'mail%'").run(); await beginn(30); };

it('Abgelaufener Link: neuer Link ohne Eintippen, nur an die hinterlegte Adresse; der alte ist danach wertlos', async () => {
  const { links: [t] } = await alt(['Anna'], 'anna@example.org');
  const p = await call(C + 'konto/einrichten/pruefen', { token: t }); expect(p.status).toBe(404); expect(p.data).toMatchObject({ expired: true }); expect(p.data.error).toMatch(/14 Tage/);
  expect(JSON.stringify(p.data)).not.toMatch(/anna/i); // verrät weder Namen noch Adresse
  const l = await call(C + 'konto/link', { token: t }); expect(l.status).toBe(404); expect(l.data.expired).toBe(true); expect(l.data.account).toBeUndefined();
  // Mailanbieter lehnt ab: Meldung, und der alte Link kann es noch einmal versuchen
  kaputt = true; expect((await call(C + 'konto/link/neu', { token: t })).status).toBe(502); kaputt = false;
  const r = await call(C + 'konto/link/neu', { token: t, email: 'fremd@example.net', username: 'fremd' }); expect(r.status).toBe(200); expect(r.data.account).toBeUndefined(); expect(JSON.stringify(r.data)).not.toMatch(/anna|konto=/i);
  expect(mails).toHaveLength(1); expect(mails[0].to).toBe('anna@example.org');
  expect((await call(C + 'konto/link', { token: tok(mails[0].body)[0] })).status).toBe(200);
  const nochmal = await call(C + 'konto/link/neu', { token: t }); expect(nochmal.status).toBe(404); expect(mails).toHaveLength(1);
  // derselbe abgelaufene Link zehnmal gleichzeitig: höchstens drei Mails je Stunde an die Adresse
  const viele = await alt(['Vera'], 'vera@example.org'); await Promise.all(Array.from({ length: 10 }, () => call(C + 'konto/link/neu', { token: viele.links[0] }))); await bis(() => mails.length >= 1, 1000);
  expect(mails.length).toBeGreaterThan(0); expect(mails.length).toBeLessThanOrEqual(3); expect(new Set(mails.map(m => m.to))).toEqual(new Set(['vera@example.org']));
  // unbekannter Link: kein expired, keine Mail
  const x = await call(C + 'konto/einrichten/pruefen', { token: 'x'.repeat(43) }); expect(x.status).toBe(404); expect(x.data.expired).toBeUndefined();
  expect((await call(C + 'konto/link/neu', { token: 'x'.repeat(43) })).status).toBe(404); expect((await call(C + 'konto/link/neu', { token: '' })).status).toBe(404);
  // Raten ist begrenzt
  let s = 0; for (let i = 0; i < 31; i++) s = (await call(C + 'konto/link/neu', { token: 'y'.repeat(43) })).status; expect(s).toBe(429);
}, 30000);

it('Viele im selben WLAN: Jede Person bekommt ihren Link; eine Adresse höchstens drei Mails je Stunde', async () => {
  await weg(); const wlan = { ip: '192.0.2.77' }, leute = [];
  for (let i = 0; i < 8; i++) leute.push(await alt(['Wlan' + 'abcdefgh'[i]], `wlan${i}@example.org`));
  for (const l of leute) expect((await call(C + 'konto/link/neu', { token: l.links[0] }, wlan)).status).toBe(200);
  for (let i = 0; i < 8; i++) expect((await call(C + 'konto/vergessen', { username: `wlan${i}@example.org` }, wlan)).status).toBe(200);
  await bis(() => mails.length >= 16, 3000); expect(mails).toHaveLength(16); expect(new Set(mails.map(m => m.to)).size).toBe(8);
  const antworten = []; for (let i = 0; i < 4; i++) antworten.push((await call(C + 'konto/vergessen', { username: 'wlan0@example.org' }, wlan)).data);
  antworten.push((await call(C + 'konto/vergessen', { username: 'gibtsnicht@example.org' }, wlan)).data); // gleiche Antwort, ob Konto, Grenze oder nichts
  expect(new Set(antworten.map(a => JSON.stringify(a))).size).toBe(1); await bis(() => mails.length >= 17, 2000); expect(mails).toHaveLength(17); // zwei hatte die Adresse schon
}, 40000);

it('Englische Instanz: Die Mail vor der Con ist vollständig englisch', async () => {
  await weg(); await alt(['Kim'], 'kim@example.org'); await beginn(6);
  await DB().prepare("INSERT INTO settings (key, value) VALUES ('lang', '\"en\"') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
  try { expect(await lauf()).toEqual({ sent: 1, failed: 0 }); } finally { await DB().prepare("DELETE FROM settings WHERE key = 'lang'").run(); }
  expect(mails[0].subject).toMatch(/^Starting soon/); expect(mails[0].body).toMatch(/Hello Kim/); expect(mails[0].body).toMatch(/Sign in directly/);
  expect(mails[0].body).not.toMatch(/Pinnwand|Link nicht|beginnt|Diese Mail|gültig|Benutzername/);
}, 30000);

it('Eine Woche vor der Con: je Person einmal, Familie in einer Mail, Link meldet an', async () => {
  await weg(); const { links } = await alt(['Berta', 'Carl'], 'fam@example.org');
  await beginn(8); expect(await lauf()).toEqual({ sent: 0, failed: 0 }); // noch zu früh
  await beginn(7); expect(await lauf(um('07:30'))).toEqual({ sent: 0, failed: 0 }); expect(await lauf(um('20:30'))).toEqual({ sent: 0, failed: 0 }); // nicht nachts
  expect(await lauf()).toEqual({ sent: 1, failed: 0 }); expect(mails).toHaveLength(1); expect(mails[0].to).toBe('fam@example.org');
  expect(mails[0].subject).toMatch(/Bald geht es los/); expect(mails[0].body).toMatch(/Hallo Berta/); expect(mails[0].body).toMatch(/Carl Test/);
  const neu = tok(mails[0].body); expect(neu).toHaveLength(2);
  for (const t of neu) expect((await call(C + 'konto/link', { token: t })).status).toBe(200);
  expect((await call(C + 'konto/link', { token: links[0] })).status).toBe(404);
  for (const n of [7, 3, 1]) { await beginn(n); await lauf(); } expect(mails).toHaveLength(1); // nie doppelt
}, 30000);

it('Nicht verschickt wird an Aktive, bei gültigem Link, Storno, unbezahlt, ausgeschaltet, nach Beginn; mit Passwort nur eine Erinnerung', async () => {
  await weg();
  const aktiv = await alt(['Dora'], 'dora@example.org'), gilt = await alt(['Emil'], 'emil@example.org', 8), storno = await alt(['Fritz'], 'fritz@example.org'), offen = await alt(['Gerd'], 'gerd@example.org'), pw = await alt(['Hanna'], 'hanna@example.org');
  await DB().prepare("UPDATE accounts SET last_active_ms = ? WHERE first_name = 'Dora'").bind(Date.now() - 2 * T).run();
  await DB().prepare("UPDATE accounts SET setup_expires = ? WHERE first_name = 'Emil'").bind(Date.now() + 13 * T).run();
  await DB().prepare("UPDATE registrations SET status = 'cancelled' WHERE id = ?").bind(storno.id).run();
  await DB().prepare('UPDATE registrations SET amount = 5000, paid_ms = NULL WHERE id = ?').bind(offen.id).run();
  await DB().prepare("UPDATE accounts SET pw_hash = 'x', setup_hash = '', setup_expires = 0 WHERE first_name = 'Hanna'").run();
  await beginn(5);
  const aus = await call('admin/konten/frischer-link', { on: false }, { token: admin }); expect(aus.data).toMatchObject({ freshLink: false });
  expect((await call('admin/konten', undefined, { token: admin })).data.freshLink).toBe(false); expect(await lauf()).toEqual({ sent: 0, failed: 0 });
  expect((await call('admin/konten/frischer-link', { on: 'ja' }, { token: admin })).status).toBe(400); expect((await call('admin/konten/frischer-link', { on: true })).status).toBe(401);
  await call('admin/konten/frischer-link', { on: true }, { token: admin });
  await beginn(0); expect(await lauf()).toEqual({ sent: 0, failed: 0 }); // Con läuft schon
  await beginn(5); await lauf(); await lauf();
  expect(mails.map(m => m.to)).toEqual(['hanna@example.org']); expect(tok(mails[0].body)).toHaveLength(0); expect(mails[0].body).toMatch(/Du hast ein Passwort/);
  expect(aktiv.links.length + gilt.links.length + pw.links.length).toBe(3);
}, 40000);

it('Abgelehnte Adresse: höchstens drei Versuche mit Abstand; Kontingent: nur die obere Hälfte', async () => {
  await weg(); const { id } = await alt(['Ida'], 'ida@example.org'); await beginn(6);
  kaputt = true; const jetzt = um('12:00'), stand = async () => DB().prepare("SELECT setup_hash, setup_expires FROM accounts WHERE first_name = 'Ida'").first(), vorher = await stand();
  expect(await lauf(jetzt)).toEqual({ sent: 0, failed: 1 }); expect(await stand()).toEqual(vorher); expect(await lauf(jetzt + 20 * 60e3)).toEqual({ sent: 0, failed: 0 });
  expect(await lauf(jetzt + 5 * 3600e3)).toEqual({ sent: 0, failed: 1 }); expect(await lauf(jetzt + 24 * 3600e3)).toEqual({ sent: 0, failed: 1 });
  kaputt = false; expect(await lauf(jetzt + 48 * 3600e3)).toEqual({ sent: 0, failed: 0 }); expect(mails).toHaveLength(0);
  // frisch: Kontingent schon über die Hälfte verbraucht → wartet, ohne einen Versuch zu verlieren
  await DB().prepare('UPDATE access_mails SET fresh_ms = 0, fresh_tries = 0 WHERE registration_id = ?').bind(id).run();
  const tag = (await DB().prepare("SELECT key, fails FROM lockouts WHERE key LIKE 'mail%' ORDER BY fails DESC LIMIT 1").first()) as { key: string; fails: number };
  await DB().prepare('UPDATE lockouts SET fails = 60 WHERE key = ?').bind(tag.key).run();
  expect(await lauf(jetzt)).toEqual({ sent: 0, failed: 0 }); expect(mails).toHaveLength(0);
  await DB().prepare('UPDATE lockouts SET fails = ? WHERE key = ?').bind(tag.fails, tag.key).run();
  expect(await lauf(jetzt)).toEqual({ sent: 1, failed: 0 }); expect(mails.map(m => m.to)).toEqual(['ida@example.org']);
}, 40000);
