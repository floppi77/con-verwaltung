// Störungen: ohne persönliche Angaben festhalten, hochzählen, abhaken; nur Admins sehen sie; Zeitplan-Ausfall fällt auf
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { cleanMessage, cleanPath, heartbeat, incidentTodo, report } from '../src/stoerungen';
import { con, DB } from './hilfen-anmeldung';
import { call } from './hilfen-konto';

it('Meldungen verlieren alles Persönliche, die Codestelle bleibt', () => {
  const c = cleanMessage;
  expect(c("Cannot read properties of null (reading 'firstName')")).toBe("Cannot read properties of null (reading 'firstName')");
  expect(c('Unexpected token \'A\', "Anna Beispi"... is not valid JSON')).not.toMatch(/Anna/);
  expect(c('Name „Anna Beispiel“ fehlt')).toBe('Name „…“ fehlt');
  expect(c('550 user anna.b+x@example.org unknown')).toBe('550 user … unknown');
  expect(c('bei https://con.example/c/spiele/verwaltung?x=1#orga=GEHEIM123 passiert')).toBe('bei … passiert');
  expect(c('at https://con.example/app.js?v=3:12:5')).toBe('at app.js:12:5');
  expect(c('Token abcdefghijklmnopqrstuvwx1234 falsch')).toBe('Token … falsch');
  expect(c('Tel. +49 171 1234567 und IBAN DE00 1234 5678 9012')).not.toMatch(/1234/);
  expect(c("Wert 'Anna B.' ist falsch")).toBe("Wert '…' ist falsch");
  expect(cleanPath('/api/c/meine-con/orga/anmeldung/reg/0b9d1c1e-1111-4222-8333-444455556666/delete')).toBe('orga/anmeldung/reg/…/delete');
  expect(cleanPath('/api/c/meine-con/ics/AbCdEf')).toBe('ics/…');
});
it('Browser meldet ohne Anmeldung, gleiche Fehler zählen hoch, Admin hakt ab, Überblick zeigt es', async () => {
  const token = await con(), T = { token }, m = { area: 'Pinnwand', at: 'pinnwand.js:10:4', message: "x is undefined (Name \"Anna\")", version: '0.87.0' };
  for (let i = 0; i < 3; i++) expect((await call('stoerung', m, { ip: '203.0.113.7' })).data).toEqual({ ok: true });
  await call('stoerung', { area: '<b>Böse</b>', at: '../../x', message: '', version: 'abc' }, { ip: '203.0.113.7' });
  const l = (await call('admin/stoerungen', undefined, T)).data; expect(l.incidents).toHaveLength(2);
  const a = l.incidents.find((x: any) => x.n === 3); expect(a).toMatchObject({ kind: 'browser', place: 'Pinnwand · pinnwand.js:10:4', message: 'x is undefined (Name „…“)', version: '0.87.0' });
  expect(l.incidents.find((x: any) => x.n === 1)).toMatchObject({ place: 'Seite', message: 'Unbekannter Fehler', version: '' });
  expect(JSON.stringify((await call('c/qa-con/orga/ueberblick', undefined, T)).data.todo)).toMatch(/2 verschiedene Fehler/);
  expect((await call('admin/stoerungen')).status).toBe(401); expect((await call('admin/stoerungen', {})).status).toBe(401);
  await call('admin/stoerungen', { id: a.id }, T); expect((await call('admin/stoerungen', undefined, T)).data.incidents).toHaveLength(1);
  await call('stoerung', m, { ip: '203.0.113.8' }); expect((await call('admin/stoerungen', undefined, T)).data.incidents.find((x: any) => x.id === a.id).n).toBe(4); // wieder offen
  await call('admin/stoerungen', {}, T); expect((await call('admin/stoerungen', undefined, T)).data.incidents).toEqual([]);
  for (let i = 0; i < 30; i++) await call('stoerung', { ...m, message: 'Fehler ' + 'abcdefghijklmnopqrstuvwxyzABCD'[i] }, { ip: '203.0.113.9' }); // höchstens 20 je Anschluss
  expect((await call('admin/stoerungen', undefined, T)).data.incidents).toHaveLength(20);
});
it('Serverfehler und liegengebliebener Zeitplan', async () => {
  await DB().prepare('DELETE FROM incidents').run();
  await report(env as any, 'server', 'POST orga/x', new TypeError('kaputt')); await report(env as any, 'aufgabe', 'Rundmail', 'Dienst weg');
  expect(await incidentTodo(env as any)).toEqual([{ level: 'kritisch', text: '2 Störungen im Hintergrund sind aufgetreten.' }]);
  await heartbeat(env as any, Date.now() - 3 * 36e5); expect((await incidentTodo(env as any))[0].text).toMatch(/automatischen Aufgaben laufen seit/);
  await heartbeat(env as any); expect(await incidentTodo(env as any)).toHaveLength(1);
  await heartbeat(env as any, Date.now() + 61 * 864e5); expect(((await DB().prepare('SELECT COUNT(*) AS n FROM incidents').first()) as any).n).toBe(0);
});
