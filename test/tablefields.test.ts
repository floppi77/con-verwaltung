import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.80' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('9f: Felder beim Tisch eröffnen wählbar, eigenes Feld mit Beschriftung', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Tische', slug: 'tische', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' } })).data.token;
  const C = 'c/tische/', T = { token: admin };
  const base = { name: 'Tische', subtitle: '', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' };
  // Standard: alles an, kein eigenes Feld
  expect((await call(C + 'board')).data.con.tableFields).toEqual({ room: true, duration: true, description: true, extra: { on: false, label: '', required: false }, extra2: { on: false, label: '', required: false }, extra3: { on: false, label: '', required: false }, multiDayAll: false });
  expect((await call(C + 'orga/settings', { ...base, tableFields: { room: false, extra: { on: true, label: '' } } }, T)).data.error).toMatch(/beschriften/);
  expect((await call(C + 'orga/settings', { ...base, tableFields: { room: false, duration: false, description: false, extra: { on: true, label: 'Tisch-Nr.', required: true }, extra3: { on: true, label: 'Sprache' } } }, T)).status).toBe(200);
  expect((await call(C + 'board')).data.con.tableFields).toEqual({ room: false, duration: false, description: false, extra: { on: true, label: 'Tisch-Nr.', required: true }, extra2: { on: false, label: '', required: false }, extra3: { on: true, label: 'Sprache', required: false }, multiDayAll: false });
  expect((await call(C + 'orga/settings', { ...base, tableFields: { extra2: { on: true, label: ' ' } } }, T)).data.error).toMatch(/Feld 2 beschriften/);

  const anna = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data.token;
  const t = { day: day(1), clock: '14:00', game: 'Azul', maxPlayers: 4, hostPlays: true };
  expect((await call(C + 'tables', t, { person: anna })).data.error).toMatch(/Tisch-Nr\./); // Pflichtfeld
  const r = await call(C + 'tables', { ...t, extra: '7', extra2: 'aus, wird ignoriert', extra3: 'Englisch', room: 'egal', durationMin: 300, description: 'wird ignoriert' }, { person: anna });
  expect(r.status).toBe(201);
  let tb = (await call(C + 'board')).data.tables[0];
  expect(tb).toMatchObject({ room: '', extra: '7', extra2: '', extra3: 'Englisch', durationMin: 120, description: '' }); // ausgeschaltete Felder: Standard
  expect((await (env as any).DB.prepare("SELECT details FROM activity WHERE table_id = ? AND action = 'eroeffnet'").bind(r.data.id).first()).details).toMatch(/Tisch-Nr\. 7 · Sprache Englisch/);
  // Bearbeiten ändert das eigene Feld
  expect((await call(C + 'tables/' + r.data.id + '/edit', { ...t, extra: '12', extra3: 'Deutsch' }, { person: anna })).status).toBe(200);
  tb = (await call(C + 'board')).data.tables[0];
  expect(tb.extra).toBe('12');
  expect(tb.extra3).toBe('Deutsch');
  expect(tb.activity.some((a: any) => a.action === 'bearbeitet')).toBe(true);
  // Wieder einschalten: Raum wird gebraucht (Raumliste vorhanden?) – ohne Raumliste freier Text
  await call(C + 'orga/settings', { ...base, tableFields: { room: true, duration: true, description: true, extra: { on: false, label: 'Tisch-Nr.' } } }, T);
  const r2 = await call(C + 'tables', { ...t, game: 'Brass', room: 'Saal', durationMin: 180, description: 'mit Erweiterung', extra: 'ignoriert' }, { person: anna });
  expect(r2.status).toBe(201);
  const b2 = (await call(C + 'board')).data.tables.find((x: any) => x.game === 'Brass');
  expect(b2).toMatchObject({ room: 'Saal', durationMin: 180, description: 'mit Erweiterung', extra: '' });
});
