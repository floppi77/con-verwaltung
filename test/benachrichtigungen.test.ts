import { env, exports } from 'cloudflare:workers';
import { runDurableObjectAlarm } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { toB64u } from '../src/crypto';
import { bis } from './hilfen-warten';

/* 0.53: Favoriten (Stern) und Benachrichtigungen – neuer Tisch, Platz frei, Erinnerung vor eigenen Partien. */
const call = async (path: string, body?: unknown, o: { person?: string; token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (o.person) headers['x-person'] = o.person;
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

it('Favoriten: Stern, Einstellungen (Standard aus), Push bei neuem Tisch und freiem Platz, höchstens einmal je Stunde, Erinnerungen per Wecker', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Fav', slug: 'fav-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' } })).data.token;
  const C = 'c/fav-con/', T = { token: admin };
  await call('cons/status', { slug: 'fav-con', status: 'active' }, T);
  const conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'fav-con'").first()).id;
  const id = async (n: string) => (await call(C + 'identify', { name: n, pin: '4826' })).data.token;
  const hanna = await id('Hanna'), anton = await id('Anton'), fritz = await id('Fritz'), gerd = await id('Gerd'), wanda = await id('Wanda');
  const pid = async (n: string) => (await DB().prepare('SELECT id FROM people WHERE con_id = ? AND name = ?').bind(conId, n).first()).id;

  // Geräte abonnieren Push
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const keys = { p256dh: toB64u(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer), auth: toB64u(crypto.getRandomValues(new Uint8Array(16))) };
  for (const [n, t] of [['anton', anton], ['fritz', fritz], ['gerd', gerd], ['wanda', wanda]]) await call(C + 'push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys }, { person: t });

  // Standard: alles aus; Favoriten-Teil nur mit Modul „Mitgebrachte Spiele“
  expect((await call(C + 'push/einstellungen', undefined, { person: fritz })).data).toEqual({ favNew: false, favFree: false, remindMin: 0, favorites: true });
  expect((await call(C + 'push/einstellungen', { remindMin: 45 }, { person: fritz })).status).toBe(400);
  expect((await call(C + 'push/einstellungen', undefined)).status).toBe(401);
  expect((await call(C + 'push/einstellungen', { favNew: true, favFree: true }, { person: fritz })).data).toMatchObject({ favNew: true, favFree: true, remindMin: 0 });

  // Stern: mitgebrachtes Spiel → „Will ich spielen“; unbekanntes Spiel → neues Wunschspiel; Stern weg → eigener Wunsch fällt weg
  expect((await call(C + 'games', { title: 'Azul' }, { person: wanda })).status).toBe(201);
  expect((await call(C + 'games/favorit', { title: 'azul', on: true }, { person: fritz })).data).toMatchObject({ on: true, wished: false });
  expect((await call(C + 'games/favorit', { title: 'Azul', on: true }, { person: gerd })).data.on).toBe(true);
  expect((await call(C + 'games/favorit', { title: 'Brass', on: true }, { person: fritz })).data).toMatchObject({ on: true, wished: true });
  expect((await DB().prepare("SELECT COUNT(*) AS n FROM game_wishes WHERE con_id = ? AND title = 'Brass'").bind(conId).first()).n).toBe(1);
  await call(C + 'games/favorit', { title: 'Brass', on: false }, { person: fritz });
  expect((await DB().prepare('SELECT COUNT(*) AS n FROM game_wishes WHERE con_id = ?').bind(conId).first()).n).toBe(0);
  expect((await call(C + 'games/interest', undefined, { person: fritz })).data.keys).toEqual(['azul']);

  const sent: { url: string; title?: string }[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://fcm.googleapis.com/fcm/send/')) { sent.push({ url }); return new Response(null, { status: 201 }); }
    return orig(input as any, init);
  }) as typeof fetch;
  const to = () => sent.map(s => s.url.replace('https://fcm.googleapis.com/fcm/send/', ''));
  try {
    // Neuer Tisch mit Favorit: nur Fritz (Gerd hat es nicht eingeschaltet, Hanna eröffnet selbst)
    const t1 = (await call(C + 'tables', { day: day(1), clock: '14:00', game: 'Azul', room: 'Saal', maxPlayers: 2, hostPlays: true }, { person: hanna })).data.id;
    await bis(() => to().length >= 1);
    expect(to()).toEqual(['fritz']);
    // Zweiter Azul-Tisch in derselben Stunde: keine weitere Nachricht
    const t2 = (await call(C + 'tables', { day: day(1), clock: '16:00', game: 'Azul', room: 'Saal', maxPlayers: 4, hostPlays: true }, { person: hanna })).data.id;
    await pause(50);
    expect(to()).toEqual(['fritz']);
    // Die Bremse gilt je Person: Gerd (nur „Platz frei“) bekam noch nichts – er erfährt vom freien Platz
    await call(C + 'push/einstellungen', { favFree: true }, { person: gerd });
    await call(C + 'tables/' + t2 + '/join', {}, { person: anton });
    await call(C + 'tables/' + t2 + '/leave', {}, { person: anton });
    await bis(() => to().length >= 2);
    expect(to()).toEqual(['fritz', 'gerd']);
    await call(C + 'push/einstellungen', { favFree: false }, { person: gerd });
    sent.length = 0; sent.push({ url: 'https://fcm.googleapis.com/fcm/send/fritz' });
    await DB().prepare("DELETE FROM lockouts WHERE key LIKE 'fav:%'").run(); // „eine Stunde später“

    // Platz frei, aber die Warteliste füllt ihn: kein Favoriten-Push (nur Nachrücken an Wanda)
    await call(C + 'tables/' + t1 + '/join', {}, { person: anton });
    await call(C + 'tables/' + t1 + '/wait', {}, { person: wanda });
    await call(C + 'tables/' + t1 + '/leave', {}, { person: anton });
    await bis(() => to().length >= 2);
    expect(to()).toEqual(['fritz', 'wanda']);
    // Jetzt wird wirklich ein Platz frei → Fritz
    await call(C + 'tables/' + t1 + '/leave', {}, { person: wanda });
    await bis(() => to().length >= 3);
    expect(to()).toEqual(['fritz', 'wanda', 'fritz']);
    // Wer schon am Tisch sitzt (oder wartet), bekommt nichts
    await DB().prepare("DELETE FROM lockouts WHERE key LIKE 'fav:%'").run();
    await call(C + 'tables/' + t1 + '/join', {}, { person: fritz });
    await call(C + 'tables/' + t1 + '/leave', {}, { person: hanna });
    await pause(50);
    expect(to()).toEqual(['fritz', 'wanda', 'fritz']);

    // Erinnerung 30 Minuten vorher: Anton spielt mit, Gerd steigt erst kurz vorher ein (bekommt keine)
    sent.length = 0;
    await call(C + 'push/einstellungen', { remindMin: 30 }, { person: anton });
    await call(C + 'push/einstellungen', { remindMin: 30 }, { person: gerd });
    const t3 = (await call(C + 'tables', { day: day(1), clock: '10:00', game: 'Heat', room: 'Saal', maxPlayers: 4, hostPlays: true }, { person: wanda })).data.id;
    await call(C + 'tables/' + t3 + '/join', {}, { person: anton });
    const now = Date.now();
    await DB().prepare('UPDATE game_tables SET start_ms = ?, created_ms = ? WHERE id = ?').bind(now + 20 * 60e3, now - 7200e3, t3).run();
    await DB().prepare('UPDATE seats SET created_ms = ? WHERE table_id = ?').bind(now - 7200e3, t3).run();
    await call(C + 'tables/' + t3 + '/join', {}, { person: gerd }); // jetzt, also nach dem Erinnerungszeitpunkt
    const stub = (env as any).HUB.get((env as any).HUB.idFromName(conId));
    await call(C + 'push/einstellungen', { remindMin: 30 }, { person: anton }); // weckt das Live-Objekt
    for (let i = 0; i < 4 && !sent.length; i++) { await runDurableObjectAlarm(stub); await pause(200); }
    expect(to()).toEqual(['anton']);
    // Nur einmal – auch wenn der Wecker noch einmal klingelt
    await runDurableObjectAlarm(stub); await pause(200);
    expect(to()).toEqual(['anton']);

    // Partie nach vorn verlegt: Die Änderung auf der Pinnwand stellt den Wecker neu
    const t4 = (await call(C + 'tables', { day: day(2), clock: '12:00', game: 'Hanabi', room: 'Saal', maxPlayers: 4, hostPlays: false }, { person: anton })).data.id;
    await DB().prepare('UPDATE game_tables SET start_ms = ?, created_ms = ? WHERE id = ?').bind(Date.now() + 10 * 60e3, Date.now() - 7200e3, t4).run();
    await call(C + 'tables/' + t4 + '/join', {}, { person: wanda }); // irgendeine Änderung → Live-Objekt rechnet nach
    await pause(2600);
    for (let i = 0; i < 4 && sent.length < 2; i++) { await runDurableObjectAlarm(stub); await pause(200); }
    expect(to()).toEqual(['anton', 'anton']); // Anton hat den Tisch eröffnet (spielt nicht mit) – auch dann

    // Abgeschaltet: keine Erinnerung mehr; Person gelöscht → Einstellungen weg
    await call(C + 'push/einstellungen', { remindMin: 0 }, { person: anton });
    const ids = { anton: await pid('Anton'), fritz: await pid('Fritz') };
    expect((await DB().prepare('SELECT remind_min FROM notify_prefs WHERE person_id = ?').bind(ids.anton).first()).remind_min).toBe(0);
    await call(C + 'orga/people/' + ids.fritz + '/delete', {}, T);
    expect(await DB().prepare('SELECT 1 FROM notify_prefs WHERE person_id = ?').bind(ids.fritz).first()).toBeNull();
  } finally { globalThis.fetch = orig; }
});
