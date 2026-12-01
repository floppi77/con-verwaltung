// Lasttest (nur lokal!): 200 Geräte mit Live-Verbindung, Ansturm auf knappe Plätze.
// Aufruf: node tools/lasttest.mjs http://127.0.0.1:8787 <admin-passwort>
const BASE = process.argv[2] || 'http://127.0.0.1:8787', PW = process.argv[3];
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(BASE)) { console.error('Nur gegen eine lokale Instanz!'); process.exit(1); }
const N = 200, TABLES = 20, SEATS = 4;
const j = async (path, body, h = {}) => {
  const r = await fetch(BASE + '/api/' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250), ...h }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const day = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const t0 = Date.now(), ms = () => (Date.now() - t0) + ' ms';

const admin = (await j('admin/login', { password: PW })).data.token;
const slug = 'last-' + Date.now().toString(36);
await j('cons', { name: 'Lasttest', slug, firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00', status: 'active' }, { authorization: 'Bearer ' + admin });
const C = 'c/' + slug + '/';
console.log('Con', slug, ms());

// 200 Personen (je eigenes „Gerät“)
const people = [];
for (let i = 0; i < N; i += 20) people.push(...await Promise.all(Array.from({ length: Math.min(20, N - i) }, (_, k) =>
  j(C + 'identify', { name: 'Gast ' + (i + k), pin: String(4826 + i + k).slice(-4).replace(/^(\d)\1\1\1$/, '4826') }).then(r => r.data.token))));
console.log('Personen', people.filter(Boolean).length, ms());

// 200 Live-Verbindungen
let pushes = 0, maxBoard = 0;
const sockets = await Promise.all(people.map(() => new Promise(res => {
  const ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/api/' + C + 'live');
  ws.onmessage = e => { if (String(e.data).includes('"board"')) { pushes++; maxBoard = Math.max(maxBoard, String(e.data).length); } };
  ws.onopen = () => res(ws); ws.onerror = () => res(null);
})));
console.log('Live-Verbindungen offen', sockets.filter(Boolean).length, ms());

// 20 Tische mit je 4 Plätzen (Gastgeber spielt mit)
const tables = [];
for (let t = 0; t < TABLES; t++) tables.push((await j(C + 'tables', { day: day(1), clock: String(10 + (t % 12)).padStart(2, '0') + ':00', game: 'Spiel ' + t, room: 'Saal', maxPlayers: SEATS, hostPlays: true }, { 'x-person': people[t] })).data.id);
console.log('Tische', tables.filter(Boolean).length, ms());

// Ansturm: alle übrigen 180 Personen gleichzeitig auf zufällige Tische (Mitspielen, sonst Warteliste)
const before = pushes, tStart = Date.now();
const results = await Promise.all(people.slice(TABLES).map((tok, i) => {
  const tid = tables[i % TABLES];
  return j(C + 'tables/' + tid + '/join', {}, { 'x-person': tok }).then(r => r.status === 200 ? 'dabei' : r.data.full ? j(C + 'tables/' + tid + '/wait', {}, { 'x-person': tok }).then(w => w.status === 200 ? 'warteliste' : 'fehler:' + w.status) : 'fehler:' + r.status);
}));
const took = Date.now() - tStart;
const count = results.reduce((m, r) => (m[r] = (m[r] || 0) + 1, m), {});
console.log('Ansturm', JSON.stringify(count), took + ' ms für ' + results.length + ' Anmeldungen');

await new Promise(r => setTimeout(r, 1500));
const board = (await j(C + 'board')).data;
const over = board.tables.filter(t => t.players.length > t.maxPlayers).length;
const seated = board.tables.reduce((n, t) => n + t.players.length, 0), waiting = board.tables.reduce((n, t) => n + t.waitlist.length, 0);
console.log('Ergebnis: Plätze belegt', seated, '(max', TABLES * SEATS + ')', '· Warteliste', waiting, '· überbuchte Tische', over);
console.log('Live-Pushes empfangen', pushes - before, 'seit Ansturm · größte Pinnwand', Math.round(maxBoard / 1024) + ' KB');

// Nachrücken: 20 Leute melden sich ab → Warteliste rückt nach
const leavers = board.tables.map(t => people[people.findIndex((_, k) => false)] && null);
let moved = 0;
for (const t of board.tables) {
  const p = t.players.find(x => x.name !== t.host.name); if (!p || !t.waitlist.length) continue;
  const idx = Number(p.name.replace('Gast ', ''));
  const r = await j(C + 'tables/' + t.id + '/leave', {}, { 'x-person': people[idx] });
  moved += (r.data.promoted || []).length;
}
console.log('Nachgerückt', moved, ms());
const b2 = (await j(C + 'board')).data;
console.log('Danach überbuchte Tische', b2.tables.filter(t => t.players.length > t.maxPlayers).length);

sockets.forEach(s => s && s.close());
await j('cons/delete', { slug, confirm: slug }, { authorization: 'Bearer ' + admin });
console.log('Testcon gelöscht. Gesamtdauer', ms());
process.exit(over ? 1 : 0);
