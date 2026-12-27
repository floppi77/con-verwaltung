// Ort der Con: Feld unter Con › Ort & Zeitraum, Platzhalter {Con-Ort} in Texten und Mails.
import { exports } from 'cloudflare:workers';
import { beforeAll, expect, it } from 'vitest';
import type { ConRow } from '../src/con';
import { conValues, emptyUsed, fillSubject, fillText } from '../src/textvars';
import { defaultRegSettings } from '../src/module/anmeldung/registration';

const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

let T: string;
beforeAll(async () => {
  T = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Ort', slug: 'ort-con', firstDay: day(10), lastDay: day(12), startTime: '14:00', endTime: '15:00' } })).data.token;
});

it('Ort speichern, mitgeben und unverändert lassen, wenn er fehlt', async () => {
  const C = 'c/ort-con/';
  const base = { name: 'Ort', subtitle: '', firstDay: day(10), lastDay: day(12), startTime: '14:00', endTime: '15:00' };
  expect((await call(C + 'board', undefined, T)).data.con.place).toBe('');
  let r = await call(C + 'orga/settings', { ...base, place: '  Jugendherberge   Musterstadt ' }, T);
  expect(r.status).toBe(200);
  expect(r.data.con.place).toBe('Jugendherberge Musterstadt');
  r = await call(C + 'orga/settings', { ...base, subtitle: 'neu' }, T); // ohne „place“: bleibt
  expect(r.data.con.place).toBe('Jugendherberge Musterstadt');
  expect((await call(C + 'orga/settings', { ...base, place: 'x'.repeat(121) }, T)).status).toBe(400);
  // mehrzeilig wie auf einem Brief: Zeilen bleiben, Leerzeilen und doppelte Leerzeichen nicht
  r = await call(C + 'orga/settings', { ...base, place: ' Jugendhof  Musterhain \r\n\r\nAm Jugendhof 17\n 12345\tMusterstadt (Aller)\n' }, T);
  expect(r.data.con.place).toBe('Jugendhof Musterhain\nAm Jugendhof 17\n12345 Musterstadt (Aller)');
  expect((await call(C + 'orga/settings', { ...base, place: 'a\nb\nc\nd\ne\nf\ng' }, T)).status).toBe(400);
});

it('Assistent: Ort prüfen, anlegen, aus früherer Con oder Vorlage übernehmen, ändern oder leeren', async () => {
  const base = { name: 'Spieltag', firstDay: day(10), lastDay: day(12), startTime: '14:00', endTime: '15:00', status: 'active' };
  const create = (slug: string, extra: Record<string, unknown>) => call('cons', { ...base, slug, ...extra }, T);
  const place = async (slug: string) => (await call('c/' + slug + '/board', undefined, T)).data.con.place;
  expect((await create('erst', { place: 'x'.repeat(121), dryRun: true })).status).toBe(400);
  expect((await create('erst', { place: '  Burg  Teststein ', modules: { flohmarkt: false } })).status).toBe(201);
  expect(await place('erst')).toBe('Burg Teststein');
  expect((await call('cons', undefined, T)).data.cons).toContainEqual(expect.objectContaining({ slug: 'erst', place: 'Burg Teststein' }));
  await call('c/erst/orga/vorlage', { name: 'Burg' }, T);
  const tpl = (await call('admin/vorlagen', undefined, T)).data.templates[0];
  expect(tpl.place).toBe('Burg Teststein');
  for (const [slug, extra, expected] of [
    ['kopie', { copyFrom: 'erst' }, 'Burg Teststein'],
    ['wechsel', { copyFrom: 'tpl:' + tpl.id, place: 'Stadthalle' }, 'Stadthalle'],
    ['leer', { copyFrom: 'erst', place: '' }, ''],
    ['wieder', { copyFrom: 'tpl:' + tpl.id }, 'Burg Teststein'],
  ] as const) {
    expect((await create(slug, extra)).status).toBe(201);
    expect(await place(slug)).toBe(expected);
  }
});

it('{Con-Ort} wird eingesetzt; leer meldet die Prüfung', () => {
  const con = (place: string) => ({ id: 'x', slug: 'x', name: 'Con', subtitle: '', first_day: '2027-11-25', last_day: '2027-11-28',
    start_time: '15:00', end_time: '14:00', time_zone: 'Europe/Berlin', status: 'active', settings: JSON.stringify({ place }), rev: 1 }) as ConRow;
  const v = conValues(con('Burg Musterstein'), defaultRegSettings({ slug: 'x' }), 'https://example.com');
  expect(fillText('Wir treffen uns in {Con-Ort}.', v)).toBe('Wir treffen uns in Burg Musterstein.');
  const leer = conValues(con(''), defaultRegSettings({ slug: 'x' }), 'https://example.com');
  expect(fillText('Termin ({Con-Datum}) in {Con-Ort}: Anmeldung', leer)).toBe('Termin (25.–28. November 2027): Anmeldung');
  expect(emptyUsed('in {con-ort}', leer).map(x => x.key)).toEqual(['Con-Ort']);
});

it('mehrzeiliger {Con-Ort}: allein in der Zeile untereinander, im Satz und im Betreff mit Kommas', () => {
  const v = { 'Con-Ort': 'Jugendhof Musterhain,\nAm Jugendhof 17\n12345 Musterstadt', Con: 'Con', 'Con-Datum': '1. Mai' };
  expect(fillText('Hier:\n{Con-Ort}\nBis bald', v)).toBe('Hier:\nJugendhof Musterhain,\nAm Jugendhof 17\n12345 Musterstadt\nBis bald');
  expect(fillText('**{con-location}**', v)).toBe('**Jugendhof Musterhain,**\n**Am Jugendhof 17**\n**12345 Musterstadt**');
  expect(fillText('{Con} ({Con-Datum}) in {Con-Ort}: Anmeldung', v)).toBe('Con (1. Mai) in Jugendhof Musterhain, Am Jugendhof 17, 12345 Musterstadt: Anmeldung');
  expect(fillText('- {Con-Ort}', v)).toBe('- Jugendhof Musterhain, Am Jugendhof 17, 12345 Musterstadt');
  expect(fillSubject('{Con-Ort}', v)).toBe('Jugendhof Musterhain, Am Jugendhof 17, 12345 Musterstadt');
  expect(fillText('{Con-Ort}', { 'Con-Ort': 'Burg Musterstein' })).toBe('Burg Musterstein');
});
