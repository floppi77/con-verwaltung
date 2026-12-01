import type { Env } from './env';
import { handleApi } from './api';
import { errorResponse } from './http';

export { ConHub } from './hub';

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await handleApi(req, env); }
      catch (e) { return errorResponse(e); }
    }
    // Pinnwand einer Con: /c/<kürzel> liefert immer dieselbe Seite (con.html); sie liest das Kürzel aus der Adresse.
    if (/^\/c\/[a-z0-9-]{3,40}\/?$/.test(url.pathname)) {
      const page = await env.ASSETS.fetch(new Request(new URL('/con', url.origin), req));
      const res = new Response(page.body, page);
      res.headers.set('cache-control', 'no-cache'); // immer beim Server nachfragen, damit Updates sofort ankommen
      return res;
    }
    // Normalerweise liefert Cloudflare die Dateien direkt aus; das hier ist nur die Rückfallebene.
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
