import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, day, gast } from './hilfen-anmeldung';

/* Eingaben dürfen nie Teil eines Datenbankbefehls werden. Zwei Wächter: der Quelltext (nichts aus der Anfrage in ${…}) und die Probe mit Schadtexten. */
const QUELLEN = (import.meta as any).glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

it('Quelltext: In Datenbankbefehle wird nichts eingesetzt, was aus der Anfrage kommt', () => {
  const schlimm: string[] = []; let befehle = 0;
  for (const [f, s] of Object.entries(QUELLEN)) for (const m of s.matchAll(/`((?:[^`\\]|\\.)*?)`/gs)) {
    if (!/\b(SELECT|INSERT|UPDATE|DELETE|WHERE|VALUES)\b/.test(m[1])) continue;
    befehle++;
    for (const x of m[1].matchAll(/\$\{([^{}]*)\}/g)) if (/\b(req|request|url|searchParams|params|body|input|headers|cookie)\b|\bb\.\w|\bawait readBody/.test(x[1])) schlimm.push(f + ': ' + x[1]);
  }
  expect(befehle).toBeGreaterThan(200);
  expect(schlimm).toEqual([]);
});

it('Schadtexte in Feldern, Adressen und Suchen bleiben Text; keine Tabelle leidet', async () => {
  const T = { token: await con() }, db = DB() as any;
  const BOESE = ["x'); DROP TABLE people;--", "' OR '1'='1", '" OR 1=1 --', "Robert'; UPDATE admins SET password_hash='x';--", "%' UNION SELECT token_hash FROM sessions--", '<img src=x onerror=alert(1)>'];
  const stand = async () => { const t = (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf%' ORDER BY name").all()).results.map((x: any) => x.name); return t; };
  const tabellen = await stand(), admins = JSON.stringify((await db.prepare('SELECT * FROM admins').all()).results.map((a: any) => a.password_hash ?? a.pass_hash ?? a.id));
  // Anmeldung: wörtlich gespeichert oder mit Meldung abgelehnt, nie ein Serverfehler
  let n = 0;
  for (const [i, t] of BOESE.entries()) {
    const r = await anmelden('b' + i + '@example.invalid', [{ ...gast('Bö'), lastName: t.slice(0, 40), nickname: t.slice(0, 8), allergies: t, note: t }] as never);
    expect([t, r.status < 500]).toEqual([t, true]); if (r.status === 201) n++; else console.log('ABGELEHNT', r.status, JSON.stringify(r.data));
  }
  expect(n).toBeGreaterThan(0);
  expect((await db.prepare('SELECT last_name FROM registrants').all()).results.every((x: any) => BOESE.some(b => b.slice(0, 40).startsWith(x.last_name.trim()) || x.last_name === b.slice(0, 40)))).toBe(true);
  // Verwaltung und Pinnwand
  for (const t of BOESE) for (const [p, b] of [['orga/messages', { text: t }], ['orga/rooms', { rooms: [{ name: t.slice(0, 40), hint: t }] }], ['orga/tische', { spots: [{ name: t.slice(0, 30), hint: t }] }], ['orga/people/create', { firstName: t.slice(0, 30), lastName: 'B' }],
    ['orga/programm', { title: t, day: day(30), from: '15:00', to: '16:00', room: t.slice(0, 40), note: t }], ['orga/textbausteine', { kind: 'rundmail', name: t.slice(0, 40), subject: t, body: t }], ['orga/keys', { label: t.slice(0, 40) }],
    ['orga/kueche/links', { names: false, label: t.slice(0, 40) }], ['orga/kueche/links/delete', { id: t }], ['orga/keys/delete', { id: t }], ['orga/login', { key: t }], ['konto/login', { username: t, password: t }], ['anmeldung/link', { email: t }],
    ['orga/anmeldung/entscheiden', { ids: [t], decision: t }], ['orga/anmeldung/warteliste', { id: t, before: t }], ['orga/schnellauswahl', { items: [{ name: t }] }], ['orga/settings', { name: t, subtitle: t, place: t }]] as [string, object][]) {
    const r = await call(C + p, b, T); expect([p, t, r.status < 500]).toEqual([p, t, true]);
  }
  const geheim = [...(await db.prepare('SELECT token_hash FROM sessions').all()).results.map((x: any) => x.token_hash), ...(await db.prepare('SELECT key_hash FROM kitchen_keys').all()).results.map((x: any) => x.key_hash)];
  expect(geheim.length).toBeGreaterThan(5);
  for (const t of BOESE) { const q = encodeURIComponent(t);
    for (const p of [C + 'orga/anmeldung/liste?q=' + q, C + 'orga/people?q=' + q, C + 'plan/' + q, C + 'tables/' + q + '/chat', C + 'raumplan/' + q, 'c/' + q + '/board', 'admin/protokoll?slug=' + q + '&area=' + q + '&q=' + q + '&before=' + q, 'admin/konten?q=' + q, 'admin/guv?von=' + q + '&bis=' + q, 'admin/euer?von=' + q + '&bis=' + q]) {
      const r = await call(p, undefined, T); expect([p, r.status < 500]).toEqual([p, true]);
      if (r.status === 200) for (const g of geheim) expect(JSON.stringify(r.data)).not.toContain(g);
    }
    // Kopfzeilen mit Zugängen
    for (const h of ['authorization', 'x-person', 'x-account', 'x-reg', 'x-invite', 'x-kueche', 'x-cv-orga', 'x-viewer']) for (const p of ['board', 'me', 'anmeldung/meine', 'kueche', 'orga/people']) {
      const r = await call(C + p, undefined, { headers: { [h]: (h === 'authorization' ? 'Bearer ' : '') + t.replace(/[^\x20-\x7e]/g, '') } });
      expect([h, p, r.status < 500]).toEqual([h, p, true]); if (p !== 'board') expect(r.status).toBeGreaterThanOrEqual(400);
    }
  }
  expect(await stand()).toEqual(tabellen);
  expect(JSON.stringify((await db.prepare('SELECT * FROM admins').all()).results.map((a: any) => a.password_hash ?? a.pass_hash ?? a.id))).toBe(admins);
  const texte = (await db.prepare('SELECT text FROM messages').all()).results.map((x: any) => x.text).sort();
  expect(texte).toEqual([...BOESE].sort()); // Wort für Wort
}, 60000);
