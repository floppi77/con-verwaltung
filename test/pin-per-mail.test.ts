// „PIN vergessen?“: Der Link aus der Mail setzt die PIN, auch bei langen Namen.
import { expect, it } from 'vitest';
import { C, con, DB } from './hilfen-anmeldung';
import { call } from './hilfen-konto';
it('PIN per Mail-Link neu setzen – auch bei längeren Namen', async () => {
  const T = { token: await con() }, st: number[] = [];
  for (const n of ['Anna Li', 'Hilde Helfer']) {
    const [firstName, lastName] = n.split(' '), p = await call(C + 'orga/people/create', { name: n, firstName, lastName, pin: '7391' }, T); expect(p.status).toBe(201);
    const tok = 'reset-' + n.replace(' ', '-') + '-' + 'x'.repeat(30), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tok)))].map(b => b.toString(16).padStart(2, '0')).join('');
    await DB().prepare('INSERT INTO pin_resets (token_hash, person_id, expires_ms) VALUES (?, ?, ?)').bind(h, p.data.person.id, Date.now() + 6e5).run();
    await call(C + 'pin-reset/request', { name: n }); // wie im echten Ablauf: die Anfrage selbst wird gezählt
    const route = (await call(C + 'pin-reset/confirm', { token: tok, pin: '8264' })); st.push(route.status); console.log(n, route.status, route.data?.error || 'ok');
  }
  expect(st).toEqual([200, 200]);
});
