import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { zonedMs } from '../src/tz';
import { shiftSnapshot, type Snapshot } from '../src/vorlagen';
import { compareSnapshots } from '../src/vorlagen-vergleich';

/* Vergleich zweier Vorlagen/Cons: Termine zählen ab dem ersten Tag, nur Unterschiede, keine internen Schlüssel, keine Personendaten. */
const TZ = 'Europe/Berlin';
const at = (date: string, clock: string) => zonedMs(date, clock, TZ);
/** 20.–22. März 2026 (Winterzeit); verschoben nach April 2027 gilt Sommerzeit */
const base = (): Snapshot => structuredClone({
  v: 1, firstDay: '2026-03-20', lastDay: '2026-03-22', tz: TZ, subtitle: 'Spring',
  settings: { place: 'Hostel', theme: 'blau', tablesFrom: '2026-03-19 12:00', printContact: 'Ann', essen: { '2026-03-20': { abend: '18:00' } },
    mealPlan: { '2026-03-20': ['abend'], '2026-03-21': ['mittag', 'abend'], '2026-03-22': ['mittag'] }, menu: { '2026-03-21': { abend: { normal: 'Goulash' } } }, autoPurge: { sensitive: 3 } },
  reg: { enabled: true, refPrefix: 'AAA', purgedMs: 5, privacyStand: '2026-01', opensAt: '2026-02-01 10:00', closesAt: '2026-03-06 23:59', editUntil: '2026-03-20 12:00',
    infoText: 'Bring games.', prices: { dayGuest: 1000, dayGuestMeals: 0, night: 3500, nightMeals: 0 }, tariffs: [{ id: 'x', label: 'Student', kind: 'percent', amount: 50, per: 'unit', hint: '' }] },
  rooms: [{ name: 'Hall', name_key: 'hall', hint: '', sort: 0 }, { name: 'Cellar', name_key: 'cellar', hint: '', sort: 1 }],
  spots: [{ name: '1', name_key: '1', hint: '', sort: 0, room: 'Hall', x: null, y: null }],
  types: [{ name: 'Twin', short: 'TW', beds: 2, max_beds: null, price_night: 3000, price_night_meals: 0, sort: 0, rooms: [{ label: 'TW 1', label_key: 'tw 1', sort: 0, beds: null }] }],
  polls: [{ title: 'Pizza', active: 1, open_from_ms: at('2026-03-18', '09:00'), diets: 'veg', note: '', signup: 0, edit_until_ms: null, slots: [{ day: '2026-03-21', meal: 'abend', deadline_ms: at('2026-03-20', '18:00') }] }],
  programme: [{ title: 'Welcome', day: '2026-03-20', start_ms: at('2026-03-20', '18:00'), end_ms: at('2026-03-20', '19:00'), room: 'Hall', note: '' }],
} as Snapshot);
const run = (mut: (s: Snapshot) => void, lang: 'de' | 'en' = 'de') => { const b = base(); mut(b); return compareSnapshots(base(), b, lang); };
const rows = (r: ReturnType<typeof run>, title: string) => r.groups.find(g => g.title === title)?.rows ?? [];
const only = (mut: (s: Snapshot) => void, title: string) => { const r = run(mut); expect(r.groups.map(g => g.title)).toEqual([title]); return rows(r, title); };
/** deutsche Reste: Umlaute oder typische Wörter */
const GERMAN = /[äöüÄÖÜß]|\b(der|die|das|und|oder|nicht|ist|keine|leer|an|aus|Tag|Tage|vorher|Uhr|Raum|Zimmer|Tisch|Preis|wird|ohne Grenze|keins|keiner|dabei|Essenszeit|Kochen|Kurzname|Mahlzeiten|Angaben|eingeschaltet|Nicknamen|sofort|gesetzt|fehlt|wählbar|automatisch)\b/;

describe('Vergleich als reine Funktion', () => {
  it('gleiche Einstellungen in einem anderen Jahr mit Sommerzeit: keine Unterschiede', () => {
    const b = shiftSnapshot(base(), '2027-04-02', '2027-04-04', TZ).snap;
    const r = compareSnapshots(base(), b, 'de');
    expect(r.groups).toEqual([]);
    expect(r.same).toBeGreaterThan(50);
  });
  it('fehlend gilt wie die Vorgabe', () => {
    const r = run(s => { Object.assign(s.settings, { signupOnlyDuring: true, tableFields: { room: true, duration: true }, quickPicks: { builtins: { quiz: true } } }); Object.assign(s.reg!, { minors: true, access: 'all', meals: { offered: false }, payTransfer: true, cancelNote: 'Danach ist eine Rückzahlung nicht garantiert.' }); });
    expect(r.groups).toEqual([]);
  });
  it('ohne gespeicherte Anmeldung wie mit Vorgaben', () => {
    const a = base(), b = base(); a.reg = null; b.reg = {};
    expect(compareSnapshots(a, b, 'de').groups).toEqual([]);
  });
  it('Allgemeines: Dauer, Ort, Farbschema, Logo', () => {
    expect(only(s => { s.settings.place = 'Castle'; s.settings.theme = 'rot'; s.settings.logoUrl = 'https://example.org/l.png'; }, 'Allgemeines')).toEqual([
      { what: 'Ort', a: 'Hostel', b: 'Castle' }, { what: 'Farbschema', a: 'Blau', b: 'Rot' }, { what: 'Logo', a: 'keins', b: 'eigenes Logo' }]);
    expect(rows(run(s => { s.lastDay = '2026-03-21'; }), 'Allgemeines')).toContainEqual({ what: 'Dauer', a: '3 Tage', b: '2 Tage' });
  });
  it('Module', () => {
    expect(only(s => { s.settings.modules = { chat: false }; }, 'Module')).toEqual([{ what: 'Tisch-Chat', a: 'an', b: 'aus', kind: 'switch', side: 'a' }]);
  });
  it('Anmeldung: Termine relativ zum ersten Tag', () => {
    expect(only(s => { s.reg!.closesAt = '2026-03-10 23:59'; s.reg!.editUntil = '2026-03-21 12:00'; }, 'Anmeldung')).toEqual([
      { what: 'Anmeldeschluss', a: '14 Tage vorher, 23:59 Uhr', b: '10 Tage vorher, 23:59 Uhr' },
      { what: 'Ändern und Stornieren bis', a: '1. Tag, 12:00 Uhr', b: '2. Tag, 12:00 Uhr' }]);
  });
  it('Preise & Zahlung: Cent richtig formatiert, Tarif und nur in A/B', () => {
    expect(only(s => { s.reg!.prices.night = 123456; (s.reg!.tariffs as any[])[0].amount = 25; (s.reg!.tariffs as any[]).push({ id: 'y', label: 'Child', kind: 'fixed', amount: 505, per: 'once', hint: '' }); }, 'Preise & Zahlung')).toEqual([
      { what: 'Preis pro Nacht', a: '35,00\u00a0€', b: '1.234,56\u00a0€' },
      { what: 'Tarif „Student“: Ermäßigung', a: '−50 %', b: '−25 %' },
      { what: 'Tarif „Child“', a: 'nicht dabei', b: 'dabei', kind: 'only', side: 'b' }]);
  });
  it('Zimmer: Preise, Betten, Zimmerliste', () => {
    expect(only(s => { s.types[0].price_night = 3250; s.types[0].rooms.push({ label: 'TW 2', label_key: 'tw 2', sort: 1, beds: 1 }); }, 'Übernachtung & Zimmer')).toEqual([
      { what: 'Zimmerart „Twin“: Preis pro Nacht', a: '30,00\u00a0€', b: '32,50\u00a0€' }, { what: 'Zimmerart „Twin“: Zimmerliste', a: 'TW 1', b: 'TW 1, TW 2 (1 Bett)' }]);
  });
  it('Essen: Plan, Gericht, Abfrage', () => {
    expect(only(s => { (s.settings.menu as any)['2026-03-21'].abend.normal = 'Soup'; (s.settings.mealPlan as any)['2026-03-22'] = []; s.polls[0].slots[0].deadline_ms = at('2026-03-19', '18:00'); }, 'Essen')).toEqual([
      { what: 'Essensplan, 3. Tag', a: 'Mittagessen', b: 'keine' },
      { what: 'Speiseplan, 2. Tag, Abendessen', a: 'Normal: Goulash', b: 'Normal: Soup' },
      { what: 'Rückfrage zum Essen „Pizza“: Mahlzeiten', a: '2. Tag Abendessen, Schluss 1. Tag, 18:00 Uhr', b: '2. Tag Abendessen, Schluss 1 Tag vorher, 18:00 Uhr' }]);
  });
  it('Räume & Tische: nur in A, nur in B, Hinweis; Reihenfolge zählt nicht', () => {
    expect(only(s => { s.rooms = [{ name: 'Attic', hint: '', sort: 0 }, { name: 'Hall', hint: 'quiet', sort: 1 }]; }, 'Räume & Tische')).toEqual([
      { what: 'Raum „Hall“: Hinweis', a: 'leer', b: 'quiet' }, { what: 'Raum „Cellar“', a: 'dabei', b: 'nicht dabei', kind: 'only', side: 'a' }, { what: 'Raum „Attic“', a: 'nicht dabei', b: 'dabei', kind: 'only', side: 'b' }]);
    expect(run(s => { s.rooms.reverse(); }).groups).toEqual([]);
  });
  it('Programm: Zeit und Raum', () => {
    expect(only(s => { s.programme![0].start_ms = at('2026-03-20', '17:00'); s.programme![0].room = 'Cellar'; }, 'Programm')).toEqual([
      { what: 'Programmpunkt „Welcome“: Zeit', a: '1. Tag, 18:00–19:00 Uhr', b: '1. Tag, 17:00–19:00 Uhr' }, { what: 'Programmpunkt „Welcome“: Raum', a: 'Hall', b: 'Cellar' }]);
  });
  it('Texte: vollständig und als lang markiert', () => {
    const long = 'Line one\n' + 'x'.repeat(300);
    expect(only(s => { s.reg!.infoText = long; }, 'Texte')).toEqual([{ what: 'Infotext', a: 'Bring games.', b: long, long: true }]);
  });
  it('12-Stunden-Format', () => {
    const b = base(); b.reg!.closesAt = '2026-03-06 18:00';
    expect(compareSnapshots(base(), b, 'en', true).groups[0].rows[0].b.replace(/\u00A0/g, ' ')).toBe('14 days before, 6:00 PM');
  });
  it('Englisch ohne deutsche Reste', () => {
    const b = base();
    b.lastDay = '2026-03-21'; b.tz = 'Europe/London';
    b.settings = { modules: { chat: false }, theme: '#112233', logoUrl: 'https://example.org/l.png', faviconUrl: 'https://example.org/f.png', nameMode: 'nick', boardClosed: true, mealCount: 'days', selfCater: true,
      mealModes: { '2026-03-20': { abend: 'bestellen' }, '2026-03-21': { mittag: 'selbst' } }, mealNotes: { '2026-03-20': { abend: 'Ask early' } }, tableFields: { spot: true, extra: { on: true, label: 'Nr', required: true } },
      signupOnlyDuring: false, quickPicks: { builtins: { quiz: false }, custom: [{ id: 'abcdef', title: 'Go', icon: '🎲', durationMin: 60, maxPlayers: 2, description: 'Board', hostPlays: true }] } };
    b.reg = { opensAt: '', access: 'phase', publicFrom: '2026-03-01 10:00', remindDays: [], admission: 'auto', dayGuests: false, overnight: false, minors: false, maxDayGuests: 5, nightPlaces: 7, maxWaitlist: 0,
      genderDiverse: true, askGender: false, askSmoker: false, privacyOff: true, roomChoice: false, roommateWish: false, priceByType: false, salesTax: 7.5, freeCancelUntil: '2026-03-02 00:00', payWay: 'Cash', refName: true,
      payHolder: 'A', payIban: 'B', payBic: 'C', payAddress: 'D', paySort: 'E', payRouting: 'F', payAccount: 'G', payTransfer: false, payPaypal: true, paypalTo: 'p', payWero: true, weroTo: 'w', weroLink: 'l', payByCard: true, cardLink: 'c', payOther: true,
      otherWays: [{ name: 'Cash', info: 'Box' }], wayDiscounts: { card: { kind: 'percent', amount: 250 }, transfer: { kind: 'fixed', amount: 100 } }, withdraw: 'off', withdrawText: 'W', cancelNote: 'N', paymentText: 'P', privacyText: 'Q', infoText: '',
      meals: { offered: true, overnight: 'optional', dayGuests: 'required', veg: true, vegan: true },
      travel: { status: 'ja', answers: { stay: true, transport: false }, noAdvance: true, organiser: 'O', insurerName: 'I', insurerAddress: 'J', insurerPhone: 'K', insurerEmail: 'L', certificate: 'M', contact: 'N', minPeople: 4, mobility: 'R', entry: 'S' } };
    b.rooms = []; b.spots = [{ name: '1', hint: 'h', room: 'Attic', x: 0.5, y: 0.5 }]; b.types = []; b.polls.push({ title: 'Lunch', signup: 1, active: 1, note: 'n', slots: [], edit_until_ms: at('2026-03-20', '10:00') }); b.programme = [];
    const r = compareSnapshots(base(), b, 'en');
    expect(r.groups.map(g => g.title)).toEqual(['General', 'Modules', 'Registration', 'Prices & payment', 'Overnight stay & rooms', 'Food', 'Rooms & tables', 'Programme', 'Texts']);
    for (const g of r.groups) for (const x of g.rows) for (const s of [g.title, x.what, x.a, x.b]) expect(s, g.title + ' | ' + x.what + ' | ' + s).not.toMatch(GERMAN);
  });
});

describe('Route POST admin/vorlagen/vergleich', () => {
  const call = async (path: string, body?: unknown, token?: string, lang?: string) => {
    const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.246', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(lang ? { cookie: 'cv_lang=' + lang } : {}) };
    const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, data: (await r.json()) as any };
  };
  it('nur Admins, Fehler verständlich, keine Personendaten', async () => {
    const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Testverein', password: 'geheim-genug-123',
      con: { name: 'Eins', slug: 'eins', firstDay: '2027-03-19', lastDay: '2027-03-21', startTime: '10:00', endTime: '22:00' } })).data.token;
    expect((await call('cons', { name: 'Zwei', slug: 'zwei', firstDay: '2027-10-01', lastDay: '2027-10-02', startTime: '10:00', endTime: '22:00', status: 'draft' }, admin)).status).toBe(201);
    const id = (await (env as any).DB.prepare("SELECT id FROM cons WHERE slug = 'eins'").first()).id, now = Date.now();
    await (env as any).DB.prepare(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, amount, consent_ms, created_ms, updated_ms, status_ms) VALUES ('g1', ?, 1, 'geheim@example.org', 'h', 'confirmed', 0, ?, ?, ?, ?)`).bind(id, now, now, now, now).run();
    await (env as any).DB.prepare("INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, stay) VALUES ('p1', 'g1', ?, 0, 'Gerda', 'Geheim', 'day')").bind(id).run();
    const tpl = (await call('c/eins/orga/vorlage', { name: 'Stand März' }, admin)).data.id;
    const path = 'admin/vorlagen/vergleich';
    expect((await call(path, { a: 'eins', b: 'zwei' })).status).toBe(401);
    const key = (await call('c/eins/orga/keys', { label: 'Theke' }, admin)).data.key;
    const orga = (await call('c/eins/orga/login', { key })).data.token;
    expect((await call(path, { a: 'eins', b: 'zwei' }, orga)).status).toBe(401);
    expect((await call(path, { a: 'eins', b: 'gibtsnicht' }, admin)).status).toBe(404);
    expect((await call(path, { a: 'tpl:00000000-0000-0000-0000-000000000000', b: 'zwei' }, admin)).status).toBe(404);
    expect((await call(path, { a: 'eins' }, admin)).status).toBe(400);
    const twice = await call(path, { a: 'eins', b: 'eins' }, admin);
    expect(twice.status).toBe(400);
    expect(twice.data.error).toContain('Zweimal dasselbe');
    const res = await call(path, { a: 'tpl:' + tpl, b: 'zwei' }, admin);
    expect(res.status).toBe(200);
    expect(res.data.a).toEqual({ name: 'Stand März', firstDay: '2027-03-19', lastDay: '2027-03-21' });
    expect(res.data.b.name).toBe('Zwei');
    expect(res.data.groups[0]).toEqual({ key: 'Allgemeines', title: 'Allgemeines', rows: [{ what: 'Dauer', a: '3 Tage', b: '2 Tage' }] });
    for (const bad of ['Gerda', 'Geheim', 'geheim@example.org']) expect(JSON.stringify(res.data)).not.toContain(bad);
    expect((await call(path, { a: 'eins', b: 'tpl:' + tpl }, admin)).data.groups).toEqual([]);
    expect((await call(path, { a: 'eins', b: 'zwei' }, admin, 'en')).data.groups[0]).toEqual({ key: 'Allgemeines', title: 'General', rows: [{ what: 'Duration', a: '3 days', b: '2 days' }] });
  });
});
