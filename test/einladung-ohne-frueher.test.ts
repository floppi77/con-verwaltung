import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

/* Einladungen ohne frühere Con: eine künftige Con darf nicht als „Letzte Con“ erscheinen. */
const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.246' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return (await r.json()) as any;
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Nur eine spätere Con: keine „Letzte Con“, kein „Alle früheren Cons“, die Con bleibt einzeln wählbar', async () => {
  const token = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Jetzt', slug: 'jetzt', firstDay: day(10), lastDay: day(11), startTime: '14:00', endTime: '13:00' } })).token;
  await call('cons', { name: 'Später', slug: 'spaeter', firstDay: day(400), lastDay: day(401), startTime: '14:00', endTime: '13:00', status: 'active' }, token);
  await call('c/spaeter/orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: false } }, token);
  await call('c/spaeter/anmeldung', { email: 'x@example.org', inviteOk: true, persons: [{ firstName: 'Xaver', lastName: 'X', stay: 'day', days: [day(400)] }] });
  const o = await call('c/jetzt/orga/einladungen', undefined, token);
  expect(o.sources.map((s: any) => [s.slug, s.earlier])).toEqual([['spaeter', false]]);
  expect(o.last).toBe('');
  expect(o.all).toBeNull();
  // Einwilligungen aus gelöschten Cons: „Alle“ ergibt dann wieder etwas, eine „letzte Con“ gibt es weiter nicht
  await (env as any).DB.prepare("INSERT INTO invite_contacts (email, first_name, source_con, consent_ms, updated_ms) VALUES ('alt@example.org', 'Alt', 'Weg', ?1, ?1)").bind(Date.now()).run();
  const o2 = await call('c/jetzt/orga/einladungen', undefined, token);
  expect(o2.last).toBe('');
  expect(o2.all).toMatchObject({ consented: 1, open: 1 });
});
