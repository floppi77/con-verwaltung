import { expect, it } from 'vitest';
import { C, call, con, day } from './hilfen-anmeldung';

/* Entwurf/Archiv setzen dürfen nur Admins (POST cons/status). Ein Orga-Link darf das nicht über die Con-Einstellungen. */
it('Orga-Link kann die Con nicht archivieren', async () => {
  const admin = await con();
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, { token: admin })).data.key;
  const orga = (await call(C + 'orga/login', { key })).data.token;
  expect((await call('cons/status', { slug: 'qa-con', status: 'archived' }, { token: orga })).status, 'offizieller Weg ist gesperrt').toBe(401);
  const r = await call(C + 'orga/settings', { name: 'Q', subtitle: '', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00', status: 'archived' }, { token: orga });
  expect((await call(C + 'board')).status, 'Pinnwand für Gäste weiter erreichbar').not.toBe(410);
});
