import { env } from 'cloudflare:workers';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { call, con } from './hilfen-anmeldung';

/* Verbrauch bei Cloudflare: Schlüssel prüfen und sicher aufbewahren, Tageswerte zusammenzählen. Cloudflare ist hier nachgebaut. */
const DB = (env as any).DB, P = 'admin/verbrauch', KONTO = 'a1b2c3d4e5f60718293a4b5c6d7e8f90', GUT = 'cfut_NurStatistikenLesen_0123456789abcdef', orig = globalThis.fetch;
const tag = (i: number) => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
type Cf = { konten?: unknown[]; konten403?: boolean; mehr?: 'db' | 'app' | 'namen' | 'gesperrt'; aus?: boolean; abos?: unknown[] | null; je?: { date: string; read?: number; written?: number; requests?: number; live?: number }[]; graph?: { status: number; body: unknown } };
let rufe: { url: string; auth: string; body: string }[] = [];
const werte = { data: { viewer: { accounts: [{
  db: [{ sum: { rowsRead: 3_000_000, rowsWritten: 40_000 }, dimensions: { date: tag(0) } }, { sum: { rowsRead: 900_000, rowsWritten: 2_969 }, dimensions: { date: tag(0) } }, { sum: { rowsRead: 170_330, rowsWritten: 780 }, dimensions: { date: tag(1) } }, { sum: { rowsRead: 5, rowsWritten: 5 }, dimensions: { date: '2020-01-01' } }],
  app: [{ sum: { requests: 7_874 }, dimensions: { date: tag(0) } }], live: [{ sum: { requests: 5_220 }, dimensions: { date: tag(0) } }] }] } }, errors: null };
function cloudflare(o: Cf = {}) {
  rufe = [];
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = String((input as Request).url ?? input); if (!url.startsWith('https://api.cloudflare.com/')) return orig(input as any, init);
    rufe.push({ url, auth: new Headers(init?.headers).get('authorization') || '', body: String(init?.body ?? '') });
    if (o.aus) throw new TypeError('Network connection lost');
    if (url.includes('/accounts?')) return o.konten403 ? Response.json({ success: false, errors: [{ code: 9109, message: 'Invalid access token' }], result: null }, { status: 403 }) : Response.json({ success: true, result: o.konten ?? [{ id: KONTO }] });
    if (url.endsWith('/subscriptions')) return o.abos === null ? Response.json({ success: false, errors: [{ code: 10000, message: 'Authentication error' }] }, { status: 403 }) : Response.json({ success: true, result: o.abos ?? [] });
    if (url.endsWith('/graphql') && o.je) { const { from, to } = JSON.parse(String(init?.body)).variables, l = o.je.filter(x => x.date >= from && x.date <= to), sum = (f: (x: any) => object) => l.map(x => ({ sum: f(x), dimensions: { date: x.date } }));
      return Response.json({ data: { viewer: { accounts: [{ db: sum(x => ({ rowsRead: x.read || 0, rowsWritten: x.written || 0 })), app: sum(x => ({ requests: x.requests || 0 })), live: sum(x => ({ requests: x.live || 0 })) }] } }, errors: null }); }
    if (url.endsWith('/graphql')) return o.graph ? Response.json(o.graph.body, { status: o.graph.status }) : Response.json(werte);
    // Ohne das Recht antwortet Cloudflare je nach Liste mit 403 oder mit „erfolgreich“ und leerer Liste: Beides heißt „darf nicht“
    const nein = () => Response.json({ success: false, errors: [{ code: 10000, message: 'Authentication error' }] }, { status: 403 }), liste = (l: unknown[]) => Response.json({ success: true, errors: [], result: l });
    if (url.includes('/d1/database?')) return o.mehr === 'gesperrt' ? nein() : liste(o.mehr === 'db' ? [{ uuid: 'u', name: 'db' }] : []);
    if (url.endsWith('/workers/scripts')) return o.mehr === 'gesperrt' ? nein() : liste(o.mehr === 'app' || o.mehr === 'namen' ? [{ id: 'meine-app' }] : []);
    return url.endsWith('/workers/scripts/meine-app/settings') && o.mehr === 'app' ? Response.json({ success: true, result: { bindings: [] } }) : nein();
  }) as typeof fetch;
}
let T: { token: string }; beforeAll(async () => { T = { token: await con() }; });
afterEach(() => { globalThis.fetch = orig; });
const gespeichert = async () => (await DB.prepare("SELECT value FROM settings WHERE key = 'cloudflare_usage'").first())?.value as string | undefined;

it('Verbrauch: Schlüssel hinterlegen, Werte ansehen, wieder entfernen', async () => {
  cloudflare();
  const leer = (await call(P, undefined, T)).data;
  expect(leer).toMatchObject({ owner: true, configured: false, limits: { read: 5e6, written: 1e5, requests: 1e5, live: 1e5 }, sizeLimit: 5e8 });
  expect(leer.size).toBeGreaterThan(10_000); expect(leer.days).toBeUndefined(); expect(rufe).toEqual([]); // ohne Schlüssel geht nichts an Cloudflare

  const r = await call(P, { token: '  ' + GUT + ' ' }, T); expect([r.status, r.data.error]).toEqual([200, undefined]);
  expect(r.data).toMatchObject({ configured: true, plan: 'free', planFrom: 'billing', limits: { read: 5e6, written: 1e5, requests: 1e5, live: 1e5 } }); expect(r.data.days).toHaveLength(7); expect(r.data.month).toBeUndefined();
  expect(r.data.resetMs % 864e5).toBe(0); expect(r.data.resetMs - Date.now()).toBeGreaterThan(0); expect(r.data.resetMs - Date.now()).toBeLessThanOrEqual(864e5);
  expect(r.data.days[6]).toEqual({ date: tag(0), read: 3_900_000, written: 42_969, requests: 7_874, live: 5_220 });
  expect(r.data.days[5]).toEqual({ date: tag(1), read: 170_330, written: 780, requests: 0, live: 0 }); expect(r.data.days[0]).toEqual({ date: tag(6), read: 0, written: 0, requests: 0, live: 0 });
  expect(rufe.every(x => x.auth === 'Bearer ' + GUT)).toBe(true); expect(JSON.parse(rufe.find(x => x.url.endsWith('/graphql'))!.body).variables).toEqual({ account: KONTO, from: tag(6), to: tag(0) });
  // Der Schlüssel steht nirgends im Klartext: nicht in der Antwort, nicht in der Datenbank, nicht im Protokoll
  expect(JSON.stringify(r.data)).not.toContain(GUT); expect(await gespeichert()).toMatch(/"enc":"v1:/); expect(await gespeichert()).not.toContain(GUT);
  const prot = JSON.stringify((await call('admin/protokoll', undefined, T)).data); expect(prot).toContain('Schlüssel für die Verbrauchsanzeige hinterlegt'); expect(prot).not.toContain(GUT);

  const n = rufe.length, noch = (await call(P, undefined, T)).data; expect(noch.days).toEqual(r.data.days); expect(rufe.length).toBe(n); // kurz danach: gemerkt statt neu gefragt
  // Weiterer Admin: ansehen ja, ändern nein
  const inv = (await call('admin/admins/add', { username: 'kim' }, T)).data, tok = inv.token || String(inv.link || inv.url).match(/[A-Za-z0-9_-]{30,}/)![0];
  const kim = { token: (await call('admin/invite/accept', { token: tok, password: 'noch-ein-passwort-1' })).data.token };
  expect((await call(P, undefined, kim)).data).toMatchObject({ owner: false, configured: true, days: r.data.days });
  expect((await call(P, { off: true }, kim)).status).toBe(403); expect(await gespeichert()).toBeTruthy(); expect((await call(P)).status).toBe(401);

  const weg = await call(P, { off: true }, T); expect(weg.data.configured).toBe(false); expect(weg.data.days).toBeUndefined(); expect(await gespeichert()).toBeUndefined();
});

it('Verbrauch: ungeeignete Schlüssel werden mit klarem Grund abgelehnt und nicht gespeichert', async () => {
  const versuch = async (o: Cf, b: Record<string, unknown> = { token: GUT }) => { cloudflare(o); const r = await call(P, b, T); expect(await gespeichert()).toBeUndefined(); return [r.status, r.data.error, r.data.needAccount]; };
  const nein = [400, expect.stringContaining('hat den Schlüssel nicht angenommen'), undefined];
  expect(await versuch({}, { token: 'kurz' })).toEqual([400, expect.stringContaining('den ganzen Schlüssel'), undefined]); expect(rufe).toEqual([]);
  expect(await versuch({}, { token: GUT, account: 'xyz' })).toEqual([400, expect.stringContaining('32 Zeichen'), true]); expect(rufe).toEqual([]);
  expect(await versuch({ konten403: true })).toEqual(nein);
  expect(await versuch({ graph: { status: 401, body: { success: false, errors: [{ code: 10000, message: 'Authentication error' }] } } })).toEqual(nein);
  expect(await versuch({ graph: { status: 200, body: { data: null, errors: [{ message: 'not authorized for that account' }] } } })).toEqual(nein);
  expect(await versuch({ konten: [] })).toEqual([400, expect.stringContaining('Konto-ID'), true]);
  expect(await versuch({ konten: [{ id: KONTO }, { id: KONTO.replace('a', 'b') }] })).toEqual([400, expect.stringContaining('Konto-ID'), true]);
  expect(await versuch({ mehr: 'db' })).toEqual([400, expect.stringContaining('Er kommt auch an die Datenbank.'), undefined]);
  expect(await versuch({ mehr: 'app' })).toEqual([400, expect.stringContaining('Er kommt auch an die App bei Cloudflare.'), undefined]);
  expect(await versuch({ aus: true })).toEqual([502, expect.stringContaining('antwortet gerade nicht'), undefined]);
  // Genau die zwei nötigen Rechte: angenommen, egal ob Cloudflare leere Listen, eine Sperre oder nur Namen zurückgibt
  for (const mehr of [undefined, 'gesperrt', 'namen'] as const) { cloudflare({ mehr }); const r = await call(P, { token: GUT }, T); expect([mehr, r.status, r.data.configured, r.data.error]).toEqual([mehr, 200, true, undefined]); await call(P, { off: true }, T); }
  // mit Konto-ID klappt es auch, wenn Cloudflare das Konto nicht verrät
  cloudflare({ konten: [] }); expect((await call(P, { token: GUT, account: KONTO.toUpperCase() }, T)).data.configured).toBe(true); expect(rufe.some(x => x.url.includes('/accounts?'))).toBe(false);
  await call(P, { off: true }, T);
});

it('Verbrauch: fällt Cloudflare aus oder ist der Schlüssel gelöscht, bleibt die Seite brauchbar', async () => {
  cloudflare(); await call(P, { token: GUT }, T); const wert = JSON.parse((await gespeichert())!);
  // anderer gespeicherter Wert: gemerkte Werte gelten nicht mehr, hier also wirklich neu fragen
  await DB.prepare("UPDATE settings SET value = ? WHERE key = 'cloudflare_usage'").bind(JSON.stringify({ ...wert, enc: wert.enc.slice(0, -4) + 'AAAA' })).run();
  const kaputt = (await call(P, undefined, T)).data; expect(kaputt.error).toContain('lässt sich nicht mehr lesen'); expect(kaputt.size).toBeGreaterThan(0); expect(kaputt.configured).toBe(true);
  const { sealSecret } = await import('../src/mailsend'), neu = async () => DB.prepare("UPDATE settings SET value = ? WHERE key = 'cloudflare_usage'").bind(JSON.stringify({ enc: await sealSecret((env as any).SETUP_CODE, GUT, 'cloudflare-verbrauch'), account: KONTO })).run();
  await neu(); cloudflare({ aus: true }); expect((await call(P, undefined, T)).data.error).toContain('antwortet gerade nicht');
  await neu(); cloudflare({ graph: { status: 403, body: { errors: [{ message: 'Authentication error' }] } } }); const ab = (await call(P, undefined, T)).data; expect(ab.error).toContain('nicht angenommen'); expect(ab.days).toBeUndefined();
  cloudflare(); expect((await call(P, undefined, T)).data.days[6].read).toBe(3_900_000); // geht es wieder, sind die Werte da
});

it('Verbrauch: Tarif wird erkannt, bezahlt zählt der Abrechnungsmonat', async () => {
  const now = Date.now(), DAY = 864e5, iso = (ms: number) => new Date(ms).toISOString(), von = now - 10 * DAY, bis = von + 30 * DAY;
  const plan = (id: string, name: string, o = {}) => ({ id: 'x1', state: 'Paid', price: 5, current_period_start: iso(von), current_period_end: iso(bis), rate_plan: { id, public_name: name, scope: 'account' }, ...o });
  const holen = async (o: Cf) => { cloudflare(o); const r = await call(P, { token: GUT }, T); expect([r.status, r.data.error]).toEqual([200, undefined]); await call(P, { off: true }, T); return r.data; };
  // 40 Tage mit eindeutigen Werten: Tag i zurück liest 1.000.000 + i Zeilen usw. – Summe hier unabhängig ausgerechnet
  const je = Array.from({ length: 40 }, (_, i) => ({ date: tag(i), read: 1_000_000 + i, written: 1_000 + i, requests: 100 + i, live: 10 + i })), summe = (n: number, sockel: number) => n * sockel + (n - 1) * n / 2;

  const paid = await holen({ abos: [plan('free', 'Free Website'), plan('workers_paid', 'Workers Paid')], je });
  expect(paid).toMatchObject({ plan: 'paid', planFrom: 'billing', limits: { read: 25e9, written: 5e7, requests: 1e7, live: 1e6 }, sizeLimit: 10e9, resetMs: bis });
  expect(paid.month).toEqual({ from: tag(10), read: summe(11, 1_000_000), written: summe(11, 1_000), requests: summe(11, 100), live: summe(11, 10) }); // Tage 0 bis 10
  expect(paid.days).toHaveLength(7); expect(paid.days[6].read).toBe(1_000_000);
  // Nichts aus der Abrechnung kommt in Antwort oder Datenbank an
  expect(JSON.stringify(paid)).not.toMatch(/price|rate_plan|"x1"/);

  // Kennname unbekannt, Bezeichnung zählt; gekündigt gilt bis zum Ende, abgelaufen nicht mehr; kostenlos bleibt kostenlos
  expect((await holen({ abos: [plan('a1b2', 'Workers Standard')], je })).plan).toBe('paid');
  expect((await holen({ abos: [plan('workers_paid', 'Workers Paid', { state: 'Cancelled' })], je })).plan).toBe('paid');
  for (const abos of [[], [plan('workers_paid', 'Workers Paid', { state: 'Cancelled', current_period_end: iso(now - DAY) })], [plan('workers_paid', 'Workers Paid', { state: 'Expired' })], [plan('workers_free', 'Workers Free')], [plan('pro', 'Pro Plan')]]) expect(await holen({ abos, je })).toMatchObject({ plan: 'free', planFrom: 'billing' });
  // Jahresabo oder fehlende Zeiten: Kalendermonat
  const d = new Date(), eins = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), naechster = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  for (const o of [{ current_period_start: iso(now - 100 * DAY), current_period_end: iso(now + 200 * DAY) }, { current_period_start: null, current_period_end: undefined }]) { const x = await holen({ abos: [plan('workers_paid', 'Workers Paid', o)], je }); expect([x.month.from, x.resetMs]).toEqual([iso(eins).slice(0, 10), naechster]); expect(x.month.written).toBe(summe(d.getUTCDate(), 1_000)); }

  // Recht „Billing“ fehlt: kostenlose Grenzen mit Hinweis – außer der Verbrauch ist kostenlos gar nicht möglich
  expect(await holen({ abos: null, je })).toMatchObject({ plan: 'free', planFrom: 'unknown', limits: { read: 5e6 } });
  expect(await holen({ abos: null, je: [{ date: tag(3), read: 5_600_000 }] })).toMatchObject({ plan: 'free', planFrom: 'unknown' }); // knapp darüber: noch kein Beweis
  expect(await holen({ abos: null, je: [{ date: tag(3), read: 9_000_000 }] })).toMatchObject({ plan: 'paid', planFrom: 'usage', limits: { read: 25e9 } });
});

it('Verbrauch in der Demo: Beispielwerte ohne Schlüssel, echte Werte mit dem des Haupt-Admins, Besucher ändern nichts', async () => {
  const E = env as any, saved = E.DEMO_MODE; E.DEMO_MODE = '1';
  try {
    cloudflare({ abos: [] }); await call(P, { off: true }, T);
    const besuch = { token: (await call('demo/login', {})).data.token }; expect(besuch.token).toBeTruthy();
    expect((await call(P, undefined, besuch)).data).toMatchObject({ example: true, owner: false, configured: false }); expect(rufe).toEqual([]);
    expect((await call(P, undefined, T)).data).toMatchObject({ example: true, owner: true, configured: false });
    expect((await call(P, { token: GUT }, besuch)).status).toBe(403); expect(await gespeichert()).toBeUndefined();

    expect((await call(P, { token: GUT }, T)).status).toBe(200);
    const sieht = async () => { const r = await call(P, undefined, besuch); expect(r.data.example).toBeUndefined(); expect(r.data).toMatchObject({ owner: false, configured: true, plan: 'free' }); expect(r.data.days[6].read).toBe(3_900_000); expect(JSON.stringify(r.data)).not.toMatch(new RegExp(GUT + '|' + KONTO + '|"enc"')); };
    await sieht();
    expect((await call(P, { off: true }, besuch)).status).toBe(403); expect(await gespeichert()).toBeTruthy();
    // Das Zurücksetzen der Demo lässt den Schlüssel stehen
    expect((await call('demo/zuruecksetzen', {}, T)).status).toBe(200); expect(await gespeichert()).toBeTruthy();
    const neu = await call('demo/login', {}); besuch.token = neu.data.token; await sieht();
  } finally { E.DEMO_MODE = saved; }
});
