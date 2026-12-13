// Änderungshistorie auf Englisch: Aktion, Teile, Wer und Details übersetzt; Texte in „…“ und Namen bleiben.
import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, token?: string, lang?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (token) headers.authorization = 'Bearer ' + token;
  if (lang) headers.cookie = 'cv_lang=' + lang;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Änderungshistorie: englisch, ohne interne Schlüssel', async () => {
  const T = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Hist EN', slug: 'hist-en', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '15:00' } })).data.token;
  const C = 'c/hist-en/', base = { name: 'Hist EN', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '15:00' };
  await call(C + 'orga/settings', { ...base, subtitle: 'Alt', tableFields: { level: false } }, T);
  // Beim ersten Speichern ergänzt das Formular Standardwerte. Das ist keine Änderung.
  const initial = (await call(C + 'orga/historie', undefined, T, 'en')).data.entries[0];
  expect(initial.parts).toEqual(['Subtitle']);
  await call(C + 'orga/settings', { ...base, subtitle: 'Neu und schön', tableFields: { level: true } }, T);
  const de = (await call(C + 'orga/historie', undefined, T, 'de')).data.entries[0];
  expect(de.detail).toContain('Feld „Schwierigkeit“: aus → an');
  expect(de.detail).not.toContain('tableFields');
  const en = (await call(C + 'orga/historie', undefined, T, 'en')).data.entries[0];
  expect(en.action).toBe('Con settings saved');
  expect(en.parts).toContain('Fields when opening a table');
  expect(en.detail).toContain('Field “Difficulty”: off → on');
  expect(en.detail).toContain('Subtitle: “Alt” → “Neu und schön”');
  // Rückfrage beim Wiederherstellen ebenfalls englisch
  const first = (await call(C + 'orga/historie', undefined, T, 'en')).data.entries[1];
  const r = await call(C + 'orga/historie/wiederherstellen', { id: first.id }, T, 'en');
  expect(r.status).toBe(409);
  expect(r.data.error).toMatch(/^Changed again since then: .*Subtitle \(now “Neu und schön”\)/);
});
