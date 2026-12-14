// Einstellungen der Con-Verwaltung (Startseite › ⚙️ Einstellungen): eigener Admin-Zugang, weitere Admins, Teilnehmer-Konten.
// Gilt für die ganze Instanz, nicht für eine Con. Helfer kommen von app.js (k).
import { printRecovery, tfaSetup } from './zwei-faktor.js';

export function instanceSections(k) {
  const { el, rootApi, toast, help, field } = k;
  const rerender = () => k.render();
  const btn = (label, cls, onclick, attrs) => el('button', { class: 'btn ' + cls, type: 'button', onclick, ...(attrs || {}) }, label);
  async function busy(b, fn) {
    b.disabled = true;
    try { await fn(); } catch (e) { toast(e.message, 6000); } finally { b.disabled = false; }
  }
  const failed = (msg, retry) => el('div', { class: 'warn', role: 'alert' }, el('p', { style: 'margin:0 0 8px', text: msg }),
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: retry }, 'Neu laden')));

  /* ---------- Admin: Teilnehmer-Konten (Benutzername + Passwort für die Pinnwand) ---------- */
  let accts = null, acctsReq = null, acctsErr = '', acctQ = '';
  function loadAccts() {
    if (acctsReq) return;
    acctsErr = '';
    acctsReq = rootApi('/api/admin/konten').then(r => { accts = r; }).catch(e => { acctsErr = e.message; }).finally(() => { acctsReq = null; rerender(); });
  }
  /** Was die beiden Knöpfe wirklich tun (steht so auch in der Rückfrage). */
  const RESET_TXT = 'Zugang zurücksetzen: Passwort und Zwei-Faktor werden gelöscht, alle Geräte abgemeldet. Benutzername, Konto, Anmeldungen und Pinnwand-Einträge bleiben. Die Person bekommt einen neuen Link zum Passwort-Festlegen (14 Tage gültig) – per Mail, wenn der Versand eingerichtet ist, sonst steht er hier zum Weitergeben. Gedacht für: Passwort vergessen, Handy mit Zwei-Faktor verloren.';
  const DELETE_TXT = 'Löschen: Das Konto (Benutzername, Passwort, Zwei-Faktor) ist weg, alle Geräte sind abgemeldet. Anmeldungen und Zahlungen bleiben unverändert. Auf den Pinnwänden bleiben Name und Einträge stehen, nur anmelden kann sich darüber niemand mehr. Schickt die Orga später wieder einen Pinnwand-Zugang (oder die Person zahlt eine neue Anmeldung), entsteht ein neues Konto und übernimmt den Namen wieder. Nicht rückgängig zu machen.';
  let acctSel = new Set(), acctLinks = [];
  async function acctRun(list, kind, b) {
    const what = kind === 'reset' ? 'Zugang zurücksetzen' : 'Konto löschen';
    const names = list.slice(0, 8).map(a => '• ' + a.name + ' (' + a.username + ')').join('\n') + (list.length > 8 ? '\n… und ' + (list.length - 8) + ' weitere' : '');
    if (!confirm(what + (list.length > 1 ? ' für ' + list.length + ' Konten' : '') + '?\n\n' + names + '\n\n' + (kind === 'reset' ? RESET_TXT : DELETE_TXT))) return;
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
      toast((kind === 'reset' ? ok + (ok === 1 ? ' Zugang' : ' Zugänge') + ' zurückgesetzt' + (mailed ? ', ' + mailed + ' Link(s) per Mail' : '') + (links.length ? ', ' + links.length + ' Link(s) unten zum Weitergeben' : '')
        : ok + (ok === 1 ? ' Konto' : ' Konten') + ' gelöscht') + (errs.length ? '. Nicht geklappt: ' + errs.join('; ') : '.'), errs.length ? 9000 : 6000);
    });
  }
  function secAccounts() {
    if (!accts) { if (acctsErr) return failed(acctsErr, loadAccts); loadAccts(); return el('p', { class: 'help', text: 'Lädt …' }); }
    const MODES = [['off', 'Aus – nur Benutzername und Passwort'], ['optional', 'Freiwillig – jede Person kann sie einschalten'], ['required', 'Pflicht – beim ersten Anmelden einrichten']];
    const mode = el('select', { 'aria-label': 'Zwei-Faktor für Teilnehmende', onchange: async e => {
      try { await rootApi('/api/admin/konten/modus', { mode: e.target.value }); accts.mode = e.target.value; toast('Gespeichert.'); } catch (err) { toast(err.message, 6000); e.target.value = accts.mode; }
    } }, MODES.map(([k, t]) => el('option', { value: k, selected: k === accts.mode ? true : null, text: t })));
    const YEARS = [[0, 'Aus – Konten bleiben, bis die Person oder du sie löschst'], [1, 'Nach 1 Jahr ohne Nutzung'], [2, 'Nach 2 Jahren ohne Nutzung'], [3, 'Nach 3 Jahren ohne Nutzung'], [5, 'Nach 5 Jahren ohne Nutzung']];
    const purge = el('select', { 'aria-label': 'Konten ohne Nutzung automatisch löschen', onchange: async e => {
      const n = Number(e.target.value);
      try { await rootApi('/api/admin/konten/loeschfrist', { years: n }); accts.purgeYears = n; toast('Gespeichert. Der Datenschutztext nennt die Frist über den Platzhalter {Löschung Konten}.', 7000); rerender(); }
      catch (err) { toast(err.message, 6000); e.target.value = String(accts.purgeYears || 0); }
    } }, YEARS.map(([n, t]) => el('option', { value: String(n), selected: n === (accts.purgeYears || 0) ? true : null, text: t })));
    const stale = accts.purgeYears ? accts.accounts.filter(a => (a.lastActiveMs || 0) < Date.now() - accts.purgeYears * 365.25 * 864e5).length : 0;
    const q = el('input', { id: 'acct-q', type: 'search', value: acctQ, placeholder: 'Name, Benutzername oder E-Mail', 'aria-label': 'Konten durchsuchen', oninput: e => { acctQ = e.target.value; rerender(); } });
    const when = ms => ms ? new Date(ms).toLocaleDateString((window.CV?.locale || 'de-DE'), { day: 'numeric', month: 'numeric', year: 'numeric' }) : 'nie';
    const exists = new Set(accts.accounts.map(a => a.id));
    for (const id of [...acctSel]) if (!exists.has(id)) acctSel.delete(id);
    const shown = accts.accounts.filter(a => !acctQ.trim() || (a.name + ' ' + a.username + ' ' + a.email).toLowerCase().includes(acctQ.trim().toLowerCase())).slice(0, 200);
    const picked = accts.accounts.filter(a => acctSel.has(a.id));
    const row = a => el('div', { class: 'reg-row' },
      el('label', { class: 'reg-pick', title: 'Auswählen' }, el('input', { type: 'checkbox', 'aria-label': 'Auswählen: ' + a.name, checked: acctSel.has(a.id) ? true : null,
        onchange: e => { e.target.checked ? acctSel.add(a.id) : acctSel.delete(a.id); rerender(); } })),
      el('div', { class: 'type' }, el('div', { class: 'type-h' },
        el('span', { class: 'grow' }, el('b', { text: a.name + ' · ' + a.username }),
          el('small', { text: [a.email, a.hasPassword ? 'Passwort gesetzt' : 'Passwort noch nicht festgelegt', a.tfa ? 'Zwei-Faktor an' : '', 'zuletzt aktiv ' + when(a.lastActiveMs), 'zuletzt angemeldet ' + when(a.lastLoginMs)].filter(Boolean).join(' · ') }),
          a.cons ? el('small', { text: 'Cons: ' + a.cons }) : null),
        btn('Zugang zurücksetzen', 'btn-ghost btn-sm', e => acctRun([a], 'reset', e.currentTarget)),
        btn('Löschen', 'btn-ghost btn-sm danger-link', e => acctRun([a], 'delete', e.currentTarget)))),
      el('span'));
    const allOn = shown.length > 0 && shown.every(a => acctSel.has(a.id));
    const bar = el('div', { class: 'card vw-sec acct-bar' },
      el('label', { class: 'checks' }, el('input', { type: 'checkbox', checked: allOn ? true : null, onchange: e => { for (const a of shown) e.target.checked ? acctSel.add(a.id) : acctSel.delete(a.id); rerender(); } }),
        acctQ.trim() ? 'Alle gefundenen auswählen (' + shown.length + ')' : 'Alle auswählen (' + shown.length + ')'),
      picked.length ? el('div', { class: 'actions' },
        el('span', { class: 'grow', text: picked.length + ' ausgewählt' }),
        btn('Zugang zurücksetzen (' + picked.length + ')', 'btn-soft btn-sm', e => acctRun(picked, 'reset', e.currentTarget)),
        btn('Löschen (' + picked.length + ')', 'btn-ghost btn-sm danger-link', e => acctRun(picked, 'delete', e.currentTarget)),
        btn('Auswahl aufheben', 'btn-ghost btn-sm', () => { acctSel.clear(); rerender(); })) : help('Zum Bearbeiten mehrerer Konten links anhaken.'));
    const copy = async v => { try { await navigator.clipboard.writeText(v); toast('Kopiert.'); } catch { /* markieren */ } };
    const linkBox = acctLinks.length ? el('div', { class: 'banner-ok vw-sec' },
      el('span', { text: (acctLinks.length === 1 ? 'Neuer Link' : 'Neue Links') + ' zum Passwort-Festlegen – nur jetzt sichtbar, bitte nur an die jeweilige Person weitergeben:' }),
      acctLinks.map(l => el('div', { class: 'f' }, el('span', { class: 'lbl', text: l.name + ' (Benutzername ' + l.username + ')' }),
        el('div', { class: 'linkrow' }, el('input', { type: 'text', readonly: true, value: l.link, 'aria-label': 'Link für ' + l.name }), btn('Kopieren', 'btn-soft btn-sm', () => copy(l.link))))),
      acctLinks.length > 1 ? el('div', null, btn('Alle kopieren', 'btn-ghost btn-sm', () => copy(acctLinks.map(l => l.name + ' (' + l.username + '): ' + l.link).join('\n')))) : null) : null;
    return el('div', { class: 'vw-sec' },
      help('Wer zu einer Con angemeldet ist und bezahlt hat (oder kostenlos dabei ist), bekommt per Mail einen Benutzernamen und einen Link zum Passwort-Festlegen. Das Konto gilt für alle Cons, bis die Person es löscht oder du es löschst.'),
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Ungenutzte Konten löschen' }),
        field('Konten ohne Nutzung automatisch löschen', purge, 'Als Nutzung zählt jede Anmeldung, jeder Tag mit geöffneter Pinnwand (auch wenn das Gerät angemeldet bleibt) und jede neue Anmeldung zu einer Con. Ist der Mailversand eingerichtet, bekommt die Person einen Monat vorher eine E-Mail – meldet sie sich bis dahin, bleibt das Konto. Ohne Mailversand wird ohne Vorwarnung gelöscht. Konten mit einer Anmeldung zu einer kommenden oder laufenden Con werden nie gelöscht. Gelöscht wird nur das Konto; Anmeldungen und Pinnwand-Einträge der Cons bleiben.'),
        accts.purgeYears ? help(stale === 1 ? 'Ein Konto liegt schon über der Frist – es bekommt beim nächsten Durchlauf (alle 20 Minuten) die Vorwarnung.' : stale ? stale + ' Konten liegen schon über der Frist – sie bekommen beim nächsten Durchlauf (alle 20 Minuten) die Vorwarnung.' : 'Zurzeit liegt kein Konto über der Frist.') : null,
        help('Im Datenschutztext steht dazu der Platzhalter {Löschung Konten} (in der Datenschutz-Vorlage schon drin): Er wird zu „bleibt für künftige Cons bestehen, bis du es löschst …“ und nennt die Frist, sobald sie eingestellt ist.')),
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Zwei-Faktor für Teilnehmende' }), field('Zwei-Faktor-Anmeldung', mode, 'Mit einer Authenticator-App auf dem Handy. „Pflicht“ macht den Einstieg für viele schwerer – meist reicht „Freiwillig“.')),
      el('details', { class: 'card more' }, el('summary', { text: 'Was tun „Zugang zurücksetzen“ und „Löschen“?' }),
        el('p', { class: 'help', text: RESET_TXT }), el('p', { class: 'help', text: DELETE_TXT })),
      linkBox,
      el('div', { class: 'card vw-sec' }, el('h3', { text: 'Konten (' + accts.accounts.length + ')' }), q,
        accts.accounts.length ? bar : null,
        shown.length ? el('div', { class: 'types' }, shown.map(row)) : help(accts.accounts.length ? 'Nichts gefunden.' : 'Noch keine Konten – sie entstehen, sobald Anmeldungen bezahlt sind.'),
        shown.length >= 200 ? help('Es werden die ersten 200 gezeigt – bitte die Suche nutzen.') : null));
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
    const f = el('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Einladungslink für ' + l.username });
    return el('div', { class: 'banner-ok vw-sec' },
      el('span', { text: 'Einladungslink für „' + l.username + '“ – nur jetzt sichtbar. Gilt einmal, bis ' + when(l.expiresMs) + ' Uhr. Nur an diese Person geben (z. B. per Messenger).' }),
      el('div', { class: 'linkrow' }, f, btn('Kopieren', 'btn-soft btn-sm', async () => { try { await navigator.clipboard.writeText(url); toast('Kopiert.'); } catch { f.select(); } })));
  }
  function secAdmins() {
    if (!admins) { if (adminsErr) return failed(adminsErr, loadAdmins); loadAdmins(); return el('p', { class: 'help', text: 'Lädt …' }); }
    const owner = admins.me.owner;
    const name = el('input', { type: 'text', maxlength: 32, autocapitalize: 'none', spellcheck: 'false', placeholder: 'z. B. kim', 'aria-label': 'Benutzername des neuen Admins' });
    const add = btn('Einladen', 'btn-primary', () => busy(add, async () => {
      const r = await rootApi('/api/admin/admins/add', { username: name.value.trim() });
      adminLink = r; admins = null; name.value = ''; rerender();
    }));
    name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add.click(); } });
    const row = a => {
      const state = a.pending ? (a.inviteValid ? 'Einladung offen bis ' + when(a.inviteExpires) : 'Einladung abgelaufen') : (a.lastLoginMs ? 'zuletzt angemeldet ' + when(a.lastLoginMs) : 'noch nie angemeldet');
      const tools = owner && !a.owner ? [
        btn(a.pending ? 'Neuer Link' : 'Zugang zurücksetzen', 'btn-ghost btn-sm', async e => {
          if (!a.pending && !confirm('Zugang von „' + a.username + '“ zurücksetzen?\n\nPasswort und Zwei-Faktor-Anmeldung werden gelöscht, „' + a.username + '“ ist überall abgemeldet und bekommt einen neuen Einladungslink.')) return;
          await busy(e.currentTarget, async () => { adminLink = await rootApi('/api/admin/admins/relink', { id: a.id }); admins = null; rerender(); });
        }),
        btn('Entfernen', 'btn-ghost btn-sm danger-link', async e => {
          if (!confirm('„' + a.username + '“ als Admin entfernen?\n\nDer Zugang endet sofort auf allen Geräten.')) return;
          await busy(e.currentTarget, async () => { await rootApi('/api/admin/admins/delete', { id: a.id }); adminLink = null; admins = null; rerender(); toast('Entfernt.'); });
        })] : [];
      return el('div', { class: 'type' }, el('div', { class: 'type-h' },
        el('span', { class: 'grow' }, el('b', { text: a.username + (a.id === admins.me.id ? ' (du)' : '') }),
          el('small', { text: [a.owner ? 'Haupt-Admin' : 'Admin', a.tfa ? 'Zwei-Faktor an' : (a.pending ? '' : 'ohne Zwei-Faktor'), state].filter(Boolean).join(' · ') })),
        ...tools));
    };
    return el('div', { class: 'vw-sec' },
      help('Admins verwalten alle Cons dieser Con-Verwaltung: Cons anlegen und löschen, alle Einstellungen, E-Mail-Versand. Jeder Admin meldet sich mit eigenem Benutzernamen und Passwort an und richtet seine Zwei-Faktor-Anmeldung selbst ein. Für Helfer einer einzelnen Con reichen Orga-Links.'),
      owner ? el('div', { class: 'card vw-sec' }, el('h3', { text: 'Admin einladen' }),
        help('Du bekommst einen Einladungslink. Damit legt die Person ihr eigenes Passwort fest – du erfährst es nie.'),
        field('Benutzername', name, '3–32 Zeichen, ohne Leerzeichen. Die Person meldet sich damit an.'), el('div', { class: 'actions' }, add),
        adminLink ? linkBox(adminLink) : null)
        : help('Weitere Admins lädt nur der Haupt-Admin ein.'),
      el('div', { class: 'types' }, admins.admins.map(row)));
  }

  /* ---------- Admin: Zugang (Passwort, Zwei-Faktor-Anmeldung) ---------- */
  let tfa = null, tfaReq = null, tfaErr = '';
  function loadTfa() {
    if (tfaReq) return;
    tfaErr = '';
    tfaReq = rootApi('/api/admin/2fa').then(r => { tfa = r; }).catch(e => { tfaErr = e.message; }).finally(() => { tfaReq = null; rerender(); });
  }
  const pwInput = (label, ac) => el('input', { type: 'password', autocomplete: ac, 'aria-label': label, maxlength: 200 });
  const codeInput = () => el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 7, placeholder: '6 Ziffern', class: 'pin-input' });
  function tfaCard() {
    if (!tfa) { if (tfaErr) return failed(tfaErr, loadTfa); loadTfa(); return el('p', { class: 'help', text: 'Lädt …' }); }
    const head = el('h3', { text: 'Zwei-Faktor-Anmeldung' });
    const rescue = help(!tfa.owner
      ? 'Handy verloren oder App gelöscht? Bei der Anmeldung statt des Codes den Wiederherstellungscode eingeben. Sonst gibt dir der Haupt-Admin einen neuen Einladungslink.'
      : tfa.resetPossible
      ? 'Handy verloren oder App gelöscht? Bei der Anmeldung statt des Codes den Wiederherstellungscode eingeben (wird beim Einschalten einmal zum Drucken angezeigt). Notfalls auf der Startseite „Passwort vergessen?“ mit dem Einrichtungscode – danach ist die Zwei-Faktor-Anmeldung aus.'
      : 'Achtung: Auf dieser Instanz ist kein Einrichtungscode (SETUP_CODE) hinterlegt. Ohne ihn gibt es keinen Notfall-Zugang, falls Handy oder Passwort verloren gehen.');
    if (tfa.enabled) {
      const pw = pwInput('Admin-Passwort', 'current-password'), code = codeInput();
      const off = btn('Zwei-Faktor-Anmeldung ausschalten', 'btn-ghost btn-sm danger-link', () => busy(off, async () => {
        if (!confirm('Zwei-Faktor-Anmeldung wirklich ausschalten?\n\nDanach reicht wieder das Passwort allein.')) return;
        await rootApi('/api/admin/2fa/disable', { password: pw.value, code: code.value.trim() });
        tfa = null; toast('Zwei-Faktor-Anmeldung ist aus.', 5000); rerender();
      }));
      const rcCode = codeInput(), rcOut = el('div');
      const rcGo = btn('Neuen Wiederherstellungscode erzeugen', 'btn-soft btn-sm', () => busy(rcGo, async () => {
        const r = await rootApi('/api/admin/2fa/recovery', { code: rcCode.value.trim() });
        rcCode.value = '';
        rcOut.replaceChildren(el('div', { class: 'vw-sec' },
          el('div', { text: r.recoveryCode, style: 'font:700 20px/1.3 ui-monospace,Menlo,monospace;letter-spacing:.06em;border:2px solid var(--border-strong);border-radius:12px;padding:10px 14px;text-align:center;user-select:all' }),
          help('Nur jetzt sichtbar. Der alte Code gilt nicht mehr.'),
          el('div', { class: 'actions' }, btn('Drucken', 'btn-primary btn-sm', () => { if (!printRecovery(r.recoveryCode, k.instanceName())) toast('Bitte Pop-ups erlauben – oder den Code abschreiben.'); }))));
        tfa.recovery = true;
      }));
      return el('div', { class: 'card vw-sec' }, head,
        el('div', { class: 'banner-ok', text: '✓ Eingeschaltet: Bei der Anmeldung fragt die App nach dem Code aus deiner Authenticator-App.' }),
        tfa.recovery ? null : el('div', { class: 'warn', role: 'note', text: 'Für deinen Zugang gibt es noch keinen Wiederherstellungscode. Bitte unten einen erzeugen und ausdrucken – sonst hilft bei verlorenem Handy nur noch der Einrichtungscode.' }),
        rescue,
        el('details', { open: tfa.recovery ? null : true }, el('summary', { text: tfa.recovery ? 'Neuer Wiederherstellungscode' : 'Wiederherstellungscode erzeugen' }), el('div', { class: 'vw-sec', style: 'margin-top:10px' },
          help('Falls der alte verloren ist. Den aktuellen Code aus der App eingeben.'), field('Aktueller Code', rcCode), el('div', { class: 'actions' }, rcGo), rcOut)),
        el('details', null, el('summary', { text: 'Ausschalten' }), el('div', { class: 'vw-sec', style: 'margin-top:10px' },
          field('Admin-Passwort', pw), field('Aktueller Code', code), el('div', { class: 'actions' }, off))));
    }
    // Einrichten (gemeinsamer Baustein mit der Ersteinrichtung): QR-Code, Code, dann Wiederherstellungscode sichern
    return el('div', { class: 'card vw-sec' }, head,
      help('Zusätzlich zum Passwort fragt die Anmeldung dann nach einem Code, den eine Authenticator-App auf deinem Handy alle 30 Sekunden neu erzeugt – z. B. Google Authenticator, Microsoft Authenticator, 2FAS, Aegis oder ein Passwort-Manager. Wer nur dein Passwort kennt, kommt so nicht hinein.'),
      rescue,
      tfaSetup({ post: (path, body) => rootApi('/api/' + path, body), toast, instance: k.instanceName(),
        onDone: () => { tfa = null; toast('Zwei-Faktor-Anmeldung ist eingeschaltet. Andere Geräte müssen sich neu anmelden.', 6000); rerender(); } }));
  }
  function secAdminPw() {
    const cur = pwInput('Bisheriges Passwort', 'current-password'), n1 = pwInput('Neues Passwort', 'new-password'), n2 = pwInput('Neues Passwort wiederholen', 'new-password');
    const go = btn('Passwort ändern', 'btn-primary', () => busy(go, async () => {
      if (n1.value.length < 10) { n1.focus(); throw new Error('Das neue Passwort braucht mindestens 10 Zeichen.'); }
      if (n1.value !== n2.value) { n2.focus(); throw new Error('Die beiden neuen Passwörter sind verschieden.'); }
      await rootApi('/api/admin/password', { current: cur.value, password: n1.value });
      cur.value = n1.value = n2.value = ''; toast('Admin-Passwort geändert.', 5000);
    }));
    const uname = el('input', { type: 'text', maxlength: 32, autocapitalize: 'none', spellcheck: 'false', autocomplete: 'username', 'aria-label': 'Benutzername' });
    if (tfa && tfa.username) uname.value = tfa.username;
    const saveName = btn('Benutzernamen ändern', 'btn-soft', () => busy(saveName, async () => {
      const r = await rootApi('/api/admin/username', { username: uname.value.trim() });
      try { localStorage.setItem('cv.adminUser', r.username); } catch { /* privat */ }
      tfa.username = r.username; toast('Benutzername: ' + r.username, 5000); rerender();
    }));
    return el('div', { class: 'vw-sec' },
      help('Dein eigener Zugang – gilt für die ganze Con-Verwaltung (alle Cons). Weitere Admins: unter „Admins“.'),
      tfa ? el('div', { class: 'card vw-sec' }, el('h3', { text: 'Benutzername' }),
        field('Damit meldest du dich an', uname, '3–32 Zeichen, ohne Leerzeichen; Groß- und Kleinschreibung egal.'), el('div', { class: 'actions' }, saveName)) : null,
      tfaCard(),
      el('div', { class: 'card vw-sec' },
        el('h3', { text: 'Passwort ändern' }),
        help('Andere Geräte, auf denen du als Admin angemeldet bist, werden abgemeldet; dieses Gerät bleibt angemeldet.'),
        field('Bisheriges Passwort', cur), field('Neues Passwort', n1, 'Mindestens 10 Zeichen.'), field('Neues Passwort wiederholen', n2),
        el('div', { class: 'actions' }, go)));
  }

  return [
    { id: 'zugang', ic: '🔑', title: 'Dein Admin-Zugang', sub: 'Benutzername, Passwort, Zwei-Faktor', render: secAdminPw },
    { id: 'admins', ic: '👥', title: 'Admins', sub: 'Weitere Admins einladen und entfernen', render: secAdmins },
    { id: 'konten', ic: '🪪', title: 'Teilnehmer-Konten', sub: 'Pinnwand-Zugänge, Zwei-Faktor-Einstellung', render: secAccounts },
  ];
}
