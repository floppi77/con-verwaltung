// Ungespeicherte Änderungen: Rückfrage beim Wechsel in einen anderen Bereich oder auf eine andere Seite.
// Zwei Quellen: angemeldete Formulare mit gemeinsamer Leiste unten (Verwaltung) und Karten mit eigenem Knopf „Speichern“ (überall).
// Felder, die sofort übernommen werden, lösen nichts aus.
import { T, tf } from './verwaltung-i18n.js';

const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
/** Rückfrage im Fenster. Ergebnis: 'save' | 'drop' | 'stay' */
function ask(names) {
  return new Promise(done => {
    const d = make('dialog', 'vw-pop leave-pop'), card = make('div', 'card vw-sec'), h = make('h3', '', T('Noch nicht gespeichert')), row = make('div', 'actions'); let answer = 'stay';
    d.setAttribute('aria-label', h.textContent);
    const b = (cls, text, value) => { const n = make('button', 'btn ' + cls, text); n.type = 'button'; n.dataset.leave = value; n.onclick = () => { answer = value; d.close(); }; row.append(n); return n; };
    const first = b('btn-primary', T('Speichern und weiter'), 'save'); b('btn-soft', T('Ohne Speichern weiter'), 'drop'); b('btn-ghost', T('Zurück'), 'stay');
    card.append(h, make('p', 'help', names.length ? tf('Hier gibt es noch Änderungen: {*}. Was soll damit passieren?', names.join(', ')) : T('Hier gibt es noch Änderungen. Was soll damit passieren?')), row); d.append(card);
    d.addEventListener('close', () => { d.remove(); done(answer); });
    document.body.append(d); d.showModal(); first.focus();
  });
}

/**
 * root(): Element mit den Karten; forms: { dirty, names, save, discard } der gemeinsamen Leiste (freiwillig); same(alt, neu): gleicher Bereich?
 * Rückgabe: { track(promise), allow(), ask() } – track um jeden schreibenden Serveraufruf legen.
 */
export function leaveGuard({ root, forms, same }) {
  const marks = new Map(); // Überschrift der Karte → { choice }; über die Überschrift, weil Karten neu gezeichnet werden
  let pending = '', flying = 0, last = Promise.resolve(false), calls = 0, pass = false, asking = null;
  const head = c => c.querySelector('h2,h3,h4,summary' /* i18n-ok: Selektor */)?.textContent.trim() || '';
  // data-save: „ja“ = zählt trotz anderer Beschriftung, „nein“ = speichert etwas anderes als die Felder der Karte (z. B. einen Textbaustein)
  const isSave = b => !b.disabled && b.dataset.leave === undefined && b.dataset.save !== 'nein' && (b.dataset.save === 'ja' || b.textContent.trim().startsWith(T('Speichern')));
  const saveOf = c => [...c.querySelectorAll('button')].find(b => isSave(b) && b.closest('.card') === c);
  /** Karten mit Änderungen, deren Knopf „Speichern“ noch da ist und etwas zu tun hat. */
  const cards = () => { const r = root(); return !r || !marks.size ? [] : [...r.querySelectorAll('.card')].filter(c => marks.has(head(c)) && saveOf(c)); };
  // Eingaben, die gleich noch vermerkt werden; ein sofortiger Wechsel darf ihnen nicht zuvorkommen (langsames Handy)
  const late = []; const flush = () => { while (late.length) late.shift()(); };
  const dirty = () => { flush(); return !!forms?.dirty() || cards().length > 0; };
  const touch = e => {
    const r = root(), up = []; if (e.target.type === 'search' || e.target.type === 'file') return;
    for (let c = e.target.closest?.('.card'); c && r?.contains(c); c = c.parentElement.closest('.card')) up.push([c, head(c)]);
    const choice = e.target.matches('select,[type=checkbox],[type=radio]' /* i18n-ok: Selektor */);
    // erst nachdem die Seite reagiert hat: Dann ist „Speichern“ eingeschaltet oder die Karte neu gezeichnet
    if (up.length) { setTimeout(flush, 0); late.push(() => { for (const [c, k] of up) if (!c.isConnected || saveOf(c)) { marks.set(k, { choice: choice && (marks.get(k)?.choice ?? true) }); break; } }); }
  };
  addEventListener('input', touch, true); addEventListener('change', touch, true);
  addEventListener('click', e => { const b = e.target.closest?.('button'), c = b?.closest('.card'); if (c && isSave(b)) pending = head(c); }, true);
  addEventListener('submit', e => { const c = e.target.closest?.('.card') || e.target.querySelector?.('.card'); if (c) pending = head(c); }, true);
  /** Hat der Server etwas gespeichert, ist die Karte erledigt; ohne „Speichern“ waren es Schalter, die sofort gelten. */
  function track(p) {
    calls++; flying++;
    const key = pending; pending = '';
    last = p.then(() => { if (key) marks.delete(key); else for (const [k, m] of marks) if (m.choice) marks.delete(k); return true; }, () => { if (key) pending = ''; return false; }).finally(() => { flying--; });
    return p;
  }
  async function saveCards() {
    for (const c of cards()) {
      const n = calls; saveOf(c).click();
      for (let i = 0; i < 8 && calls === n; i++) await new Promise(r => setTimeout(r, 50));
      if (calls === n) return false; // nichts abgeschickt: Die Karte zeigt selbst, was fehlt
      do { if (!await last) return false; await new Promise(r => setTimeout(r, 60)); } while (flying);
    }
    return true;
  }
  /** true = der Wechsel darf stattfinden */
  function allowed() {
    if (!dirty()) return Promise.resolve(true);
    return asking ||= (async () => {
      const names = [...new Set([...(forms?.dirty() ? forms.names() : []), ...cards().map(head)])].filter(Boolean), what = await ask(names);
      if (what === 'stay') return false;
      if (what === 'drop') { marks.clear(); if (forms?.dirty()) forms.discard(); return true; }
      if (forms?.dirty() && !await forms.save()) return false;
      if (!await saveCards()) return false;
      marks.clear(); return true;
    })().finally(() => { asking = null; });
  }
  const allow = () => { pass = true; setTimeout(() => { pass = false; }, 400); };
  // Bereich in der Adresse gewechselt (Menü, Verweise, Zurück-Taste): Adresse zurückstellen, fragen, dann noch einmal wechseln
  addEventListener('hashchange', e => {
    const free = pass; pass = false; // die Erlaubnis gilt für genau einen Wechsel
    if (free || same(new URL(e.oldURL), new URL(e.newURL)) || !dirty()) { marks.clear(); return; }
    e.stopImmediatePropagation();
    history.pushState(null, '', e.oldURL);
    allowed().then(ok => { if (ok) { allow(); location.assign(e.newURL); } });
  }, true);
  // Verweise auf andere Seiten (Leiste oben, Pinnwand, Anmeldungen)
  addEventListener('click', e => {
    const a = e.target.closest?.('a[href]' /* i18n-ok: Selektor */);
    if (pass || !a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.hasAttribute('download') || (a.target && a.target !== '_self' /* i18n-ok: Wert */) || !/^https?:$/.test(a.protocol)) return;
    if (a.pathname === location.pathname && a.search === location.search && a.hash) return; // regelt hashchange
    if (!dirty()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    allowed().then(ok => { if (ok) { allow(); a.isConnected ? a.click() : location.assign(a.href); } });
  }, true);
  addEventListener('beforeunload', e => { if (!pass && dirty()) { e.preventDefault(); e.returnValue = ''; } });
  return { track, allow, ask: allowed };
}
