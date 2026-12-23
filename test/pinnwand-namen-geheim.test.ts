// Geschlossene Pinnwand: Ohne Anmeldung lässt sich nicht herausfinden, wer dabei ist – die Antworten sind für alle Namen gleich.
import { expect, it } from 'vitest';
import { C, DB, con, day } from './hilfen-anmeldung';
import { call, konten, kostenlos } from './hilfen-konto';

it('Name und PIN verraten auf der geschlossenen Pinnwand keine Teilnahme', async () => {
  const admin = await con(kostenlos), T = { token: admin };
  await DB().prepare("UPDATE cons SET settings = json_set(settings, '$.nameMode', 'voll')").run(); // wie bei neu angelegten Cons
  const [anna] = await konten(admin, ['Anna']);
  const helga = await call(C + 'orga/people/create', { name: 'Helga Helfer', firstName: 'Helga', lastName: 'Helfer', pin: '7391' }, T);
  expect(helga.status).toBe(201);
  expect((await call(C + 'board')).status).toBe(401); // geschlossen
  const wer = [['Anna', 'Test'], ['Helga', 'Helfer'], ['Niemand', 'Bekannt']];

  // Schreibweise des Namens: ohne nachzusehen
  for (const [firstName, lastName] of wer) expect((await call(C + 'name', { firstName, lastName })).data).toEqual({ name: firstName + ' ' + lastName.slice(0, 2) + '.' });
  // Falsche PIN: gleiche Antwort für Konto, Helferin und Unbekannte – auch die Sperre nach 5 Versuchen
  const folge = async (firstName: string, lastName: string, ip: string) => {
    const out: string[] = [];
    for (let i = 0; i < 6; i++) { const r = await call(C + 'identify', { firstName, lastName, pin: '8264' }, { ip }); out.push(r.status + ' ' + JSON.stringify(r.data)); }
    return out;
  };
  const [konto, pin, fremd] = [await folge('Anna', 'Test', '192.0.2.1'), await folge('Helga', 'Helfer', '192.0.2.2'), await folge('Niemand', 'Bekannt', '192.0.2.3')];
  expect(fremd[0]).toMatch(/^403 .*Name oder PIN stimmt nicht/); expect(fremd[5]).toMatch(/^429/);
  expect(konto).toEqual(fremd); expect(pin).toEqual(fremd);

  // Mit der richtigen PIN kommt die Helferin hinein, und Angemeldete sowie die Orga bekommen den echten Pinnwand-Namen
  const t = await call(C + 'identify', { name: 'Helga He.', firstName: 'Helga', lastName: 'Helfer', pin: '7391' }, { ip: '192.0.2.9' });
  expect(t.status).toBe(200); expect(t.data.person).toMatchObject({ hasPin: true, account: false });
  expect((await call(C + 'name', { firstName: 'Anna', lastName: 'Test' }, { person: t.data.token })).data).toEqual({ name: 'Anna Te.', exists: true });
  expect((await call(C + 'name', { firstName: 'Annette', lastName: 'Test' }, { person: anna.person })).data.exists).toBe(false);
  expect((await call(C + 'name', { firstName: 'Anna', lastName: 'Test' }, T)).data.exists).toBe(true);
}, 60000);

it('„Für alle offen“: Jede Person trägt sich mit Name und PIN ein und bekommt ihre PIN angezeigt', async () => {
  const T = { token: (await call('admin/login', { password: 'geheim-genug-123' })).data.token };
  expect((await call(C + 'orga/settings', { name: 'Q', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00', boardClosed: false }, T)).status).toBe(200);
  const neu = await call(C + 'identify', { firstName: 'Konstantin', lastName: 'Kellermann', pin: '5927' });
  expect(neu.status).toBe(200); expect(neu.data.person).toMatchObject({ name: 'Konstantin Ke.', hasPin: true, account: false });
  // anderes Gerät: falsche PIN sagt, dass der Name vergeben ist; mit der richtigen geht es
  const wrong = await call(C + 'identify', { firstName: 'Konstantin', lastName: 'Kellermann', pin: '8264' });
  expect(wrong.status).toBe(403); expect(wrong.data.error).toMatch(/schon vergeben/);
  const zwei = await call(C + 'identify', { firstName: 'Konstantin', lastName: 'Kellermann', pin: '5927' });
  expect(zwei.status).toBe(200);
  // PIN ändern: gilt sofort, das andere Gerät ist abgemeldet
  expect((await call(C + 'me/pin', { pin: '6148' }, { person: zwei.data.token })).status).toBe(200);
  expect((await call(C + 'plan', undefined, { person: neu.data.token })).status).toBe(401);
  expect((await call(C + 'identify', { firstName: 'Konstantin', lastName: 'Kellermann', pin: '6148' })).status).toBe(200);
  // Orga setzt eine neue PIN, auch bei langem Namen
  expect((await call(C + 'orga/people/' + neu.data.person.id + '/pin', { pin: '7391' }, T)).status).toBe(200);
  expect((await call(C + 'identify', { firstName: 'Konstantin', lastName: 'Kellermann', pin: '7391' })).status).toBe(200);
}, 60000);
