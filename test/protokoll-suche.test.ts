// Die Suche im Protokoll geht auch mit langen Texten (D1 lehnt LIKE-Muster über 50 Byte ab).
import { expect, it } from 'vitest';
import { con } from './hilfen-anmeldung';
import { call } from './hilfen-konto';
it('Lange Suche im Protokoll', async () => {
  const T = { token: await con() }, st: number[] = [];
  for (const n of [48, 49, 80]) { const r = await call('admin/protokoll?q=' + 'a'.repeat(n), undefined, T); st.push(r.status); console.log(n + ' Zeichen:', r.status, r.data?.error || 'ok'); }
  expect(st).toEqual([200, 200, 200]);
});
