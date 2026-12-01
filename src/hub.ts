import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';

/**
 * Live-Verbindung je Con: Handys halten eine WebSocket-Verbindung; nach jeder Änderung schickt der Worker
 * notify(rev) und alle bekommen sofort {rev}. Mit der Hibernation-API kostet eine ruhende Verbindung nichts;
 * ausgehende Nachrichten sind kostenlos (Free-Plan: zählt nur das Verbinden und notify).
 */
export class ConHub extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Nur WebSocket.', { status: 426 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    const rev = Number(new URL(req.url).searchParams.get('rev')) || 0;
    pair[1].send(JSON.stringify({ hello: true, rev }));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  /** Neuer Stand → an alle verbundenen Geräte. */
  async notify(rev: number, payload?: string): Promise<number> {
    const msg = payload || JSON.stringify({ rev }), all = this.ctx.getWebSockets();
    for (const ws of all) { try { ws.send(msg); } catch { /* geschlossen */ } }
    return all.length;
  }
  /** Nur an die Geräte der genannten Personen: „Du hast eine neue Nachricht“ (ohne Inhalt). */
  async notifyPersons(ids: string[]): Promise<number> {
    let n = 0;
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as { persons?: string[] } | null;
      if (att?.persons?.some(p => ids.includes(p))) { try { ws.send('{"inbox":true}'); n++; } catch { /* geschlossen */ } }
    }
    return n;
  }
  async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) {
    if (msg === 'ping') { ws.send('pong'); return; } // Lebenszeichen der App (eingehend zählt 20:1)
    // Die App meldet, welche Personen auf diesem Gerät angemeldet sind (Personen-IDs sind ohnehin öffentlich).
    try {
      const m = JSON.parse(String(msg));
      if (Array.isArray(m.persons)) ws.serializeAttachment({ persons: m.persons.slice(0, 10).map(String) });
    } catch { /* unbekannt */ }
  }
  async webSocketClose(ws: WebSocket, code: number) { try { ws.close(code, 'bye'); } catch { /* schon zu */ } }
  async webSocketError() { /* nichts zu tun */ }
}
