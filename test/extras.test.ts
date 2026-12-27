import { env, exports } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';

type Opt = { token?: string; person?: string };
const raw = (path: string, body?: unknown, o: Opt = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.5' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.person) headers['x-person'] = o.person;
  return (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
};
const call = async (path: string, body?: unknown, o: Opt = {}) => { const r = await raw(path, body, o); return { status: r.status, data: (await r.json()) as any }; };
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const C = 'c/x-con/';
let admin = '', anna = '', bert = '';

beforeAll(async () => {
  admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'X-Con', slug: 'x-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' } })).data.token;
  anna = (await call(C + 'identify', { name: 'Anna', pin: '4826', nickname: 'Hobbit' })).data.token;
  bert = (await call(C + 'identify', { name: 'Bert', pin: '5937' })).data.token;
});

describe('Infos', () => {
  it('Mitteilungen, Essenszeiten, gelesen bis', async () => {
    expect((await call(C + 'orga/messages', { text: 'Hallo' }, { person: anna })).status).toBe(401);
    await call(C + 'orga/messages', { text: 'Frühstück ab 9' }, { token: admin });
    const r = await call(C + 'orga/messages', { text: 'Quiz\num 20 Uhr' }, { token: admin });
    expect(r.data.meldungen[0].text).toBe('Quiz\num 20 Uhr');
    const m = await call(C + 'orga/meals', { essen: { [day(0)]: { mittag: ' 12–13 Uhr ', quatsch: 'x' }, bad: {} } }, { token: admin });
    expect(m.status).toBe(400);
    await call(C + 'orga/meals', { essen: { [day(0)]: { mittag: ' 12–13 Uhr ', quatsch: 'x' } } }, { token: admin });
    const b = (await call(C + 'board')).data;
    expect(b.infos.meldungen).toHaveLength(2);
    expect(b.infos.essen).toEqual({ [day(0)]: { mittag: '12–13 Uhr' } });
    // Essenszeiten überstehen das Speichern der Con-Einstellungen
    await call(C + 'orga/settings', { name: 'X-Con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00', logoUrl: 'https://x.de/l.png' }, { token: admin });
    const b2 = (await call(C + 'board')).data;
    expect(b2.infos.essen[day(0)].mittag).toBe('12–13 Uhr');
    expect(b2.con.logoUrl).toBe('https://x.de/l.png');
    expect((await call(C + 'orga/settings', { name: 'X-Con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00', logoUrl: 'http://x.de' }, { token: admin })).data.error).toMatch(/https/);
    const dev = 'geraet-abcdefghijklmnop';
    expect((await call(C + 'seen', { device: dev })).data.seenAt).toBe(0);
    const at = b.infos.meldungen[0].atMs;
    expect((await call(C + 'seen', { device: dev, atMs: at })).data.seenAt).toBe(at);
    expect((await call(C + 'seen', { device: dev, atMs: at - 5000 })).data.seenAt).toBe(at);
    await call(C + 'orga/messages/delete', { id: b.infos.meldungen[1].id }, { token: admin });
    expect((await call(C + 'board')).data.infos.meldungen).toHaveLength(1);
  });
});

describe('Mitgebrachte Spiele', () => {
  it('eintragen, verleihbar, ändern, löschen; nur eigene', async () => {
    expect((await call(C + 'games', { title: 'Azul' })).status).toBe(401);
    expect((await call(C + 'games', { title: 'Azul', lendable: true, note: 'mit Erweiterung' }, { person: anna })).status).toBe(201);
    expect((await call(C + 'games', { title: ' azul ' }, { person: anna })).data.error).toMatch(/schon eingetragen/);
    await call(C + 'games', { title: 'Azul' }, { person: bert });
    await call(C + 'games', { title: 'Brass' }, { person: bert });
    const list = (await call(C + 'games')).data.games;
    expect(list.map((g: any) => g.title + ':' + g.name + ':' + g.lendable)).toEqual(['Azul:Anna:true', 'Azul:Bert:false', 'Brass:Bert:false']);
    const brass = list.find((g: any) => g.title === 'Brass');
    expect((await call(C + 'games/' + brass.id + '/update', { title: 'Brass: Birmingham', lendable: true }, { person: anna })).status).toBe(401);
    expect((await call(C + 'games/' + brass.id + '/update', { title: 'Brass: Birmingham', lendable: true }, { person: bert })).status).toBe(200);
    expect((await call(C + 'games/' + brass.id + '/delete', {}, { token: admin })).status).toBe(200);
    expect((await call(C + 'games')).data.games).toHaveLength(2);
  });
});

describe('Statistik, Kalender, Benutzer', () => {
  it('Statistik und Kalenderdatei', async () => {
    const t = (await call(C + 'tables', { day: day(1), clock: '14:00', game: 'Heat', room: 'Saal', maxPlayers: 4, hostPlays: true }, { person: anna })).data.id;
    await call(C + 'tables/' + t + '/join', {}, { person: bert });
    const s = (await call(C + 'stats')).data;
    expect(s.games).toEqual([{ name: 'Heat' }]);
    expect(s.matches[0]).toMatchObject({ tag: day(1), uhrzeit: '14:00', n: 2 });
    expect(s.people.map((p: any) => p.name).sort()).toEqual(['Anna', 'Bert']);
    const res = await raw(C + 'ics/' + t);
    expect(res.headers.get('content-type')).toMatch(/text\/calendar/);
    const txt = await res.text();
    expect(txt).toMatch(/SUMMARY:🎲 Heat \(X-Con\)/);
    expect(txt).toMatch(/TRIGGER:-PT15M/);
    expect(txt.split('\r\n').every((l: string) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });

  it('Person löschen: gelöschte Tische halten den Namen nicht fest, bestehende schon', async () => {
    const ppl = async () => (await call(C + 'orga/people', undefined, { token: admin })).data.people, token = (await call(C + 'identify', { name: 'Gerda', pin: '7351' })).data.token;
    const open = async (game: string) => (await call(C + 'tables', { day: day(1), clock: '10:00', game, room: 'Saal', maxPlayers: 3, hostPlays: true }, { person: token })).data.id;
    const weg = await open('Alt'), da = await open('Neu'), id = (await ppl()).find((p: any) => p.name === 'Gerda').id, del = () => call(C + 'orga/people/' + id + '/delete', {}, { token: admin });
    const gast = (await call(C + 'identify', { name: 'Gustl', pin: '7352' })).data.token; expect((await call(C + 'tables/' + weg + '/join', {}, { person: gast, token: admin })).status).toBe(200);
    await call(C + 'tables/' + weg + '/status', { status: 'deleted' }, { person: token });
    // Ein Tisch besteht noch: Name bleibt als Gastgeber ohne PIN, ausgetragen wird nur aus der Partie, die es noch gibt
    expect((await del()).data.partien).toBe(1);
    expect((await ppl()).find((p: any) => p.id === id)).toMatchObject({ name: 'Gerda', hasPin: false, hosting: 1 });
    // Auch der letzte Tisch gelöscht: Person ganz weg, ihre gelöschten Tische auch, Gustl bleibt
    await call(C + 'tables/' + da + '/status', { status: 'deleted' }, { token: admin }); expect((await del()).status).toBe(200);
    const namen = (await ppl()).map((p: any) => p.name); expect([namen.includes('Gerda'), namen.includes('Gustl')]).toEqual([false, true]);
    expect((await (env as any).DB.prepare('SELECT COUNT(*) AS n FROM game_tables WHERE id IN (?, ?)').bind(weg, da).first()).n).toBe(0);
    expect((await call(C + 'identify', { name: 'Gerda', pin: '9164' })).status).toBe(200); // Name wieder frei
  });

  it('umbenennen, PIN entfernen, löschen (Warteliste rückt nach)', async () => {
    const ppl = async () => (await call(C + 'orga/people', undefined, { token: admin })).data.people;
    const bertId = (await ppl()).find((p: any) => p.name === 'Bert').id;
    expect((await call(C + 'orga/people/' + bertId + '/rename', { name: 'Anna' }, { token: admin })).data.error).toMatch(/gibt es schon/);
    expect((await call(C + 'orga/people/' + bertId + '/rename', { name: 'Bert B.', nickname: 'BB' }, { token: admin })).data.name).toBe('Bert B.');
    expect((await call(C + 'identify', { name: 'Bert B.', pin: '5937' })).status).toBe(200); // PIN gilt weiter
    expect((await call(C + 'orga/people/' + bertId + '/remove-pin', {}, { token: admin })).status).toBe(200);
    expect((await call(C + 'identify', { name: 'Bert B.', pin: '5937' })).data.claimName).toBe('Bert B.');
    const carl = (await call(C + 'identify', { name: 'Carl', pin: '6152' })).data.token;
    const t = (await call(C + 'tables', { day: day(1), clock: '16:00', game: 'Azul', room: 'Saal', maxPlayers: 1, hostPlays: true }, { person: anna })).data.id;
    await call(C + 'tables/' + t + '/wait', {}, { person: carl });
    const annaId = (await ppl()).find((p: any) => p.name === 'Anna').id;
    const del = await call(C + 'orga/people/' + annaId + '/delete', {}, { token: admin });
    expect(del.data.partien).toBeGreaterThan(0);
    const tb = (await call(C + 'board')).data.tables.find((x: any) => x.id === t);
    expect(tb.players.map((p: any) => p.name)).toEqual(['Carl']);
    expect(tb.host.name).toBe('Anna'); // Tisch bleibt
    expect((await call(C + 'me', { tokens: [anna] })).data.people).toEqual([]);
  });
});
