import type { Env } from './env';
import { handleApi } from './api';
import { errorResponse } from './http';

export { ConHub } from './hub';

async function conManifest(env: Env, slug: string): Promise<Response> {
  const c = await env.DB.prepare("SELECT name FROM cons WHERE slug = ? AND status != 'draft'").bind(slug).first<{ name: string }>();
  const name = c ? c.name : 'Spieltisch-Pinnwand', start = '/c/' + slug;
  return new Response(JSON.stringify({
    id: start, name, short_name: name.length > 12 ? 'Pinnwand' : name, start_url: start, scope: start, display: 'standalone', lang: 'de',
    background_color: '#0d1511', theme_color: '#1e6b3c',
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
  }), { headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'no-cache' } });
}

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
    const cp = url.pathname.match(/^\/c\/([a-z0-9-]{3,40})\/?$/);
    if (cp) {
      const page = await env.ASSETS.fetch(new Request(new URL('/con', url.origin), req));
      // Eigenes Manifest je Con: Die App auf dem Home-Bildschirm startet direkt diese Con (und bekommt Push).
      const res = new HTMLRewriter().on('link[rel="manifest"]', { element: e => { e.setAttribute('href', '/c/' + cp[1] + '/manifest.webmanifest'); } }).transform(new Response(page.body, page));
      res.headers.set('cache-control', 'no-cache'); // immer beim Server nachfragen, damit Updates sofort ankommen
      return res;
    }
    // Normalerweise liefert Cloudflare die Dateien direkt aus; das hier ist nur die Rückfallebene.
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
