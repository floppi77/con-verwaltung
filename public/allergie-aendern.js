// Fenster „Allergie-Angabe ändern“ (nur Admins): aus der Anmeldung, der Küche und der Ansicht ohne Namen. Zeigt beim Tippen, wie die Küche den Text einordnet.
import { groupAllergies, noAllergy } from './allergiegruppen.js';
import { kitchenKit } from './kueche-teile.js';
import { T, tf } from './verwaltung-i18n.js';
const { gName } = kitchenKit(() => ({}));

/** k: { el, api, popup, toast, help }; x: { name, text, ref: { kind: 'reg' | 'poll', id, poll } }; done läuft nach dem Speichern. */
export function changeAllergy({ el, api, popup, toast, help }, x, done) {
  const poll = x.ref.kind === 'poll', id = 'al-' + Math.random().toString(36).slice(2, 8);
  const t = el('textarea', { id, rows: 3, maxlength: poll ? 120 : 300, translate: 'no', autocomplete: 'off' }), seen = el('p', { class: 'help', role: 'status' }), err = el('div', { class: 'err', role: 'alert' });
  const draw = () => {
    const v = t.value.trim(), g = v && !noAllergy(v) ? groupAllergies([{ who: '1', text: v }]) : [];
    seen.replaceChildren(...(!v ? [] : g.length ? [T('Steht in der Küche unter: '), el('b', { text: g.map(gName).join(', ') })] : [T('Zählt als „keine Allergie“ und steht nicht in der Küche.')]));
  };
  t.value = x.text; t.addEventListener('input', draw); draw();
  const d = popup({ title: tf('Allergie-Angabe von {*} ändern', x.name), foot: w => {
    const save = el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
      err.textContent = ''; const text = t.value.trim();
      if (!text) { err.textContent = T('Bitte die Allergie-Angabe eingeben. Zum Entfernen gibt es „Löschen“.'); t.focus(); return; }
      if (text === x.text.trim()) return w.close();
      save.disabled = true;
      try { await api('orga/kueche/allergie', { ...x.ref, text, was: x.text }); w.close(); toast(T('Allergie-Angabe geändert.')); await done(); } catch (e) { err.textContent = e.message; } finally { save.disabled = false; }
    } }, T('Speichern'));
    return [el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => w.close() }, T('Abbrechen')), save];
  } },
  el('div', { class: 'f' }, el('label', { for: id, text: T('Allergie-Angabe') }), t, seen), err,
  help(poll ? T('Berichtige nur, was sicher falsch ist, und frag im Zweifel vorher nach. Die Person sieht den neuen Text auf der Pinnwand unter „Mein Essen“.') : T('Berichtige nur, was sicher falsch ist, und frag im Zweifel vorher nach. Die Person sieht den neuen Text in „Meine Anmeldung“.')));
  t.focus(); return d;
}
