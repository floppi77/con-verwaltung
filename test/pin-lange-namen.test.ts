// Orga setzt eine PIN neu, auch bei langen Namen (D1 lehnt LIKE-Muster über 50 Byte ab).
import { expect, it } from 'vitest';
import { C, con } from './hilfen-anmeldung';
import { call } from './hilfen-konto';

it('Orga setzt eine PIN neu – auch bei längeren Namen', async () => {
  const admin = await con(), T = { token: admin }, out: string[] = [], st: number[] = [];
  for (const [f, l] of [['Bo', 'Li'], ['Anna', 'Li'], ['Hilde', 'Helfer'], ['Alexander', 'Maier']]) {
    const p = await call(C + 'orga/people/create', { name: f + ' ' + l, firstName: f, lastName: l, pin: '7391' }, T); expect(p.status, JSON.stringify(p.data)).toBe(201);
    const r = await call(C + 'orga/people/' + p.data.person.id + '/pin', { pin: '8264' }, T);
    const neu = await call(C + 'identify', { name: p.data.person.name, pin: '8264' });
    st.push(r.status); out.push(`„${p.data.person.name}“ (${p.data.person.name.length} Zeichen): ${r.status}${r.data?.error ? ' ' + r.data.error : ''}, neue PIN gilt: ${neu.status === 200}`);
  }
  expect(st).toEqual([200, 200, 200, 200]);
}, 60000);
