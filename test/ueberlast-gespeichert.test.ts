import { expect, it } from 'vitest';
import { ApiError } from '../src/http';
import { persistent, savedOrThrow } from '../src/folge';

const busy = () => new Error('D1_ERROR: D1 DB is overloaded. Too many requests queued.');

it('Nach dem Speichern: kurze Überlast wird überbrückt, andere Fehler kommen sofort durch', async () => {
  let n = 0; expect(await persistent(async () => { if (++n < 3) throw busy(); return 'da'; }, [1, 1, 1])).toBe('da'); expect(n).toBe(3);
  n = 0; await expect(persistent(async () => { n++; throw busy(); }, [1, 1])).rejects.toThrow('overloaded'); expect(n).toBe(3);
  n = 0; await expect(persistent(async () => { n++; throw new ApiError(409, 'Nein.'); }, [1, 1])).rejects.toThrow('Nein.'); expect(n).toBe(1);
});

it('Speichern mit unklarem Ausgang: gespeichert gilt als gespeichert, sonst kommt die Überlast-Meldung', async () => {
  await savedOrThrow(async () => { throw busy(); }, async () => ({ x: 1 }));
  await expect(savedOrThrow(async () => { throw busy(); }, async () => null)).rejects.toThrow('overloaded');
  let looked = 0; await expect(savedOrThrow(async () => { throw new Error('UNIQUE constraint failed: reg_guard'); }, async () => { looked++; return 1; })).rejects.toThrow('reg_guard'); expect(looked).toBe(0); // Zusammenstoß: neuer Anlauf, nicht nachsehen
});
