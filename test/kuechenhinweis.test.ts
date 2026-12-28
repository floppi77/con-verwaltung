import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { defaultRegSettings, loadRegSettings, regSettingsInput } from '../src/module/anmeldung/registration';

const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.77' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const TEXT = 'Wir kochen vegetarisch und vegan.\nGlutenfrei geht nach Absprache. <img src=x onerror=alert(1)>';

it('Hinweis der Küche: speichern, bereinigen, ausgeben nur mit Essen, fehlt er in der Anfrage, bleibt er', async () => {
  const T = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Küche', slug: 'hinweis', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;
  await call('cons/status', { slug: 'hinweis', status: 'active' }, T);
  const C = 'c/hinweis/', base = { enabled: true, dayGuests: true, overnight: false };
  const save = (meals: Record<string, unknown>) => call(C + 'orga/anmeldung/einstellungen', { ...base, meals: { offered: true, dayGuests: 'optional', veg: true, ...meals } }, T);
  const stored = async () => (await call(C + 'orga/anmeldung', undefined, T)).data.settings.meals.kitchenNote;
  const shown = async () => (await call(C + 'anmeldung')).data.meals.kitchenNote;

  expect((await save({})).status).toBe(200);
  expect(await stored()).toBe('');
  expect(await shown()).toBe('');
  expect((await save({ kitchenNote: '  ' + TEXT.replace('\n', '\r\n') + '\u0007  ' })).status).toBe(200);
  expect(await stored()).toBe(TEXT);
  expect(await shown()).toBe(TEXT);
  expect((await save({})).status).toBe(200); // ältere Oberfläche ohne das Feld
  expect(await stored()).toBe(TEXT);

  const zuLang = await save({ kitchenNote: 'x'.repeat(601) });
  expect(zuLang.status).toBe(400);
  expect(zuLang.data.error).toContain('600');
  expect(await stored()).toBe(TEXT);
  expect((await save({ kitchenNote: 'ü'.repeat(600) })).status).toBe(200);

  expect((await save({ offered: false })).status).toBe(200);
  expect(await stored()).toBe('ü'.repeat(600)); // bleibt gespeichert, geht aber nicht hinaus
  expect(await shown()).toBe('');
  expect((await save({ kitchenNote: '' })).status).toBe(200);
  expect(await stored()).toBe('');
});

it('Alte gespeicherte Einstellungen ohne das Feld funktionieren weiter', async () => {
  const con = await (env as any).DB.prepare("SELECT * FROM cons WHERE slug = 'hinweis'").first();
  const d = defaultRegSettings(con), { kitchenNote: _, ...meals } = d.meals;
  await (env as any).DB.prepare('INSERT OR REPLACE INTO reg_settings (con_id, data, updated_ms) VALUES (?, ?, ?)').bind(con.id, JSON.stringify({ ...d, meals: { ...meals, offered: true } }), 1).run();
  const s = await loadRegSettings(env as any, con, true);
  expect(s.meals.kitchenNote).toBe('');
  expect(regSettingsInput({ meals: { offered: true } }, con, s).meals.kitchenNote).toBe('');
});
