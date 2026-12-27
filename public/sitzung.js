// Abgelaufene Anmeldung beim Speichern: nicht still abmelden, sondern ein Fenster über die Seite legen – die Eingaben
// bleiben stehen. Admins melden sich darin neu an (auch mit Zwei-Faktor-Code), danach wiederholt die Seite genau diesen
// Speichervorgang einmal. Orga-Links haben kein Passwort: Hinweis, den Link neu zu öffnen, dann „Nochmal versuchen“.
// Genutzt von app.js (Startseite) und verwaltung.js (api, apiUpload, rootApi).
import { T } from './verwaltung-i18n.js';

let open = null; // laufendes Fenster: mehrere gleichzeitige 401 teilen sich eines

function h(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) n.append(c);
  return n;
}

/**
 * kind 'admin': neu anmelden → true (neues Token liegt in localStorage „cv.adminToken“), Abbrechen → false.
 * plain 'neu': Auf diesem Gerät war noch niemand angemeldet.
 * plain: Es steht nichts Ungespeichertes auf der Seite (Verwaltung gerade erst geöffnet) – dann ohne den Satz zum Speichern.
 * kind 'orga': Orga-Link neu öffnen, dann „Nochmal versuchen“ → true, Abbrechen → false.
 */
export function sessionExpired(kind, plain) {
  if (open) return open;
  open = new Promise(resolve => {
    const err = h('div', { class: 'err', role: 'alert' });
    const done = ok => { dlg.close(); dlg.remove(); open = null; resolve(ok); };
    let body;
    if (kind === 'admin') {
      let user = ''; try { user = localStorage.getItem('cv.adminUser') || ''; } catch { /* privat */ }
      const u = h('input', { type: 'text', id: 'rl-user', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', maxlength: '32', value: user });
      const pw = h('input', { type: 'password', id: 'rl-pw', autocomplete: 'current-password', required: true });
      const code = h('input', { type: 'text', id: 'rl-code', autocomplete: 'one-time-code', maxlength: '30', placeholder: T('6 Ziffern') });
      const codeF = h('div', { class: 'f', hidden: true }, h('label', { for: 'rl-code', text: T('Code aus der Authenticator-App') }), code);
      const go = h('button', { class: 'btn btn-primary', type: 'submit', text: plain ? T('Anmelden') : T('Anmelden und speichern') });
      body = h('form', { class: 'card', novalidate: true, onsubmit: async ev => {
        ev.preventDefault(); err.textContent = '';
        if (!pw.value) { err.textContent = T('Bitte das Passwort eingeben.'); return pw.focus(); }
        go.disabled = true;
        try {
          const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ username: u.value.trim() || undefined, password: pw.value, code: code.value.trim() || undefined }) });
          const r = await window.CV.json(res);
          if (!res.ok) throw new Error(r.error || T('Anmelden hat nicht geklappt.'));
          if (r.need2fa) { codeF.hidden = false; code.focus(); return; }
          try { localStorage.setItem('cv.adminToken', r.token); localStorage.setItem('cv.adminUser', r.username || ''); } catch { /* privat */ }
          dispatchEvent(new Event('cv-admin'));
          done(true);
        } catch (e) { err.textContent = e.message === 'Failed to fetch' ? T('Keine Verbindung zum Server. Bitte gleich noch einmal versuchen.') : e.message; }
        finally { go.disabled = false; }
      } },
        h('h2', { id: 'rl-h', style: 'margin:0', text: plain === 'neu' ? T('Admin-Anmeldung') : T('Anmeldung abgelaufen') }),
        plain === 'neu' ? null : h('p', { class: 'help', text: plain ? T('Melde dich neu an, dann geht es hier weiter.') : T('Deine Eingaben sind noch da. Melde dich neu an – danach wird gleich gespeichert.') }),
        err,
        h('div', { class: 'f' }, h('label', { for: 'rl-user', text: T('Benutzername') }), u),
        h('div', { class: 'f' }, h('label', { for: 'rl-pw', text: T('Passwort') }), pw),
        codeF,
        h('div', { class: 'row' }, h('button', { class: 'btn btn-ghost', type: 'button', text: T('Abbrechen'), onclick: () => done(false) }), go));
      setTimeout(() => (u.value ? pw : u).focus(), 0);
    } else {
      body = h('div', { class: 'card' },
        h('h2', { id: 'rl-h', style: 'margin:0', text: T('Orga-Zugang abgelaufen') }),
        h('p', { class: 'help', text: T('Deine Eingaben sind noch da. Öffne deinen Orga-Link noch einmal – am besten in einem neuen Tab – und tippe dann hier auf „Nochmal versuchen“.') }),
        h('div', { class: 'row' }, h('button', { class: 'btn btn-ghost', type: 'button', text: T('Abbrechen'), onclick: () => done(false) }),
          h('button', { class: 'btn btn-primary', type: 'button', text: T('Nochmal versuchen'), onclick: () => done(true) })));
    }
    const dlg = h('dialog', { class: 'relogin', 'aria-labelledby': 'rl-h' }, body);
    dlg.addEventListener('cancel', ev => { ev.preventDefault(); done(false); });
    document.body.append(dlg); dlg.showModal();
  });
  return open;
}
