/* Farben der Startseite und Farben der Cons sind unabhängig: Die Wahl in den Einstellungen ändert keine Con. */
import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const fetchIt = (path: string, init?: RequestInit) => (exports as any).default.fetch('https://example.com' + path, init);
const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await fetchIt('/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const times = { startTime: '10:00', endTime: '18:00' };

it('Schema der Startseite wechseln: Con mit eigenem und Con ohne eigenes Schema bleiben gleich', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123', con: { name: 'Eigene', slug: 'mit-farbe', firstDay: day(1), lastDay: day(2), ...times } })).data.token;
  expect((await call('cons', { name: 'Ohne', slug: 'ohne-farbe', firstDay: day(5), lastDay: day(6), ...times }, admin)).status).toBe(201);
  expect((await call('cons/status', { slug: 'ohne-farbe', status: 'active' }, admin)).status).toBe(200);
  expect((await call('c/mit-farbe/orga/settings', { name: 'Eigene', subtitle: '', firstDay: day(1), lastDay: day(2), ...times, theme: 'lila' }, admin)).status).toBe(200);
  const look = async () => Promise.all(['mit-farbe', 'ohne-farbe'].map(async s => [(await call('c/' + s + '/board', undefined, admin)).data.con.theme,
    await (await fetchIt('/c/' + s + '/theme.css')).text(), await (await fetchIt('/c/' + s + '/icon.svg')).text(), (await (await fetchIt('/c/' + s + '/manifest.webmanifest')).json() as any).theme_color]));
  const before = await look();
  expect(before[0][1]).not.toBe(before[1][1]);
  for (const theme of ['rot', '#aa3355,#1155aa,#118855', null]) {
    expect((await call('admin/theme', { theme }, admin)).status).toBe(200);
    expect(await look(), String(theme)).toEqual(before);
  }
});
