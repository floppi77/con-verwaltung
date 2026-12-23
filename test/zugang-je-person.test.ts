// Zugangs-Mail je Person: abgelehnte Adresse, knappes Tageskontingent, Änderung während des Versands, Grenze für neue Adressen (QA-Funde 68–71)
import { env } from 'cloudflare:workers';
import { expect, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { bis } from './hilfen-warten';
import { processAccess } from '../src/module/konten/accounts';
import { C, con, DB } from './hilfen-anmeldung';
import { call, kostenlos, person } from './hilfen-konto';

let T: { token: string }, orig: typeof fetch, mails: { to: string; subject: string }[] = [], reject = '';
const lauf = () => processAccess(env as any, undefined, 'https://example.com');
const zugang = (to?: string) => mails.filter(m => /Zugang zur Pinnwand/.test(m.subject) && (!to || m.to === to));
const cfg = (perDay: number) => call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim', perDay }, T);
beforeAll(async () => {
  T = { token: await con(kostenlos) }; orig = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo, o?: RequestInit) => {
    const u = typeof i === 'string' ? i : (i as Request).url;
    if (u.startsWith('https://script.google.com/')) {
      const m = JSON.parse(String(o?.body));
      if (m.to === reject) return new Response('{"ok":false,"error":"Invalid email"}');
      mails.push({ to: m.to, subject: m.subject }); return new Response('{"ok":true}');
    }
    return orig(i as any, o);
  }) as typeof fetch;
});
afterAll(() => { globalThis.fetch = orig; });
beforeEach(async () => { mails = []; reject = ''; await DB().prepare("DELETE FROM lockouts").run(); });

it('Tageslimit reicht nur noch für eine Mail: Die Begleitperson bekommt ihren Zugang später trotzdem', async () => {
  await call('admin/mail', { off: true }, T);
  const r = await call(C + 'anmeldung', { email: 'a1@example.org', inviteOk: false, persons: [person('Anna'), { ...person('Bea'), email: 'b1@example.org' }] });
  expect(r.data.status).toBe('confirmed');
  await cfg(1); await lauf(); await bis(() => zugang().length >= 1, 2000); // genau eine Mail geht noch
  expect(zugang('a1@example.org'), 'Anna bekommt ihre Mail').toHaveLength(1);
  // nächster Tag: neues Kontingent
  await DB().prepare('DELETE FROM lockouts').run(); await cfg(50); await lauf(); await lauf();
  expect(zugang('b1@example.org'), 'Bea bekommt ihren Zugang am nächsten Tag').toHaveLength(1);
});

it('Adresse der Begleitperson wird vom Mailanbieter abgelehnt: Die anmeldende Person bekommt ihre Mail nur einmal', async () => {
  await call('admin/mail', { off: true }, T);
  await DB().prepare('UPDATE registrations SET access_sent_ms = 5').run();
  await call(C + 'anmeldung', { email: 'a2@example.org', inviteOk: false, persons: [person('Cora'), { ...person('Dirk'), email: 'tippfehler@example.org' }] });
  reject = 'tippfehler@example.org'; await cfg(50);
  for (let i = 0; i < 5; i++) await lauf(); // fünf Läufe des Zeitplans
  expect(zugang('a2@example.org'), 'Cora bekommt ihre Mail genau einmal').toHaveLength(1);
});

it('Adresse der Begleitperson immer wieder ändern: nicht jedes Mal neue Mails an beliebige Adressen', async () => {
  await call('admin/mail', { off: true }, T);
  await DB().prepare('UPDATE registrations SET access_sent_ms = 5').run();
  const r = await call(C + 'anmeldung', { email: 'a3@example.org', inviteOk: false, persons: [person('Emil'), { ...person('Fee'), email: 'f0@example.org' }] }), reg = r.data.token as string;
  await cfg(90); await lauf();
  for (let i = 1; i <= 12; i++) {
    const p = (await call(C + 'anmeldung/meine', undefined, { reg })).data.persons as any[];
    const s = await call(C + 'anmeldung/meine', { email: 'a3@example.org', inviteOk: false, persons: p.map(x => ({ ...x, email: x.firstName === 'Fee' ? 'opfer' + i + '@example.net' : null })) }, { reg });
    if (s.status !== 200) break;
    await lauf();
  }
  await bis(() => false, 300);
  expect(zugang().filter(m => m.to.startsWith('opfer')).length).toBeLessThanOrEqual(5);
});

it('Eine abgelehnte Adresse braucht nicht das Mailkontingent aller anderen auf', async () => {
  await call('admin/mail', { off: true }, T);
  await DB().prepare('UPDATE registrations SET access_sent_ms = 5').run();
  await call(C + 'anmeldung', { email: 'a4@example.org', inviteOk: false, persons: [person('Gina'), { ...person('Hans'), email: 'abgelehnt@example.org' }] });
  reject = 'abgelehnt@example.org'; await cfg(90);
  for (let i = 0; i < 72; i++) await lauf(); // ein Tag: alle 20 Minuten
  await call(C + 'anmeldung', { email: 'neu@example.org', inviteOk: false, persons: [person('Ina')] }); await bis(() => mails.some(m => m.to === 'neu@example.org'), 1500);
  expect(mails.filter(m => m.to === 'neu@example.org').length, 'Bestätigung für eine neue Anmeldung').toBeGreaterThan(0);
}, 60000);

it('Adresse ergänzt, während die Zugangs-Mail gerade verschickt wird: Die Begleitperson bekommt ihren Zugang trotzdem', async () => {
  await call('admin/mail', { off: true }, T);
  await DB().prepare('UPDATE registrations SET access_sent_ms = 5').run();
  const r = await call(C + 'anmeldung', { email: 'a5@example.org', inviteOk: false, persons: [person('Jule'), person('Kai')] }), reg = r.data.token as string;
  await cfg(90);
  const vorher = globalThis.fetch; let los = () => {}, angefangen = false; const warte = new Promise<void>(ok => { los = ok; });
  globalThis.fetch = (async (i: any, o: any) => { if (String(typeof i === 'string' ? i : i.url).startsWith('https://script.google.com/') && !angefangen) { angefangen = true; await warte; } return vorher(i, o); }) as typeof fetch;
  const l = lauf(); await bis(() => angefangen, 2000);
  const p = (await call(C + 'anmeldung/meine', undefined, { reg })).data.persons as any[];
  expect((await call(C + 'anmeldung/meine', { email: 'a5@example.org', inviteOk: false, persons: p.map(x => ({ ...x, email: x.firstName === 'Kai' ? 'kai@example.org' : null })) }, { reg })).status).toBe(200);
  los(); await l; globalThis.fetch = vorher;
  await lauf(); await lauf(); await bis(() => zugang('kai@example.org').length > 0, 800);
  expect(zugang('kai@example.org')).toHaveLength(1);
}, 30000);

it('Abgelehnte Adresse: spätere Versuche, dann Schluss; die Orga sieht es; nach dem Berichtigen geht nur dort eine Mail hin', async () => {
  await call('admin/mail', { off: true }, T); await DB().prepare('DELETE FROM access_mails').run(); // Vermerke der Tests davor
  await DB().prepare('UPDATE registrations SET access_sent_ms = 5').run();
  const r = await call(C + 'anmeldung', { email: 'a7@example.org', inviteOk: false, persons: [person('Lea'), { ...person('Max'), email: 'max@falsch.example' }, person('Nele')] }), reg = r.data.token as string;
  let versuche = 0; const vorher = globalThis.fetch;
  globalThis.fetch = (async (i: any, o: any) => { if (String(o?.body).startsWith('{') && JSON.parse(o.body).to === 'max@falsch.example') versuche++; return vorher(i, o); }) as typeof fetch;
  reject = 'max@falsch.example'; await cfg(90);
  const zeile = () => DB().prepare('SELECT m.* FROM access_mails m JOIN registrants r ON r.id = m.registrant_id WHERE r.email = ?').bind('max@falsch.example').first() as Promise<any>;
  const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((x: any) => x.email === 'a7@example.org');
  await lauf(); await lauf(); expect(versuche).toBe(1); // der nächste Versuch wartet
  expect((await liste()).accessMissed).toEqual(['max@falsch.example']);
  for (let i = 2; i <= 6; i++) { await DB().prepare('UPDATE access_mails SET next_ms = 0').run(); await lauf(); }
  expect(versuche).toBe(4); expect((await zeile()).tries).toBe(4);
  expect((await DB().prepare("SELECT access_sent_ms AS a FROM registrations WHERE email = 'a7@example.org'").first() as any).a).toBeGreaterThan(5); // die Schlange ist frei
  expect((await call(C + 'orga/ueberblick', undefined, T)).data.todo.map((x: any) => x.text)).toContain('Eine Zugangsmail zur Pinnwand ließ sich nicht verschicken.');
  expect(zugang('a7@example.org')).toHaveLength(1);
  // Adresse berichtigt: Max bekommt seinen Zugang, Lea keine zweite Mail, ihr Link bleibt gültig
  const setup = async () => ((await DB().prepare("SELECT setup_hash AS h FROM accounts WHERE first_name = 'Lea'").first()) as any).h, h = await setup();
  const p = (await call(C + 'anmeldung/meine', undefined, { reg })).data.persons as any[];
  await call(C + 'anmeldung/meine', { email: 'a7@example.org', inviteOk: false, persons: p.map(x => ({ ...x, email: x.firstName === 'Max' ? 'max@example.org' : null })) }, { reg });
  await lauf(); await bis(() => zugang('max@example.org').length > 0, 1500);
  expect([zugang('max@example.org').length, zugang('a7@example.org').length]).toEqual([1, 1]); expect(await setup()).toBe(h);
  expect((await liste()).accessMissed).toEqual([]);
  // Neue Person ohne eigene Adresse: Ihr Zugang steht in einer Mail an Lea, Max bekommt keine
  const q = (await call(C + 'anmeldung/meine', undefined, { reg })).data.persons as any[];
  expect((await call(C + 'anmeldung/meine', { email: 'a7@example.org', inviteOk: false, persons: [...q, person('Olli')] }, { reg })).status).toBe(200);
  await lauf(); await bis(() => zugang('a7@example.org').length > 1, 1500);
  expect([zugang('max@example.org').length, zugang('a7@example.org').length]).toEqual([1, 2]);
  // „Zugang erneut schicken“ geht an alle; ist eine Adresse falsch, sagt die Antwort, welche
  reject = 'max@example.org'; const x = await call(C + 'orga/anmeldung/reg/' + (await liste()).id + '/zugang', {}, T);
  expect(x.data.missed).toEqual(['max@example.org']); expect(zugang('a7@example.org')).toHaveLength(3);
  globalThis.fetch = vorher;
}, 60000);

it('Das Tageskontingent lässt sich ganz ausschöpfen, auch die letzte Mail geht raus', async () => {
  await call('admin/mail', { off: true }, T);
  await DB().prepare('UPDATE registrations SET access_sent_ms = 5').run();
  await call(C + 'anmeldung', { email: 'a8@example.org', inviteOk: false, persons: [person('Pia'), { ...person('Quin'), email: 'q8@example.org' }] });
  await cfg(2); await lauf();
  expect([zugang('a8@example.org').length, zugang('q8@example.org').length]).toEqual([1, 1]);
});
