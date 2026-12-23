// Auswahl der Zeitzone einer Con (Neue Con, Einrichtung, Con › Ort & Zeitraum). Alle Uhrzeiten der Con gelten in ihrer Zeitzone,
// egal wo das Handy oder der Computer gerade steht. Namen und Zeitunterschied kommen vom Browser, in der Sprache der Seite.
const T = s => (window.CV && window.CV.T ? window.CV.T(s) : s);
const loc = () => (window.CV && window.CV.locale) || 'de-DE';
const COMMON = ['Europe/Berlin', 'Europe/London', 'Europe/Lisbon', 'Europe/Athens', 'Europe/Istanbul', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Sao_Paulo', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland']; // i18n-ok: Kennungen
const REGIONS = [['Europe', 'Europa'], ['America', 'Amerika'], ['Africa', 'Afrika'], ['Asia', 'Asien'], ['Australia', 'Australien'], ['Pacific', 'Pazifik'], ['Atlantic', 'Atlantik'], ['Indian', 'Indischer Ozean']]; // i18n-ok: wird unten übersetzt
const city = z => z.split('/').slice(1).join(', ').replace(/_/g, ' ') || z;
const part = (z, style) => { try { return new Intl.DateTimeFormat(loc(), { timeZone: z, timeZoneName: style }).formatToParts(new Date()).find(p => p.type === 'timeZoneName')?.value || ''; } catch { return ''; } };
/** „Berlin · Mitteleuropäische Zeit“ */
export const zoneName = z => [city(z), part(z, 'longGeneric')].filter(Boolean).join(' · ');
/** Zeitzone dieses Geräts (Vorschlag für die allererste Con). */
export const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin'; } catch { return 'Europe/Berlin'; } };
/** Auswahlfeld; value: jetzige Zeitzone, onchange(zone). */
export function zoneSelect(value, onchange, attrs = {}) {
  const s = document.createElement('select'); for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
  s.setAttribute('translate', 'no');
  const opt = (box, z, text) => box.append(new Option(text, z)), group = label => { const g = document.createElement('optgroup'); g.label = label; s.append(g); return g; };
  const first = COMMON.includes(value) ? COMMON : [value, ...COMMON], g0 = group(T('Häufig'));
  first.forEach(z => opt(g0, z, zoneName(z)));
  let all = []; try { all = Intl.supportedValuesOf('timeZone'); } catch { /* ältere Browser: die häufigen genügen */ }
  for (const [id, name] of REGIONS) { const list = all.filter(z => z.startsWith(id + '/') && !first.includes(z)); if (list.length) { const g = group(T(name)); list.forEach(z => opt(g, z, city(z))); } }
  s.value = value; s.addEventListener('change', () => onchange && onchange(s.value));
  return s;
}
