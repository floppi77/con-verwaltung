// Beitrag melden, Regeln ansehen, Datenschutz-Beschwerde: ein Fenster für Pinnwand und Anmeldeseite.
// Wird erst beim Öffnen geladen. Der Server nimmt die Meldung auch ohne Anmeldung an (außer bei privaten Nachrichten).
import { T, tf } from './verwaltung-i18n.js';
import { landCode } from './laender.js';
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
export const REASONS = [['beleidigung', 'Beleidigung oder Belästigung'], ['hass', 'Hass oder Diskriminierung'], ['jugend', 'Gefährdet Kinder oder Jugendliche'], ['intim', 'Intime Bilder ohne Zustimmung'], ['privat', 'Private Daten oder Bilder ohne Erlaubnis'], // i18n-ok: erst beim Anzeigen übersetzt
  ['betrug', 'Betrug oder verbotenes Angebot'], ['spam', 'Werbung oder Spam'], ['sonst', 'Etwas anderes']]; // i18n-ok: erst beim Anzeigen übersetzt

/**
 * o: { slug, kind, targetId, quote, headers }. kind 'rules' zeigt zuerst Regeln und Kontaktstelle.
 * kind: table, chat, dm, market, marketmsg, game (mit targetId), other (freie Meldung), privacy (Datenschutz-Beschwerde).
 */
export function openReport(o) {
  const base = '/api/c/' + o.slug + '/', back = document.activeElement;
  if (!document.getElementById('rep-css')) document.head.append(el('link', { id: 'rep-css', rel: 'stylesheet', href: '/melden.css' }));
  const box = el('div', { class: 'rep-box' });
  const d = el('dialog', { class: 'rep-dlg', id: 'rep-dlg', translate: 'no', 'aria-label': T('Melden') }, box);
  const show = (...kids) => box.replaceChildren(...kids.filter(Boolean)); // ohne Filter stünde für fehlende Teile „null“ da
  const head = title => el('div', { class: 'rep-h' }, el('h2', { text: title }), el('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-label': T('Schließen'), onclick: () => d.close() }, '✕'));
  const foot = document.querySelector('a.impressum-link:not([hidden])'); // i18n-ok

  async function rules() {
    show(head(T('Regeln & Melden')), el('p', { class: 'help', text: T('Lädt …') }));
    let r = { text: '', contact: '' };
    try { const x = await fetch(base + 'regeln', { cache: 'no-store' }); if (x.ok) r = await x.json(); } catch { /* ohne Netz: nur die Knöpfe */ }
    // **fett** und Absätze; alles andere bleibt Text (nie als HTML)
    const bold = l => l.split(/\*\*(.+?)\*\*/).map((x, i) => (i % 2 ? el('b', { text: x }) : x)).filter(Boolean);
    const plain = s => s.split(/\n{2,}/).map(p => el('p', null, p.split('\n').flatMap((l, i, a) => (i && !/^\*\*.*\*\*$/.test(a[i - 1]) ? [el('br'), ...bold(l)] : bold(l)))));
    show(head(T('Regeln & Melden')),
      r.text ? el('div', { class: 'rep-rules' }, plain(r.text)) : el('p', { text: T('Bitte geht freundlich miteinander um und schreibt nichts, was verboten ist oder andere verletzt.') }),
      r.contact ? el('p', null, el('b', { text: T('Kontaktstelle:') + ' ' }), r.contact) : foot ? el('p', null, el('a', { href: '/impressum' }, T('Kontakt zu den Veranstaltern'))) : null,
      ['GB', 'US'].includes(landCode(window.CV_LAND)) ? el('p', null, el('b', { text: T('Intime Bilder ohne Zustimmung:') + ' ' }), T('Melde sie über „Melden“ am Beitrag oder über „Etwas melden“ und wähle diesen Grund. Das geht für dich selbst und für andere, wenn du in ihrem Auftrag handelst. Wir entfernen sie so schnell wie möglich, spätestens 48 Stunden nach der Meldung.')) : null,
      el('p', { class: 'help', text: T('Über Meldungen entscheidet immer ein Mensch aus der Orga. Die App entfernt nichts von selbst.') }),
      el('div', { class: 'rep-acts' }, el('button', { class: 'btn btn-primary', type: 'button', onclick: () => form('other') }, T('Etwas melden')),
        el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => form('privacy') }, T('Datenschutz-Beschwerde'))));
  }
  function form(kind) {
    const privacy = kind === 'privacy', free = privacy || kind === 'other', err = el('div', { class: 'err', role: 'alert' });
    const reason = el('select', { id: 'rep-reason' }, el('option', { value: '', text: T('Bitte wählen') }), REASONS.map(([v, t]) => el('option', { value: v, text: T(t) })));
    const intim = el('p', { class: 'help', id: 'rep-intim', hidden: true, text: T('Bist du selbst zu sehen oder meldest du für die Person? Schreib das bitte dazu und gib eine E-Mail-Adresse an. Die Orga entfernt solche Bilder so schnell wie möglich.') });
    reason.addEventListener('change', () => { intim.hidden = reason.value !== 'intim'; });
    const text = el('textarea', { id: 'rep-text', rows: '4', maxlength: '2000' }), name = el('input', { id: 'rep-name', type: 'text', maxlength: '80', autocomplete: 'name' });
    const mail = el('input', { id: 'rep-mail', type: 'email', maxlength: '200', autocomplete: 'email', inputmode: 'email' }), sure = el('input', { type: 'checkbox' });
    const f = (id, label, input, opt, hint) => el('div', { class: 'f' }, el('label', { for: id }, label, opt ? el('span', { class: 'opt', text: ' (' + opt + ')' }) : null), input, hint ? el('p', { class: 'help', text: hint }) : null);
    const go = el('button', { class: 'btn btn-primary', type: 'submit' }, privacy ? T('Beschwerde abschicken') : T('Meldung abschicken'));
    const fo = el('form', { novalidate: true, onsubmit: async e => {
      e.preventDefault(); err.textContent = ''; go.disabled = true;
      try {
        const r = await fetch(base + 'melden', { method: 'POST', headers: { 'content-type': 'application/json', ...(o.headers || {}) }, body: JSON.stringify({ kind, targetId: o.targetId || '', reason: reason.value, text: text.value, name: name.value, email: mail.value, sure: sure.checked }) });
        const x = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(x.error || T('Das hat nicht geklappt. Bitte später noch einmal versuchen.'));
        done(x, privacy, mail.value.trim());
      } catch (ex) { err.textContent = T(ex.message); go.disabled = false; err.scrollIntoView({ block: 'nearest' }); }
    } },
      privacy ? el('p', { class: 'help', text: T('Meinst du, dass wir mit deinen Daten nicht richtig umgehen? Schreib uns, worum es geht. Du bekommst eine Antwort per E-Mail.') })
        : o.quote && !free ? el('blockquote', { class: 'rep-quote', text: o.quote.length > 300 ? o.quote.slice(0, 300) + ' …' : o.quote }) : null,
      privacy ? null : f('rep-reason', T('Was stimmt nicht?'), reason), privacy ? null : intim,
      f('rep-text', free ? T('Worum geht es?') : T('Beschreibung'), text, free ? null : T('optional'), kind === 'other' ? T('Schreib dazu, wo genau du es gesehen hast, zum Beispiel an welchem Tisch.') : null),
      f('rep-name', T('Dein Name'), name, T('optional')),
      f('rep-mail', T('Deine E-Mail-Adresse'), mail, privacy ? null : T('optional'), privacy ? null : T('Dann bekommst du eine Bestätigung und das Ergebnis. Die Person, um die es geht, erfährt deinen Namen nicht.')),
      privacy ? null : el('label', { class: 'rep-sure' }, sure, el('span', { text: T('Meine Angaben stimmen nach bestem Wissen.') })),
      err, el('div', { class: 'rep-acts' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => (o.kind === 'rules' ? rules() : d.close()) }, o.kind === 'rules' ? T('Zurück') : T('Abbrechen')), go));
    show(head(privacy ? T('Datenschutz-Beschwerde') : T('Beitrag melden')), fo);
    (privacy ? text : reason).focus();
  }
  function done(x, privacy, mail) {
    show(head(T('Danke!')), el('p', { role: 'status', text: privacy ? tf('Deine Beschwerde ist eingegangen (Nummer {*}).', x.ref) : tf('Deine Meldung ist eingegangen (Nummer {*}). Die Orga prüft sie.', x.ref) }),
      x.mailed ? el('p', { class: 'help', text: tf('Eine Bestätigung geht an {*}.', mail) }) : null,
      privacy ? null : el('p', { class: 'help', text: T('Ist es dringend oder fühlst du dich unsicher? Sprich bitte sofort jemanden aus der Orga an.') }),
      el('div', { class: 'rep-acts' }, el('button', { class: 'btn btn-primary', type: 'button', onclick: () => d.close() }, T('Schließen'))));
  }
  d.addEventListener('close', () => { d.remove(); back?.focus?.(); });
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  document.body.append(d); d.showModal();
  o.kind === 'rules' ? rules() : form(o.kind);
}
