// Einheitliche Linien-Symbole (24 × 24, Strichfarbe = Textfarbe) für Verwaltung und Einstellungen – statt Emojis, die je Gerät anders aussehen.
// Die Bereiche nennen ihr Symbol weiter als Emoji (ic: '📝'); ico() macht daraus das passende Linien-Symbol. Unbekanntes bleibt, wie es ist.
const P = {
  kompass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5Z"/>',
  formular: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
  text: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  bett: '<path d="M3 19V6M3 16h18M21 19v-6a3 3 0 0 0-3-3h-8v6"/><circle cx="6.8" cy="11.6" r="1.8"/>',
  essen: '<path d="M7 3v18M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M17 21v-7M17 14c-2 0-3-2-3-5s1.5-6 3-6Z"/>',
  personen: '<circle cx="9" cy="8" r="3.3"/><path d="M3 20v-1.5a4.5 4.5 0 0 1 4.5-4.5h3a4.5 4.5 0 0 1 4.5 4.5V20M16 5a3.3 3.3 0 0 1 0 6M21 20v-1.5a4.5 4.5 0 0 0-3-4.2"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-1.5A4.5 4.5 0 0 1 9.5 14h5a4.5 4.5 0 0 1 4.5 4.5V20"/>',
  schluessel: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l3 3M13.5 9.5l2 2"/>',
  koffer: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M9 8V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v3M9 12v4M15 12v4"/>',
  drucker: '<path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7" rx="1"/>',
  brief: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  senden: '<path d="M21 3 3 10.5l7 3 3 7Z"/><path d="m10 13.5 4-4"/>',
  kalender: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.6-2.2-.5-1.6.6-2.8 2.2-2.8H18a3 3 0 0 0 3-3C21 7 17 3 12 3Z"/><path d="M7.5 12h.01M10 7.5h.01M15 8h.01"/>',
  topf: '<path d="M5 10h14v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3ZM3 12h2M19 12h2M9 7c0-1.5 1.5-1.5 1.5-3M13.5 7c0-1.5 1.5-1.5 1.5-3"/>',
  haube: '<path d="M7 20h10v-6a4 4 0 0 0 1.5-7.7 4 4 0 0 0-6.5-2 4 4 0 0 0-6.5 2A4 4 0 0 0 7 14ZM7 17h10"/>',
  buch: '<path d="M12 6c-2-1.5-4.5-2-8-2v14c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4c-3.5 0-6 .5-8 2ZM12 6v14"/>',
  tuer: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18M14 12h.01"/>',
  blitz: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6Z"/>',
  megafon: '<path d="M3 10v4h3l7 5V5L6 10H3ZM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  liste: '<path d="m4 6 1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2M11 6h9M11 12h9M11 18h9"/>',
  kette: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>',
  besen: '<path d="M19 3 12 11M8 10l6 5-2 6H4c2-2 1.5-7 4-11ZM8 21l1-3"/>',
  rolle: '<path d="M7 4h11a2 2 0 0 1 2 2v2h-4M16 8V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2h8v2a2 2 0 0 0 2 2M7 16V6a2 2 0 0 0-3 0v1h3M10 9h3M10 12.5h3"/>',
  beleg: '<path d="M5 3v18l2.5-1.5L10 21l2-1.5L14 21l2.5-1.5L19 21V3l-2.5 1.5L14 3l-2 1.5L10 3 7.5 4.5ZM9 9h6M9 13h6"/>',
  baustein: '<path d="M10 4.5a1.8 1.8 0 0 1 3.6 0V6H18v4.4h1.5a1.8 1.8 0 0 1 0 3.6H18V19h-4.4v-1.2a1.8 1.8 0 0 0-3.6 0V19H5v-5h1.2a1.8 1.8 0 0 0 0-3.6H5V6h5Z"/>',
  zurueck: '<path d="M4 9h10a6 6 0 0 1 0 12h-3M8 5 4 9l4 4"/>',
  verlauf: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4M12 8v4.5l3 1.5"/>',
  schild: '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6Z"/>',
  zahnrad: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/>',
  haus: '<path d="m3 11 9-8 9 8M5.5 9.5V20h13V9.5M10 20v-6h4v6"/>',
  kaefer: '<rect x="8" y="8" width="8" height="12" rx="4"/><path d="M9.5 8a2.5 2.5 0 0 1 5 0M12 12v8M4 13h4M16 13h4M5 7l3 2.5M19 7l-3 2.5M5 20l3-2.5M19 20l-3-2.5"/>',
  neuladen: '<path d="M20 11a8 8 0 0 0-14.3-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.3 4L20 15M20 20v-5h-5"/>',
  kiste: '<path d="m3 8 9-5 9 5v8l-9 5-9-5Z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  pin: '<path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="10" r="2.5"/>',
  flagge: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  etikett: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9Z"/><path d="M7.5 7.5h.01"/>',
  archiv: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
  waage: '<path d="M12 4v16M8 20h8M5 7h14M5 7l-3 7h6ZM19 7l-3 7h6ZM2 14a3 3 0 0 0 6 0M16 14a3 3 0 0 0 6 0"/>',
  globus: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3.5 6 3.5 9s-.5 6-3.5 9c-3-3-3.5-6-3.5-9S9 6 12 3Z"/>',
  diagramm: '<path d="M3 20h18M6 20v-7M11 20V5M16 20v-9M21 20v-4"/>',
  amt: '<path d="M3 9.5 12 4l9 5.5ZM5 20h14M4 17h16M6.5 10v7M10.2 10v7M13.8 10v7M17.5 10v7"/>',
  ausweis: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="11" r="2"/><path d="M5.5 16a3 3 0 0 1 6 0M14.5 10H18M14.5 14H18"/>',
  stift: '<path d="M4 20h4L19 9l-4-4L4 16ZM13.5 6.5l4 4"/>',
  muell: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', kreuz: '<path d="M18 6 6 18M6 6l12 12"/>', haken: '<path d="m5 12 5 5 9-10"/>',
  griff: '<path stroke-width="3" d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>', menue: '<path d="M4 7h16M4 12h16M4 17h16"/>', mehr: '<path stroke-width="3" d="M5 12h.01M12 12h.01M19 12h.01"/>', pfeil: '<path d="M15 5 8 12l7 7"/>', auge: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  schloss: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', blase: '<path d="M4 5h16v11H10l-4 4v-4H4Z"/>', stern: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8Z"/>',
  birne: '<path d="M9 18h6M10 21h4M8.5 15a6 6 0 1 1 7 0c-.6.5-1 1.2-1 2h-5c0-.8-.4-1.5-1-2Z"/>',
  stapel: '<path d="m12 3 9 5-9 5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  diskette: '<path d="M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
  achtung: '<path d="M12 4 2.5 20h19ZM12 10v4M12 17.2v.01"/>', uhr: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', geld: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5v.01M17.5 14.5v.01"/>',
};
const EMOJI = { '🧭': 'kompass', '📝': 'formular', '📄': 'text', '🛏️': 'bett', '🍽️': 'essen', '👥': 'personen', '🗝️': 'schluessel', '🧳': 'koffer', '🖨️': 'drucker', '✉️': 'brief', '📨': 'senden', '🗓️': 'kalender', '📅': 'kalender', '🎨': 'palette',
  '🍳': 'topf', '🧑‍🍳': 'haube', '📖': 'buch', '🚪': 'tuer', '⚡': 'blitz', '🙋': 'person', '👤': 'person', '📣': 'megafon', '🥗': 'liste', '🔗': 'kette', '🧹': 'besen', '📜': 'rolle', '🧾': 'beleg', '🧩': 'baustein', '↩️': 'verlauf', '🛡️': 'schild', '⚙️': 'zahnrad',
  '🏠': 'haus', '🐞': 'kaefer', '📦': 'kiste', '🔄': 'neuladen', '📌': 'pin', '🏷️': 'etikett', '🚩': 'flagge', '🗄️': 'archiv', '⚖️': 'waage', '🌐': 'globus', '📊': 'diagramm', '🏛️': 'amt', '🔑': 'schluessel', '🪪': 'ausweis', '✏️': 'stift',
  '💬': 'blase', '🌟': 'stern', '🤝': 'personen', '💶': 'geld', '🔒': 'schloss', '💡': 'birne', '⚠️': 'achtung', '🚨': 'achtung', '💾': 'diskette', '🗂️': 'stapel' };
/** Symbol als SVG (rein dekorativ, für Vorleser versteckt). name: Name aus P oder das bisherige Emoji. */
export function ico(name, cls) {
  const d = P[name] || P[EMOJI[name]];
  if (!d) { const s = document.createElement('span'); s.setAttribute('aria-hidden', 'true'); s.textContent = name; return s; }
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true'); s.innerHTML = d;
  return s;
}
/** Text mit führendem Emoji („✉️ Mail schreiben“) als [Symbol, ' Mail schreiben'] – für Knöpfe und Überschriften. */
export function mitIco(text) {
  const t = String(text), key = Object.keys(EMOJI).find(k => t.startsWith(k));
  return key ? [ico(key), ' ' + t.slice(key.length).trim()] : [t];
}
