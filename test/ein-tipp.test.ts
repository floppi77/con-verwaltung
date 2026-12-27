// Zugang mit einem Tipp: Der Link aus der Mail meldet direkt an, ein Passwort ist freiwillig.
import { expect, it } from 'vitest';
import { bis } from './hilfen-warten';
import { C, con, DB } from './hilfen-anmeldung';
import { call, kostenlos, person } from './hilfen-konto';

let admin = ''; // eine Con für alle Tests dieser Datei
const start = async () => (admin ||= await con(kostenlos));
const tok = (link: string) => link.split('#konto=')[1];
const anmelden = async (_: string, persons: unknown[], email = 'anna@example.org') => {
  const r = await call(C + 'anmeldung', { email, inviteOk: false, persons }); expect(r.data.status).toBe('confirmed');
  const id = (await DB().prepare('SELECT id FROM registrations WHERE email = ? ORDER BY created_ms DESC').bind(email).first('id')) as string;
  return { reg: r.data.token as string, id, links: (await call(C + 'orga/anmeldung/reg/' + id + '/zugang', {}, { token: admin })).data.people as { name: string; username: string; link: string }[] };
};
/** Gilt diese Pinnwand-Sitzung noch? */
const gilt = async (t: string) => (await call(C + 'me', { tokens: [t] })).data.people.length === 1;
const konto = (o: string, path = '', body?: unknown) => call('konto' + path, body, { account: o });

it('Link meldet an, mehrfach; Passwort freiwillig; danach legt ein neuer Link ein Passwort fest', async () => {
  const admin = await start(), { id, links: [anna] } = await anmelden(admin, [person('Anna')]);
  expect((await call(C + 'konto/einrichten/pruefen', { token: tok(anna.link) })).data).toMatchObject({ direct: true, firstName: 'Anna', username: anna.username });
  const a = await call(C + 'konto/link', { token: tok(anna.link) }), b = await call(C + 'konto/link', { token: tok(anna.link) }); // Handy und Computer
  expect([a.status, b.status]).toEqual([200, 200]); expect(a.data.account.token).not.toBe(b.data.account.token);
  expect(await gilt(a.data.person.token)).toBe(true);
  expect((await call(C + 'konto/link', { token: 'x'.repeat(43) })).status).toBe(404);
  const s = a.data.account.token;
  expect((await konto(s)).data).toMatchObject({ password: false, username: anna.username });
  // ohne Passwort: Benutzername ändern geht, Zwei-Faktor erst nach dem Passwort, Einloggen mit Passwort nicht
  expect((await konto(s, '/benutzername', { username: 'anna-neu' })).data.username).toBe('anna-neu');
  expect((await konto(s, '/2fa/start', {})).status).toBe(409);
  for (const [password, status] of [['', 400], ['egal-egal-egal', 403]] as const) { const r = await call(C + 'konto/login', { username: 'anna-neu', password }); expect(r.status).toBe(status); expect(r.data.account).toBeUndefined(); }
  // erstes Passwort ohne bisheriges, das zweite nur mit
  expect((await konto(s, '/passwort', { password: 'kurz' })).status).toBe(400);
  expect((await konto(s, '/passwort', { password: 'annas-passwort' })).status).toBe(200);
  expect((await konto(b.data.account.token)).status).toBe(401); // andere Geräte sind abgemeldet
  expect((await call(C + 'konto/link', { token: tok(anna.link) })).status).toBe(404); // und der alte Link gilt nicht mehr
  expect((await konto(s, '/passwort', { password: 'noch-ein-passwort' })).status).toBe(403);
  expect((await konto(s, '/loeschen', {})).status).toBe(403);
  // Einloggen mit Benutzername oder Adresse
  for (const username of ['anna-neu', 'ANNA@example.org']) expect((await call(C + 'konto/login', { username, password: 'annas-passwort' })).status).toBe(200);
  // Neuer Link für ein Konto mit Passwort (Reset nimmt es weg, daher direkt gesetzt): meldet nicht an, sondern legt fest
  const z = await call(C + 'orga/anmeldung/reg/' + id + '/zugang', {}, { token: admin });
  expect(z.data.people[0].link).toBeNull();
}, 30000);

it('Pflicht zu Zwei-Faktor: Der Link meldet nicht direkt an', async () => {
  const admin = await start(); await call('admin/konten/2fa', { mode: 'required' }, { token: admin });
  await DB().prepare("INSERT INTO settings (key, value) VALUES ('account_2fa', '\"required\"') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
  const { links: [anna] } = await anmelden(admin, [person('Anna')], 'pflicht@example.org');
  expect((await call(C + 'konto/einrichten/pruefen', { token: tok(anna.link) })).data.direct).toBe(false);
  const r = await call(C + 'konto/link', { token: tok(anna.link) }); expect(r.status).toBe(409); expect(r.data.account).toBeUndefined();
  expect((await call(C + 'konto/einrichten', { token: tok(anna.link), password: 'annas-passwort' })).data.account.pending).toBe(true);
  await DB().prepare("DELETE FROM settings WHERE key = 'account_2fa'").run();
}, 30000);

it('Begleitperson mit eigener Adresse: ab ihrer ersten Anmeldung kommt niemand mehr über die Anmeldung an ihr Konto', async () => {
  const admin = await start(), { reg, id, links } = await anmelden(admin, [person('Anna'), { ...person('Bea'), email: 'bea@example.org' }, person('Carl')], 'chefin@example.org');
  const meine = async () => (await call(C + 'anmeldung/meine', undefined, { reg })).data.persons as any[];
  const pinnwand = async (first: string) => call(C + 'anmeldung/pinnwand', { personId: (await meine()).find(p => p.firstName === first).id }, { reg });
  const vorher = await pinnwand('Bea'); expect(vorher.status).toBe(200); expect(await gilt(vorher.data.token)).toBe(true); // Bea war noch nie da: Anna darf einrichten
  const bea = await call(C + 'konto/link', { token: tok(links[1].link) }); expect(bea.status).toBe(200);
  expect(await gilt(vorher.data.token)).toBe(false); expect(await gilt(bea.data.person.token)).toBe(true); // Annas Sitzung als Bea ist beendet
  expect((await pinnwand('Bea')).status).toBe(409);
  // Annas eigene und Carls Pinnwand (Zugang in Annas Mail) gehen weiter, auch nach deren erster Anmeldung
  for (const [i, n] of [[0, 'Anna'], [2, 'Carl']] as const) { expect((await call(C + 'konto/link', { token: tok(links[i].link) })).status).toBe(200); expect((await pinnwand(n)).status).toBe(200); }
  // Adresse umbiegen über die Anmeldung: Beas Konto bleibt bei ihrer Adresse und angemeldet
  const speichern = async (mail: string) => call(C + 'anmeldung/meine', { email: 'chefin@example.org', inviteOk: false, persons: (await meine()).map(p => ({ ...p, email: p.firstName === 'Bea' ? mail : p.email })) }, { reg });
  expect((await speichern('anna.zweit@example.org')).status).toBe(200);
  const beaKonto = () => DB().prepare("SELECT * FROM accounts WHERE first_name = 'Bea'").first() as Promise<any>;
  expect((await beaKonto()).email).toBe('bea@example.org'); expect((await konto(bea.data.account.token)).status).toBe(200);
  expect((await meine()).find(p => p.firstName === 'Bea').hasPassword).toBe(true); // Hinweis „nutzt ihr Konto schon selbst“
  // Die Orga darf es: Die alte Adresse verliert Link und Anmeldung
  const g = (await call(C + 'orga/anmeldung/liste', undefined, { token: admin })).data.registrations.find((x: any) => x.id === id);
  const r = await call(C + 'orga/anmeldung/reg/' + id + '/buchung', { updatedMs: g.updatedMs, email: g.email, persons: g.persons.map((p: any) => ({ ...p, email: p.firstName === 'Bea' ? 'bea.neu@example.org' : p.email })) }, { token: admin });
  if (r.status === 200) { expect((await beaKonto()).email).toBe('bea.neu@example.org'); expect((await konto(bea.data.account.token)).status).toBe(401); expect((await call(C + 'konto/link', { token: tok(links[1].link) })).status).toBe(404); }
  else throw new Error('bearbeiten: ' + r.status + ' ' + JSON.stringify(r.data));
}, 30000);

it('Neuer Link per Mail: mit Benutzername oder Adresse, Familie in einer Mail, Antwort verrät nichts', async () => {
  const admin = await start(), { links } = await anmelden(admin, [person('Anna'), person('Carl')], 'fam@example.org');
  expect((await call(C + 'konto/vergessen', { username: 'fam@example.org' })).status).toBe(503);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, { token: admin });
  const mails: { to: string; subject: string; body: string }[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => { const u = typeof i === 'string' ? i : (i as Request).url;
    if (u.startsWith('https://script.google.com/')) { const m = JSON.parse(String(o?.body)); mails.push({ to: m.to, subject: m.subject, body: String(m.body ?? m.text ?? '') }); return new Response('{"ok":true}'); }
    return orig(i as any, o); }) as typeof fetch;
  try {
    const ja = await call(C + 'konto/vergessen', { username: 'Fam@Example.org' }), nein = await call(C + 'konto/vergessen', { username: 'niemand@example.org' });
    expect(ja.data).toEqual(nein.data); await bis(() => mails.length >= 1, 3000); expect(mails).toHaveLength(1); expect(mails[0].to).toBe('fam@example.org');
    const neu = [...mails[0].body.matchAll(/#konto=([\w-]+)/g)].map(m => m[1]); expect(neu).toHaveLength(2); expect(mails[0].body).toMatch(/Anna Test[\s\S]*Direkt anmelden[\s\S]*Carl Test/);
    for (const t of neu) expect((await call(C + 'konto/link', { token: t })).status).toBe(200);
    expect((await call(C + 'konto/link', { token: tok(links[0].link) })).status).toBe(404); // der alte Link ist ersetzt
    await call(C + 'konto/vergessen', { username: links[1].username }); await bis(() => mails.length >= 2, 3000);
    expect([...mails[1].body.matchAll(/#konto=/g)]).toHaveLength(1); expect(mails[1].body).toMatch(/Hallo Carl/);
  } finally { globalThis.fetch = orig; }
}, 30000);
