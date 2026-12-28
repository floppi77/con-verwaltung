// Einstellungen › System › „Verbrauch“: Was von Cloudflares Grenzen verbraucht ist (Balken: kostenlos je Tag, Workers Paid je Abrechnungsmonat),
// die letzten 7 Tage (Säulen), die Größe der Datenbank und der Lese-Schlüssel dafür. Den Tarif erkennt der Server. Werte: src/verbrauch.ts.
// Selbst gehostet (d.self) zählt die App selbst: ohne Grenzen nur Zahlen, mit eigenen Grenzen Balken wie bei Cloudflare.
import { T, tf } from './verwaltung-i18n.js';
import { flag } from './pflichtfelder.js';
import { clock, refresher } from './neu-laden.js';
const loc = () => window.CV?.locale || 'de-DE';
const num = n => (n >= 1e9 ? tf('{*} Mrd.', (Math.round(n / 1e7) / 100).toLocaleString(loc())) : n >= 1e6 ? tf('{*} Mio.', (Math.round(n / 1e4) / 100).toLocaleString(loc())) : n.toLocaleString(loc()));
const pct = x => (x > 0 && x < 0.01 ? '< ' : '') + (x > 0 && x < 0.01 ? 0.01 : Math.floor(x * 100 + 1e-9) / 100).toLocaleString(loc(), { style: 'percent' });
/** Prozentzeichen samt Abstand: Auf schmalen Handys steht es nur einmal über dem Bild, sonst stoßen die Zahlen zusammen. */
const UNIT = /\s*%$/;
const mb = b => (b >= 1e9 ? (b / 1e9).toLocaleString(loc(), { maximumFractionDigits: 1 }) + ' GB' : (b / 1e6).toLocaleString(loc(), { maximumFractionDigits: b < 1e8 ? 1 : 0 }) + ' MB');
const date = v => new Date(v).toLocaleDateString(loc(), { day: 'numeric', month: 'long', ...(typeof v === 'string' ? { timeZone: 'UTC' } : {}) });
/** Vorausgefüllte Seite bei Cloudflare: Name und die beiden Leserechte (Statistiken, Abrechnung für den Tarif) stehen schon drin. */
const TOKEN_URL = 'https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=' + encodeURIComponent('[{"key":"account_analytics","type":"read"},{"key":"billing","type":"read"}]') + '&accountId=*&zoneId=all&name=' + encodeURIComponent('Con-Verwaltung Verbrauch'); // i18n-ok: Adresse
/** Tarifseite des eigenen Kontos bei Cloudflare. */
const PLANS_URL = 'https://dash.cloudflare.com/?to=/:account/workers/plans'; // i18n-ok: Adresse
/** Stufe eines Balkens: ab 75 % wird es knapp, ab 95 % ist es fast aufgebraucht. Im bezahlten Tarif läuft es danach weiter. Farbe nie allein, immer mit Text. */
const level = (x, paid) => (x >= 1 ? ['full', paid === 'self' ? T('Grenze erreicht') : paid ? T('Kostet jetzt extra') : T('Aufgebraucht')] : x >= 0.95 ? ['full', T('Fast aufgebraucht')] : x >= 0.75 ? ['near', T('Wird knapp')] : ['', '']);

export function usageSection(k) {
  const { el, rootApi, toast, help, field } = k, P = '/api/admin/verbrauch';
  let d = null, err = '', metric = 'read';
  let open = null, draft = null, timer = 0; // selbst gehostet: Karte „Eigene Grenzen“ offen? Noch nicht gespeicherte Eingaben
  const METRICS = [['read', T('Gelesene Zeilen'), T('Jede Seite, die Daten zeigt, liest Zeilen aus der Datenbank.')], ['written', T('Geschriebene Zeilen'), T('Alles, was gespeichert, geändert oder gelöscht wird.')],
    ['requests', T('Aufrufe der App'), T('Jede Abfrage und jedes Speichern, auch die automatischen Aufgaben.')], ['live', T('Live-Verbindung'), T('Damit Änderungen sofort auf allen Pinnwänden erscheinen.')]];
  const load = () => rootApi(P).then(r => { d = r; err = ''; }).catch(e => { err = e.message; }).finally(() => k.render());
  // Scheitert der Abruf bei Cloudflare, antwortet der Server ohne Zahlen: Dann bleiben die alten stehen
  const again = refresher({ el, data: () => d, redraw: () => k.render(), load: () => rootApi(P).then(r => { if (r.error && !r.days && d.days) throw new Error(r.error); d = r; err = ''; }) });
  const paid = () => d.plan === 'paid';
  const bar = (label, used, limit, show, note, extra) => {
    const x = limit ? used / limit : 0, [cls, word] = level(x, extra), left = Math.max(0, limit - used);
    return el('div', { class: 'vb-row' + (cls ? ' ' + cls : '') },
      el('div', { class: 'vb-top' }, el('b', { text: label }), word ? el('span', { class: 'vb-word', text: '⚠ ' + word }) : null, el('b', { class: 'vb-pct', text: pct(x) })),
      el('div', { class: 'vb-bar', role: 'meter', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.min(100, Math.floor(x * 100))), 'aria-valuetext': pct(x) },
        el('span', { style: 'width:' + Math.min(100, x * 100).toFixed(2) + '%' })), // i18n-ok: CSS
      el('div', { class: 'vb-sub' }, el('span', { text: tf('{*} von {*}', show(used), show(limit)) }), el('span', { text: extra && used > limit ? tf('{*} darüber', show(used - limit)) : tf('noch {*}', show(left)) })),
      note ? help(note) : null);
  };
  /** Säulen der letzten 7 Tage. Kostenlos: Höhe = Anteil am Tageslimit (oben gestrichelt). Bezahlt: kein Tageslimit, der höchste Tag füllt das Bild. */
  function week() {
    const lim = d.limits[metric], pay = d.self ? !(lim && d.period === 'day') : paid(), max = Math.max(1, ...d.days.map(x => x[metric])), day = (iso, o) => new Date(iso + 'T12:00:00Z').toLocaleDateString(loc(), { timeZone: 'UTC', ...o });
    const unit = max >= 1e6 ? 1e6 : max >= 1e4 ? 1e3 : 1, short = v => (v / unit).toLocaleString(loc(), { maximumFractionDigits: v / unit < 10 && unit > 1 ? 1 : 0 });
    return el('div', { class: 'card vw-sec' }, el('h3', { style: 'margin:0', text: T('Letzte 7 Tage') }),
      el('div', { class: 'seg', role: 'radiogroup', 'aria-label': T('Welcher Wert?') }, METRICS.map(([id, label]) =>
        el('label', null, el('input', { type: 'radio', name: 'vb-metric', id: 'vb-m-' + id, checked: metric === id, onchange: () => { metric = id; k.render(); } }), label))),
      el('div', { class: 'vb-week' }, el('span', { class: 'vb-limit' }, !pay ? [tf('Tageslimit: {*}', num(lim)), el('span', { class: 'vb-pc', text: ' · ' + T('Angaben in Prozent') })] : unit === 1e6 ? T('Angaben in Millionen') : unit === 1e3 ? T('Angaben in Tausend') : T('Anzahl je Tag')),
        el('ul', { class: 'vb-cols' + (pay ? ' free-scale' : '') }, d.days.map((x, i) => {
          const v = x[metric], s = v / (pay ? max : lim), today = i === d.days.length - 1, cls = pay ? '' : level(s)[0];
          return el('li', { class: cls + (today ? ' today' : ''), title: day(x.date, { weekday: 'long', day: 'numeric', month: 'long' }) + ': ' + num(v) },
            el('span', { class: 'vb-colbox', 'aria-hidden': 'true' }, el('span', { class: 'vb-n' }, pay ? short(v) : s >= 10 ? '>10×' : [pct(s).replace(UNIT, ''), el('span', { class: 'vb-u', text: pct(s).match(UNIT)?.[0] || '' })]), el('span', { class: 'vb-col', style: 'height:' + Math.min(100, s * 100).toFixed(2) + '%' })), // i18n-ok: CSS
            el('span', { class: 'vb-day', 'aria-hidden': 'true' }, today ? T('Heute') : day(x.date, { weekday: 'short' }), el('small', { text: day(x.date, { day: 'numeric', month: 'numeric' }) })),
            el('span', { class: 'sr-only', text: day(x.date, { weekday: 'long', day: 'numeric', month: 'long' }) + ': ' + num(v) + (pay ? '' : ' (' + pct(s) + ')') }));
        }))));
  }
  /** Schlüssel hinterlegen: nur Haupt-Admin. Die Konto-ID wird erst gefragt, wenn sie sich nicht von selbst ergibt. */
  function connect() {
    if (!d.owner) return el('div', { class: 'card vw-sec' }, el('h3', { style: 'margin:0', text: T('Verbrauch anzeigen') }), help(T('Dafür hinterlegt der Haupt-Admin hier einmal einen Lese-Schlüssel von Cloudflare.')));
    const key = el('input', { type: 'password', id: 'vb-key', autocomplete: 'off', spellcheck: 'false', maxlength: 200 }), acc = el('input', { type: 'text', id: 'vb-acc', autocomplete: 'off', spellcheck: 'false', maxlength: 40 });
    const accBox = field(T('Konto-ID bei Cloudflare'), acc, T('Steht im Cloudflare-Dashboard in der Adresszeile: die 32 Zeichen direkt nach „dash.cloudflare.com/“.')), bad = el('div', { class: 'err', role: 'alert' });
    accBox.hidden = true;
    const go = el('button', { class: 'btn btn-primary', type: 'submit', text: T('Verbinden') });
    return el('form', { class: 'card vw-sec', novalidate: true, onsubmit: async e => {
      e.preventDefault(); bad.textContent = ''; go.disabled = true; go.textContent = T('Prüft …');
      try { d = await rootApi(P, { token: key.value, account: acc.value }); toast(T('Verbunden. Der Verbrauch steht jetzt hier.')); k.render(); return; }
      catch (x) { bad.textContent = x.message; if (x.data?.needAccount) { accBox.hidden = false; acc.focus(); } }
      go.disabled = false; go.textContent = T('Verbinden');
    } },
    el('h3', { style: 'margin:0', text: T('Verbrauch anzeigen') }),
    help(T('Damit die App den Verbrauch abrufen kann, braucht sie einmalig einen Lese-Schlüssel von Cloudflare. Er darf Statistiken und Abrechnungsdaten nur lesen und nichts ändern. Aus den Abrechnungsdaten nutzt die App allein den Tarif, damit die richtigen Grenzen hier stehen.')),
    el('ol', { class: 'vb-steps' },
      el('li', null, el('a', { href: TOKEN_URL, target: '_blank', rel: 'noopener', text: T('Schlüssel bei Cloudflare anlegen') }), ' ', T('(Name und Rechte sind schon ausgefüllt). Dort „Continue to summary“ und dann „Create Token“ antippen.')),
      el('li', { text: T('Den angezeigten Schlüssel kopieren und hier einfügen. Cloudflare zeigt ihn nur einmal.') })),
    field(T('Lese-Schlüssel'), key, T('Wird verschlüsselt gespeichert und nie wieder angezeigt.')), accBox, bad, el('div', { class: 'actions' }, go));
  }
  const drop = async () => {
    if (!confirm(T('Schlüssel entfernen? Der Tagesverbrauch wird dann nicht mehr angezeigt.'))) return;
    try { d = await rootApi(P, { off: true }); toast(T('Schlüssel entfernt. Lösche ihn am besten auch bei Cloudflare.'), 6000); k.render(); } catch (e) { toast(e.message, 6000); }
  };
  /* ---------- Selbst gehostet ---------- */
  const editing = () => !!document.querySelector('#vb-own[open]');
  /** Alle 30 Sekunden neu holen, solange die Seite zu sehen ist – nie, während jemand Grenzen einträgt. */
  function later(node) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!node.isConnected) return;
      if (document.visibilityState !== 'visible' || editing()) return later(node);
      rootApi(P).then(r => { if (!node.isConnected || editing()) return later(node); d = r; k.render(); }).catch(() => later(node));
    }, 30_000);
  }
  function ownLimits() {
    const has = [...Object.values(d.limits), d.sizeLimit].some(Boolean), isOpen = open ?? false; // zugeklappt starten: Offen holt die Seite nicht von selbst neu
    const saved = { period: d.period, ...d.limits, sizeMb: d.sizeLimit ? d.sizeLimit / 1e6 : null }, v = draft || saved;
    const FIELDS = [...METRICS.map(([id, label]) => [id, label]), ['sizeMb', T('Größe der Datenbank in MB')]];
    const inputs = Object.fromEntries(FIELDS.map(([id]) => [id, el('input', { type: 'text', id: 'vb-l-' + id, inputmode: 'numeric', autocomplete: 'off', maxlength: 24, value: String(v[id] ?? '') })]));
    const period = el('select', { id: 'vb-l-period' }, [['day', T('Pro Tag')], ['month', T('Pro Kalendermonat')]].map(([id, label]) => el('option', { value: id, text: label })));
    period.value = v.period;
    const keep = () => { draft = { period: period.value, ...Object.fromEntries(FIELDS.map(([id]) => [id, inputs[id].value])) }; };
    const bad = el('div', { class: 'err', role: 'alert' }), go = el('button', { class: 'btn btn-primary', type: 'submit', text: T('Speichern') });
    // „5.000.000“ oder „5 000 000“ ist auch eine Zahl
    const plain = x => { const t = x.trim(); return /^\d{1,3}([.,\s]\d{3})+$/.test(t) ? t.replace(/[.,\s]/g, '') : t; };
    const form = el('form', { class: 'fold-b vw-sec', novalidate: true, oninput: keep, onchange: keep, onsubmit: async e => {
      e.preventDefault(); bad.textContent = ''; go.disabled = true;
      try {
        d = await rootApi(P, { period: period.value, limits: Object.fromEntries(FIELDS.map(([id]) => [id, plain(inputs[id].value)])) });
        draft = null; toast(T('Gespeichert.')); k.render(); return;
      } catch (x) {
        const at = inputs[x.data?.field]; go.disabled = false;
        if (at) { flag(at, x.message); at.focus(); } else bad.textContent = x.message;
        return;
      }
    } },
    help(T('Nur nötig, wenn dein Server oder deine Datenbank Grenzen haben, zum Beispiel bei einem gemieteten Server. Die App zeigt sie nur an und bremst nicht. Leere Felder bedeuten: keine Grenze.')),
    field(T('Zeitraum'), period, T('Gilt für die vier Werte, nicht für die Größe.')),
    FIELDS.map(([id, label]) => field(label, inputs[id])), bad, el('div', { class: 'actions' }, go));
    return el('details', { class: 'card fold', id: 'vb-own', open: isOpen },
      el('summary', { onclick: e => { open = !e.currentTarget.parentNode.open; } }, el('span', { class: 'fold-t' }, el('h3', { text: T('Eigene Grenzen') }), el('small', { text: has ? T('eingetragen') : T('keine eingetragen') })), el('span', { class: 'chev', 'aria-hidden': 'true', text: '›' })),
      form);
  }
  const SIZE_OWN = () => T('Hier zählt alles zusammen: Cons, Anmeldungen und Pinnwand, dazu die Dateien: Belege zu Ausgaben, Rechnungen als PDF und Raumpläne. Die Sicherungen liegen daneben als eigene Dateien.');
  function own() {
    const monthly = d.period === 'month', today = d.days[d.days.length - 1];
    const row = ([id, label, note]) => {
      const used = monthly ? d.month[id] : today[id];
      if (d.limits[id]) return bar(label, used, d.limits[id], num, note, 'self');
      return el('div', { class: 'vb-row' }, el('div', { class: 'vb-top' }, el('b', { text: label }), el('b', { class: 'vb-pct', text: num(used) })),
        el('div', { class: 'vb-sub' }, el('span', { text: monthly ? tf('Heute: {*}', num(today[id])) : tf('Diesen Monat: {*}', num(d.month[id])) })), help(note));
    };
    const node = el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' }, el('div', { class: 'vb-head' }, el('h3', { style: 'margin:0', text: monthly ? T('Diesen Monat verbraucht') : T('Heute verbraucht') }), el('span', { class: 'badge vb-plan', text: T('Eigener Server') }),
        again.button('vb-new')), again.status(),
        Object.values(d.limits).some(Boolean) ? null : help(T('Dein Server hat keine Tarifgrenze. Die Werte dienen nur der Übersicht.')),
        METRICS.map(row),
        help(T('Die App zählt selbst mit. Nach einem Neustart können die letzten Minuten fehlen.'))),
      week(),
      el('div', { class: 'card vw-sec' }, el('h3', { style: 'margin:0', text: T('Speicherplatz') }), d.sizeLimit
        ? bar(T('Größe der Datenbank'), d.size, d.sizeLimit, mb, SIZE_OWN(), 'self')
        : el('div', { class: 'vb-row' }, el('div', { class: 'vb-top' }, el('b', { text: T('Größe der Datenbank') }), el('b', { class: 'vb-pct', text: mb(d.size) })), help(SIZE_OWN()))),
      d.owner ? ownLimits() : null);
    later(node);
    return node;
  }
  /** Standort der Datenbank: „fest in der EU“ nur, wenn beim Veröffentlichen nachgesehen (tools/veroeffentlichen.mjs). */
  const place = () => d.jurisdiction === 'eu' ? help(T('Standort: fest in der EU.')) : !d.place ? null : d.jurisdiction !== 'none' ? help(tf('Standort zurzeit: {*}.', T(d.place)))
    : el('p', { class: 'help' }, tf('Standort zurzeit: {*}. Fest auf die EU beschränkt ist die Datenbank nicht.', T(d.place)), ' ', el('a', { href: 'https://github.com/floppi77/con-verwaltung/blob/main/docs/EU-Datenbank.md', target: '_blank', rel: 'noopener', text: T('So geht es') })); // i18n-ok: Adresse
  function render() {
    if (!d) { if (!err) load(); return err ? el('div', { class: 'warn', role: 'alert', text: err }) : el('p', { class: 'help', text: T('Lädt …') }); }
    if (d.self) return own();
    const pay = paid(), now = d.days && (pay ? d.month : d.days[d.days.length - 1]);
    return el('div', { class: 'vw-sec' },
      d.example ? el('p', { class: 'note', text: T('Das sind Beispielwerte aus der Demo, keine echten Zahlen.') }) : null,
      d.error ? el('div', { class: 'warn', role: 'alert', text: d.error }) : null,
      now ? el('div', { class: 'card vw-sec' }, el('div', { class: 'vb-head' }, el('h3', { style: 'margin:0', text: pay ? T('Diesen Monat verbraucht') : T('Heute verbraucht') }), el('span', { class: 'badge vb-plan', text: pay ? 'Workers Paid' : T('Kostenloser Tarif') }), // i18n-ok: Name des Tarifs
        again.button('vb-new')), again.status(),
        d.planFrom === 'unknown' ? el('div', { class: 'warn', role: 'status', text: T('Der Tarif ließ sich nicht feststellen. Angezeigt werden deshalb die Grenzen des kostenlosen Tarifs. Vermutlich fehlt dem Schlüssel das Recht „Billing: Read“.') }) : null,
        help(pay ? tf('Im Tarif „Workers Paid“ sind pro Abrechnungsmonat diese Mengen enthalten. Ist eine aufgebraucht, läuft alles weiter, der Mehrverbrauch kostet extra. Gezählt wird seit {*}, der nächste Monat beginnt am {*}.', date(d.month.from), date(d.resetMs))
          : tf('Im kostenlosen Tarif erlaubt Cloudflare pro Tag nur diese Mengen. Sind Zeilen oder Aufrufe aufgebraucht, geht bis {*} Uhr nichts mehr. Dann beginnt die Zählung neu.', clock(d.resetMs))),
        d.planFrom === 'usage' ? help(T('Den Tarif hat die App am Verbrauch erkannt: Er liegt weit über dem, was kostenlos möglich ist. Als Zeitraum gilt der Kalendermonat.')) : null,
        ...METRICS.map(([id, label, note]) => bar(label, now[id], d.limits[id], num, note, pay)),
        help(T('Cloudflare zählt mit einigen Minuten Verzögerung, und für das ganze Konto zusammen.')),
        pay ? help(T('Weitere Posten wie Rechenzeit stehen nur bei Cloudflare. Maßgeblich ist die Rechnung dort.')) : null) : null,
      now ? week() : null,
      pay ? null : el('div', { class: 'card vw-sec' }, el('h3', { style: 'margin:0', text: T('Reicht das Tageslimit nicht?') }),
        help(T('Im Tarif „Workers Paid“ gelten diese Tagesgrenzen nicht. Er kostet bei Cloudflare mindestens 5 US-Dollar im Monat (Stand Dezember 2026), bei sehr hohem Verbrauch mehr. Buchen kann ihn, wer Zugang zum Cloudflare-Konto hat. Gegen kurze Überlastung bei großem Andrang hilft er nicht.')),
        el('div', { class: 'actions' }, el('a', { class: 'btn btn-soft', id: 'vb-plan', href: PLANS_URL, target: '_blank', rel: 'noopener', text: T('Tarif bei Cloudflare ansehen') }))),
      !d.configured && (d.owner || !d.example) ? connect() : null, // Demo: Besucher sehen Beispielwerte, der echte Haupt-Admin kann echte einrichten
      el('div', { class: 'card vw-sec' }, el('h3', { style: 'margin:0', text: T('Speicherplatz') }), bar(T('Größe der Datenbank'), d.size, d.sizeLimit, mb, T('Hier zählt alles zusammen: Cons, Anmeldungen, Pinnwand und Sicherungen, dazu die Dateien: Belege zu Ausgaben, Rechnungen als PDF und Raumpläne.')), place()),
      d.configured && d.owner ? el('div', { class: 'actions' }, el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: drop }, T('Schlüssel entfernen'))) : null);
  }
  return { id: 'verbrauch', ic: '📊', title: T('Verbrauch'), sub: window.CV_SELF ? T('Was die App heute verbraucht hat') : T('Wie viel bei Cloudflare schon verbraucht ist'), render, refresh: () => { again.reset(); d = null; err = ''; open = null; draft = null; } };
}
