import { expect, it } from 'vitest';
// @ts-expect-error – Browser-Datei ohne Typen
import { csvBlob, csvSafe } from '../public/verwaltung-tabelle.js';

/* CSV aus der Oberfläche: Eingaben von Teilnehmenden dürfen in Excel nicht als Formel laufen. */
it('Zellen, die wie Formeln beginnen, werden zu Text; Zahlen bleiben', async () => {
  for (const v of ['=1+1', '+49 30 123', '-2+3', '@summe', '\t=1']) expect(csvSafe(v), v).toBe("'" + v);
  for (const v of ['Anna', '-5', '-3,5', '<3', '', 'a=b']) expect(csvSafe(v), v).toBe(v);
  expect(await (csvBlob([['=HYPERLINK("x")', 'b;c']]) as Blob).text()).toContain('"\'=HYPERLINK(""x"")";"b;c"');
});
