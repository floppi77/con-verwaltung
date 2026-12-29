/**
 * Kleiner PDF-Schreiber ohne Bibliothek (Rechnungen): Seiten, Text in Helvetica (fest eingebaute PDF-Schrift, WinAnsi/cp1252),
 * Linien und Flächen. Läuft in Millisekunden im Worker (Free-Plan: 10 ms CPU) und liefert die Bytes mit richtigen Offsets.
 * Zeichen außerhalb von cp1252 werden ersetzt (ł → l, č → c …), damit Namen nicht kaputtgehen.
 * Koordinaten: Punkte (1/72 Zoll), y von oben (Grundlinie des Textes).
 */
export interface PageSize { w: number; h: number }
export const A4: PageSize = { w: 595.28, h: 841.89 };
export const LETTER: PageSize = { w: 612, h: 792 };

/* Zeichenbreiten (1/1000 em) von Helvetica und Helvetica-Bold für cp1252 Zeichen 32–255 (aus den Adobe-Standardmetriken). */
const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];

const CP1252: Record<number, number> = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89,
  0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
const SPACES = /[  -​  　]/;
const EXTRA: Record<string, string> = { ł: 'l', Ł: 'L', ø: 'o', Ø: 'O', đ: 'd', Đ: 'D', ħ: 'h', ı: 'i', ß: 'ß', æ: 'æ', Æ: 'Æ', þ: 'th', Þ: 'Th', ŋ: 'n', '−': '-', '‐': '-', '‑': '-', '‒': '-', '\t': ' ' };
/** Ein Zeichen → Byte in cp1252 (Ersatz: ohne Akzent, sonst „?“). */
function byteOf(ch: string): number {
  const c = ch.codePointAt(0)!;
  if (c === 0x20 || c === 0xA0) return c === 0xA0 ? 0x20 : 0x20;
  if (c > 0x20 && c < 0x7F) return c;
  if (c >= 0xA1 && c <= 0xFF) return c;
  if (CP1252[c] !== undefined) return CP1252[c];
  if (SPACES.test(ch)) return 0x20;
  const x = EXTRA[ch];
  if (x !== undefined) return byteOf(x[0]);
  const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (base !== ch && base) { const b = byteOf(base[0]); if (b !== 0x3F) return b; }
  return 0x3F;
}
// Emojis, ihre Zusatzzeichen und unsichtbare Steuerzeichen (z. B. U+200B aus kopierten Texten) fallen weg, statt als „?“ dazustehen
const PICTURE = /^[\p{Cf}\p{Extended_Pictographic}\u200D\uFE0E\uFE0F\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}\u20E3]$/u;
const bytesOf = (s: string): number[] => { const out: number[] = []; for (const ch of s) { if (ch === '\n' || ch === '\r') continue; const b = byteOf(ch); if (b !== 0x3F || ch === '?' || !PICTURE.test(ch)) out.push(b); } return out; };
/** Was von einem Text ohne Emojis übrig bleibt: So steht er im PDF. */
export const withoutPictures = (s: string): string => [...s].filter(ch => !PICTURE.test(ch) || byteOf(ch) !== 0x3F).join('').trim();
/** Bleibt im PDF etwas Sichtbares stehen? Pflichtangaben nur aus Emojis, Leer- oder unsichtbaren Zeichen gelten als leer. */
export const shows = (s: string | null | undefined): boolean => /[^\p{C}\p{Z}\p{M}\s\u115F\u1160\u17B4\u17B5\u2800\u3164\uFFA0]/u.test(withoutPictures(s ?? ''));
/** Zeichen, die das PDF nicht darstellen kann (chinesisch, kyrillisch, griechisch …) und die dort als „?“ stünden. */
export const unprintable = (s: string): string[] => [...new Set([...s].filter(ch => ch !== '?' && !/\s/.test(ch) && byteOf(ch) === 0x3F && !PICTURE.test(ch)))];
const hex = (b: number[]) => '<' + b.map(x => x.toString(16).padStart(2, '0')).join('') + '>';
const num = (n: number) => (Math.round(n * 100) / 100).toString();

/** Breite eines Textes in Punkten. */
export function textWidth(s: string, size: number, bold = false): number {
  const t = bold ? W_BOLD : W_REG; let w = 0;
  for (const b of bytesOf(s)) w += b >= 32 ? t[b - 32] : 0;
  return w * size / 1000;
}
/** Text auf eine Breite umbrechen (Leerzeichen, harte Umbrüche „\n“; überlange Wörter werden getrennt). */
export function wrap(s: string, width: number, size: number, bold = false): string[] {
  const out: string[] = [];
  for (const para of String(s).replace(/\r\n?/g, '\n').split('\n')) {
    let line = '';
    for (const word of para.split(/ +/).filter(Boolean)) {
      let w = word;
      while (textWidth(w, size, bold) > width) { // einzelnes Wort länger als die Zeile
        let n = w.length; while (n > 1 && textWidth(w.slice(0, n), size, bold) > width) n--;
        if (line) { out.push(line); line = ''; }
        out.push(w.slice(0, n)); w = w.slice(n);
      }
      const t = line ? line + ' ' + w : w;
      if (line && textWidth(t, size, bold) > width) { out.push(line); line = w; } else line = t;
    }
    out.push(line);
  }
  return out;
}

export interface TextOpts { size?: number; bold?: boolean; align?: 'left' | 'right' | 'center'; gray?: number }
export class Page {
  ops: string[] = [];
  constructor(public size: PageSize) {}
  /** Text mit Grundlinie bei y (von oben); align right/center: x ist rechte Kante bzw. Mitte. */
  text(x: number, y: number, s: string, o: TextOpts = {}): void {
    const size = o.size ?? 10, bold = !!o.bold, w = textWidth(s, size, bold);
    const px = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
    const g = o.gray ?? 0;
    this.ops.push(`${num(g)} g BT /${bold ? 'F2' : 'F1'} ${num(size)} Tf ${num(px)} ${num(this.size.h - y)} Td ${hex(bytesOf(s))} Tj ET`);
  }
  line(x1: number, y1: number, x2: number, y2: number, width = 0.5, gray = 0): void {
    this.ops.push(`${num(gray)} G ${num(width)} w ${num(x1)} ${num(this.size.h - y1)} m ${num(x2)} ${num(this.size.h - y2)} l S`);
  }
  /** Gefülltes Rechteck (obere linke Ecke x, y). */
  rect(x: number, y: number, w: number, h: number, gray = 0.94): void {
    this.ops.push(`${num(gray)} g ${num(x)} ${num(this.size.h - y - h)} ${num(w)} ${num(h)} re f`);
  }
}
const pdfText = (s: string) => '<FEFF' + [...s].map(ch => { const c = ch.codePointAt(0)!; if (c > 0xFFFF) { const h = 0xD800 + ((c - 0x10000) >> 10), l = 0xDC00 + ((c - 0x10000) & 0x3FF); return h.toString(16).padStart(4, '0') + l.toString(16).padStart(4, '0'); } return c.toString(16).padStart(4, '0'); }).join('') + '>';

export interface SigMeta { name: string; reason: string; time: Date }
const SIG_BYTES = 8192; // Platz für die Signatur (CMS mit Zertifikat ≈ 1,2 KB)
const pdfDate = (d: Date) => 'D:' + d.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z';

export class Pdf {
  pages: Page[] = [];
  constructor(public size: PageSize, public info: { title?: string; author?: string; subject?: string } = {}) {}
  addPage(size = this.size): Page { const p = new Page(size); this.pages.push(p); return p; }
  /** Fertige Datei (PDF 1.4, ohne Kompression – Rechnungen sind klein). */
  build(): Uint8Array { return this.assemble().bytes; }
  /**
   * Mit digitaler Signatur (PDF-Signatur „adbe.pkcs7.detached“): `sign` bekommt die zu signierenden Bytes (alles außer dem
   * Signaturfeld) und liefert die CMS-Signatur (DER). Jede spätere Änderung an der Datei – z. B. an der Kontoverbindung –
   * macht die Signatur im PDF-Programm ungültig.
   */
  async buildSigned(sign: (data: Uint8Array) => Promise<Uint8Array>, meta: SigMeta): Promise<Uint8Array> {
    const { bytes, range } = this.assemble(meta);
    const [c0, c1] = range!;
    const signed = new Uint8Array(c0 + (bytes.length - c1));
    signed.set(bytes.subarray(0, c0), 0); signed.set(bytes.subarray(c1), c0);
    const cms = await sign(signed);
    if (cms.length > SIG_BYTES) throw new Error('Signatur zu groß');
    const hexSig = [...cms].map(b => b.toString(16).padStart(2, '0')).join('').padEnd(SIG_BYTES * 2, '0');
    const enc = new TextEncoder(), hexBytes = enc.encode(hexSig);
    bytes.set(hexBytes, c0 + 1); // zwischen < und >
    return bytes;
  }
  private assemble(sig?: SigMeta): { bytes: Uint8Array; range?: [number, number] } {
    const enc = new TextEncoder(), chunks: Uint8Array[] = [], offsets: number[] = [];
    let len = 0;
    const push = (s: string) => { const b = enc.encode(s); chunks.push(b); len += b.length; };
    const obj = (n: number, body: string) => { offsets[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };
    const N = this.pages.length, first = 5; // 1 Katalog, 2 Seiten, 3/4 Schriften, danach je Seite: Seite + Inhalt, am Ende Info (+ Signaturfeld, Signatur)
    const infoN = first + 2 * N, fieldN = infoN + 1, sigN = infoN + 2;
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R' + (sig ? ` /AcroForm << /Fields [${fieldN} 0 R] /SigFlags 3 >>` : '') + ' >>');
    obj(2, `<< /Type /Pages /Count ${N} /Kids [${this.pages.map((_, i) => `${first + 2 * i} 0 R`).join(' ')}] >>`);
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    this.pages.forEach((p, i) => {
      const content = p.ops.join('\n');
      obj(first + 2 * i, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.size.w)} ${num(p.size.h)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >>${sig && i === 0 ? ` /Annots [${fieldN} 0 R]` : ''} /Contents ${first + 2 * i + 1} 0 R >>`);
      obj(first + 2 * i + 1, `<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`);
    });
    const i = this.info;
    obj(infoN, `<< /Producer (Con-Verwaltung) ${i.title ? '/Title ' + pdfText(i.title) : ''} ${i.author ? '/Author ' + pdfText(i.author) : ''} ${i.subject ? '/Subject ' + pdfText(i.subject) : ''} >>`);
    let total = infoN + 1, markPos = -1;
    if (sig) {
      obj(fieldN, `<< /Type /Annot /Subtype /Widget /FT /Sig /T (Signature1) /Rect [0 0 0 0] /F 132 /P ${first} 0 R /V ${sigN} 0 R >>`);
      offsets[sigN] = len;
      push(`${sigN} 0 obj\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 0000000000 0000000000 0000000000] /Contents `);
      markPos = len; // hier beginnt „<“
      push('<' + '0'.repeat(SIG_BYTES * 2) + '>');
      push(` /M (${pdfDate(sig.time)}) /Name ${pdfText(sig.name)} /Reason ${pdfText(sig.reason)} >>\nendobj\n`);
      total = sigN + 1;
    }
    const xref = len;
    push(`xref\n0 ${total}\n0000000000 65535 f \n` + offsets.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join(''));
    push(`trailer\n<< /Size ${total} /Root 1 0 R /Info ${infoN} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len); let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.length; }
    if (!sig) return { bytes: out };
    const c0 = markPos, c1 = markPos + 1 + SIG_BYTES * 2 + 1; // Bereich vor „<“ und nach „>“; die Hex-Zeichen dazwischen bleiben ungeschützt
    const br = `[0 ${String(c0).padStart(10, '0')} ${String(c1).padStart(10, '0')} ${String(len - c1).padStart(10, '0')}]`;
    const brAt = new TextDecoder('latin1').decode(out.subarray(0, markPos)).lastIndexOf('/ByteRange [') + '/ByteRange '.length;
    out.set(enc.encode(br), brAt);
    return { bytes: out, range: [c0, c1] };
  }
}
