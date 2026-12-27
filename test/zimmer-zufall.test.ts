import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { DB, con } from './hilfen-anmeldung';
import { roomProposal } from '../src/module/anmeldung/regadmin';

// Zufällige Cons (immer dieselben, fester Startwert) gegen die Regeln, die der Zimmervorschlag nie brechen darf:
// niemand doppelt oder vergessen, kein Zimmer überbelegt, getrennt Gewünschte nie zusammen, Kind und Aufsicht nie getrennt.
let seed = 7;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (n: number) => Math.floor(rnd() * n), pick = <T,>(a: T[]) => a[int(a.length)], chance = (p: number) => rnd() < p;
interface Guest { id: string; reg: string; name: string; type: string; gender: string; smoker: string; minor: boolean; guardian: string; group: number; wish: string; room: string | null }
interface Room { id: string; type: string; beds: number; max: number }

function randomCon(grouped: boolean) {
  const types = [...Array(1 + int(2))].map((_, i) => ({ id: 't' + i, beds: 1 + int(4), extra: int(3) }));
  const rooms: Room[] = types.flatMap(t => [...Array(1 + int(4))].map((_, i) => ({ id: t.id + 'r' + i, type: t.id, beds: t.beds, max: t.beds + t.extra })));
  const guests: Guest[] = [], regs = 1 + int(6), used = new Map<string, number>();
  for (let r = 0; r < regs; r++) {
    const type = pick(types).id, head = 'V' + guests.length + ' N' + guests.length;
    for (let i = 0, size = 1 + int(6); i < size; i++) {
      const no = guests.length, minor = i > 0 && chance(0.2);
      guests.push({ id: 'p' + String(int(1e6)).padStart(6, '0') + no, reg: 'g' + r, name: 'V' + no + ' N' + no, type: chance(0.85) ? type : pick(types).id, gender: pick(['m', 'w', 'd', '']), smoker: pick(['', 'nein', 'ja']),
        minor, guardian: minor ? head : '', group: grouped ? pick([0, 0, 1, 1, 2, 3]) : 0, wish: '', room: null });
    }
  }
  if (chance(0.5)) for (const g of guests) if (chance(0.25)) g.wish = pick(guests).name;
  for (const g of guests) if (chance(0.15)) { const r = pick(rooms), n = used.get(r.id) || 0; if (n < r.beds) { used.set(r.id, n + 1); g.room = r.id; } }
  return { types, rooms, guests };
}
async function store(conId: string, { types, rooms, guests }: ReturnType<typeof randomCon>) {
  const q = (sql: string, ...v: unknown[]) => DB().prepare(sql).bind(...v);
  await DB().batch([
    ...['registrants', 'registrations', 'lodgings', 'lodging_types'].map(t => q('DELETE FROM ' + t + ' WHERE con_id = ?', conId)),
    ...types.map((t, i) => q("INSERT INTO lodging_types (id, con_id, name, short, beds, max_beds, sort) VALUES (?, ?, ?, 'Z', ?, ?, ?)", t.id, conId, 'Typ ' + i, t.beds, t.beds + t.extra, i)),
    ...rooms.map((r, i) => q('INSERT INTO lodgings (id, con_id, type_id, label, label_key, sort) VALUES (?, ?, ?, ?, ?, ?)', r.id, conId, r.type, r.id, r.id, i)),
    ...[...new Set(guests.map(g => g.reg))].map((r, i) => q("INSERT INTO registrations (id, con_id, ref_no, email, status, note, orga_note, amount, invite_ok, consent_ms, created_ms, updated_ms, status_ms, token_hash) VALUES (?, ?, ?, ?, 'confirmed', '', '', 0, 0, 1, ?, 1, 1, ?)", r, conId, i + 1, r + '@example.org', i, r)),
    ...guests.map((g, i) => q("INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, nickname, stay, days, lodging_type_id, lodging_id, meals, diet, allergies, roommate_wish, minor, guardian, gender, smoker, room_group) VALUES (?, ?, ?, ?, ?, ?, '', 'night', '[]', ?, ?, 0, 'normal', '', ?, ?, ?, ?, ?, ?)",
      g.id, g.reg, conId, i, ...g.name.split(' '), g.type, g.room, g.wish, g.minor ? 1 : 0, g.guardian, g.gender, g.smoker, g.group)),
  ]);
}
/** Alle verletzten Regeln eines Vorschlags. */
function broken({ rooms, guests }: ReturnType<typeof randomCon>, v: { proposal: { personId: string; lodgingId: string }[]; open: { personId: string }[] }) {
  const bad: string[] = [], where = new Map(guests.filter(g => g.room).map(g => [g.id, g.room!])), fixed = new Set(where.keys()), seen = new Set<string>();
  for (const x of [...v.proposal, ...v.open]) { if (seen.has(x.personId) || fixed.has(x.personId)) bad.push('doppelt'); seen.add(x.personId); }
  for (const x of v.proposal) where.set(x.personId, x.lodgingId);
  if (guests.some(g => !fixed.has(g.id) && !seen.has(g.id))) bad.push('vergessen');
  for (const r of rooms) {
    const inside = guests.filter(g => where.get(g.id) === r.id);
    if (inside.length > r.max || (inside.length > r.beds && !inside.some(g => g.minor))) bad.push('überbelegt');
  }
  const head = (g: Guest) => (g.minor && guests.find(x => x.reg === g.reg && !x.minor && x.name === g.guardian)) || g;
  for (const a of guests) {
    if (head(a) !== a && seen.has(a.id) && seen.has(head(a).id) && where.get(a.id) !== where.get(head(a).id)) bad.push('Kind und Aufsicht getrennt');
    for (const b of guests) if (a.id < b.id && a.reg === b.reg && where.get(a.id) && where.get(a.id) === where.get(b.id) && !(fixed.has(a.id) && fixed.has(b.id))) {
      const x = head(a).group, y = head(b).group;
      if (x && y && x !== y) bad.push('getrennt gewünscht, aber zusammen');
    }
  }
  return bad;
}

it('Zimmervorschlag: 400 zufällige Cons, keine Regel verletzt', async () => {
  const token = await con({ overnight: true, meals: { offered: false }, prices: { dayGuest: 1000, night: 2000 } });
  const row = await DB().prepare("SELECT * FROM cons WHERE slug = 'qa-con'").first();
  for (let i = 0; i < 400; i++) {
    const c = randomCon(i % 2 === 1);
    await store(row.id, c);
    const r = await roomProposal(new Request('https://example.com/', { headers: { authorization: 'Bearer ' + token, 'cf-connecting-ip': '203.0.113.9' } }), env as any, row);
    expect(broken(c, await r.json()), 'Con Nr. ' + i).toEqual([]);
  }
}, 60000);
