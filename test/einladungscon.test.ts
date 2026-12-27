import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { processReminders } from '../src/module/einladungen/invites';
import { bis } from './hilfen-warten';

const call = async (path: string, body?: unknown, o: { token?: string; invite?: string; ip?: string; lang?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '203.0.113.' + Math.floor(Math.random() * 200) };
  if (o.lang) headers.cookie = 'cv_lang=' + o.lang;
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.invite) headers['x-invite'] = o.invite;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = (env as any).DB as D1Database;

it('Einladungscon: nur mit Einladung, eine Einladung = eine Anmeldung, erst Einladung dann alle, Einladung neu schicken', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Ein 27', slug: 'ein-27', firstDay: day(60), lastDay: day(61), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, C = 'c/ein-27/';
  const base = { enabled: true, dayGuests: true, overnight: false, meals: { offered: false } };
  await call('cons/status', { slug: 'ein-27', status: 'active' }, T);
  const save = (x: Record<string, unknown>) => call(C + 'orga/anmeldung/einstellungen', { ...base, ...x }, T);
  const form = (email: string, first = 'Anna') => ({ email, inviteOk: false, persons: [{ firstName: first, lastName: 'L', nickname: first.slice(0, 3), stay: 'day', days: [day(60)] }] });

  // Standard: alle mit der Adresse
  expect((await save({})).status).toBe(200);
  expect((await call(C + 'anmeldung')).data).toMatchObject({ inviteOnly: false, access: 'all' });

  // Nur mit Einladung
  expect((await save({ access: 'invite' })).status).toBe(200);
  expect((await call(C + 'anmeldung')).data).toMatchObject({ inviteOnly: true, access: 'invite' });
  const no = await call(C + 'anmeldung', form('fremd@example.org'));
  expect(no.status).toBe(403);
  expect(no.data).toMatchObject({ inviteOnly: true });
  expect(no.data.error).toMatch(/nur mit Einladung/);

  // Einladungslink (von Hand) – damit geht es, aber nur einmal
  const link = (await call(C + 'orga/einladungen/manuell', { mode: 'link', entries: [{ email: 'anna@example.org', firstName: 'Anna', lastName: 'L' }] }, T)).data.url as string;
  const tok = link.split('#i=')[1];
  expect((await call(C + 'einladung', undefined, { invite: tok })).status).toBe(200);
  const ok = await call(C + 'anmeldung', form('anna.andere@example.org'), { invite: tok }); // andere Adresse als eingeladen: erlaubt
  expect(ok.status).toBe(201);
  expect((await call(C + 'einladung', undefined, { invite: tok })).status).toBe(409);
  const again = await call(C + 'anmeldung', form('freund@example.org', 'Fritz'), { invite: tok });
  expect(again.status).toBe(409);
  expect(again.data).toMatchObject({ inviteUsed: true });

  // Die Orga trägt auch ohne Einladung ein
  expect((await call(C + 'anmeldung', form('orga-eintrag@example.org', 'Olga'), T)).status).toBe(201);

  // Liste: „mit Einladung“; die Übersicht der Einladungen zählt sie als angemeldet (andere Adresse)
  const list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];
  expect(list.find(r => r.email === 'anna.andere@example.org').invited).toBe(true);
  expect(list.find(r => r.email === 'orga-eintrag@example.org').invited).toBe(false);
  expect((await call(C + 'orga/einladungen', undefined, T)).data.invites.find((x: any) => x.email === 'anna@example.org').registered).toBe(true);

  // Storniert: Einladung wieder frei
  await DB.prepare("UPDATE registrations SET status = 'cancelled' WHERE email = 'anna.andere@example.org'").run();
  expect((await call(C + 'anmeldung', form('anna@example.org'), { invite: tok })).status).toBe(201);

  // Erst Einladung, dann alle: Termin ist Pflicht und muss im Zeitraum liegen
  expect((await save({ access: 'phase' })).data.error).toMatch(/ab wann/);
  expect((await save({ access: 'phase', publicFrom: day(5) + ' 10:00', opensAt: day(6) + ' 10:00' })).data.error).toMatch(/nach „Offen ab“/);
  expect((await save({ access: 'phase', publicFrom: day(5) + ' 10:00', closesAt: day(4) + ' 10:00' })).data.error).toMatch(/vor dem Anmeldeschluss/);
  expect((await save({ access: 'phase', publicFrom: day(5) + ' 10:00' })).status).toBe(200);
  let f = (await call(C + 'anmeldung')).data;
  expect(f).toMatchObject({ inviteOnly: true, access: 'phase' });
  expect(f.publicFromText).toBeTruthy();
  expect(f.publicFromText).toMatch(/Uhr$/); // Deutsch: „Mo 14.06., 12:40 Uhr“
  const fe = (await call(C + 'anmeldung', undefined, { lang: 'en' })).data; // Englisch: Zeitangaben vom Server auch englisch („Mon 14/06, 12:40“)
  expect(fe.publicFromText).toMatch(/^[A-Z][a-z]{2} \d\d\/\d\d, \d\d:\d\d$/);
  expect(fe.inviteOnlyMessage).not.toMatch(/Uhr/);
  expect((await call(C + 'anmeldung', form('frueh@example.org', 'Fred'))).data.error).toMatch(/Für alle offen ab/);
  // Termin erreicht: für alle offen
  expect((await save({ access: 'phase', publicFrom: day(-1) + ' 10:00' })).status).toBe(200);
  f = (await call(C + 'anmeldung')).data;
  expect(f.inviteOnly).toBe(false);
  expect((await call(C + 'anmeldung', form('frueh@example.org', 'Fred'))).status).toBe(201);
  // Zurück auf „alle“: Termin wird geleert
  await save({ access: 'all', publicFrom: day(-1) + ' 10:00' });
  expect((await call(C + 'orga/anmeldung', undefined, T)).data.settings).toMatchObject({ access: 'all', publicFrom: '' });

  // Einladung verloren: Link neu, nur an die eingeladene Adresse, Antwort immer gleich
  await save({ access: 'invite' });
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  await call(C + 'orga/einladungen/manuell', { mode: 'link', entries: [{ email: 'bert@example.org', firstName: 'Bert' }] }, T);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const unknown = await call(C + 'einladung/link', { email: 'niemand@example.org' });
    const known = await call(C + 'einladung/link', { email: 'Bert@Example.org' });
    expect(unknown.data.message).toBe(known.data.message);
    await bis(() => mails.length >= 1); // Versand läuft im Hintergrund
    expect(mails.map(m => m.to)).toEqual(['bert@example.org']);
    const newTok = String(mails[0].text || mails[0].body || '').match(/#i=([\w-]{20,})/)![1];
    expect((await call(C + 'einladung', undefined, { invite: newTok })).status).toBe(200);
    expect((await call(C + 'anmeldung', form('bert@example.org', 'Bert'), { invite: newTok })).status).toBe(201);
    expect((await call(C + 'einladung/link', { email: 'kaputt' })).status).toBe(400);
  } finally { globalThis.fetch = orig; }

  // Erinnerung vor „für alle offen“: nur Eingeladene ohne Anmeldung, nur im Zeitfenster, jede Person einmal, eigener Link
  const carl = (await call(C + 'orga/einladungen/manuell', { mode: 'link', entries: [{ email: 'carl@example.org', firstName: 'Carl' }] }, T)).data.url.split('#i=')[1];
  await call(C + 'orga/einladungen/manuell', { mode: 'link', entries: [{ email: 'dora@example.org', firstName: 'Dora' }] }, T);
  const mails2: any[] = [];
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails2.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    // noch nicht im Zeitfenster (für alle in 5 Tagen, Erinnerung 2 Tage vorher)
    await save({ access: 'phase', publicFrom: day(5) + ' 10:00', remindDays: 2 });
    let info = (await call(C + 'orga/anmeldung', undefined, T)).data.reminder;
    expect(info.atMs).toBeGreaterThan(Date.now());
    expect(info.open).toBe(2); // Carl und Dora (Anna, Bert angemeldet)
    expect(await processReminders(env as any)).toEqual({ sent: 0, failed: 0 });
    // Keine Erinnerung eingestellt
    await save({ access: 'phase', publicFrom: day(1) + ' 10:00', remindDays: 0 });
    expect(await processReminders(env as any)).toEqual({ sent: 0, failed: 0 });
    expect((await save({ access: 'phase', publicFrom: day(1) + ' 10:00', remindDays: 5 })).status).toBe(400);
    // Im Zeitfenster: Carl und Dora, je einmal
    await save({ access: 'phase', publicFrom: day(1) + ' 10:00', remindDays: 2 });
    expect(await processReminders(env as any)).toEqual({ sent: 2, failed: 0 });
    // Nur Erinnerungen zählen: Zugangs-Mails aus dem Hintergrund (waitUntil) können hier noch eintreffen.
    expect(mails2.filter(m => /^Erinnerung:/.test(m.subject)).map(m => m.to).sort()).toEqual(['carl@example.org', 'dora@example.org']);
    const text = String(mails2.find(m => m.to === 'carl@example.org' && /^Erinnerung:/.test(m.subject)).body || '');
    expect(text).toMatch(/noch nicht angemeldet/);
    expect(text).toMatch(/nur für Eingeladene/);
    expect(await processReminders(env as any)).toEqual({ sent: 0, failed: 0 });
    info = (await call(C + 'orga/anmeldung', undefined, T)).data.reminder;
    expect(info).toMatchObject({ sent: 2, open: 0 });
    expect((await call(C + 'orga/einladungen', undefined, T)).data.invites.find((x: any) => x.email === 'carl@example.org').remindedMs).toBeTruthy();
    // Beide Links gelten: der aus der Einladung und der aus der Erinnerung
    const remTok = text.match(/#i=([\w-]{20,})/)![1];
    expect(remTok).not.toBe(carl);
    expect((await call(C + 'einladung', undefined, { invite: carl })).status).toBe(200);
    expect((await call(C + 'einladung', undefined, { invite: remTok })).status).toBe(200);
    expect((await call(C + 'anmeldung', form('carl@example.org', 'Carl'), { invite: remTok })).status).toBe(201);
    expect((await call(C + 'anmeldung', form('carl2@example.org', 'Carla'), { invite: carl })).status).toBe(409); // dieselbe Einladung

    // Mehrere Erinnerungen: eine Woche und zwei Tage vorher – Dora (noch ohne Anmeldung) bekommt die zweite, Links der ersten gelten weiter
    const doraRem1 = String(mails2.find(m => m.to === 'dora@example.org' && /^Erinnerung:/.test(m.subject)).body).match(/#i=([\w-]{20,})/)![1];
    expect((await save({ access: 'phase', publicFrom: day(5) + ' 10:00', remindDays: [2, 7, 2] })).status).toBe(200);
    let r2 = (await call(C + 'orga/anmeldung', undefined, T)).data;
    expect(r2.settings.remindDays).toEqual([7, 2]);
    expect(r2.reminder.times.map((t: any) => [t.days, t.done])).toEqual([[7, true], [2, false]]);
    expect(r2.reminder.running).toBe(true);
    expect(r2.reminder.open).toBe(0); // Woche-vorher-Erinnerung hat Dora schon (oben verschickt)
    expect(await processReminders(env as any)).toEqual({ sent: 0, failed: 0 });
    const t2 = r2.reminder.times[1].atMs as number, n2 = mails2.length;
    expect(await processReminders(env as any, 50, t2 + 60e3)).toEqual({ sent: 1, failed: 0 });
    const second = mails2.slice(n2).filter(m => /^Erinnerung:/.test(m.subject));
    expect(second.map(m => m.to)).toEqual(['dora@example.org']);
    expect(String(second[0].body)).toMatch(/nicht noch einmal/);
    expect(await processReminders(env as any, 50, t2 + 120e3)).toEqual({ sent: 0, failed: 0 }); // je Erinnerung nur einmal
    const doraRem2 = String(second[0].body).match(/#i=([\w-]{20,})/)![1];
    expect((await call(C + 'einladung', undefined, { invite: doraRem1 })).status).toBe(200);
    expect((await call(C + 'einladung', undefined, { invite: doraRem2 })).status).toBe(200);
    // Alte Einstellung (eine Zahl) wird weiter verstanden; ungültige Werte nicht
    expect((await save({ access: 'phase', publicFrom: day(5) + ' 10:00', remindDays: 3 })).status).toBe(200);
    expect((await call(C + 'orga/anmeldung', undefined, T)).data.settings.remindDays).toEqual([3]);
    expect((await save({ access: 'phase', publicFrom: day(5) + ' 10:00', remindDays: [2, 5] })).status).toBe(400);
  } finally { globalThis.fetch = orig; }
});
