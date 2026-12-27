// Con aus einer Vorlage: „Essenszeiten in einem Zeitraum“ kommt mit.
import { expect, it } from 'vitest';
import { C, con, day } from './hilfen-anmeldung';
import { call } from './hilfen-konto';

it('Con aus Vorlage übernimmt „in einem Zeitraum“', async () => {
  const T = { token: await con() };
  expect((await call(C + 'orga/meals', { essen: { [day(30)]: { abend: '18:00' } }, timeMode: 'span' }, T)).status).toBe(200);
  expect((await call('cons', { name: 'Neu', slug: 'neu-con', firstDay: day(60), lastDay: day(62), startTime: '14:00', endTime: '13:00', copyFrom: 'qa-con' }, T)).status).toBeLessThan(300);
  expect((await call('c/neu-con/board', undefined, T)).data.infos.timeMode).toBe('span');
});
