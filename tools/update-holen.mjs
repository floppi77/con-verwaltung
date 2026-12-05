// Update holen: neuen Stand des Original-Projekts in die eigene Kopie (Deploy-Knopf) übernehmen.
// Läuft in der GitHub-Aktion „Update holen“ (.github/workflows/update-holen.yml), geht aber auch lokal:
//   node tools/update-holen.mjs [ref]          (ref = Branch oder Tag, Standard main)
// Behält: eigene Werte in wrangler.jsonc (Worker-Name, account_id, Datenbank-Name und -ID), eigene Dateien
// (z. B. Bilder in public/), .github/workflows (darf die Aktion nicht ändern). Überschreibt alles andere aus dem Original.
// UPSTREAM_DIR=/pfad nimmt einen lokalen Ordner statt GitHub (für Tests).
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const UPSTREAM = 'floppi77/con-verwaltung';
const ref = process.argv[2] || 'main';
const here = process.cwd();

function fetchUpstream() {
  if (process.env.UPSTREAM_DIR) return process.env.UPSTREAM_DIR;
  const dir = mkdtempSync(join(tmpdir(), 'cv-update-'));
  const tgz = join(dir, 'src.tgz');
  execFileSync('curl', ['-fsSL', '-o', tgz, `https://codeload.github.com/${UPSTREAM}/tar.gz/${encodeURIComponent(ref)}`], { stdio: 'inherit' });
  execFileSync('tar', ['-xzf', tgz, '-C', dir, '--strip-components=1']);
  return dir;
}

/** Eigene Werte aus der bisherigen wrangler.jsonc (Textsuche; die Datei hat Kommentare). */
function ownSettings(text) {
  const top = text.match(/"name"\s*:\s*"([^"]+)"/), acc = text.match(/"account_id"\s*:\s*"([^"]+)"/);
  const d1 = text.match(/\{[^{}]*"binding"\s*:\s*"DB"[^{}]*\}/);
  const pick = (re) => d1 && (d1[0].match(re) || [])[1];
  return { name: top && top[1], accountId: acc && acc[1], dbName: pick(/"database_name"\s*:\s*"([^"]+)"/), dbId: pick(/"database_id"\s*:\s*"([^"]+)"/) };
}
export function mergeWrangler(upstreamText, own) {
  let t = upstreamText;
  if (own.name) t = t.replace(/"name"\s*:\s*"[^"]+"/, `"name": "${own.name}"`);
  if (own.accountId && !/"account_id"/.test(t)) t = t.replace(/("name"\s*:\s*"[^"]+",?)/, `$1\n  "account_id": "${own.accountId}",`);
  t = t.replace(/\{[^{}]*"binding"\s*:\s*"DB"[^{}]*\}/, block => {
    let b = block;
    if (own.dbName) b = b.replace(/"database_name"\s*:\s*"[^"]+"/, `"database_name": "${own.dbName}"`);
    if (own.dbId && !/"database_id"/.test(b)) b = b.replace(/("database_name"\s*:\s*"[^"]+")/, `$1, "database_id": "${own.dbId}"`);
    return b;
  });
  return t;
}

const SKIP = new Set(['.git', 'node_modules', 'wrangler.jsonc']);
function copyTree(from, to, rel = '') {
  let n = 0;
  for (const e of readdirSync(join(from, rel))) {
    const r = rel ? rel + '/' + e : e;
    if (SKIP.has(r) || r === '.github/workflows') continue;
    const src = join(from, r);
    if (statSync(src).isDirectory()) n += copyTree(from, to, r);
    else { cpSync(src, join(to, r)); n++; }
  }
  return n;
}

/**
 * Code-Ordner (nie selbst bearbeitet): Dateien, die es im Original nicht mehr gibt, entfernen – z. B. nach dem
 * Umzug in Modul-Ordner. public/ bleibt unberührt (dort dürfen eigene Bilder liegen).
 */
const CODE_DIRS = ['src', 'test', 'tools', 'migrations', 'client'];
function pruneCode(from, to) {
  let n = 0;
  const walk = rel => {
    const dir = join(to, rel);
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir)) {
      const r = rel + '/' + e;
      if (statSync(join(to, r)).isDirectory()) { walk(r); if (!existsSync(join(from, r))) { rmSync(join(to, r), { recursive: true, force: true }); } }
      else if (!existsSync(join(from, r))) { rmSync(join(to, r)); n++; }
    }
  };
  for (const d of CODE_DIRS) if (existsSync(join(from, d))) walk(d);
  return n;
}

const version = p => { try { return JSON.parse(readFileSync(join(p, 'package.json'), 'utf8')).version; } catch { return '?'; } };
const up = fetchUpstream(), before = version(here), after = version(up);
const ownText = existsSync(join(here, 'wrangler.jsonc')) ? readFileSync(join(here, 'wrangler.jsonc'), 'utf8') : '';
const own = ownSettings(ownText);
const removed = pruneCode(up, here);
const files = copyTree(up, here);
writeFileSync(join(here, 'wrangler.jsonc'), mergeWrangler(readFileSync(join(up, 'wrangler.jsonc'), 'utf8'), own));
console.log(`Update: ${before} → ${after} (${files} Dateien, ${removed} alte entfernt, aus ${process.env.UPSTREAM_DIR ? relative(here, up) || up : UPSTREAM + '@' + ref})`);
console.log('Behalten: Worker-Name ' + (own.name || '–') + ', Datenbank ' + (own.dbName || '–') + (own.dbId ? ' (mit ID)' : '') + (own.accountId ? ', account_id' : ''));
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `before=${before}\nafter=${after}\n`);
