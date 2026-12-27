// Con-Einstellungen: Eine Seite mit altem Stand überschreibt nicht still neuere Änderungen (409 stale).
import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Con-Einstellungen: Prüfwert verhindert Überschreiben mit altem Stand; Schalter ohne Formularfelder stören nicht', async () => {
  const T = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Stand', slug: 'stand-con', firstDay: day(10), lastDay: day(12), startTime: '14:00', endTime: '15:00' } })).data.token;
  const C = 'c/stand-con/';
  const base = { name: 'Stand', subtitle: '', firstDay: day(10), lastDay: day(12), startTime: '14:00', endTime: '15:00' };
  const stamp0 = (await call(C + 'board', undefined, T)).data.con.formStamp;
  expect(stamp0).toBeTruthy();
  // Seite A speichert (mit ihrem Stand) → neuer Prüfwert
  const a = await call(C + 'orga/settings', { ...base, subtitle: 'von A', tableFields: { level: true }, stamp: stamp0 }, T);
  expect(a.status).toBe(200);
  expect(a.data.con.formStamp).not.toBe(stamp0);
  // Seite B mit altem Stand → 409, nichts überschrieben
  const b = await call(C + 'orga/settings', { ...base, subtitle: 'von B', stamp: stamp0 }, T);
  expect(b.status).toBe(409);
  expect(b.data.stale).toBe(true);
  const now = (await call(C + 'board', undefined, T)).data.con;
  expect(now.subtitle).toBe('von A');
  expect(now.tableFields.level).toBe(true);
  // „Pinnwand nur für Angemeldete“ ändert den Prüfwert nicht (gehört nicht zum Formular)
  const c = await call(C + 'orga/settings', { ...base, subtitle: 'von A', tableFields: now.tableFields, boardClosed: true, stamp: now.formStamp }, T);
  expect(c.status).toBe(200);
  expect(c.data.con.formStamp).toBe(now.formStamp);
  // ohne Prüfwert (ältere Seiten, andere Wege): wie bisher
  expect((await call(C + 'orga/settings', { ...base, subtitle: 'ohne', tableFields: now.tableFields }, T)).status).toBe(200);
});
