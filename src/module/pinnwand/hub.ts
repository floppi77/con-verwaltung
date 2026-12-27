import { taskFailed } from '../../stoerungen';
import { counted, tally } from '../../zaehler';
import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../../env';
import { type PushMsg, type PushSub, pushSubs } from './push';
import { type ConRow, authViewer, boardClosed } from '../../con';
import { sha256Hex } from '../../crypto';
import { TURBO_SQL, turboLeft } from '../../turbo';
import { type BoardPart, boardText, buildPart, partFits } from './board';
import { REMINDER_BATCH, dueReminders, nextReminderMs, sendReminder } from './benachrichtigungen';

const PUSH_BATCH = 40; // Free-Plan: höchstens 50 Unteranfragen je Aufruf – größere Mengen in Portionen per Alarm
const MAX_JOBS = 500; // so viele Aufträge stehen in der Praxis nie an; darüber wird der neue abgelehnt und gemeldet, nie ein alter verworfen
const RETRY_MS = [30e3, 120e3, 600e3]; // Versand gestört: neue Versuche, danach Meldung im Überblick
/** at: frühestens dann senden; pollId: nur, wenn diese Essensabfrage dann noch existiert und eingeschaltet ist; after: bis zu diesem Gerät schon verschickt */
type PushJob = { id: string; conId: string; msg: PushMsg; origin: string; after: string; at?: number; pollId?: string; tries?: number };
/** Was sich das Live-Objekt je Verbindung merkt. waiting: bei geschlossener Pinnwand verbunden und noch nicht angemeldet – bekommt nichts. */
type Conn = { con: string; viewer: boolean; waiting: boolean; keys: string[]; n: number };

/**
 * Live-Verbindung je Con: Handys halten eine WebSocket-Verbindung; nach jeder Änderung ruft der Worker notify(con) und alle
 * bekommen sofort den neuen Stand. Mit der Hibernation-API kostet eine ruhende Verbindung nichts; ausgehende Nachrichten sind
 * kostenlos (Free-Plan: zählt nur das Verbinden und notify).
 * Anmelden: Zugangsschlüssel kommen als erste Nachricht über die Verbindung, nie in der Adresse (Adressen landen in Protokollen).
 */
export class ConHub extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) { super(ctx, env); this.env = counted(env); } // selbst gehostet: Verbrauch mitzählen
  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Nur WebSocket.', { status: 426 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ con: req.headers.get('x-cv-con') || '', viewer: false, waiting: req.headers.get('x-cv-closed') === '1', keys: [], n: 0 } satisfies Conn);
    const rev = Number(req.headers.get('x-cv-rev')) || 0; // aktueller Stand: Das Gerät lädt nach, falls sich seit seinem Abruf etwas geändert hat
    pair[1].send(JSON.stringify({ hello: true, rev }));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  private conn = (ws: WebSocket) => (ws.deserializeAttachment() || { con: '', viewer: false, waiting: true, keys: [], n: 0 }) as Conn;
  /**
   * Es gibt einen neuen Stand. Bei vielen Änderungen kurz hintereinander (z. B. Ansturm beim Anmeldestart) geht höchstens eine
   * Nachricht pro Sekunde raus (Turbo: vier). Die Pinnwand wird erst dafür zusammengestellt: zehn Änderungen in einer Sekunde
   * kosten so einmal Lesen statt zehnmal, und ist niemand verbunden, gar nichts.
   */
  private conId = '';
  private dirty = false;
  private sending = false;
  private turbo = false;
  private lastSent = 0;
  private lastAudience = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  async notify(conId: string): Promise<void> {
    this.conId = conId; this.dirty = true;
    this.reminderSoon();
    await this.next();
  }
  private async next(): Promise<void> {
    if (!this.dirty || this.timer || this.sending) return; // der anstehende Versand nimmt den neuesten Stand mit
    const wait = this.lastSent + (this.turbo && this.lastAudience <= 150 ? 250 : 1000) - Date.now();
    if (wait <= 0) return this.flush();
    this.timer = setTimeout(() => { this.timer = null; this.ctx.waitUntil(this.flush()); }, wait);
  }
  private async flush(): Promise<void> {
    this.sending = true; this.dirty = false; this.lastSent = Date.now();
    try {
      const all = this.ctx.getWebSockets();
      this.lastAudience = all.length;
      if (!all.length) return;
      const con = await this.env.DB.prepare(`SELECT *, (${TURBO_SQL}) AS turbo_until FROM cons WHERE id = ?`).bind(this.conId).first<ConRow>();
      if (!con) return;
      this.turbo = turboLeft(con.turbo_until) > 0;
      const closed = await boardClosed(this.env, con), bare = JSON.stringify({ rev: con.rev });
      let msg = bare;
      try { const b = '{"rev":' + con.rev + ',"board":' + await boardText(this.env, con, await this.part(con)) + '}'; if (b.length < 900_000) msg = b; }
      catch (e) { taskFailed(this.env, 'Live-Daten der Pinnwand', e); } // die Geräte holen den Stand dann selbst
      // Geschlossene Pinnwand: volle Daten nur an berechtigte Geräte; wer vorher schon da war, bekommt „neu laden“ (→ Zugangsseite)
      for (const ws of all) {
        const c = this.conn(ws);
        if (closed && !c.viewer && c.waiting) continue;
        try { ws.send(closed && !c.viewer ? bare : msg); } catch { /* geschlossen */ }
      }
    } catch (e) { taskFailed(this.env, 'Live-Daten der Pinnwand', e); }
    finally { this.sending = false; }
    await this.next(); // während des Zusammenstellens kam noch etwas dazu
  }
  /* ---------- Pinnwand je Stand nur einmal zusammenstellen ---------- */
  private last: BoardPart | null = null; // nur Arbeitsspeicher (siehe board.ts)
  private building: { rev: number; done: Promise<BoardPart> } | null = null;
  /** Für den Abruf: der Teil der Pinnwand, der mindestens auf diesem Stand ist. */
  async boardPart(conId: string, rev: number): Promise<BoardPart> {
    const last = this.last as BoardPart | null;
    if (partFits(last, conId, rev)) return last;
    const con = await this.env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(conId).first<ConRow>();
    if (!con) throw new Error('Con nicht gefunden');
    return this.part(con);
  }
  private async part(con: ConRow): Promise<BoardPart> {
    const last = this.last as BoardPart | null;
    if (partFits(last, con.id, con.rev)) return last;
    if (this.building && this.building.rev >= con.rev) return this.building.done; // viele gleichzeitig: alle warten auf denselben
    const job = { rev: con.rev, done: buildPart(this.env, con) };
    this.building = job;
    try { const p = await job.done; if ((this.last?.rev ?? 0) <= p.rev) this.last = p; return p; }
    finally { if (this.building === job) this.building = null; }
  }
  /** Zugang beendet (Storno, gelöscht): alle Geräte neu verbinden lassen – dabei wird die Berechtigung neu geprüft. */
  async reauth(): Promise<number> {
    const all = this.ctx.getWebSockets();
    for (const ws of all) { try { ws.close(4001, 'Zugang neu prüfen'); } catch { /* schon zu */ } }
    return all.length;
  }
  /** Nur an die Geräte, auf denen diese Personen angemeldet sind: „Du hast eine neue Nachricht“ (ohne Inhalt). Maßgeblich sind die
   *  jetzt gültigen Anmeldungen – eine Personen-ID allein (steht auf der Pinnwand) oder eine beendete Anmeldung genügt nicht. */
  async notifyPersons(conId: string, ids: string[]): Promise<number> {
    const all = this.ctx.getWebSockets(); if (!all.length) return 0;
    const { results } = await this.env.DB.prepare('SELECT token_hash FROM person_sessions WHERE con_id = ? AND person_id IN (SELECT value FROM json_each(?))').bind(conId, JSON.stringify(ids)).all<{ token_hash: string }>();
    const valid = new Set(results.map(r => r.token_hash));
    let n = 0;
    for (const ws of all) if (this.conn(ws).keys.some(k => valid.has(k))) { try { ws.send('{"inbox":true}'); n++; } catch { /* geschlossen */ } }
    return n;
  }
  async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) {
    if (this.env.SELF_HOSTED) tally({ live: 1 });
    if (msg === 'ping') { ws.send('pong'); return; } // Lebenszeichen der App (eingehend zählt 20:1)
    let m: { auth?: { persons?: unknown; orga?: unknown } };
    try { m = JSON.parse(String(msg)); } catch { return; }
    if (m?.auth && typeof m.auth === 'object') await this.auth(ws, m.auth);
  }
  /** Das Gerät meldet seine Anmeldungen (nach dem Verbinden und wenn sich daran etwas ändert). */
  private async auth(ws: WebSocket, a: { persons?: unknown; orga?: unknown }) {
    const c = this.conn(ws), n = c.n + 1;
    if (n > 40) { ws.close(4008, 'Zu viele Anfragen'); return; }
    const tokens = (Array.isArray(a.persons) ? a.persons : []).filter((t): t is string => typeof t === 'string' && t.length >= 20 && t.length <= 200 && /^[\w-]+$/.test(t)).slice(0, 10);
    const orga = typeof a.orga === 'string' && /^[\w-]{1,200}$/.test(a.orga) ? a.orga : '';
    ws.serializeAttachment({ ...c, viewer: false, keys: [], n } satisfies Conn);
    try {
      const con = await this.env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(c.con).first<ConRow>();
      if (!con) { ws.close(4003, 'Kein Zugang'); return; }
      const keys = await Promise.all(tokens.map(sha256Hex));
      const viewer = await authViewer(new Request('https://live.invalid/', { headers: { ...(orga ? { authorization: 'Bearer ' + orga } : {}), ...(tokens.length ? { 'x-viewer': tokens.join(',') } : {}) } }), this.env, con);
      const closed = !viewer && await boardClosed(this.env, con);
      if (this.conn(ws).n !== n) return; // inzwischen kam eine neuere Meldung
      ws.serializeAttachment({ con: c.con, viewer, waiting: c.waiting && !viewer, keys, n } satisfies Conn);
      if (closed) ws.close(4003, 'Kein Zugang');
      else if (viewer && c.waiting) ws.send(JSON.stringify({ rev: con.rev })); // geschlossene Pinnwand: jetzt darf das Gerät den aktuellen Stand kennen
    } catch (e) { taskFailed(this.env, 'Live-Verbindung', e); }
  }
  /** Push an alle Geräte der Con (z. B. Mitteilung der Orga). Je Gerät einmal; in Portionen über Alarme verschickt. */
  async pushAll(conId: string, msg: PushMsg, origin: string, opt: { at?: number; pollId?: string } = {}): Promise<void> {
    let jobs = await this.jobs();
    if (opt.pollId) jobs = jobs.filter(j => j.pollId !== opt.pollId || j.after); // ältere, noch nicht begonnene Push zur selben Abfrage ersetzen
    if (jobs.length >= MAX_JOBS) { taskFailed(this.env, 'Benachrichtigung an alle', new Error('Zu viele offene Aufträge')); return; }
    jobs.push({ id: crypto.randomUUID(), conId, msg, origin, after: '', ...opt });
    jobs.sort((a, b) => (a.at || 0) - (b.at || 0));
    await this.ctx.storage.put('pushJobs', jobs);
    await this.schedule(jobs);
  }
  /** Offene Aufträge. Immer frisch lesen und gleich wieder schreiben: Während des Versands können neue dazukommen. */
  private async jobs(): Promise<PushJob[]> {
    return ((await this.ctx.storage.get<PushJob[]>('pushJobs')) || []).map(j => j.id ? j : { ...j, id: j.msg.title + (j.at || 0) }); // vor 0.87.0 ohne Kennung
  }
  /** Einen Auftrag ändern (null: erledigt). */
  private async setJob(id: string, next: Partial<PushJob> | null): Promise<PushJob[]> {
    const jobs = (await this.jobs()).flatMap(j => j.id !== id ? [j] : next ? [{ ...j, ...next }] : []).sort((a, b) => (a.at || 0) - (b.at || 0));
    await this.ctx.storage.put('pushJobs', jobs);
    return jobs;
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
      this.ctx.storage.get<string>('remCon').then(c => c ? this.kickReminders(c) : undefined).catch(e => taskFailed(this.env, 'Erinnerungen (Push)', e));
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
      try { await sendReminder(this.env, con, d, now); } catch (e) { taskFailed(this.env, 'Erinnerungen (Push)', e); }
    }
    // Aufräumen: Merkzettel von Partien, die seit einem Tag vorbei sind
    const old = [...(await this.ctx.storage.list<number>({ prefix: 'rem:', limit: 500 })).entries()].filter(([, v]) => v < now - 864e5).map(([k]) => k).slice(0, 128);
    if (old.length) await this.ctx.storage.delete(old);
    return todo.length > batch.length;
  }

  async alarm() {
    let more = false;
    try { more = await this.sendDueReminders(); } catch (e) { taskFailed(this.env, 'Erinnerungen (Push)', e); }
    const j = (await this.jobs())[0];
    let nextJob: number | null = null;
    if (j) {
      let jobs: PushJob[] | null = null, skip = (j.at || 0) > Date.now(); // noch nicht dran
      if (!skip) {
        try {
          // geplante Essensabfrage: gibt es sie noch und ist sie eingeschaltet?
          const p = j.pollId && !j.after ? await this.env.DB.prepare('SELECT active FROM meal_polls WHERE id = ?').bind(j.pollId).first<{ active: number }>() : { active: 1 };
          if (!p?.active) { jobs = await this.setJob(j.id, null); skip = true; }
          else {
            const { results } = await this.env.DB.prepare(`SELECT endpoint, MIN(token_hash) AS token_hash, p256dh, auth FROM push_subs
                WHERE con_id = ? AND endpoint > ? GROUP BY endpoint ORDER BY endpoint LIMIT ?`).bind(j.conId, j.after, PUSH_BATCH).all<PushSub>();
            await pushSubs(this.env, results, j.msg, j.origin);
            jobs = await this.setJob(j.id, results.length === PUSH_BATCH ? { after: results[results.length - 1].endpoint, tries: 0 } : null);
          }
        } catch (e) {
          const tries = (j.tries || 0) + 1, wait = RETRY_MS[tries - 1];
          jobs = await this.setJob(j.id, wait ? { tries, at: Date.now() + wait } : null);
          if (!wait) taskFailed(this.env, 'Benachrichtigung an alle', e);
        }
      }
      jobs ||= await this.jobs();
      if (jobs.length) nextJob = Math.max(Date.now() + (skip ? 0 : 200), jobs[0].at || 0);
    }
    let nextRem: number | null = null;
    const conId = await this.ctx.storage.get<string>('remCon');
    if (more) nextRem = Date.now() + 200;
    else if (conId) { try { nextRem = await nextReminderMs(this.env, conId, Date.now()); } catch (e) { taskFailed(this.env, 'Erinnerungen (Push)', e); } }
    const when = [nextJob, nextRem].filter((x): x is number => x != null);
    if (when.length) await this.ctx.storage.setAlarm(Math.min(...when));
  }
  async webSocketClose(ws: WebSocket, code: number) { try { ws.close(code, 'bye'); } catch { /* schon zu */ } }
  async webSocketError() { /* nichts zu tun */ }
}
