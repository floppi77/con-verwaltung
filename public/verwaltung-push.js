// Verwaltung › Meldungen: „Benachrichtigungen auf diesem Gerät“ für Orga und Admins (Push bei neuen Meldungen).
// Das Abo gehört zur Anmeldung an der Verwaltung: Abmelden oder ein gesperrter Orga-Link beendet es. Die Browser-Adresse teilt es sich mit der
// Pinnwand – deshalb hier nie sub.unsubscribe(), sonst wäre auch deren Benachrichtigung weg.
import { T, tf } from './verwaltung-i18n.js';

const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const bytes = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
/** Merker je Gerät: Admins gelten für alle Cons, ein Orga-Link nur für seine. */
const flagKey = (slug, admin) => admin ? 'cv.orgaPush' : 'cv.' + slug + '.orgaPush';
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* nur für diese Seite */ } } };

async function subscription(create) {
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready, old = await reg.pushManager.getSubscription();
  if (old || !create) return old;
  const { publicKey } = await fetch('/api/push/key').then(r => r.json());
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
}
/** Nach neuer Anmeldung (oder neuer Browser-Adresse) dieses Gerät still wieder eintragen, wenn es hier eingeschaltet war. */
export async function renewStaffPush({ api, SLUG, admin }) {
  try {
    if (!supported || store.get(flagKey(SLUG, admin)) !== '1' || Notification.permission !== 'granted') return;
    const sub = await subscription(true); await api('orga/push', { action: 'on', ...sub.toJSON() });
  } catch { /* beim nächsten Öffnen wieder */ }
}

export function pushCard({ el, api, toast, help, render, SLUG, admin }) {
  const key = flagKey(SLUG, admin()); let on = null, busy = false, asked = false;
  async function check() {
    try { const sub = Notification.permission === 'granted' ? await subscription(false) : null; on = !!sub && (await api('orga/push', { action: 'check', endpoint: sub.endpoint })).on; }
    catch { on = false; }
    render();
  }
  async function turn(want) {
    if (busy) return; busy = true;
    try {
      if (want) {
        const perm = await Notification.requestPermission(); // braucht den Tipp als Auslöser, deshalb zuerst
        if (perm !== 'granted') throw new Error(perm === 'denied' ? T('Benachrichtigungen sind blockiert. Erlaube sie in den Einstellungen des Browsers.') : T('Keine Benachrichtigungen.'));
        on = (await api('orga/push', { action: 'on', ...(await subscription(true)).toJSON() })).on; store.set(key, '1');
        toast(T('Eingeschaltet. Bei einer neuen Meldung bekommst du eine Nachricht auf dieses Gerät.'), 5000);
      } else {
        const sub = await subscription(false); if (sub) await api('orga/push', { action: 'off', endpoint: sub.endpoint });
        on = false; store.set(key, ''); toast(T('Ausgeschaltet.'));
      }
    } catch (e) { toast(tf('Benachrichtigungen gingen nicht: {*}', T(e.message)), 7000); }
    busy = false; render();
  }
  return () => {
    const why = !isSecureContext ? T('Benachrichtigungen gehen nur über eine sichere Adresse (https). Diese Seite ist gerade ohne geöffnet.')
      // Orga-Links öffnet iOS immer in Safari, nie in der App auf dem Home-Bildschirm – dort gäbe es aber nur dann Push
      : isIOS && !standalone() ? (admin() ? T('Auf dem iPhone geht das nur in der App auf dem Home-Bildschirm: Pinnwand in Safari öffnen, „Teilen“ und „Zum Home-Bildschirm“ wählen. In der App als Admin anmelden und wieder „Meldungen“ öffnen.')
        : T('Auf dem iPhone geht das mit einem Orga-Link leider nicht, nur als Admin. Nimm ein anderes Gerät oder bitte einen Admin, es bei sich einzuschalten.'))
      : !supported ? T('Dieser Browser kann keine Benachrichtigungen.') : Notification.permission === 'denied' ? T('Benachrichtigungen sind blockiert. Erlaube sie in den Einstellungen des Browsers.') : '';
    if (!why && !asked) { asked = true; check(); }
    const b = why ? null : el('button', { class: 'btn btn-sm ' + (on ? 'btn-ghost' : 'btn-primary'), type: 'button', id: 'rep-push', disabled: on === null ? true : null, onclick: () => turn(!on) }, on ? T('Ausschalten') : T('Einschalten'));
    return el('div', { class: 'card vw-sec', id: 'rep-push-card' },
      el('div', { class: 'card-h' }, el('h3', { text: T('Benachrichtigungen auf diesem Gerät') }), on ? el('span', { class: 'badge', text: T('Eingeschaltet') }) : null),
      help(admin() ? T('Kommt eine neue Meldung herein, bekommst du sofort eine Nachricht auf dieses Gerät, für alle Cons.') : T('Kommt eine neue Meldung herein, bekommst du sofort eine Nachricht auf dieses Gerät. Das gilt für diese Con und bis der Orga-Link gesperrt wird.')),
      why ? el('p', { class: 'note', text: why }) : el('div', { class: 'actions', style: 'justify-content:flex-start' }, b));
  };
}
