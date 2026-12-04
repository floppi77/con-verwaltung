// Con-Verwaltung – Oberfläche (Phase 1: Einrichtung, Admin-Anmeldung, Cons anlegen und auflisten)
const $ = id => document.getElementById(id);
import { tfaSetup } from './zwei-faktor.js';
const KEY_ADMIN = 'cv.adminToken', KEY_USER = 'cv.adminUser';
const store = {
  get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* privates Fenster */ } },
};
let status = null, cons = [], adminToken = store.get(KEY_ADMIN), archiveMonths = 0;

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
  const user = el('input', { type: 'text', id: 's-user', maxlength: 32, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', placeholder: 'z. B. flo', required: true });
  const pw = el('input', { type: 'password', id: 's-pw', autocomplete: 'new-password', required: true });
  const pw2 = el('input', { type: 'password', id: 's-pw2', autocomplete: 'new-password', required: true });
  const con = conFields('s-');
  const s1 = el('div', { class: 'f' },
    el('div', { class: 'f' }, el('label', { for: 's-code', text: 'Einrichtungscode' }), code, el('p', { class: 'help', text: 'Den Code hast du beim Veröffentlichen festgelegt (Secret „SETUP_CODE“).' })),
    el('div', { class: 'f' }, el('label', { for: 's-inst', text: 'Name eurer Con-Verwaltung' }), inst, el('p', { class: 'help', text: 'Steht oben auf der Startseite, über allen Cons.' })));
  const s2 = el('div', { class: 'f' },
    el('div', { class: 'f' }, el('label', { for: 's-user', text: 'Dein Benutzername' }), user, el('p', { class: 'help', text: 'Du bist der Haupt-Admin: Du kannst später weitere Admins einladen. 3–32 Zeichen, ohne Leerzeichen.' })),
    el('div', { class: 'f' }, el('label', { for: 's-pw', text: 'Admin-Passwort' }), pw, el('p', { class: 'help', text: 'Mindestens 10 Zeichen. Damit legst du später Cons an. Gut aufbewahren. Vergessen? Dann setzt du es mit dem Einrichtungscode neu – den also auch aufheben.' })),
    el('div', { class: 'f' }, el('label', { for: 's-pw2', text: 'Passwort wiederholen' }), pw2));
  const s3 = el('div', { class: 'f' }, el('p', { class: 'help', text: 'Die erste Con. Weitere legst du danach als Admin an.' }), ...con.nodes);
  const back = el('button', { class: 'btn btn-ghost', type: 'button', text: 'Zurück' });
  const next = el('button', { class: 'btn btn-primary', type: 'submit', text: 'Weiter' });
  const h = el('h2', { style: 'margin:0' });
  const show = () => {
    [s1, s2, s3].forEach((s, i) => { s.hidden = i + 1 !== step; });
    [...bar.children].forEach((s, i) => s.classList.toggle('on', i < step));
    h.textContent = ['Einrichten · 1 von 3: Zugang', 'Einrichten · 2 von 3: Admin-Zugang', 'Einrichten · 3 von 3: Erste Con'][step - 1];
    back.hidden = step === 1; next.textContent = step === 3 ? 'Einrichtung abschließen' : 'Weiter'; err.textContent = '';
    ({ 1: () => code.focus(), 2: () => user.focus(), 3: () => con.focus() })[step]();
  };
  back.addEventListener('click', () => { step--; show(); });
  const form = el('form', { class: 'card narrow', novalidate: true }, bar, h, err, s1, s2, s3, el('div', { class: 'row' }, back, next));
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); err.textContent = '';
    if (step === 1) { if (!code.value.trim()) return (err.textContent = 'Bitte den Einrichtungscode eingeben.'); if (!inst.value.trim()) return (err.textContent = 'Bitte einen Namen eingeben.'); step = 2; return show(); }
    if (step === 2) { if (!/^[a-zA-Z0-9äöüÄÖÜß._-]{3,32}$/.test(user.value.trim())) return (err.textContent = 'Der Benutzername braucht 3 bis 32 Zeichen: Buchstaben, Ziffern, Punkt, Bindestrich oder Unterstrich, ohne Leerzeichen.'); if (pw.value.length < 10) return (err.textContent = 'Das Passwort braucht mindestens 10 Zeichen.'); if (pw.value !== pw2.value) return (err.textContent = 'Die beiden Passwörter sind verschieden.'); step = 3; return show(); }
    next.disabled = true;
    try {
      const r = await api('setup', { setupCode: code.value.trim(), instanceName: inst.value, username: user.value.trim(), password: pw.value, con: con.values() });
      adminToken = r.token; store.set(KEY_ADMIN, adminToken); store.set(KEY_USER, r.username || '');
      toast('Eingerichtet. Willkommen!');
      offerTfa(main, inst.value);
    } catch (e) {
      err.textContent = e.message;
      if (/Einrichtungscode/.test(e.message)) { step = 1; show(); err.textContent = e.message; }
      else if (/Benutzername/.test(e.message)) { step = 2; show(); err.textContent = e.message; }
    } finally { next.disabled = false; }
  });
  main.replaceChildren(form); show();
}

/* ---------- Startseite: Cons ---------- */

function conCard(c) {
  const st = c.status === 'draft' ? ['draft', 'Entwurf'] : c.status === 'archived' ? ['', 'Archiviert'] : c.lastDay < today() ? ['', 'Vorbei'] : ['active', c.firstDay <= today() ? 'Läuft' : 'Kommt'];
  return el('a', { class: 'card con', href: '/c/' + c.slug },
    el('span', { class: 'badge ' + st[0], text: st[1] }), el('h2', { text: c.name }),
    c.subtitle ? el('p', { class: 'help', text: c.subtitle }) : null,
    el('span', { class: 'when', text: rangeTxt(c) + ' · ' + c.startTime + ' bis ' + c.endTime + ' Uhr' }),
    el('span', { class: 'slug', text: '/c/' + c.slug }),
    adminToken && c.archiveAtMs && c.lastDay < today() ? el('span', { class: 'help', text: 'Wird am ' + new Date(c.archiveAtMs).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' }) + ' archiviert – danach sieht sie nur noch der Admin.' }) : null,
    adminToken && c.deleteAtMs ? el('span', { class: 'help', text: 'Wird am ' + new Date(c.deleteAtMs).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' }) + ' endgültig gelöscht.' }) : null,
    adminToken ? adminActions(c) : null);
}
/** Admin: archivierte Cons nach 3 Monaten automatisch löschen – ein- und ausschaltbar. */
const ARCHIVE_MONTHS = 3;
function archiveDeleteCard() {
  const on = archiveMonths > 0;
  const set = async months => {
    if (months && !confirm('Archivierte Cons ' + ARCHIVE_MONTHS + ' Monate nach dem Archivieren automatisch löschen?\n\nGelöscht wird jeweils die ganze Con: Anmeldungen, Tische, Pinnwand. Wer Einladungen zu künftigen Cons zugestimmt hat, bleibt mit Name und E-Mail in der Einladungsliste. Teilnehmer-Konten bleiben. Das lässt sich nicht rückgängig machen.')) return;
    try { await api('admin/archiv-loeschen', { months }); toast(months ? 'Eingeschaltet.' : 'Ausgeschaltet – archivierte Cons bleiben.'); await load(); } catch (e) { toast(e.message); }
  };
  return el('div', { class: 'note', style: 'display:grid;gap:8px;margin:0 0 14px' },
    el('div', null, el('b', { text: 'Archivierte Cons automatisch löschen: ' + (on ? 'an (nach ' + archiveMonths + ' Monaten)' : 'aus') })),
    el('p', { class: 'help', style: 'margin:0', text: on
      ? 'Jede archivierte Con wird ' + archiveMonths + ' Monate nach dem Archivieren mit allen Daten gelöscht (Anmeldungen, Tische, Pinnwand). Wer Einladungen zugestimmt hat, bleibt in der Einladungsliste. Der Termin steht bei der Con. „Wieder aktiv“ hält sie an.'
      : 'Archivierte Cons bleiben, bis du sie selbst löschst. Eingeschaltet wird jede ' + ARCHIVE_MONTHS + ' Monate nach dem Archivieren mit allen Daten gelöscht.' }),
    el('div', null, el('button', { class: 'btn btn-sm ' + (on ? 'btn-ghost' : 'btn-soft'), type: 'button', text: on ? 'Ausschalten' : 'Einschalten (nach ' + ARCHIVE_MONTHS + ' Monaten)', onclick: () => set(on ? 0 : ARCHIVE_MONTHS) })));
}
/* Admin-Knöpfe je Con: Verwaltung (dort auch Orga-Links), Status, Löschen */
function adminActions(c) {
  const b = (text, fn, cls) => el('button', { class: 'btn btn-sm ' + (cls || 'btn-ghost'), type: 'button', text, onclick: ev => { ev.preventDefault(); ev.stopPropagation(); fn(); } });
  const setStatus = async (status, msg) => { try { await api('cons/status', { slug: c.slug, status }); toast(msg); await load(); } catch (e) { toast(e.message); } };
  const row = el('div', { class: 'row', style: 'justify-content:flex-start;margin-top:6px;gap:6px' });
  row.append(b('Verwaltung', () => { location.href = '/c/' + c.slug + '/verwaltung'; }, 'btn-soft'));
  if (c.status === 'draft') row.append(b('Veröffentlichen', () => setStatus('active', 'Für alle sichtbar.'), 'btn-soft'));
  if (c.status === 'active') row.append(b('Als Entwurf', () => setStatus('draft', 'Nur noch für Admin und Orga sichtbar.')), b('Archivieren', () => setStatus('archived', 'Archiviert – nur noch für Admins sichtbar.')));
  if (c.status === 'archived') row.append(b('Wieder aktiv', () => { if (c.lastDay < today() && !confirm('„' + c.name + '“ wieder für alle sichtbar machen? Sie wird dann nicht mehr automatisch archiviert – das machst du später selbst.')) return; setStatus('active', 'Wieder aktiv – für alle sichtbar.'); }));
  row.append(b('Löschen', async () => {
    const typed = prompt('„' + c.name + '“ endgültig löschen – mit allen Anmeldungen, Tischen, Personen, Nachrichten, Spielen und Flohmarkt-Angeboten? Wer Einladungen zugestimmt hat, bleibt in der Einladungsliste. Das lässt sich nicht rückgängig machen.\n\nZur Bestätigung das Kürzel eintippen: ' + c.slug);
    if (typed == null) return;
    try { await api('cons/delete', { slug: c.slug, confirm: typed }); toast('„' + c.name + '“ gelöscht.'); await load(); } catch (e) { toast(e.message); }
  }));
  return row;
}
function renderHome(main) {
  const admin = !!adminToken;
  const drafts = cons.filter(c => c.status === 'draft');
  const live = cons.filter(c => c.status === 'active' && c.lastDay >= today()).sort((a, b) => a.firstDay.localeCompare(b.firstDay));
  // Vergangen: vorbei, aber noch nicht archiviert (eine Woche lang für alle sichtbar); archiviert: nur für Admins
  const byNewest = (a, b) => b.firstDay.localeCompare(a.firstDay);
  const past = cons.filter(c => c.status === 'active' && !live.includes(c)).sort(byNewest);
  const archived = cons.filter(c => c.status === 'archived').sort(byNewest);
  // Admins sehen alle drei Bereiche immer (leer mit kurzem Hinweis), alle anderen nur Bereiche mit Cons.
  const sec = (title, list, extra, empty) => list.length || extra || (admin && empty) ? [el('div', { class: 'section-h' }, el('h2', { text: title }), extra || null),
    list.length ? el('div', { class: 'cons' }, list.map(conCard)) : empty && admin ? el('p', { class: 'help', text: empty }) : null] : [];
  const nodes = [
    ...sec('Laufende und kommende Cons', live, admin ? el('a', { class: 'btn btn-primary btn-sm', href: '#/neu', text: '+ Neue Con' }) : null),
    ...(live.length ? [] : [el('div', { class: 'card empty' }, el('div', { class: 'big', text: '🎲' }), el('p', { text: 'Gerade ist keine Con geplant.' }))]),
    ...(admin ? sec('Entwürfe (nur für Admins sichtbar)', drafts, null, 'Keine Entwürfe. Eine neue Con ist zuerst ein Entwurf – nur Admin und Orga sehen sie, bis du sie veröffentlichst.') : []),
    ...sec('Vergangene Cons', past, null, 'Gerade keine. Nach dem Ende bleibt eine Con hier noch eine Woche für alle sichtbar, dann wird sie archiviert.'),
    ...(admin ? sec('Archivierte Cons (nur für Admins sichtbar)', archived, null, 'Noch keine. Eine Woche nach dem Ende wird eine Con automatisch archiviert – oder vorher hier mit „Archivieren“. Alle anderen sehen dann nur noch, dass sie vorbei ist.') : []),
    admin ? archiveDeleteCard() : null,
    admin ? updateCard() : null,
    admin ? mailCard() : null,
    admin ? themeCard() : null,
  ].filter(Boolean);
  main.replaceChildren(...nodes);
}

/* ---------- Update-Hinweis (Admin): neue Version im Original-Projekt? ---------- */
const UPSTREAM = 'floppi77/con-verwaltung';
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
function updateCard() {
  const box = el('div', { class: 'note', style: 'margin-top:14px;display:grid;gap:10px', hidden: true });
  const a = (href, text, cls) => el('a', { href, target: '_blank', rel: 'noopener', text, class: cls || null });
  const WF = '.github/workflows/update-holen.yml';
  Promise.all([
    fetch('https://raw.githubusercontent.com/' + UPSTREAM + '/main/package.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null),
    api('admin/github').catch(() => ({ repo: '' })),
  ]).then(([p, gh]) => {
    if (!status) return;
    const isNew = !!(p && p.version && newer(p.version, status.version));
    if (gh.repo === '-' && !isNew) return; // „Brauche ich nicht“ (z. B. selbst vom PC veröffentlicht)
    let repo = gh.repo === '-' ? '' : (gh.repo || '');
    // Ohne neue Version nur zeigen, solange die Update-Funktion noch nicht eingerichtet ist (Projekt unbekannt oder Workflow fehlt)
    box.hidden = !isNew && !!repo;
    const head = isNew
      ? el('div', null, el('b', { text: 'Neue Version ' + p.version + ' verfügbar' }), ' (installiert: ' + status.version + '). ', a('https://github.com/' + UPSTREAM + '/blob/main/CHANGELOG.md', 'Was neu ist'), '.')
      : el('div', null, el('b', { text: 'Updates vorbereiten (einmalig)' }), ' – damit du spätere Versionen mit einem Klick holst. Dauert eine Minute.');
    const body = el('div', { style: 'display:grid;gap:10px' });
    const draw = () => {
      if (!repo) {
        // GitHub-Projekt einmal eintragen – danach führen die Knöpfe direkt an die richtige Stelle
        const inp = el('input', { type: 'text', placeholder: 'https://github.com/dein-name/con-verwaltung', 'aria-label': 'Adresse deines GitHub-Projekts', autocapitalize: 'none', spellcheck: 'false', style: 'flex:1 1 260px;min-width:0' });
        const err = el('div', { class: 'err', role: 'alert' });
        const save = el('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Speichern', onclick: async () => {
          err.textContent = ''; save.disabled = true;
          try { repo = (await api('admin/github', { repo: inp.value })).repo; box.hidden = !isNew; draw(); } catch (e) { err.textContent = e.message; } finally { save.disabled = false; }
        } });
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') save.click(); });
        const skip = isNew ? null : el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Brauche ich nicht', title: 'Z. B. wenn du selbst vom PC aus veröffentlichst',
          onclick: async () => { try { await api('admin/github', { repo: '-' }); box.hidden = true; } catch (e) { err.textContent = e.message; } } });
        body.replaceChildren(
          el('div', null, el('b', { text: 'Einmalig: Wo liegt dein Projekt auf GitHub?' }), ' Die Adresse steht in GitHub oben, z. B. github.com/anna/con-verwaltung (die Kopie, die der Deploy-Knopf angelegt hat). Danach bringen dich die Knöpfe hier direkt an die richtige Stelle.'),
          el('div', { class: 'row', style: 'justify-content:flex-start;gap:8px;flex-wrap:wrap' }, inp, save, skip), err);
        return;
      }
      const base = 'https://github.com/' + repo;
      const setup = el('div', { style: 'display:grid;gap:6px' });
      if (!isNew) { // nur noch prüfen, ob die Update-Funktion da ist
        body.replaceChildren(el('div', null, 'Dein GitHub-Projekt: ', a(base, repo), ' · ',
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'ändern', style: 'min-height:0;padding:2px 8px', onclick: () => { repo = ''; box.hidden = false; draw(); } })), setup);
      } else body.replaceChildren(
        el('div', null, 'Dein GitHub-Projekt: ', a(base, repo), ' · ',
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'ändern', style: 'min-height:0;padding:2px 8px', onclick: () => { repo = ''; draw(); } })),
        el('div', { class: 'row', style: 'justify-content:flex-start;gap:8px;flex-wrap:wrap' },
          a(base + '/actions/workflows/update-holen.yml', 'Update holen (GitHub)', 'btn btn-primary btn-sm')),
        el('div', { class: 'help', style: 'margin:0' }, 'Dort rechts ', el('b', { text: '„Run workflow“' }), ' und den grünen Knopf ', el('b', { text: '„Run workflow“' }),
          ' klicken. Cloudflare veröffentlicht danach in ein paar Minuten von selbst – deine Daten und Einstellungen bleiben. Am besten nicht während einer Con. GitHub fragt vorher nach deiner Anmeldung, falls nötig.'),
        setup);
      // Fehlt der Workflow (Kopien vom Deploy-Knopf haben ihn anfangs nicht)? Bei öffentlichen Projekten prüfbar.
      fetch('https://api.github.com/repos/' + repo + '/contents/' + WF, { headers: { accept: 'application/vnd.github+json' } }).then(r => {
        if (r.ok) { if (!isNew) box.hidden = true; return; } // vorhanden – ohne neue Version nichts zu tun
        return fetch('https://raw.githubusercontent.com/' + UPSTREAM + '/main/' + WF, { cache: 'no-store' }).then(x => x.ok ? x.text() : '').then(yml => {
          if (!yml) return;
          box.hidden = false;
          const newFile = base + '/new/main?filename=' + encodeURIComponent(WF) + '&value=' + encodeURIComponent(yml);
          setup.replaceChildren(
            el('div', null, el('b', { text: 'Kein „Update holen“ in deinem Projekt? ' }), r.status === 404 ? 'GitHub findet die Update-Funktion bei dir nicht (oder dein Projekt ist privat). ' : '',
              'Kopien über den Deploy-Knopf bekommen sie anfangs nicht mit. Einmalig einrichten – GitHub öffnet eine neue Datei mit fertigem Inhalt:'),
            el('div', { class: 'row', style: 'justify-content:flex-start;gap:8px;flex-wrap:wrap' }, a(newFile, 'Update-Funktion einrichten (GitHub)', 'btn btn-soft btn-sm'),
              el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Inhalt kopieren', onclick: async () => {
                try { await navigator.clipboard.writeText(yml); toast('Kopiert – auf GitHub ins leere Textfeld einfügen.'); } catch { toast('Kopieren ging nicht – bitte die Anleitung nutzen.'); }
              } })),
            el('div', { class: 'help', style: 'margin:0' }, 'Dort oben rechts ', el('b', { text: '„Commit changes …“' }), ' und im Fenster noch einmal ', el('b', { text: '„Commit changes“' }),
              '. Ist das Textfeld leer, vorher „Inhalt kopieren“ und dort einfügen. Danach den Knopf „Update holen“ oben benutzen. Steht bei Actions ein Hinweis, dass Workflows aus sind: „I understand my workflows, go ahead and enable them“.'));
        });
      }).catch(() => {});
    };
    draw();
    box.append(head, body, el('div', { class: 'help', style: 'margin:0' }, a('https://github.com/' + UPSTREAM + '/blob/main/docs/Update.md', 'Ausführliche Anleitung')));
  }).catch(() => {});
  return box;
}
function mailCard() {
  const st = el('div', { class: 'help', text: 'Lädt …' });
  const go = el('a', { class: 'btn btn-primary btn-sm', href: '#/e-mail-versand', text: 'E-Mail-Versand einrichten' });
  const box = el('div', { class: 'card', style: 'margin-top:26px;display:grid;gap:10px' },
    el('h2', { style: 'margin:0;font-size:18px', text: 'E-Mail-Versand' }),
    el('p', { class: 'help', text: 'Für Anmeldebestätigungen, Rundmails, Einladungen und „PIN vergessen“. Die Mails gehen über ein kleines Skript aus deinem Google-Konto (kostenlos, bis ca. 100 am Tag).' }),
    st, el('div', { class: 'row', style: 'justify-content:flex-start' }, go));
  api('admin/mail').then(r => {
    if (r.configured) {
      st.replaceChildren(el('span', { style: 'display:inline-flex;align-items:center;gap:8px;background:var(--brand-soft);color:var(--brand-ink);font-weight:700;border-radius:999px;padding:6px 14px' }, el('span', { 'aria-hidden': 'true', style: 'font-size:18px', text: '✓' }), 'Eingerichtet – Mails gehen raus.'));
      go.textContent = 'E-Mail-Versand ändern'; go.className = 'btn btn-ghost btn-sm';
    } else st.textContent = 'Noch nicht eingerichtet.';
  }).catch(e => { st.textContent = e.message; });
  return box;
}

/* ---------- Nach der Einrichtung: Zwei-Faktor-Anmeldung gleich anbieten ---------- */
function offerTfa(main, instance) {
  const done = async () => { location.hash = '#/'; await load(); };
  main.replaceChildren(el('div', { class: 'card', style: 'display:grid;gap:12px' },
    el('h2', { style: 'margin:0', text: 'Admin-Zugang absichern' }),
    el('p', { class: 'help', style: 'margin:0', text: 'Empfohlen: Zusätzlich zum Passwort fragt die Anmeldung nach einem Code aus einer Authenticator-App auf deinem Handy. Wer nur dein Passwort kennt, kommt so nicht hinein. Dauert etwa 2 Minuten – oder später in der Verwaltung unter Admin › Admin-Zugang.' }),
    tfaSetup({ post: (path, body) => api(path, body), toast, instance, onDone: done, onCancel: done, cancelText: 'Später' })));
}

/* ---------- Farbschema der Startseite (wie bei den Cons) ---------- */
const SCHEMES = [['gruen', 'Grün', '#1e6b3c'], ['petrol', 'Petrol', '#0f766e'], ['blau', 'Blau', '#1f5fa8'], ['lila', 'Lila', '#6b3fa0'], ['pink', 'Beere', '#a8306b'], ['rot', 'Rot', '#b3261e'], ['orange', 'Orange', '#b45309'], ['grau', 'Anthrazit', '#44505c']];
let themeShown = '';
async function applyStartTheme(t) {
  t = t || 'gruen'; if (t === themeShown) return;
  try {
    const css = await (await fetch('/api/theme.css?t=' + encodeURIComponent(t))).text();
    let st = document.getElementById('con-theme');
    if (!st) { st = document.createElement('style'); st.id = 'con-theme'; document.head.append(st); }
    st.textContent = css; themeShown = t;
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || meta.content;
  } catch { /* bleibt beim Standard */ }
}
function themeCard() {
  const box = el('div', { class: 'card', style: 'margin-top:14px;display:grid;gap:10px' });
  const sel = el('select', { 'aria-label': 'Farbschema der Startseite', style: 'min-height:44px;border-radius:12px;border:1px solid var(--border-strong);background:var(--bg);color:var(--text);padding:8px 12px;font-size:16px' },
    el('option', { value: '', text: 'Automatisch – wie die aktuelle Con' }), SCHEMES.map(([k, t]) => el('option', { value: k, text: t })), el('option', { value: 'eigen', text: 'Eigene Farbe …' }));
  const isHex = v => /^#[0-9a-f]{6}$/i.test(v || '');
  sel.value = status.auto ? '' : (isHex(status.theme) ? 'eigen' : status.theme);
  const col = el('input', { type: 'color', value: isHex(status.theme) ? status.theme : '#1e6b3c', 'aria-label': 'Eigene Farbe', style: 'width:56px;height:44px;border-radius:12px;border:1px solid var(--border-strong);background:var(--surface)' });
  col.hidden = sel.value !== 'eigen';
  const save = async () => {
    const v = sel.value === 'eigen' ? col.value : sel.value || null;
    try { const r = await api('admin/theme', { theme: v }); status.theme = r.theme; status.auto = r.auto; applyStartTheme(r.theme); toast('Farbschema gespeichert.'); } catch (e) { toast(e.message); }
  };
  sel.addEventListener('change', () => { col.hidden = sel.value !== 'eigen'; save(); });
  col.addEventListener('change', save);
  box.append(el('h2', { style: 'margin:0;font-size:18px', text: 'Farbschema der Startseite' }),
    el('p', { class: 'help', text: 'Automatisch übernimmt die Startseite das Farbschema der laufenden oder nächsten Con. Die Farben der einzelnen Cons stellst du in deren Verwaltung unter Con › „Name & Aussehen“ ein.' }),
    el('div', { class: 'row', style: 'justify-content:flex-start;gap:10px' }, sel, col));
  return box;
}

/* ---------- E-Mail-Versand einrichten: Schritt für Schritt mit fertigem Skript ---------- */
async function renderMailSetup(main) {
  if (!adminToken) { location.hash = '#/'; return; }
  const inp = (ph, type) => el('input', { type: type || 'text', placeholder: ph, autocomplete: 'off', style: 'width:100%;min-height:44px;border-radius:12px;border:1px solid var(--border-strong);background:var(--bg);color:var(--text);padding:8px 12px;font-size:16px' });
  const gen = () => { const a = new Uint8Array(24); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/[+/=]/g, '').slice(0, 32); };
  const b = (t, cls, fn) => el('button', { class: 'btn btn-sm ' + cls, type: 'button', text: t, onclick: fn });
  const err = el('div', { class: 'err', role: 'alert' }), st = el('p', { class: 'help', text: '' });
  const url = inp('https://script.google.com/macros/s/…/exec'), to = inp('Deine E-Mail für einen Test', 'email');
  let secret = gen(), template = '';
  try { template = await (await fetch('/mail-relay.gs', { cache: 'no-store' })).text(); } catch { /* unten Hinweis */ }
  let configured = false;
  try { configured = !!(await api('admin/mail')).configured; } catch { /* egal */ }
  const code = el('textarea', { readonly: true, wrap: 'off', spellcheck: 'false', 'aria-label': 'Code für Google Apps Script', style: 'white-space:pre;overflow:auto;width:100%;min-height:220px;font:12.5px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;border-radius:12px;border:1px solid var(--border-strong);background:var(--surface-2);color:var(--text);padding:10px' });
  const fill = () => { code.value = template.replace("'HIER-DEN-GEHEIMEN-SCHLUESSEL-EINTRAGEN'", "'" + secret + "'"); };
  fill();
  const step = (n, title, ...kids) => el('div', { class: 'card', style: 'display:grid;gap:8px' }, el('h3', { style: 'margin:0;font-size:16px', text: n + ' · ' + title }), ...kids);
  const p = t => el('p', { class: 'help', style: 'margin:0' }, ...t);
  main.replaceChildren(el('div', { style: 'display:grid;gap:14px' },
    el('div', null, el('a', { href: '#/', class: 'btn btn-ghost btn-sm', text: '‹ Zur Übersicht' })),
    el('h2', { style: 'margin:0', text: configured ? 'E-Mail-Versand ändern' : 'E-Mail-Versand einrichten' }),
    configured ? el('p', { class: 'help', text: 'Der Versand ist schon eingerichtet und läuft. Hier nur weitermachen, wenn du ein anderes Google-Konto nehmen oder das Skript erneuern willst (z. B. für längere Rundmails) – bis du in Schritt 4 speicherst, bleibt alles wie es ist.' }) : null,
    el('p', { class: 'help', text: 'Etwa 10 Minuten. Du brauchst ein Google-Konto (z. B. das eurer Orga). Die Mails kommen dann von dieser Adresse.' }),
    st,
    step(1, 'Code kopieren',
      p(['Dieser Code enthält schon deinen persönlichen Schlüssel. Er bleibt nur in diesem Fenster – nicht weitergeben.']),
      code,
      el('div', { class: 'row', style: 'justify-content:flex-start' },
        b('Code kopieren', 'btn-primary', async () => { try { await navigator.clipboard.writeText(code.value); toast('Code kopiert.'); } catch { code.select(); toast('Bitte markierten Code kopieren.'); } }),
        b('Neuen Schlüssel erzeugen', 'btn-ghost', () => { secret = gen(); fill(); toast('Neuer Schlüssel – bitte den Code erneut kopieren.'); }))),
    step(2, 'In Google Apps Script einfügen',
      p(['Mit deinem Google-Konto ', el('a', { href: 'https://script.google.com/create', target: '_blank', rel: 'noopener', text: 'script.google.com/create' }), ' öffnen – das legt ein neues Projekt an. Oben links den Namen anklicken und z. B. „Con-Verwaltung Mail“ nennen.']),
      p(['Im Editor ', el('b', { text: 'alles markieren und löschen' }), ', den kopierten Code einfügen und ', el('b', { text: 'speichern' }), ' (Disketten-Symbol oder Strg+S).'])),
    step(3, 'Als Web-App bereitstellen',
      p(['Oben rechts ', el('b', { text: '„Bereitstellen“ › „Neue Bereitstellung“' }), '. Beim Zahnrad neben „Typ auswählen“ ', el('b', { text: '„Web-App“' }), ' wählen.']),
      p([el('b', { text: 'Ausführen als: „Ich“' }), ' und ', el('b', { text: 'Wer hat Zugriff: „Jeder“' }), ' einstellen › ', el('b', { text: '„Bereitstellen“' }), '.']),
      p(['Google fragt einmal nach Berechtigungen: ', el('b', { text: '„Zugriff autorisieren“' }), ', dein Konto wählen. Erscheint „Google hat diese App nicht überprüft“: ', el('b', { text: '„Erweitert“ › „Zu Con-Verwaltung Mail wechseln (unsicher)“' }), ' – das ist dein eigenes Skript – und ', el('b', { text: '„Zulassen“' }), '.']),
      p(['Zum Schluss die ', el('b', { text: 'Web-App-URL' }), ' kopieren (sie endet auf ', el('code', { text: '/exec' }), ').'])),
    step(4, 'Hier eintragen und testen',
      p(['Die Web-App-URL einfügen und speichern – der Schlüssel aus Schritt 1 wird automatisch mitgespeichert.']),
      err, url,
      el('div', { class: 'row', style: 'justify-content:flex-start' }, b('Speichern', 'btn-primary', async () => {
        err.textContent = '';
        try { const r = await api('admin/mail', { url: url.value.trim(), secret }); toast(r.configured ? 'Gespeichert – jetzt eine Testmail schicken.' : 'E-Mail-Versand ausgeschaltet.'); loadSt(); } catch (e) { err.textContent = e.message; }
      })),
      el('div', { class: 'row', style: 'justify-content:flex-start' }, to, b('Testmail senden', 'btn-soft', async () => {
        err.textContent = '';
        try { await api('admin/mail/test', { to: to.value.trim() }); toast('Testmail verschickt – bitte Posteingang (und Spam-Ordner) prüfen.', 6000); } catch (e) { err.textContent = e.message; }
      })),
      p(['Kommt keine Mail an? URL und Schritt 3 prüfen („Zugriff: Jeder“). Nach jeder Änderung am Skript braucht es eine ', el('b', { text: 'neue Bereitstellung' }), ' (oder „Bereitstellungen verwalten“ › Version „Neu“).']))));
  if (!template) err.textContent = 'Der Code ließ sich nicht laden. Bitte die Seite neu laden.';
  const loadSt = () => api('admin/mail').then(r => { st.textContent = r.configured ? '✓ Zurzeit eingerichtet' + (r.url ? ' (' + r.url.replace(/^https:\/\//, '').slice(0, 48) + '…)' : '') + '. Neu einrichten ersetzt die bisherige Verbindung.' : 'Noch nicht eingerichtet.'; }).catch(() => {});
  loadSt();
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
  $('login-err').textContent = ''; $('login-pw').value = ''; $('login-code').value = ''; $('login-code-f').hidden = true;
  $('login-user').value = store.get(KEY_USER); $('login-dlg').showModal(); ($('login-user').value ? $('login-pw') : $('login-user')).focus();
});
$('login-form').addEventListener('submit', async ev => {
  ev.preventDefault();
  const b = ev.submitter || $('login-form').querySelector('[type=submit]'); b.disabled = true;
  try {
    const r = await api('admin/login', { username: $('login-user').value.trim() || undefined, password: $('login-pw').value, code: $('login-code').value.trim() || undefined });
    if (r.need2fa) { $('login-code-f').hidden = false; $('login-err').textContent = ''; $('login-code').focus(); return; }
    adminToken = r.token; store.set(KEY_ADMIN, adminToken); store.set(KEY_USER, r.username || ''); $('login-dlg').close();
    toast(r.recovered ? 'Angemeldet mit dem Wiederherstellungscode. Die Zwei-Faktor-Anmeldung ist jetzt aus – bitte in der Verwaltung neu einrichten.' : 'Angemeldet.'); await load();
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
    el('p', { class: 'help', text: 'Mit dem Einrichtungscode legst du ein neues Passwort für den Haupt-Admin fest (weitere Admins bekommen vom Haupt-Admin einen neuen Einladungslink). Den Code hast du beim Veröffentlichen gewählt (Secret „SETUP_CODE“ im Cloudflare-Konto). Eine eingeschaltete Zwei-Faktor-Anmeldung wird dabei ausgeschaltet, und alle Geräte werden abgemeldet.' }),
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
      adminToken = r.token; store.set(KEY_ADMIN, adminToken); store.set(KEY_USER, r.username || ''); toast('Neues Passwort gespeichert. Dein Benutzername: ' + r.username, 6000); location.hash = '#/'; await load();
    } catch (e) { err.textContent = e.message; }
    finally { go.disabled = false; }
  });
  main.replaceChildren(form); code.focus();
}

/* ---------- Einladung als Admin annehmen: eigenes Passwort festlegen ---------- */
async function renderInvite(main, token) {
  main.replaceChildren(el('p', { class: 'help', text: 'Lädt …' }));
  let info;
  try { info = await api('admin/invite/check', { token }); }
  catch (e) {
    main.replaceChildren(el('div', { class: 'card', style: 'display:grid;gap:12px' }, el('h2', { style: 'margin:0', text: 'Einladung' }),
      el('div', { class: 'err', text: e.message }), el('div', { class: 'row', style: 'justify-content:flex-start' }, el('a', { class: 'btn btn-soft', href: '#/', text: 'Zur Startseite' }))));
    return;
  }
  const err = el('div', { class: 'err', role: 'alert' });
  const user = el('input', { type: 'text', id: 'i-user', value: info.username, readonly: true, autocomplete: 'username' });
  const pw = el('input', { type: 'password', id: 'i-pw', autocomplete: 'new-password', required: true });
  const pw2 = el('input', { type: 'password', id: 'i-pw2', autocomplete: 'new-password', required: true });
  const go = el('button', { class: 'btn btn-primary', type: 'submit', text: 'Zugang anlegen' });
  const other = adminToken ? el('div', { class: 'err', text: 'Auf diesem Gerät ist schon jemand als Admin angemeldet' + (store.get(KEY_USER) ? ' („' + store.get(KEY_USER) + '“)' : '') + '. Dieser Link ist für „' + info.username + '“ – wer ihn annimmt, ist danach hier als „' + info.username + '“ angemeldet.' }) : null;
  const until = new Date(info.expiresMs).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const form = el('form', { class: 'card', novalidate: true },
    el('h2', { style: 'margin:0', text: 'Admin-Zugang einrichten' }),
    el('p', { class: 'help', text: 'Du wurdest als Admin für „' + (info.instanceName || 'Con-Verwaltung') + '“ eingeladen. Lege dein eigenes Passwort fest – danach bist du angemeldet. Der Link gilt einmal, bis ' + until + ' Uhr.' }),
    other, err,
    el('div', { class: 'f' }, el('label', { for: 'i-user', text: 'Dein Benutzername' }), user, el('p', { class: 'help', text: 'Damit meldest du dich künftig an (später änderbar).' })),
    el('div', { class: 'f' }, el('label', { for: 'i-pw', text: 'Passwort' }), pw, el('p', { class: 'help', text: 'Mindestens 10 Zeichen.' })),
    el('div', { class: 'f' }, el('label', { for: 'i-pw2', text: 'Passwort wiederholen' }), pw2),
    el('div', { class: 'row' }, el('a', { class: 'btn btn-ghost', href: '#/', text: 'Abbrechen' }), go));
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); err.textContent = '';
    if (pw.value.length < 10) { err.textContent = 'Das Passwort braucht mindestens 10 Zeichen.'; return pw.focus(); }
    if (pw.value !== pw2.value) { err.textContent = 'Die beiden Passwörter sind verschieden.'; return pw2.focus(); }
    go.disabled = true;
    try {
      const r = await api('admin/invite/accept', { token, password: pw.value });
      adminToken = r.token; store.set(KEY_ADMIN, adminToken); store.set(KEY_USER, r.username || '');
      history.replaceState(null, '', location.pathname + '#/'); // Einladungslink aus der Adresszeile
      toast('Willkommen, ' + r.username + '!');
      offerTfa(main, info.instanceName);
    } catch (e) { err.textContent = e.message; }
    finally { go.disabled = false; }
  });
  main.replaceChildren(form); pw.focus();
}

/* ---------- Bug melden / Feature-Wunsch (Admin) ---------- */
const FEEDBACK_TO = 'jp@jpfa.eu';
/** Grobe Gerätebeschreibung als Vorschlag (bleibt änderbar). */
function deviceGuess() {
  const u = navigator.userAgent;
  const os = /iPhone/.test(u) ? 'iPhone' : /iPad|Macintosh.*Mobile/.test(u) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS X|Macintosh/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : '';
  const br = /Edg\//.test(u) ? 'Edge' : /Firefox\//.test(u) ? 'Firefox' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : '';
  return [os, br].filter(Boolean).join(', ') + ' · Bildschirm ' + screen.width + '×' + screen.height;
}
async function renderFeedback(main) {
  if (!adminToken) { location.hash = '#/'; return; }
  let mailReady = false;
  try { mailReady = !!(await api('admin/mail')).configured; } catch { /* egal */ }
  let kind = 'bug';
  const err = el('div', { class: 'err', role: 'alert' });
  const field = (label, input, help) => el('div', { class: 'f' }, el('label', { text: label }), input, help ? el('p', { class: 'help', text: help }) : null);
  const style = 'width:100%;border-radius:12px;border:1px solid var(--border-strong);background:var(--bg);color:var(--text);padding:10px 12px;font-size:16px;font-family:inherit';
  const text = el('textarea', { rows: 8, maxlength: 5000, style: style + ';min-height:180px;line-height:1.45', 'aria-label': 'Beschreibung' });
  const device = el('input', { type: 'text', maxlength: 300, value: deviceGuess(), style: style + ';min-height:44px', 'aria-label': 'Gerät und Browser' });
  const hint = el('p', { class: 'help', style: 'margin:0' });
  const radios = el('div', { class: 'row', style: 'justify-content:flex-start;gap:8px;flex-wrap:wrap' });
  const sync = () => {
    radios.replaceChildren(...[['bug', '🐞 Fehler melden'], ['feature', '💡 Wunsch / Idee']].map(([k, t]) =>
      el('button', { type: 'button', class: 'btn btn-sm ' + (kind === k ? 'btn-primary' : 'btn-ghost'), 'aria-pressed': String(kind === k), text: t, onclick: () => { kind = k; sync(); } })));
    hint.textContent = kind === 'bug'
      ? 'Bitte möglichst genau: Was hast du gemacht (Schritt für Schritt), was ist passiert, was hättest du erwartet? Wo genau (Seite, Bereich)? Gibt es eine Fehlermeldung – dann gern wörtlich. Und unbedingt das Gerät mit Browser angeben (unten schon vorausgefüllt).'
      : 'Was soll die Con-Verwaltung können, und wofür braucht ihr das? Ein kurzes Beispiel aus eurer Con hilft sehr.';
    text.placeholder = kind === 'bug' ? 'z. B. Verwaltung › Zimmerplan: Nach dem Zuweisen von Zimmer AH 101 springt die Liste nach oben und …' : 'z. B. Beim Essensplan wäre es praktisch, wenn …';
  };
  sync();
  const subject = () => 'Con-Verwaltung: ' + (kind === 'feature' ? 'Feature' : 'Bug');
  const fullText = () => text.value.trim() + '\n\n—\nGerät / Browser: ' + (device.value.trim() || 'nicht angegeben') + '\nCon-Verwaltung ' + (status ? status.version : '') + ' (' + location.origin + ')';
  const send = el('button', { class: 'btn btn-primary', type: 'button', text: mailReady ? 'Abschicken' : 'Im Mailprogramm öffnen', onclick: async () => {
    err.textContent = '';
    if (text.value.trim().length < 10) { err.textContent = 'Bitte etwas genauer beschreiben (mindestens 10 Zeichen).'; text.focus(); return; }
    if (!mailReady) { location.href = 'mailto:' + FEEDBACK_TO + '?subject=' + encodeURIComponent(subject()) + '&body=' + encodeURIComponent(fullText()); return; }
    send.disabled = true;
    try {
      await api('admin/feedback', { kind, text: text.value, device: device.value });
      text.value = ''; toast(kind === 'bug' ? 'Danke! Die Fehlermeldung ist unterwegs.' : 'Danke! Dein Wunsch ist unterwegs.');
    } catch (e) {
      if (e.status === 409) { location.href = 'mailto:' + FEEDBACK_TO + '?subject=' + encodeURIComponent(subject()) + '&body=' + encodeURIComponent(fullText()); return; }
      err.textContent = e.message;
    } finally { send.disabled = false; }
  } });
  main.replaceChildren(el('div', { class: 'card', style: 'display:grid;gap:14px' },
    el('div', null, el('a', { href: '#/', class: 'btn btn-ghost btn-sm', text: '‹ Zur Übersicht' })),
    el('h2', { style: 'margin:0', text: 'Bug melden / Wunsch äußern' }),
    el('p', { class: 'help', style: 'margin:0', text: 'Geht direkt an den Entwickler der Con-Verwaltung (' + FEEDBACK_TO + ').' + (mailReady ? ' Verschickt wird über euren eingerichteten Mailversand.' : ' Ohne eingerichteten Mailversand öffnet sich dein Mailprogramm mit fertigem Text.') }),
    radios, hint, err,
    field('Beschreibung', text),
    field('Gerät und Browser', device, 'Vorausgefüllt aus deinem Browser – bitte ergänzen, z. B. „iPhone 13, iOS 18, Safari“ oder „Pinnwand als App auf dem Home-Bildschirm“.'),
    el('div', { class: 'row', style: 'justify-content:flex-start' }, send)));
  text.focus();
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
  if (h === 'e-mail-versand') return renderMailSetup(main);
  if (h === 'feedback') return renderFeedback(main);
  if (h.startsWith('admin-einladung/')) return renderInvite(main, h.slice(16));
  if (h) return renderCon(main, h);
  renderHome(main);
}
async function load() {
  try {
    status = await api('status');
    if (adminToken && status.setupDone && !(await api('admin/me')).admin) { adminToken = ''; store.set(KEY_ADMIN, ''); }
    const cr = status.setupDone ? await api('cons') : { cons: [] };
    cons = cr.cons; archiveMonths = cr.archiveDeleteMonths || 0;
    $('title').textContent = status.instanceName || 'Con-Verwaltung';
    $('subtitle').textContent = status.setupDone ? 'Spieltische, Infos und Essen für eure Cons' : 'Ersteinrichtung';
    $('foot').textContent = 'Con-Verwaltung ' + status.version;
    applyStartTheme(status.theme);
  } catch (e) {
    $('main').replaceChildren(el('div', { class: 'err', text: 'Keine Verbindung: ' + e.message }));
    return;
  }
  route();
}
window.addEventListener('hashchange', route);
load();
