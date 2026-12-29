// Gemeinsames für die Browser-Tests: Adresse, Zugänge, Seiten öffnen und auf typische Fehler prüfen.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test as base } from '@playwright/test';
export const PORT = Number(process.env.PW_PORT) || 8799, URL_BASE = 'http://127.0.0.1:' + PORT, DIR = path.join('.wrangler', 'browsertests' + (process.env.PW_PORT || '')), ACCESS = path.join(DIR, 'zugang.json');

/** Jeder Aufruf und jedes Fenster kommt von einem eigenen Gerät – sonst greift die Sperre „Zu viele Anmeldungen von diesem Gerät“ über alle Tests hinweg. */
const device = () => ({ 'cf-connecting-ip': '10.' + [0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.') });
export const api = async (p, body, token, person) => {
  const r = await fetch(URL_BASE + '/api/' + p, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...device(), ...(token ? { authorization: 'Bearer ' + token } : {}), ...(person ? { 'x-person': person } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(p + ' ' + r.status + ' ' + (d.error || '')); return d;
};
/** Einmal vor allen Tests: Admin anlegen, Demo-Con mit Beispieldaten füllen. */
export default async function setup() {
  const s = await api('setup', { setupCode: fs.readFileSync(path.join(DIR, 'code'), 'utf8'), instanceName: 'Testinstanz', password: crypto.randomUUID() });
  await api('demo/zuruecksetzen', {}, s.token);
  fs.writeFileSync(ACCESS, JSON.stringify({ admin: s.token }), { mode: 0o600 });
}
const admin = () => JSON.parse(fs.readFileSync(ACCESS, 'utf8')).admin;

/** Läuft im Browser: sichtbare Texte wie „null“, Überstehendes und auf dem Handy Felder, bei denen das iPhone hineinzoomt. */
export const inspect = () => {
  const seen = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const where = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ' „' + (e.textContent || e.value || '').trim().slice(0, 40) + '“';
  const text = [], out = [], zoom = [], W = document.documentElement.clientWidth, walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) { const t = walk.currentNode.data.trim(), p = walk.currentNode.parentElement; if (!p || p.closest('script,style,noscript,textarea') || !seen(p)) continue; if (/^(null|undefined|NaN|false|true)$|\b(undefined|NaN)\b|\[object |\{\*\}|\{\d\}/.test(t)) text.push(where(p)); }
  const scrolls = e => { for (let p = e; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll|hidden|clip/.test(s.overflowX) && p.getBoundingClientRect().right <= W + 1) return true; if (s.position === 'fixed' && p.getBoundingClientRect().left >= W) return true; } return false; };
  for (const e of document.querySelectorAll('button,a[href],input,select,textarea,h1,h2,h3,h4,p,label,summary,img')) if (seen(e) && e.getBoundingClientRect().right > W + 1 && !scrolls(e)) out.push(where(e));
  if (matchMedia('(pointer:coarse)').matches) for (const e of document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color]),select,textarea')) if (seen(e) && parseFloat(getComputedStyle(e).fontSize) < 16) zoom.push(where(e) + ' ' + getComputedStyle(e).fontSize);
  return { text: text.slice(0, 5), wide: Math.max(0, document.documentElement.scrollWidth - W - 1), out: out.slice(0, 5), zoom: zoom.slice(0, 5) };
};

/** test mit: open(rolle, adresse, { lang }) → Seite; rolle: 'gast' | 'person' | 'admin'. Fehler der Seite lassen den Test scheitern (außer mit errorsOk). */
export const test = base.extend({
  open: async ({ browser, contextOptions }, use, info) => {
    const list = [];
    await use(async (role, url, o = {}) => {
      const c = await browser.newContext({ extraHTTPHeaders: device(), ...contextOptions, ...info.project.use, ...o.view, baseURL: URL_BASE, serviceWorkers: 'block', locale: o.lang === 'en' ? 'en-GB' : 'de-DE' });
      await c.route('https://raw.githubusercontent.com/**/package.json', r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { version: o.newest || '0.0.1' } })); // „Update verfügbar“: nie das echte GitHub fragen
      if (o.lang) await c.addCookies([{ name: 'cv_lang', value: o.lang, url: URL_BASE }]);
      const ls = { 'cv.demo.barMin': '1', ...(role === 'admin' ? { 'cv.adminToken': admin() } : {}), ...o.storage };
      if (role === 'person') { const p = o.person || (await api('demo/person', {}, admin())).person; ls['cv.demo.people'] = JSON.stringify({ [p.name.toLowerCase()]: p }); }
      await c.addInitScript(l => { let ls; try { ls = localStorage; } catch { return; } /* Firefox: leere Startseite ohne Speicher */ for (const k in l) if (ls.getItem(k) === null) ls.setItem(k, l[k]); }, ls);
      const p = await c.newPage(), errors = []; list.push({ c, url, errors: o.errorsOk ? [] : errors });
      p.on('pageerror', e => errors.push('Skript: ' + e.message)); p.on('response', r => { if (r.status() >= 400 && !(o.allow || []).includes(r.status())) errors.push(r.status() + ' ' + r.url().replace(URL_BASE, '')); });
      if (o.vor) await o.vor(p); await p.goto(url); return p;
    });
    for (const x of list) { await x.c.close(); expect.soft(x.errors, 'Fehler auf ' + x.url).toEqual([]); }
  },
});
export { admin, expect };
