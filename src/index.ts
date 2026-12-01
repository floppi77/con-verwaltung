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
    // Normalerweise liefert Cloudflare die Dateien direkt aus; das hier ist nur die Rückfallebene.
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
