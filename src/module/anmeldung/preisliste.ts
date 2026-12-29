/*
 * Neue Preisliste (Preise, Verpflegung, Tarife, Rabatte, Zimmerarten, Module): Bestehende Anmeldungen behalten ihre vereinbarten Preise,
 * Zahlungen aus früheren Monaten ihre Steuer. Die Anweisungen gehören in denselben Zug wie das Speichern.
 */
import type { ConRow } from '../../con';
import type { Env } from '../../env';
import { taxHold } from '../../euer';
import type { RegSettings } from './registration';
import { type TypeRow, agreedPrices, agreedStmts } from './signup';

/** s: neue wirksame Einstellungen der Anmeldung, types: neue Zimmerarten. Was fehlt, bleibt. */
export async function holdPrices(env: Env, con: ConRow, next: { s?: RegSettings; types?: TypeRow[] }): Promise<D1PreparedStatement[]> {
  const { agreed, changed } = await agreedPrices(env, con, next);
  return changed ? [...agreedStmts(env, agreed), ...await taxHold(env, con, { ...next, agreed })] : [];
}
