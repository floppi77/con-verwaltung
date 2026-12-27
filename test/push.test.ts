import { expect, it } from 'vitest';
import { encryptPayload } from '../src/module/pinnwand/push';
import { fromB64u, toB64u } from '../src/crypto';

it('Web-Push-Verschlüsselung entspricht RFC 8291, Anhang A', async () => {
  const body = await encryptPayload(fromB64u('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24'),
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg',
    { salt: fromB64u('DGv6ra1nlYgDCS1FRnbzlw'), asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
      asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8' });
  const header = 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const ct = '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ';
  expect(toB64u(body.slice(0, 86))).toBe(header);
  expect(toB64u(body.slice(86))).toBe(ct);
});

import { exports } from 'cloudflare:workers';
import { bis } from './hilfen-warten';
const call = async (path: string, body?: unknown, person?: string, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (person) headers['x-person'] = person;
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Push beim Nachrücken (Abmelden, Entfernen, mehr Plätze, Person löschen); abgelaufene Abos fliegen raus', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Push', slug: 'push-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' } })).data.token;
  const C = 'c/push-con/';
  const id = async (n: string, pin: string) => (await call(C + 'identify', { name: n, pin })).data.token;
  const host = await id('Hanna', '4826'), a = await id('Anton', '5937'), w = await id('Willi', '7392');
  const key = (await call('push/key')).data.publicKey;
  expect(fromB64u(key)).toHaveLength(65);
  // Gerät von Willi abonniert Push (Schlüssel eines „Browsers“)
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const p256dh = toB64u(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer), auth = toB64u(crypto.getRandomValues(new Uint8Array(16)));
  expect((await call(C + 'push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh, auth } }, w)).status).toBe(200);
  const sent: { url: string; headers: Headers }[] = [], orig = globalThis.fetch;
  let status = 201;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://fcm.googleapis.com/fcm/send/')) { sent.push({ url, headers: new Headers(init?.headers) }); return new Response(null, { status }); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const t = (await call(C + 'tables', { day: day(1), clock: '14:00', game: 'Azul', room: 'Saal', maxPlayers: 2, hostPlays: true }, host)).data.id;
    await call(C + 'tables/' + t + '/join', {}, a);
    await call(C + 'tables/' + t + '/wait', {}, w);
    await call(C + 'tables/' + t + '/leave', {}, a); // Willi rückt nach
    await bis(() => sent.length >= 1);
    expect(sent).toHaveLength(1);
    expect(sent[0].headers.get('content-encoding')).toBe('aes128gcm');
    expect(sent[0].headers.get('authorization')).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
    // Person löschen (Orga) lässt nachrücken und benachrichtigt
    const t2 = (await call(C + 'tables', { day: day(1), clock: '18:00', game: 'Heat', room: 'Saal', maxPlayers: 1, hostPlays: true }, a)).data.id;
    await call(C + 'tables/' + t2 + '/wait', {}, w);
    const antonId = (await call(C + 'orga/people', undefined, undefined, admin)).data.people.find((p: any) => p.name === 'Anton').id;
    status = 410; // Abo inzwischen abgelaufen
    await call(C + 'orga/people/' + antonId + '/delete', {}, undefined, admin);
    await bis(() => sent.length >= 2);
    expect(sent).toHaveLength(2);
    const tb = (await call(C + 'board')).data.tables.find((x: any) => x.id === t2);
    expect(tb.players.map((p: any) => p.name)).toEqual(['Willi']);
    // 410 → Abo gelöscht: weiteres Nachrücken schickt nichts mehr
    const t3 = (await call(C + 'tables', { day: day(1), clock: '20:00', game: 'Hanabi', room: 'Saal', maxPlayers: 1, hostPlays: true }, host)).data.id;
    await call(C + 'tables/' + t3 + '/wait', {}, w);
    await call(C + 'tables/' + t3 + '/leave', {}, host);
    await new Promise(r => setTimeout(r, 50));
    expect(sent).toHaveLength(2);
  } finally { globalThis.fetch = orig; }
});

import { env as testEnv } from 'cloudflare:workers';
import { runDurableObjectAlarm } from 'cloudflare:test';
it('Push bei Mitteilung der Orga: an alle Geräte der Con, je Gerät einmal, in Portionen zu 40', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  await call('cons', { name: 'Info', slug: 'info-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' }, undefined, admin);
  await call('cons/status', { slug: 'info-con', status: 'active' }, undefined, admin);
  const C = 'c/info-con/';
  const p1 = (await call(C + 'identify', { name: 'Ida', pin: '4826' })).data.token, p2 = (await call(C + 'identify', { name: 'Ole', pin: '5937' })).data.token;
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const keys = { p256dh: toB64u(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer), auth: toB64u(crypto.getRandomValues(new Uint8Array(16))) };
  // Ein Gerät mit zwei Personen (dasselbe Abo zweimal) und 44 weitere Geräte
  await call(C + 'push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/geraet-00', keys }, p1);
  await call(C + 'push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/geraet-00', keys }, p2);
  const DB = (testEnv as any).DB, row = await DB.prepare("SELECT * FROM push_subs WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/geraet-00' LIMIT 1").first();
  for (let i = 1; i <= 44; i++) await DB.prepare('INSERT INTO push_subs (endpoint, token_hash, person_id, con_id, p256dh, auth, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind('https://fcm.googleapis.com/fcm/send/geraet-' + String(i).padStart(2, '0'), row.token_hash, row.person_id, row.con_id, row.p256dh, row.auth, Date.now()).run();
  const sent: string[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://fcm.googleapis.com/fcm/send/')) { sent.push(url); return new Response(null, { status: 201 }); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    expect((await call(C + 'orga/messages', { text: 'Frühstück heute erst ab 9 Uhr' }, undefined, admin)).status).toBe(200);
    const stub = (testEnv as any).HUB.get((testEnv as any).HUB.idFromName(row.con_id));
    // Alarme laufen in der Testumgebung auch von selbst – so lange anstoßen, bis nichts mehr ansteht
    for (let i = 0; i < 6 && sent.length < 45; i++) { await runDurableObjectAlarm(stub); await new Promise(r => setTimeout(r, 300)); }
    expect(sent).toHaveLength(45);                       // 45 Geräte, Gerät 00 nur einmal trotz zwei Personen
    expect(new Set(sent).size).toBe(45);
    await new Promise(r => setTimeout(r, 300));
    expect(await runDurableObjectAlarm(stub)).toBe(false); // nichts mehr offen
    expect(sent).toHaveLength(45);
  } finally { globalThis.fetch = orig; }
});

it('Push bei neuer Essensabfrage: sofort, wenn offen; mit „offen ab“ in der Zukunft erst später', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  await call('cons', { name: 'Essen-Push', slug: 'essen-push', firstDay: day(1), lastDay: day(3), startTime: '10:00', endTime: '14:00' }, undefined, admin);
  await call('cons/status', { slug: 'essen-push', status: 'active' }, undefined, admin);
  const C = 'c/essen-push/';
  const pz = (await call(C + 'identify', { name: 'Paul', pin: '4826' })).data.token;
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const keys = { p256dh: toB64u(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer), auth: toB64u(crypto.getRandomValues(new Uint8Array(16))) };
  await call(C + 'push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/essen', keys }, pz);
  const sent: string[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://fcm.googleapis.com/fcm/send/')) { sent.push(url); return new Response(null, { status: 201 }); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const conId = (await (testEnv as any).DB.prepare("SELECT id FROM cons WHERE slug = 'essen-push'").first()).id;
    const stub = (testEnv as any).HUB.get((testEnv as any).HUB.idFromName(conId));
    const slot = { day: day(3), meal: 'mittag', deadline: day(2) + ' 21:00' };
    // später offen: noch keine Nachricht
    await call(C + 'orga/mealpolls', { title: 'Später', active: true, openFrom: day(2) + ' 08:00', diets: [], slots: [slot] }, undefined, admin);
    await runDurableObjectAlarm(stub); await new Promise(r => setTimeout(r, 200));
    expect(sent).toHaveLength(0);
    // sofort offen: Nachricht
    const r = await call(C + 'orga/mealpolls', { title: 'Mittag am letzten Tag', active: true, openFrom: '', diets: [], slots: [{ ...slot, meal: 'abend' }] }, undefined, admin);
    for (let i = 0; i < 4 && !sent.length; i++) { await runDurableObjectAlarm(stub); await new Promise(res => setTimeout(res, 200)); }
    expect(sent).toEqual(['https://fcm.googleapis.com/fcm/send/essen']);
    // nur Bearbeiten (war schon aktiv): keine zweite Nachricht
    await call(C + 'orga/mealpolls', { id: r.data.id, title: 'Mittag am letzten Tag', active: true, openFrom: '', diets: ['veg'], slots: [{ ...slot, meal: 'abend' }] }, undefined, admin);
    await runDurableObjectAlarm(stub); await new Promise(res => setTimeout(res, 200));
    expect(sent).toHaveLength(1);
  } finally { globalThis.fetch = orig; }
});
