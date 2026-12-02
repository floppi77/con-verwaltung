import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';
import { type PushMsg, type PushSub, pushSubs } from './push';

const PUSH_BATCH = 40; // Free-Plan: höchstens 50 Unteranfragen je Aufruf – größere Mengen in Portionen per Alarm
type PushJob = { conId: string; msg: PushMsg; origin: string; after: string };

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
  /**
   * Neuer Stand → an alle verbundenen Geräte. Bei vielen Änderungen kurz hintereinander (z. B. Ansturm beim Anmeldestart)
   * geht höchstens eine Nachricht pro Sekunde raus – immer mit dem neuesten Stand. Spart den Handys mobile Daten.
   */
  private pending: string | null = null;
  private lastSent = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  async notify(rev: number, payload?: string): Promise<number> {
    this.pending = payload || JSON.stringify({ rev });
    const wait = this.lastSent + 1000 - Date.now();
    if (wait <= 0) return this.flush();
    if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.flush(); }, wait);
    return 0;
  }
  private flush(): number {
    const msg = this.pending; this.pending = null;
    if (!msg) return 0;
    this.lastSent = Date.now();
    const all = this.ctx.getWebSockets();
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
  /** Push an alle Geräte der Con (z. B. Mitteilung der Orga). Je Gerät einmal; in Portionen über Alarme verschickt. */
  async pushAll(conId: string, msg: PushMsg, origin: string): Promise<void> {
    const jobs = (await this.ctx.storage.get<PushJob[]>('pushJobs')) || [];
    jobs.push({ conId, msg, origin, after: '' });
    await this.ctx.storage.put('pushJobs', jobs.slice(-20));
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now());
  }
  async alarm() {
    const jobs = (await this.ctx.storage.get<PushJob[]>('pushJobs')) || [];
    const j = jobs[0];
    if (!j) return;
    try {
      const { results } = await this.env.DB.prepare(`SELECT endpoint, MIN(token_hash) AS token_hash, p256dh, auth FROM push_subs
          WHERE con_id = ? AND endpoint > ? GROUP BY endpoint ORDER BY endpoint LIMIT ?`).bind(j.conId, j.after, PUSH_BATCH).all<PushSub>();
      await pushSubs(this.env, results, j.msg, j.origin);
      if (results.length === PUSH_BATCH) j.after = results[results.length - 1].endpoint; else jobs.shift();
    } catch (e) { console.error('pushAll', e); jobs.shift(); }
    await this.ctx.storage.put('pushJobs', jobs);
    if (jobs.length) await this.ctx.storage.setAlarm(Date.now() + 200);
  }
  async webSocketClose(ws: WebSocket, code: number) { try { ws.close(code, 'bye'); } catch { /* schon zu */ } }
  async webSocketError() { /* nichts zu tun */ }
}
