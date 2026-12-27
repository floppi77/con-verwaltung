"""Gemeinsame Gestaltung der Anleitungen (druck/anleitung_*.py, druck/guide_*.py): Farben, Schriften, Kopf der ersten Seite.
Benötigt: reportlab, Pillow, Noto-Schriften (/usr/share/fonts/noto).
"""
import io
from pathlib import Path

from PIL import Image, ImageDraw
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas  # noqa: F401 – von den Anleitungen benutzt
from reportlab.platypus import Paragraph

ROOT = Path(__file__).resolve().parent.parent

# Farben wie in der App (heller Modus)
GREEN, GREEN_DARK, GREEN_SOFT = HexColor('#1e6b3c'), HexColor('#14482a'), HexColor('#e2efe5')
KICKER, SUBLINE = HexColor('#bfe3cc'), HexColor('#dcefe3')
TEXT, MUTED, BORDER, SURFACE2 = HexColor('#17231c'), HexColor('#5b6a60'), HexColor('#e2dacb'), HexColor('#f4f1ea')
GOLD, GOLD_SOFT = HexColor('#8a5d12'), HexColor('#f7ead0')

FONTS = Path('/usr/share/fonts/noto')
for name, file in [('Sans', 'NotoSans-Regular.ttf'), ('Sans-Medium', 'NotoSans-Medium.ttf'),
                   ('Sans-Bold', 'NotoSans-Bold.ttf'), ('Sans-Black', 'NotoSans-Black.ttf')]:
    pdfmetrics.registerFont(TTFont(name, str(FONTS / file)))
pdfmetrics.registerFontFamily('Sans', normal='Sans', bold='Sans-Bold', italic='Sans', boldItalic='Sans-Bold')

W, H = A4
M = 18 * mm  # Seitenrand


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


def logo_image(path):
    """Logo als rundes PNG auf Weiß."""
    img = Image.open(path).convert('RGBA')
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
