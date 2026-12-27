// „PIN vergessen“ für erfundene Namen darf das Tageskontingent für Mails nicht leeren.
import { expect, it } from 'vitest';
import { C, DB, con } from './hilfen-anmeldung';
import { call } from './hilfen-konto';

it('Anfragen ohne passende Person verbrauchen kein Kontingent', async () => {
  const admin = await con();
  expect((await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, { token: admin })).data.configured).toBe(true);
  const used = async () => (await DB().prepare("SELECT fails FROM lockouts WHERE key LIKE 'mail-day:%'").first())?.fails ?? 0;
  const before = await used();
  for (let ip = 1; ip <= 4; ip++) for (let i = 0; i < 5; i++)
    expect((await call(C + 'pin-reset/request', { name: 'Gibtsnicht ' + ip + i }, { ip: '198.51.100.' + (20 + ip) })).status).toBe(200);
  expect(await used()).toBe(before);
});
