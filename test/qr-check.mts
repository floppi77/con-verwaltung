// Prüft den eigenen QR-Erzeuger (src/qr.ts) mit einem echten Lesegerät:
//   node --experimental-strip-types test/qr-check.mts
// Braucht zbarimg (Paket zbar) und rsvg-convert (librsvg). Kein vitest-Test, weil der in workerd läuft.
import { qrSvg } from '../src/qr.ts';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'qr-'));
const sec = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const iss = encodeURIComponent('Brettspiel-Treffen Süd ÄÖÜ');
const texts = ['A', 'hello world', 'otpauth://totp/Con-Verwaltung:Admin?secret=' + sec + '&issuer=Con-Verwaltung',
  'otpauth://totp/' + iss + ':Admin?secret=' + sec + '&issuer=' + iss, 'x'.repeat(60), 'y'.repeat(100), 'z'.repeat(150), 'w'.repeat(200), 'v'.repeat(213)];
let bad = 0;
texts.forEach((t, i) => {
  const svg = join(dir, i + '.svg'), png = join(dir, i + '.png');
  writeFileSync(svg, qrSvg(t));
  execFileSync('rsvg-convert', ['-w', '400', svg, '-o', png]);
  const got = execFileSync('zbarimg', ['-q', '--raw', '-Sbinary', png]).toString('utf8').replace(/\n$/, '');
  const ok = got === t; if (!ok) bad++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + new TextEncoder().encode(t).length + ' Bytes');
});
process.exit(bad ? 1 : 0);
