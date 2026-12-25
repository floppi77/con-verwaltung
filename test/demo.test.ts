import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { apiRouteKeys } from '../src/api';
import { conRouteKeys } from '../src/conapi';
import { MODULES } from '../src/modules';
import { DEMO_API_ALLOWED, DEMO_API_BLOCKED, DEMO_CON_BLOCKED, demo } from '../src/demo/demo';
import { DEMO_NO_MAIL_MSG, restoreThemeAfterDemo } from '../src/demo/demo-basis';
import { DEMO_ORGA_KEY } from '../src/demo/daten';

const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.91' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json().catch(() => ({}))) as any };
};
const DB = () => (env as any).DB as D1Database;
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Demo: jede Adresse der Instanz ist eingeordnet (erlaubt oder gesperrt), keine doppelt', () => {
  const keys = [...apiRouteKeys(), ...MODULES.flatMap(m => Object.keys(m.api || {}))];
  const missing = keys.filter(k => !DEMO_API_ALLOWED.has(k) && !DEMO_API_BLOCKED.has(k));
  expect(missing).toEqual([]);
  expect([...DEMO_API_ALLOWED].filter(k => DEMO_API_BLOCKED.has(k))).toEqual([]);
  expect([...DEMO_API_ALLOWED, ...DEMO_API_BLOCKED].filter(k => !keys.includes(k))).toEqual([]); // keine veralteten Einträge
  const con = conRouteKeys();
  expect([...DEMO_CON_BLOCKED].filter(k => !con.includes(k))).toEqual([]);
});

it('Demo-Modus aus: nichts davon aktiv', async () => {
  expect((await call('demo')).status).toBe(404);
  expect((await call('demo/login', {})).status).toBe(404);
  expect((await call('status')).data.demo).toBeUndefined();
});

it('Demo-Modus: Besucher-Admin, Sperren, Postausgang, Demo-Daten und Zurücksetzen', async () => {
  const E = env as any, saved = E.DEMO_MODE;
  E.DEMO_MODE = '1';
  try {
    // Echter Admin richtet ein (der Besucher-Admin darf das nie)
    const owner = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Demo', password: 'geheim-genug-123',
      con: { name: 'Alte Con', slug: 'alte-con', firstDay: day(1), lastDay: day(2), startTime: '10:00', endTime: '18:00' } })).data.token;
    expect(owner).toBeTruthy();
    expect((await call('status')).data.demo).toBe(true);
    expect((await call('demo')).data).toMatchObject({ demo: true, seeded: null });

    // Besucher: Admin ohne Passwort
    const d = await call('demo/login', {});
    expect(d.status).toBe(200);
    const vis = d.data.token;
    expect((await call('admin/me', undefined, vis)).data).toMatchObject({ admin: true, demo: true, owner: false });
    // Anmelden ohne Benutzername geht weiter (nur ein echter Admin), der Besucher-Admin taucht in der Admin-Liste nicht auf
    expect((await call('admin/login', { password: 'geheim-genug-123' })).status).toBe(200);
    expect((await call('admin/login', { username: 'demo-besuch', password: 'demo-ohne-passwort' })).status).toBe(403);
    expect((await call('admin/admins', undefined, owner)).data.admins.map((a: any) => a.username)).not.toContain('demo-besuch');

    // Ein vor dem Demomodus aktivierter Turbo lässt sich nur noch ausschalten.
    const path = 'admin/leistung';
    await DB().prepare("INSERT INTO settings (key, value) VALUES ('turbo_until', '-1')").run();
    expect((await call(path, { hours: 0 }, vis)).status).toBe(403);
    expect((await call(path, { hours: 1 }, owner)).status).toBe(403);
    expect((await call(path, undefined, owner)).data.unlimited).toBe(true);
    expect((await call(path, { hours: 0 }, owner)).status).toBe(200);
    for (const token of [owner, vis]) for (const hours of [1, 24, 336, 'unlimited']) {
      expect((await call(path, { hours }, token)).status).toBe(403);
    }
    expect((await call(path, undefined, owner)).data).toMatchObject({ unlimited: false, until: 0 });

    // Gesperrt für Besucher, erlaubt für den echten Admin
    const blockedCalls: [string, unknown][] = [['cons/delete', { slug: 'alte-con' }], ['cons/status', { slug: 'alte-con', status: 'archived' }], ['admin/name', { instanceName: 'Kaputt' }],
      ['admin/password', { current: 'x', password: 'neues-passwort-42' }], ['admin/admins/add', { username: 'boese' }], ['admin/mail', { kind: 'smtp' }], ['admin/protokoll/einstellungen', { days: 1 }]];
    for (const [p, b] of blockedCalls) {
      const r = await call(p, b, vis);
      expect(r.status, p).toBe(403);
      expect(r.data.error, p).toMatch(/Demo/);
    }
    // Notfall-Zugang mit Einrichtungscode bleibt möglich (falscher Code → eigene Antwort, nicht die Demo-Sperre)
    const rs = await call('admin/reset', { setupCode: 'falsch-falsch-falsch', password: 'neues-passwort-42' });
    expect(rs.data.error || '').not.toMatch(/Demo/);
    // Nichts wird automatisch archiviert, auch wenn das Datum in der Vergangenheit liegt
    await DB().prepare("UPDATE cons SET first_day = '2020-01-01', last_day = '2020-01-02' WHERE slug = 'alte-con'").run();
    await call('cons');
    expect((await DB().prepare("SELECT status FROM cons WHERE slug = 'alte-con'").first<{ status: string }>())!.status).toBe('active');
    expect((await call('c/alte-con/orga/keys', { label: 'x' }, vis)).status).toBe(403);
    expect((await call('c/alte-con/orga/module', { modules: { pinnwand: false } }, vis)).status).toBe(403);
    // Erlaubt: Cons anlegen, Einstellungen ausprobieren
    expect((await call('cons', { name: 'Testcon', slug: 'test-demo', firstDay: day(3), lastDay: day(4), startTime: '10:00', endTime: '18:00' }, vis)).status).toBe(201);
    expect((await call('c/test-demo/orga/rooms', { rooms: [{ name: 'Saal' }] }, vis)).status).toBe(200);
    expect((await call('admin/name', { instanceName: 'Demo-Instanz' }, owner)).status).toBe(200);
    // Zurücksetzen nur durch den echten Admin
    expect((await call('demo/zuruecksetzen', {}, vis)).status).toBe(403);

    // Farbschema der Startseite: Besucher dürfen es ausprobieren, Name/Währung/Sprache/Zeitformat/Impressum nur ansehen
    const kept = async () => (await DB().prepare("SELECT value FROM settings WHERE key = 'demo_theme_before'").first<{ value: string }>())?.value;
    expect((await call('admin/theme', { theme: 'hafen' }, owner)).status).toBe(200);
    expect(await kept()).toBeUndefined();
    expect((await call('admin/theme', { theme: 'quatsch' }, vis)).status).toBe(400);
    expect(await kept()).toBeUndefined();
    for (const theme of ['himmel-minze', '#aa3366', null]) expect((await call('admin/theme', { theme }, vis)).status).toBe(200);
    expect(await kept()).toBe('"hafen"'); // die erste Wahl des echten Admins, nicht die der Besucher dazwischen
    for (const [p, b] of [['admin/currency', { currency: 'USD' }], ['admin/sprache', { lang: 'en' }], ['admin/zeitformat', { timeFormat: '12h' }], ['admin/impressum', { text: 'x' }]] as [string, unknown][])
      expect((await call(p, b, vis)).status, p).toBe(403);
    expect((await call('admin/impressum', undefined, vis)).data).toMatchObject({ text: expect.stringMatching(/erfunden/), contact: 'kontakt@example.org' });

    // Mail: nie verschickt, sondern im Postausgang
    expect((await call('admin/mail/test', { to: 'jemand@example.com' }, vis)).status).toBe(200);
    const box = (await call('demo/postausgang', undefined, vis)).data.mails;
    expect(box[0]).toMatchObject({ to: 'jemand@example.com', subject: expect.stringMatching(/Test/) });
    expect((await call('demo/postausgang')).status).toBe(401);

    // Demo-Daten anlegen (echter Admin): alte Cons weg, Demo-Con läuft gerade, Admins und Einstellungen bleiben
    const adminsBefore = (await DB().prepare('SELECT COUNT(*) AS n FROM admins').first<{ n: number }>())!.n;
    const z = await call('demo/zuruecksetzen', {}, owner);
    expect(z.status).toBe(200);
    // Farben des echten Admins sind wieder da – auch „Automatisch“, wenn er nichts gewählt hatte
    expect((await call('status')).data).toMatchObject({ theme: 'hafen', auto: false });
    expect(await kept()).toBeUndefined();
    await call('admin/theme', { theme: null }, owner); await call('admin/theme', { theme: 'petrol' }, vis);
    expect(await kept()).toBe('null');
    await DB().batch(restoreThemeAfterDemo(E));
    expect((await call('status')).data.auto).toBe(true);
    // Wählt der echte Admin selbst, gilt das und nichts Älteres kommt zurück
    await call('admin/theme', { theme: 'himmel-minze' }, vis); await call('admin/theme', { theme: 'herbstlaub' }, owner);
    await DB().batch(restoreThemeAfterDemo(E));
    expect((await call('status')).data.theme).toBe('herbstlaub');
    const cons = (await call('cons', undefined, owner)).data.cons.map((c: any) => c.slug).sort();
    expect(cons).toEqual(['demo', 'demo-sommer', 'demo-spieletag', 'demo-vor-zwei-jahren', 'demo-vorjahr']);
    // eine gesicherte Con-Vorlage aus der Demo-Con (Vorlagen von Besuchern räumt der Reset weg)
    expect((await call('admin/vorlagen', undefined, owner)).data.templates.map((t: any) => t.name)).toEqual(['Demo-Con (Vorlage)']);
    // laufende Demo-Con (Stand jetzt) und zwei frühere Cons (im Archiv, Daten gelöscht) für den Vergleich
    expect((await call('admin/kennzahlen', undefined, owner)).data.stats).toMatchObject([{ conName: 'Demo-Con', deleted: false },
      { conName: 'Demo-Con (Vorjahr)', deleted: false, regs: { persons: 23 } }, { conName: 'Demo-Con (vor zwei Jahren)', deleted: false, regs: { persons: 19 } }]);
    expect((await DB().prepare('SELECT COUNT(*) AS n FROM admins').first<{ n: number }>())!.n).toBe(adminsBefore);
    expect((await call('status')).data.instanceName).toBe('Demo-Instanz');
    // Postausgang nach dem Zurücksetzen: nur die Beispiel-Mail der Demo-Daten
    expect((await DB().prepare('SELECT subject FROM demo_outbox').all()).results.map((r: any) => r.subject)).toEqual([expect.stringMatching(/^Zusage: Deine Anmeldung zur Demo-Con/)]);
    expect((await call('demo')).data).toMatchObject({ seeded: { day: day(0) }, conSlug: 'demo', orgaLink: '/c/demo?admin=' + DEMO_ORGA_KEY });

    // Pinnwand öffentlich, mit Tischen, Tischen in der Tischliste, Wünschen, Mitbringspielen
    const b = (await call('c/demo/board')).data;
    expect(b.infos.programm.map((p: any) => p.title)).toEqual(['Begrüßung', 'Kneipenquiz', 'Azul-Turnier', 'Werwolf-Nacht']);
    expect(b.con.firstDay <= day(0) && b.con.lastDay >= day(0), 'Tage ' + b.con.firstDay + ' ' + b.con.lastDay).toBe(true);
    expect(b.tables.length).toBeGreaterThan(15);
    expect(b.spots.length).toBe(11);
    // Saal als Raumskizze mit senkrechtem Spieleregal; Tische der Skizze gehören zu den Tischen der Pinnwand
    const saalId = b.rooms.find((r: any) => r.name === 'Saal').id;
    expect(b.rooms.find((r: any) => r.name === 'Saal').planSketch).toBe(1);
    const sk = JSON.parse((await DB().prepare('SELECT sketch FROM room_plans WHERE room_id = ?').bind(saalId).first<{ sketch: string }>())!.sketch);
    expect(sk.items.find((i: any) => i.label === 'Spieleregal')).toMatchObject({ t: 'box', vertical: true });
    expect(sk.items.filter((i: any) => i.t === 'table').map((i: any) => b.spots.find((s: any) => s.id === i.spot)?.name)).toEqual(['1', '2', 'Großer Tisch']);
    expect(sk.items.filter((i: any) => i.t === 'door').length + sk.items.filter((i: any) => i.t === 'window').length).toBe(4);
    // zeichnen ja, speichern nein (Demo-Sperre): Skizze lesen geht, speichern nicht
    expect((await call('c/demo/orga/raumplan/skizze?raum=' + saalId, undefined, vis)).data.sketch.room.w).toBe(12);
    const save = await call('c/demo/orga/raumplan/skizze', { raum: saalId, sketch: sk }, vis);
    expect(save.status).toBe(403); expect(save.data.error).toMatch(/Demo/);
    expect(b.tables.some((t: any) => t.spot), 'spot').toBe(true);
    expect(b.tables.some((t: any) => t.multiDay), 'dauer').toBe(true);
    const g = (await call('c/demo/games')).data;
    expect(JSON.stringify(g)).toMatch(/Brass: Lancashire/);
    // Orga-Link der Demo funktioniert
    expect((await call('c/demo/orga/login', { key: DEMO_ORGA_KEY })).status).toBe(200);
    // Verwaltung: Anmeldungen laden (Besucher-Admin), Zusage verschickt nur in den Postausgang
    const list = (await call('c/demo/orga/anmeldung/liste', undefined, vis)).data;
    expect(list.registrations.length).toBeGreaterThan(15);
    const pend = list.registrations.find((r: any) => r.status === 'pending');
    const dec = await call('c/demo/orga/anmeldung/entscheiden', { decision: 'zusage', ids: [pend.id], subject: 'Zusage: {Con}', body: 'Hallo {Vorname},\n\ndu bist dabei.\n\n{Zahlung}' }, vis);
    expect(dec.status).toBe(200);
    expect((await call('demo/postausgang', undefined, vis)).data.mails.some((m: any) => /Zusage: Demo-Con/.test(m.subject)), 'zusage-mail ' + JSON.stringify(dec.data)).toBe(true);
    // Wer sich anmeldet, erfährt an Ort und Stelle, dass keine Mail kommt – statt „kommt gleich ein Link“
    expect((await call('c/demo/anmeldung')).data).toMatchObject({ demo: true });
    for (const [p, b] of [['anmeldung/link', { email: 'niemand@example.org' }], ['einladung/link', { email: 'niemand@example.org' }], ['konto/vergessen', { username: 'niemand' }], ['pin-reset/request', { name: 'Niemand Hier' }]] as [string, unknown][])
      expect((await call('c/demo/' + p, b)).data.message, p).toBe(DEMO_NO_MAIL_MSG);

    // Nächtliches Zurücksetzen: nicht vor 4 Uhr, nicht zweimal am Tag
    const three = [{ name: 'Saal' }, { name: 'Kaminzimmer' }, { name: 'Wintergarten' }];
    const neu = await call('c/demo/orga/rooms', { rooms: [...three, { name: 'Nur heute' }] }, vis); expect(neu.status, JSON.stringify(neu.data)).toBe(200);
    await demo.scheduled!(E);
    expect((await call('c/demo/board')).data.rooms.map((r: any) => r.name)).toContain('Nur heute'); // heute schon angelegt → nichts
    await DB().prepare("UPDATE settings SET value = ? WHERE key = 'demo_seeded'").bind(JSON.stringify({ at: 0, day: '2000-01-01' })).run();
    const hour = Number(new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
    await demo.scheduled!(E);
    const rooms = (await call('c/demo/board')).data.rooms.map((r: any) => r.name);
    expect(rooms.includes('Nur heute')).toBe(hour < 4);
    // Besucher-Sitzung überlebt das Zurücksetzen
    expect((await call('admin/me', undefined, vis)).data.admin, 'sitzung').toBe(true);
  } finally { E.DEMO_MODE = saved; }
});

it('Demo-Symbole: Con-Symbol und Manifest nur im Demo-Modus mit Abzeichen', async () => {
  const get = (p: string) => (exports as any).default.fetch('https://example.com' + p);
  const plain = await (await get('/c/irgendwas/icon.svg?t=gruen')).text();
  expect(plain).not.toMatch(/f2b43c/);
  const E = env as any, saved = E.DEMO_MODE;
  E.DEMO_MODE = '1';
  try {
    const svg = await (await get('/c/irgendwas/icon.svg?t=gruen')).text();
    expect(svg).toMatch(/f2b43c/);
    expect(svg.endsWith('</svg>')).toBe(true);
    const man = await (await get('/c/irgendwas/manifest.webmanifest')).json() as any;
    expect(man.icons[0].src).toBe('/demo-icon-192.png');
  } finally { E.DEMO_MODE = saved; }
});
