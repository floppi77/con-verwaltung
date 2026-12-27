// Personen-IDs stehen auf der Pinnwand. Wer nur eine ID kennt, darf keine Signale „neue Nachricht“ dieser Person bekommen.
import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { C, DB, con } from './hilfen-anmeldung';
import { call, kostenlos } from './hilfen-konto';
import { bis } from './hilfen-warten';

it('Nachrichten-Signal nur mit gültiger Anmeldung', async () => {
  await con(kostenlos); await DB().prepare("UPDATE cons SET settings = json_set(settings, '$.boardClosed', json('false'))").run(); // Pinnwand für alle offen
  const anna = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data, bert = (await call(C + 'identify', { name: 'Bert', pin: '5937' })).data;
  const open = async (m: unknown) => {
    const res = await (exports as any).default.fetch('https://example.com/api/' + C + 'live', { headers: { upgrade: 'websocket' } });
    const ws = res.webSocket as WebSocket, got: string[] = []; ws.accept(); ws.addEventListener('message', e => { got.push(String(e.data)); });
    ws.send(JSON.stringify(m)); return got;
  };
  const mine = await open({ auth: { persons: [anna.token] }, persons: [anna.person.id] }), foreign = await open({ auth: { persons: [anna.person.id, bert.token] }, persons: [anna.person.id] });
  await new Promise(r => setTimeout(r, 100));
  expect((await call(C + 'dm', { toId: anna.person.id, text: 'Hallo' }, { person: bert.token })).status).toBe(201);
  await bis(() => mine.includes('{"inbox":true}'));
  await new Promise(r => setTimeout(r, 200));
  expect(foreign).not.toContain('{"inbox":true}');
}, 30000);
