// Demo-Modus (nur auf der Demo-Instanz aktiv, siehe docs/Demo.md): Hinweisleiste oben auf jeder Seite,
// „Als Demo-Admin ausprobieren“, Demo-Postausgang und – für den echten Admin – Demo-Daten neu anlegen.
// Auf allen anderen Instanzen meldet /api/status kein „demo“, und dieses Skript tut nichts.
(async () => {
  const KEY = 'cv.adminToken';
  const tok = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
  const get = async (p, o = {}) => { const r = await fetch('/api/' + p, o); const d = await window.CV.json(r); if (!r.ok) throw new Error(d.error || 'Fehler ' + r.status); return d; };
  const auth = () => (tok() ? { authorization: 'Bearer ' + tok() } : {});
  let st; try { st = await get('status'); } catch { return; }
  if (!st.demo) return;
  const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v); } n.append(...kids.filter(Boolean)); return n; };
  const css = el('style', { text: `
    .demo-bar{position:relative;z-index:50;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:8px 14px;font:14px/1.4 system-ui,sans-serif;
      background:#fff4d6;color:#3d2e00;border-bottom:1px solid #e8cf86}
    [data-theme=dark] .demo-bar{background:#3a2f12;color:#ffe9a8;border-color:#6b5520}
    @media (prefers-color-scheme:dark){:root:not([data-theme=light]) .demo-bar{background:#3a2f12;color:#ffe9a8;border-color:#6b5520}}
    .demo-bar b{font-weight:800}.demo-bar .demo-txt{flex:1 1 320px}
    .demo-bar button{font:inherit;font-weight:700;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;padding:5px 12px;cursor:pointer;min-height:34px}
    .demo-bar button.demo-main{background:var(--brand,#2f7d4f);border-color:var(--brand,#2f7d4f);color:var(--on-brand,#fff)}
    .demo-bar button.demo-tog{margin:0 10px 0 0;padding:3px 10px;min-height:30px;font-weight:600;vertical-align:middle} /* links, wo eingeklappt der Reiter sitzt */
    @media (pointer:coarse){.demo-bar button.demo-tog{min-height:36px;margin-bottom:4px}}
    .demo-bar .demo-open{display:none}
    .demo-bar.demo-min{position:fixed;top:var(--leiste-top,0px);transition:top .2s;left:0;z-index:60;padding:1px 10px 2px 8px;font-size:11.5px;line-height:1.45;
      border:0;border-radius:0 0 10px 0;cursor:pointer;box-shadow:0 2px 8px #0004;flex-wrap:nowrap;gap:4px;white-space:nowrap}
    .demo-bar.demo-min>:not(.demo-txt){display:none}.demo-bar.demo-min :is(.demo-more,button.demo-tog){display:none}
    .demo-bar.demo-min .demo-txt{flex:none}.demo-bar.demo-min .demo-open{display:inline}
    .demo-bar.demo-min:focus-visible{outline:2px solid currentColor;outline-offset:2px}
    .demo-bar .demo-short{display:none}
    @media (pointer:coarse){.demo-bar.demo-min::after{content:"";position:absolute;inset:0 -10px 0 0}}
    @media (max-width:520px){.demo-bar.demo-min .demo-txt>b{display:none}.demo-bar.demo-min .demo-short{display:inline}}
    /* oben links Platz für den Reiter lassen – nur dort, wo sonst etwas darunter läge (gemessen, s. u.) */
    body.demo-chip .demo-dodge{padding-top:20px}
    .demo-dlg{max-width:min(760px,94vw);width:100%;border:0;border-radius:16px;padding:0;font:15px/1.45 system-ui,sans-serif}
    .demo-dlg::backdrop{background:rgba(0,0,0,.45)}.demo-dlg .demo-in{padding:18px 20px;max-height:80vh;overflow:auto}
    .demo-dlg h2{margin:0 0 6px;font-size:20px}.demo-dlg details{border:1px solid #ccc5;border-radius:10px;padding:8px 12px;margin:8px 0}
    .demo-dlg summary{cursor:pointer}.demo-dlg pre{white-space:pre-wrap;word-break:break-word;font:13px/1.45 ui-monospace,monospace;margin:8px 0 0}
    .demo-dlg .demo-close{float:right;font:inherit;border-radius:999px;border:1px solid #8885;background:transparent;padding:4px 12px;cursor:pointer;color:inherit}
    .demo-dlg small{opacity:.75}` });
  document.head.append(css);
  // Demo-Logo und -Favicon statt der normalen (Con-Symbole liefert der Server im Demo-Modus schon mit Abzeichen)
  const SWAP = { '/logo.svg': '/demo-logo.svg', '/logo-32.png': '/demo-logo-32.png', '/logo-180.png': '/demo-logo-180.png', '/icon.svg': '/demo-icon.svg',
    '/apple-touch-icon.png': '/demo-apple-touch-icon.png', '/manifest.webmanifest': '/demo.webmanifest' };
  document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]').forEach(l => { const v = SWAP[l.getAttribute('href')]; if (v) l.setAttribute('href', v); });
  document.querySelectorAll('img[src="/logo.svg"], img[src="/icon.svg"]').forEach(i => { i.src = SWAP[i.getAttribute('src')]; });

  const when = ms => new Date(ms).toLocaleString((window.CV?.locale || 'de-DE'), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  async function outbox() {
    const box = el('div', { class: 'demo-in' }, el('button', { class: 'demo-close', type: 'button', text: 'Schließen', onclick: () => d.close() }),
      el('h2', { text: '📬 Demo-Postausgang' }), el('p', { text: 'In der Demo geht keine Mail wirklich raus. Hier steht, was verschickt worden wäre (die letzten 100).' }));
    const d = el('dialog', { class: 'demo-dlg', 'aria-label': 'Demo-Postausgang' }, box);
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
    try {
      const { mails } = await get('demo/postausgang', { headers: auth() });
      if (!mails.length) box.append(el('p', { text: 'Noch keine Mails – z. B. unter Teilnehmende › Anmeldungen eine Zusage schicken.' }));
      mails.forEach(m => box.append(el('details', {}, el('summary', {}, el('b', { text: m.subject }), el('br'), el('small', { text: 'an ' + m.to + ' · ' + when(m.at) })), el('pre', { text: m.body }))));
    } catch (e) { box.append(el('p', { text: e.message })); }
  }
  async function reseed(b) {
    if (!confirm('Demo-Daten jetzt neu anlegen?\n\nAlle Cons, Anmeldungen, Pinnwand-Personen und Konten dieser Instanz werden ersetzt (Admins und Einstellungen bleiben). Das geht nicht rückgängig.')) return;
    b.disabled = true;
    try {
      const r = await get('demo/zuruecksetzen', { method: 'POST', headers: { 'content-type': 'application/json', ...auth() }, body: '{}' });
      alert('Demo-Daten sind angelegt.\n\nDemo-Con: ' + location.origin + '/c/' + r.conSlug + '\nOrga-Link: ' + location.origin + r.orgaLink);
      location.reload();
    } catch (e) { alert(e.message); b.disabled = false; }
  }

  // Demo-Admin spielt mit: Gerät mit der Pinnwand-Person „Demo-Admin“ der Demo-Con verbinden (eigene Partien, Suche, Nachrichten).
  // Einmal je Stand der Demo-Daten – nach dem Zurücksetzen gibt es die Person neu.
  async function linkPlayer() {
    let info = null; try { info = await get('demo'); } catch { return; }
    if (!info?.seeded || !info.conSlug) return;
    const MARK = 'cv.' + info.conSlug + '.demoPlayer', PEOPLE = 'cv.' + info.conSlug + '.people';
    try { if (localStorage.getItem(MARK) === String(info.seeded.at)) return; } catch { return; }
    let r; try { r = await get('demo/person', { method: 'POST', headers: { 'content-type': 'application/json', ...auth() }, body: '{}' }); } catch { return; }
    let people = {}; try { people = JSON.parse(localStorage.getItem(PEOPLE) || '{}') || {}; } catch { people = {}; }
    for (const k of Object.keys(people)) if (people[k] && people[k].name === r.person.name) delete people[k]; // alte Person von vor dem Zurücksetzen
    const key = r.person.name.toLocaleLowerCase('de-DE').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
    people[key] = { token: r.person.token, id: r.person.id, name: r.person.name, nickname: r.person.nickname || '', firstName: r.person.firstName || '', lastName: r.person.lastName || '', demo: true };
    try { localStorage.setItem(PEOPLE, JSON.stringify(people)); localStorage.setItem(MARK, String(info.seeded.at)); } catch { return; }
    // auf der Pinnwand der Demo-Con gleich neu laden, damit „Meine“, Suche und Nachrichten erscheinen
    if (location.pathname.replace(/\/$/, '') === '/c/' + info.conSlug) location.reload();
  }

  // Leiste je nach Rolle; nach An- oder Abmelden ohne Neuladen neu aufbauen (Ereignis „cv-admin“ aus app.js/con-api.js, „storage“ aus anderen Tabs)
  let shown = null, run = 0, dodgeNow = () => {};
  addEventListener('resize', () => requestAnimationFrame(() => dodgeNow()));
  async function build() {
  const mine = ++run;
  let me = { admin: false };
  if (tok()) { try { me = await get('admin/me', { headers: auth() }); } catch { /* egal */ } }
  if (mine !== run) return;
  if (me.admin && me.demo) linkPlayer();
  const bar = el('div', { class: 'demo-bar', role: 'note' },
    el('span', { class: 'demo-txt' }, el('b', { text: '🧪 Demo' }), el('span', { class: 'demo-more', text: ' – alles hier ist öffentlich und wird jede Nacht zurückgesetzt. Bitte keine echten Daten eingeben. Mails gehen nicht raus.' })));
  if (!me.admin) {
    bar.append(el('button', { class: 'demo-main', type: 'button', text: 'Als Demo-Admin ausprobieren', onclick: async e => {
      e.target.disabled = true;
      try { const r = await get('demo/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); localStorage.setItem(KEY, r.token); localStorage.setItem('cv.adminUser', r.username || ''); location.reload(); }
      catch (err) { alert(err.message); e.target.disabled = false; }
    } }));
  } else {
    bar.append(el('button', { type: 'button', text: '📬 Postausgang', onclick: outbox }));
    if (!me.demo) {
      let info = null; try { info = await get('demo'); } catch { /* egal */ }
      if (info?.seeded) bar.append(el('small', { text: 'Demo-Daten vom ' + when(info.seeded.at) }));
      if (info?.orgaLink) bar.append(el('button', { type: 'button', text: '🔗 Orga-Link kopieren', title: 'Diesen Link kannst du weitergeben – er bleibt nach jedem Zurücksetzen gleich.', onclick: async e => {
        const link = location.origin + info.orgaLink;
        if (await window.CV.copy(link)) { e.target.textContent = '✓ Kopiert'; setTimeout(() => { e.target.textContent = '🔗 Orga-Link kopieren'; }, 2500); } else { prompt('Orga-Link der Demo-Con:', link); }
      } }));
      const b = el('button', { type: 'button', text: info?.seeded ? 'Demo jetzt zurücksetzen' : 'Demo-Daten anlegen' });
      b.addEventListener('click', () => reseed(b));
      bar.append(b);
    }
  }
  // Einklappen: dann nur ein kleiner Reiter „🧪 Demo ▾“ oben links – fest stehend, braucht keinen Platz und
  // bleibt beim Scrollen sichtbar (auch am Handy). Antippen klappt wieder auf. Gemerkt im Browser.
  const KEY_MIN = 'cv.demo.barMin', isMin = () => { try { return localStorage.getItem(KEY_MIN) === '1'; } catch { return false; } };
  const setMin = v => { try { localStorage.setItem(KEY_MIN, v ? '1' : '0'); } catch { /* privat */ } sync(); };
  const tog = el('button', { class: 'demo-tog', type: 'button', text: 'Einklappen ▴', 'aria-expanded': 'true' });
  bar.querySelector('.demo-txt').append(el('span', { class: 'demo-short', translate: 'no', text: '🧪' }), el('span', { class: 'demo-open', 'aria-hidden': 'true', text: ' ▾' }));
  const sync = () => {
    const m = isMin(); bar.classList.toggle('demo-min', m); document.body.classList.toggle('demo-chip', m);
    dodge();
    if (m) { bar.setAttribute('role', 'button'); bar.tabIndex = 0; bar.setAttribute('aria-expanded', 'false'); bar.title = 'Demo-Leiste aufklappen'; bar.setAttribute('aria-label', 'Demo-Leiste aufklappen'); }
    else { bar.setAttribute('role', 'note'); bar.removeAttribute('tabindex'); bar.removeAttribute('aria-expanded'); bar.removeAttribute('title'); bar.removeAttribute('aria-label'); }
  };
  // Liegt oben links unter dem Reiter etwas Anklickbares (Logo, Link)? Dann rückt nur diese Kopfzeile etwas nach unten.
  function dodge() {
    if (!bar.isConnected || scrollY > 2) return; // alte Leiste (neu gebaut) bzw. gemessen wird nur ganz oben
    const heads = document.querySelectorAll('.vw-top, header.top, .hero');
    heads.forEach(h => h.classList.remove('demo-dodge'));
    if (!isMin()) return;
    const r = bar.getBoundingClientRect();
    for (const h of heads) {
      const hit = [...h.querySelectorAll(['a', 'button', 'img', 'svg', 'input', 'h1'].join())].some(x => {
        const b = x.getBoundingClientRect();
        return b.width && b.left < r.right + 4 && b.top + scrollY < r.bottom + 4;
      });
      if (hit) h.classList.add('demo-dodge');
    }
  }
  const openUp = () => { setMin(false); tog.focus({ preventScroll: true }); };
  tog.addEventListener('click', e => { e.stopPropagation(); setMin(true); bar.focus({ preventScroll: true }); });
  bar.addEventListener('click', () => { if (isMin()) openUp(); });
  bar.addEventListener('keydown', e => { if (isMin() && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openUp(); } });
  bar.querySelector('.demo-txt').prepend(tog); sync();
  if (mine !== run) return;
  if (shown && shown.isConnected) shown.replaceWith(bar); else document.body.prepend(bar);
  shown = bar;
  dodgeNow = dodge; dodge(); setTimeout(dodge, 800); setTimeout(dodge, 2500); // Seiten bauen ihre Kopfzeile teils erst nach dem Laden
  }
  await build();
  addEventListener('cv-admin', build);
  addEventListener('storage', e => { if (e.key === KEY || e.key == null) build(); });
})();
