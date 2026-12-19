import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../../env';
import { type PushMsg, type PushSub, pushSubs } from './push';
import { REMINDER_BATCH, dueReminders, nextReminderMs, sendReminder } from './benachrichtigungen';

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
   * geht höchstens eine Nachricht pro Sekunde raus (Turbo: vier) – immer mit dem neuesten Stand.
   */
  private pending: string | null = null;
  private pendingClosed = false;
  private lastSent = 0;
  private lastAudience = 0;
  private nextSend = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  async notify(rev: number, payload?: string, closed = false, turbo = false): Promise<number> {
    this.reminderSoon();
    this.pending = payload || JSON.stringify({ rev }); this.pendingRev = rev; this.pendingClosed = closed;
    // Bei großen Gruppen dominiert der Versand der kompletten Pinnwand. Nicht für jede
    // Änderung alle WebSockets aufzählen: die Größe der letzten Aussendung genügt.
    const due = this.lastSent + (turbo && this.lastAudience <= 150 ? 250 : 1000);
    if (this.timer && this.nextSend === due) return 0;
    const wait = due - Date.now();
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (wait <= 0) return this.flush();
    this.nextSend = due;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, wait);
    return 0;
  }
  private pendingRev = 0;
  private flush(): number {
    const msg = this.pending; this.pending = null;
    if (!msg) return 0;
    this.lastSent = Date.now();
    const all = this.ctx.getWebSockets();
    this.lastAudience = all.length;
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
    await this.armAt(Math.max(Date.now(), jobs[0].at || 0));
  }
  /** Wecker stellen, wenn er noch nicht oder später steht (ein Wecker für Push-Aufträge und Erinnerungen). */
  private async armAt(when: number) {
    const cur = await this.ctx.storage.getAlarm();
    if (!cur || cur > when) await this.ctx.storage.setAlarm(when);
  }

  /* ---------- Erinnerungen vor eigenen Partien ---------- */
  /** Erinnerungen für diese Con einschalten (nach dem Speichern der Einstellung, und im 20-Minuten-Takt als Sicherheitsnetz). */
  async kickReminders(conId: string): Promise<void> {
    if ((await this.ctx.storage.get<string>('remCon')) !== conId) await this.ctx.storage.put('remCon', conId);
    const now = Date.now();
    if ((await this.unsent(await dueReminders(this.env, conId, now))).length) { await this.armAt(now); return; }
    const next = await nextReminderMs(this.env, conId, now);
    if (next != null) await this.armAt(next);
  }
  private remKey = (d: { person_id: string; table_id: string; start_ms: number }) => 'rem:' + d.person_id + ':' + d.table_id + ':' + d.start_ms;
  /** Nur die noch nicht verschickten (Merkzettel im Speicher des Live-Objekts). */
  private async unsent<T extends { person_id: string; table_id: string; start_ms: number }>(due: T[]): Promise<T[]> {
    const keys = due.map(this.remKey), sent = new Set<string>();
    for (let i = 0; i < keys.length; i += 128) (await this.ctx.storage.get(keys.slice(i, i + 128))).forEach((_, k) => sent.add(k));
    return due.filter((_, i) => !sent.has(keys[i]));
  }
  /** Nach einer Änderung (Partie verlegt, jemand steigt ein …): Wecker neu berechnen – höchstens alle 2 Sekunden. */
  private remTimer: ReturnType<typeof setTimeout> | null = null;
  private reminderSoon() {
    if (this.remTimer) return;
    this.remTimer = setTimeout(() => {
      this.remTimer = null;
      this.ctx.storage.get<string>('remCon').then(c => c ? this.kickReminders(c) : undefined).catch(e => console.error('reminders', e));
    }, 2000);
  }
  /** Fällige Erinnerungen verschicken – je Person und Partie (und Startzeit) nur einmal. true: es sind noch welche übrig. */
  private async sendDueReminders(): Promise<boolean> {
    const conId = await this.ctx.storage.get<string>('remCon');
    if (!conId) return false;
    const con = await this.env.DB.prepare('SELECT slug, time_zone FROM cons WHERE id = ?').bind(conId).first<{ slug: string; time_zone: string }>();
    if (!con) { await this.ctx.storage.delete('remCon'); return false; }
    const now = Date.now(), todo = await this.unsent(await dueReminders(this.env, conId, now));
    const batch = todo.slice(0, REMINDER_BATCH);
    for (const d of batch) {
      // erst merken, dann senden: lieber eine Erinnerung verpassen als doppelt schicken
      await this.ctx.storage.put(this.remKey(d), d.start_ms);
      try { await sendReminder(this.env, con, d, now); } catch (e) { console.error('reminder', e); }
    }
    // Aufräumen: Merkzettel von Partien, die seit einem Tag vorbei sind
    const old = [...(await this.ctx.storage.list<number>({ prefix: 'rem:', limit: 500 })).entries()].filter(([, v]) => v < now - 864e5).map(([k]) => k).slice(0, 128);
    if (old.length) await this.ctx.storage.delete(old);
    return todo.length > batch.length;
  }

  async alarm() {
    let more = false;
    try { more = await this.sendDueReminders(); } catch (e) { console.error('reminders', e); }
    const jobs = (await this.ctx.storage.get<PushJob[]>('pushJobs')) || [];
    let nextJob: number | null = null;
    const j = jobs[0];
    if (j && (j.at || 0) > Date.now()) nextJob = j.at!;
    else if (j) {
      let skip = false;
      if (j.pollId && !j.after) { // geplante Essensabfrage: gibt es sie noch und ist sie eingeschaltet?
        const p = await this.env.DB.prepare('SELECT active FROM meal_polls WHERE id = ?').bind(j.pollId).first<{ active: number }>();
        if (!p || !p.active) { jobs.shift(); skip = true; }
      }
      if (!skip) {
        try {
          const { results } = await this.env.DB.prepare(`SELECT endpoint, MIN(token_hash) AS token_hash, p256dh, auth FROM push_subs
              WHERE con_id = ? AND endpoint > ? GROUP BY endpoint ORDER BY endpoint LIMIT ?`).bind(j.conId, j.after, PUSH_BATCH).all<PushSub>();
          await pushSubs(this.env, results, j.msg, j.origin);
          if (results.length === PUSH_BATCH) j.after = results[results.length - 1].endpoint; else jobs.shift();
        } catch (e) { console.error('pushAll', e); jobs.shift(); }
      }
      await this.ctx.storage.put('pushJobs', jobs);
      if (jobs.length) nextJob = skip ? Math.max(Date.now(), jobs[0].at || 0) : Math.max(Date.now() + 200, jobs[0].at || 0);
    }
    let nextRem: number | null = null;
    const conId = await this.ctx.storage.get<string>('remCon');
    if (more) nextRem = Date.now() + 200;
    else if (conId) { try { nextRem = await nextReminderMs(this.env, conId, Date.now()); } catch (e) { console.error('reminders', e); } }
    const when = [nextJob, nextRem].filter((x): x is number => x != null);
    if (when.length) await this.ctx.storage.setAlarm(Math.min(...when));
  }
  async webSocketClose(ws: WebSocket, code: number) { try { ws.close(code, 'bye'); } catch { /* schon zu */ } }
  async webSocketError() { /* nichts zu tun */ }
}
