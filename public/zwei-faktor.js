// Zwei-Faktor-Anmeldung einrichten (Authenticator-App) – gemeinsamer Baustein für Ersteinrichtung (Startseite) und Verwaltung.
// post(pfad, daten) ruft /api/<pfad> mit der Admin-Anmeldung auf. Nach dem Einschalten wird der Wiederherstellungscode
// einmalig gezeigt (drucken/kopieren); onDone() erst, wenn bestätigt ist, dass er gesichert wurde.
import { PAPER, T, tH, htmlLang, printBar } from './verwaltung-i18n.js';
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) n.append(kid);
  return n;
}
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Wiederherstellungscode als Blatt zum Ausdrucken (A4 hochkant). */
export function printRecovery(code, instance) {
  const w = window.open('', '_blank');
  if (!w) return false;
  const when = new Date().toLocaleDateString((window.CV?.locale || 'de-DE'), { day: 'numeric', month: 'long', year: 'numeric' });
  w.document.open();
  w.document.write('<!doctype html><html lang="' + htmlLang() + '"><head><meta charset="utf-8"><title>' + esc(T('Wiederherstellungscode')) + '</title><style>@page{size:' + PAPER.size + ';margin:20mm}body{font:12pt/1.5 system-ui,sans-serif;color:#111;margin:20px}h1{font-size:20pt;margin:0 0 4px}' + /* i18n-ok: Druckseite */
    '.code{font:700 22pt/1.3 ui-monospace,Menlo,monospace;letter-spacing:.06em;border:2px solid #111;border-radius:10px;padding:16px 20px;margin:24px 0;text-align:center}.small{color:#555;font-size:10.5pt}' +
    '.noprint{margin:0 0 16px}@media print{.noprint{display:none}body{margin:0}}</style></head><body>' + printBar() +
    '<h1>' + esc(T('Wiederherstellungscode')) + '</h1>' + tH('<p class="small">{*} · Admin-Zugang · erstellt am {*}</p>', instance || T('Con-Verwaltung'), when) +
    '<div class="code">' + esc(code) + '</div>' +
    tH('<p><b>Wofür?</b> Wenn dein Handy mit der Authenticator-App verloren geht: Bei der Admin-Anmeldung nach dem Passwort statt des 6-stelligen Codes diesen Code eingeben. Er gilt <b>einmal</b> – danach ist die Zwei-Faktor-Anmeldung ausgeschaltet und du richtest sie neu ein (mit neuem Code).</p>') +
    tH('<p><b>Sicher aufbewahren:</b> zusammen mit wichtigen Unterlagen, nicht beim Handy. Wer diesen Code und dein Passwort kennt, kommt in die Verwaltung.</p>') +
    tH('<p class="small">Weiterer Notfall-Weg: „Passwort vergessen?“ mit dem Einrichtungscode aus deinem Cloudflare-Konto.</p>') + '</body></html>');
  w.document.close(); w.focus();
  setTimeout(() => { try { w.print(); } catch { /* Knopf im Fenster */ } }, 300);
  return true;
}

/**
 * Einrichtung in Schritten: QR-Code scannen → Code eingeben → Wiederherstellungscode sichern.
 * o: { post, toast, instance, onDone, onCancel, intro }
 */
export function tfaSetup(o) {
  const box = el('div', { class: 'tfa-box', style: 'display:grid;gap:12px' });
  const err = el('div', { class: 'err', role: 'alert' });
  const btn = (t, cls, fn) => el('button', { class: 'btn ' + cls, type: 'button', text: t, onclick: fn });
  async function start() {
    box.replaceChildren(el('p', { class: 'help', text: T('Wird vorbereitet …') }));
    let s;
    try { s = await o.post('admin/2fa/start', {}); } catch (e) { box.replaceChildren(err); err.textContent = e.message; return; }
    const code = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '7', placeholder: T('6 Ziffern'), 'aria-label': T('Code aus der App'),
      style: 'max-width:10em;min-height:46px;border-radius:12px;border:1px solid var(--border-strong);background:var(--field);color:var(--text);padding:8px 12px;font-size:18px;letter-spacing:.15em' });
    const on = btn(T('Einschalten'), 'btn-primary', async () => {
      err.textContent = ''; on.disabled = true;
      try { const r = await o.post('admin/2fa/enable', { code: code.value.trim() }); showRecovery(r.recoveryCode); }
      catch (e) { err.textContent = e.message; } finally { on.disabled = false; }
    });
    code.addEventListener('keydown', e => { if (e.key === 'Enter') on.click(); });
    const qr = el('div', { html: s.svg, style: 'width:200px;max-width:100%;background:#fff;border-radius:12px;padding:6px;box-shadow:var(--shadow)' });
    box.replaceChildren(
      el('ol', { style: 'margin:0;padding-left:20px;display:grid;gap:6px;line-height:1.45' },
        el('li', null, T('Authenticator-App auf dem Handy öffnen (z. B. Google Authenticator, Microsoft Authenticator, 2FAS, Aegis oder ein Passwort-Manager) und „Konto hinzufügen“ bzw. „QR-Code scannen“ wählen.')),
        el('li', null, T('Diesen QR-Code scannen. Am Handy: '), el('a', { href: s.uri, text: T('in der Authenticator-App öffnen') }), '. Ohne Kamera: den Schlüssel unten abtippen.'),
        el('li', null, T('Den 6-stelligen Code aus der App eingeben und einschalten.'))),
      el('div', { style: 'display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start' }, qr,
        el('div', { style: 'display:grid;gap:10px;min-width:0;flex:1 1 220px' },
          el('div', null, el('div', { class: 'help', text: T('Schlüssel zum Abtippen') }),
            el('code', { text: s.secret, style: 'display:block;font:16px ui-monospace,Menlo,monospace;background:var(--surface-2);border-radius:10px;padding:10px 12px;word-break:break-all;user-select:all' })),
          el('div', null, el('div', { class: 'help', text: T('Code aus der App') }), code),
          err,
          el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, o.onCancel ? btn(o.cancelText || T('Abbrechen'), 'btn-ghost', o.onCancel) : null, on))));
    code.focus();
  }
  function showRecovery(rc) {
    const ok = el('input', { type: 'checkbox', style: 'width:22px;height:22px;accent-color:var(--mark)' });
    const done = btn(T('Fertig'), 'btn-primary', () => o.onDone && o.onDone());
    done.disabled = true;
    ok.addEventListener('change', () => { done.disabled = !ok.checked; });
    box.replaceChildren(
      el('div', { class: 'banner-ok', style: 'background:var(--brand-soft);color:var(--brand-ink);border-radius:12px;padding:10px 14px;font-weight:600', text: T('✓ Die Zwei-Faktor-Anmeldung ist eingeschaltet.') }),
      el('h3', { style: 'margin:0', text: T('Wiederherstellungscode – jetzt sichern') }),
      el('p', { class: 'help', style: 'margin:0', text: T('Falls dein Handy verloren geht: Mit diesem Code kommst du einmal ohne App hinein (danach Zwei-Faktor neu einrichten). Er wird nur jetzt angezeigt.') }),
      el('div', { text: rc, style: 'font:700 22px/1.3 ui-monospace,Menlo,monospace;letter-spacing:.06em;border:2px solid var(--border-strong);border-radius:12px;padding:12px 16px;text-align:center;user-select:all;word-break:break-all' }),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        btn(T('Drucken'), 'btn-primary', () => { if (!printRecovery(rc, o.instance)) o.toast && o.toast(T('Bitte Pop-ups erlauben – oder den Code abschreiben.')); }),
        btn(T('Kopieren'), 'btn-soft', async () => { if (await window.CV.copy(rc)) { o.toast && o.toast(T('Kopiert – an einem sicheren Ort ablegen.')); } else { o.toast && o.toast(T('Kopieren ging nicht – bitte von Hand markieren.')); } })),
      el('label', { style: 'display:flex;gap:10px;align-items:center;font-weight:600' }, ok, T('Ich habe den Code ausgedruckt oder sicher gespeichert.')),
      el('div', null, done));
  }
  if (o.intro) box.append(o.intro);
  box.append(el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, btn(T('Zwei-Faktor-Anmeldung einrichten'), 'btn-primary', start), o.onCancel ? btn(o.cancelText || T('Abbrechen'), 'btn-ghost', o.onCancel) : null));
  return box;
}
