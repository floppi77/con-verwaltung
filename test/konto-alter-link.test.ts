// Nach einem Passwortwechsel gilt ein älterer, noch offener „Passwort festlegen“-Link nicht mehr.
import { expect, it } from 'vitest';
import { C, con, DB } from './hilfen-anmeldung';
import { call, konten, kostenlos } from './hilfen-konto';
it('Offener Link gilt nach dem Passwortwechsel nicht mehr', async () => {
  const admin = await con(kostenlos), [anna] = await konten(admin, ['Anna']);
  const tok = 'link-' + 'y'.repeat(40), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tok)))].map(b => b.toString(16).padStart(2, '0')).join('');
  await DB().prepare('UPDATE accounts SET setup_hash = ?, setup_expires = ? WHERE username = ?').bind(h, Date.now() + 864e5, anna.username).run(); // so wie „Passwort vergessen?“ ihn anlegt
  const w = await call('konto/passwort', { current: anna.password, password: 'ganz-neues-passwort', old: anna.password, currentPassword: anna.password, newPassword: 'ganz-neues-passwort' }, { account: anna.account, person: anna.person });
  expect(w.status, 'Kontrolle: Passwort geändert ' + JSON.stringify(w.data)).toBe(200);
  const r = await call(C + 'konto/einrichten', { token: tok, password: 'vom-alten-link-gesetzt' });
  expect(r.status).toBe(404);
});
