import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { mailT, to12h, keep } from '../src/i18n/i18n';
import { mealSpan } from '../src/module/pinnwand/programm';
import { zonedMs } from '../src/tz';

const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + Math.floor(Math.random() * 200) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, text: await r.clone().text(), data: await r.json().catch(() => null) as any };
};
const N = ' ';

it('12-Stunden-Format: Uhrzeiten mit AM/PM, Beispiele und 24:00 bleiben, zweimal umstellen ändert nichts', () => {
  expect(to12h('Dienstag, 21:00 Uhr')).toBe('Dienstag, 9:00' + N + 'PM');
  expect(to12h('12:30–13:15')).toBe('12:30' + N + 'PM–1:15' + N + 'PM');
  expect(to12h('ab 0:30 und 8:05')).toBe('ab 12:30' + N + 'AM und 8:05' + N + 'AM');
  expect(to12h('Einlass ab 18 Uhr')).toBe('Einlass ab 6' + N + 'PM');
  expect(to12h('Bitte eine Uhrzeit wie 14:30 oder 1430 eingeben.')).toBe('Bitte eine Uhrzeit wie 14:30 oder 1430 eingeben.');
  expect(to12h('(z. B. 19:00)')).toBe('(z. B. 19:00)');
  expect(to12h('Zum Beispiel „12:30“.')).toBe('Zum Beispiel „12:30“.');
  expect(to12h('24:00 = Mitternacht')).toBe('24:00 = Mitternacht');
  expect(to12h('am 14.12. um 9:00' + N + 'PM')).toBe('am 14.12. um 9:00' + N + 'PM');
  expect(to12h(to12h('um 21:00 Uhr'))).toBe('um 9:00' + N + 'PM');
  // Mails: erzeugte Zeiten umgestellt, Texte der Orga (keep) wie geschrieben
  expect(mailT('Beginn: 14:00 Uhr\n' + keep('Einlass 13:00'), 'de', true)).toBe('Beginn: 2:00' + N + 'PM\nEinlass 13:00');
  expect(mailT('Beginn: 14:00 Uhr', 'de')).toBe('Beginn: 14:00 Uhr');
});

it('Essenszeiten mit AM/PM werden richtig gelesen', () => {
  const at = (c: string) => zonedMs('2027-03-27', c, 'Europe/Berlin'), D = '2027-03-27', B = 'Europe/Berlin';
  expect(mealSpan(D, '6:00 PM', B, 'point')).toMatchObject({ s: at('18:00'), point: true });
  expect(mealSpan(D, '12:00 PM–1:30 PM', B, 'span')).toMatchObject({ s: at('12:00'), e: at('13:30'), point: false });
  expect(mealSpan(D, '6:00–7:30 pm', B, 'span')).toMatchObject({ s: at('18:00'), e: at('19:30') });
  expect(mealSpan(D, '11:00–1:30 PM', B, 'span')).toMatchObject({ s: at('11:00'), e: at('13:30') });
  expect(mealSpan(D, '12:00 AM', B, 'point')).toMatchObject({ s: at('00:00') });
  expect(mealSpan(D, '8:00 a.m.', B, 'point')).toMatchObject({ s: at('08:00') });
  expect(mealSpan(D, '12:30–13:15 Uhr', B, 'span')).toMatchObject({ s: at('12:30'), e: at('13:15') });
});

it('Zeitformat für alle: nur Admins, Standard 24 Stunden, steht im Status und in sprache.js', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123' })).data.token;
  expect((await call('status')).data.timeFormat).toBe('24h');
  expect((await call('sprache.js')).text).toContain('window.CV_TIME="24h"');
  expect((await call('admin/zeitformat', { timeFormat: '12h' })).status).toBe(401);
  expect((await call('admin/zeitformat', { timeFormat: 'am-pm' }, { token: admin })).status).toBe(400);
  expect((await call('admin/zeitformat', { timeFormat: '12h' }, { token: admin })).data.timeFormat).toBe('12h');
  expect((await call('status')).data.timeFormat).toBe('12h');
  expect((await call('sprache.js')).text).toContain('window.CV_TIME="12h"');
  void env;
});
