import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.200', 'user-agent': 'Testbrowser/1.0' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};

it('Bug melden / Feature-Wunsch: nur Admin, ohne Mailversand Hinweis, sonst Mail an den Entwickler', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Meldung', password: 'geheim-genug-123',
    con: { name: 'M', slug: 'meldung', firstDay: '2027-11-25', lastDay: '2027-11-26', startTime: '14:00', endTime: '12:00' } })).data.token;
  expect((await call('admin/feedback', { kind: 'bug', text: 'Etwas geht nicht richtig.' })).status).toBe(401);
  expect((await call('admin/feedback', { kind: 'bug', text: 'kurz' }, admin)).data.error).toMatch(/genauer/);
  const no = await call('admin/feedback', { kind: 'bug', text: 'Zimmerplan springt nach oben.', sender: 'Anna, Spiele-Con' }, admin);
  expect(no.status).toBe(409);
  expect(no.data.noMail).toBe(true);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, admin);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    expect((await call('admin/feedback', { kind: 'bug', text: 'Zimmerplan springt nach oben.', device: 'iPhone 13, Safari' }, admin)).data.error).toMatch(/Absender/); // Absender Pflicht
    expect((await call('admin/feedback', { kind: 'bug', text: 'Zimmerplan springt nach oben.', device: 'iPhone 13, Safari', sender: 'Anna, Spiele-Con 2027' }, admin)).status).toBe(200);
    expect((await call('admin/feedback', { kind: 'feature', text: 'Bitte einen Dunkelmodus für den Druck.', sender: 'Spieleverein X', email: 'anna@example.org' }, admin)).status).toBe(200);
    expect((await call('admin/feedback', { kind: 'bug', text: 'Zimmerplan springt nach oben.', sender: 'Anna', email: 'anna@' }, admin)).data.error).toMatch(/gültige E-Mail/);
    // Antwortadresse: freiwillig, steht in der Mail und als Antwort-an
    expect(mails.length).toBe(2);
    expect([mails[0].replyTo || '', mails[1].replyTo]).toEqual(['', 'anna@example.org']);
    expect(mails[0].body).toMatch(/E-Mail für Antworten: nicht angegeben/);
    expect(mails[1].body).toMatch(/E-Mail für Antworten: anna@example\.org/);
    expect(mails.map(m => [m.to, m.subject])).toEqual([['jp@jpfa.eu', 'Con-Verwaltung: Bug – Anna, Spiele-Con 2027'], ['jp@jpfa.eu', 'Con-Verwaltung: Feature – Spieleverein X']]);
    expect(mails[0].body).toMatch(/Absender \/ Con: Anna, Spiele-Con 2027/);
    expect(mails[0].body).toMatch(/Gerät \/ Browser: iPhone 13, Safari/);
    expect(mails[0].body).toMatch(/Testbrowser\/1\.0/);
    expect(mails[0].body).toMatch(/Admin: admin/);
  } finally { globalThis.fetch = orig; }
  // Update-Hinweis bis zur nächsten Version ausblenden (für alle Admins)
  expect((await call('admin/github', undefined, admin)).data.dismissed).toBe('');
  expect((await call('admin/update-ausblenden', { version: 'quatsch' }, admin)).status).toBe(400);
  expect((await call('admin/update-ausblenden', { version: '0.36.0' })).status).toBe(401);
  expect((await call('admin/update-ausblenden', { version: '0.36.0' }, admin)).data.dismissed).toBe('0.36.0');
  expect((await call('admin/github', undefined, admin)).data.dismissed).toBe('0.36.0');
});
