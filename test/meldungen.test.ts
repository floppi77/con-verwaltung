import { beforeAll, expect, it } from 'vitest';
import { DB, call, con, day } from './hilfen-anmeldung';
// Beiträge melden (Art. 14, 16, 17 DSA) und Datenschutz-Beschwerden: Wer darf was melden, wer entscheidet, was bleibt gespeichert?
const C = 'c/qa-con/', T = 'c/tisch-con/';
let admin = '', orga = '', host = '', a = '', b = '', tid = '', chatId = '';
const melden = (body: Record<string, unknown>, person?: string, slug = T) => call(slug + 'melden', { sure: true, reason: 'beleidigung', ...body }, { person });
const offen = async (token = admin) => (await call(T + 'orga/meldungen', undefined, { token })).data;

beforeAll(async () => {
  admin = await con();
  await call('cons', { name: 'Tisch', slug: 'tisch-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' }, { token: admin });
  await call('cons/status', { slug: 'tisch-con', status: 'active' }, { token: admin });
  await call(T + 'orga/module', { modules: { flohmarkt: true, spiele: true } }, { token: admin });
  const key = (await call(T + 'orga/keys', { label: 'Theke' }, { token: admin })).data.key; orga = (await call(T + 'orga/login', { key })).data.token;
  const id = async (n: string, pin: string) => (await call(T + 'identify', { name: n, pin })).data.token;
  host = await id('Hanna', '4826'); a = await id('Anton', '5937'); b = await id('Berta', '6152');
  tid = (await call(T + 'tables', { day: day(1), clock: '14:00', game: 'Azul', room: 'Saal', maxPlayers: 3, hostPlays: true }, { person: host })).data.id;
  await call(T + 'tables/' + tid + '/join', {}, { person: a });
  await call(T + 'tables/' + tid + '/chat', { text: 'Du bist ein <b>Depp</b>' }, { person: a });
  chatId = (await call(T + 'tables/' + tid + '/chat', undefined, { person: host })).data.messages[0].id;
});

it('Chat-Nachricht: nur Beteiligte melden; der Server hält den Wortlaut selbst fest', async () => {
  expect(chatId).toBeTruthy();
  expect((await melden({ kind: 'chat', targetId: chatId })).status).toBe(401);                 // ohne Person
  expect((await melden({ kind: 'chat', targetId: chatId }, b)).status).toBe(404);              // nicht am Tisch: verrät nichts
  expect((await melden({ kind: 'chat', targetId: chatId }, a)).status).toBe(400);              // eigene Nachricht
  const r = await melden({ kind: 'chat', targetId: chatId, excerpt: 'gefälscht', text: 'Das geht nicht' }, host);
  expect(r.status, JSON.stringify(r.data)).toBe(201); expect(r.data.ref).toMatch(/^[0-9A-F]{8}$/);
  const l = (await offen()).list;
  expect(l).toHaveLength(1);
  expect(l[0]).toMatchObject({ kind: 'chat', excerpt: 'Du bist ein <b>Depp</b>', place: 'Azul', author: 'Anton', reason: 'beleidigung', text: 'Das geht nicht', open: true });
});
it('Pflichtangaben: Grund, Bestätigung, Beschreibung, gültige Adresse', async () => {
  for (const [body, text] of [[{ kind: 'table', targetId: tid, reason: '' }, 'Grund'], [{ kind: 'table', targetId: tid, sure: false }, 'bestätigen'], [{ kind: 'table', targetId: tid, reason: 'sonst' }, 'beschreiben'],
    [{ kind: 'other' }, 'beschreiben'], [{ kind: 'table', targetId: tid, email: 'quatsch' }, 'gültige'], [{ kind: 'privacy', text: 'Hallo' }, 'E-Mail'], [{ kind: 'table', targetId: tid, reason: 'datenschutz' }, 'Grund'], [{ kind: 'egal' }, 'Ungültige']] as const) {
    const r = await melden(body); expect(r.status, JSON.stringify(body)).toBe(400); expect(r.data.error).toContain(text);
  }
  expect((await melden({ kind: 'table', targetId: 'gibt-es-nicht' })).status).toBe(404);
});
it('Entscheiden: Begründung ist Pflicht, Entfernen löscht genau diesen Beitrag, zweimal geht nicht', async () => {
  const id = (await offen()).list[0].id, go = (b: Record<string, unknown>, token = admin) => call(T + 'orga/meldungen', { id, ...b }, { token });
  expect((await call(T + 'orga/meldungen', { id, action: 'remove', statement: 'Verstoß gegen die Regeln' })).status).toBe(401);
  expect((await call(T + 'orga/meldungen', { id, action: 'remove', statement: 'Verstoß gegen die Regeln' }, { person: host })).status).toBe(401);
  expect((await go({ action: 'remove', statement: '' })).status).toBe(400);
  expect((await go({ action: 'answer', statement: 'Verstoß gegen die Regeln' })).status).toBe(400);
  await call(T + 'tables/' + tid + '/chat', { text: 'Sorry' }, { person: a });
  const r = await go({ action: 'remove', statement: 'Beleidigungen sind hier nicht erlaubt.' });
  expect(r.data).toMatchObject({ ok: true, needsTalk: true, authorName: 'Anton' });             // keine Adresse bekannt: persönlich sagen
  expect((await call(T + 'tables/' + tid + '/chat', undefined, { person: host })).data.messages.map((m: any) => m.text)).toEqual(['Sorry']);
  expect((await go({ action: 'keep', statement: 'Doch nicht so schlimm' })).status).toBe(409);
  expect((await offen()).list[0]).toMatchObject({ open: false, decision: 'removed', statement: 'Beleidigungen sind hier nicht erlaubt.', by: 'Admin' });
});
it('gemeldeter Tisch wird entfernt wie „Partie löschen“; „bleibt“ ändert nichts', async () => {
  await melden({ kind: 'table', targetId: tid, reason: 'spam' });
  let id = (await offen()).list[0].id;
  await call(T + 'orga/meldungen', { id, action: 'keep', statement: 'Kein Verstoß erkennbar' }, { token: admin });
  expect((await call(T + 'board', undefined, { token: admin })).data.tables.some((t: any) => t.id === tid)).toBe(true);
  await melden({ kind: 'table', targetId: tid, reason: 'spam' });
  id = (await offen()).list[0].id;
  expect((await call(T + 'orga/meldungen', { id, action: 'remove', statement: 'Werbung ist nicht erlaubt' }, { token: admin })).status).toBe(200);
  expect((await call(T + 'board', undefined, { token: admin })).data.tables.some((t: any) => t.id === tid)).toBe(false);
});
it('Datenschutz-Beschwerde: ohne Login möglich, nur Admins sehen und beantworten sie', async () => {
  const r = await melden({ kind: 'privacy', text: 'Bitte löscht meine Daten', email: 'test@example.invalid' });
  expect(r.status, JSON.stringify(r.data)).toBe(201);
  const p = (await offen()).list.find((x: any) => x.kind === 'privacy');
  expect(p).toMatchObject({ email: 'test@example.invalid', text: 'Bitte löscht meine Daten', open: true });
  { expect(orga).toBeTruthy();
    expect((await offen(orga)).list.some((x: any) => x.kind === 'privacy')).toBe(false);
    expect((await call(T + 'orga/meldungen', { id: p.id, action: 'answer', statement: 'Wird erledigt' }, { token: orga })).status).toBe(404);
  }
  expect((await call(T + 'orga/meldungen', { id: p.id, action: 'remove', statement: 'Wird erledigt' }, { token: admin })).status).toBe(400);
  expect((await call(T + 'orga/meldungen', { id: p.id, action: 'answer', statement: 'Wird erledigt' }, { token: admin })).status).toBe(200);
});
it('Überblick meldet Offenes; fremde Con sieht nichts davon', async () => {
  await melden({ kind: 'other', text: 'Im Saal hängt etwas Verbotenes' });
  const u = (await call(T + 'orga/ueberblick', undefined, { token: admin })).data;
  expect(JSON.stringify(u.todo)).toContain('Ein gemeldeter Beitrag wartet auf eine Entscheidung.');
  expect((await call(C + 'orga/meldungen', undefined, { token: admin })).data.list).toEqual([]);
  const id = (await offen()).list.find((x: any) => x.open).id;
  expect((await call(C + 'orga/meldungen', { id, action: 'answer', statement: 'falsche Con' }, { token: admin })).status).toBe(404);
});
it('Regeln: nur Admins ändern, alle lesen; Text bleibt Text', async () => {
  const text = '**Regeln**\nSeid nett <script>alert(1)</script>';
  expect((await call(T + 'orga/regeln', { text, contact: 'orga@example.invalid' })).status).toBe(401);
  expect((await call(T + 'orga/regeln', { text, contact: '' }, { token: orga })).status).toBe(403);
  expect((await call(T + 'orga/regeln', { text, contact: 'orga@example.invalid' }, { token: admin })).status).toBe(200);
  expect((await call(T + 'regeln')).data).toEqual({ text, contact: 'orga@example.invalid' });
  expect((await call(T + 'orga/regeln', { text: 'x'.repeat(4001), contact: '' }, { token: admin })).status).toBe(400);
  expect((await call(T + 'module', undefined, { token: admin })).status).not.toBe(500); // übrige Einstellungen sind noch lesbar
});
it('zu viele Meldungen von einem Anschluss werden gebremst', async () => {
  let last = 0;
  for (let i = 0; i < 12; i++) last = (await call(T + 'melden', { kind: 'other', reason: 'spam', text: 'Nr. ' + i, sure: true }, { ip: '198.51.100.7' })).status;
  expect(last).toBe(429);
  expect((await DB().prepare("SELECT COUNT(*) AS n FROM reports WHERE text LIKE 'Nr. %'").first()).n).toBe(10);
});
it('Intime Bilder: eigener Grund, Frist von 48 Stunden, steht oben und im Überblick; die Regelvorlage nennt sie in Großbritannien und den USA', async () => {
  const r = await call(T + 'melden', { kind: 'other', reason: 'intim', text: 'Bild an Tisch 4', email: 'ich@example.org', sure: true }, { ip: '198.51.100.77' }); expect(r.status, JSON.stringify(r.data)).toBe(201);
  const list = (await offen(orga)).list as any[], x = list[0]; expect(x).toMatchObject({ reason: 'intim', open: true, dueMs: null }); expect(x.removeByMs - x.atMs).toBe(48 * 36e5);
  expect(list.filter(y => y.reason !== 'intim').every(y => y.removeByMs === null)).toBe(true);
  expect(JSON.stringify((await call(T + 'orga/ueberblick', undefined, { token: orga })).data)).toMatch(/intimen Bildern ohne Zustimmung/);
  // @ts-ignore – Browser-Modul ohne Typen
  const { rulesTemplate, RULES_DE, RULES_EN } = await import('../public/regeln-vorlage.js');
  expect(rulesTemplate('de', 'DE')).toBe(RULES_DE); expect(rulesTemplate('en', 'AT')).toBe(RULES_EN);
  for (const l of ['de', 'en']) for (const c of ['GB', 'US']) { const t = rulesTemplate(l, c); expect(t).toMatch(/48/); expect(t.length).toBeLessThan(4000); expect(/Terror|terror/.test(t)).toBe(c === 'GB'); expect(t).toMatch(l === 'en' ? /\*\*What can happen\*\*/ : /\*\*Was passieren kann\*\*/); }
});

it('Löschen: private Nachrichten nehmen ihre Meldungen mit, offene Datenschutz-Beschwerden bleiben bis zur Antwort', async () => {
  await melden({ kind: 'privacy', text: 'Noch offen', email: 'test@example.invalid' });
  const n = async (w: string) => (await DB().prepare('SELECT COUNT(*) AS n FROM reports WHERE ' + w).first()).n;
  expect(await n("kind = 'chat'")).toBe(1);
  await DB().prepare("UPDATE cons SET first_day = ?, last_day = ? WHERE slug = 'tisch-con'").bind(day(-12), day(-10)).run();
  const p1 = await call(T + 'orga/datenschutz/nachrichten', { confirm: 'LÖSCHEN' }, { token: admin }); expect(p1.status, JSON.stringify(p1.data)).toBe(200); expect(await n("kind = 'chat'")).toBe(0); expect(await n("kind = 'privacy' AND status = 'open'")).toBe(1);
  const p2 = await call(T + 'orga/datenschutz/pinnwand', { confirm: 'LÖSCHEN' }, { token: admin }); expect(p2.status, JSON.stringify(p2.data)).toBe(200);
  expect(await n("kind != 'privacy' AND con_id = (SELECT id FROM cons WHERE slug = 'tisch-con')")).toBe(0); expect(await n("kind = 'privacy' AND status = 'open'")).toBe(1);
});
