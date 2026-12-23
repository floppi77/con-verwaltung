/**
 * Mails, Push und Live-Signale laufen in der App im Hintergrund weiter. Eine feste Wartezeit reicht auf langsamen Rechnern (GitHub) nicht immer,
 * deshalb: warten, bis die Bedingung zutrifft (höchstens ms). Danach noch kurz „nach“, damit auch eine Nachricht zu viel auffällt.
 */
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
export async function bis(bedingung: () => unknown, ms = 8000, nach = 40) {
  for (let t = 0; t < ms && !(await bedingung()); t += 10) await pause(10);
  await pause(nach);
}
