import { backupTick } from './sicherung';
import { withCurrency } from './currency';
import { regularRun, turboStatus } from './turbo';
import type { Env } from './env';
import { handleApi, isAdmin } from './api';
import { SendError, recheckMail } from './mail';
import { processReports } from './module/anmeldung/selbstauskunft';
import { calendarFeed } from './module/pinnwand/programm';
import { ApiError, dbBusy, dbDownText, errorResponse, json } from './http';
import { cleanPath, heartbeat, report, taskFailed } from './stoerungen';
import { langOf, t, type Lang } from './i18n/i18n';
import { processInvites, processReminders } from './module/einladungen/invites';
import { scheduledModules } from './modules';
import { kickAllReminders } from './module/pinnwand/benachrichtigungen';
import { pruneSeeks } from './module/spielpartner/runde';
import { processAccountPurge } from './module/konten/aufraeumen';
import { processFreshLinks } from './module/konten/frischer-link';
import { logSystem } from './module/protokoll/protokoll';
import { retentionSweep } from './finanzamt';
import { processMailings } from './module/rundmail/rundmail';
import { processAccess } from './module/konten/accounts';
import { autoArchive, autoDeleteArchived } from './con';
import { autoPurge } from './purge';
import { iconSvg, palette, themeCss, themeOf } from './theme';
import { modulesOf } from './modulkatalog';
import { type ConRow, boardClosed } from './con';
import { isDemo, withDemoBadge } from './demo/demo-basis';
import { impressumOf, impressumPage } from './impressum';
import { rules } from './land';
import { contactFormOn } from './kontakt';
import { counted, saveUsageNowAndThen, tally } from './zaehler';

export { ConHub } from './module/pinnwand/hub';

/**
 * Sicherheits-Header für alles, was der Worker ausliefert (statische Dateien: public/_headers, gleiche Werte).
 * Nur eigene Skripte (kein Code aus Eingaben, keine onclick-Attribute), kein Einbetten in fremde Seiten (Clickjacking), kein Raten des Dateityps, keine Adresse (mit Orga-Link-Schlüssel) an fremde Seiten.
 */
export const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'content-security-policy': "script-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  'referrer-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
};
/** Unverschlüsselt bei Cloudflare angekommen (eigene Domain ohne „Always Use HTTPS“)? cf-ray setzt nur Cloudflare selbst, lokal fehlt es. */
const plainAtCloudflare = (req: Request, url: URL) => url.protocol === 'http:' && req.headers.has('cf-ray');
function secured(res: Response, https = false): Response {
  if (res.status === 101 || res.webSocket) return res; // Live-Verbindung unverändert durchreichen
  const out = new Response(res.body, res);
  if (https) out.headers.set('strict-transport-security', 'max-age=2592000'); // Browser merken sich 30 Tage lang: nur noch verschlüsselt
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
  return out;
}

/** Schlichte Hinweisseite statt der eigentlichen Seite. */
function notePage(lang: Lang, status: number, icon: string, title: string, text: string, href: string, button: string, reload = 0): Response {
  const html = '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">' + (reload ? '<meta http-equiv="refresh" content="' + reload + '">' : '') +
    '<title>' + title + '</title><link rel="stylesheet" href="/style.css"></head><body>' +
    '<main style="max-width:520px;margin:12vh auto;padding:28px 16px;text-align:center;display:grid;gap:14px">' +
    '<div style="font-size:48px" aria-hidden="true">' + icon + '</div><h1 style="margin:0;font-size:24px">' + title + '</h1>' +
    '<p class="help" style="margin:0">' + text + '</p><a class="btn btn-primary" href="' + href + '" style="justify-self:center">' + button + '</a></main></body></html>';
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': status === 503 ? 'no-store' : 'no-cache' } });
}
/** Con-Adresse, die es nicht gibt (Tippfehler, gelöschte Con). */
const notFoundPage = (lang: Lang) => notePage(lang, 404, '🔍', t('Diese Con gibt es nicht', lang),
  t('Vielleicht ist die Adresse vertippt, oder die Con wurde gelöscht. Auf der Startseite stehen alle aktuellen Cons.', lang), '/', t('Zur Startseite', lang));
async function conManifest(env: Env, slug: string): Promise<Response> {
  const c = await env.DB.prepare("SELECT name, settings FROM cons WHERE slug = ? AND status != 'draft'").bind(slug).first<{ name: string; settings: string }>();
  const name = c ? c.name : 'Spieltisch-Pinnwand', start = '/c/' + slug;
  return new Response(JSON.stringify({
    id: start, name, short_name: name.length > 12 ? 'Pinnwand' : name, start_url: start, scope: start, display: 'standalone', lang: 'de',
    background_color: palette(themeFrom(c?.settings)).dark['--bg'], theme_color: palette(themeOf(themeFrom(c?.settings))).base,
    icons: [{ src: (isDemo(env) ? '/demo-icon-192.png' : '/icon-192.png'), sizes: '192x192', type: 'image/png' }, { src: (isDemo(env) ? '/demo-icon-512.png' : '/icon-512.png'), sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
  }), { headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'no-cache' } });
}

/** Farbschema aus den gespeicherten Einstellungen einer Con (ohne die ganze Zeile zu deuten). */
function themeFrom(settings?: string | null): string {
  try { return themeOf(JSON.parse(settings || '{}').theme); } catch { return themeOf(''); }
}
const conTheme = async (env: Env, slug: string) =>
  themeFrom((await env.DB.prepare('SELECT settings FROM cons WHERE slug = ?').bind(slug).first<{ settings: string }>())?.settings);

/** Seiten, deren Aufruf die Datenbank braucht: Will sie gerade nicht, kommt ein Hinweis statt der Cloudflare-Fehlerseite. */
async function handle(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  try { return await route(req, env, ctx); }
  catch (e) {
    const lang = await langOf(req, env), text = dbDownText(e, lang, req), busy = dbBusy(e);
    if (!text) throw e;
    if (busy) ctx.waitUntil(report(env, 'server', 'Seite öffnen', e));
    const path = new URL(req.url).pathname; // nur Buchstaben, Ziffern, - / . zurückgeben, nichts aus der Adresse als HTML
    // Überlastet: nach 6 bis 12 Sekunden von selbst neu laden, nicht alle zugleich. Beim Tageslimit nicht, das hülfe nichts.
    return notePage(lang, 503, '⏳', t(busy ? 'Gleich geht es weiter' : 'Heute geht leider nichts mehr', lang), text + (busy ? ' ' + t('Die Seite lädt sich gleich auch von selbst neu.', lang) : ''), /^\/[\w./-]*$/.test(path) && !path.startsWith('//') ? path : '/', t('Noch einmal versuchen', lang), busy ? 6 + Math.floor(Math.random() * 7) : 0);
  }
}
async function route(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    // Impressum der Instanz (§ 5 DDG)
    if (url.pathname === '/impressum' || url.pathname === '/impressum/') return withCurrency(env, async () => impressumPage(await impressumOf(env), await langOf(req, env), await contactFormOn(env)));
    if (url.pathname.startsWith('/api/')) {
      try { return await withCurrency(env, () => handleApi(req, { ...env, CTX: ctx, ORIGIN: url.origin })); }
      catch (e) {
        if (!(e instanceof ApiError)) ctx.waitUntil(report(env, 'server', req.method + ' ' + cleanPath(url.pathname), e));
        const lang = await langOf(req, env);
        // Mail ging nicht raus: Admins sehen, woran es liegt; alle anderen nur, dass es nicht geklappt hat
        if (e instanceof SendError && await isAdmin(req, env).catch(() => false)) return json({ error: t(e.message, lang) + ' ' + t(e.reason, lang), mailDown: e.down }, e.status);
        return errorResponse(e, lang, req);
      }
    }
    // Pinnwand einer Con: /c/<kürzel> liefert immer dieselbe Seite (con.html); sie liest das Kürzel aus der Adresse.
    // Kalender-Abo einer Person (geheimer Schlüssel in der Adresse)
    const ck = url.pathname.match(/^\/c\/([a-z0-9-]{3,40})\/kalender\/([A-Za-z0-9_-]{20,80})\.ics$/);
    if (ck) return calendarFeed(env, url.origin, ck[1], ck[2]);
    const cm = url.pathname.match(/^\/c\/([a-z0-9-]{3,40})\/manifest\.webmanifest$/);
    if (cm) return conManifest(env, cm[1]);
    // Farbschema der Con: Symbol (Logo/Favicon) und CSS, für Live-Wechsel nach dem Speichern auch einzeln abrufbar
    const ca = url.pathname.match(/^\/c\/([a-z0-9-]{3,40})\/(icon\.svg|theme\.css)$/);
    if (ca) {
      const t = url.searchParams.get('t') ? themeOf(url.searchParams.get('t')) : await conTheme(env, ca[1]);
      const svg = ca[2] === 'icon.svg';
      return new Response(svg ? (isDemo(env) ? withDemoBadge(iconSvg(t)) : iconSvg(t)) : themeCss(t), { headers: {
        'content-type': svg ? 'image/svg+xml' : 'text/css; charset=utf-8',
        'cache-control': svg && url.searchParams.get('t') ? 'public, max-age=86400' : 'no-cache' } }); // Farben nie aus der Zeit vor einem Update
    }
    const cp = url.pathname.match(/^\/c\/([a-z0-9-]{3,40})(\/verwaltung|\/anmeldung|\/kueche)?\/?$/);
    if (cp) {
      // Unbekanntes Kürzel: nur ein Hinweis mit Rückweg – keine Pinnwand, keine Eingabefelder
      const row = await env.DB.prepare('SELECT * FROM cons WHERE slug = ?').bind(cp[1]).first<ConRow>();
      if (!row) return notFoundPage(await langOf(req, env));
      // Pinnwand bzw. Anmeldung bei dieser Con ausgeschaltet: zur anderen Seite weiter (Verwaltung immer erreichbar)
      const mods = modulesOf(row);
      if (!cp[2] && !mods.pinnwand) return Response.redirect(url.origin + '/c/' + cp[1] + '/anmeldung', 302);
      if (cp[2] === '/anmeldung' && !mods.anmeldung && mods.pinnwand) return Response.redirect(url.origin + '/c/' + cp[1], 302);
      // Ohne Bedingungs-Kopfzeilen holen: die Seite wird je Anfrage angepasst (Farbschema, „verborgen“) – ein 304 auf die Vorlage wäre falsch
      const assetReq = new Request(new URL(cp[2] || '/con', url.origin), { headers: { accept: req.headers.get('accept') || 'text/html' } });
      const [page, theme, closed, imp, legalName] = await Promise.all([env.ASSETS.fetch(assetReq), conTheme(env, cp[1]),
        cp[2] ? Promise.resolve(false) : boardClosed(env, row), impressumOf(env), withCurrency(env, async () => rules().page)]);
      const icon = '/c/' + cp[1] + '/icon.svg?t=' + encodeURIComponent(theme), css = themeCss(theme);
      // Eigenes Manifest je Con: Die App auf dem Home-Bildschirm startet direkt diese Con (und bekommt Push).
      // Farbschema gleich in die Seite, damit nichts erst grün aufblitzt.
      const res = new HTMLRewriter()
        .on('link[rel="manifest"]', { element: e => { e.setAttribute('href', '/c/' + cp[1] + '/manifest.webmanifest'); } })
        .on('link[rel="icon"]', { element: e => { e.setAttribute('href', icon); } })
        .on('img#con-logo', { element: e => { e.setAttribute('src', icon); } })
        .on('link[rel="apple-touch-icon"]', { element: e => { if (isDemo(env)) e.setAttribute('href', '/demo-apple-touch-icon.png'); } })
        .on('meta[name="theme-color"]', { element: e => { e.setAttribute('content', palette(theme).base); } })
        .on('head', { element: e => { e.append('<style id="con-theme" data-theme-key="' + theme + '">' + css + '</style>', { html: true }); } })
        // Geschlossene Pinnwand: Seite bleibt verborgen, bis der Server den Zugang bestätigt (kein Aufblitzen)
        .on('body', { element: e => { if (closed) e.setAttribute('class', 'pending'); } })
        // Impressum vorhanden: Link zeigen (Fußzeile; die Pinnwand liest data-impressum für „Infos“)
        .on('html', { element: e => { if (imp.trim()) e.setAttribute('data-impressum', '1'); } })
        .on('a.impressum-link', { element: e => { if (imp.trim()) e.removeAttribute('hidden'); if (legalName !== 'Impressum') e.setInnerContent(legalName); } }) // Name der Seite je Land
        .transform(new Response(page.body, page));
      // Nie aus dem Browser-Zwischenspeicher: der Inhalt hängt vom Stand der Con ab (z. B. Pinnwand geschlossen)
      res.headers.set('cache-control', 'no-store'); res.headers.delete('etag'); res.headers.delete('last-modified');
      return res;
    }
    // Normalerweise liefert Cloudflare die Dateien direkt aus; das hier ist nur die Rückfallebene.
    return env.ASSETS.fetch(req);
}

export default {
  async fetch(req: Request, raw: Env, ctx: ExecutionContext): Promise<Response> {
    const env = counted(raw); // selbst gehostet: Verbrauch mitzählen
    if (env !== raw && new URL(req.url).hostname !== 'intern.invalid') tally({ requests: 1 }); // nicht die Selbstprüfung des Containers
    if (env.SELF_HOSTED) return secured(await handle(req, env, ctx)); // dort regelt der Vermittler https
    const url = new URL(req.url);
    if (plainAtCloudflare(req, url)) { // Passwörter und Allergien nie lesbar übertragen
      url.protocol = 'https:';
      return secured(url.pathname.startsWith('/api/') ? json({ error: t('Bitte öffne die Seite über die Adresse mit https://.', await langOf(req, env)) }, 403) : new Response(null, { status: 308, headers: { location: url.href } }));
    }
    return secured(await handle(req, env, ctx), url.protocol === 'https:');
  },
  /** Zwischenläufe nur für den Mailversand, nicht für Löschung, Archivierung oder sonstige Wartung. */
  async scheduled(ev: ScheduledController, raw: Env, ctx: ExecutionContext) {
    const env = counted(raw);
    if (env !== raw) { tally({ requests: 1 }); ctx.waitUntil(saveUsageNowAndThen(env).catch(e => taskFailed(env, 'Verbrauch speichern', e))); }
    const regular = regularRun(ev.scheduledTime);
    if (!regular) {
      ctx.waitUntil(backupTick(env, ev.scheduledTime).catch(e => taskFailed(env, 'Sicherung', e))); // eigener Lauf, einmal am Tag
      const { unlimited, until } = await turboStatus(env);
      if (!unlimited && !until) return;
    }
    ctx.waitUntil(withCurrency(env, async () => {
      // Ergebnisse auch ins Protokoll (als „System“) – nur wenn etwas passiert ist
      const sys = (area: string, what: string, r: { sent: number; failed: number }) => (r.sent || r.failed) ? logSystem(env, area, what + ': ' + r.sent + ' verschickt' + (r.failed ? ', ' + r.failed + ' fehlgeschlagen' : '')) : undefined;
      try { const r = await processMailings(env); if (r.sent || r.failed) console.log('Rundmail', JSON.stringify(r)); await sys('Rundmail', 'Rundmail (zeitgesteuert)', r); } catch (e) { await taskFailed(env, 'Rundmail', e); }
      try { const r = await processInvites(env); if (r.sent || r.failed) console.log('Einladungen', JSON.stringify(r)); await sys('Einladungen', 'Einladungen (zeitgesteuert)', r); } catch (e) { await taskFailed(env, 'Einladungen', e); }
      try { const r = await processReminders(env); if (r.sent || r.failed) console.log('Erinnerungen', JSON.stringify(r)); } catch (e) { await taskFailed(env, 'Erinnerungen', e); } // je Con im Protokoll (invites.ts)
      try { const r = await processAccess(env); if (r.sent || r.failed) console.log('Zugang', JSON.stringify(r)); await sys('Anmeldung', 'Pinnwand-Zugänge (zeitgesteuert)', r); } catch (e) { await taskFailed(env, 'Zugang', e); }
      if (!regular) return;
      try { await heartbeat(env); } catch (e) { console.error('Lebenszeichen', e); }
      try { await recheckMail(env); const r = await processReports(env); if (r.sent || r.failed) console.log('Datenauskunft', JSON.stringify(r)); await sys('Datenauskunft', 'Datenauskünfte (nachgeholt)', r); } catch (e) { await taskFailed(env, 'Datenauskunft', e); }
      try { const r = await processFreshLinks(env); if (r.sent || r.failed) console.log('Frische Links', JSON.stringify(r)); await sys('Anmeldung', 'Frische Anmelde-Links vor der Con (zeitgesteuert)', r); } catch (e) { await taskFailed(env, 'Frische Anmelde-Links', e); }
      try { const n = await autoArchive(env); if (n) { console.log('Archiviert', n); await logSystem(env, 'Cons', n + (n === 1 ? ' Con' : ' Cons') + ' automatisch archiviert (eine Woche nach dem Ende)'); } } catch (e) { await taskFailed(env, 'Archiv', e); }
      try { const gone = await autoDeleteArchived(env); if (gone.length) { console.log('Archiv gelöscht', gone.join(', ')); await logSystem(env, 'Cons', 'Archivierte Cons automatisch gelöscht: ' + gone.join(', ')); } } catch (e) { await taskFailed(env, 'Archiv löschen', e); }
      try { const done = await autoPurge(env); if (done.length) console.log('Automatisch gelöscht', done.join('; ')); } catch (e) { await taskFailed(env, 'Automatisch löschen', e); } // je Con im Protokoll (purge.ts)
      try { const r = await retentionSweep(env); if (r.invoices || r.payments) { console.log('Aufbewahrungsfrist', JSON.stringify(r)); await logSystem(env, 'Rechnungen', 'Aufbewahrungsfrist abgelaufen, automatisch gelöscht: ' + r.invoices + (r.invoices === 1 ? ' Rechnung, ' : ' Rechnungen, ') + r.payments + (r.payments === 1 ? ' Zahlungsunterlage' : ' Zahlungsunterlagen')); } } catch (e) { await taskFailed(env, 'Aufbewahrungsfrist', e); }
      try { await processAccountPurge(env); } catch (e) { await taskFailed(env, 'Konten löschen', e); } // nach X Jahren ohne Nutzung (Einstellung)
      await scheduledModules(env); // z. B. Protokoll: alte Einträge löschen
      try { await pruneSeeks(env); } catch (e) { await taskFailed(env, 'Spielpartner (abgelaufen)', e); }
      try { await kickAllReminders(env); } catch (e) { await taskFailed(env, 'Erinnerungen (Push)', e); } // Sicherheitsnetz: Wecker der Live-Objekte
      // Datensparsamkeit: Sperr-Einträge (enthalten IP-Adressen) und alte Tageszähler nach 24 Stunden löschen
      try { await env.DB.prepare('DELETE FROM lockouts WHERE locked_until < ?1 AND last_ms < ?1').bind(Date.now() - 864e5).run(); } catch (e) { await taskFailed(env, 'Aufräumen', e); }
    }));
  },
} satisfies ExportedHandler<Env>;
