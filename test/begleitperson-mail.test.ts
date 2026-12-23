// Begleitpersonen mit eigener E-Mail-Adresse: eigener Zugang per Mail, auch wenn die Adresse erst später dazukommt.
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { bis } from './hilfen-warten';
import { matchKey, processAccess } from '../src/module/konten/accounts';
import { C, con, DB } from './hilfen-anmeldung';
import { call, kostenlos, person } from './hilfen-konto';

it('Zugang geht an die eigene Adresse der Begleitperson, das Konto zieht mit', async () => {
  const admin = await con(kostenlos), T = { token: admin };
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: { to: string; subject: string; body: string }[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => {
    const u = typeof i === 'string' ? i : (i as Request).url;
    if (u.startsWith('https://script.google.com/')) { const m = JSON.parse(String(o?.body)); mails.push({ to: m.to, subject: m.subject, body: String(m.body ?? m.text ?? '') }); return new Response('{"ok":true}'); }
    return orig(i as any, o);
  }) as typeof fetch;
  const zugang = (to: string) => mails.filter(m => m.to === to && /Zugang zur Pinnwand/.test(m.subject)).map(m => m.body);
  const faellig = async (n: () => number, want: number) => { await processAccess(env as any, undefined, 'https://example.com'); await bis(() => n() >= want, 3000); };
  const konto = (first: string) => DB().prepare('SELECT a.* FROM accounts a WHERE a.first_name = ?').bind(first).first() as Promise<any>;
  const link = (body: string) => body.match(/#konto=([\w-]+)/)![1];
  try {
    // Bea hat gleich eine eigene Adresse, Carl nicht
    const r = await call(C + 'anmeldung', { email: 'anna@example.org', inviteOk: false, persons: [person('Anna'), { ...person('Bea'), email: 'Bea@example.org' }, person('Carl')] });
    const reg = r.data.token as string; expect(r.data.status).toBe('confirmed');
    await faellig(() => zugang('bea@example.org').length, 1);
    expect(zugang('anna@example.org')).toHaveLength(1); expect(zugang('bea@example.org')).toHaveLength(1);
    const [a1] = zugang('anna@example.org'), [b1] = zugang('bea@example.org');
    expect(a1).toMatch(/Carl Test/); expect(a1).toMatch(/Den Zugang für Carl bitte weitergeben/); expect(a1).not.toMatch(/Bea Test/); expect(a1).toMatch(/Den Zugang für Bea haben wir an bea@example\.org geschickt/);
    // Beas Mail nennt, wer sie angemeldet hat, und keine Zahlung
    expect(b1).toMatch(/Anna Test hat dich für Q angemeldet/); expect(b1).toMatch(/Hallo Bea/); expect(b1).not.toMatch(/Zahlung|Carl|weitergeben/);
    expect((await konto('Bea')).email).toBe('bea@example.org'); expect((await konto('Carl')).email).toBe('anna@example.org');

    // Carls Adresse kommt später dazu: neue Zugangs-Mail an ihn, „Passwort vergessen“ geht auch an ihn
    const meine = async () => (await call(C + 'anmeldung/meine', undefined, { reg })).data.persons as any[];
    const speichern = async (mail: (p: any) => string | null, email = 'anna@example.org') => call(C + 'anmeldung/meine', { email, inviteOk: false, persons: (await meine()).map(p => ({ ...p, email: mail(p) })) }, { reg });
    expect((await speichern(p => p.firstName === 'Carl' ? 'carl@example.org' : p.email)).status).toBe(200);
    await faellig(() => zugang('carl@example.org').length, 1);
    expect(zugang('carl@example.org')).toHaveLength(1); expect((await konto('Carl')).email).toBe('carl@example.org');
    // Unverändert gespeichert: keine weitere Mail
    const vorher = mails.filter(m => /Zugang/.test(m.subject)).length; await speichern(p => p.email); await processAccess(env as any, undefined, 'https://example.com');
    expect(mails.filter(m => /Zugang/.test(m.subject)).length).toBe(vorher);

    // Mit eigenem Passwort: Über den Anmelde-Link zieht das Konto nicht mehr um
    expect((await call(C + 'konto/einrichten', { token: link(zugang('carl@example.org')[0]), password: 'carls-passwort-1' })).status).toBe(200);
    expect((await meine()).map(p => p.hasPassword)).toEqual([false, false, true]);
    await speichern(p => p.firstName === 'Carl' ? 'fremd@example.net' : p.email); await processAccess(env as any, undefined, 'https://example.com');
    expect((await konto('Carl')).email).toBe('carl@example.org'); expect(zugang('fremd@example.net')).toHaveLength(0);

    // Der Admin darf: Vorschau kündigt es an, danach gilt die neue Adresse auch für „Passwort vergessen“
    const g = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0], body = { persons: g.persons.map((p: any) => ({ ...p, email: p.firstName === 'Carl' ? 'carl.neu@example.org' : p.email })) };
    const v = await call(C + 'orga/anmeldung/reg/' + g.id + '/buchung/vorschau', body, T); expect(v.data.warnings?.join(' ')).toMatch(/„Passwort vergessen“ von Carl Test geht künftig an carl\.neu@example\.org/);
    expect((await call(C + 'orga/anmeldung/reg/' + g.id + '/buchung', body, T)).status).toBe(200);
    expect((await konto('Carl')).email).toBe('carl.neu@example.org');
  } finally { globalThis.fetch = orig; }
}, 60000);

it('Bestehendes Konto unter der neuen Adresse: wird genommen, Geräte ohne Passwort fliegen raus', async () => {
  // Doras Konto stammt aus einer früheren Con
  const now = Date.now();
  await DB().prepare("INSERT INTO accounts (id, username, first_name, last_name, nickname, email, match_key, pw_hash, created_ms, last_active_ms) VALUES ('alt', 'dora.alt', 'Dora', 'Test', '', 'dora@example.org', ?2, 'x', ?1, ?1)").bind(now - 9e9, matchKey('dora@example.org', 'Dora', 'Test')).run();
  const r = await call(C + 'anmeldung', { email: 'emil@example.org', inviteOk: false, persons: [person('Emil'), person('Dora')] }), reg = r.data.token as string;
  const p = (await call(C + 'anmeldung/meine', undefined, { reg })).data.persons as any[];
  const s = await call(C + 'anmeldung/pinnwand', { personId: p[1].id }, { reg }); expect(s.status).toBe(200);
  expect((await call(C + 'plan', undefined, { person: s.data.token })).status).toBe(200);
  expect((await call(C + 'anmeldung/meine', { email: 'emil@example.org', inviteOk: false, persons: p.map(x => ({ ...x, email: x.firstName === 'Dora' ? 'dora@example.org' : null })) }, { reg })).status).toBe(200);
  expect((await DB().prepare("SELECT account_id FROM registrants WHERE id = ?").bind(p[1].id).first()).account_id).toBe('alt');
  expect((await DB().prepare("SELECT COUNT(*) AS n FROM accounts WHERE first_name = 'Dora'").first()).n).toBe(1);
  expect((await call(C + 'plan', undefined, { person: s.data.token })).status).toBe(401);
  expect((await call(C + 'anmeldung/pinnwand', { personId: p[1].id }, { reg })).status).toBe(409);
});

it('Zugangs-Mail und „Auf die Pinnwand“ im selben Moment: ein Konto, eine Person', async () => {
  for (const n of ['Fritz', 'Greta', 'Hugo']) {
    const r = await call(C + 'anmeldung', { email: n.toLowerCase() + '@example.org', inviteOk: false, persons: [person(n)] }), reg = r.data.token as string;
    const id = (await call(C + 'anmeldung/meine', undefined, { reg })).data.persons[0].id;
    const x = await Promise.all([1, 2, 3, 4].map(() => call(C + 'anmeldung/pinnwand', { personId: id }, { reg }))); expect(x.map(y => y.status)).toEqual([200, 200, 200, 200]);
    expect(new Set(x.map(y => y.data.person.id)).size).toBe(1);
    const q = async (sql: string) => (await DB().prepare(sql).bind(n).first() as { n: number }).n;
    await bis(() => false, 200);
    expect(await q('SELECT COUNT(*) AS n FROM accounts WHERE first_name = ?')).toBe(1); expect(await q('SELECT COUNT(*) AS n FROM people WHERE first_name = ?')).toBe(1);
  }
});
