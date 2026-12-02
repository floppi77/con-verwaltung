// Con-Verwaltung – Oberfläche (Phase 1: Einrichtung, Admin-Anmeldung, Cons anlegen und auflisten)
const $ = id => document.getElementById(id);
const KEY_ADMIN = 'cv.adminToken';
const store = {
  get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* privates Fenster */ } },
};
let status = null, cons = [], adminToken = store.get(KEY_ADMIN);

/* ---------- Helfer ---------- */
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
  return n;
}
async function api(path, body) {
  const headers = { 'content-type': 'application/json' };
  if (adminToken) headers.authorization = 'Bearer ' + adminToken;
  const res = await fetch('/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = {};
  try { data = await res.json(); } catch { /* leer */ }
  if (!res.ok) { const e = new Error(data.error || 'Keine Verbindung zum Server.'); e.status = res.status; throw e; }
  return data;
}
function toast(msg) {
  const t = el('div', { class: 'toast', role: 'status', text: msg });
  document.body.append(t); setTimeout(() => t.remove(), 3500);
}
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const dayTxt = d => { const x = new Date(d + 'T12:00:00Z'); return WD[x.getUTCDay()] + ' ' + d.slice(8, 10) + '.' + d.slice(5, 7) + '.'; };
const rangeTxt = c => dayTxt(c.firstDay) + (c.lastDay !== c.firstDay ? '–' + dayTxt(c.lastDay) : '') + c.lastDay.slice(0, 4);
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }); // JJJJ-MM-TT
const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/* ---------- Felder für eine Con (Einrichtung und „Neue Con“) ---------- */
function conFields(prefix) {
  const f = (id, label, input, help) => el('div', { class: 'f' }, el('label', { for: prefix + id }, ...label), input, help ? el('p', { class: 'help', text: help }) : null);
  const name = el('input', { type: 'text', id: prefix + 'name', maxlength: 60, placeholder: 'z. B. VPS Con 2027', autocomplete: 'off', required: true });
  const slug = el('input', { type: 'text', id: prefix + 'slug', maxlength: 40, placeholder: 'z. B. vps-2027', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true });
  let slugTouched = false;
  slug.addEventListener('input', () => { slugTouched = true; });
  name.addEventListener('input', () => { if (!slugTouched) slug.value = slugify(name.value); });
  const sub = el('input', { type: 'text', id: prefix + 'sub', maxlength: 200, placeholder: 'z. B. Vier Tage, viele Spiele.', autocomplete: 'off' });
  const from = el('input', { type: 'date', id: prefix + 'from', required: true });
  const to = el('input', { type: 'date', id: prefix + 'to', required: true });
  const start = el('input', { type: 'time', id: prefix + 'start', value: '14:00', required: true });
  const end = el('input', { type: 'time', id: prefix + 'end', value: '12:00', required: true });
  from.addEventListener('change', () => { if (!to.value || to.value < from.value) to.value = from.value; });
  const nodes = [
    f('name', ['Name der Con'], name),
    f('slug', ['Kürzel für die Adresse'], slug, 'Erscheint in der Adresse, z. B. …/c/vps-2027. Kleinbuchstaben, Ziffern, Bindestriche.'),
    f('sub', ['Untertitel ', el('span', { class: 'opt', text: '(freiwillig)' })], sub),
    el('div', { class: 'grid2' }, f('from', ['Erster Tag'], from), f('start', ['Beginn'], start)),
    el('div', { class: 'grid2' }, f('to', ['Letzter Tag'], to), f('end', ['Ende'], end)),
  ];
  const values = () => ({ name: name.value, slug: slug.value, subtitle: sub.value, firstDay: from.value, lastDay: to.value, startTime: start.value, endTime: end.value });
  return { nodes, values, focus: () => name.focus() };
}

/* ---------- Einrichtung (einmalig) ---------- */
function renderSetup(main) {
  if (!status.setupPossible) {
    main.replaceChildren(el('div', { class: 'card narrow' },
      el('h2', { style: 'margin-top:0', text: 'Einrichtung noch gesperrt' }),
      el('p', { class: 'help', text: 'Für die Einrichtung fehlt der Einrichtungscode. Bitte im Cloudflare-Dashboard beim Worker „con-verwaltung“ unter Einstellungen › Variablen und Secrets ein Secret „SETUP_CODE“ mit mindestens 12 Zeichen anlegen und diese Seite neu laden.' })));
    return;
  }
  let step = 1;
  const err = el('div', { class: 'err', role: 'alert' });
  const bar = el('div', { class: 'steps', 'aria-hidden': 'true' }, el('span'), el('span'), el('span'));
  const code = el('input', { type: 'password', id: 's-code', autocomplete: 'off', required: true });
  const inst = el('input', { type: 'text', id: 's-inst', maxlength: 60, placeholder: 'z. B. VPS Spieletreffen', autocomplete: 'off', required: true });
  const pw = el('input', { type: 'password', id: 's-pw', autocomplete: 'new-password', required: true });
  const pw2 = el('input', { type: 'password', id: 's-pw2', autocomplete: 'new-password', required: true });
  const con = conFields('s-');
  const s1 = el('div', { class: 'f' },
    el('div', { class: 'f' }, el('label', { for: 's-code', text: 'Einrichtungscode' }), code, el('p', { class: 'help', text: 'Den Code hast du beim Veröffentlichen festgelegt (Secret „SETUP_CODE“).' })),
    el('div', { class: 'f' }, el('label', { for: 's-inst', text: 'Name eurer Con-Verwaltung' }), inst, el('p', { class: 'help', text: 'Steht oben auf der Startseite, über allen Cons.' })));
  const s2 = el('div', { class: 'f' },
    el('div', { class: 'f' }, el('label', { for: 's-pw', text: 'Admin-Passwort' }), pw, el('p', { class: 'help', text: 'Mindestens 10 Zeichen. Damit legst du später Cons an. Gut aufbewahren. Vergessen? Dann setzt du es mit dem Einrichtungscode neu – den also auch aufheben.' })),
    el('div', { class: 'f' }, el('label', { for: 's-pw2', text: 'Passwort wiederholen' }), pw2));
  const s3 = el('div', { class: 'f' }, el('p', { class: 'help', text: 'Die erste Con. Weitere legst du danach als Admin an.' }), ...con.nodes);
  const back = el('button', { class: 'btn btn-ghost', type: 'button', text: 'Zurück' });
  const next = el('button', { class: 'btn btn-primary', type: 'submit', text: 'Weiter' });
  const h = el('h2', { style: 'margin:0' });
  const show = () => {
    [s1, s2, s3].forEach((s, i) => { s.hidden = i + 1 !== step; });
    [...bar.children].forEach((s, i) => s.classList.toggle('on', i < step));
    h.textContent = ['Einrichten · 1 von 3: Zugang', 'Einrichten · 2 von 3: Admin-Passwort', 'Einrichten · 3 von 3: Erste Con'][step - 1];
    back.hidden = step === 1; next.textContent = step === 3 ? 'Einrichtung abschließen' : 'Weiter'; err.textContent = '';
    ({ 1: () => code.focus(), 2: () => pw.focus(), 3: () => con.focus() })[step]();
  };
  back.addEventListener('click', () => { step--; show(); });
  const form = el('form', { class: 'card narrow', novalidate: true }, bar, h, err, s1, s2, s3, el('div', { class: 'row' }, back, next));
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); err.textContent = '';
    if (step === 1) { if (!code.value.trim()) return (err.textContent = 'Bitte den Einrichtungscode eingeben.'); if (!inst.value.trim()) return (err.textContent = 'Bitte einen Namen eingeben.'); step = 2; return show(); }
    if (step === 2) { if (pw.value.length < 10) return (err.textContent = 'Das Passwort braucht mindestens 10 Zeichen.'); if (pw.value !== pw2.value) return (err.textContent = 'Die beiden Passwörter sind verschieden.'); step = 3; return show(); }
    next.disabled = true;
    try {
      const r = await api('setup', { setupCode: code.value.trim(), instanceName: inst.value, password: pw.value, con: con.values() });
      adminToken = r.token; store.set(KEY_ADMIN, adminToken);
      toast('Eingerichtet. Willkommen!');
      await load();
    } catch (e) {
      err.textContent = e.message;
      if (/Einrichtungscode/.test(e.message)) { step = 1; show(); err.textContent = e.message; }
    } finally { next.disabled = false; }
  });
  main.replaceChildren(form); show();
}

/* ---------- Startseite: Cons ---------- */
/* ---------- Orga-Links je Con (nur Admin) ---------- */
async function openOrgaLinks(c) {
  const dlg = el('dialog', { 'aria-label': 'Orga-Links' }), box = el('div', { class: 'card' }), err = el('div', { class: 'err', role: 'alert' }), list = el('div', { class: 'f' });
  const label = el('input', { type: 'text', maxlength: 40, placeholder: 'Bezeichnung, z. B. Theke oder Anna', 'aria-label': 'Bezeichnung' });
  const out = el('div', { class: 'f' });
  async function load() {
    try {
      const r = await api('c/' + c.slug + '/orga/keys');
      list.replaceChildren(...(r.keys.length ? r.keys.map(k => el('div', { class: 'row', style: 'justify-content:space-between;align-items:center' },
        el('span', { text: (k.label || 'ohne Bezeichnung') + ' · seit ' + new Date(k.createdMs).toLocaleDateString('de-DE') }),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Sperren', onclick: async () => {
          if (!confirm('Diesen Orga-Link sperren? Alle Orga-Anmeldungen dieser Con enden; andere Links bleiben gültig.')) return;
          try { await api('c/' + c.slug + '/orga/keys/delete', { id: k.id }); toast('Gesperrt.'); load(); } catch (e) { err.textContent = e.message; }
        } }))) : [el('p', { class: 'help', text: 'Noch kein Orga-Link.' })]));
    } catch (e) { err.textContent = e.message; }
  }
  const make = el('button', { class: 'btn btn-primary', type: 'button', text: 'Orga-Link erstellen', onclick: async () => {
    err.textContent = '';
    try {
      const r = await api('c/' + c.slug + '/orga/keys', { label: label.value });
      const url = location.origin + '/c/' + c.slug + '?admin=' + r.key;
      const field = el('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Orga-Link' });
      out.replaceChildren(el('p', { class: 'note', text: 'Nur jetzt sichtbar – kopieren und nur an Orga-Leute geben. Wer ihn öffnet, kann alle Tische dieser Con verwalten.' }), field,
        el('button', { class: 'btn btn-soft btn-sm', type: 'button', text: 'Kopieren', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('Kopiert.'); } catch { field.select(); } } }));
      label.value = ''; load();
    } catch (e) { err.textContent = e.message; }
  } });
  box.append(el('h2', { style: 'margin:0', text: 'Orga-Links · ' + c.name }), el('p', { class: 'help', text: 'Mit einem Orga-Link verwaltet jemand alle Tische, Räume, Infos und Personen dieser Con – ohne Admin-Passwort.' }),
    err, el('div', { class: 'f' }, label, make), out, el('h3', { style: 'margin:8px 0 0;font-size:16px', text: 'Gültige Links' }), list,
    el('div', { class: 'row' }, el('button', { class: 'btn btn-ghost', type: 'button', text: 'Schließen', onclick: () => dlg.close() })));
  dlg.append(box); document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal(); load();
}

function conCard(c) {
  const st = c.status === 'draft' ? ['draft', 'Entwurf'] : c.status === 'archived' || c.lastDay < today() ? ['', 'Vorbei'] : ['active', c.firstDay <= today() ? 'Läuft' : 'Kommt'];
  return el('a', { class: 'card con', href: '/c/' + c.slug },
    el('span', { class: 'badge ' + st[0], text: st[1] }), el('h2', { text: c.name }),
    c.subtitle ? el('p', { class: 'help', text: c.subtitle }) : null,
    el('span', { class: 'when', text: rangeTxt(c) + ' · ' + c.startTime + ' bis ' + c.endTime + ' Uhr' }),
    el('span', { class: 'slug', text: '/c/' + c.slug }),
    adminToken ? adminActions(c) : null);
}
/* Admin-Knöpfe je Con: Orga-Links, Status, Löschen */
function adminActions(c) {
  const b = (text, fn, cls) => el('button', { class: 'btn btn-sm ' + (cls || 'btn-ghost'), type: 'button', text, onclick: ev => { ev.preventDefault(); ev.stopPropagation(); fn(); } });
  const setStatus = async (status, msg) => { try { await api('cons/status', { slug: c.slug, status }); toast(msg); await load(); } catch (e) { toast(e.message); } };
  const row = el('div', { class: 'row', style: 'justify-content:flex-start;margin-top:6px;gap:6px' });
  row.append(b('Orga-Links', () => openOrgaLinks(c)));
  if (c.status === 'draft') row.append(b('Veröffentlichen', () => setStatus('active', 'Für alle sichtbar.'), 'btn-soft'));
  if (c.status === 'active') row.append(b('Als Entwurf', () => setStatus('draft', 'Nur noch für Admin und Orga sichtbar.')), b('Archivieren', () => setStatus('archived', 'Archiviert – nur noch zum Ansehen.')));
  if (c.status === 'archived') row.append(b('Wieder aktiv', () => setStatus('active', 'Wieder aktiv.')));
  row.append(b('Löschen', async () => {
    const typed = prompt('„' + c.name + '“ endgültig löschen – mit allen Tischen, Personen, Nachrichten, Spielen und Flohmarkt-Angeboten? Das lässt sich nicht rückgängig machen.\n\nZur Bestätigung das Kürzel eintippen: ' + c.slug);
    if (typed == null) return;
    try { await api('cons/delete', { slug: c.slug, confirm: typed }); toast('„' + c.name + '“ gelöscht.'); await load(); } catch (e) { toast(e.message); }
  }));
  return row;
}
function renderHome(main) {
  const admin = !!adminToken;
  const drafts = cons.filter(c => c.status === 'draft');
  const live = cons.filter(c => c.status === 'active' && c.lastDay >= today()).sort((a, b) => a.firstDay.localeCompare(b.firstDay));
  const past = cons.filter(c => c.status !== 'draft' && !live.includes(c));
  const sec = (title, list, extra) => list.length || extra ? [el('div', { class: 'section-h' }, el('h2', { text: title }), extra || null), list.length ? el('div', { class: 'cons' }, list.map(conCard)) : null] : [];
  const nodes = [
    ...sec('Laufende und kommende Cons', live, admin ? el('a', { class: 'btn btn-primary btn-sm', href: '#/neu', text: '+ Neue Con' }) : null),
    ...(live.length ? [] : [el('div', { class: 'card empty' }, el('div', { class: 'big', text: '🎲' }), el('p', { text: 'Gerade ist keine Con geplant.' }))]),
    ...(admin ? sec('Entwürfe (nur für Admins sichtbar)', drafts) : []),
    ...sec('Vergangene Cons', past),
    admin ? updateCard() : null,
    admin ? mailCard() : null,
  ].filter(Boolean);
  main.replaceChildren(...nodes);
}

/* ---------- Update-Hinweis (Admin): neue Version im Original-Projekt? ---------- */
const UPSTREAM = 'floppi77/con-verwaltung';
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
function updateCard() {
  const box = el('div', { class: 'note', style: 'margin-top:14px', hidden: true });
  fetch('https://raw.githubusercontent.com/' + UPSTREAM + '/main/package.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(p => {
    if (!p || !p.version || !status || !newer(p.version, status.version)) return;
    box.hidden = false;
    const a = (href, text) => el('a', { href, target: '_blank', rel: 'noopener', text });
    box.append(el('b', { text: 'Neue Version ' + p.version + ' verfügbar' }), ' (installiert: ' + status.version + '). ',
      a('https://github.com/' + UPSTREAM + '/blob/main/CHANGELOG.md', 'Was neu ist'), '. ',
      el('br'), 'So übernimmst du sie: auf GitHub dein Projekt öffnen › ', el('b', { text: 'Actions' }), ' › ', el('b', { text: '„Update holen“' }), ' › ', el('b', { text: '„Run workflow“' }),
      '. Cloudflare veröffentlicht danach in ein paar Minuten von selbst – deine Daten und Einstellungen bleiben. Am besten nicht während einer Con. ',
      a('https://github.com/' + UPSTREAM + '/blob/main/docs/Update.md', 'Ausführliche Anleitung'), '.');
  }).catch(() => {});
  return box;
}

/* ---------- E-Mail-Versand (Admin): Mail-Relay für „PIN vergessen“ ---------- */
function mailCard() {
  const box = el('div', { class: 'card', style: 'margin-top:26px;display:grid;gap:10px' });
  const st = el('p', { class: 'help', text: 'Lädt …' }), err = el('div', { class: 'err', role: 'alert' });
  const inp = (ph, type) => el('input', { type: type || 'text', placeholder: ph, autocomplete: 'off', style: 'width:100%;min-height:44px;border-radius:12px;border:1px solid var(--border-strong);background:var(--bg);color:var(--text);padding:8px 12px;font-size:16px' });
  const url = inp('https://script.google.com/macros/s/…/exec'), secret = inp('Geheimer Schlüssel (mind. 16 Zeichen)'), to = inp('Deine E-Mail für einen Test', 'email');
  const gen = () => { const a = new Uint8Array(18); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/[+/=]/g, ''); };
  const b = (t, cls, fn) => el('button', { class: 'btn btn-sm ' + cls, type: 'button', text: t, onclick: fn });
  box.append(el('h2', { style: 'margin:0;font-size:18px', text: 'E-Mail-Versand für „PIN vergessen“' }),
    el('p', { class: 'help', text: 'Mails gehen über ein kleines Apps-Script aus deinem Google-Konto. Anleitung: docs/E-Mail-Versand.md im Projekt (Skript: tools/mail-relay.gs).' }), st, err,
    url, el('div', { class: 'row', style: 'justify-content:flex-start' }, secret, b('Schlüssel vorschlagen', 'btn-ghost', () => { secret.value = gen(); })),
    el('div', { class: 'row', style: 'justify-content:flex-start' }, b('Speichern', 'btn-primary', async () => {
      err.textContent = '';
      try { const r = await api('admin/mail', { url: url.value.trim(), secret: secret.value.trim() }); toast(r.configured ? 'Gespeichert.' : 'E-Mail-Versand ausgeschaltet.'); load2(); } catch (e) { err.textContent = e.message; }
    })),
    el('div', { class: 'row', style: 'justify-content:flex-start' }, to, b('Testmail senden', 'btn-soft', async () => {
      err.textContent = '';
      try { await api('admin/mail/test', { to: to.value.trim() }); toast('Testmail verschickt – bitte Posteingang prüfen.'); } catch (e) { err.textContent = e.message; }
    })));
  const load2 = async () => { try { const r = await api('admin/mail'); st.textContent = r.configured ? '✓ Eingerichtet. Personen können ihre PIN per E-Mail zurücksetzen.' : 'Noch nicht eingerichtet – PINs setzt nur die Orga zurück.'; if (r.url) url.value = r.url; } catch (e) { st.textContent = e.message; } };
  load2();
  return box;
}

/* ---------- Neue Con (Admin) ---------- */
function renderNewCon(main) {
  if (!adminToken) { location.hash = '#/'; return; }
  const err = el('div', { class: 'err', role: 'alert' });
  const con = conFields('n-');
  const visible = el('input', { type: 'checkbox', id: 'n-vis' });
  const save = el('button', { class: 'btn btn-primary', type: 'submit', text: 'Con anlegen' });
  // Vorlage: Räume, Untertitel, Logo/Favicon und „Mitspielen nur während der Con“ von einer bestehenden Con übernehmen
  const tpl = el('select', { id: 'n-tpl', style: 'width:100%;min-height:46px;border-radius:12px;border:1px solid var(--border-strong);background:var(--bg);color:var(--text);padding:10px 12px;font-size:16px' },
    el('option', { value: '', text: '– leer beginnen –' }), ...cons.map(x => el('option', { value: x.slug, text: x.name + ' (' + rangeTxt(x) + ')' })));
  const form = el('form', { class: 'card narrow', novalidate: true },
    el('h2', { style: 'margin:0', text: 'Neue Con' }), err,
    cons.length ? el('div', { class: 'f' }, el('label', { for: 'n-tpl', text: 'Einstellungen übernehmen von' }), tpl, el('p', { class: 'help', text: 'Übernimmt Räume, Untertitel, Logo, Favicon, Farbschema, „Mitspielen nur während der Con“ sowie Zimmerarten und Einstellungen der Anmeldung (ohne Termine). Tische, Personen, Anmeldungen und Nachrichten bleiben bei der alten Con.' })) : null,
    ...con.nodes,
    el('label', { class: 'f', style: 'display:flex;gap:10px;align-items:center;font-weight:600' }, visible, 'Gleich für alle sichtbar (sonst Entwurf)'),
    el('div', { class: 'row' }, el('a', { class: 'btn btn-ghost', href: '#/', text: 'Abbrechen' }), save));
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); err.textContent = ''; save.disabled = true;
    try { await api('cons', { ...con.values(), status: visible.checked ? 'active' : 'draft', copyFrom: tpl.value || undefined }); toast('Con angelegt.'); location.hash = '#/'; await load(); }
    catch (e) { err.textContent = e.message; if (e.status === 401) logout(true); }
    finally { save.disabled = false; }
  });
  main.replaceChildren(form); con.focus();
}

/* ---------- Seite einer Con (Pinnwand folgt in Phase 2) ---------- */
function renderCon(main, slug) {
  const c = cons.find(x => x.slug === slug);
  if (!c) { main.replaceChildren(el('div', { class: 'card empty' }, el('div', { class: 'big', text: '🔍' }), el('p', { text: 'Diese Con gibt es nicht (oder sie ist noch ein Entwurf).' }), el('a', { class: 'btn btn-soft', href: '#/', text: 'Zur Übersicht' }))); return; }
  document.title = c.name + ' · Con-Verwaltung';
  main.replaceChildren(el('div', { class: 'card narrow' },
    el('h2', { style: 'margin-top:0', text: c.name }), c.subtitle ? el('p', { class: 'help', text: c.subtitle }) : null,
    el('p', { text: rangeTxt(c) + ' · Beginn ' + c.startTime + ' Uhr, Ende ' + c.endTime + ' Uhr' }),
    el('p', { class: 'note', text: 'Die Spieltisch-Pinnwand für diese Con kommt mit dem nächsten Ausbauschritt.' }),
    el('a', { class: 'btn btn-soft', href: '#/', text: 'Zur Übersicht' })));
}

/* ---------- Admin ---------- */
function syncAdminBtn() {
  const b = $('admin-btn');
  b.hidden = !status || !status.setupDone;
  b.textContent = adminToken ? 'Abmelden' : 'Admin';
}
function logout(expired) {
  if (adminToken && !expired) api('admin/logout', {}).catch(() => {});
  adminToken = ''; store.set(KEY_ADMIN, '');
  toast(expired ? 'Die Anmeldung ist abgelaufen. Bitte neu anmelden.' : 'Abgemeldet.');
  load();
}
$('admin-btn').addEventListener('click', () => {
  if (adminToken) return logout();
  $('login-err').textContent = ''; $('login-pw').value = ''; $('login-code').value = ''; $('login-code-f').hidden = true; $('login-dlg').showModal(); $('login-pw').focus();
});
$('login-form').addEventListener('submit', async ev => {
  ev.preventDefault();
  const b = ev.submitter || $('login-form').querySelector('[type=submit]'); b.disabled = true;
  try {
    const r = await api('admin/login', { password: $('login-pw').value, code: $('login-code').value.trim() || undefined });
    if (r.need2fa) { $('login-code-f').hidden = false; $('login-err').textContent = ''; $('login-code').focus(); return; }
    adminToken = r.token; store.set(KEY_ADMIN, adminToken); $('login-dlg').close(); toast('Angemeldet.'); await load();
  } catch (e) { $('login-err').textContent = e.message; }
  finally { b.disabled = false; }
});
$('login-forgot').addEventListener('click', () => $('login-dlg').close());
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

/* ---------- Passwort vergessen: neu setzen mit dem Einrichtungscode ---------- */
function renderReset(main) {
  const err = el('div', { class: 'err', role: 'alert' });
  const code = el('input', { type: 'password', id: 'r-code', autocomplete: 'off', required: true });
  const pw = el('input', { type: 'password', id: 'r-pw', autocomplete: 'new-password', required: true });
  const pw2 = el('input', { type: 'password', id: 'r-pw2', autocomplete: 'new-password', required: true });
  const go = el('button', { class: 'btn btn-primary', type: 'submit', text: 'Neues Passwort speichern' });
  const form = el('form', { class: 'card', novalidate: true },
    el('h2', { style: 'margin:0', text: 'Admin-Passwort vergessen' }),
    el('p', { class: 'help', text: 'Mit dem Einrichtungscode legst du ein neues Admin-Passwort fest. Den Code hast du beim Veröffentlichen gewählt (Secret „SETUP_CODE“ im Cloudflare-Konto). Eine eingeschaltete Zwei-Faktor-Anmeldung wird dabei ausgeschaltet, und alle Geräte werden abgemeldet.' }),
    status.resetPossible ? null : el('div', { class: 'err', text: 'Auf dieser Instanz ist kein Einrichtungscode hinterlegt. Bitte im Cloudflare-Dashboard beim Worker unter Einstellungen › Variablen und Secrets ein Secret „SETUP_CODE“ (mind. 12 Zeichen) anlegen.' }),
    err,
    el('div', { class: 'f' }, el('label', { for: 'r-code', text: 'Einrichtungscode' }), code),
    el('div', { class: 'f' }, el('label', { for: 'r-pw', text: 'Neues Admin-Passwort' }), pw, el('p', { class: 'help', text: 'Mindestens 10 Zeichen.' })),
    el('div', { class: 'f' }, el('label', { for: 'r-pw2', text: 'Passwort wiederholen' }), pw2),
    el('div', { class: 'row' }, el('a', { class: 'btn btn-ghost', href: '#/', text: 'Abbrechen' }), go));
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); err.textContent = '';
    if (pw.value.length < 10) { err.textContent = 'Das Passwort braucht mindestens 10 Zeichen.'; return pw.focus(); }
    if (pw.value !== pw2.value) { err.textContent = 'Die beiden Passwörter sind verschieden.'; return pw2.focus(); }
    go.disabled = true;
    try {
      const r = await api('admin/reset', { setupCode: code.value, password: pw.value });
      adminToken = r.token; store.set(KEY_ADMIN, adminToken); toast('Neues Passwort gespeichert. Du bist angemeldet.', 5000); location.hash = '#/'; await load();
    } catch (e) { err.textContent = e.message; }
    finally { go.disabled = false; }
  });
  main.replaceChildren(form); code.focus();
}

/* ---------- Laden und Navigation ---------- */
function route() {
  const main = $('main'), h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  document.title = (status && status.instanceName) || 'Con-Verwaltung';
  syncAdminBtn();
  if (!status) return;
  if (!status.setupDone) return renderSetup(main);
  if (h === 'neu') return renderNewCon(main);
  if (h === 'passwort-vergessen') return renderReset(main);
  if (h) return renderCon(main, h);
  renderHome(main);
}
async function load() {
  try {
    status = await api('status');
    if (adminToken && status.setupDone && !(await api('admin/me')).admin) { adminToken = ''; store.set(KEY_ADMIN, ''); }
    cons = status.setupDone ? (await api('cons')).cons : [];
    $('title').textContent = status.instanceName || 'Con-Verwaltung';
    $('subtitle').textContent = status.setupDone ? 'Spieltische, Infos und Essen für eure Cons' : 'Ersteinrichtung';
    $('foot').textContent = 'Con-Verwaltung ' + status.version;
  } catch (e) {
    $('main').replaceChildren(el('div', { class: 'err', text: 'Keine Verbindung: ' + e.message }));
    return;
  }
  route();
}
window.addEventListener('hashchange', route);
load();
