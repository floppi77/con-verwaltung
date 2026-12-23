// Startet die App für die Browser-Tests: eigene leere Datenbank, Demo-Modus, Zufallspasswort. Nichts davon berührt eine echte Instanz.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DIR, PORT } from './umgebung.mjs';

fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const code = randomBytes(18).toString('hex'), env = path.join(DIR, 'umgebung.env'), wrangler = path.join('node_modules', 'wrangler', 'bin', 'wrangler.js');
fs.writeFileSync(env, 'SETUP_CODE=' + code + '\nDEMO_MODE=1\n', { mode: 0o600 });
fs.writeFileSync(path.join(DIR, 'code'), code, { mode: 0o600 });
execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', path.join(DIR, 'db')], { stdio: 'ignore', env: { ...process.env, CI: '1' } });
const child = spawn(process.execPath, [wrangler, 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', path.join(DIR, 'db'), '--env-file', env], { stdio: 'inherit' });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { child.kill(s); });
child.on('exit', c => process.exit(c ?? 0));
