import { expect, it } from 'vitest';
import { C, anmelden, call, con, day } from './hilfen-anmeldung';

it('Gleiche Vorsilben meldet die Verwaltung nur Admins und ändert sie nicht', async () => {
  const admin = { token: await con({ refPrefix: 'SOMMER20' }) }, path = C + 'orga/anmeldung';
  const read = async (who = admin) => {
    const r = await call(path, undefined, who);
    expect(r.status).toBe(200);
    return r.data.warnings.join(' ');
  };
  expect(await read()).not.toContain('Verwendungszweck');
  for (const [name, slug] of [['Sommer Nord', 'sommer-2027'], ['Sommer Süd', 'sommer-2028']]) {
    expect((await call('cons', { name, slug, firstDay: day(40), lastDay: day(42), startTime: '14:00', endTime: '13:00' }, admin)).status).toBe(201);
  }
  // Beide Kürzel ergeben schon vor dem ersten Speichern dieselbe Vorsilbe.
  const hints = await read();
  expect(hints).toContain('Sommer Nord (sommer-2027)');
  expect(hints).toContain('Sommer Süd (sommer-2028)');
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, admin)).data.key;
  const orga = { token: (await call(C + 'orga/login', { key })).data.token };
  expect(await read(orga)).not.toContain('Sommer');

  const save = async (slug: string, refPrefix: string, extra = {}) => {
    const r = await call('c/' + slug + '/orga/anmeldung/einstellungen', { refPrefix, ...extra }, admin);
    expect(r.status).toBe(200);
    expect(r.data.settings.refPrefix).toBe(refPrefix.toUpperCase());
    return r.data.warnings.join(' ');
  };
  await save('sommer-2027', '');
  expect(await read()).not.toContain('Sommer Nord');
  expect(await save('sommer-2028', 'neu')).not.toContain('Verwendungszweck');
  expect(await read()).not.toContain('Verwendungszweck');
  // Auch zwei bewusst leere Vorsilben können zu identischen Verwendungszwecken führen.
  // Beim Abschalten eines gebuchten Angebots müssen beide Hinweise erhalten bleiben.
  expect((await anmelden('gast@example.org')).status).toBe(201);
  const saved = await save('qa-con', '', { dayGuests: false, overnight: true });
  expect(saved).toContain('Sommer Nord');
  expect(saved).toContain('Tagesgäste sind jetzt aus');
});
