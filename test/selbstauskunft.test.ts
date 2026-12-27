// Selbst angeforderte Datenauskunft: Jede Person bekommt ausschließlich ihre eigenen Daten, und nur an die hinterlegte Adresse.
import { env as E0 } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { recheckMail } from '../src/mail';
import { processReports } from '../src/module/anmeldung/selbstauskunft';
import { C, con, DB } from './hilfen-anmeldung';
import { call, kostenlos, person } from './hilfen-konto';

const E = E0 as any;
const tok = (link: string) => link.split('#konto=')[1];
type Mail = { to: string; subject: string; body: string };
const MAIL = { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' };
let admin = '';
const start = async () => (admin ||= await con(kostenlos));
/** Ohne Mailversand zeigt die Orga den Zugangs-Link an – so kommen die Tests hinein. Eingerichtet ist er nur während fn. */
const mitVersand = async <T>(fn: () => Promise<T>) => { await call('admin/mail', MAIL, { token: admin }); try { return await fn(); } finally { await DB().prepare("DELETE FROM settings WHERE key = 'mail'").run(); } };
async function mitPost<T>(fn: (auskunft: () => Mail[], alle: Mail[]) => Promise<T>) {
  const mails: Mail[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => { const u = typeof i === 'string' ? i : (i as Request).url;
    if (u.startsWith('https://script.google.com/')) { const m = JSON.parse(String(o?.body)); mails.push({ to: m.to, subject: m.subject, body: String(m.body ?? m.text ?? '') }); return new Response('{"ok":true}'); }
    return orig(i as any, o); }) as typeof fetch;
  try { return await mitVersand(() => fn(() => mails.filter(m => /Auskunft über deine/.test(m.subject)), mails)); } finally { globalThis.fetch = orig; }
}
/** Anmeldung samt Konten: jede Person über ihren Link angemeldet, mit einer eigenen, wiedererkennbaren Nachricht und Allergie. */
async function gruppe(email: string, namen: [string, string?][], ip?: string) {
  const r = await call(C + 'anmeldung', { email, inviteOk: false, persons: namen.map(([n, mail]) => ({ ...person(n), ...(mail ? { email: mail } : {}) })) }, { ip }); expect(r.data.status).toBe('confirmed');
  const id = (await DB().prepare('SELECT id FROM registrations WHERE lower(email) = ? ORDER BY created_ms DESC').bind(email.toLowerCase()).first('id')) as string;
  const links = (await call(C + 'orga/anmeldung/reg/' + id + '/zugang', {}, { token: admin })).data.people as { name: string; link: string | null }[];
  const out: Record<string, { account: string; person: string; id: string }> = {};
  for (const [i, [n]] of namen.entries()) if (links[i].link) {
    const s = (await call(C + 'konto/link', { token: tok(links[i].link!) })).data;
    out[n] = { account: s.account.token, person: s.person.token, id: s.person.person.id };
    await DB().prepare('UPDATE registrants SET allergies = ? WHERE registration_id = ? AND first_name = ?').bind('Allergie-' + n, id, n).run();
  }
  return { reg: r.data.token as string, id, p: out };
}
const dm = (von: { person: string }, an: { id: string }, text: string) => call(C + 'dm', { toId: an.id, text }, { person: von.person });
const ausKonto = (account: string, body: unknown = {}) => call('konto/auskunft', body, { account });
const ausAnmeldung = (reg: string, body: unknown = {}, ip?: string) => call(C + 'anmeldung/meine/auskunft', body, { reg, ip });

it('jede Person bekommt nur ihre eigenen Daten, Angaben im Aufruf zählen nicht', async () => {
  await start();
  const a = await gruppe('anna@example.org', [['Anna'], ['Bea', 'bea@example.org'], ['Carl']]), z = await gruppe('zoe@example.org', [['Zoe']]);
  expect((await dm(a.p.Anna, z.p.Zoe, 'Von-Anna')).status).toBe(201); await dm(a.p.Bea, z.p.Zoe, 'Von-Bea'); await dm(a.p.Carl, z.p.Zoe, 'Von-Carl'); await dm(z.p.Zoe, a.p.Anna, 'Von-Zoe');
  await mitPost(async post => {
    // Bea über ihr Konto – mit untergeschobenen Angaben zu Zoe
    const fremd = { to: 'zoe@example.org', email: 'zoe@example.org', ref: 'acct:' + z.p.Zoe.id, personId: z.p.Zoe.id, regId: z.id, id: z.id };
    const r = await ausKonto(a.p.Bea.account, fremd); expect(r.data).toMatchObject({ ok: true, sent: true }); expect(JSON.stringify(r.data)).not.toMatch(/Allergie|Von-/); // der Text kommt nie in den Browser
    expect(post()).toHaveLength(1); const bea = post()[0]; expect(bea.to).toBe('bea@example.org');
    expect(bea.body).toMatch(/Hallo Bea/); expect(bea.body).toMatch(/Allergie-Bea/); expect(bea.body).toMatch(/Von-Bea/);
    expect(bea.body).not.toMatch(/Allergie-(Anna|Carl|Zoe)|Von-(Anna|Carl|Zoe)|anna@example|zoe@example/);
    // Anna über „Meine Anmeldung“: ihre Anmeldung ja, aber weder Beas Angaben noch die Nachrichten ihrer Begleitpersonen
    expect((await ausAnmeldung(a.reg, fremd)).data.sent).toBe(true); const anna = post()[1]; expect(anna.to).toBe('anna@example.org');
    expect(anna.body).toMatch(/Allergie-Anna/); expect(anna.body).toMatch(/Von-Anna/); expect(anna.body).toMatch(/Bea Test \(hat eine eigene E-Mail-Adresse/);
    expect(anna.body).not.toMatch(/Allergie-(Bea|Zoe)|Von-(Bea|Carl|Zoe)|bea@example/);
    // Carl hat keine eigene Adresse: seine Daten, ohne Annas
    expect((await ausKonto(a.p.Carl.account)).data.sent).toBe(true); const carl = post()[2]; expect(carl.to).toBe('anna@example.org');
    expect(carl.body).toMatch(/Hallo Carl/); expect(carl.body).toMatch(/Allergie-Carl/); expect(carl.body).toMatch(/Von-Carl/); expect(carl.body).not.toMatch(/Allergie-(Anna|Bea)|Von-(Anna|Bea|Zoe)/);
    // Anna über ihr Konto: dasselbe wie über die Anmeldung, nichts von Carl oder Bea
    expect((await ausKonto(a.p.Anna.account)).data.sent).toBe(true); expect(post()[3].body).toMatch(/Von-Anna/); expect(post()[3].body).not.toMatch(/Von-(Bea|Carl|Zoe)/);
    // höchstens eine am Tag, auch bei gleichzeitigen Klicks
    expect((await ausKonto(a.p.Bea.account)).data).toMatchObject({ sent: false }); expect(post()).toHaveLength(4);
    const zwei = await Promise.all([ausKonto(z.p.Zoe.account), ausKonto(z.p.Zoe.account)]); expect(zwei.filter(x => x.data.sent)).toHaveLength(1); expect(post()).toHaveLength(5);
    // ohne gültigen Ausweis nichts
    expect((await call('konto/auskunft', {})).status).toBe(401); expect((await ausKonto('x'.repeat(43))).status).toBe(401); expect((await ausAnmeldung('x'.repeat(43), {}, '198.51.100.7')).status).toBe(404);
    expect((await call('konto/auskunft', {}, { person: a.p.Anna.person })).status).toBe(401); expect(post()).toHaveLength(5);
  });
}, 60000);

it('fremde Anmeldung unter gleichem Namen, danach die Adresse umgebogen: keine Daten der echten Person', async () => {
  await start();
  const echt = await gruppe('dora@example.org', [['Dora']]), z = await gruppe('zenzi@example.org', [['Zenzi']]);
  await dm(echt.p.Dora, z.p.Zenzi, 'Von-Dora');
  // Eve kennt Name und Adresse, meldet „Dora Test“ an und trägt dann ihre eigene Adresse ein
  const IP = '192.0.2.44', eve = await call(C + 'anmeldung', { email: 'eve@example.net', inviteOk: false, persons: [person('Eve'), { ...person('Dora'), email: 'dora@example.org' }] }, { ip: IP }); expect(eve.data.status).toBe('confirmed');
  const reg = eve.data.token as string, id = (await DB().prepare("SELECT id FROM registrations WHERE email = 'eve@example.net'").first('id')) as string;
  await call(C + 'orga/anmeldung/reg/' + id + '/zugang', {}, { token: admin }); // verknüpft die Begleitperson mit Doras Konto
  const acc = await DB().prepare("SELECT account_id FROM registrants WHERE registration_id = ? AND first_name = 'Dora'").bind(id).first('account_id');
  expect(acc).toBe(await DB().prepare("SELECT id FROM accounts WHERE email = 'dora@example.org'").first('id'));
  const pers = (await call(C + 'anmeldung/meine', undefined, { reg, ip: IP })).data.persons as any[];
  const um = await call(C + 'anmeldung/meine', { email: 'eve@example.net', inviteOk: false, persons: [{ ...pers[1], email: null }] }, { reg, ip: IP }); // Dora wird Hauptperson unter Eves Adresse
  expect(um.status).toBe(200);
  expect(await DB().prepare('SELECT account_id FROM registrants WHERE registration_id = ?').bind(id).first('account_id')).toBe(acc);
  await mitPost(async post => {
    expect((await ausAnmeldung(reg, {}, IP)).data.sent).toBe(true); expect(post()[0].to).toBe('eve@example.net');
    expect(post()[0].body).not.toMatch(/Von-Dora|dora@example|Allergie-Dora/);
    // auch die Auskunft der Orga nimmt Doras Konto nicht mit
    const v = await call(C + 'orga/anmeldung/reg/' + id + '/auskunft', {}, { token: admin }); expect(v.data.to).toBe('eve@example.net'); expect(v.data.text).not.toMatch(/Von-Dora|dora@example/);
    // Dora selbst bekommt ihre Daten, ohne Eves Adresse
    expect((await ausKonto(echt.p.Dora.account)).data.sent).toBe(true); expect(post()[1].to).toBe('dora@example.org'); expect(post()[1].body).toMatch(/Von-Dora/); expect(post()[1].body).not.toMatch(/eve@example/);
  });
}, 60000);

it('gleiche Adresse, zwei getrennte Anmeldungen: nur die eigene; Pinnwand-Namen ohne Konto nur bei passendem Namen', async () => {
  await start();
  const f = await gruppe('fam@example.org', [['Finn']]), g = await gruppe('gast@example.org', [['Gerd']]);
  // Zweite Con, dort Gerd unter der Familienadresse
  const conId = await DB().prepare('SELECT con_id FROM registrations WHERE id = ?').bind(f.id).first('con_id');
  await DB().prepare("UPDATE registrations SET email = 'fam@example.org', note = 'Bemerkung-Gerd', con_id = con_id || '' WHERE id = ?").bind(g.id).run();
  await DB().prepare("INSERT INTO people (id, con_id, name, name_key, nickname, email, created_ms, first_name, last_name) VALUES (?, ?, 'Hugo Fr.', 'hugo fr.', 'Fremder-Eintrag', 'fam@example.org', 1, 'Hugo', 'Fremd')").bind(crypto.randomUUID(), conId).run();
  await mitPost(async post => {
    expect((await ausAnmeldung(f.reg)).data.sent).toBe(true); expect(post()[0].body).toMatch(/Finn/); expect(post()[0].body).not.toMatch(/Bemerkung-Gerd|Gerd|Fremder-Eintrag|Hugo/);
  });
}, 60000);

it('„Erst ansehen“: Admin bekommt eine Nachricht ohne Daten, sieht dieselbe Auskunft und verschickt sie', async () => {
  const T = { token: await start() }, P = 'admin/auskunft';
  expect((await call(P, undefined, T)).data).toMatchObject({ mode: 'auto', open: [], mailReady: false });
  for (const [path, body] of [[P, undefined], [P, { mode: 'ask' }], [P + '/vorschau', { ref: 'x' }], [P + '/senden', { ref: 'x' }], [P + '/erledigt', { ref: 'x' }]] as const) expect((await call(path, body)).status).toBe(401);
  expect((await call(P, { mode: 'egal' }, T)).status).toBe(400); expect((await call(P, { mode: 'ask', notify: 'unsinn' }, T)).status).toBe(400);
  expect((await call(P, { mode: 'ask', notify: 'orga@example.org' }, T)).data).toMatchObject({ mode: 'ask', notify: 'orga@example.org' });
  const i = await gruppe('ida@example.org', [['Ida']]), j = await gruppe('jan@example.org', [['Jan']]);
  await mitPost(async (post, alle) => {
    const r = await ausKonto(i.p.Ida.account); expect(r.data).toMatchObject({ ok: true, sent: false }); expect(r.data.message).toMatch(/bei der Orga/);
    expect(post()).toHaveLength(0); expect(alle).toHaveLength(1); expect(alle[0].to).toBe('orga@example.org'); expect(alle[0].body).toMatch(/Ida Test/); expect(alle[0].body).not.toMatch(/Allergie|ida@example/);
    expect((await ausKonto(i.p.Ida.account)).data.message).toMatch(/schon vor/); expect(alle).toHaveLength(1);
    const { open } = (await call(P, undefined, T)).data; expect(open).toMatchObject([{ name: 'Ida Test', to: 'ida@example.org' }]);
    expect((await call(C + 'orga/ueberblick', undefined, T)).data.todo.some((t: any) => /Datenauskunft angefordert/.test(t.text))).toBe(true);
    const v = await call(P + '/vorschau', { ref: open[0].ref, to: 'jan@example.org' }, T); expect(v.data.to).toBe('ida@example.org'); expect(v.data.text).toMatch(/Allergie-Ida/); expect(v.data.text).not.toMatch(/Jan Test|jan@/);
    expect((await call(P + '/vorschau', { ref: 'reg:' + j.id }, T)).status).toBe(404); // nur, was wirklich angefragt ist
    expect((await call(P + '/senden', { ref: open[0].ref, to: 'jan@example.org' }, T)).data.to).toBe('ida@example.org'); expect(post().map(m => m.to)).toEqual(['ida@example.org']);
    expect((await call(P + '/senden', { ref: open[0].ref }, T)).status).toBe(404); expect((await call(P, undefined, T)).data).toMatchObject({ open: [], done: { admin: 1 } });
    // zweite Anfrage: ohne Mail abgehakt
    await ausAnmeldung(j.reg); const [o] = (await call(P, undefined, T)).data.open; expect((await call(P + '/erledigt', { ref: o.ref }, T)).status).toBe(200); expect((await call(P, undefined, T)).data.open).toEqual([]);
  });
  expect(await DB().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE area = 'Datenauskunft'").first('n')).toBe(3);
  await call(P, { mode: 'auto' }, T);
}, 60000);

it('automatisch, aber der Mailversand ist gestört: bleibt offen und geht von selbst raus, sobald er wieder läuft', async () => {
  const T = { token: await start() }, k = await gruppe('kai@example.org', [['Kai']]), orig = globalThis.fetch;
  let antwort = '{"ok":false,"error":"secret"}'; const mails: Mail[] = [];
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => { if (!(typeof i === 'string' ? i : (i as Request).url).startsWith('https://script.google.com/')) return orig(i as any, o);
    const m = JSON.parse(String(o?.body)); if (m.to && /"ok":true/.test(antwort)) mails.push(m); return new Response(antwort); }) as typeof fetch;
  const zaehler = () => DB().prepare("SELECT fails FROM lockouts WHERE key LIKE 'mail-day:%'").first('fails');
  try { await mitVersand(async () => {
    const vorher = (await zaehler()) || 0, r = await ausKonto(k.p.Kai.account); expect(r.data).toMatchObject({ sent: false }); expect(r.data.message).toMatch(/kommt von selbst an kai@example\.org/); expect(r.data.message).not.toMatch(/Schlüssel|Google/);
    expect(await zaehler()).toBe(vorher); // nichts verschickt: Tageskontingent bleibt
    expect((await call('admin/auskunft', undefined, T)).data.open).toMatchObject([{ name: 'Kai Test', auto: true, given: false }]);
    const todo = (await call(C + 'orga/ueberblick', undefined, T)).data.todo.map((t: any) => t.text).join('|'); expect(todo).toMatch(/Eine Datenauskunft wartet, weil der Mailversand gerade nicht geht/); expect(todo).not.toMatch(/angefordert/);
    // Admin sieht beim Verschicken den Grund
    const { open } = (await call('admin/auskunft', undefined, T)).data, v = await call('admin/auskunft/senden', { ref: open[0].ref }, T); expect(v.status).toBe(502); expect(v.data.error).toMatch(/Schlüssel im Google-Skript passt nicht/); expect(v.data.mailDown).toBe(true);
    for (let i = 0; i < 6; i++) expect(await processReports(E)).toEqual({ sent: 0, failed: 0 }); // zählt nicht als Versuch
    expect(await DB().prepare("SELECT COUNT(*) AS n FROM incidents WHERE place = 'E-Mail-Versand' AND done_ms IS NULL").first('n')).toBe(1); expect(await DB().prepare("SELECT COUNT(*) AS n FROM incidents WHERE place = 'Datenauskunft'").first('n')).toBe(0);
    antwort = '{"ok":true,"att":true}'; await recheckMail(E); expect(await DB().prepare("SELECT COUNT(*) AS n FROM incidents WHERE done_ms IS NULL").first('n')).toBe(0); expect(mails).toHaveLength(0);
    expect(await processReports(E)).toEqual({ sent: 1, failed: 0 }); expect(mails.map(m => m.to)).toEqual(['kai@example.org']); expect(mails[0].body).toMatch(/Allergie-Kai/);
    expect(await processReports(E)).toEqual({ sent: 0, failed: 0 }); expect((await call('admin/auskunft', undefined, T)).data).toMatchObject({ open: [], done: { auto: expect.any(Number) } });
  }); } finally { globalThis.fetch = orig; }
}, 60000);

it('automatisch, aber nur diese Adresse geht nicht: nach vier Versuchen ist der Admin dran', async () => {
  const T = { token: await start() }, l = await gruppe('lea@example.org', [['Lea']]), orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => (typeof i === 'string' ? i : (i as Request).url).startsWith('https://script.google.com/') ? new Response('{"ok":false,"error":"to"}') : orig(i as any, o)) as typeof fetch;
  try { await mitVersand(async () => {
    await ausKonto(l.p.Lea.account); for (let i = 0; i < 6; i++) await processReports(E);
    expect(await DB().prepare('SELECT tries FROM data_requests WHERE done_ms IS NULL').first('tries')).toBe(4);
    expect((await call('admin/auskunft', undefined, T)).data.open).toMatchObject([{ name: 'Lea Test', auto: true, given: true }]);
    expect((await call(C + 'orga/ueberblick', undefined, T)).data.todo.some((t: any) => /Jemand hat eine Datenauskunft angefordert/.test(t.text))).toBe(true);
  }); } finally { globalThis.fetch = orig; }
}, 60000);
