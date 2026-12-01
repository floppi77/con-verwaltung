import { exports } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';

type Opt = { token?: string; person?: string };
const call = async (path: string, body?: unknown, o: Opt = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const C = 'c/markt-con/';
let admin = '', vera = '', kai = '', lea = '';

beforeAll(async () => {
  admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Markt', slug: 'markt-con', firstDay: day(10), lastDay: day(12), startTime: '10:00', endTime: '18:00' } })).data.token;
  vera = (await call(C + 'identify', { name: 'Vera', pin: '4826' })).data.token;
  kai = (await call(C + 'identify', { name: 'Kai', pin: '5937' })).data.token;
  lea = (await call(C + 'identify', { name: 'Lea', pin: '6152' })).data.token;
});

describe('Flohmarkt', () => {
  it('anbieten (auch vor Con-Beginn), Liste, Zustand prüfen', async () => {
    expect((await call(C + 'market', { title: 'Azul' })).status).toBe(401);
    expect((await call(C + 'market', { title: 'Azul', condition: 'kaputt' }, { person: vera })).data.error).toMatch(/Zustand/);
    expect((await call(C + 'market', { title: 'Azul', price: '15 €', condition: 'wie neu', note: 'komplett' }, { person: vera })).status).toBe(201);
    await call(C + 'market', { title: 'Brass', price: 'VB' }, { person: vera });
    const l = (await call(C + 'market')).data;
    expect(l.items.map((i: any) => i.title).sort()).toEqual(['Azul', 'Brass']);
    expect(l.items[0].seller.name).toBe('Vera');
    expect(l.conditions).toContain('bespielt');
  });

  it('Interessent schreibt, Verkäufer antwortet, nur Beteiligte sehen das Gespräch', async () => {
    const azul = (await call(C + 'market')).data.items.find((i: any) => i.title === 'Azul');
    expect((await call(C + 'market/' + azul.id + '/message', { text: 'Ich nehme es!' }, { person: kai })).status).toBe(201);
    expect((await call(C + 'market/' + azul.id + '/message', { text: 'Ich auch' }, { person: lea })).status).toBe(201);
    let v = (await call(C + 'market/inbox', undefined, { person: vera })).data;
    expect(v.unread).toBe(2);
    expect(v.threads.map((t: any) => t.other.name).sort()).toEqual(['Kai', 'Lea']);
    const kaiId = v.threads.find((t: any) => t.other.name === 'Kai').buyerId;
    expect((await call(C + 'market/' + azul.id + '/message', { text: 'Hallo' }, { person: vera })).data.error).toMatch(/Gespräch/);
    expect((await call(C + 'market/' + azul.id + '/message', { text: 'Gern – Samstag 14 Uhr am Eingang?', buyerId: kaiId }, { person: vera })).status).toBe(201);
    const k = (await call(C + 'market/inbox', undefined, { person: kai })).data;
    expect(k.threads).toHaveLength(1);
    expect(k.threads[0].messages.map((m: any) => m.text)).toEqual(['Ich nehme es!', 'Gern – Samstag 14 Uhr am Eingang?']);
    expect(k.threads[0]).toMatchObject({ role: 'buyer', unread: 1, other: { name: 'Vera' } });
    expect((await call(C + 'market/inbox', undefined, { person: lea })).data.threads[0].messages).toHaveLength(1); // Lea sieht Kais Gespräch nicht
    await call(C + 'market/read', { itemId: azul.id, buyerId: kaiId }, { person: kai });
    expect((await call(C + 'market/inbox', undefined, { person: kai })).data.unread).toBe(0);
    expect((await call(C + 'market/read', { itemId: azul.id, buyerId: kaiId }, { person: lea })).status).toBe(403);
    // reservieren für Kai, verkaufen
    const leaId = (await call(C + 'market/inbox', undefined, { person: vera })).data.threads.find((t: any) => t.other.name === 'Lea').buyerId;
    expect((await call(C + 'market/' + azul.id + '/update', { status: 'reserved', buyerId: kaiId }, { person: kai })).status).toBe(403);
    expect((await call(C + 'market/' + azul.id + '/update', { status: 'reserved', buyerId: kaiId }, { person: vera })).status).toBe(200);
    expect((await call(C + 'market/inbox', undefined, { person: kai })).data.threads[0].reservedForThem).toBe(true);
    expect((await call(C + 'market/inbox', undefined, { person: vera })).data.threads.find((t: any) => t.buyerId === leaId).reservedForThem).toBe(false);
    await call(C + 'market/' + azul.id + '/update', { status: 'sold' }, { person: vera });
    expect((await call(C + 'market/' + azul.id + '/message', { text: 'Noch da?' }, { person: lea })).data.error).toMatch(/verkauft/);
    expect((await call(C + 'market')).data.items.find((i: any) => i.id === azul.id).status).toBe('sold');
  });

  it('entfernen: Verkäufer oder Orga, sonst niemand', async () => {
    const brass = (await call(C + 'market')).data.items.find((i: any) => i.title === 'Brass');
    expect((await call(C + 'market/' + brass.id + '/delete', {}, { person: kai })).status).toBe(403);
    expect((await call(C + 'market/' + brass.id + '/delete', {}, { token: admin })).status).toBe(200);
    expect((await call(C + 'market')).data.items).toHaveLength(1);
  });
});

describe('Direktnachrichten', () => {
  it('schreiben, nur Beteiligte sehen es, gelesen markieren, nicht an Leute ohne Handy', async () => {
    const people = (await call(C + 'orga/people', undefined, { token: admin })).data.people;
    const veraId = people.find((p: any) => p.name === 'Vera').id, kaiId = people.find((p: any) => p.name === 'Kai').id;
    expect((await call(C + 'dm', { toId: veraId, text: 'Bringst du Azul wirklich mit?', topic: 'Spiel: Azul' }, { person: kai })).status).toBe(201);
    expect((await call(C + 'dm', { toId: kaiId, text: 'selbst' }, { person: kai })).data.error).toMatch(/selbst/);
    const v = (await call(C + 'dm/inbox', undefined, { person: vera })).data;
    expect(v.unread).toBe(1);
    expect(v.conversations[0]).toMatchObject({ other: { name: 'Kai' }, unread: 1 });
    expect(v.conversations[0].messages[0]).toMatchObject({ mine: false, topic: 'Spiel: Azul' });
    await call(C + 'dm', { toId: kaiId, text: 'Ja!' }, { person: vera });
    expect((await call(C + 'dm/inbox', undefined, { person: lea })).data.conversations).toEqual([]);
    await call(C + 'dm/read', { otherId: kaiId }, { person: vera });
    expect((await call(C + 'dm/inbox', undefined, { person: vera })).data.unread).toBe(0);
    expect((await call(C + 'dm/inbox', undefined, { person: kai })).data.unread).toBe(1);
    const t = (await call(C + 'tables', { day: day(11), clock: '12:00', game: 'Heat', room: 'Saal', maxPlayers: 4, hostPlays: true }, { person: vera, token: admin })).data.id;
    await call(C + 'tables/' + t + '/add', { name: 'Oma' }, { person: vera, token: admin });
    const oma = (await call(C + 'orga/people', undefined, { token: admin })).data.people.find((p: any) => p.name === 'Oma').id;
    expect((await call(C + 'dm', { toId: oma, text: 'Hallo' }, { person: kai })).data.error).toMatch(/ohne Handy/);
  });
});
