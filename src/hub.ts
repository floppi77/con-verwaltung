import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';

/**
 * Live-Verbindung je Con (WebSocket mit Hibernation). Wird in Phase 4 gefüllt;
 * schon jetzt angelegt, damit Cloudflare die Klasse beim ersten Veröffentlichen einrichtet.
 */
export class ConHub extends DurableObject<Env> {
  async fetch(): Promise<Response> {
    return new Response('Noch nicht in Gebrauch.', { status: 501 });
  }
}
