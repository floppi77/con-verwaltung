// Belegkopie vorbereiten: Fotos so weit verkleinern, dass sie in die Datenbank passen, PDFs unverändert lassen. Alles im Browser, ohne DOM der Seite.
// Ausschnitt und Drehung wählt man vorher in zuschnitt.js.
import { T } from './verwaltung-i18n.js';

/** Grenze des Servers (src/module/ausgaben/ausgaben.ts): Eine Tabellenzeile der Datenbank fasst höchstens 2 MB, der Beleg liegt darin als Text und wird um ein Drittel länger. */
export const RECEIPT_MAX = 1048576;
/** Fünf Millionen Bildpunkte: Auch ein langer Kassenbon bleibt lesbar, weil nicht die längste Seite begrenzt wird. */
const PIXELS = 5e6;
const starts = async (file, ...bytes) => { const h = new Uint8Array(await file.slice(0, bytes.length).arrayBuffer()); return bytes.every((b, i) => h[i] === b); };
const ends = async (file, ...bytes) => { const t = new Uint8Array(await file.slice(-bytes.length).arrayBuffer()); return bytes.every((b, i) => t[i] === b); };
const load = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(T('Dieses Bild kann der Browser nicht öffnen. Bitte als JPEG oder PNG speichern.'))); i.src = url; });

/** Gewählte Datei → { file, from } (from: ursprüngliche Größe, wenn verkleinert). crop: Ergebnis von cropDialog. Wirft eine Meldung für Menschen. */
export async function receiptFile(file, crop) {
  if (!file.size) throw new Error(T('Die Datei ist leer.'));
  if (await starts(file, 0x25, 0x50, 0x44, 0x46)) { // %PDF
    if (file.size > RECEIPT_MAX) throw new Error(T('Das PDF ist größer als 1 MiB. Bitte kleiner speichern oder den Beleg fotografieren.'));
    return { file };
  }
  const cut = crop && !crop.whole ? crop : null;
  if (!cut && file.size <= RECEIPT_MAX && (await starts(file, 0xff, 0xd8, 0xff) && await ends(file, 0xff, 0xd9) || await starts(file, 0x89, 0x50, 0x4e, 0x47))) return { file }; // klein genug: Original behalten. Manche Handys hängen hinter das JPEG eigene Daten, die der Server ablehnt – solche Fotos neu speichern
  const url = cut ? '' : URL.createObjectURL(file);
  try {
    const img = cut ? null : await load(url), w = cut ? cut.width : img.naturalWidth, h = cut ? cut.height : img.naturalHeight, c = document.createElement('canvas'), x = c.getContext('2d');
    for (let scale = Math.min(1, Math.sqrt(PIXELS / (w * h))); scale > .1; scale *= .75) {
      if (cut) cut.draw(c, scale);
      else { c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale)); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); }
      for (const q of [.85, .7, .55]) {
        const b = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
        if (b && b.size && b.size <= RECEIPT_MAX) return { file: new File([b], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' }), from: b.size < file.size ? file.size : 0 };
      }
    }
    throw new Error(T('Das Foto lässt sich nicht klein genug speichern. Bitte noch einmal aufnehmen.'));
  } finally { if (url) URL.revokeObjectURL(url); }
}
