#!/usr/bin/env python3
"""Erzeugt zwei DIN-A4-PDFs für eine Con:
  druck/<slug>_Aushang.pdf        – für alle (QR-Code zur Pinnwand + Kurzanleitung + Hilfe)
  druck/<slug>_Orga-Hinweise.pdf  – nur für die Orga (Zugang, Einstellungen, häufige Fälle)

Name, Untertitel, Zeitraum und Logo kommen von der Pinnwand der Con selbst (öffentliche Daten).

Aufruf:
  python3 druck/build_pdfs.py https://<instanz>/c/<slug> [--kontakt "Anna, Ben oder Chris"]
                               [--logo bild.png] [--orga-link "https://<instanz>/c/<slug>?admin=…"]

--orga-link druckt den QR-Code eines Orga-Links (Verwaltung › Admin › Orga-Links) auf die Orga-Hinweise.
Das Blatt ist dann ein Schlüssel: nicht aushängen, nicht ins Repo legen (druck/*.pdf ist ausgeschlossen).
Benötigt: reportlab, Pillow, Noto-Schriften (/usr/share/fonts/noto).
"""
import argparse, io, json, re, sys, urllib.error, urllib.request
from datetime import date
from pathlib import Path

from PIL import Image, ImageDraw
from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'druck'

# Farben wie in der App (heller Modus)
GREEN, GREEN_DARK, GREEN_SOFT = HexColor('#1e6b3c'), HexColor('#14482a'), HexColor('#e2efe5')
INK, KICKER, SUBLINE, BASE = '#1a5c34', HexColor('#bfe3cc'), HexColor('#dcefe3'), '#1e6b3c'  # Farbschema der Con (siehe apply_theme)
TEXT, MUTED, BORDER, SURFACE2 = HexColor('#17231c'), HexColor('#5b6a60'), HexColor('#e2dacb'), HexColor('#f4f1ea')
GOLD, GOLD_SOFT, LIVE = HexColor('#8a5d12'), HexColor('#f7ead0'), HexColor('#b4380a')

FONTS = Path('/usr/share/fonts/noto')
for name, file in [('Sans', 'NotoSans-Regular.ttf'), ('Sans-Medium', 'NotoSans-Medium.ttf'),
                   ('Sans-Bold', 'NotoSans-Bold.ttf'), ('Sans-Black', 'NotoSans-Black.ttf')]:
    pdfmetrics.registerFont(TTFont(name, str(FONTS / file)))
pdfmetrics.registerFontFamily('Sans', normal='Sans', bold='Sans-Bold', italic='Sans', boldItalic='Sans-Bold')

W, H = A4
M = 18 * mm  # Seitenrand
WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']


def esc(s):
    return str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def style(size, font='Sans', color=TEXT, leading=None, **kw):
    return ParagraphStyle('s', fontName=font, fontSize=size, leading=leading or size * 1.32, textColor=color, **kw)


def para(c, text, x, y_top, width, st):
    """Zeichnet einen Absatz ab Oberkante y_top, liefert die neue Unterkante."""
    p = Paragraph(text, st)
    _, h = p.wrap(width, 10_000)
    p.drawOn(c, x, y_top - h)
    return y_top - h


def fit_font(text, font, size, width, min_size=14):
    while size > min_size and pdfmetrics.stringWidth(text, font, size) > width:
        size -= 0.5
    return size


# ---------------------------------------------------------------------------
# Daten der Con und Logo
# ---------------------------------------------------------------------------
def load_con(con_url):
    m = re.match(r'^(https?://[^/]+)/c/([a-z0-9-]+)/?$', con_url)
    if not m:
        sys.exit('Bitte die Adresse der Pinnwand angeben, z. B. https://…workers.dev/c/meine-con')
    origin, slug = m.groups()
    req = urllib.request.Request(f'{origin}/api/c/{slug}/board', headers={'user-agent': 'con-verwaltung-druck'})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            con = json.load(r)['con']
    except urllib.error.HTTPError as e:
        sys.exit('Die Con „%s“ gibt es nicht oder sie ist noch ein Entwurf (HTTP %d). Erst veröffentlichen, dann drucken.' % (slug, e.code))
    return origin, slug, con


def span(con):
    a, b = date.fromisoformat(con['firstDay']), date.fromisoformat(con['lastDay'])
    if a == b:
        return f'{WD[a.weekday()]}, {a.day}. {MON[a.month - 1]} {a.year}'
    left = f'{a.day}.' if a.month == b.month and a.year == b.year else f'{a.day}. {MON[a.month - 1]}' + ('' if a.year == b.year else f' {a.year}')
    return f'{WD[a.weekday()]}–{WD[b.weekday()]}, {left} – {b.day}. {MON[b.month - 1]} {b.year}'


def mix(a, b, t):
    """Farbe a zu Anteil t in Richtung b mischen (#rrggbb)."""
    x, y = [int(a[i:i + 2], 16) for i in (1, 3, 5)], [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return '#' + ''.join('%02x' % round(p + (q - p) * t) for p, q in zip(x, y))


def apply_theme(origin, slug):
    """Farbschema der Con übernehmen: dieselben Farben wie auf der Pinnwand (hell), vom Server berechnet."""
    global GREEN, GREEN_DARK, GREEN_SOFT, INK, KICKER, SUBLINE, BASE
    try:
        with urllib.request.urlopen(urllib.request.Request(f'{origin}/c/{slug}/theme.css', headers={'user-agent': 'con-verwaltung-druck'}), timeout=20) as r:
            css = r.read().decode()
    except Exception as e:
        print('Farbschema nicht ladbar (%s) – bleibe bei Grün.' % e)
        return
    m = re.search(r':root\{([^}]*)\}', css)
    if not m:
        return  # Grün: keine Überschreibung
    v = dict(re.findall(r'(--[\w-]+):(#[0-9a-fA-F]{6})', m.group(1)))
    BASE = v.get('--print') or v['--brand']  # Pastell: kräftigerer Ton, weil auf dem Kopf weiße Schrift steht
    GREEN, GREEN_SOFT, INK = HexColor(BASE), HexColor(v['--brand-soft']), v['--brand-ink']
    GREEN_DARK = HexColor(mix(BASE, '#000000', .32))
    KICKER, SUBLINE = HexColor(mix(BASE, '#ffffff', .72)), HexColor(mix(BASE, '#ffffff', .86))


def default_icon():
    """Standard-Symbol der Pinnwand (Karte mit drei Punkten) in der Farbe der Con."""
    s, img = 4, Image.new('RGBA', (2048, 2048), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, 2047, 2047), radius=112 * s, fill=BASE)
    d.rounded_rectangle((104 * s, 150 * s, 408 * s, 362 * s), radius=34 * s, fill='#fffdf9')
    for cx, cy in ((186, 226), (256, 256), (326, 286)):
        d.ellipse(((cx - 26) * s, (cy - 26) * s, (cx + 26) * s, (cy + 26) * s), fill=BASE)
    return img.resize((512, 512), Image.LANCZOS)


def logo_image(origin, con, path):
    """Logo als rundes PNG: --logo, sonst Logo der Con (Einstellungen), sonst das Standard-Symbol."""
    raw = None
    if path:
        raw = Path(path).read_bytes()
    elif con.get('logoUrl'):
        url = con['logoUrl'] if con['logoUrl'].startswith('http') else origin + con['logoUrl']
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'con-verwaltung-druck'}), timeout=20) as r:
                raw = r.read(5_000_000)
        except Exception as e:
            print('Logo der Con nicht ladbar (%s) – nehme das Standard-Symbol.' % e)
    try:
        img = Image.open(io.BytesIO(raw)) if raw else None
        img = img.convert('RGBA') if img else None
    except Exception:
        print('Logo ist kein Rasterbild (z. B. SVG) – nehme das Standard-Symbol. Mit --logo ein PNG angeben.')
        img = None
    if img is None:
        img = default_icon()
    size = 600
    out = Image.new('RGBA', (size, size), (255, 255, 255, 0))
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    out.paste(Image.new('RGBA', (size, size), (255, 255, 255, 255)), (0, 0), mask)
    inner = int(size * 0.84)
    img.thumbnail((inner, inner), Image.LANCZOS)
    out.alpha_composite(img, ((size - img.width) // 2, (size - img.height) // 2))
    buf = io.BytesIO(); out.save(buf, 'PNG'); buf.seek(0)
    return ImageReader(buf)


# ---------------------------------------------------------------------------
# Bausteine
# ---------------------------------------------------------------------------
def qr(c, url, x, y, size, level='M'):
    w = QrCodeWidget(url, barLevel=level)
    b = w.getBounds()
    d = Drawing(size, size, transform=[size / (b[2] - b[0]), 0, 0, size / (b[3] - b[1]), 0, 0])
    d.add(w)
    renderPDF.draw(d, c, x, y)


def rounded(c, x, y, w, h, r, fill=None, stroke=None, lw=1):
    c.saveState()
    if fill: c.setFillColor(fill)
    if stroke: c.setStrokeColor(stroke); c.setLineWidth(lw)
    c.roundRect(x, y, w, h, r, stroke=1 if stroke else 0, fill=1 if fill else 0)
    c.restoreState()


def header(c, logo, kicker, title, sub, band=None):
    band = band or GREEN
    bh = 44 * mm
    c.setFillColor(band); c.rect(0, H - bh, W, bh, stroke=0, fill=1)
    ls = 30 * mm
    c.drawImage(logo, M, H - bh + (bh - ls) / 2, ls, ls, mask='auto')
    tx = M + ls + 7 * mm; tw = W - M - tx
    c.setFillColor(KICKER); c.setFont('Sans-Bold', 9.5)
    c.drawString(tx, H - 15 * mm, kicker.upper())
    c.setFillColor(white); fs = fit_font(title, 'Sans-Black', 30, tw); c.setFont('Sans-Black', fs)
    c.drawString(tx, H - 27 * mm, title)
    c.setFillColor(SUBLINE); fs = fit_font(sub, 'Sans-Medium', 12, tw, 8); c.setFont('Sans-Medium', fs)
    c.drawString(tx, H - 35 * mm, sub)
    return H - bh


def footer(c, left, right=''):
    c.setStrokeColor(BORDER); c.setLineWidth(0.8); c.line(M, 17 * mm, W - M, 17 * mm)
    c.setFillColor(MUTED); c.setFont('Sans-Medium', 9.5)
    c.drawString(M, 11.5 * mm, left)
    if right:
        c.setFont('Sans', 8.5); c.setFillColor(HexColor('#86928a'))
        c.drawRightString(W - M, 11.5 * mm, right)


# ---------------------------------------------------------------------------
# Aushang für alle
# ---------------------------------------------------------------------------
def build_public(logo, con, url, slug, kontakt):
    path = OUT / f'{slug}_Aushang.pdf'
    c = canvas.Canvas(str(path), pagesize=A4)
    c.setTitle(f'{con["name"]} – Spieltisch-Pinnwand'); c.setAuthor(con['name'])
    y = header(c, logo, 'Spieltisch-Pinnwand', con['name'], con.get('subtitle') or span(con))

    # QR-Block (links) und Einladung (rechts, senkrecht mittig zum QR-Code)
    qs = 40 * mm; box = qs + 9 * mm
    top = y - 6 * mm
    rounded(c, M, top - box, box, box, 12, fill=white, stroke=BORDER, lw=1.2)
    qr(c, url, M + 4.5 * mm, top - box + 4.5 * mm, qs, 'M')
    rx = M + box + 9 * mm; rw = W - M - rx
    hst, ist = style(21, 'Sans-Black', TEXT, 25), style(10.8, 'Sans', MUTED, 15)
    htxt = 'Scannen. Partie wählen.<br/>Mitspielen.'
    zu = bool(con.get('boardClosed'))  # Pinnwand nur für Angemeldete (Konto) – sonst Name + PIN
    nick = con.get('nameMode') == 'nick'  # Namensregel der Con
    NAME = '<b>Nickname</b>' if nick else '<b>Vor- und Nachnamen</b>'
    itxt = (f'Alle Spieltische mit freien Plätzen, Räumen und Uhrzeiten – {esc(span(con))}. '
            'Mitspielen, selbst einen Tisch eröffnen, Spiele tauschen. '
            + ('<b>Ohne App</b> – mit deinem Zugang aus der Zahlungsbestätigung.' if zu else '<b>Ohne App, ohne Konto.</b>'))
    th = Paragraph(htxt, hst).wrap(rw, 1000)[1] + 3 * mm + Paragraph(itxt, ist).wrap(rw, 1000)[1]
    ust = style(8.6, 'Sans-Medium', GREEN, 11)
    utxt = esc(url.replace('https://', ''))
    th += 2 * mm + Paragraph(utxt, ust).wrap(rw, 1000)[1]
    yy = para(c, htxt, rx, top - (box - th) / 2, rw, hst)
    yy = para(c, itxt, rx, yy - 3 * mm, rw, ist)
    para(c, utxt, rx, yy - 2 * mm, rw, ust)
    y = top - box - 7.5 * mm

    # Schritte: Reihe 1 = die zwei Wege (hervorgehoben), danach Funktionen ohne Reihenfolge
    c.setFillColor(TEXT); c.setFont('Sans-Black', 14); c.drawString(M, y, 'So funktioniert’s')
    y -= 3.4 * mm
    steps = ([
        ('Anmelden', 'Den <b>Link in deiner Zugangs-Mail</b> antippen – fertig, ganz ohne Passwort. Abgelaufen? Trotzdem antippen, dann gibt es einen neuen.'),
        ('Mitspielen', 'Tisch antippen › <b>„Mitspielen“</b> – oder selbst <b>„Tisch eröffnen“</b> und Mitspieler aus der Liste wählen.'),
    ] if zu else [
        ('Mitspielen', '<b>„Mitspielen“</b> antippen, ' + NAME + ' und eine eigene <b>4-stellige PIN</b> eintragen. '
                       + ('Auf der Pinnwand steht nur dein Nickname.' if nick else 'Angezeigt wird z. B. „Anna Al.“.')),
        ('Tisch eröffnen', '<b>„Tisch eröffnen“</b>: Spiel, Tag, Uhrzeit, Dauer, Raum und Plätze. '
                           'Noch eine Runde? <b>„Neuer Tisch mit diesen Mitspielern“</b>.'),
    ]) + [
        ('Tisch voll?', '<b>„Auf die Warteliste“</b> – wird ein Platz frei, rückst du automatisch nach. '
                        'Mit <b>„Benachrichtigen“</b> meldet sich dein Handy.'),
        ('Absprechen', 'Am Tisch: <b>„Chat“</b> für Ersteller und Mitspieler. Noch nicht dabei? '
                       'Über die <b>Sprechblase</b> schreibst du dem Ersteller.'),
        ('Spiele &amp; Flohmarkt', 'Zeigen, welche Spiele du <b>mitbringst</b>; bei anderen <b>„Will ich spielen“</b> '
                                   'tippen. Spiele <b>verkaufen</b> oder kaufen.'),
        ('Infos &amp; Essen', '<b>„Infos“</b>: Mitteilungen, Essenszeiten, Gerichte mit Allergenen. <b>Essensabfrage</b> einmal beantworten (auch mit „Nein, danke“), ändern unter <b>„Mein Essen“</b>.'),
    ]
    gap = 5 * mm; cw = (W - 2 * M - gap) / 2; rg = 2.2 * mm
    bst, bw = style(9, 'Sans', TEXT, 11.5), cw - 12 * mm
    head_h, head_gap, pad = 6 * mm, 1.6 * mm, 2.8 * mm
    body_h = [Paragraph(b, bst).wrap(bw, 1000)[1] for _, b in steps]
    ch = max(body_h) + head_h + head_gap + 2 * pad
    or_y = None
    for i, (t, body) in enumerate(steps):
        col, row = i % 2, i // 2
        x = M + col * (cw + gap); yt = y - row * (ch + rg)
        rounded(c, x, yt - ch, cw, ch, 12, fill=GREEN_SOFT if row == 0 else SURFACE2)
        top_c = yt - (ch - (head_h + head_gap + body_h[i])) / 2
        mid = top_c - head_h / 2
        c.setFillColor(GREEN_DARK if row == 0 else GREEN); c.circle(x + 7.5 * mm, mid, 1.6 * mm, stroke=0, fill=1)
        c.setFillColor(TEXT); c.setFont('Sans-Bold', 11.5); c.drawString(x + 11 * mm, mid - 1.45 * mm, t.replace('&amp;', '&'))
        para(c, body, x + 6 * mm, top_c - head_h - head_gap, bw, bst)
        if i == 0: or_y = mid
    if not zu:  # „oder“ zwischen den beiden Wegen (Mitspielen / Tisch eröffnen)
        ow, oh = 11 * mm, 6 * mm; ox = M + cw + gap / 2
        rounded(c, ox - ow / 2, or_y - oh / 2, ow, oh, 10, fill=GOLD)
        c.setFillColor(white); c.setFont('Sans-Black', 9); c.drawCentredString(ox, or_y - 1.1 * mm, 'oder')
    y = y - 3 * (ch + rg) - 1 * mm

    # PIN – das Wichtigste für die Wiedererkennung. Mit Konten entfällt der Kasten: Der Aushang hängt auf der Con,
    # die Anmeldung (und die Zugangs-Mail) ist dann längst vorbei.
    if not zu:
        pst = style(9.4, 'Sans', TEXT, 12.4)
        ptitle = 'Deine PIN gut merken!'
        ptxt = ('Mit ' + ('Nickname' if nick else 'Vor- und Nachnamen') + ' und PIN erkennt dich die Pinnwand auf jedem Gerät wieder. <b>Tipp:</b> Zum Home-Bildschirm '
                'hinzufügen – dann ist sie mit einem Tipp da. Eine <b>E-Mail</b> (optional) hilft, wenn du die PIN vergisst.')
        pw = W - 2 * M - 12 * mm
        ph = 10.5 * mm + Paragraph(ptxt, pst).wrap(pw, 1000)[1] + 3 * mm
        rounded(c, M, y - ph, W - 2 * M, ph, 12, fill=GOLD_SOFT)
        c.setFillColor(GOLD); c.setFont('Sans-Black', 12); c.drawString(M + 6 * mm, y - 7.5 * mm, ptitle)
        para(c, ptxt, M + 6 * mm, y - 10 * mm, pw, pst)
        y -= ph + 6 * mm

    # Hilfe: Problem → Lösung
    c.setFillColor(TEXT); c.setFont('Sans-Black', 14); c.drawString(M, y, 'Hilfe, es klappt nicht')
    y -= 3.5 * mm
    helps = ([
        ('Link nicht zur Hand?', 'Unten auf der Pinnwand <b>„Anmelden &amp; Benachrichtigungen“</b>: E-Mail-Adresse eintragen, <b>„Anmelde-Link per Mail schicken“</b>.'),
        ('Neues Handy?', 'Auch dort den <b>Link aus der Zugangs-Mail</b> öffnen. Älter als 14 Tage? Trotzdem antippen, dann gibt es einen neuen.'),
    ] if zu else [
        ('Erkennt mich nicht mehr?', 'Unten <b>„Anmelden &amp; Benachrichtigungen“</b>: ' + NAME + ' und deine <b>PIN</b> eingeben.'),
        ('„Name ist schon vergeben“', 'Bist du das? Dann <b>PIN</b> eingeben. Sonst ' + ('einen anderen Nickname wählen.' if nick else 'die Orga fragen.')),
        ('PIN vergessen?', 'Mit E-Mail: <b>„PIN vergessen?“</b> antippen. Sonst gibt dir die Orga eine neue.'),
    ]) + [
        ('Keine Benachrichtigung?', 'Unten <b>„Anmelden &amp; Benachrichtigungen“</b> › <b>Test senden</b>. iPhone: erst <b>Teilen › „Zum Home-Bildschirm“</b>.'),
        ('Seite bleibt leer?', 'Im <b>WhatsApp-Browser</b>: Menü › <b>„Im Browser öffnen“</b>. Sonst Internet prüfen.'),
    ]
    st, tw = style(9.1, 'Sans', TEXT, 11.8), W - 2 * M - 8 * mm
    for i, (t, body) in enumerate(helps):
        pp = Paragraph('<font color="' + INK + '"><b>' + t + '</b></font>  ' + body, st); _, h = pp.wrap(tw, 1000)
        rh = h + 3.4 * mm
        if i % 2 == 0: rounded(c, M, y - rh, W - 2 * M, rh, 8, fill=GREEN_SOFT)
        pp.drawOn(c, M + 4 * mm, y - (rh + h) / 2)
        y -= rh
    if y < 20 * mm:
        sys.exit('Aushang läuft in die Fußzeile (%.0f mm)' % (y / mm))

    footer(c, f'Fragen oder Probleme? Sprich {kontakt} an.' if kontakt else 'Fragen oder Probleme? Sprich die Orga an.')
    c.showPage(); c.save()
    print('Aushang: unten %.1f mm' % (y / mm))
    return path


# ---------------------------------------------------------------------------
# Orga-Hinweise
# ---------------------------------------------------------------------------
def build_orga(logo, con, url, slug, orga_url):
    path = OUT / f'{slug}_Orga-Hinweise.pdf'
    c = canvas.Canvas(str(path), pagesize=A4)
    c.setTitle(f'{con["name"]} – Orga-Hinweise' + (' (vertraulich)' if orga_url else '')); c.setAuthor(con['name'])
    BOTTOM = 22 * mm
    page = [1]

    def finish_page():
        footer(c, ('Vertraulich – nur für die Orga der ' if orga_url else 'Für die Orga der ') + con['name'] + '.')
        c.setFillColor(MUTED); c.setFont('Sans-Medium', 9.5); c.drawRightString(W - M, 11.5 * mm, 'Seite %d' % page[0])

    def new_page():
        finish_page(); c.showPage(); page[0] += 1
        bh = 16 * mm
        c.setFillColor(GREEN_DARK); c.rect(0, H - bh, W, bh, stroke=0, fill=1)
        c.setFillColor(white); c.setFont('Sans-Black', 14); c.drawString(M, H - bh + 5.6 * mm, 'Orga-Hinweise')
        c.setFont('Sans-Medium', 10); c.setFillColor(KICKER); c.drawRightString(W - M, H - bh + 5.8 * mm, con['name'] + ' · Orga')
        return H - bh - 8 * mm

    def need(y, h):
        return new_page() if y - h < BOTTOM else y

    def heading(y, text, h_next=24 * mm):
        y = need(y, 8 * mm + h_next)
        c.setFillColor(TEXT); c.setFont('Sans-Black', 13); c.drawString(M, y, text)
        return y - 3 * mm

    def bullets(y, items, size=9.1):
        st = style(size, 'Sans', TEXT, size * 1.32)
        for t in items:
            _, h = Paragraph(t, st).wrap(W - 2 * M - 6 * mm, 1000)
            y = need(y, h + 2 * mm)
            c.setFillColor(GREEN); c.circle(M + 2 * mm, y - 3.9 * mm, 1.3 * mm, stroke=0, fill=1)
            y = para(c, t, M + 5.5 * mm, y - 1.3 * mm, W - 2 * M - 6 * mm, st) - 0.4 * mm
        return y - 5.5 * mm

    def table(y, rows, lw=50 * mm):
        st, lst = style(8.9, 'Sans', TEXT, 11.5), style(9.1, 'Sans-Bold', TEXT, 11.5)
        for i, (t, body) in enumerate(rows):
            p = Paragraph(body, st); _, h = p.wrap(W - 2 * M - lw - 5 * mm, 1000)
            lp = Paragraph(t, lst); _, lh = lp.wrap(lw - 7 * mm, 1000)
            rh = max(h, lh) + 3.1 * mm
            y = need(y, rh)
            if i % 2 == 0: rounded(c, M, y - rh, W - 2 * M, rh, 8, fill=SURFACE2)
            lp.drawOn(c, M + 4 * mm, y - 1.8 * mm - lh)
            p.drawOn(c, M + lw, y - 1.8 * mm - h)
            y -= rh
        return y - 6 * mm

    # ---------- Kopf und Zugang ----------
    y = header(c, logo, 'Spieltisch-Pinnwand · Orga', 'Orga-Hinweise', con['name'] + ' · ' + span(con), band=GREEN_DARK)
    if orga_url:
        sh = 9 * mm
        c.setFillColor(LIVE); c.rect(0, y - sh, W, sh, stroke=0, fill=1)
        c.setFillColor(white); c.setFont('Sans-Black', 10.5)
        c.drawCentredString(W / 2, y - sh + 3.1 * mm, 'NUR FÜR DIE ORGA  ·  NICHT AUSHÄNGEN  ·  ENTHÄLT EINEN ORGA-ZUGANG')
        y -= sh + 6 * mm
        qs = 33 * mm
        rounded(c, M, y - qs - 10 * mm, qs + 10 * mm, qs + 10 * mm, 12, fill=white, stroke=LIVE, lw=1.6)
        qr(c, orga_url, M + 5 * mm, y - qs - 5 * mm, qs, 'M')
        rx = M + qs + 17 * mm; rw = W - M - rx
        yy = para(c, 'Orga-Modus einschalten', rx, y, rw, style(15, 'Sans-Black'))
        yy = para(c, 'QR-Code mit dem eigenen Handy scannen. Oben erscheint die Leiste <b>„Orga“</b> mit '
                     '<b>Verwaltung</b>, <b>Anmeldungen</b> und <b>Pinnwand</b>. Der Modus bleibt auf diesem Gerät, bis du <b>„Beenden“</b> tippst.',
                  rx, yy - 2.5 * mm, rw, style(9.6, 'Sans', TEXT, 12.9))
        yy = para(c, '<b>Der QR-Code ist ein Schlüssel:</b> nicht fotografieren lassen, nicht teilen, Blatt nicht liegen lassen. '
                     'Weitergegeben oder Gerät verloren: Der Admin sperrt den Link unter <b>Admin › Orga-Links</b>.',
                  rx, yy - 2.5 * mm, rw, style(9.1, 'Sans', LIVE, 12.2))
        y = min(y - qs - 16 * mm, yy - 6 * mm)
    else:
        y -= 8 * mm

    y = heading(y, 'Zugang')
    y = table(y, [
        ('Admin', 'Ganz unten auf der Pinnwand <b>„Admin-Anmeldung“</b> mit Benutzername und Passwort. Dann in der Leiste oben '
                  '<b>Verwaltung</b>: die Verwaltungsseite. Links sechs Gruppen – antippen klappt sie auf. <b>Cons</b> und <b>Einstellungen</b> in der Leiste gelten für alle Cons.'),
        ('Teilnehmende', 'Mit <b>Konto</b>: Der Link in der Zugangs-Mail meldet direkt an (kommt automatisch, sobald <b>bezahlt</b>). '
                         'Ohne Anmeldung: <b>Person anlegen</b> mit PIN.'),
        ('Helfer (Orga-Link)', '<b>Admin › Orga-Links › Orga-Link erstellen</b> (mit Bezeichnung, z. B. „Anna“). '
                               'Wer den Link öffnet, ist auf diesem Gerät im Orga-Modus – ohne Passwort. Sperren geht jederzeit.'),
        ('Wichtig', 'Orga-Links und Admin-Passwörter nie in Gruppen-Chats posten. Zum Teilen der Pinnwand nur '
                    'die normale Adresse oder den <b>„Teilen“</b>-Knopf benutzen.'),
    ])

    y = heading(y, 'Was die „Verwaltung“ kann')
    y = table(y, [
        ('Con', '<b>Zeitraum</b> (Beginn/Ende), '
                '<b>Name &amp; Aussehen</b> (Farbschema, Logo, Favicon), <b>Module</b>.'),
        ('Anmeldung einrichten', 'Offen von–bis, Plätze und Warteliste, Texte (Info, Datenschutz, Zahlung), Zimmerarten, '
                                 'Verpflegung und Preise.'),
        ('Teilnehmende', '<b>Anmeldungen</b> (Zusage und Warteliste vergeben die Admins; du pflegst bezahlt, <b>Helfer</b>, Mail; Allergie markiert), Zimmerplan (automatisch zuordnen – nach Geschlecht, möglichst nach Rauchen), '
                         '<b>Ankunft</b> (abhaken, mit Zimmer; wer fehlt, steht oben), Export &amp; Druck, '
                         '<b>Rundmail</b> und <b>Einladungen</b> (auch als Helfer) mit Textbausteinen ({Vorname}, {Con-Datum} …).'),
        ('Essen', '<b>Essensplan</b> (Zeiten, Gerichte), <b>Essensabfragen</b> (Tage, Mahlzeiten, Schluss, CSV), <b>Küche</b> (mit Allergien), '
                  '<b>Kochen &amp; Einkaufen</b> (Selbstversorger) und <b>Rezeptsammlung</b> (Vorlagen mit Allergenen).'),
        ('Pinnwand', '<b>Spielräume &amp; Tische</b> (<b>„Tische eröffnen ab“</b>, <b>Mitspielen nur während der Con</b>, Räume, Tischliste), <b>Schnellauswahl</b> (Quiz, Clocktower, Fillergames, Werwölfe, eigene), <b>Personen &amp; PINs</b> (wer darf auf die Pinnwand, '
                     '<b>Person anlegen</b>, neue PIN), <b>Mitteilungen</b> an alle (mit Push), '
                     'Aushang &amp; Orga-Hinweise, <b>Spiele &amp; Flohmarkt</b> (prüfen, entfernen; '
                     'je Spiel: wie oft mitgebracht, wie viele es spielen wollen).'),
        ('Admin', 'Nur für Admins: Orga-Links (Helfer-Zugänge erstellen und sperren); <b>Ausgaben</b> mit Gewinn- und Verlustrechnung; Daten nach der Con; Protokoll; <b>Bug melden / Wunsch</b>. '
                  'Für alle Cons unter Startseite › <b>Einstellungen</b>: Admin-Zugang (Passwort, Zwei-Faktor), <b>Admins</b>, <b>Teilnehmer-Konten</b>, <b>Gewinn &amp; Verlust</b>, E-Mail-Versand.'),
    ], lw=52 * mm)

    y = heading(y, 'Am Tisch (im Orga-Modus)')
    y = bullets(y, [
        'Jeden Tisch <b>bearbeiten</b> (Zeit, Dauer, Raum, Plätze, Hinweise), Anmeldung <b>schließen/öffnen</b>, Tisch <b>löschen</b>. Bei neuer Zeit, neuem Ort oder Absage bekommen alle am Tisch Bescheid.',
        'Mitspieler <b>eintragen</b> (auch vor Con-Beginn) und <b>entfernen</b> – die Warteliste rückt automatisch nach; '
        'wer Benachrichtigungen an hat, bekommt eine Nachricht. Beim Tippen grenzt sich die Liste der Personen ein; '
        'ist die Pinnwand nur für Angemeldete, geht nur jemand aus der Liste.',
        '<b>Kneipenquiz</b> und <b>Blood on the Clocktower</b>: <b>Mit-Leitung</b> eintragen (belegt keinen Platz). '
        'Kneipenquiz: <b>Gruppen auslosen</b>.',
        'Alle Orga-Änderungen stehen im Verlauf des Tisches als <b>„von Orga“</b>.',
    ])

    y = heading(y, 'Häufige Fälle')
    y = table(y, [
        ('Wichtige Ansage an alle', 'Pinnwand › <b>Mitteilungen</b> › Mitteilung veröffentlichen. Alle sehen einen Hinweis, '
                                    'bis sie sie geöffnet haben; wer Benachrichtigungen an hat, bekommt sie aufs Handy.'),
        ('Pinnwand-Zugang', 'Kommt per Mail, sobald <b>bezahlt</b>, an Begleitpersonen mit eigener E-Mail-Adresse direkt. Nochmal: Teilnehmende › Anmeldungen › <b>„Zugang erneut schicken“</b>. '
                            'Neuer Anmelde-Link: selbst auf der Pinnwand oder Einstellungen › Teilnehmer-Konten.'),
        ('Bereich gesucht?', '<b>„Springe zu …“</b> oben im Menü findet jeden Bereich.'),
        ('PIN vergessen', 'Mit hinterlegter E-Mail geht es selbst über <b>„PIN vergessen?“</b>. Sonst: Pinnwand › Personen &amp; PINs › '
                          '<b>Neue PIN</b>, persönlich sagen.'),
        ('Person ohne Handy', 'Am Tisch <b>Zahnrad › „Mitspieler verwalten“</b>, aus der Liste wählen und eintragen. Nicht angemeldet (z. B. Helfer): '
                              'erst <b>Pinnwand › Personen &amp; PINs › Person anlegen</b>.'),
        ('Zwei Personen, ein Handy', 'Mit Konto: nacheinander die Anmelde-Links beider Personen öffnen. Ohne Konto: am Tisch <b>„…“ › „Weitere Person“</b> '
                                     'mit eigenem Namen und PIN.'),
        ('Namen', 'Alle geben <b>Vor- und Nachnamen</b> ein, angezeigt wird „Anna Al.“ (bei Gleichstand „Anna Alb.“). '
                  'Oder <b>nur Nicknamen</b>: Pinnwand › Personen &amp; PINs. Ändern: dort je Person.'),
        ('Spaß- oder Doppeleintrag', 'Personen &amp; PINs › <b>Person löschen</b>. Eröffnete Tische bleiben – bei Bedarf einzeln löschen.'),
        ('Mitspielen vor Con-Beginn', 'Geht erst ab Beginn, wenn „Mitspielen nur während der Con“ an ist (Pinnwand › Spielräume &amp; Tische) (Karten zeigen „Anmeldung ab …“). '
                                      'Die Orga kann immer eintragen.'),
        ('Ankunft', 'Teilnehmende › <b>Ankunft</b>: Namen antippen = angekommen, daneben das Zimmer. Auf Papier: Export &amp; Druck › Teilnehmerliste.'),
        ('Helfer (kostenlos)', 'Anmeldungen › <b>„Helfer, ohne Kosten“</b> je Person anhaken – oder gleich so einladen (Einladungen › Von Hand).'),
        ('Essen und Allergien', 'Essen › <b>Küche</b>: Zahlen je Tag und Mahlzeit, darüber alle <b>Allergien</b> mit Namen – zum Drucken. '
                                'Selbstversorger: Essen › <b>Kochen &amp; Einkaufen</b> – Rezept „Aus der Rezeptsammlung“ wählen, die App rechnet es auf die Mitessenden hoch; Kochplan mit Allergenen und Zubereitung drucken.'),
    ])

    y = heading(y, 'Gut zu wissen')
    y = bullets(y, [
        'Status der Con (Startseite, Admin): <b>Entwurf</b> sehen nur Admin und Orga, <b>aktiv</b> alle; <b>eine Woche nach dem Ende</b> archiviert – dann nur noch der Admin. '
        'Für die nächste Con: <b>neue Con aus Vorlage</b> (übernimmt Räume, Untertitel, Logo) – Löschen nur mit Eingabe der Kurz-Adresse.',
        'Partien bleiben bis <b>1 Std. nach ihrem geplanten Ende</b> auf der Pinnwand, danach im <b>Archiv</b>.',
        'Alle Zeiten gelten in der Zeitzone der Con (Sommer-/Winterzeit automatisch), egal wie das Handy eingestellt ist.',
        'Die Pinnwand aktualisiert sich live – kein Neuladen nötig.',
        '<b>„Will ich spielen“</b> bei mitgebrachten Spielen: nur wer bestätigt angemeldet ist und bezahlt hat (ohne Anmeldung: alle). '
        'Sichtbar ist nur die Anzahl, keine Namen.',
        '<b>Konten</b> gelten über die Con hinaus, bis die Person oder der Admin sie löscht – „Daten nach der Con“ lässt sie stehen.',
        'Die Daten liegen im Cloudflare-Konto des Veranstalters (EU-Datenbank).',
    ], size=9.0)

    finish_page(); c.showPage(); c.save()
    print('Orga: %d Seiten, unten %.1f mm' % (page[0], y / mm))
    return path


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description='Aushang und Orga-Hinweise als PDF')
    ap.add_argument('url', help='Adresse der Pinnwand, z. B. https://…workers.dev/c/meine-con')
    ap.add_argument('--kontakt', default='', help='Namen der Orga für die Fußzeile des Aushangs')
    ap.add_argument('--logo', default='', help='Logo als PNG/JPG/WebP (sonst Logo der Con oder Standard-Symbol)')
    ap.add_argument('--orga-link', default='', help='Orga-Link (…?admin=…) als QR-Code auf die Orga-Hinweise')
    a = ap.parse_args()
    a.url = a.url.rstrip('/')
    origin, slug, con = load_con(a.url)
    if a.orga_link and not a.orga_link.startswith(a.url + '?admin='):
        sys.exit('--orga-link muss zu dieser Con gehören (' + a.url + '?admin=…).')
    OUT.mkdir(exist_ok=True)
    apply_theme(origin, slug)
    logo = logo_image(origin, con, a.logo)
    print(build_public(logo, con, a.url, slug, a.kontakt))
    print(build_orga(logo, con, a.url, slug, a.orga_link))
