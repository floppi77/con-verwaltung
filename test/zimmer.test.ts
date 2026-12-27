import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; lang?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.lang) headers.cookie = 'cv_lang=' + o.lang;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
let T: { token: string };
const base = { enabled: true, refPrefix: 'ZI', dayGuests: true, overnight: true, admission: 'auto', prices: { dayGuest: 1000 } };
const person = (first: string, last: string, x: Record<string, unknown>) => ({ firstName: first, lastName: last, ...(x.stay === 'night' ? { gender: 'w' } : {}), ...x });
const signup = (C: string, mail: string, persons: Record<string, unknown>[]) => call(C + 'anmeldung', { inviteOk: false, email: mail, persons });

it('Plätze getrennt: Belegung je Zimmer (Mehrbettzimmer, von Hand mehr), Tagesgäste pro Tag, Warteliste mit Höchstzahl, dann ausgebucht', async () => {
  T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Zimmer', slug: 'zimmer', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token };
  const C = 'c/zimmer/';
  await call('cons/status', { slug: 'zimmer', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { ...base, maxDayGuests: 1, maxWaitlist: 1 }, T);
  // 5-Bett-Zimmer, normal mit 2 belegt
  expect((await call(C + 'orga/anmeldung/zimmerarten', { name: 'X', short: 'X', beds: 3, maxBeds: 2, count: 1 }, T)).status).toBe(400);
  const a = await call(C + 'orga/anmeldung/zimmerarten', { name: 'Mehrbett', short: 'MB', beds: 2, maxBeds: 5, count: 1, priceNight: 3000, priceNightMeals: 0 }, T);
  const type = a.data.lodgingTypes[0], room = type.rooms[0];
  expect(type).toMatchObject({ beds: 2, maxBeds: 5, capacity: 2 });
  expect(room).toMatchObject({ beds: 2, maxBeds: 5, bedsOwn: null });
  // Zimmerart bearbeiten ohne Preise (die stehen unter „Preise“): Preise bleiben
  const e = await call(C + 'orga/anmeldung/zimmerarten', { id: type.id, name: 'Mehrbett', short: 'MB', beds: 2, maxBeds: 5, count: 1 }, T);
  expect(e.data.lodgingTypes[0]).toMatchObject({ priceNight: 3000, maxBeds: 5 });
  // dieses Zimmer hat nur 3 Betten: Belegung bleibt 2
  const b = await call(C + 'orga/anmeldung/zimmer/' + room.id, { beds: 3 }, T);
  expect(b.data.lodgingTypes[0].rooms[0]).toMatchObject({ beds: 2, maxBeds: 3, bedsOwn: 3 });
  expect((await call(C + 'orga/anmeldung/zimmer/' + room.id, { beds: 0 }, T)).status).toBe(400);
  const night = { stay: 'night', days: [day(30)], lodgingTypeId: type.id };
  // zwei Übernachtungen passen (Belegung 2), die dritte → Warteliste
  const n1 = await signup(C, 'n1@example.org', [person('Nina', 'Eins', night), person('Nils', 'Eins', night)]);
  expect(n1.data.status).toBe('confirmed');
  const w1 = await signup(C, 'w1@example.org', [person('Wim', 'Warte', night)]);
  expect(w1.data.status).toBe('waitlist');
  // Tagesgäste getrennt: 1 pro Tag
  expect((await signup(C, 't1@example.org', [person('Tom', 'Tag', { stay: 'day', days: [day(31)] })])).data.status).toBe('confirmed');
  expect((await signup(C, 't2@example.org', [person('Tina', 'Tag', { stay: 'day', days: [day(32)] })])).data.status).toBe('confirmed');
  // Warteliste (1 Person) voll: keine Anmeldung mehr, mit Entschuldigung
  const over = await signup(C, 'w2@example.org', [person('Wanda', 'Warte', { stay: 'day', days: [day(31)] })]);
  expect(over.status).toBe(409);
  expect(over.data.overbooked).toBeUndefined(); // nur dieser Tag ist voll, an Tag 30 ist noch Platz
  expect(over.data.error).toMatch(/ausgebucht.*Warteliste ist voll/);
  const f = (await call(C + 'anmeldung')).data;
  expect(f).toMatchObject({ auto: true, nightsFull: true, waitlistFull: true, full: false }); // Tag 30 ist für Tagesgäste noch frei
  expect(f.dayFull).toEqual([day(31), day(32)]);
  // Warteliste 0 = keine Warteliste
  await call(C + 'orga/anmeldung/einstellungen', { ...base, maxDayGuests: 1, maxWaitlist: 0 }, T);
  expect((await signup(C, 'w3@example.org', [person('Wolf', 'Warte', { stay: 'day', days: [day(31)] })])).status).toBe(409);
  // Von Hand: über die Belegung (2) hinaus bis zu den Betten (3) – mit Hinweis; mehr geht nicht
  await call(C + 'orga/anmeldung/reg/' + (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((r: any) => r.email === 'w1@example.org').id, { status: 'confirmed', notify: false }, T);
  const L = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  const nights = L.registrations.filter((r: any) => r.status === 'confirmed').flatMap((r: any) => r.persons).filter((p: any) => p.stay === 'night');
  expect(nights).toHaveLength(3);
  expect((await call(C + 'orga/anmeldung/person/' + nights[0].id + '/zimmer', { lodgingId: room.id }, T)).data.warnings).toEqual([]);
  await call(C + 'orga/anmeldung/person/' + nights[1].id + '/zimmer', { lodgingId: room.id }, T);
  const third = await call(C + 'orga/anmeldung/person/' + nights[2].id + '/zimmer', { lodgingId: room.id }, T);
  expect(third.status).toBe(200);
  expect(third.data.warnings.join(' ')).toMatch(/mehr als die übliche Belegung \(2\)/);
  // Bettenzahl nicht unter die Belegung im Zimmer
  expect((await call(C + 'orga/anmeldung/zimmer/' + room.id, { beds: 2 }, T)).status).toBe(409);
  // Vorschlag zählt nur bis zur Belegung, Übernehmen bis zu den Betten
  const apply = await call(C + 'orga/anmeldung/zimmer-zuweisen', { assignments: nights.map((p: any) => ({ personId: p.id, lodgingId: room.id })) }, T);
  expect(apply.data.warnings.join(' ')).toMatch(/Über der üblichen Belegung: MB 1 \(3 statt 2\)/);
});

it('Ohne Zimmerwahl: nur „Übernachtung“ mit Preis pro Nacht; automatisch zuordnen mit Wunschpartnern, ansehen, übernehmen', async () => {
  const C = 'c/zimmer2/';
  await call('cons', { name: 'Zimmer 2', slug: 'zimmer2', firstDay: day(40), lastDay: day(42), startTime: '14:00', endTime: '13:00', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { ...base, roomChoice: false, prices: { dayGuest: 1000, night: 2500 } }, T);
  const dz = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 2, priceNight: 0, priceNightMeals: 0 }, T)).data;
  const mz = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Mehrbett', short: 'MB', beds: 4, count: 1, priceNight: 0, priceNightMeals: 0 }, T)).data;
  expect(mz.settings.roomChoice).toBe(false);
  const night = { stay: 'night', days: [day(40), day(41)] };
  const a = await signup(C, 'anna@example.org', [person('Anna', 'Albers', { ...night, roommateWish: 'Clara Conrad' })]);
  expect(a.data.status).toBe('confirmed');
  await signup(C, 'ben@example.org', [person('Ben', 'Becker', night), person('Bea', 'Becker', night), person('Bo', 'Becker', night)]);
  await signup(C, 'clara@example.org', [person('Clara', 'Conrad', night)]);
  await signup(C, 'dora@example.org', [person('Dora', 'Dahl', { ...night, roommateWish: 'Anna' })]);
  const L = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  const ann = L.registrations.find((r: any) => r.email === 'anna@example.org');
  expect(ann.amount).toBe(5000); // 2 Nächte × 25 €
  const who = (pid: string) => L.registrations.flatMap((r: any) => r.persons).find((p: any) => p.id === pid).firstName;
  // Vorschlag: nichts gespeichert
  const v = (await call(C + 'orga/anmeldung/zimmer-vorschlag', undefined, T)).data;
  expect(v.open).toEqual([]);
  const roomOf = new Map(v.proposal.map((x: any) => [who(x.personId), x.lodgingId]));
  expect(roomOf.size).toBe(6);
  expect(roomOf.get('Ben')).toBe(roomOf.get('Bea')); expect(roomOf.get('Bea')).toBe(roomOf.get('Bo')); // Familie zusammen (Mehrbett)
  expect(v.proposal.find((x: any) => who(x.personId) === 'Ben').reason).toMatch(/^gleiche Anmeldung ZI-\d{4} mit Bea Becker, Bo Becker$/); // unterscheidbar
  expect(roomOf.get('Anna')).toBe(roomOf.get('Clara')); // Wunsch
  expect(roomOf.get('Dora')).not.toBe(roomOf.get('Ben'));
  expect((await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.flatMap((r: any) => r.persons).every((p: any) => !p.lodgingId)).toBe(true);
  // zu viele in ein Zimmer: abgelehnt, nichts geändert
  const twoBed = dz.lodgingTypes[0].rooms[0].id;
  const tooMany = v.proposal.map((x: any) => ({ personId: x.personId, lodgingId: twoBed }));
  expect((await call(C + 'orga/anmeldung/zimmer-zuweisen', { assignments: tooMany }, T)).status).toBe(409);
  // übernehmen
  const ok = await call(C + 'orga/anmeldung/zimmer-zuweisen', { assignments: v.proposal.map((x: any) => ({ personId: x.personId, lodgingId: x.lodgingId })) }, T);
  expect(ok.data).toMatchObject({ ok: true, changed: 6 });
  const after = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.flatMap((r: any) => r.persons);
  expect(after.every((p: any) => p.lodgingId)).toBe(true);
  // nochmal: nichts mehr zu tun
  expect((await call(C + 'orga/anmeldung/zimmer-vorschlag', undefined, T)).data.proposal).toEqual([]);
});

it('Preise: je Zimmerart oder ein Preis für alle (auch mit Zimmerwahl)', async () => {
  const C = 'c/zimmer3/';
  await call('cons', { name: 'Zimmer 3', slug: 'zimmer3', firstDay: day(50), lastDay: day(52), startTime: '14:00', endTime: '13:00', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { ...base, priceByType: false, prices: { dayGuest: 1000, night: 2000 } }, T);
  const ty = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 3, priceNight: 5000 }, T)).data.lodgingTypes[0];
  const form = (await call(C + 'anmeldung')).data;
  expect(form).toMatchObject({ roomChoice: true, singlePrice: true });
  const night = { stay: 'night', days: [day(50), day(51)], lodgingTypeId: ty.id };
  await signup(C, 'eins@example.org', [person('Eva', 'Eins', night)]);
  await call(C + 'orga/anmeldung/einstellungen', { ...base, priceByType: true, prices: { dayGuest: 1000, night: 2000 } }, T);
  expect((await call(C + 'anmeldung')).data.singlePrice).toBe(false);
  await signup(C, 'zwei@example.org', [person('Zoe', 'Zwei', night)]);
  const L = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations;
  expect(L.find((r: any) => r.email === 'eins@example.org').amount).toBe(4000); // 2 × 20 € (ein Preis)
  expect(L.find((r: any) => r.email === 'zwei@example.org').amount).toBe(10000); // 2 × 50 € (Zimmerart)
});

it('Geschlecht und Rauchen: gleich zu gleich (Geschlecht vor Rauchen), Wünsche gehen vor, nie gemischt ohne Wunsch; „divers“ nur auf Admin-Wunsch', async () => {
  const C = 'c/zimmer4/';
  await call('cons', { name: 'Zimmer 4', slug: 'zimmer4', firstDay: day(60), lastDay: day(62), startTime: '14:00', endTime: '13:00', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { ...base, roomChoice: false, prices: { dayGuest: 1000, night: 2000 } }, T);
  await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 6 }, T); // m: 2 Zimmer, w: 2, d: 1, Tom+Tina: 1
  const n = (first: string, gender: string, smoker = '', x: Record<string, unknown> = {}) => ({ firstName: first, lastName: 'Test', stay: 'night', days: [day(60)], gender, smoker, ...x });
  // ohne Geschlecht bei Übernachtung: abgelehnt; „divers“ erst, wenn ein Admin es anbietet
  expect((await signup(C, 'x@example.org', [{ firstName: 'Xaver', lastName: 'Test', stay: 'night', days: [day(60)] }])).data.error).toMatch(/Geschlecht/);
  expect((await signup(C, 'x@example.org', [n('Xaver', 'd')])).status).toBe(400);
  expect((await call(C + 'anmeldung')).data.genderDiverse).toBe(false);
  // Orga-Link darf „divers“ nicht umschalten, der Admin schon
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, T)).data.key;
  const O = { token: (await call(C + 'orga/login', { key })).data.token };
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, roomChoice: false, genderDiverse: true, prices: { dayGuest: 1000, night: 2000 } }, O)).status).toBe(403);
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, roomChoice: false, genderDiverse: true, prices: { dayGuest: 1000, night: 2000 } }, T)).data.settings.genderDiverse).toBe(true);
  expect((await call(C + 'anmeldung')).data.genderDiverse).toBe(true);
  // Tagesgäste werden nicht gefragt
  expect((await signup(C, 'tag@example.org', [{ firstName: 'Tara', lastName: 'Tag', stay: 'day', days: [day(60)] }])).status).toBe(201);
  for (const [f, g, sm] of [['Max', 'm', 'nein'], ['Mia', 'w', 'nein'], ['Moritz', 'm', 'ja'], ['Pia', 'w', 'ja'], ['Paul', 'm', 'nein'], ['Mila', 'w', 'nein'], ['Dana', 'd', '']])
    expect((await signup(C, f.toLowerCase() + '@example.org', [n(f, g, sm)])).status).toBe(201);
  // Wunsch über das Geschlecht hinweg: geht vor
  expect((await signup(C, 'tom@example.org', [n('Tom', 'm', 'nein', { roommateWish: 'Tina Test' })])).status).toBe(201);
  expect((await signup(C, 'tina@example.org', [n('Tina', 'w', 'nein')])).status).toBe(201);
  const L = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  const per = L.registrations.flatMap((r: any) => r.persons), byName = (f: string) => per.find((p: any) => p.firstName === f);
  expect(byName('Pia')).toMatchObject({ gender: 'w', smoker: 'ja' });
  expect(byName('Tara')).toMatchObject({ gender: '', smoker: '' });
  expect(L.summary.genders).toMatchObject({ m: 4, w: 4, d: 1, unknown: 0 });
  // Orga trägt nach / ändert
  expect((await call(C + 'orga/anmeldung/person/' + byName('Dana').id + '/angaben', { smoker: 'nein' }, O)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/person/' + byName('Dana').id + '/angaben', { gender: 'x' }, O)).status).toBe(400);
  const v = (await call(C + 'orga/anmeldung/zimmer-vorschlag', undefined, T)).data;
  const room = new Map(v.proposal.map((x: any) => [per.find((p: any) => p.id === x.personId).firstName, x.lodgingId]));
  expect(room.get('Tom')).toBe(room.get('Tina')); // Wunsch
  expect(room.get('Max')).toBe(room.get('Paul')); // Männer, Nichtraucher
  expect(room.get('Mia')).toBe(room.get('Mila')); // Frauen, Nichtraucherinnen
  expect(room.get('Moritz')).not.toBe(room.get('Pia')); // beide Raucher, aber Geschlecht geht vor
  const g = new Map(per.map((p: any) => [p.firstName, p.gender]));
  for (const r of new Set(room.values())) {
    const who = [...room].filter(([, id]) => id === r).map(([f]) => f);
    if (!who.includes('Tom')) expect(new Set(who.map(f => g.get(f))).size).toBe(1); // ohne Wunsch nie gemischt
  }
  // Wunsch-Zimmerpartner abschalten: nur ein Admin; danach wird ein mitgeschickter Wunsch nicht gespeichert
  const noWish = { ...base, roomChoice: false, genderDiverse: true, roommateWish: false, prices: { dayGuest: 1000, night: 2000 } };
  expect((await call(C + 'orga/anmeldung/einstellungen', noWish, O)).status).toBe(403);
  expect((await call(C + 'orga/anmeldung/einstellungen', noWish, T)).data.settings.roommateWish).toBe(false);
  expect((await call(C + 'anmeldung')).data.roommateWish).toBe(false);
  expect((await signup(C, 'wim@example.org', [n('Wim', 'm', 'nein', { roommateWish: 'Tom Test' })])).status).toBe(201);
  const wim = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.flatMap((r: any) => r.persons).find((p: any) => p.firstName === 'Wim');
  expect(wim.roommateWish).toBe('');
  expect(byName('Tom').roommateWish).toBe('Tina Test'); // schon angegebene Wünsche bleiben
  // kein Zimmer mit passendem Geschlecht frei: nicht mischen, sondern offen lassen
  const C2 = 'c/zimmer5/';
  await call('cons', { name: 'Zimmer 5', slug: 'zimmer5', firstDay: day(70), lastDay: day(72), startTime: '14:00', endTime: '13:00', status: 'active' }, T);
  await call(C2 + 'orga/anmeldung/einstellungen', { ...base, roomChoice: false, prices: { dayGuest: 1000, night: 2000 } }, T);
  await call(C2 + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 1 }, T);
  await signup(C2, 'a@example.org', [{ ...n('Arne', 'm'), days: [day(70)] }]);
  await signup(C2, 'b@example.org', [{ ...n('Berta', 'w'), days: [day(70)] }]);
  const v2 = (await call(C2 + 'orga/anmeldung/zimmer-vorschlag', undefined, T)).data;
  expect(v2.proposal).toHaveLength(1);
  expect(v2.open).toHaveLength(1);
  expect(v2.open[0].reason).toMatch(/anderem Geschlecht/);
});

it('Zimmervorschlag: Familie (eine Anmeldung mit Kind) zusammen in ein Zimmer über die übliche Belegung hinaus; Wunschpartner auf der Warteliste bekommt sein Bett freigehalten', async () => {
  const C = 'c/zimmer6/';
  await call('cons', { name: 'Zimmer 6', slug: 'zimmer6', firstDay: day(80), lastDay: day(82), startTime: '14:00', endTime: '13:00', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { ...base, roomChoice: false, prices: { dayGuest: 1000, night: 2000 } }, T);
  await call(C + 'orga/anmeldung/zimmerarten', { name: 'Haupthaus', short: 'HH', beds: 2, count: 4 }, T);
  await call(C + 'orga/anmeldung/zimmerarten', { name: 'Altes Haus', short: 'AH', beds: 2, maxBeds: 5, count: 1 }, T);
  const n = (first: string, last: string, gender: string, x: Record<string, unknown> = {}) => ({ firstName: first, lastName: last, stay: 'night', days: [day(80)], gender, smoker: 'nein', ...x });
  // Familie in einer Anmeldung: Elsa, Fiete und Kind Gesa (unter 18)
  expect((await signup(C, 'fam@example.org', [n('Elsa', 'Eiche', 'w'), n('Fiete', 'Fichte', 'm'), n('Gesa', 'Eiche', 'w', { minor: true, guardian: 'Elsa Eiche' })])).status).toBe(201);
  expect((await signup(C, 'ww@example.org', [n('Willem', 'Weide', 'm', { roommateWish: 'Fridolin Föhre' })])).status).toBe(201);
  expect((await signup(C, 'ff@example.org', [n('Fridolin', 'Föhre', 'm')])).status).toBe(201);
  expect((await signup(C, 'jj@example.org', [n('Jost', 'Jasmin', 'm')])).status).toBe(201);
  // Kniffliger Fall: vier Personen, Kind mit Aufsichtsperson (Kira + Nils) gehören auf jeden Fall zusammen
  expect((await signup(C, 'kk@example.org', [n('Kira', 'Kiefer', 'w'), n('Linus', 'Linde', 'm'), n('Mona', 'Mohn', 'w'), n('Nils', 'Kiefer', 'm', { minor: true, guardian: 'Kira Kiefer' })])).status).toBe(201);
  const L0 = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];
  const reg = (mail: string) => L0.find(r => r.email === mail);
  await call(C + 'orga/anmeldung/reg/' + reg('ff@example.org').id, { status: 'waitlist', notify: false }, T); // Fridolin steht auf der Warteliste
  const per = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.flatMap((r: any) => r.persons), by = (f: string) => per.find((p: any) => p.firstName === f);
  // Jost ist schon im ersten Haupthaus-Zimmer
  const rooms = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  const hh = (rooms.lodgingTypes || []).find((t: any) => t.short === 'HH');
  if (hh) await call(C + 'orga/anmeldung/person/' + by('Jost').id + '/zimmer', { lodgingId: hh.rooms[0].id }, T);
  const v = (await call(C + 'orga/anmeldung/zimmer-vorschlag', undefined, T)).data;
  const of = (f: string) => v.proposal.find((x: any) => x.personId === by(f).id);
  // Familie: alle drei zusammen im 5-Bett-Zimmer, mit Hinweis „3/2 belegt, 5 Betten“
  expect(new Set(['Elsa', 'Fiete', 'Gesa'].map(f => of(f).lodgingId)).size).toBe(1);
  expect(of('Elsa').reason).toMatch(/Familienzimmer: 3\/2 belegt, 5 Betten im Zimmer/);
  expect(of('Elsa').reason).not.toMatch(/hier allein/);
  // Willem: Fridolin (Warteliste) wird genannt, und Willem kommt nicht ins halbvolle Zimmer von Jost
  expect(of('Willem').reason).toMatch(/Fridolin Föhre steht noch auf der Warteliste/);
  expect(of('Willem').lodgingId).not.toBe(hh?.rooms[0].id);
  expect(of('Kira').lodgingId).toBe(of('Nils').lodgingId); // Aufsichtsperson und Kind nie getrennt
  expect(of('Kira').reason).toMatch(/Aufsichtsperson und Kind bleiben zusammen/);
  // Englische Oberfläche: Gründe und Hinweise englisch, Namen bleiben
  const en = (await call(C + 'orga/anmeldung/zimmer-vorschlag', undefined, { token: T.token, lang: 'en' })).data;
  const ofEn = (f: string) => en.proposal.find((x: any) => x.personId === by(f).id).reason as string;
  expect(ofEn('Elsa')).toMatch(/same registration ZI-\d+ with .*Family room: 3\/2 occupied, 5 beds in the room/);
  expect(ofEn('Willem')).toMatch(/Wish Fridolin Föhre is still on the waiting list – their bed stays free/);
  expect(JSON.stringify(en)).not.toMatch(/Anmeldung|Familienzimmer|Warteliste/);
});
