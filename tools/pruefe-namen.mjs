// Prüft alle Skripte der Oberfläche auf unbekannte Namen (z. B. vergessener Import) – auch, wenn ein Pinnwand-Modul etwas aus dem Kern
// benutzt, das nicht über ctx (feste Schnittstelle) kommt. Nutzt TypeScript nur als Prüfer (keine Typen, keine Ausgabe).
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const files = readdirSync('public').filter(f => /\.js$/.test(f) && f !== 'sw.js').map(f => 'public/' + f); // sw.js läuft ohne Seite (andere Umgebung)
const ALLOWED = new Set(['PinnwandModul']); // vom Kern bereitgestellt (window.PinnwandModul)
let out = '';
try {
  out = execFileSync('npx', ['--no-install', 'tsc', '--ignoreConfig', '--noEmit', '--allowJs', '--checkJs', '--lib', 'es2024,dom,dom.iterable',
    '--target', 'es2024', '--skipLibCheck', '--types', '', ...files], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
} catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); }
const bad = out.split('\n').filter(l => /TS(2304|2552)/.test(l)).filter(l => { const m = l.match(/Cannot find name '([^']+)'/); return !(m && ALLOWED.has(m[1])); });
if (bad.length) { console.error('Unbekannte Namen:\n' + bad.join('\n')); process.exit(1); }
console.log('Oberfläche: keine unbekannten Namen (' + files.length + ' Dateien).');
