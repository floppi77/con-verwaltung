// Partie verlegt oder gelöscht: Alle, die damit rechnen, bekommen Bescheid – mit lesbarem Ort („Tisch 3“). Dazu: Einladung, Kalender, Preise, Satzpunkt nach abgekürzten Namen.
import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { toB64u } from '../src/crypto';
import { tf } from '../src/i18n/i18n';
import { call, day } from './hilfen-anmeldung';
import { bis } from './hilfen-warten';

/** Push-Nachricht so entschlüsseln, wie es das Handy tut (RFC 8291, aes128gcm). */
async function open(body: Uint8Array, ua: CryptoKeyPair, auth: Uint8Array) {
  const te = new TextEncoder(), salt = body.slice(0, 16), len = body[20], as = body.slice(21, 21 + len), own = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer);
  const hkdf = async (s: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const peer = await crypto.subtle.importKey('raw', as, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer } as any, ua.privateKey, 256));
  const ikm = await hkdf(auth, shared, new Uint8Array([...te.encode('WebPush: info\0'), ...own, ...as]), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']), iv = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, body.slice(21 + len))); return JSON.parse(new TextDecoder().decode(plain.slice(0, plain.lastIndexOf(2))));
}

it('Verlegt und gelöscht: Push an Mitspielende, Warteliste, Erklärende und Eröffner – nie an die Person, die es war', async () => {
  const con = { name: 'B', slug: 'bescheid', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' }, C = 'c/bescheid/';
  const T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123', con })).data.token }; await call('cons/status', { slug: 'bescheid', status: 'active' }, T);
  await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Kapelle' }] }, T); await call(C + 'orga/tische', { spots: [{ name: '3', room: 'Saal' }, { name: 'Ecke', room: 'Kapelle' }] }, T);
  expect((await call(C + 'orga/settings', { ...con, tableFields: { room: true, duration: true, description: true, explainer: true, spot: true } }, T)).status).toBe(200);
  const P: Record<string, string> = {}, ids: Record<string, string> = {}, ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair, auth = crypto.getRandomValues(new Uint8Array(16));
  for (const n of ['Hanna', 'Anton', 'Willi', 'Erika', 'Otto']) {
    const r = (await call(C + 'identify', { name: n, pin: '4826' })).data; P[n] = r.token; ids[n] = r.person.id;
    expect((await call(C + 'push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: toB64u(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer), auth: toB64u(auth) } }, { person: P[n] })).status).toBeLessThan(300);
  }
  const base = { day: day(1), clock: '14:00', game: 'Brass', room: 'Saal', spot: '3', maxPlayers: 2, hostPlays: true, needExplainer: true };
  const tid = (await call(C + 'tables', base, { person: P.Hanna })).data.id; const t = C + 'tables/' + tid;
  expect((await call(t + '/join', {}, { person: P.Anton })).status).toBe(200); expect((await call(t + '/wait', {}, { person: P.Willi })).status).toBe(200); expect((await call(t + '/explain', {}, { person: P.Erika })).status).toBe(200);

  let sent: { to: string; msg: any }[] = []; const orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url; if (!url.startsWith('https://fcm.googleapis.com/')) return orig(input as any, init);
    const body = new Uint8Array(init?.body ? await new Response(init.body as any).arrayBuffer() : await (input as Request).arrayBuffer()); sent.push({ to: url.split('/').pop()!, msg: await open(body, ua, auth) }); return new Response(null, { status: 201 });
  }) as typeof fetch;
  const got = async (n: number) => { await bis(() => sent.length >= n); await new Promise(r => setTimeout(r, 150)); const x = sent; sent = []; return { to: x.map(y => y.to).sort(), msg: x[0]?.msg }; };
  try {
    await new Promise(r => setTimeout(r, 600)); // „Regelerklärer gefunden“ von oben erst ankommen lassen
    sent = []; expect((await call(t + '/edit', { ...base, description: 'Mit Erweiterung' }, { person: P.Hanna })).status).toBe(200); await new Promise(r => setTimeout(r, 400)); expect(sent, 'nur Hinweise geändert').toEqual([]);
    expect((await call(t + '/edit', { ...base, clock: '15:30' }, { person: P.Hanna })).status).toBe(200); let r = await got(3);
    expect(r.to).toEqual(['Anton', 'Erika', 'Willi']); expect(r.msg.title).toBe('🔁 Verlegt: Brass'); expect(r.msg.body).toMatch(/^Jetzt: .*15:30.* · Saal · Tisch 3$/); expect(r.msg.url).toContain('?t=' + tid);
    // Von der Leitung entfernt: nur diese Person bekommt Bescheid; wer sich selbst abmeldet, nicht
    const seat = (await call(C + 'board')).data.tables.find((x: any) => x.id === tid).players.find((x: any) => x.name === 'Anton').id;
    expect((await call(t + '/remove', { seatId: seat }, { person: P.Hanna })).status).toBe(200); await bis(() => sent.some(x => /Nicht mehr/.test(x.msg.title))); await new Promise(r => setTimeout(r, 200));
    expect(sent.filter(x => /Nicht mehr/.test(x.msg.title)).map(x => x.to)).toEqual(['Anton']); expect(sent.find(x => x.to === 'Anton')!.msg.body).toContain('Saal · Tisch 3');
    expect((await call(t + '/leave', {}, { person: P.Willi })).status).toBe(200); expect((await call(t + '/join', {}, { person: P.Anton })).status).toBe(200); expect((await call(t + '/wait', {}, { person: P.Willi })).status).toBe(200); await new Promise(r => setTimeout(r, 300)); expect(sent.filter(x => x.to === 'Willi' && /Nicht mehr/.test(x.msg.title))).toEqual([]); sent = [];
    // Kalender und Plan nennen denselben Ort
    const ics = await (await (exports as any).default.fetch('https://example.com/api/' + C + 'ics/' + tid)).text(); expect(ics).toContain('LOCATION:Saal\\, Tisch 3');
    const plan = (await call(C + 'plan', undefined, { person: P.Anton })).data; expect(JSON.stringify(plan)).toContain('"room":"Saal","spot":"3"');
    // Die Orga löscht: auch die Person, die eröffnet hat, bekommt Bescheid; Unbeteiligte nie
    expect((await call(t + '/status', { status: 'closed' }, T)).status).toBe(200); await new Promise(r => setTimeout(r, 300)); expect(sent, 'nur geschlossen').toEqual([]);
    expect((await call(t + '/status', { status: 'deleted' }, T)).status).toBe(200); r = await got(4);
    expect(r.to).toEqual(['Anton', 'Erika', 'Hanna', 'Willi']); expect(r.msg.title).toBe('❌ Abgesagt: Brass'); expect(r.msg.body).toMatch(/15:30.* · Saal · Tisch 3$/); expect(r.msg.url).not.toContain('?t=');
    // Einladung: Ort lesbar, der Empfänger steht nicht in der Antwort
    const t2 = (await call(C + 'tables', { ...base, needExplainer: false, maxPlayers: 4 }, { person: P.Hanna })).data.id; expect((await call(C + 'runde', { day: day(1), from: '13:00', until: '18:00' }, { person: P.Otto })).status).toBeLessThan(300);
    await new Promise(r => setTimeout(r, 200)); sent = [];
    const inv = await (exports as any).default.fetch('https://example.com/api/' + C + 'runde/einladen', { method: 'POST', headers: { 'content-type': 'application/json', 'x-person': P.Hanna }, body: JSON.stringify({ tableId: t2, personIds: [ids.Otto] }) });
    expect(await inv.json()).toEqual({ ok: true, invited: 1 }); expect(inv.headers.get('x-notify')).toBeNull(); expect((await got(1)).msg.body).toMatch(/Saal · Tisch 3$/);
  } finally { globalThis.fetch = orig; }
  // Flohmarkt: nur eine Zahl getippt → Währung dazu; eigene Angaben bleiben
  for (const [p, want] of [['25', '25 €'], ['7,50', '7,50 €'], ['VB 15 €', 'VB 15 €'], ['Tausch', 'Tausch'], ['', '']]) await call(C + 'market', { title: 'Spiel ' + want, price: p, condition: '', note: '' }, { person: P.Otto });
  const items = (await call(C + 'market', undefined, { person: P.Otto })).data.items; expect(Object.fromEntries(items.map((i: any) => [i.title, i.price]))).toEqual({ 'Spiel 25 €': '25 €', 'Spiel 7,50 €': '7,50 €', 'Spiel VB 15 €': 'VB 15 €', 'Spiel Tausch': 'Tausch', 'Spiel': '' });
});

it('Abgekürzter Name am Satzende: nur ein Punkt, Auslassungspunkte bleiben', () => {
  expect(tf('{*} erklärt die Regeln.', 'de', 'Cleo Cl.')).toBe('Cleo Cl. erklärt die Regeln.');
  expect(tf('Jetzt: {*}.', 'de', 'Cleo Cl.')).toBe('Jetzt: Cleo Cl.'); expect(tf('Jetzt: {*}.', 'de', 'Saal')).toBe('Jetzt: Saal.'); expect(tf('Lädt {*}...', 'de', 'x')).toBe('Lädt x...');
});
