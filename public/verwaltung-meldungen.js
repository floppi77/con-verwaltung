// Verwaltung › Pinnwand › Meldungen: gemeldete Beiträge prüfen und entscheiden (Orga und Admins), Datenschutz-Beschwerden beantworten (nur Admins).
// Dazu die Karte „Regeln für die Pinnwand“ für den Bereich „Rechtliches“.
import { REASONS } from './melden.js';
import { rulesTemplate } from './regeln-vorlage.js';
import { askTemplate, templateMark, templateNote } from './vorlagen-hinweis.js';
import { landCode } from './laender.js';
import { pushCard } from './verwaltung-push.js';
import { T, tf } from './verwaltung-i18n.js';

const KIND = { table: 'Tisch', chat: 'Nachricht im Tisch-Chat', dm: 'Private Nachricht', market: 'Angebot im Flohmarkt', marketmsg: 'Nachricht zum Flohmarkt', game: 'Mitgebrachtes Spiel', other: 'Allgemeine Meldung', privacy: 'Datenschutz-Beschwerde' }; // i18n-ok: erst beim Anzeigen übersetzt
const DONE = { removed: ['Entfernt', 'warn'], kept: ['Bleibt stehen', ''], answered: ['Beantwortet', ''] }; // i18n-ok: erst beim Anzeigen übersetzt

export function meldungenSection(kit) {
  const { el, api, toast, help, field, render, confirmDialog } = kit;
  let data = null, err = '', open = '', showDone = false, push = null;
  const drafts = new Map(); // angefangene Begründungen je Meldung
  const when = ms => new Date(ms).toLocaleString(window.CV?.locale || 'de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  async function load() { try { data = await api('orga/meldungen'); err = ''; } catch (e) { err = e.message; } render(); }
  async function send(r, action, ta, b) {
    if (action === 'remove' && !(await confirmDialog(T('Beitrag entfernen?'), T('Das lässt sich nicht rückgängig machen. Die Begründung geht an die beteiligten Personen.'), T('Entfernen'), true))) return;
    b.disabled = true;
    try {
      const x = await api('orga/meldungen', { id: r.id, action, statement: ta.value });
      drafts.delete(r.id); open = '';
      toast(x.needsTalk ? tf('Entfernt. {*} hat keine E-Mail bekommen. Bitte gib persönlich Bescheid.', x.authorName) : T('Erledigt.'), x.needsTalk ? 9000 : 3000);
      await load();
    } catch (e) { toast(e.message, 7000); b.disabled = false; }
  }
  function card(r) {
    const reason = (REASONS.find(x => x[0] === r.reason) || [])[1], free = r.kind === 'privacy' || r.kind === 'other', isOpen = r.open && open === r.id;
    const late = r.dueMs && r.dueMs - Date.now() < 7 * 864e5;
    const ta = el('textarea', { rows: '4', maxlength: '1500', oninput: e => drafts.set(r.id, e.target.value) }); ta.value = drafts.get(r.id) || '';
    const act = (label, cls, action) => { const b = el('button', { class: 'btn ' + cls, type: 'button', onclick: () => send(r, action, ta, b) }, label); return b; };
    return el('article', { class: 'card vw-sec rep-card' + (r.open ? ' is-open' : ''), 'data-rep': r.id },
      el('div', { class: 'card-h' }, el('h3', { text: T(KIND[r.kind] || 'Allgemeine Meldung') }), r.open ? el('span', { class: 'badge draft', text: T('Offen') }) : el('span', { class: 'badge', text: T(DONE[r.decision]?.[0] || 'Beantwortet') })),
      el('p', { class: 'help', text: [tf('Nummer {*}', r.ref), when(r.atMs), reason ? T(reason) : ''].filter(Boolean).join(' · ') }),
      r.excerpt ? el('blockquote', { class: 'rep-quote', translate: 'no' }, r.excerpt) : null,
      r.author ? el('p', { class: 'help' }, T('Von') + ' ', el('b', { translate: 'no', text: r.author }), r.place ? [' · ', el('span', { translate: 'no', text: r.place })] : null) : null,
      r.text ? el('p', null, el('b', { text: T('Beschreibung:') + ' ' }), el('span', { translate: 'no', text: r.text })) : null,
      el('p', { class: 'help' }, T('Gemeldet von') + ' ', el('span', { translate: 'no', text: [r.name, r.email].filter(Boolean).join(', ') || '–' })),
      r.dueMs ? el('p', { class: 'note ' + (late ? 'warn' : ''), text: tf('Es ist noch keine Eingangsbestätigung raus. Sie muss bis {*} kommen, die Antwort danach ohne unnötige Verzögerung.', new Date(r.dueMs).toLocaleDateString(window.CV?.locale || 'de-DE', { day: 'numeric', month: 'long' })) }) : null,
      r.removeByMs ? el('p', { class: 'note warn', text: tf('Bitte sofort ansehen: Intime Bilder ohne Zustimmung müssen spätestens bis {*} entfernt sein, auch bekannte Kopien davon.', new Date(r.removeByMs).toLocaleString(window.CV?.locale || 'de-DE', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })) }) : null,
      !r.open ? el('p', null, el('b', { text: T('Begründung:') + ' ' }), el('span', { translate: 'no', text: r.statement }), el('small', { class: 'help', style: 'display:block', text: [T(r.by), r.decidedMs ? when(r.decidedMs) : ''].filter(Boolean).join(' · ') }))
        : isOpen ? el('div', { class: 'vw-sec' },
          field(free ? T('Antwort') : T('Begründung'), ta, free ? (r.email ? T('Geht per E-Mail an die meldende Person.') : T('Ohne E-Mail-Adresse bleibt die Antwort nur hier gespeichert.'))
            : T('Geht an die meldende Person und, wenn du den Beitrag entfernst, auch an die Person, die ihn geschrieben hat. Schreib, gegen welche Regel er verstößt.')),
          data.mailReady ? null : el('p', { class: 'note', text: T('Der Mailversand ist nicht eingerichtet. Bitte gib allen persönlich Bescheid.') }),
          el('div', { class: 'actions', style: 'justify-content:flex-start' }, free ? act(T('Antwort senden'), 'btn-primary', 'answer') : [act(T('Beitrag entfernen'), 'btn-danger', 'remove'), act(T('Beitrag bleibt'), 'btn-soft', 'keep')],
            el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { open = ''; render(); } }, T('Später'))))
        : el('div', { class: 'actions', style: 'justify-content:flex-start' }, el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => { open = r.id; render(); } }, free ? T('Antworten') : T('Entscheiden'))));
  }
  // Zurück zur Seite (z. B. über die Benachrichtigung): Neues gleich zeigen – nicht, während jemand gerade entscheidet
  document.addEventListener('visibilitychange', () => { if (!document.hidden && data && !open && document.getElementById('rep-push-card')) load(); });
  return { id: 'meldungen', group: 'pin', ic: '🚩', title: T('Meldungen'), sub: T('Gemeldete Beiträge prüfen und entscheiden'),
    render: () => {
      if (!data && !err) load();
      if (err) return el('div', { class: 'card' }, el('div', { class: 'err', text: err }));
      if (!data) return el('div', { class: 'card' }, help(T('Lädt …')));
      const o = data.list.filter(r => r.open), d = data.list.filter(r => !r.open);
      return el('div', { class: 'vw-sec' },
        el('div', { class: 'card vw-sec' }, help(T('Teilnehmende können Tische, Nachrichten und Angebote melden. Bitte zügig ansehen: Verbotenes muss weg, sobald ihr davon wisst. Entschiedene Meldungen löscht die App nach einem halben Jahr.')),
          el('div', { class: 'actions', style: 'justify-content:flex-start' }, el('button', { class: 'btn btn-ghost btn-sm', type: 'button', id: 'rep-reload', onclick: async () => { await load(); if (!err) toast(T('Liste neu geladen.')); } }, T('Neu laden')),
            data.admin ? el('a', { class: 'btn btn-ghost btn-sm', href: '#rechtliches' }, data.rules ? T('Regeln ändern') : T('Regeln festlegen')) : null)),
        (push ||= pushCard({ ...kit, admin: () => data.admin }))(),
        o.length ? o.map(card) : el('div', { class: 'card' }, el('p', { class: 'help', style: 'margin:0', text: T('Keine offenen Meldungen.') })),
        d.length ? el('details', { class: 'more', open: showDone ? true : null, ontoggle: e => { showDone = e.target.open; } }, el('summary', { text: tf('Entschieden ({*})', d.length) }), el('div', { class: 'vw-sec', style: 'margin-top:10px' }, d.map(card))) : null);
    }, refresh: () => { data = null; } };
}

/** Karte „Regeln für die Pinnwand“ (nur Admins). Speichert für sich, unabhängig vom Entwurf der Anmeldung. */
export function rulesCard(kit) {
  const { el, api, toast, help, field, render, SLUG } = kit;
  let data = null, err = '', text = '', contact = '';
  async function load() { try { data = await api('regeln'); text = data.text; contact = data.contact; } catch (e) { err = e.message; } render(); }
  return () => {
    if (!data && !err) load();
    const gb = landCode(window.CV_LAND) === 'GB';
    const dirty = () => text.trim() !== (data?.text || '') || contact.trim() !== (data?.contact || '');
    const save = el('button', { class: 'btn btn-primary', type: 'button', disabled: !data || !dirty() ? true : null, onclick: async () => {
      save.disabled = true;
      try { data = await api('orga/regeln', { text, contact }); text = data.text; contact = data.contact; toast(T('Gespeichert.')); render(); } catch (e) { toast(e.message, 6000); save.disabled = false; }
    } }, T('Regeln speichern'));
    const ta = el('textarea', { rows: '10', maxlength: '4000', oninput: e => { text = e.target.value; save.disabled = !dirty(); } }); ta.value = text;
    const co = el('input', { type: 'text', maxlength: '300', value: contact, placeholder: T('E-Mail-Adresse, auf Deutsch oder Englisch'), oninput: e => { contact = e.target.value; save.disabled = !dirty(); } });
    return el('div', { class: 'card vw-sec', id: 'rules-card' }, el('div', { class: 'card-h' }, el('h3', { text: T('Regeln für die Pinnwand') }), el('span', { class: 'law-tag', text: T('⚖️ Rechtsberatung empfohlen') })),
      help(T('Auf der Pinnwand schreiben Teilnehmende selbst: Tische, Chats, Flohmarkt. Dafür verlangt das Recht in vielen Ländern klare Regeln und einen Weg, Beiträge zu melden. Die Regeln stehen unten auf der Pinnwand unter „Regeln & Melden“.')),
      err ? el('div', { class: 'err', text: err }) : !data ? help(T('Lädt …')) : [
        text ? null : templateNote(),
        field(T('Regeln'), ta), el('div', { class: 'actions', style: 'justify-content:flex-start' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: async () => {
          if (!(await askTemplate(T('Vorlage für die Regeln'), text.trim() ? T('Der bisherige Text wird ersetzt.') : ''))) return;
          text = templateMark() + rulesTemplate(window.CV?.lang, landCode(window.CV_LAND)); render();
        } }, T('Vorlage einfügen …'))),
        field(T('Kontaktstelle'), co, T('Hier erreichen euch Teilnehmende und Behörden direkt, ohne Umweg über ein Formular.')),
        el('div', { class: 'actions', style: 'justify-content:flex-start' }, save, el('a', { class: 'btn btn-ghost btn-sm', href: '/c/' + SLUG + '/verwaltung#meldungen' }, T('Zu den Meldungen'))),
        gb ? el('div', { class: 'note' }, el('b', { text: T('⚖️ Online Safety Act') }), el('div', { text: T('In Großbritannien braucht ihr vermutlich eine schriftliche Risikobewertung für die Pinnwand. Eine Vorlage zum Ausfüllen liegt bei der App.') }),
          el('a', { href: 'https://github.com/floppi77/con-verwaltung/blob/main/docs/Online-Safety-Risk-Assessment-UK.md', target: '_blank', rel: 'noopener', text: T('Vorlage öffnen (Englisch)') })) : null]);
  };
}
