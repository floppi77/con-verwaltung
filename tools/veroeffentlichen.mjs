// Zweiter Teil von „npm run deploy“ (nach den Datenbank-Migrationen): veröffentlichen und der App dabei mitgeben, ob ihre Datenbank
// fest in der EU liegt. Die App selbst sieht nur, wo die Datenbank gerade läuft; den Rechtsraum („jurisdiction“) nennt nur Cloudflare.
// Er ändert sich nie, eine andere Datenbank braucht ohnehin eine neue Veröffentlichung – deshalb genügt es, hier nachzusehen.
//   node tools/veroeffentlichen.mjs [-c datei.jsonc] [weitere Angaben für „wrangler deploy“]
// Klappt das Nachsehen nicht, wird trotzdem veröffentlicht: Dann behauptet die App nichts über den Standort.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Ausgabe von „wrangler d1 info --json“ → 'eu' (oder ein anderer Rechtsraum), 'none' = nicht festgelegt, '' = unbekannt. */
export function jurisdictionOf(out) {
  try {
    const d = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    if (!d || typeof d.name !== 'string' || !d.name) return '';
    if (d.jurisdiction == null || d.jurisdiction === '') return 'none';
    return /^[a-z]{2,20}$/.test(d.jurisdiction) ? d.jurisdiction : '';
  } catch { return ''; }
}
/** Nur die Angabe der Einrichtungsdatei gilt auch fürs Nachsehen, alles andere gehört zu „deploy“. */
export function configArgs(args) {
  const i = args.findIndex(a => a === '-c' || a === '--config');
  return i >= 0 && args[i + 1] ? args.slice(i, i + 2) : args.filter(a => a.startsWith('--config='));
}

function main(args) {
  const wrangler = join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin/wrangler.js');
  const info = spawnSync(process.execPath, [wrangler, 'd1', 'info', 'DB', '--json', ...configArgs(args)], { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] });
  const place = info.status === 0 ? jurisdictionOf(info.stdout || '') : '';
  console.log('Standort der Datenbank: ' + (place === 'eu' ? 'fest in der EU' : place === 'none' ? 'nicht festgelegt (Anleitung: docs/EU-Datenbank.md)' : place || 'nicht erkannt'));
  const run = spawnSync(process.execPath, [wrangler, 'deploy', ...args, ...(place ? ['--var', 'DB_JURISDICTION:' + place] : [])], { stdio: 'inherit' });
  process.exit(run.status ?? 1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
