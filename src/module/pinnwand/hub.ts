import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../../env';
import { type PushMsg, type PushSub, pushSubs } from './push';

const PUSH_BATCH = 40; // Free-Plan: höchstens 50 Unteranfragen je Aufruf – größere Mengen in Portionen per Alarm
/** at: frühestens dann senden; pollId: nur, wenn diese Essensabfrage dann noch existiert und eingeschaltet ist */
type PushJob = { conId: string; msg: PushMsg; origin: string; after: string; at?: number; pollId?: string };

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
    // Beim Verbinden geprüft (conapi.ts): Orga/Admin oder angemeldete Person dieser Con – bekommt auch bei geschlossener Pinnwand die Daten
    pair[1].serializeAttachment({ viewer: req.headers.get('x-cv-viewer') === '1', persons: [] });
    const rev = Number(new URL(req.url).searchParams.get('rev')) || 0;
    pair[1].send(JSON.stringify({ hello: true, rev }));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  /**
   * Neuer Stand → an alle verbundenen Geräte. Bei vielen Änderungen kurz hintereinander (z. B. Ansturm beim Anmeldestart)
   * geht höchstens eine Nachricht pro Sekunde raus – immer mit dem neuesten Stand. Spart den Handys mobile Daten.
   */
  private pending: string | null = null;
  private pendingClosed = false;
  private lastSent = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  async notify(rev: number, payload?: string, closed = false): Promise<number> {
    this.pending = payload || JSON.stringify({ rev }); this.pendingRev = rev; this.pendingClosed = closed;
    const wait = this.lastSent + 1000 - Date.now();
    if (wait <= 0) return this.flush();
    if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.flush(); }, wait);
    return 0;
  }
  private pendingRev = 0;
  private flush(): number {
    const msg = this.pending; this.pending = null;
    if (!msg) return 0;
    this.lastSent = Date.now();
    const all = this.ctx.getWebSockets();
    // Geschlossene Pinnwand: volle Daten nur an berechtigte Geräte; alle anderen nur „neu laden“ (→ Zugangsseite)
    const bare = JSON.stringify({ rev: this.pendingRev });
    for (const ws of all) {
      const att = ws.deserializeAttachment() as { viewer?: boolean } | null;
      try { ws.send(this.pendingClosed && !att?.viewer ? bare : msg); } catch { /* geschlossen */ }
    }
    return all.length;
  }
  /** Zugang beendet (Storno, gelöscht): alle Geräte neu verbinden lassen – dabei wird die Berechtigung neu geprüft. */
  async reauth(): Promise<number> {
    const all = this.ctx.getWebSockets();
    for (const ws of all) { try { ws.close(4001, 'Zugang neu prüfen'); } catch { /* schon zu */ } }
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
      if (Array.isArray(m.persons)) { const att = (ws.deserializeAttachment() || {}) as { viewer?: boolean }; ws.serializeAttachment({ viewer: !!att.viewer, persons: m.persons.slice(0, 10).map(String) }); }
    } catch { /* unbekannt */ }
  }
  /** Push an alle Geräte der Con (z. B. Mitteilung der Orga). Je Gerät einmal; in Portionen über Alarme verschickt. */
  async pushAll(conId: string, msg: PushMsg, origin: string, opt: { at?: number; pollId?: string } = {}): Promise<void> {
    let jobs = (await this.ctx.storage.get<PushJob[]>('pushJobs')) || [];
    if (opt.pollId) jobs = jobs.filter(j => j.pollId !== opt.pollId || j.after); // ältere, noch nicht begonnene Push zur selben Abfrage ersetzen
    jobs.push({ conId, msg, origin, after: '', ...opt });
    jobs.sort((a, b) => (a.at || 0) - (b.at || 0));
    await this.ctx.storage.put('pushJobs', jobs.slice(-50));
    await this.schedule(jobs);
  }
  private async schedule(jobs: PushJob[]) {
    if (!jobs.length) return;
    const when = Math.max(Date.now(), jobs[0].at || 0), cur = await this.ctx.storage.getAlarm();
    if (!cur || cur > when) await this.ctx.storage.setAlarm(when);
  }
  async alarm() {
    const jobs = (await this.ctx.storage.get<PushJob[]>('pushJobs')) || [];
    const j = jobs[0];
    if (!j) return;
    if ((j.at || 0) > Date.now()) { await this.ctx.storage.setAlarm(j.at!); return; }
    if (j.pollId && !j.after) { // geplante Essensabfrage: gibt es sie noch und ist sie eingeschaltet?
      const p = await this.env.DB.prepare('SELECT active FROM meal_polls WHERE id = ?').bind(j.pollId).first<{ active: number }>();
      if (!p || !p.active) { jobs.shift(); await this.ctx.storage.put('pushJobs', jobs); await this.schedule(jobs); return; }
    }
    try {
      const { results } = await this.env.DB.prepare(`SELECT endpoint, MIN(token_hash) AS token_hash, p256dh, auth FROM push_subs
          WHERE con_id = ? AND endpoint > ? GROUP BY endpoint ORDER BY endpoint LIMIT ?`).bind(j.conId, j.after, PUSH_BATCH).all<PushSub>();
      await pushSubs(this.env, results, j.msg, j.origin);
      if (results.length === PUSH_BATCH) j.after = results[results.length - 1].endpoint; else jobs.shift();
    } catch (e) { console.error('pushAll', e); jobs.shift(); }
    await this.ctx.storage.put('pushJobs', jobs);
    if (jobs.length) await this.ctx.storage.setAlarm(Math.max(Date.now() + 200, jobs[0].at || 0));
  }
  async webSocketClose(ws: WebSocket, code: number) { try { ws.close(code, 'bye'); } catch { /* schon zu */ } }
  async webSocketError() { /* nichts zu tun */ }
}
