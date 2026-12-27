import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
// @ts-ignore – reines JavaScript-Modul, gemeinsam mit der Oberfläche
import { arrivalState } from '../public/anwesenheit.js';

/* Ankunft: „fehlt“ nur, wer heute erwartet wird – nicht, wer erst später kommt oder dessen Zeitraum vorbei ist. */
const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.245' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return (await r.json()) as any;
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;

it('Ankunft: heute fällig, kommt später, Zeitraum vorbei (Übernachtung bis zum Morgen nach der letzten Nacht)', () => {
  const at = (stay: string, days: string[]) => arrivalState({ stay, days }, '2027-03-10');
  expect(at('day', ['2027-03-10'])).toBe('due');
  expect(at('day', ['2027-03-11', '2027-03-12'])).toBe('later');
  expect(at('day', ['2027-03-09'])).toBe('past');
  expect(at('day', ['2027-03-09', '2027-03-11'])).toBe('due');
  expect(at('night', ['2027-03-09'])).toBe('due'); // Abreisetag
  expect(at('night', ['2027-03-08', '2027-03-07'])).toBe('past');
  expect(at('night', ['2027-03-11'])).toBe('later');
  expect(arrivalState({ stay: 'night', days: ['2027-02-28'] }, '2027-03-01')).toBe('due'); // Monatswechsel
  expect(at('day', [])).toBe('due');
});

it('Überblick: „noch nicht angekommen“ zählt nur die heute Fälligen', async () => {
  const token = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Tür', slug: 'tuer', firstDay: day(-2), lastDay: day(2), startTime: '00:00', endTime: '23:59' } })).token;
  const con = (await DB().prepare("SELECT id FROM cons WHERE slug = 'tuer'").first()).id, now = Date.now(), reg = crypto.randomUUID();
  await DB().prepare(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, amount, consent_ms, created_ms, updated_ms, status_ms)
    VALUES (?, ?, 1, 'a@example.org', 'h', 'confirmed', 0, ?, ?, ?, ?)`).bind(reg, con, now, now, now, now).run();
  const people: [string, string[], number | null][] = [['day', [day(0)], null], ['night', [day(-1)], null], ['day', [day(1)], null], ['night', [day(-2)], null], ['day', [day(-1)], null], ['day', [day(2)], now]];
  for (const [i, [stay, days, inMs]] of people.entries()) await DB().prepare(`INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, stay, days, checked_in_ms)
    VALUES (?, ?, ?, ?, 'P', 'Q', ?, ?, ?)`).bind(crypto.randomUUID(), reg, con, i, stay, JSON.stringify(days), inMs).run();
  expect((await call('c/tuer/orga/ueberblick', undefined, token)).arrival).toEqual({ total: 6, here: 1, missing: 2 });
});
