#!/usr/bin/env python3
"""Erzeugt docs/Anleitung-Veranstalter.pdf: Schritt-für-Schritt-Anleitung für befreundete Con-Veranstalter,
die eine eigene Con-Verwaltung betreiben wollen (Konten, Deploy-Knopf, Einrichtung, Bilder, Updates).

Aufruf (im Projektordner):  python3 druck/anleitung_veranstalter.py
Das PDF enthält keine Geheimnisse und wird eingecheckt, damit es auf GitHub abrufbar ist.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_pdfs import (A4, BORDER, GOLD, GOLD_SOFT, GREEN, GREEN_DARK, GREEN_SOFT, H, M, MUTED, ROOT, SURFACE2, TEXT, W,  # noqa: E402
                        HexColor, Paragraph, canvas, header, logo_image, mm, para, rounded, style, white)
from anleitung_teile import Bilder, leiste, updates  # noqa: E402
from rechte import PLAY, ROLES, rights  # noqa: E402

REPO = 'https://github.com/floppi77/con-verwaltung'
VERSION = __import__('json').loads((ROOT / 'package.json').read_text())['version']  # Stand, mit dem das PDF erzeugt wurde
DEPLOY = 'https://deploy.workers.cloudflare.com/?url=' + REPO
OUT = ROOT / 'docs' / 'Anleitung-Veranstalter.pdf'


def link(url, text=None):
    return f'<a href="{url}" color="#1a5c34"><u>{text or url.replace("https://", "")}</u></a>'


def build():
    c = canvas.Canvas(str(OUT), pagesize=A4)
    c.setTitle('Con-Verwaltung: Anleitung für Veranstalter'); c.setAuthor('Con-Verwaltung'); c.setSubject('Version ' + VERSION)
    BOTTOM = 22 * mm
    page = [1]
    logo = logo_image(ROOT / 'public' / 'logo-512.png')  # Logo der Con-Verwaltung

    def finish_page():
        c.setStrokeColor(BORDER); c.setLineWidth(0.8); c.line(M, 17 * mm, W - M, 17 * mm)
        c.setFillColor(MUTED); c.setFont('Sans-Medium', 9)
        c.drawString(M, 11.5 * mm, 'Con-Verwaltung ' + VERSION + ' · Anleitung für Veranstalter · ' + REPO.replace('https://', ''))
        c.drawRightString(W - M, 11.5 * mm, 'Seite %d' % page[0])

    def new_page():
        finish_page(); c.showPage(); page[0] += 1
        bh = 16 * mm
        c.setFillColor(GREEN_DARK); c.rect(0, H - bh, W, bh, stroke=0, fill=1)
        c.setFillColor(white); c.setFont('Sans-Black', 14); c.drawString(M, H - bh + 5.6 * mm, 'Eigene Con-Verwaltung einrichten')
        c.setFont('Sans-Medium', 10); c.setFillColor(HexColor('#bfe3cc')); c.drawRightString(W - M, H - bh + 5.8 * mm, 'Anleitung für Veranstalter')
        return H - bh - 9 * mm

    def need(y, h):
        return new_page() if y - h < BOTTOM else y

    def heading(y, text, h_next=30 * mm):
        y = need(y - 4 * mm, 9 * mm + h_next)
        c.setFillColor(TEXT); c.setFont('Sans-Black', 14); c.drawString(M, y, text)
        return y - 3.5 * mm

    def text(y, t, size=9.6, color=TEXT):
        st = style(size, 'Sans', color, size * 1.36)
        _, h = Paragraph(t, st).wrap(W - 2 * M, 1000)
        y = need(y, h)
        return para(c, t, M, y, W - 2 * M, st) - 3 * mm

    def bullets(y, items, size=9.3):
        st = style(size, 'Sans', TEXT, size * 1.34)
        for t in items:
            _, h = Paragraph(t, st).wrap(W - 2 * M - 6 * mm, 1000)
            y = need(y, h + 2 * mm)
            c.setFillColor(GREEN); c.circle(M + 2 * mm, y - 3.9 * mm, 1.3 * mm, stroke=0, fill=1)
            y = para(c, t, M + 5.5 * mm, y - 1.3 * mm, W - 2 * M - 6 * mm, st) - 0.6 * mm
        return y - 5 * mm

    def table(y, rows, lw=46 * mm):
        st, lst = style(9, 'Sans', TEXT, 11.9), style(9.2, 'Sans-Bold', TEXT, 11.9)
        for i, (t, body) in enumerate(rows):
            p = Paragraph(body, st); _, h = p.wrap(W - 2 * M - lw - 5 * mm, 1000)
            lp = Paragraph(t, lst); _, lh = lp.wrap(lw - 7 * mm, 1000)
            rh = max(h, lh) + 3.4 * mm
            y = need(y, rh)
            if i % 2 == 0: rounded(c, M, y - rh, W - 2 * M, rh, 8, fill=SURFACE2)
            lp.drawOn(c, M + 4 * mm, y - 1.9 * mm - lh)
            p.drawOn(c, M + lw, y - 1.9 * mm - h)
            y -= rh
        return y - 6 * mm

    def box(y, title, body, fill=GOLD_SOFT, color=GOLD):
        st = style(9.3, 'Sans', TEXT, 12.6); bw = W - 2 * M - 12 * mm
        _, h = Paragraph(body, st).wrap(bw, 1000)
        bh = h + 13 * mm
        y = need(y, bh)
        rounded(c, M, y - bh, W - 2 * M, bh, 12, fill=fill)
        c.setFillColor(color); c.setFont('Sans-Black', 11.5); c.drawString(M + 6 * mm, y - 7.2 * mm, title)
        para(c, body, M + 6 * mm, y - 9.8 * mm, bw, st)
        return y - bh - 7 * mm

    def step(y, n, title, body):
        st = style(9.4, 'Sans', TEXT, 12.8); bx = M + 13 * mm; bw = W - M - bx - 4 * mm
        _, h = Paragraph(body, st).wrap(bw, 1000)
        bh = h + 12.5 * mm
        y = need(y, bh)
        rounded(c, M, y - bh, W - 2 * M, bh, 12, fill=GREEN_SOFT)
        c.setFillColor(GREEN_DARK); c.circle(M + 6.8 * mm, y - 6.6 * mm, 3.6 * mm, stroke=0, fill=1)
        c.setFillColor(white); c.setFont('Sans-Black', 11); c.drawCentredString(M + 6.8 * mm, y - 7.9 * mm, str(n))
        c.setFillColor(TEXT); c.setFont('Sans-Bold', 12); c.drawString(bx, y - 8 * mm, title)
        para(c, body, bx, y - 10.3 * mm, bw, st)
        return y - bh - 3 * mm

    B = Bilder(c, need, 'de')

    # ---------- Seite 1 ----------
    y = header(c, logo, 'Anleitung für Veranstalter', 'Eigene Con-Verwaltung einrichten', 'Verwaltung für Brettspiel-Cons · kostenlos auf Cloudflare')
    y -= 8 * mm
    y = text(y, 'Mit der Con-Verwaltung bekommt deine Con eine <b>Anmeldung</b> (mit Zimmern, Verpflegung, Kosten und Warteliste) und eine '
                'eigene <b>Spieltisch-Pinnwand</b>: Tische eröffnen, mitspielen, Regelerklärer finden, Warteliste mit Benachrichtigung, Tisch-Chat, Mitteilungen '
                'und Programm der Orga, „Mein Plan“ mit Kalender-Abo, Essen, mitgebrachte Spiele und Wunschspiele, Flohmarkt. Wer bezahlt hat, bekommt ein <b>Konto</b> für die Pinnwand, das auch '
                'für künftige Cons gilt. Du betreibst sie '
                '<b>selbst</b>, in deinem eigenen Cloudflare-Konto. Die Daten gehören dir, und du kannst beliebig viele Cons anlegen. '
                'Programmieren musst du nicht. Rechne mit etwa <b>30 Minuten</b>.', 10)
    y = text(y, 'Projekt und aktuelle Fassung dieser Anleitung: ' + link(REPO), 9.6)

    y = heading(y, 'Was du brauchst')
    y = table(y, [
        ('Cloudflare-Konto', 'Kostenlos, ohne Kreditkarte: ' + link('https://dash.cloudflare.com/sign-up') + '. '
                             'Danach die <b>E-Mail-Adresse bestätigen</b>, sonst lässt sich nichts veröffentlichen.'),
        ('GitHub-Konto', 'Kostenlos: ' + link('https://github.com/signup') + '. Cloudflare legt dort deine eigene Kopie des Projekts an; '
                         'darüber laufen auch deine Bilder (siehe „Bilder“).'),
        ('Einrichtungscode', 'Ein selbst ausgedachtes Wort mit <b>mindestens 12 Zeichen</b>, z. B. aus einem Passwort-Generator. '
                             'Damit legst du das Admin-Passwort fest und setzt es neu, falls du es vergisst. '
                             '<b>Dauerhaft sicher aufbewahren</b> (z. B. im Passwort-Manager): Er ist dein Notfall-Schlüssel.'),
        ('Logo (empfohlen)', 'Quadratisches Bild, PNG oder JPG, mindestens 512 × 512 Pixel. Details unten bei „Bilder“.'),
        ('Favicon (optional)', 'Kleines quadratisches Symbol für den Browser-Tab, PNG, 192 × 192 Pixel.'),
        ('E-Mail-Postfach (empfohlen)', 'Für Anmeldebestätigungen, <b>Pinnwand-Zugänge</b>, Rundmails, Einladungen, „Passwort/PIN vergessen“: '
                                        'ein Postfach (z. B. GMX, WEB.DE, Gmail, Proton Mail), ein Versanddienst (Brevo, Mailjet, Mailgun) oder ein Google-Konto. Ohne E-Mail geht vieles nur per Link zum Weitergeben.'),
    ])
    y -= 2 * mm
    y = box(y, 'Kosten und Lizenz',
            'Mit dem kostenlosen Tarif von Cloudflare empfehlen wir bis zu etwa 120 Teilnehmende, für größere Cons den bezahlten Tarif ab 5 US-Dollar im Monat. Wie viel ihr verbraucht, hängt davon ab, wie oft die Pinnwand benutzt wird. '
            '<b>PolyForm Noncommercial 1.0.0</b> erlaubt nichtkommerzielle Nutzung kostenlos. Auch Vereine brauchen für gewinnorientierte Cons '
            'eine <b>kommerzielle Lizenz</b>, sofern PolyForm ihre Nutzung nicht ausdrücklich erlaubt. Kontakt: con@jpfa.eu.')

    # ---------- Schritte ----------
    y = heading(y, 'Schritt für Schritt')
    y = step(y, 1, 'Konten anlegen',
             'Cloudflare- und GitHub-Konto anlegen (Links oben) und bei Cloudflare die Bestätigungs-Mail anklicken.')
    y = step(y, 2, 'Deine Adresse bei Cloudflare festlegen',
             'Im Cloudflare-Dashboard links <b>Compute › Workers &amp; Pages</b> öffnen: ' + link('https://dash.cloudflare.com/?to=/:account/workers-and-pages') + '. '
             'Fragt Cloudflare nach einer <b>Subdomain für workers.dev</b>, einen kurzen Namen wählen, z. B. den deines Vereins. '
             'Er steht später öffentlich in der Adresse: <b>con-verwaltung.&lt;subdomain&gt;.workers.dev</b>. Fragt Cloudflare nicht, '
             'vergibt es beim ersten Veröffentlichen einen Zufallsnamen; ändern lässt er sich auf derselben Seite bei '
             '<b>„Your subdomain“ › „Change“</b>. Das am besten sofort tun, bevor jemand die Pinnwand auf dem Handy speichert.')
    y = step(y, 3, 'Datenbank in der EU anlegen (empfohlen)',
             'In der Datenbank stehen Namen, Adressen und Allergien eurer Gäste. Ob sie fest in der EU bleibt, lässt sich <b>nur beim Anlegen</b> wählen, nicht nachträglich. '
             'Deshalb jetzt, <b>vor</b> dem Deploy-Knopf: Bei Cloudflare ' + link('https://dash.cloudflare.com/?to=/:account/workers/d1', 'D1 SQL database') + ' öffnen und auf <b>„Create Database“</b> klicken. '
             'Name: <b>con-verwaltung</b>. Bei <b>„Data location“</b> die Auswahl <b>„Specify jurisdiction“</b> nehmen, dann die EU <b>(„European Union“)</b> und <b>„Create“</b>. '
             'Schon installiert? Auch dann geht es, am einfachsten ganz am Anfang: ' + link(REPO + '/blob/main/docs/EU-Datenbank.md', 'docs/EU-Datenbank.md') + '.')
    y = step(y, 4, 'Deploy-Knopf drücken',
             'Auf der Projektseite ' + link(REPO) + ' auf <b>„Deploy to Cloudflare“</b> klicken (direkt: ' + link(DEPLOY, 'Deploy-Link') + '). '
             'Cloudflare fragt nach deinem GitHub-Konto und legt dort eine eigene Kopie an, außerdem Datenbank und Live-Verbindung. '
             'Die vorgeschlagenen Namen (<b>con-verwaltung</b>) übernehmen. Hast du die Datenbank in Schritt 3 selbst angelegt, nimm diese vorhandene statt einer neuen. Beim Feld <b>SETUP_CODE</b> deinen Einrichtungscode eintragen. '
             'Dann veröffentlichen lassen. Das dauert ein paar Minuten. Am Ende zeigt Cloudflare die Adresse deiner Instanz.')
    y = step(y, 5, 'Einrichten in drei Schritten',
             'Die Adresse <b>https://con-verwaltung.&lt;subdomain&gt;.workers.dev</b> öffnen. Die Startseite führt dich durch: '
             'Unter <b>1 · Zugang</b> gibst du Einrichtungscode und Name deiner Seite an, unter <b>2 · Admin-Zugang</b> deinen Benutzernamen und ein Passwort mit mindestens 10 Zeichen, '
             'unter <b>3 · Erste Con</b> Name, Kürzel für die Adresse (z. B. <b>sommertreffen-2027</b>), Zeitraum mit Beginn und Ende. '
             'Danach bist du der <b>Haupt-Admin</b> und angemeldet. Auf der Startseite gleich <b>„Updates vorbereiten“</b> erledigen: '
             'GitHub-Adresse eintragen, <b>„Update-Funktion einrichten“</b>, auf GitHub <b>„Commit changes“</b>. Das machst du einmal, es dauert eine Minute.')
    y = B.breit(y - 2 * mm, 'einrichten', 'So beginnt die Einrichtung: Einrichtungscode und Name eurer Seite, danach dein Admin-Zugang.', 78 * mm)
    y = B.breit(y, 'assistent', 'Danach führt der Einrichtungsassistent durch Standort der Datenbank, Land, Sprache, Farben und mehr. Jeder Schritt lässt sich überspringen und später nachholen.', 84 * mm)
    y = step(y, 6, 'Admin-Zugang absichern',
             'Die Pinnwand der Con liegt unter <b>…/c/&lt;kürzel&gt;</b>. Dort ganz unten <b>„Admin-Anmeldung“</b>, danach oben '
             '<b>„Verwaltung“</b>. Das öffnet die <b>Verwaltungsseite</b>. Oben steht der <b>Überblick</b> („Zu erledigen“, wichtigste Zahlen), links sechs Gruppen: <b>Con</b>, <b>Anmeldung einrichten</b>, '
             '<b>Teilnehmende</b>, <b>Essen</b>, <b>Pinnwand</b> und <b>Admin</b>; ein Klick klappt eine Gruppe auf (am Handy als Liste). Was für alle Cons gilt, steht auf der Startseite unter <b>„Einstellungen“</b>: Dort unter '
             '<b>Zugang &amp; Konten › Dein Admin-Zugang</b> die <b>Zwei-Faktor-Anmeldung</b> mit einer Authenticator-App einschalten (wird auch gleich nach der Einrichtung angeboten) '
             'und den <b>Wiederherstellungscode</b> ausdrucken. Mehr Admins? Unter <b>Einstellungen › Zugang &amp; Konten › Admins</b> einladen: Jede Person bekommt einen '
             'Einladungslink und legt ihr eigenes Passwort fest. Unter <b>Einstellungen › Auftritt › Sprache</b> stellst du Deutsch oder Englisch für alle ein.')
    y = step(y, 7, 'E-Mail-Versand einrichten',
             'Auf der Startseite (als Admin) <b>Einstellungen › System › E-Mail-Versand</b> den Versandweg wählen: <b>eigenes Postfach</b> (GMX, WEB.DE, T-Online, Gmail, Posteo, Proton Mail …), '
             '<b>Brevo</b>, <b>Mailjet</b>, <b>Mailgun</b> oder <b>Google-Konto</b>. Die Seite zeigt passend eine Anleitung mit Links, schlägt die Tagesgrenze vor; '
             'erst eine <b>Testmail</b> schicken, dann speichern.')
    y = B.breit(y - 2 * mm, 'mail', 'E-Mail-Versand: Versandweg wählen, die Anleitung dazu erscheint darunter.', 88 * mm)
    y = step(y, 8, 'Con einrichten',
             'In der Verwaltung unter <b>Con</b>: <b>Module</b> (was die Con nutzt, z. B. nur Pinnwand, nur Anmeldung oder kostenlos ohne Preise; Standard: alles), <b>Ort &amp; Zeitraum</b> (auch die Zeitzone, falls die Con im Ausland stattfindet), <b>Name &amp; Aussehen</b> (Farbschema mit Vorschau in Hell und Dunkel, auch drei eigene Farben; Logo, Favicon); unter <b>Essen</b> den <b>Essensplan</b> (Mahlzeiten zu einer Uhrzeit oder mit Beginn und Ende; bei Selbstversorgern: je Mahlzeit kochen / bestellen / jeder für sich; Einkaufslisten unter Kochen &amp; Einkaufen, 20 Rezeptvorlagen mit Allergenen unter Rezeptsammlung); '
             'unter <b>Pinnwand</b>: <b>Spielräume &amp; Tische</b> (Räume, auf Wunsch eine Tischliste mit belegt-Anzeige, bis zu drei eigene Felder, „Regelerklärer benötigt“) und <b>Schnellauswahl</b> (Kneipenquiz, Clocktower, Fillergames, Werwölfe, eigene Spiele). Für Helfer unter <b>Admin</b>: <b>Orga-Links</b> (ohne Passwort); für die Küche unter <b>Essen › Küche</b> ein <b>Küchen-Link</b> nur zum Ansehen und Drucken. <b>„Springe zu …“</b> oben im Menü findet jeden Bereich. Versehentlich etwas verstellt? Unter <b>Con › Änderungshistorie</b> lässt sich jede geänderte Einstellung wiederherstellen. '
             'Auf der Startseite den Status setzen (Menü mit den drei Punkten an der Con): <b>Entwurf</b> sehen nur Admin und Orga, <b>aktiv</b> alle; nach der Con <b>„Archivieren“</b>. '
             'Dann steht sie unter <b>„Archivierte Cons“</b> zum Nachlesen. Die Leiste oben führt mit <b>„Cons“</b> zurück.')
    y = B.breit(y - 2 * mm, 'module', 'Con › Module: „Schnell wählen“ stellt die Con passend ein, darunter lässt sich jedes Modul einzeln schalten.', 84 * mm)
    y = step(y, 9, 'Anmeldung öffnen (wenn ihr sie nutzt)',
             'Unter <b>Anmeldung einrichten</b>: Zeitraum, Plätze, Zimmer, Preise, Texte. Es geht auch ohne eigene Zimmer (jeder kümmert sich selbst ums Übernachten) oder nur mit einer Gesamtzahl an Plätzen, solange die Zimmer noch nicht feststehen. Unter <b>Zahlung</b> wählst du die <b>Zahlungswege</b>: Überweisung (Kontodaten dort eintragen, Teilnehmende bekommen einen <b>QR-Code</b> für die Banking-App), PayPal, Wero, Karte oder eigene, auf Wunsch mit <b>Rabatt</b> für einen Weg. Unter <b>Rechtliches</b> stehen Widerruf und Pauschalreise. Unter <b>Verpflegung &amp; Preise</b> legst du auf Wunsch <b>Tarife</b> an , frei benannt, z. B. „Vereinsmitglied“ 5 € weniger pro Nacht oder „Kind 6–13 Jahre“ 50 %; jede Person wählt bei der Anmeldung einen (wer keine braucht, lässt das leer). Für Halb- oder Vollpension je eine Zimmerart anlegen, z. B. „Haus 1 · DZ · HP“ und „Haus 1 · DZ · VP“. Für den '
             '<b>Datenschutzhinweis</b> unter Texte <b>„Datenschutz-Vorlage einfügen“</b> wählen und die übrigen Stellen in [eckigen Klammern] ausfüllen. Vieles füllt die App aus den Einstellungen. Das ist <b>keine Rechtsberatung</b>, vor der Nutzung selbst prüfen oder prüfen lassen (Erklärungen: ' + link(REPO + '/blob/main/docs/Datenschutz-Vorlage.md', 'docs/Datenschutz-Vorlage.md')
             + '); Name und Zeitraum der Con setzt die App selbst ein. Dann <b>„Anmeldung ist offen“</b> einschalten (die <b>Vorabprüfung</b> zeigt vorher, was noch fehlt) und die Adresse <b>…/c/&lt;kürzel&gt;/anmeldung</b> verschicken. '
             'Wer sich anmeldet, bekommt nur eine <b>Eingangsbestätigung</b>. Unter <b>Teilnehmende › Anmeldungen</b> hakst du an, wer kommen kann (<b>Zusage</b> mit '
             'Zahlungsaufforderung) und wer auf die <b>Warteliste</b> kommt. Die Texte kannst du als Bausteine speichern. Ändert sich nach Absprache etwas (z. B. eine Nacht weniger), passt ein Admin die Anmeldung mit <b>„Bearbeiten“</b> an und schickt den Hinweis dazu. Markierst du eine Anmeldung als <b>bezahlt</b>, '
             'kommt automatisch die Zahlungsbestätigung mit dem <b>Pinnwand-Zugang</b> (gilt auch für künftige Cons).')
    y = B.breit(y - 2 * mm, 'zahlung', 'Anmeldung einrichten › Zahlung: Zahlungswege, Kontodaten und Verwendungszweck an einer Stelle.', 104 * mm)
    y = B.handys(y, [('h-anmeldung', 'Das Formular', 'Vier kurze Schritte: Kontakt, Aufenthalt, Essen, Abschluss.'), ('h-meine', 'Nach der Zusage', 'Betrag, Zahlungsart und Verwendungszweck stehen fertig da.'), ('h-pinnwand', 'Die Pinnwand', 'Nach der Zahlung kommt der Zugang zur Pinnwand per Mail.')], .8)
    y = step(y, 10, 'Bekannt machen',
             'Unter <b>Pinnwand › Aushang &amp; Orga-Hinweise</b> den <b>Aushang</b> mit QR-Code zur Pinnwand und die <b>Orga-Hinweise</b> für Helfer '
             'öffnen, dann drucken oder als PDF sichern (geht auch am Handy). Haben alle schon ihren Zugang, schalte <b>„Mit QR-Code zur Pinnwand“</b> aus: Der Aushang zeigt dann Beginn und Ende, Essenszeiten, Räume und Programm, soweit eingetragen. Unter <b>Teilnehmende</b> für frühere Teilnehmende: <b>Einladungen</b> (bei einer Einladungscon unter Anmeldung „Wer darf sich anmelden?“ einstellen); '
             'für alle Angemeldeten: <b>Rundmail</b>. Beide haben <b>Textbausteine</b> zum Wiederverwenden und Platzhalter wie {Vorname} oder {Con-Datum}.')

    # ---------- Teilnehmende, Konten, Pinnwand ----------
    y = leiste(y, B, heading, text, table)

    y = heading(y, 'Teilnehmende, Konten und Pinnwand', 40 * mm)
    y = bullets(y, [
        'Der <b>Zugang</b> kommt per Mail: Sobald eine Anmeldung <b>bezahlt</b> ist (kostenlose: sobald bestätigt), kommt automatisch eine Mail mit '
        'einem <b>Link, der direkt anmeldet</b> (14 Tage gültig; ein abgelaufener bietet einen neuen an, und eine Woche vor der Con kommt automatisch ein frischer). Ein Passwort ist freiwillig. Den Benutzernamen dafür können Teilnehmende schon bei der Anmeldung wählen. Auf der Pinnwand heißt die Person weiter z. B. „Anna Al.“ (Nickname in Klammern). Ohne Mailversand: '
        'Teilnehmende › Anmeldungen › <b>„Zugang schicken“</b> zeigt die Links zum Weitergeben.',
        'Wer auf die Pinnwand darf, stellst du unter <b>Pinnwand › Personen &amp; PINs</b> ein. Automatisch sind es nur Angemeldete, sobald die Con eine Anmeldung nutzt '
        '(oder fest offen/zu). Ist sie offen, trägt sich jede Person mit Name und eigener PIN ein. Ist sie zu, sehen nur Angemeldete, Orga und Admins die Pinnwand; alle anderen bekommen „Einloggen“ bzw. „Teilnehmen“. '
        'Eine PIN brauchen dann nur Helfer und Gäste ohne Anmeldung, die du dort mit <b>„Person anlegen“</b> einträgst. Mitspieler werden aus '
        'der Liste gewählt.',
        'Alle geben Vor- und Nachnamen ein, auf der Pinnwand steht „Anna Al.“ (bei Gleichstand „Anna Alb.“), Nickname '
        'freiwillig in Klammern. Oder unter <b>Personen &amp; PINs</b> „nur Nicknamen“. Dann ist der Nickname der Name.',
        '<b>Zahlungen</b> trägst du unter <b>Teilnehmende › Anmeldungen</b> bei der Anmeldung ein, mit Betrag und Tag des Eingangs. Teilzahlungen und Rückzahlungen gehen auch. Versehentlich gelöschte Anmeldungen liegen 30 Tage im <b>Papierkorb</b>.',
        '<b>Helfer ohne Kosten</b> je Person anhaken (auch beim Einladen); <b>Ankunft</b> abhaken.',
        'Hat der Admin das Modul <b>Rechnungen</b> eingeschaltet, trägt unter <b>Anmeldung › Rechnungen</b> ein Admin den Aussteller (Verein/Firma, Steuernummer, Konto) und die Steuerart ein. Danach Anmeldung wählen, den Entwurf mit „Rechnungsvorschau (PDF)“ prüfen und dann <b>„Rechnung erstellen“</b> wählen. Du kannst sie ansehen, drucken oder per Mail mit PDF verschicken. Auf Wunsch bereitet die App Rechnungen bei Zusage oder Zahlung vor, und du gibst sie frei. Für eine Anzahlungsrechnung zuerst den bisher erhaltenen Gesamtbetrag bei der Anmeldung erfassen. Die Schlussrechnung zieht die Anzahlung ab.',
        'Für die <b>Zimmer</b> geben Übernachtungsgäste ihr Geschlecht an und freiwillig, ob sie rauchen. Dabei geht es um den Schutz von Nichtrauchern, denn auch die Kleidung riecht im Zimmer („divers“ bietest du unter '
        '<b>Übernachtung &amp; Zimmer</b> an; legt ihr nie Fremde zusammen, schaltet ein Admin beide Fragen dort ab). <b>Zimmerplan › „Vorschlag machen“</b> beachtet, wer laut Anmeldung zusammen oder getrennt wohnen möchte, legt sonst gemeinsame Anmeldungen und Wunschpartner zusammen, '
        'alle anderen nach Geschlecht (nie gemischt) und möglichst Nichtraucher zu Nichtrauchern. Du kannst den Vorschlag ansehen, ändern und übernehmen.',
        '<b>Konten</b> gelten für alle Cons, bis die Person sie löscht oder du unter <b>Einstellungen › Teilnehmer-Konten</b>. Dort auch: Zugang '
        'zurücksetzen und die <b>Zwei-Faktor-Anmeldung</b> für Teilnehmende (aus, freiwillig oder Pflicht; Standard: freiwillig).',
        'Das <b>Programm</b> (Begrüßung, Turniere, Quiz) unter <b>Pinnwand › Programm</b> steht in „Infos“ und in <b>„Mein Plan“</b>. Dort sieht jede Person '
        'ihre Partien, Warteliste, Mahlzeiten und das Programm als Zeitleiste und kann alles als <b>Kalender abonnieren</b> (aktualisiert sich selbst; für Google einmal am Computer einrichten).',
        '<b>Benachrichtigungen</b> prüft man unten unter <b>„Anmelden &amp; Benachrichtigungen“</b> › <b>Test senden</b> (iPhone: nur als App auf dem Home-Bildschirm). '
        'Wird eine Partie <b>verlegt oder gelöscht</b>, bekommen alle am Tisch Bescheid: als Hinweis oben auf der Pinnwand und aufs Handy. '
        'Unter „Anmelden &amp; Benachrichtigungen“ wählt jede Person auch Push bei neuem Tisch oder freiem Platz mit einem <b>Favoriten</b> (Stern am Spielnamen) und eine <b>Erinnerung</b> vor eigenen Partien. '
        'Ohne Netz zeigt die Pinnwand Plan und Infos mit dem letzten Stand.',
        '<b>Laufende Partien</b> stehen als schmale Zeile oben im Tag (Spiel, Zeit, Ort, Spielerzahl), damit die kommenden Tische sofort zu sehen sind. Antippen öffnet die ganze Karte, auch zum Mitspielen.',
        'Wer einen Tisch eröffnet, kann „Ich erkläre die Regeln“ oder „Regelerklärer benötigt“ ankreuzen. Beides steht sofort auf der Karte. Wer die Regeln kennt, trägt sich mit einem Tipp ein, auch ohne mitzuspielen, '
        'und alle am Tisch bekommen Bescheid. Einschalten: <b>Pinnwand › Spielräume &amp; Tische › Felder beim Tisch eröffnen</b>.',
        'Unter <b>Pinnwand › Spiele &amp; Flohmarkt</b> kannst du Einträge durchsuchen, ändern oder entfernen, direkt in der Verwaltung. Die Zeile zeigt, wie oft ein Spiel mitgebracht wird.',
        'Mit Tischliste zeigt <b>„Räume“</b> je Raum, welcher Tisch wann frei ist; jeder Tisch hat eine eigene Ansicht, '
        'auch als <b>Tischaufsteller</b> mit QR-Code (Verwaltung › Aushang &amp; Orga-Hinweise). Für Fortgeschrittene: <b>Raumpläne</b> mit einem Bild oder einer selbst gezeichneten Raumskizze je Raum, darauf die Tische (Spielräume &amp; Tische, Raum antippen). '
        'Unter <b>„Runde suchen“</b> sagt man, wann man Zeit hat; die Pinnwand zeigt passende Tische, und wer einen Tisch eröffnet hat, wählt aus, welche Suchenden eingeladen werden.',
    ])
    # ---------- Bilder ----------
    y = heading(y, 'Diese Konten gibt es und wer was darf', 40 * mm)
    y = text(y, 'Gib jeder Person nur den Zugang, den sie braucht. Orga- und Küchen-Links lassen sich jederzeit sperren.')
    y = table(y, ROLES['de'])
    y = rights(c, y, need, 'de')
    y = box(y, *PLAY['de'], fill=GREEN_SOFT, color=GREEN_DARK)

    y = heading(y, 'Bilder: Logo und Favicon', 22 * mm)
    y = text(y, 'Logo und Favicon speichert die Con-Verwaltung nicht selbst, sondern nur ihre <b>Adresse</b>. Du brauchst also für beide eine '
                '<b>direkte Bildadresse</b>, die mit <b>https://</b> beginnt und im Browser nur das Bild zeigt (keine Vorschauseite).')
    y = table(y, [
        ('Logo', 'Erscheint oben auf der Pinnwand als <b>Kreis</b> auf weißem Grund (64 Pixel, am Handy 49 Pixel; auf Aushängen größer). '
                 '<b>Quadratisch</b> anlegen, andere Seitenverhältnisse werden verzerrt. Wichtiges in die Mitte, mit etwa 10 % Rand: '
                 'die Ecken werden abgeschnitten.'),
        ('Logo-Format', '<b>PNG</b> (transparenter Hintergrund geht) oder JPG/WebP, <b>512 × 512 Pixel</b> (mindestens 256 × 256), '
                        'möglichst unter 300 KB. SVG geht auch.'),
        ('Favicon', 'Das Symbol im <b>Browser-Tab</b> und bei Lesezeichen. <b>PNG, quadratisch, 192 × 192 Pixel</b> (mindestens 48 × 48). '
                    'Nimm eine einfache, kräftige Form, denn es wird sehr klein gezeigt. Wirkt beim nächsten Aufruf der Seite.'),
    ], lw=40 * mm)

    y = heading(y, 'Wohin mit den Bildern? Am besten in dein GitHub-Projekt', 22 * mm)
    y = bullets(y, [
        'Auf GitHub dein Projekt <b>con-verwaltung</b> öffnen (das hat der Deploy-Knopf angelegt) und in den Ordner <b>public</b> wechseln.',
        'Oben <b>„Add file“ › „Upload files“</b>, die Bilder hineinziehen, unten <b>„Commit changes“</b>. Cloudflare veröffentlicht danach '
        'automatisch neu; nach ein bis zwei Minuten sind die Bilder da.',
        'Dateinamen nur mit Kleinbuchstaben, Ziffern und Bindestrich, z. B. <b>eigenes-logo.png</b> und <b>eigenes-favicon.png</b>. '
        '<b>Keine</b> vorhandenen Dateien überschreiben (etwa icon-192.png).',
        'Die Adresse ist dann <b>https://con-verwaltung.&lt;subdomain&gt;.workers.dev/eigenes-logo.png</b>. Einmal im Browser öffnen: '
        'Es muss nur das Bild erscheinen.',
        'Eintragen: Verwaltung › <b>Con › Name &amp; Aussehen</b> › <b>Logo-Adresse</b> bzw. <b>Favicon-Adresse</b>. Die Vorschau '
        'daneben zeigt, ob es klappt. Speichern.',
    ])
    y = box(y, 'Andere Ablageorte',
            'Geht auch: eine eigene Vereins-Webseite, die eine direkte https-Adresse zum Bild liefert. '
            '<b>Nicht geeignet</b> sind Google-Drive-, Dropbox- oder OneDrive-Freigaben (das sind Vorschauseiten, keine Bilder), '
            'Links aus WhatsApp oder Discord (laufen ab) und Bilder von fremden Webseiten. Nur eigene Bilder verwenden oder solche, für die ihr die Erlaubnis habt.',
            fill=SURFACE2, color=TEXT)

    # ---------- Gut zu wissen ----------
    y = heading(y, 'Gut zu wissen')
    y = bullets(y, [
        '<b>Handy mit der Authenticator-App verloren?</b> Bei der Anmeldung den <b>Wiederherstellungscode</b> eingeben. '
        '<b>Passwort vergessen?</b> Startseite › Admin › <b>„Passwort vergessen?“</b> mit dem <b>Einrichtungscode</b> (setzt den Haupt-Admin zurück, '
        'Zwei-Faktor danach aus). Weitere Admins bekommen vom Haupt-Admin einen neuen Einladungslink.',
        'Für die <b>nächste Con</b> wählst du auf der Startseite <b>„Neue Con“</b> › <b>„Aus einer Vorlage oder früheren Con“</b>. '
        'Aussehen, Module, Räume, Anmeldung mit Texten und Preisen und der Essensplan werden übernommen, Termine verschoben. Personen und Anmeldungen bleiben bei der alten Con. Eine Woche nach dem Ende wird eine Con automatisch <b>archiviert</b>, '
        'dann sieht sie nur noch der Admin. Auf Wunsch löscht die Con-Verwaltung archivierte Cons <b>nach 3 Monaten</b> (Einstellungen › System › Archiv); Einwilligungen für Einladungen bleiben erhalten.',
        'Alles liegt in deinem Cloudflare-Konto; ihr seid dafür verantwortlich. PINs und Passwörter nur als Prüfwert. '
        'Nach der Con unter <b>Admin › Daten nach der Con</b> löschen, in vier Schritten mit freier Reihenfolge: sensible Daten (z. B. Allergien), private Nachrichten, Anmelde- und Pinnwand-Daten (Name und E-Mail bleiben nur bei '
        'Einwilligung für Einladungen; Teilnehmer-Konten bleiben, bis sie jemand löscht). Datenbank fest in der EU: siehe Schritt 3.',
        '<b>Fehler oder Wünsche</b> meldest du in der Verwaltung unter <b>Admin › „Bug melden / Wunsch“</b>. Das geht direkt an den Entwickler '
        '(Antwort per E-Mail möglich). Oder: ' + link(REPO + '/issues', 'github.com/floppi77/con-verwaltung/issues') + '.',
    ])

    # ---------- Updates ----------
    y = updates(y, B, heading, text, step, box)
    y = text(y, 'Was sich je Version ändert: ' + link(REPO + '/blob/main/CHANGELOG.md', 'CHANGELOG.md') + ' · ausführliche Anleitung zum Update: ' + link(REPO + '/blob/main/docs/Update.md', 'docs/Update.md') + '.')

    finish_page(); c.showPage(); c.save()
    print('Anleitung: %d Seiten, unten %.1f mm -> %s' % (page[0], y / mm, OUT))


if __name__ == '__main__':
    build()
