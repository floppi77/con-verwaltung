// Syntax der Browser-Skripte prüfen: public/*.js und die eingebetteten <script>-Blöcke in public/*.html.
// Aufruf: npm run check:js   (läuft auch im GitHub-Workflow „Prüfen“)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = new URL('../public/', import.meta.url).pathname, tmp = mkdtempSync(join(tmpdir(), 'pruefe-js-'));
let bad = 0, n = 0;
const check = (file, label) => {
  n++;
  try { execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }); }
  catch (e) { bad++; console.error('✘ ' + label + '\n' + String(e.stderr || e.message)); }
};
try {
  for (const f of readdirSync(dir).sort()) {
    if (f.endsWith('.js')) check(join(dir, f), 'public/' + f);
    if (!f.endsWith('.html')) continue;
    const html = readFileSync(join(dir, f), 'utf8');
    [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)].forEach((m, i) => {
      if (/type=["']?(application\/(ld\+)?json|importmap)/i.test(m[1]) || !m[2].trim()) return;
      const out = join(tmp, f.replace(/\W/g, '_') + '_' + i + (/type=["']?module/i.test(m[1]) ? '.mjs' : '.cjs'));
      writeFileSync(out, m[2]);
      check(out, 'public/' + f + ' (Skript ' + (i + 1) + ')');
    });
  }
} finally { rmSync(tmp, { recursive: true, force: true }); }
console.log(bad ? `${bad} von ${n} Skripten fehlerhaft.` : `${n} Skripte geprüft, alles in Ordnung.`);
process.exit(bad ? 1 : 0);
