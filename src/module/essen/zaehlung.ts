import { type ConRow, settingsOf } from '../../con';
import { datePlus } from '../../tz';
import { presentDays } from './meals';

/** Welche Mahlzeiten zählen, wenn jemand mit Essen angemeldet ist. Küche und „Mein Plan“ rechnen beide hiermit. */
export const KITCHEN_MEALS = ['fruehstueck', 'mittag', 'abend'] as const;
export type KMeal = typeof KITCHEN_MEALS[number];
type Stay = { stay: string; days: string[] };
type Offered = (d: string, m: KMeal) => boolean;

/** Einstellung unter Essen › Küche. days: volle Tage von Hand gewählt, exact: genau nach An- und Abreise, '' = nicht festgelegt: auch volle Tage. */
export const countMode = (con: ConRow): '' | 'days' | 'exact' => { const v = (settingsOf(con) as unknown as { mealCount?: string }).mealCount; return v === 'days' || v === 'exact' ? v : ''; };
/** Volle Tage (Standard): Wer an einem Tag da ist, bekommt jede angebotene Mahlzeit dieses Tages, auch am An- und Abreisetag. */
export const fullDayMeals = (p: Stay, offered: Offered): [string, KMeal][] =>
  [...presentDays(p)].sort().flatMap(d => KITCHEN_MEALS.filter(m => offered(d, m)).map(m => [d, m] as [string, KMeal]));
/** Genau nach An- und Abreise. Übernachtung: Abendessen am Anreisetag, dazwischen alle, Frühstück am Abreisetag. Tagesgäste: alle Mahlzeiten ihrer Tage. */
export function coveredMeals(p: Stay, offered: Offered): [string, KMeal][] {
  if (p.stay !== 'night') return fullDayMeals(p, offered);
  const nights = new Set(p.days);
  return fullDayMeals(p, offered).filter(([d, m]) => (nights.has(d) || m === 'fruehstueck') && (nights.has(datePlus(d, -1)) || m === 'abend'));
}
/** Mahlzeiten einer Person, die mit Essen angemeldet ist, nach der Zählweise dieser Con. */
export const mealsOfStay = (con: ConRow, p: Stay, offered: Offered) => (countMode(con) === 'exact' ? coveredMeals : fullDayMeals)(p, offered);
