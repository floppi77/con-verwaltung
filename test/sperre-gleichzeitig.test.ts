import { expect, it } from 'vitest';
import { C, call, con } from './hilfen-anmeldung';

/* Nach 5 falschen Versuchen soll gesperrt sein – auch wenn sie gleichzeitig kommen. */
it('PIN und Admin-Passwort: höchstens 5 Versuche werden wirklich geprüft', async () => {
  const admin = await con({ enabled: false });
  await call('cons/status', { slug: 'qa-con', status: 'active' }, { token: admin });
  const neu = await call(C + 'identify', { name: 'Anna', pin: '4839' });
  if (neu.status >= 300) throw new Error(JSON.stringify(neu.data));
  const ip = '198.51.100.9';
  const pins = await Promise.all(Array.from({ length: 30 }, (_, i) => call(C + 'identify', { name: 'Anna', pin: String(1000 + i * 7) }, { ip })));
  const geprueftPin = pins.filter(r => r.status === 403).length;
  expect(geprueftPin, 'geprüfte PINs').toBeLessThanOrEqual(5);
  const logins = await Promise.all(Array.from({ length: 30 }, (_, i) => call('admin/login', { username: '', password: 'falsch-' + i + '-xxxxxxxx' }, { ip })));
  const geprueft = logins.filter(r => r.status === 403).length;
  expect(geprueft, 'geprüfte Passwörter').toBeLessThanOrEqual(5);
});
