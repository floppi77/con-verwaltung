import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { toB64u } from '../src/crypto';
import { bis } from './hilfen-warten';

/* 0.79: Tischfeld „Regelerklärer benötigt“ – eintragen, zurückziehen, Benachrichtigung an alle am Tisch. */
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

it('Regelerklärer benötigt: Feld an/aus, eintragen ohne Platz, nur eine Person, Push an alle am Tisch, zurückziehen, Plan, Person gelöscht', async () => {
  const con = { name: 'Regeln', slug: 'regel-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' };
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123', con })).data.token;
  const C = 'c/regel-con/', T = { token: admin };
  await call('cons/status', { slug: 'regel-con', status: 'active' }, T);
  const conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'regel-con'").first()).id;
  const id = async (n: string) => (await call(C + 'identify', { name: n, pin: '4826' })).data.token;
  const [hanna, anton, willi, erika, otto] = [await id('Hanna'), await id('Anton'), await id('Willi'), await id('Erika'), await id('Otto')];
  const pid = async (n: string) => (await DB().prepare('SELECT id FROM people WHERE con_id = ? AND name = ?').bind(conId, n).first()).id;
  const board = async (tid: string) => (await call(C + 'board')).data.tables.find((t: any) => t.id === tid);
  const table = { day: day(1), clock: '14:00', game: 'Brass', room: 'Saal', maxPlayers: 2, hostPlays: true };
  const fields = (f: object) => call(C + 'orga/settings', { ...con, tableFields: { room: true, duration: true, description: true, ...f } }, T);

  // Feld aus (Standard): die Angabe wird nicht übernommen
  const t0 = (await call(C + 'tables', { ...table, needExplainer: true }, { person: otto })).data.id;
  expect(await board(t0)).toMatchObject({ explains: false, needsExplainer: false, explainer: null });
  expect((await call(C + 'tables/' + t0 + '/explain', {}, { person: erika })).status).toBe(409);

  expect((await fields({ explains: true, explainer: true })).status).toBe(200);
  const tid = (await call(C + 'tables', { ...table, needExplainer: true }, { person: hanna })).data.id;
  expect(await board(tid)).toMatchObject({ explains: false, needsExplainer: true, explainer: null });
  expect((await call(C + 'tables/' + tid + '/join', {}, { person: anton })).status).toBe(200); // Tisch ist damit voll
  expect((await call(C + 'tables/' + tid + '/wait', {}, { person: willi })).status).toBe(200);

  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const keys = { p256dh: toB64u(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer), auth: toB64u(crypto.getRandomValues(new Uint8Array(16))) };
  for (const [n, t] of [['hanna', hanna], ['anton', anton], ['willi', willi], ['erika', erika]]) await call(C + 'push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys }, { person: t });
  const sent: string[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://fcm.googleapis.com/fcm/send/')) { sent.push(url.split('/').pop()!); return new Response(null, { status: 201 }); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    // Ohne Anmeldung nicht; zwei gleichzeitig: genau eine Person trägt sich ein – auch am vollen Tisch und ohne Platz
    expect((await call(C + 'tables/' + tid + '/explain', {})).status).toBe(401);
    const both = await Promise.all([call(C + 'tables/' + tid + '/explain', {}, { person: erika }), call(C + 'tables/' + tid + '/explain', {}, { person: otto })]);
    expect(both.map(r => r.status).sort()).toEqual([200, 409]);
    if (both[0].status !== 200) { await DB().prepare('UPDATE game_tables SET explainer_id = ? WHERE id = ?').bind(await pid('Erika'), tid).run(); }
    await bis(() => sent.filter(n => n !== 'erika').length >= 2);
    expect(sent.filter(n => n !== 'erika').sort(), 'Eröffnerin und Mitspieler, nicht die Warteliste').toEqual(['anton', 'hanna']);
    await call(C + 'orga/settings', { ...con, tableFields: { room: true, explains: true, explainer: true } }, T); // Stand der Pinnwand erneuern
    const b = await board(tid);
    expect(b).toMatchObject({ explains: false, needsExplainer: false, explainer: { name: 'Erika' } });
    expect(b.players.map((p: any) => p.name).sort()).toEqual(['Anton', 'Hanna']);
    expect(b.activity.some((a: any) => a.action === 'erklaert')).toBe(true);

    // steht im eigenen Plan
    const plan = (await call(C + 'plan', undefined, { person: erika })).data.items;
    expect(plan.find((i: any) => i.tableId === tid)).toMatchObject({ kind: 'explain', title: 'Brass' });

    // Zurückziehen: fremde Person nein, selbst ja – danach wieder gesucht
    expect((await call(C + 'tables/' + tid + '/explain', { on: false }, { person: anton })).status).toBe(403);
    expect((await call(C + 'tables/' + tid + '/explain', { on: false }, { person: erika })).status).toBe(200);
    expect(await board(tid)).toMatchObject({ needsExplainer: true, explainer: null });
    expect((await call(C + 'tables/' + tid + '/explain', { on: false }, { person: erika })).status).toBe(404);

    // Gastgeberin erklärt doch selbst: Suche beendet, die anderen am Tisch bekommen Bescheid
    sent.length = 0;
    expect((await call(C + 'tables/' + tid + '/edit', { ...table, explains: true, needExplainer: true }, { person: hanna })).status).toBe(200);
    await bis(() => sent.length >= 1);
    expect(sent).toEqual(['anton']);
    expect(await board(tid)).toMatchObject({ explains: true, needsExplainer: false });
    expect((await call(C + 'tables/' + tid + '/explain', {}, { person: erika })).status).toBe(409);

    // Wieder gesucht, Erika trägt sich ein, Hanna trägt sie aus; dann noch einmal, und Erika wird gelöscht → wieder „benötigt“
    await call(C + 'tables/' + tid + '/edit', { ...table, explains: false, needExplainer: true }, { person: hanna });
    expect((await call(C + 'tables/' + tid + '/explain', {}, { person: erika })).status).toBe(200);
    expect((await call(C + 'tables/' + tid + '/explain', { on: false }, { person: hanna })).status).toBe(200);
    expect((await call(C + 'tables/' + tid + '/explain', {}, { person: erika })).status).toBe(200);
    // Bearbeiten ohne Änderung am Feld behält die eingetragene Person
    await call(C + 'tables/' + tid + '/edit', { ...table, explains: false, needExplainer: true, maxPlayers: 3 }, { person: hanna });
    expect((await board(tid)).explainer.name).toBe('Erika');
    expect((await call(C + 'orga/people/' + await pid('Erika') + '/delete', {}, T)).status).toBe(200);
    expect(await board(tid)).toMatchObject({ needsExplainer: true, explainer: null });
  } finally { globalThis.fetch = orig; }

  // Feld wieder aus: kein Hinweis und kein Eintragen mehr
  await fields({ explainer: false });
  expect((await board(tid)).needsExplainer).toBe(false);
  expect((await call(C + 'tables/' + tid + '/explain', {}, { person: otto })).status).toBe(409);
});
