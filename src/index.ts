import type { Env } from './env';
import { handleApi } from './api';
import { errorResponse } from './http';
import { processInvites } from './invites';
import { processMailings } from './rundmail';
import { processAccess } from './accounts';
import { autoArchive, autoDeleteArchived } from './con';
import { iconSvg, palette, themeCss, themeOf } from './theme';

export { ConHub } from './hub';

/** Seite für eine Con-Adresse, die es nicht gibt (Tippfehler, gelöschte Con). */
function notFoundPage(): Response {
  const html = '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">' +
    '<title>Con nicht gefunden</title><link rel="stylesheet" href="/style.css"></head><body>' +
    '<main style="max-width:520px;margin:12vh auto;padding:28px 16px;text-align:center;display:grid;gap:14px">' +
    '<div style="font-size:48px" aria-hidden="true">🔍</div><h1 style="margin:0;font-size:24px">Diese Con gibt es nicht</h1>' +
    '<p class="help" style="margin:0">Vielleicht ist die Adresse vertippt, oder die Con wurde gelöscht. Auf der Startseite stehen alle aktuellen Cons.</p>' +
    '<a class="btn btn-primary" href="/" style="justify-self:center">Zur Startseite</a></main></body></html>';
  return new Response(html, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
}
async function conManifest(env: Env, slug: string): Promise<Response> {
  const c = await env.DB.prepare("SELECT name, settings FROM cons WHERE slug = ? AND status != 'draft'").bind(slug).first<{ name: string; settings: string }>();
  const name = c ? c.name : 'Spieltisch-Pinnwand', start = '/c/' + slug;
  return new Response(JSON.stringify({
    id: start, name, short_name: name.length > 12 ? 'Pinnwand' : name, start_url: start, scope: start, display: 'standalone', lang: 'de',
    background_color: '#0d1511', theme_color: palette(themeOf(themeFrom(c?.settings))).base,
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
  }), { headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'no-cache' } });
}

/** Farbschema aus den gespeicherten Einstellungen einer Con (ohne die ganze Zeile zu deuten). */
function themeFrom(settings?: string | null): string {
  try { return themeOf(JSON.parse(settings || '{}').theme); } catch { return themeOf(''); }
}
const conTheme = async (env: Env, slug: string) =>
  themeFrom((await env.DB.prepare('SELECT settings FROM cons WHERE slug = ?').bind(slug).first<{ settings: string }>())?.settings);

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await handleApi(req, { ...env, CTX: ctx, ORIGIN: url.origin }); }
      catch (e) { return errorResponse(e); }
    }
    // Pinnwand einer Con: /c/<kürzel> liefert immer dieselbe Seite (con.html); sie liest das Kürzel aus der Adresse.
    const cm = url.pathname.match(/^\/c\/([a-z0-9-]{3,40})\/manifest\.webmanifest$/);
    if (cm) return conManifest(env, cm[1]);
    // Farbschema der Con: Symbol (Logo/Favicon) und CSS, für Live-Wechsel nach dem Speichern auch einzeln abrufbar
    const ca = url.pathname.match(/^\/c\/([a-z0-9-]{3,40})\/(icon\.svg|theme\.css)$/);
    if (ca) {
      const t = url.searchParams.get('t') ? themeOf(url.searchParams.get('t')) : await conTheme(env, ca[1]);
      const svg = ca[2] === 'icon.svg';
      return new Response(svg ? iconSvg(t) : themeCss(t), { headers: {
        'content-type': svg ? 'image/svg+xml' : 'text/css; charset=utf-8',
        'cache-control': url.searchParams.get('t') ? 'public, max-age=86400' : 'no-cache' } });
    }
    const cp = url.pathname.match(/^\/c\/([a-z0-9-]{3,40})(\/verwaltung|\/anmeldung)?\/?$/);
    if (cp) {
      // Unbekanntes Kürzel: nur ein Hinweis mit Rückweg – keine Pinnwand, keine Eingabefelder
      if (!(await env.DB.prepare('SELECT 1 AS x FROM cons WHERE slug = ?').bind(cp[1]).first())) return notFoundPage();
      const [page, theme] = await Promise.all([env.ASSETS.fetch(new Request(new URL(cp[2] || '/con', url.origin), req)), conTheme(env, cp[1])]);
      const icon = '/c/' + cp[1] + '/icon.svg?t=' + encodeURIComponent(theme), css = themeCss(theme);
      // Eigenes Manifest je Con: Die App auf dem Home-Bildschirm startet direkt diese Con (und bekommt Push).
      // Farbschema gleich in die Seite, damit nichts erst grün aufblitzt.
      const res = new HTMLRewriter()
        .on('link[rel="manifest"]', { element: e => { e.setAttribute('href', '/c/' + cp[1] + '/manifest.webmanifest'); } })
        .on('link[rel="icon"]', { element: e => { e.setAttribute('href', icon); } })
        .on('img#con-logo', { element: e => { e.setAttribute('src', icon); } })
        .on('meta[name="theme-color"]', { element: e => { e.setAttribute('content', palette(theme).base); } })
        .on('head', { element: e => { e.append('<style id="con-theme" data-theme-key="' + theme + '">' + css + '</style>', { html: true }); } })
        .transform(new Response(page.body, page));
      res.headers.set('cache-control', 'no-cache'); // immer beim Server nachfragen, damit Updates sofort ankommen
      return res;
    }
    // Normalerweise liefert Cloudflare die Dateien direkt aus; das hier ist nur die Rückfallebene.
    return env.ASSETS.fetch(req);
  },
  /** Zeitgesteuert (alle 20 Minuten): wartende Rundmails, dann Einladungen in kleinen Portionen verschicken. */
  async scheduled(_ev: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil((async () => {
      try { const r = await processMailings(env); if (r.sent || r.failed) console.log('Rundmail', JSON.stringify(r)); } catch (e) { console.error('Rundmail', e); }
      try { const r = await processInvites(env); if (r.sent || r.failed) console.log('Einladungen', JSON.stringify(r)); } catch (e) { console.error('Einladungen', e); }
      try { const r = await processAccess(env); if (r.sent || r.failed) console.log('Zugang', JSON.stringify(r)); } catch (e) { console.error('Zugang', e); }
      try { const n = await autoArchive(env); if (n) console.log('Archiviert', n); } catch (e) { console.error('Archiv', e); }
      try { const gone = await autoDeleteArchived(env); if (gone.length) console.log('Archiv gelöscht', gone.join(', ')); } catch (e) { console.error('Archiv löschen', e); }
      // Datensparsamkeit: Sperr-Einträge (enthalten IP-Adressen) und alte Tageszähler nach 24 Stunden löschen
      try { await env.DB.prepare('DELETE FROM lockouts WHERE locked_until < ?1 AND last_ms < ?1').bind(Date.now() - 864e5).run(); } catch (e) { console.error('Aufräumen', e); }
    })());
  },
} satisfies ExportedHandler<Env>;
