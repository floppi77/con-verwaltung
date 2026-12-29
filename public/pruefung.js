// Vorabprüfung: Liste aus GET/POST /api/c/<kürzel>/orga/pruefung als Dialog.
// Mit Aktion (Veröffentlichen, Anmeldung öffnen): kritische Punkte muss man bewusst bestätigen; ohne Funde geht es gleich weiter.
// Ohne Aktion („Vorab prüfen“): nur ansehen. Die Texte kommen deutsch vom Server; die Oberfläche übersetzt sie (i18n.js).
import { T, tf } from './verwaltung-i18n.js';
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) n.append(kid);
  return n;
}

/** Prüfliste holen. reg: noch nicht gespeicherte Anmeldungs-Einstellungen. */
export async function loadChecks(slug, token, reg) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = tf('Bearer {*}', token);
  const res = await fetch('/api/c/' + encodeURIComponent(slug) + '/orga/pruefung', reg ? { method: 'POST', headers, body: JSON.stringify({ reg }) } : { headers });
  const data = await window.CV.json(res);
  if (!res.ok) throw new Error(data.error || T('Die Vorabprüfung ging gerade nicht.'));
  return data.checks || [];
}

/**
 * Dialog zeigen. action: Text des Knopfs (z. B. „Veröffentlichen“) – dann Promise<boolean> „weitermachen?“;
 * ohne action nur zum Ansehen (Promise<false> beim Schließen). Ohne Funde und mit action: sofort true.
 */
/** Manche Punkte meinen eine zugeklappte Karte: jetzt öffnen oder für die Zielseite vormerken. */
export function openCard(text) {
  if (!/Pauschalreise/.test(text)) return;
  const card = document.querySelector('[data-fold=travel]'); // i18n-ok: Selektor und Tastennamen
  if (card) card.open = true;
  else try { sessionStorage.setItem('cv.openFold', 'travel'); } catch { /* privat: dann bleibt die Karte zu */ }
}

export function showChecks(checks, { action, title = T('Vorabprüfung') } = {}) {
  if (action && !checks.length) return Promise.resolve(true);
  return new Promise(resolve => {
    const crit = checks.filter(c => c.level === 'kritisch'), tips = checks.filter(c => c.level !== 'kritisch');
    let result = false;
    const item = c => el('li', null, el('span', { text: T(c.text) }), ' ',
      el('a', { href: c.link, class: 'pf-link', onclick: () => { result = false; d.close(); openCard(c.text); } }, '→ ', el('span', { text: T(c.label) }))); // eigener Textknoten: wird als Überschrift übersetzt
    const ok = action ? el('button', { class: 'btn btn-primary', type: 'button', disabled: crit.length > 0,
      onclick: () => { result = true; d.close(); } }, crit.length ? tf('{*} (trotzdem)', action) : action) : null;
    const confirmBox = action && crit.length ? el('label', { class: 'pf-confirm' },
      el('input', { type: 'checkbox', onchange: e => { ok.disabled = !e.target.checked; } }),
      el('span', { text: T('Ich habe die kritischen Punkte gesehen und will trotzdem weitermachen.') })) : null;
    const d = el('dialog', { class: 'pf-dlg', 'aria-label': title },
      el('div', { class: 'card' },
        el('h3', { text: title, style: 'margin:0 0 8px' }),
        !checks.length ? el('p', { class: 'help', text: T('Alles in Ordnung, nichts gefunden.') }) : null,
        crit.length ? el('div', { class: 'pf-box pf-crit', role: 'alert' }, el('b', { text: T('Kritisch') }), el('ul', { class: 'pf-list' }, crit.map(item))) : null,
        tips.length ? el('div', { class: 'pf-box pf-tip' }, el('b', { text: T('Empfehlungen') }), el('ul', { class: 'pf-list' }, tips.map(item))) : null,
        confirmBox,
        el('div', { class: 'pf-actions' },
          el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { result = false; d.close(); } }, action ? T('Abbrechen') : T('Schließen')),
          ok)));
    d.addEventListener('close', () => { d.remove(); resolve(result); });
    document.body.append(d); d.showModal();
  });
}
