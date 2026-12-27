// Einstellungen der Con-Verwaltung (Startseite › ⚙️ Einstellungen): eigener Admin-Zugang, weitere Admins, Teilnehmer-Konten.
// Gilt für die ganze Instanz, nicht für eine Con. Helfer kommen von app.js (k).
import { printRecovery, tfaSetup } from './zwei-faktor.js';
import { T, tf, pluralT, fold } from './verwaltung-i18n.js';
import { needField } from './pruefregeln.js';

export function instanceSections(k) {
  const { el, rootApi, toast, help, field } = k;
  const rerender = () => k.render();
  const btn = (label, cls, onclick, attrs) => el('button', { class: 'btn ' + cls, type: 'button', onclick, ...(attrs || {}) }, label);
  async function busy(b, fn, field) { // field: Fehler gehören zu diesem Feld
    b.disabled = true;
    try { await fn(); } catch (e) { if (field) needField(field, e.message); else toast(e.message, 6000); } finally { b.disabled = false; }
  }
  const failed = (msg, retry) => el('div', { class: 'warn', role: 'alert' }, el('p', { style: 'margin:0 0 8px', text: msg }),
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: retry }, T('Neu laden'))));

  /* ---------- Admin: Teilnehmer-Konten (Benutzername + Passwort für die Pinnwand) ---------- */
  let accts = null, acctsReq = null, acctsErr = '', acctQ = '';
  function loadAccts() {
    if (acctsReq) return;
    acctsErr = '';
    acctsReq = rootApi('/api/admin/konten').then(r => { accts = r; }).catch(e => { acctsErr = e.message; }).finally(() => { acctsReq = null; rerender(); });
  }
  /** Was die beiden Knöpfe wirklich tun (steht so auch in der Rückfrage). */
  const RESET_TXT = T('Zugang zurücksetzen: Passwort und Zwei-Faktor werden gelöscht, alle Geräte abgemeldet. Benutzername, Konto, Anmeldungen und Pinnwand-Einträge bleiben. Die Person bekommt einen neuen Anmelde-Link (14 Tage gültig) – per Mail, wenn der Versand eingerichtet ist, sonst steht er hier zum Weitergeben. Gedacht für: Passwort vergessen, Handy mit Zwei-Faktor verloren.');
  const DELETE_TXT = T('Löschen: Das Konto (Benutzername, Passwort, Zwei-Faktor) ist weg, alle Geräte sind abgemeldet. Anmeldungen und Zahlungen bleiben unverändert. Auf den Pinnwänden bleiben Name und Einträge stehen, nur anmelden kann sich darüber niemand mehr. Schickt die Orga später wieder einen Pinnwand-Zugang (oder die Person zahlt eine neue Anmeldung), entsteht ein neues Konto und übernimmt den Namen wieder. Nicht rückgängig zu machen.');
  let acctSel = new Set(), acctLinks = [];
  async function acctRun(list, kind, b) {
    const what = kind === 'reset' ? T('Zugang zurücksetzen') : T('Konto löschen');
    const names = list.slice(0, 8).map(a => '• ' + a.name + ' (' + a.username + ')').join('\n') + (list.length > 8 ? tf('\n… und {*} weitere', (list.length - 8)) : '');
    if (!confirm(what + (list.length > 1 ? tf(' für {*} Konten', list.length) : '') + '?\n\n' + names + '\n\n' + (kind === 'reset' ? RESET_TXT : DELETE_TXT))) return;
    await busy(b, async () => {
      let ok = 0, mailed = 0; const links = [], errs = [];
      for (const a of list) {
        try {
          if (kind === 'reset') { const r = await rootApi('/api/admin/konten/zuruecksetzen', { id: a.id }); if (r.mailed) mailed++; else links.push({ name: a.name, username: r.username, link: r.link }); }
          else await rootApi('/api/admin/konten/loeschen', { id: a.id });
          ok++; acctSel.delete(a.id);
        } catch (e) { errs.push(a.name + ': ' + e.message); }
      }
      acctLinks = kind === 'reset' ? links : acctLinks; accts = null; rerender();
      toast((kind === 'reset' ? pluralT(ok, 'Zugang', 'Zugänge') + T(' zurückgesetzt') + (mailed ? tf(', {*} per Mail', pluralT(mailed, 'Link', 'Links')) : '') + (links.length ? tf(', {*} unten zum Weitergeben', pluralT(links.length, 'Link', 'Links')) : '')
        : pluralT(ok, 'Konto', 'Konten') + T(' gelöscht')) + (errs.length ? '. ' + tf('Nicht geklappt: {*}', errs.join('; ')) : '.'), errs.length ? 9000 : 6000);
    });
  }
  function secAccounts() {
    if (!accts) { if (acctsErr) return failed(acctsErr, loadAccts); loadAccts(); return el('p', { class: 'help', text: T('Lädt …') }); }
    const MODES = [['off', T('Aus – Link aus der Mail oder Passwort genügt')], ['optional', T('Freiwillig – jede Person kann sie einschalten')], ['required', T('Pflicht – beim ersten Anmelden einrichten')]];
    const mode = el('select', { 'aria-label': T('Zwei-Faktor für Teilnehmende'), onchange: async e => {
      try { await rootApi('/api/admin/konten/modus', { mode: e.target.value }); accts.mode = e.target.value; toast(T('Gespeichert.')); } catch (err) { toast(err.message, 6000); e.target.value = accts.mode; }
    } }, MODES.map(([k, t]) => el('option', { value: k, selected: k === accts.mode ? true : null, text: t })));
    const YEARS = [[0, T('Aus – Konten bleiben, bis die Person oder du sie löschst')], [1, T('Nach 1 Jahr ohne Nutzung')], [2, T('Nach 2 Jahren ohne Nutzung')], [3, T('Nach 3 Jahren ohne Nutzung')], [5, T('Nach 5 Jahren ohne Nutzung')]];
    const purge = el('select', { 'aria-label': T('Konten ohne Nutzung automatisch löschen'), onchange: async e => {
      const n = Number(e.target.value);
      try { await rootApi('/api/admin/konten/loeschfrist', { years: n }); accts.purgeYears = n; toast(T('Gespeichert. Der Datenschutztext nennt die Frist über den Platzhalter {Löschung Konten}.'), 7000); rerender(); }
      catch (err) { toast(err.message, 6000); e.target.value = String(accts.purgeYears || 0); }
    } }, YEARS.map(([n, t]) => el('option', { value: String(n), selected: n === (accts.purgeYears || 0) ? true : null, text: t })));
    const fresh = el('input', { type: 'checkbox', id: 'acct-fresh', checked: accts.freshLink ? true : null, onchange: async e => {
      const on = e.target.checked;
      try { await rootApi('/api/admin/konten/frischer-link', { on }); accts.freshLink = on; toast(T('Gespeichert.')); } catch (err) { toast(err.message, 6000); e.target.checked = !on; }
    } });
    const stale = accts.purgeYears ? accts.accounts.filter(a => (a.lastActiveMs || 0) < Date.now() - accts.purgeYears * 365.25 * 864e5).length : 0;
    const q = el('input', { id: 'acct-q', type: 'search', value: acctQ, placeholder: T('Name, Benutzername oder E-Mail'), 'aria-label': T('Konten durchsuchen'), oninput: e => { acctQ = e.target.value; rerender(); } });
    const when = ms => ms ? new Date(ms).toLocaleDateString((window.CV?.locale || 'de-DE'), { day: 'numeric', month: 'numeric', year: 'numeric' }) : 'nie';
    const exists = new Set(accts.accounts.map(a => a.id));
    for (const id of [...acctSel]) if (!exists.has(id)) acctSel.delete(id);
    const shown = accts.accounts.filter(a => !acctQ.trim() || fold(a.name + ' ' + a.username + ' ' + a.email).includes(fold(acctQ.trim()))).slice(0, 200);
    const picked = accts.accounts.filter(a => acctSel.has(a.id));
    const row = a => el('div', { class: 'reg-row' },
      el('label', { class: 'reg-pick', title: T('Auswählen') }, el('input', { type: 'checkbox', 'aria-label': tf('Auswählen: {*}', a.name), checked: acctSel.has(a.id) ? true : null,
        onchange: e => { e.target.checked ? acctSel.add(a.id) : acctSel.delete(a.id); rerender(); } })),
      el('div', { class: 'type' }, el('div', { class: 'type-h' },
        el('span', { class: 'grow' }, el('b', { text: a.name + ' · ' + a.username }),
          el('small', { text: [a.email, a.hasPassword ? T('Passwort gesetzt') : a.lastLoginMs || a.onBoard ? T('meldet sich per Link an') : T('noch nie angemeldet'), a.tfa ? T('Zwei-Faktor an') : '', tf('zuletzt aktiv {*}', when(a.lastActiveMs)), a.lastLoginMs ? tf('zuletzt angemeldet {*}', when(a.lastLoginMs)) : ''].filter(Boolean).join(' · ') }),
          a.cons.length ? el('small', { title: a.cons.length > 3 ? a.cons.join(', ') : null, text: a.cons.length > 4 ? tf('Cons: {*} und {*} weitere', a.cons.slice(0, 3).join(', '), a.cons.length - 3) : tf('Cons: {*}', a.cons.join(', ')) }) : null),
        btn(T('Zugang zurücksetzen'), 'btn-ghost btn-sm', e => acctRun([a], 'reset', e.currentTarget)),
        btn(T('Löschen'), 'btn-ghost btn-sm danger-link', e => acctRun([a], 'delete', e.currentTarget)))),
      el('span'));
    const allOn = shown.length > 0 && shown.every(a => acctSel.has(a.id));
    const bar = el('div', { class: 'card vw-sec acct-bar' },
      el('label', { class: 'checks' }, el('input', { type: 'checkbox', checked: allOn ? true : null, onchange: e => { for (const a of shown) e.target.checked ? acctSel.add(a.id) : acctSel.delete(a.id); rerender(); } }),
        acctQ.trim() ? tf('Alle gefundenen auswählen ({*})', shown.length) : tf('Alle auswählen ({*})', shown.length)),
      picked.length ? el('div', { class: 'actions' },
        el('span', { class: 'grow', text: tf('{*} ausgewählt', picked.length) }),
        btn(tf('Zugang zurücksetzen ({*})', picked.length), 'btn-soft btn-sm', e => acctRun(picked, 'reset', e.currentTarget)),
        btn(tf('Löschen ({*})', picked.length), 'btn-ghost btn-sm danger-link', e => acctRun(picked, 'delete', e.currentTarget)),
        btn(T('Auswahl aufheben'), 'btn-ghost btn-sm', () => { acctSel.clear(); rerender(); })) : help(T('Zum Bearbeiten mehrerer Konten links anhaken.')));
    const copy = async v => { if (await window.CV.copy(v)) { toast(T('Kopiert.')); } else { toast(T('Kopieren ging nicht – bitte von Hand markieren.'), 5000); } };
    const linkBox = acctLinks.length ? el('div', { class: 'banner-ok vw-sec' },
      el('span', { text: acctLinks.length === 1 ? T('Neuer Anmelde-Link – nur jetzt sichtbar, bitte nur an diese Person weitergeben:') : T('Neue Anmelde-Links – nur jetzt sichtbar, bitte nur an die jeweilige Person weitergeben:') }),
      acctLinks.map(l => el('div', { class: 'f' }, el('span', { class: 'lbl', text: tf('{*} (Benutzername {*})', l.name, l.username) }),
        el('div', { class: 'linkrow' }, el('input', { type: 'text', readonly: true, value: l.link, 'aria-label': tf('Link für {*}', l.name) }), btn(T('Kopieren'), 'btn-soft btn-sm', () => copy(l.link))))),
      acctLinks.length > 1 ? el('div', null, btn(T('Alle kopieren'), 'btn-ghost btn-sm', () => copy(acctLinks.map(l => l.name + ' (' + l.username + '): ' + l.link).join('\n')))) : null) : null;
    return el('div', { class: 'vw-sec' },
      help(T('Wer zu einer Con angemeldet ist und bezahlt hat (oder kostenlos dabei ist), bekommt per Mail einen Link, der direkt anmeldet. Ein Passwort ist freiwillig (bei Pflicht zu Zwei-Faktor nötig). Das Konto gilt für alle Cons, bis die Person es löscht oder du es löschst.')),
      linkBox,
      el('div', { class: 'card vw-sec' }, el('h3', { text: tf('Konten ({*})', accts.accounts.length) }), accts.accounts.length ? q : null,
        accts.accounts.length ? bar : null,
        shown.length ? el('div', { class: 'types' }, shown.map(row)) : help(accts.accounts.length ? T('Nichts gefunden.') : T('Noch keine Konten – sie entstehen, sobald Anmeldungen bezahlt sind.')),
        shown.length >= 200 ? help(T('Es werden die ersten 200 gezeigt – bitte die Suche nutzen.')) : null,
        accts.accounts.length ? el('details', { class: 'mini' }, el('summary', { text: T('Was tun „Zugang zurücksetzen“ und „Löschen“?') }), help(RESET_TXT), help(DELETE_TXT)) : null),
      el('div', { class: 'card vw-sec' }, el('h3', { text: T('Frischer Link vor der Con') }),
        el('label', { class: 'checks' }, fresh, T('Eine Woche vor der Con einen neuen Anmelde-Link schicken')),
        help(T('An alle, die seit einer Woche nicht auf der Pinnwand waren, je Person einmal. Anmelde-Links gelten nur 14 Tage, die Zugangs-Mail kommt oft Monate vorher. Wer ein Passwort hat, bekommt stattdessen eine kurze Erinnerung.'))),
      el('div', { class: 'card vw-sec' }, el('h3', { text: T('Zwei-Faktor für Teilnehmende') }), field(T('Zwei-Faktor-Anmeldung'), mode, T('Mit einer Authenticator-App auf dem Handy. „Pflicht“ macht den Einstieg für viele schwerer – meist reicht „Freiwillig“.'))),
      el('div', { class: 'card vw-sec' }, el('h3', { text: T('Ungenutzte Konten löschen') }),
        field(T('Konten ohne Nutzung automatisch löschen'), purge, T('Mit eingerichtetem Mailversand kommt einen Monat vorher eine E-Mail. Wer zu einer kommenden oder laufenden Con angemeldet ist, behält das Konto immer.')),
        accts.purgeYears ? help(stale === 1 ? T('Ein Konto liegt schon über der Frist – es bekommt beim nächsten Durchlauf (alle 20 Minuten) die Vorwarnung.') : stale ? tf('{*} Konten liegen schon über der Frist – sie bekommen beim nächsten Durchlauf (alle 20 Minuten) die Vorwarnung.', stale) : T('Zurzeit liegt kein Konto über der Frist.')) : null,
        el('details', { class: 'mini' }, el('summary', { text: T('Was zählt als Nutzung?') }), help(T('Als Nutzung zählt jede Anmeldung, jeder Tag mit geöffneter Pinnwand (auch wenn das Gerät angemeldet bleibt) und jede neue Anmeldung zu einer Con. Ist der Mailversand eingerichtet, bekommt die Person einen Monat vorher eine E-Mail – meldet sie sich bis dahin, bleibt das Konto. Ohne Mailversand wird ohne Vorwarnung gelöscht. Konten mit einer Anmeldung zu einer kommenden oder laufenden Con werden nie gelöscht. Gelöscht wird nur das Konto; Anmeldungen und Pinnwand-Einträge der Cons bleiben.')), help(T('Im Datenschutztext steht dazu der Platzhalter {Löschung Konten} (in der Datenschutz-Vorlage schon drin): Er wird zu „bleibt für künftige Cons bestehen, bis du es löschst …“ und nennt die Frist, sobald sie eingestellt ist.')))));
  }

  /* ---------- Admin: weitere Admins (verwaltet der Haupt-Admin) ---------- */
  let admins = null, adminsReq = null, adminsErr = '', adminLink = null;
  function loadAdmins() {
    if (adminsReq) return;
    adminsErr = '';
    adminsReq = rootApi('/api/admin/admins').then(r => { admins = r; }).catch(e => { adminsErr = e.message; }).finally(() => { adminsReq = null; rerender(); });
  }
  const when = ms => new Date(ms).toLocaleString((window.CV?.locale || 'de-DE'), { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  function linkBox(l) {
    const url = location.origin + '/#/admin-einladung/' + l.token;
    const f = el('input', { type: 'text', readonly: true, value: url, 'aria-label': tf('Einladungslink für {*}', l.username) });
    return el('div', { class: 'banner-ok vw-sec' },
      el('span', { text: tf('Einladungslink für „{*}“ – nur jetzt sichtbar. Gilt einmal, bis {*} Uhr. Nur an diese Person geben (z. B. per Messenger).', l.username, when(l.expiresMs)) }),
      el('div', { class: 'linkrow' }, f, btn(T('Kopieren'), 'btn-soft btn-sm', async () => { if (await window.CV.copy(url)) { toast(T('Kopiert.')); } else { f.select(); toast(T('Kopieren ging nicht – bitte von Hand markieren.'), 5000); } })));
  }
  function secAdmins() {
    if (!admins) { if (adminsErr) return failed(adminsErr, loadAdmins); loadAdmins(); return el('p', { class: 'help', text: T('Lädt …') }); }
    const owner = admins.me.owner;
    const name = el('input', { type: 'text', maxlength: 32, autocapitalize: 'none', spellcheck: 'false', placeholder: T('z. B. kim'), 'aria-label': T('Benutzername des neuen Admins') });
    const add = btn(T('Einladen'), 'btn-primary', () => !name.value.trim() ? needField(name, T('Bitte einen Benutzernamen eingeben.')) : busy(add, async () => {
      const r = await rootApi('/api/admin/admins/add', { username: name.value.trim() });
      adminLink = r; admins = null; name.value = ''; document.querySelectorAll('#toast, .toast').forEach(t => { t.hidden = true; }); rerender(); // alte Fehlermeldung verdeckt sonst den Link
    }, name));
    name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add.click(); } });
    const row = a => {
      const state = a.pending ? (a.inviteValid ? tf('Einladung offen bis {*}', when(a.inviteExpires)) : T('Einladung abgelaufen')) : (a.lastActiveMs ? tf('zuletzt aktiv {*}', when(a.lastActiveMs)) : T('noch nie angemeldet'));
      const tools = owner && !a.owner ? [
        btn(a.pending ? T('Neuer Link') : T('Zugang zurücksetzen'), 'btn-ghost btn-sm', async e => {
          if (!a.pending && !confirm(tf('Zugang von „{*}“ zurücksetzen?\n\nPasswort und Zwei-Faktor-Anmeldung werden gelöscht, „{*}“ ist überall abgemeldet und bekommt einen neuen Einladungslink.', a.username, a.username))) return;
          await busy(e.currentTarget, async () => { adminLink = await rootApi('/api/admin/admins/relink', { id: a.id }); admins = null; rerender(); });
        }),
        btn(T('Entfernen'), 'btn-ghost btn-sm danger-link', async e => {
          if (!confirm(tf('„{*}“ als Admin entfernen?\n\nDer Zugang endet sofort auf allen Geräten.', a.username))) return;
          await busy(e.currentTarget, async () => { await rootApi('/api/admin/admins/delete', { id: a.id }); adminLink = null; admins = null; rerender(); toast(T('Entfernt.')); });
        })] : [];
      return el('div', { class: 'type' }, el('div', { class: 'type-h' },
        el('span', { class: 'grow' }, el('b', { text: a.username + (a.id === admins.me.id ? T(' (du)') : '') }),
          el('small', { text: [a.owner ? T('Haupt-Admin') : T('Admin'), a.tfa ? T('Zwei-Faktor an') : (a.pending ? '' : T('ohne Zwei-Faktor')), state].filter(Boolean).join(' · ') })),
        ...tools));
    };
    return el('div', { class: 'vw-sec' },
      help(T('Admins verwalten alle Cons und alle Einstellungen. Für Helfer einer einzelnen Con reichen Orga-Links.')),
      el('div', { class: 'types' }, admins.admins.map(row)),
      owner ? el('div', { class: 'card vw-sec' }, el('h3', { text: T('Admin einladen') }),
        help(T('Du bekommst einen Einladungslink. Damit legt die Person ihr eigenes Passwort fest – du erfährst es nie.')),
        field(T('Benutzername'), name, T('3–32 Zeichen, ohne Leerzeichen. Die Person meldet sich damit an.')), el('div', { class: 'actions' }, add),
        adminLink ? linkBox(adminLink) : null)
        : help(T('Weitere Admins lädt nur der Haupt-Admin ein.')));
  }

  /* ---------- Admin: Zugang (Passwort, Zwei-Faktor-Anmeldung) ---------- */
  let tfa = null, tfaReq = null, tfaErr = '';
  function loadTfa() {
    if (tfaReq) return;
    tfaErr = '';
    tfaReq = rootApi('/api/admin/2fa').then(r => { tfa = r; }).catch(e => { tfaErr = e.message; }).finally(() => { tfaReq = null; rerender(); });
  }
  const pwInput = (label, ac) => el('input', { type: 'password', autocomplete: ac, 'aria-label': label, maxlength: 200 });
  const codeInput = () => el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 7, placeholder: T('6 Ziffern'), class: 'pin-input' });
  function tfaCard() {
    if (!tfa) { if (tfaErr) return failed(tfaErr, loadTfa); loadTfa(); return el('p', { class: 'help', text: T('Lädt …') }); }
    const head = el('h3', { text: T('Zwei-Faktor-Anmeldung') });
    const rescue = el('details', { class: 'mini' }, el('summary', { text: T('Handy verloren?') }), help(!tfa.owner
      ? T('Handy verloren oder App gelöscht? Bei der Anmeldung statt des Codes den Wiederherstellungscode eingeben. Sonst gibt dir der Haupt-Admin einen neuen Einladungslink.')
      : tfa.resetPossible
      ? T('Handy verloren oder App gelöscht? Bei der Anmeldung statt des Codes den Wiederherstellungscode eingeben (wird beim Einschalten einmal zum Drucken angezeigt). Notfalls auf der Startseite „Passwort vergessen?“ mit dem Einrichtungscode – danach ist die Zwei-Faktor-Anmeldung aus.')
      : T('Achtung: Auf dieser Instanz ist kein Einrichtungscode (SETUP_CODE) hinterlegt. Ohne ihn gibt es keinen Notfall-Zugang, falls Handy oder Passwort verloren gehen.')));
    if (tfa.enabled) {
      const pw = pwInput(T('Admin-Passwort'), 'current-password'), code = codeInput();
      const off = btn(T('Zwei-Faktor-Anmeldung ausschalten'), 'btn-ghost btn-sm danger-link', () => busy(off, async () => {
        if (!confirm(T('Zwei-Faktor-Anmeldung wirklich ausschalten?\n\nDanach reicht wieder das Passwort allein.'))) return;
        await rootApi('/api/admin/2fa/disable', { password: pw.value, code: code.value.trim() });
        tfa = null; toast(T('Zwei-Faktor-Anmeldung ist aus.'), 5000); rerender();
      }));
      const rcCode = codeInput(), rcOut = el('div');
      const rcGo = btn(T('Neuen Wiederherstellungscode erzeugen'), 'btn-soft btn-sm', () => busy(rcGo, async () => {
        const r = await rootApi('/api/admin/2fa/recovery', { code: rcCode.value.trim() });
        rcCode.value = '';
        rcOut.replaceChildren(el('div', { class: 'vw-sec' },
          el('div', { text: r.recoveryCode, style: 'font:700 20px/1.3 ui-monospace,Menlo,monospace;letter-spacing:.06em;border:2px solid var(--border-strong);border-radius:12px;padding:10px 14px;text-align:center;user-select:all' }),
          help(T('Nur jetzt sichtbar. Der alte Code gilt nicht mehr.')),
          el('div', { class: 'actions' }, btn(T('Drucken'), 'btn-primary btn-sm', () => { if (!printRecovery(r.recoveryCode, k.instanceName())) toast(T('Bitte Pop-ups erlauben – oder den Code abschreiben.')); }))));
        tfa.recovery = true;
      }));
      return el('div', { class: 'card vw-sec' }, head,
        el('div', { class: 'banner-ok', text: T('✓ Eingeschaltet: Bei der Anmeldung fragt die App nach dem Code aus deiner Authenticator-App.') }),
        tfa.recovery ? null : el('div', { class: 'warn', role: 'note', text: T('Für deinen Zugang gibt es noch keinen Wiederherstellungscode. Bitte unten einen erzeugen und ausdrucken – sonst hilft bei verlorenem Handy nur noch der Einrichtungscode.') }),
        rescue,
        el('details', { open: tfa.recovery ? null : true }, el('summary', { text: tfa.recovery ? T('Neuer Wiederherstellungscode') : T('Wiederherstellungscode erzeugen') }), el('div', { class: 'vw-sec', style: 'margin-top:10px' },
          help(T('Falls der alte verloren ist. Den aktuellen Code aus der App eingeben.')), field(T('Aktueller Code'), rcCode), el('div', { class: 'actions' }, rcGo), rcOut)),
        el('details', null, el('summary', { text: T('Ausschalten') }), el('div', { class: 'vw-sec', style: 'margin-top:10px' },
          field(T('Admin-Passwort'), pw), field(T('Aktueller Code'), code), el('div', { class: 'actions' }, off))));
    }
    // Einrichten (gemeinsamer Baustein mit der Ersteinrichtung): QR-Code, Code, dann Wiederherstellungscode sichern
    return el('div', { class: 'card vw-sec' }, head,
      help(T('Zusätzlich zum Passwort fragt die Anmeldung dann nach einem Code, den eine Authenticator-App auf deinem Handy alle 30 Sekunden neu erzeugt – z. B. Google Authenticator, Microsoft Authenticator, 2FAS, Aegis oder ein Passwort-Manager. Wer nur dein Passwort kennt, kommt so nicht hinein.')),
      rescue,
      tfaSetup({ post: (path, body) => rootApi('/api/' + path, body), toast, instance: k.instanceName(),
        onDone: () => { tfa = null; toast(T('Zwei-Faktor-Anmeldung ist eingeschaltet. Andere Geräte müssen sich neu anmelden.'), 6000); rerender(); } }));
  }
  function secAdminPw() {
    const cur = pwInput(T('Bisheriges Passwort'), 'current-password'), n1 = pwInput(T('Neues Passwort'), 'new-password'), n2 = pwInput(T('Neues Passwort wiederholen'), 'new-password');
    const go = btn(T('Passwort ändern'), 'btn-primary', () => busy(go, async () => {
      if (n1.value.length < 10) { n1.focus(); throw new Error(T('Das neue Passwort braucht mindestens 10 Zeichen.')); }
      if (n1.value !== n2.value) { n2.focus(); throw new Error(T('Die beiden neuen Passwörter sind verschieden.')); }
      await rootApi('/api/admin/password', { current: cur.value, password: n1.value });
      cur.value = n1.value = n2.value = ''; toast(T('Admin-Passwort geändert.'), 5000);
    }));
    const uname = el('input', { type: 'text', maxlength: 32, autocapitalize: 'none', spellcheck: 'false', autocomplete: 'username', 'aria-label': T('Benutzername') });
    if (tfa && tfa.username) uname.value = tfa.username;
    const saveName = btn(T('Benutzernamen ändern'), 'btn-soft', () => busy(saveName, async () => {
      const r = await rootApi('/api/admin/username', { username: uname.value.trim() });
      try { localStorage.setItem('cv.adminUser', r.username); } catch { /* privat */ }
      tfa.username = r.username; toast(tf('Benutzername: {*}', r.username), 5000); rerender();
    }, uname));
    return el('div', { class: 'vw-sec' },
      help(T('Dein eigener Zugang – gilt für die ganze Con-Verwaltung (alle Cons). Weitere Admins: unter „Admins“.')),
      tfa ? el('div', { class: 'card vw-sec' }, el('h3', { text: T('Benutzername') }),
        field(T('Damit meldest du dich an'), uname, T('3–32 Zeichen, ohne Leerzeichen; Groß- und Kleinschreibung egal.')), el('div', { class: 'actions' }, saveName)) : null,
      tfaCard(),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: T('Passwort ändern') }),
        help(T('Andere Geräte, auf denen du als Admin angemeldet bist, werden abgemeldet; dieses Gerät bleibt angemeldet.')),
        field(T('Bisheriges Passwort'), cur), field(T('Neues Passwort'), n1, T('Mindestens 10 Zeichen.')), field(T('Neues Passwort wiederholen'), n2),
        el('div', { class: 'actions' }, go)));
  }

  return [
    { id: 'zugang', ic: '🔑', title: T('Dein Admin-Zugang'), sub: T('Benutzername, Passwort, Zwei-Faktor'), render: secAdminPw },
    { id: 'admins', ic: '👥', title: T('Admins'), sub: T('Weitere Admins einladen und entfernen'), render: secAdmins },
    { id: 'konten', ic: '🪪', title: T('Teilnehmer-Konten'), sub: T('Pinnwand-Zugänge, Zwei-Faktor-Einstellung'), render: secAccounts },
  ];
}
