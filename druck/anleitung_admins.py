#!/usr/bin/env python3
"""Erzeugt docs/Anleitung-Admins.pdf: Bedienungsanleitung für neue Admins einer laufenden Con-Verwaltung
(Einladung annehmen, zurechtfinden, Ablauf einer Con von der Planung bis nach der Con, häufige Fragen).

Aufruf (im Projektordner):  python3 druck/anleitung_admins.py
Das PDF enthält keine Geheimnisse und wird eingecheckt, damit es auf GitHub abrufbar ist.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_pdfs import (A4, BORDER, GOLD, GOLD_SOFT, GREEN, GREEN_DARK, GREEN_SOFT, H, M, MUTED, ROOT, SURFACE2, TEXT, W,  # noqa: E402
                        HexColor, Paragraph, canvas, header, logo_image, mm, para, rounded, style, white)
from rechte import ROLES, rights  # noqa: E402

REPO = 'https://github.com/floppi77/con-verwaltung'
VERSION = __import__('json').loads((ROOT / 'package.json').read_text())['version']  # Stand, mit dem das PDF erzeugt wurde
OUT = ROOT / 'docs' / 'Anleitung-Admins.pdf'


def build():
    c = canvas.Canvas(str(OUT), pagesize=A4)
    c.setTitle('Con-Verwaltung – Anleitung für Admins'); c.setAuthor('Con-Verwaltung'); c.setSubject('Version ' + VERSION)
    BOTTOM = 22 * mm
    page = [1]
    logo = logo_image('', {}, str(ROOT / 'public' / 'logo-512.png'))

    def finish_page():
        c.setStrokeColor(BORDER); c.setLineWidth(0.8); c.line(M, 17 * mm, W - M, 17 * mm)
        c.setFillColor(MUTED); c.setFont('Sans-Medium', 9)
        c.drawString(M, 11.5 * mm, 'Con-Verwaltung ' + VERSION + ' · Anleitung für Admins · ' + REPO.replace('https://', ''))
        c.drawRightString(W - M, 11.5 * mm, 'Seite %d' % page[0])

    def new_page():
        finish_page(); c.showPage(); page[0] += 1
        bh = 16 * mm
        c.setFillColor(GREEN_DARK); c.rect(0, H - bh, W, bh, stroke=0, fill=1)
        c.setFillColor(white); c.setFont('Sans-Black', 14); c.drawString(M, H - bh + 5.6 * mm, 'Die Con-Verwaltung bedienen')
        c.setFont('Sans-Medium', 10); c.setFillColor(HexColor('#bfe3cc')); c.drawRightString(W - M, H - bh + 5.8 * mm, 'Anleitung für Admins')
        return H - bh - 9 * mm

    def need(y, h):
        return new_page() if y - h < BOTTOM else y

    def heading(y, t, h_next=30 * mm):
        y = need(y - 4 * mm, 9 * mm + h_next)
        c.setFillColor(TEXT); c.setFont('Sans-Black', 14); c.drawString(M, y, t)
        return y - 3.5 * mm

    def sub(y, t, h_next=22 * mm):
        y = need(y - 1 * mm, 7 * mm + h_next)
        c.setFillColor(GREEN_DARK); c.setFont('Sans-Bold', 11.5); c.drawString(M, y, t)
        return y - 3 * mm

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

    # ---------- Seite 1: Worum es geht ----------
    y = header(c, logo, 'Anleitung für Admins', 'Die Con-Verwaltung bedienen', 'Für neue Admins – vom ersten Anmelden bis nach der Con')
    y -= 8 * mm
    y = text(y, 'Die Con-Verwaltung organisiert eure Brettspiel-Con an einem Ort: die <b>Anmeldung</b> (mit Zimmern, Essen, Kosten und Warteliste), '
                'die <b>Spieltisch-Pinnwand</b> (Tische eröffnen, mitspielen, Mitteilungen, Essensabfragen, Spiele und Flohmarkt) und alles, '
                'was die Orga dafür braucht. Du musst nichts installieren – alles läuft im Browser, am PC genauso wie am Handy. '
                'Diese Anleitung erklärt, wo du was findest und wie eine Con typischerweise abläuft. Oben lässt sich die Oberfläche mit dem Sprachknopf '
                'zwischen Deutsch und Englisch umschalten; als Admin stellst du unter <b>Einstellungen › Auftritt › Sprache</b> die Sprache für alle ein.', 10)

    y = heading(y, 'Drei Teile, die du kennen solltest')
    y = table(y, [
        ('Startseite', 'Die Adresse eurer Con-Verwaltung (z. B. <b>con-verwaltung.…workers.dev</b>). Hier stehen alle Cons. Als Admin legst du '
                       'hier neue Cons an und veröffentlichst und archivierst sie. Was für alle Cons gilt (E-Mail-Versand, Admins, Konten), steht unter <b>„Einstellungen“</b>. Ganz oben dort führt der <b>Einrichtungsassistent</b> Schritt für Schritt durch die Grundeinstellungen.'),
        ('Pinnwand einer Con', 'Die Adresse <b>…/c/&lt;kürzel&gt;</b>, z. B. …/c/vps-con-2027. Das sehen die Teilnehmenden: Spieltische, '
                               'Infos, Spiele &amp; Flohmarkt. Als Admin kannst du dort jeden Tisch bearbeiten und Leute eintragen.'),
        ('Verwaltung', 'Die Einstellungen einer Con (<b>…/c/&lt;kürzel&gt;/verwaltung</b>). Du kommst über den Knopf <b>„Verwaltung“</b> '
                       'auf der Startseite oder auf der Pinnwand oben über <b>„Verwaltung“</b> hin.'),
    ])

    y = heading(y, 'Wer darf was?')
    y = table(y, ROLES['de'])
    y = rights(c, y, need, 'de')
    y = box(y, 'Dein Admin-Zugang ist keine Pinnwand-Person',
            'Als Admin bist du auf der Pinnwand im <b>Admin-Modus</b> (oben die dunkle Leiste) – ohne Namen. Willst du selbst mitspielen, '
            'meldest du dich zusätzlich mit deiner eigenen Pinnwand-Person an (z. B. mit dem Konto aus deiner Anmeldung). Beides geht '
            'gleichzeitig auf demselben Handy.', fill=GREEN_SOFT, color=GREEN_DARK)

    # ---------- Erste Schritte ----------
    y = heading(y, 'Erste Schritte', 60 * mm)
    y = step(y, 1, 'Einladung annehmen',
             'Der Haupt-Admin schickt dir einen <b>Einladungslink</b> (gilt 7 Tage, nur einmal). Öffnen, einen <b>Benutzernamen</b> '
             '(3–32 Zeichen, ohne Leerzeichen) und ein <b>Passwort</b> (mindestens 10 Zeichen) festlegen. Fertig – du bist angemeldet.')
    y = step(y, 2, 'Zwei-Faktor-Anmeldung einrichten (dringend empfohlen)',
             'Auf der Startseite unter <b>Einstellungen › Zugang &amp; Konten › Dein Admin-Zugang › „Zwei-Faktor-Anmeldung einrichten“</b>: QR-Code mit einer Authenticator-App '
             'scannen (z. B. Google Authenticator, Microsoft Authenticator, 2FAS, Aegis), Code eingeben. Den <b>Wiederherstellungscode</b> '
             'ausdrucken und sicher weglegen – damit kommst du rein, falls das Handy weg ist.')
    y = step(y, 3, 'Anmelden – später und auf anderen Geräten',
             'Auf der <b>Startseite</b> oben rechts <b>„Admin“</b> – oder auf einer Pinnwand ganz unten <b>„Admin-Anmeldung“</b>. '
             'Benutzername, Passwort, Code aus der App. Das Gerät bleibt 30 Tage angemeldet, wenn du dich nicht vorher abmeldest.')
    y = step(y, 4, 'Zurechtfinden',
             'Oben steht auf allen Seiten dieselbe <b>Leiste</b>: <b>Cons</b>, <b>Einstellungen</b> und die gewählte Con mit <b>Verwaltung</b>, <b>Anmeldungen</b> und <b>Pinnwand</b>. Der Con-Name wechselt '
             'die Con (am Handy dort auch „Abmelden“). In der Verwaltung: oben der <b>Überblick</b> („Zu erledigen“, Zahlen), darunter sechs Gruppen zum Aufklappen.')

    # ---------- Startseite ----------
    y = heading(y, 'Die Startseite')
    y = table(y, [
        ('Laufende und kommende Cons', 'Für alle sichtbar. Hier oben auch <b>„+ Neue Con“</b>.'),
        ('Entwürfe', 'Nur Admins und Orga sehen sie. Jede neue Con ist erst ein Entwurf – mit <b>„Veröffentlichen“</b> wird sie sichtbar.'),
        ('Vergangene Cons', 'Nach dem Ende bleibt eine Con <b>eine Woche</b> für alle sichtbar (z. B. für die Statistik).'),
        ('Archivierte Cons', 'Danach wird sie <b>automatisch archiviert</b>: nur noch Admins sehen sie, alle anderen nur „Diese Con ist vorbei“. '
                             'Auf Wunsch (Einstellungen › System › Archiv) werden archivierte Cons <b>nach 3 Monaten</b> gelöscht; Einwilligungen für Einladungen bleiben in der Einladungsliste.'),
        ('Knöpfe je Con', '<b>Verwaltung</b> · <b>Veröffentlichen</b> / <b>Als Entwurf</b> · <b>Archivieren</b> / <b>Wieder aktiv</b> · '
                          '<b>Löschen</b> (nur mit Eingabe des Kürzels – löscht alles endgültig).'),
        ('Einstellungen', 'Oben in der Leiste: der <b>Name der Seite</b> (Kopfzeile, Browser-Tab), das Farbschema der Startseite, die <b>Sprache für alle</b>, E-Mail-Versand und Updates. Fehlt der Mailversand, steht der Hinweis auch auf der Startseite. Gibt es eine neue Version, sieht der Haupt-Admin oben auf jeder Seite <b>„Update verfügbar“</b>.'),
    ])
    y = text(y, '<b>Neue Con:</b> „+ Neue Con“ – leer oder aus einer Vorlage beginnen, dann Name, Kürzel für die Adresse (z. B. sommertreffen-2027), Zeitraum, '
                'zuletzt per Frage, was die Con nutzt (Pinnwand, Anmeldung, Essen; „Genauer einstellen“ zeigt alle Module). Danach geht es direkt in ihre Verwaltung. Mit Vorlage '
                '(frühere Con oder gesicherte Vorlage) kommen Räume, Aussehen, Module, Anmeldung mit Texten und Preisen, Essensplan und Löschfristen mit (keine Personen, keine Anmeldungen). '
                'Termine rücken um den Abstand der ersten Tage; eine <b>Vorschau</b> zeigt sie vor dem Anlegen. <b>„Als Vorlage sichern“</b> (Verwaltung › Zeitraum) hebt die Einstellungen auf, auch wenn die Con gelöscht wird.')

    # ---------- Verwaltung ----------
    y = heading(y, 'Die Verwaltung: sechs Gruppen', 50 * mm)
    y = table(y, [
        ('Con', '<b>Ort &amp; Zeitraum</b> (Ort, Beginn, Ende) · <b>Name &amp; Aussehen</b> (Farbschema: 17 Vorlagen mit je drei Farben oder drei eigene, mit Vorschau in Hell und Dunkel; Logo, Favicon) · <b>Module</b> (was diese Con nutzt) · <b>Änderungshistorie</b>.'),
        ('Anmeldung einrichten', '<b>Anmeldung</b> (offen von–bis, Plätze, „Plätze vergibt die Orga“, „Wer darf sich anmelden?“, Kürzel für den Verwendungszweck) · '
                                   '<b>Texte</b> (Info, Datenschutz, Zahlung) · <b>Übernachtung &amp; Zimmer</b> · <b>Verpflegung &amp; Preise</b>.'),
         ('Teilnehmende', '<b>Anmeldungen</b> · <b>Zimmerplan</b> · <b>Ankunft</b> · <b>Export &amp; Druck</b> · <b>Rundmail</b> · <b>Einladungen</b>.'),
        ('Essen', '<b>Essensplan</b> (Mahlzeiten, Zeiten, Gerichte; <b>Essensfrage bei der Anmeldung</b>; <b>Selbstversorger-Con</b>) · <b>Essensabfragen</b> · '
                   '<b>Küche</b> · <b>Kochen &amp; Einkaufen</b> · <b>Rezeptsammlung</b>.'),
        ('Pinnwand', '<b>Spielräume &amp; Tische</b> („Tische eröffnen ab“, Mitspielen nur während der Con, Felder, Räume) · <b>Schnellauswahl</b> · <b>Personen &amp; PINs</b> (Namensregel, wer darf auf die Pinnwand, '
                        'Person anlegen) · <b>Mitteilungen</b> · <b>Programm</b> · <b>Aushang &amp; Orga-Hinweise</b> · <b>Spiele &amp; Flohmarkt</b> (Einträge ansehen, ändern, entfernen).'),
        ('Admin', '<b>Orga-Links</b> · <b>Daten nach der Con</b> · <b>Protokoll</b> (wer hat wann was geändert) · <b>Bug melden / Wunsch</b>. '
                    'Für alle Cons: Startseite › <b>Einstellungen</b> mit den Gruppen <b>Auftritt</b>, <b>Zugang &amp; Konten</b>, <b>Finanzen &amp; Zahlen</b> und <b>System</b> (E-Mail-Versand, Datensicherung, Störungen, Updates, Leistung, Archiv, Protokoll).'),
    ])
    y = box(y, 'Speichern nicht vergessen',
            'Bei Formularen (z. B. Zeitraum, Anmeldung, Texte) erscheint unten eine Leiste mit <b>„Speichern“</b> und <b>„Verwerfen“</b>. '
            'Erst „Speichern“ übernimmt die Änderungen. Listen wie Anmeldungen, Ankunft oder Schnellauswahl speichern dagegen sofort.')

    # ---------- Ablauf einer Con ----------
    y = heading(y, 'So läuft eine Con ab', 50 * mm)
    y = sub(y, 'Monate vorher: Con vorbereiten')
    y = bullets(y, [
        'Con anlegen (Entwurf). Unter <b>Con</b>: <b>Ort &amp; Zeitraum</b> (der Ort gern mehrzeilig als Adresse; steht <b>{Con-Ort}</b> allein in einer Zeile, bleibt er auch in Texten und Mails so), <b>Name &amp; Aussehen</b> (Logo und Favicon als https-Adresse eines Bildes); unter <b>Essen</b> den Essensplan – je Mahlzeit <b>zu einer Uhrzeit</b> oder <b>in einem Zeitraum</b> (Beginn und Ende, z. B. 12:00 bis 13:30).',
        'Unter <b>Con › Module</b> festlegen, was die Con nutzt (Standard: alles): Pinnwand, Räume, Tisch-Chat, Spiele, Flohmarkt, Statistik, Programm, Mein Plan, Anmeldung, Zimmer, Preise (aus: kostenlos), Konten, '
        'Einladungen, Rundmail, Essen, Kochen &amp; Einkaufen, Rezepte, Protokoll – jedes mit kurzer Beschreibung, „Schnell wählen“: Alles / Nur Pinnwand / Schlank / Nur Anmeldung. Die Bereiche sind anfangs zugeklappt, die App merkt sich je Gerät, was du aufklappst. '
        'Ausgeschaltetes verschwindet aus Verwaltung, Pinnwand und Anmeldung; die Daten bleiben. Umschalten darf nur ein Admin.',
        'Unter <b>Pinnwand</b>: <b>Spielräume &amp; Tische</b> (dazu auf Wunsch eine <b>Tischliste</b>; bis zu drei <b>eigene Felder</b> beim Tisch eröffnen, z. B. „Sprache“ oder „Level“), <b>Schnellauswahl</b> (Kneipenquiz, Clocktower, Fillergames, Werwölfe von Düsterwald, '
        'eigene Spiele mit Symbol und Standardwerten), <b>Personen &amp; PINs › Namen auf der Pinnwand</b>: Vor- und Nachname („Anna Al.“) oder nur Nicknamen; den <b>Pinnwand-Namen</b> einer Person kann die Orga dort auch selbst ändern.',
        '<b>Regeln erklären:</b> unter <b>Spielräume &amp; Tische › Felder beim Tisch eröffnen</b> die Schalter <b>„Ich erkläre die Regeln“</b> und <b>„Regelerklärer benötigt“</b> einschalten. '
        'Sucht ein Tisch jemanden, steht das gleich auf der Karte. Wer die Regeln kennt, trägt sich dort mit einem Tipp ein, auch ohne mitzuspielen. Dann steht auf der Karte „Regeln werden erklärt“, und alle am Tisch bekommen eine Benachrichtigung (wenn eingeschaltet).',
        'Zum Schluss <b>„Veröffentlichen“</b> (Startseite); die <b>Vorabprüfung</b> zeigt vorher, was noch fehlt.',
    ])
    y = sub(y, 'Anmeldung öffnen')
    y = bullets(y, [
        'Unter <b>Anmeldung einrichten</b>: <b>Übernachtung &amp; Zimmer</b> – Zimmerarten mit <b>Belegung</b> (Personen pro Zimmer = Übernachtungsplätze) '
        'und <b>Betten</b> (höchstens, z. B. 5-Bett-Zimmer mit Belegung 2: im Zimmerplan von Hand bis 5). Schalter <b>„Zimmerart bei der Anmeldung wählen“</b>: '
        'aus = nur „Übernachtung“ und Wunsch-Zimmerpartner, ein Preis pro Nacht, die Zimmer ordnest du zu. Wunsch-Zimmerpartner, Geschlecht und Rauchen kann ein Admin abschalten.',
        '<b>Anmeldung</b>: <b>Tagesgäste pro Tag</b> (getrennt von der Übernachtung), <b>„Plätze vergibt die Orga“</b> (Standard) – oder aus: dann automatisch '
        'angemeldet, solange Plätze laut Belegung bzw. Tagesplätze frei sind, danach <b>Warteliste</b> bis zur eingestellten Zahl (0 = keine); ist auch sie voll, '
        'zeigt die Anmeldeseite „ausgebucht“. Vergibt die Orga die Plätze, ist die Zahl ein Richtwert mit Warnung. <b>Verpflegung &amp; Preise</b> (ohne Verpflegung nur <b>„Preise“</b>): alle Preise – Übernachtung je Zimmerart oder einer für alle; Verpflegung „immer dabei“ = ein Preis inkl., „wählbar“ = ohne und mit, „keine“ = ohne (für Übernachtung und Tagesgäste getrennt), dazu frei benannte <b>Tarife</b> (z. B. „Vereinsmitglied“ −5 € pro Nacht, „Kind“ −50 %). Dazu das Kürzel für den Verwendungszweck, auf Wunsch mit <b>Name</b> („VPS27-0042 Anna Fliege“).',
        '<b>Texte</b>: Infotext, Zahlungsinfo (IBAN, Empfänger; den Verwendungszweck ergänzt die App, wenn er fehlt), die <b>Zahlungswege</b> (mehrere möglich: Überweisung mit QR-Code für die Banking-App in Euro und der Schweiz, PayPal mit fertigem Betrag im Link, Wero, eigene wie „Bar vor Ort“; Teilnehmende sehen sie mit der Zusage, Zahlungseingänge tragt ihr selbst ein) und den <b>Datenschutzhinweis</b> (Vorlage: docs/Datenschutz-Vorlage.md, englisch Privacy-Template.md). '
        '<b>„Datenschutz-Vorlage einfügen“</b> setzt die Vorlage ins Feld; die offenen [Stellen] sind farbig hinterlegt, „Zur nächsten offenen Stelle“ springt hin. Danach alles in [eckigen Klammern] ausfüllen oder streichen; vieles (Abfragen, Tarife, Mail-Anbieter, Fristen) setzt die App über Platzhalter aus den Einstellungen ein. <b>Alle Vorlagen sind Vorschläge und keine Rechtsberatung:</b> Vor dem Einfügen bestätigst du das. Oben im Text steht dazu eine Zeile in [eckigen Klammern], die du erst löschst, wenn der Text geprüft ist. '
        'Platzhalter wie <b>{Con}</b>, <b>{Startdatum}</b>, <b>{Enddatum}</b>, <b>{Preise}</b> oder <b>{Löschung Anmeldedaten}</b> setzt die App beim Anzeigen ein. So passen die Texte auch nach „Neue Con aus Vorlage“. '
        'Zu sehen sind zuerst die häufigsten, <b>„Alle …“</b> zeigt den Rest. Antippen zeigt, was eingesetzt wird, in welches Feld und an welche Stelle; <b>„übernehmen“</b> fügt ihn ein (oder „direkt einfügen“ ankreuzen), und <b>„Vorschau“</b> zeigt die Texte so, wie Teilnehmende sie sehen – unter „In E-Mails“ auch die ganze Zusage-Mail.',
        '<b>„Wer darf sich anmelden?“</b>: <b>Alle</b> (wer die Adresse kennt), <b>Nur mit Einladung</b> oder <b>Erst Einladung, dann alle</b> – ab „Für alle offen ab“ '
        'öffnet sich die Anmeldung von selbst für die restlichen Plätze; vorher bekommen Eingeladene ohne Anmeldung eine <b>Erinnerung</b> (eine oder mehrere: 1 Woche, 3 Tage, 2 Tage, 1 Tag). Ohne Einladungslink sieht man nur einen Hinweis (mit „Einladung verloren?“); '
        'eine Einladung gilt für eine Anmeldung. Die Orga kann immer selbst eintragen.',
        '<b>„Anmeldung ist offen“</b> einschalten und die Adresse <b>…/c/&lt;kürzel&gt;/anmeldung</b> verteilen (bei „Nur mit Einladung“: Einladungen verschicken). '
        'Darunter zeigt <b>„Stand“</b>, was Teilnehmende gerade sehen – offen bis …, öffnet am …, nur mit Einladung oder „noch Entwurf“.',
        '<b>Einladungen</b> (Teilnehmende): an frühere Teilnehmende (nur mit deren Einwilligung; wählbar: letzte Con, alle früheren Cons oder eine bestimmte) oder von Hand an einzelne Adressen (auch aus einer <b>Excel- oder CSV-Datei</b>, Vorlage unter „Welches Format?“; <b>„Mailvorschau ansehen“</b> zeigt die Mail; auf der Prüfseite steht, <b>wer die Einladung bekommt</b> – einzelne Personen lassen sich dort abwählen) – '
        'mit dem Haken <b>„Helfer, ohne Kosten“</b>, wenn jemand nichts zahlen soll (Begleitpersonen zahlen normal). Vor dem Versand zeigt eine <b>Prüfseite</b>, was die Anmeldung abfragt '
        '(mit „ändern“) und was noch fehlt; erst dort „Jetzt … verschicken“.',
    ])
    y = sub(y, 'Anmeldungen bearbeiten – in drei Schritten', 40 * mm)
    y = step(y, 1, 'Zu entscheiden',
             'Wer sich anmeldet, bekommt nur eine <b>Eingangsbestätigung</b> (ohne Zahlungsinfos). In <b>Teilnehmende › Anmeldungen</b> steht die '
             'Anmeldung unter „Zu entscheiden“. Allergien sind mit <b>„Allergie!“</b> (Ähren-Symbol) markiert.')
    y = step(y, 2, 'Zusage oder Warteliste',
             'Links anhaken, wer kommen kann, dann unten <b>„Zusage“</b>; wer nicht mehr passt: <b>„Warteliste“</b>. Es öffnet sich ein Fenster mit dem Mailtext. '
             'Die Texte sind vorausgefüllt und lassen sich als <b>Textbaustein</b> speichern. <b>{Zahlung}</b> setzt Betrag, Verwendungszweck '
             'und Zahlungstext ein. Helfer bekommen „nichts zu überweisen“. Stehen mehr Personen auf der Warteliste als eingestellt, warnt das Fenster; weitermachen geht trotzdem.')
    y = step(y, 3, 'Bezahlt',
             'Ist das Geld da: bei der Anmeldung <b>„Bezahlt“</b> einschalten. Dann geht automatisch die <b>Zahlungsbestätigung mit dem '
             'Pinnwand-Zugang</b> raus (ein Link, der direkt anmeldet).')
    y = bullets(y, [
        '<b>Helfer, ohne Kosten</b>: Schalter je Person in der Anmeldung – sie zahlt nichts, die übrigen zahlen normal. Der Zugang geht an alle zusammen, sobald nichts mehr offen ist.',
        '<b>Kontoauszug abgleichen</b> (nur Admins): In den Anmeldungen <b>„Kontoauszug abgleichen“</b>, dann die CSV-Datei deiner Bank wählen. Die App ordnet Zahlungen nach Nummer, Name und Betrag zu. Gebucht wird erst, was du geprüft und bestätigt hast. Der Auszug bleibt auf deinem Gerät, doppelt einlesen bucht nichts doppelt.',
        '<b>Papierkorb</b>: Gelöschte Anmeldungen liegen 30 Tage unter „Mehr Filter“ › <b>„Papierkorb“</b>. <b>„Zurückholen“</b> bringt sie mit Zahlung, Zimmer und Link zurück. Wer die eigene Anmeldung selbst löscht, ist sofort ganz weg.',
        '<b>Stornoregel</b> (Anmeldung › „Kostenlos stornieren bis“, dazu „Danach gilt“): steht auf der Anmeldeseite, in Zusage, Zahlungsbestätigung und beim Stornieren. '
        'Storniert jemand nach dem Bezahlen, zeigt die Anmeldung <b>„Rückzahlung fällig“</b> (vor der Frist) bzw. „nach der Frist“; überweisen musst du selbst, dann '
        '<b>„Zurückgezahlt“</b> anhaken (auch Teilbetrag, mit dem Tag der Überweisung). Filter <b>„Rückzahlung offen“</b>.',
        '<b>Briefsymbol neben jeder Anmeldung</b>: Mail an genau diese Person. <b>„Datenauskunft“</b> (nur Admins): alles zu der Person Gespeicherte (Art. 15 DSGVO), auch die Orga-Bemerkung – erst ansehen, dann verschicken. Teilnehmende fordern sie auch selbst an; unter <b>Einstellungen › Datenauskunft</b> wählst du, ob sie sofort rausgeht oder du erst eine Nachricht bekommst. <b>Rundmail</b>: an alle Zugesagten, alle, die noch nicht bezahlt haben, '
        'die Warteliste oder „Zu entscheiden“. Platzhalter wie <b>{Vorname}</b>, <b>{Nummer}</b>, <b>{Con-Datum}</b> werden eingesetzt; '
        'fehlt ein Wert, geht nichts raus und du bekommst eine Meldung. <b>„Mailvorschau ansehen“</b> zeigt die Mail vorher mit einer Beispielperson.',
        '<b>Anmeldung ändern</b> (nur Admins), z. B. eine Nacht weniger: Anmeldung öffnen, <b>„Bearbeiten“</b>, Nacht abwählen, <b>„Speichern und Hinweis schreiben“</b>. Der Betrag wird neu berechnet, die Mail mit „vorher / jetzt“ liegt bereit – prüfen und abschicken.',
        'Absage: <b>„Stornieren“</b> (Zimmer werden frei). Nachrücken von der Warteliste: anhaken und Zusage schicken, oder <b>„Nachrücken lassen“</b>.',
        '<b>Reihenfolge der Warteliste</b>: nach dem Zeitpunkt der Anmeldung. Admins sortieren im Filter „Warteliste“ um: am Griff (sechs Punkte) ziehen oder Griff antippen und Pfeiltasten. <b>„Nach Anmeldezeitpunkt sortieren“</b> stellt die alte Reihenfolge wieder her.',
    ])
    y = sub(y, 'Kurz vor der Con')
    y = bullets(y, [
        '<b>Zimmerplan</b>: <b>„Vorschlag machen“</b> ordnet alle ohne Zimmer automatisch zu – gemeinsame Anmeldungen und Wunsch-Zimmerpartner zusammen, alle anderen nach Geschlecht (nie gemischt), möglichst auch nach Rauchen. '
        'Vorschlag ansehen, einzelne Zimmer ändern, dann <b>„Vorschlag übernehmen“</b>; erst dann wird gespeichert. Von Hand geht es weiterhin. <b>Küche</b>: Zahlen je Mahlzeit, darüber Allergien nach Gruppen (z. B. „Nüsse – 4 Personen“), vegan und vegetarisch; wer und wann steht unter <b>„Mehr“</b>. <b>„Mit Namen drucken“</b> listet alle einzeln, <b>„Ohne Namen drucken“</b> zeigt Anzahl und Wortlaut der Angaben, aber nicht, wer es ist – z. B. für eine fremde Küche. Die Gruppen entstehen aus Stichworten, entscheidend ist immer der Wortlaut. <b>Schwere Allergien</b> klärt ihr vor der Con persönlich mit der Person und der Küche; die Anmeldung bittet Teilnehmende, euch direkt anzusprechen. Oben steht, wie viele Personen insgesamt mitessen: Wer mehrere Allergien hat, steht in mehreren Zeilen („1 davon auch: Milch“), zählt aber nur einmal.',
        '<b>Link für die Küche</b> (Essen › Küche, nur Admins): Damit sieht die Küche eine eigene Seite mit Personen je Mahlzeit, Allergien, Gerichten, Kochplan und Einkaufsliste – ohne Anmeldung, nur zum Ansehen und Drucken. Beim Erstellen wählst du <b>„Ohne Namen“</b> (Anzahlen und Wortlaut der Allergien, reicht meistens) oder <b>„Mit Namen“</b> (auch, wer welche Allergie hat – das sind Gesundheitsdaten). Den Link kannst du jederzeit sperren; nach dem Ende der Con zeigt er von selbst nichts mehr an.',
        '<b>Export &amp; Druck</b>: Teilnehmerliste (mit Kästchen für Ankunft und Schlüssel), Namensschilder (Name und/oder Nickname, wahlweise groß), CSV für Excel. In <b>Anmeldungen</b> und <b>Ankunft</b> filtern die Zahlen oben die Liste per Klick (z. B. Übernachtung, Allergie). In langen Listen stehen seltenere Knöpfe hinter <b>„Mehr“</b>.',
        '<b>Aushang &amp; Orga-Hinweise</b> drucken: Aushang mit QR-Code zur Pinnwand fürs Haus (immer eine Seite, zeigt nur, was die Con nutzt), Orga-Hinweise für Helfer (auf Wunsch mit QR-Code eines Orga-Links).',
        '<b>Orga-Links</b> (Admin) für Helfer erstellen – mit Bezeichnung, z. B. „Anna“; später mit „Link anzeigen“ wieder abrufbar. Wer den Link öffnet, ist auf dem Gerät im Orga-Modus: Hilfe vor Ort, ohne Preise, Rechnungen, Einladungen und Einrichtung.',
    ])
    y = sub(y, 'Während der Con')
    y = bullets(y, [
        '<b>Ankunft</b> (Teilnehmende): Wer noch fehlt, steht oben. Namen antippen = angekommen, daneben das Zimmer.',
        'Auf der <b>Pinnwand</b> im Admin-Modus: jeden Tisch bearbeiten, schließen, löschen; Mitspieler eintragen und entfernen (die Warteliste rückt nach); über das Zahnrad („Verwalten“) einen Regelerklärer wieder austragen; '
        'beim Kneipenquiz Gruppen auslosen. Alles steht im Verlauf als „von Orga“.',
        '<b>Mitteilungen</b>: Ansage an alle, mit Push. <b>Programm</b>: in „Infos“, „Mein Plan“ und Kalender-Abo.',
        '<b>Pinnwand › Spiele &amp; Flohmarkt</b>: mitgebrachte Spiele, Wunschspiele und Angebote durchsuchen, ändern oder entfernen, ohne die Verwaltung zu verlassen. Jedes Spiel hat eine Zeile mit der Zahl der Exemplare („2× mitgebracht“). Eigene Spiele eintragen und Nachrichten schreiben geht auf der Pinnwand.',
        '<b>Essensabfragen</b>: z. B. „Wer isst am Sonntag mittag mit?“ – mit Auswertung für die Küche.',
    ])
    y = sub(y, 'Wenn ihr euch selbst verpflegt', 70 * mm)
    y = bullets(y, [
        '<b>Essen › Essensplan</b>: „Selbstversorger-Con“ einschalten und je Mahlzeit wählen: gemeinsam kochen, bestellen oder jeder für sich. '
        'In den Essensabfragen können Teilnehmende dann angeben, dass sie mitkochen oder was sie mitbestellen.',
        '<b>Essen › Kochen &amp; Einkaufen</b>: Kochteams aus den bestätigten Teilnehmenden auswählen (Teamname oder weitere Namen als Freitext), Bestellungen ergänzen und Rezepte für 1–4 Personen eintragen. '
        'Die Einkaufsliste rechnet die Mengen für die jeweilige Zielgruppe hoch (z. B. nur vegan). Allgemeine Einkäufe behalten ihre feste Menge.',
        '<b>Essen › Rezeptsammlung</b> (für alle Cons): 20 Vorlagen – mit Fleisch, vegetarisch, vegan – und eigene Rezepte, mit Zubereitung und Allergenen je Zutat; '
        'suchen, filtern („ohne Gluten“ …), für beliebig viele Personen ansehen und drucken. Vorlagen ändern (Original wiederherstellbar) oder ausblenden, eigene anlegen. '
        'Dazu eine kleine Kochanleitung und die 14 Hauptallergene. In Kochen &amp; Einkaufen holt <b>„Aus der Rezeptsammlung“</b> ein Rezept in die Mahlzeit.',
        '<b>Einkaufsliste und Kochplan</b> lassen sich drucken – der Kochplan mit Mengen, Allergenen und Zubereitung, die Einkaufsliste mit dem Vorrat (Salz, Öl …) getrennt. '
        'Auf der Pinnwand sehen alle, wer kocht und welche Allergene die Gerichte haben; Bestellwünsche mit Namen sieht nur die Orga.',
    ])
    y = sub(y, 'Nach der Con')
    y = bullets(y, [
        'Eine Woche bleibt die Con für alle sichtbar, dann wird sie automatisch archiviert (nur noch für Admins).',
        '<b>Admin › Daten nach der Con</b> – ein Fahrplan in vier Schritten, jeder einzeln bestätigt: <b>1. Sensible Daten</b> (direkt nach der Con: Gesundheitsdaten nach Art. 9 DSGVO wie Allergien, Ernährungsform, Rauchen, '
        'dazu Bemerkungen, Geschlecht, „unter 18“, Zimmerwunsch), <b>2. Private Nachrichten</b> (Tisch-Chats, Direkt- und Flohmarkt-Nachrichten, Push-Abos), '
        '<b>3. Anmeldedaten</b> (nach der Abrechnung; Name und E-Mail bleiben nur bei Einwilligung für Einladungen), <b>4. Pinnwand-Daten</b> (wenn die Statistik nicht mehr gebraucht wird). Jeder Schritt geht auch <b>automatisch</b> X Tage nach der Con. '
        'Die <b>Reihenfolge ist frei</b>, kein Schritt braucht einen anderen. Nach dem Ende der Con gilt: Nach Schritt 2 lassen sich keine neuen Nachrichten schreiben, nach Schritt 4 kann sich niemand mehr neu auf der Pinnwand eintragen. '
        'Teilnehmer-Konten bleiben, bis jemand sie löscht.',
        'Für die nächste Con: „+ Neue Con“ › „Aus einer Vorlage oder früheren Con“.',
        '<b>Land &amp; Recht</b> (Einstellungen): Deutschland, Österreich, Schweiz, Großbritannien, USA oder ein anderes Land. Danach richten sich Vorlagen, Rechnungen, Kontofelder, Papierformat und Hinweise. Eigene Texte und fertige Rechnungen ändern sich nie. '
        'Je Con unter <b>Verwaltung › Rechtliches</b>: Zahlungsart, Hinweis zum Widerruf und eine Entscheidungshilfe zur <b>Pauschalreise</b>. Was eine Rechtsberatung braucht, ist in der App mit einer Waage gekennzeichnet; Quellen: docs/Rechtsraeume.md.',
        '<b>Meldungen</b> (Pinnwand): Teilnehmende und Gäste können Beiträge melden. Orga oder Admin entscheidet und begründet, die App entfernt nichts von selbst. Eine Vorlage für Pinnwand-Regeln liegt daneben.',
        '<b>Währung</b> unter Einstellungen › Name &amp; Farbschema vor der ersten Zahlung oder Rechnung wählen (EUR, CHF, USD oder GBP). Preise werden nicht umgerechnet. Danach bleibt die Währung gesperrt.',
        '<b>Rechnungen</b> je Con einschalten. Unter Anmeldung › Rechnungen Aussteller und Steuersätze einrichten. Für britische VAT in Fremdwährung den GBP-Kurs mit Datum und Quelle angeben. „Rechnungsvorschau (PDF)“ zeigt den Entwurf ohne Nummernvergabe. PDF-Rechnungen lassen sich mailen und unter „Meine Anmeldung“ herunterladen. Der Kontrollcode dient zum Abgleich auf der Prüfseite.',
        '<b>Gewinn und Verlust je Con</b>: Mit dem Modul <b>Ausgaben</b> erfasst du unter <b>Admin › Ausgaben</b> die Kosten. Die <b>Gewinn- und Verlustrechnung</b> dort stellt Teilnahmebeiträge und bezahlte Ausgaben gegenüber, dazu ein Ausblick mit den offenen Posten – auch zum Drucken.',
        '<b>Gewinn und Verlust über alle Cons</b>: Startseite › <b>Einstellungen › Gewinn &amp; Verlust</b>. Wähle <b>Kalenderjahr</b> oder <b>Geschäftsjahr</b> (mit eigenem Startdatum) und ob Zahlungen nach <b>Zahlungsdatum</b> oder nach <b>Beginn der Con</b> zählen. Die Tabelle „Je Con“ zeigt, was welche Con beigetragen hat. Das ersetzt keine Buchführung.',
        '<b>Einnahmenüberschuss (EÜR) und Buchhaltung</b>: auf derselben Seite oben umschalten. Einnahmen und Ausgaben stehen dann netto da, die Umsatzsteuer getrennt. Vorsteuer trägst du bei der Ausgabe unter „davon Umsatzsteuer“ ein, Zahlungen ans Finanzamt als eigene Kategorie. Für die Steuerberatung gibt es darunter eine <b>Buchungsliste (CSV)</b> und eine <b>DATEV-Datei</b>. Eine Steuererklärung ersetzt das nicht.',
        '<b>Einstellungen › Daten fürs Finanzamt</b> liefert auch für gelöschte Cons ein ZIP mit Übersicht, Zahlungsdaten, Verlauf, Rechnungen, Positionen, archivierten PDFs und Prüfsummen. Eine Frist in Jahren aktiviert die automatische Löschung. Die Löschsperre schützt einzelne Cons. Klärt die Frist mit eurer Steuerberatung.',
        '<b>Datensicherung</b> (Einstellungen › System): Jede Nacht entsteht eine Sicherung, die letzten 7 Tage bleiben. Sie liegt in derselben Datenbank – lade deshalb ab und zu eine herunter, vor allem vor einem Update und direkt vor der Con. Herunterladen und zurückspielen kann nur der Haupt-Admin. Vor dem Zurückspielen siehst du, was dadurch verloren geht. Raumplan-Bilder, Rechnungs-PDFs und Belege sind nicht enthalten.',
        '<b>Störungen</b> (Einstellungen › System): Stürzt die Seite bei jemandem ab oder scheitert eine automatische Aufgabe, steht es dort und im Überblick, ohne persönliche Daten.',
    ])

    # ---------- Häufige Fragen ----------
    y = heading(y, 'Häufige Fragen', 145 * mm)
    y = table(y, [
        ('Jemand hat keine Zugangs-Mail', 'Teilnehmende › Anmeldungen › Anmeldung öffnen › <b>„Zugang erneut schicken“</b>. Ohne Mailversand zeigt der Knopf '
                                          'die Links zum Weitergeben. Begleitpersonen: an ihre eigene Adresse, sonst in der Mail der anmeldenden Person. '
                                          'Rot <b>„Mail prüfen“</b>: Adresse abgelehnt. Ändern unter „Bearbeiten“.'),
        ('Anmelde-Link weg oder abgelaufen', 'Abgelaufenen Link trotzdem antippen oder auf der Pinnwand beim Einloggen „Anmelde-Link per Mail schicken“. Eine Woche vor der Con kommt automatisch ein frischer. Sonst '
                                              '<b>Einstellungen › Teilnehmer-Konten</b> › Zugang zurücksetzen.'),
        ('Ein Menüpunkt fehlt?', 'Vielleicht ist das Modul dazu aus: <b>Con › Module</b>. Sonst findet <b>„Springe zu …“</b> oben im Menü jeden Bereich.'),
        ('PIN vergessen (ohne Konto)', 'Mit E-Mail selbst über „PIN vergessen?“, sonst <b>Pinnwand › Personen &amp; PINs</b> › Person › '
                                       '„Neue PIN setzen“ (persönlich sagen).'),
        ('Pinnwand nur für Angemeldete?', '<b>Pinnwand › Personen &amp; PINs › „Wer darf auf die Pinnwand?“</b>: automatisch (zu, sobald es eine '
                                          'Anmeldung gibt), fest zu oder fest offen. <b>Offen:</b> Jede Person trägt sich mit Name und eigener PIN ein. <b>Zu:</b> Inhalte sehen nur Angemeldete, Orga und Admins, alle anderen „Einloggen“/„Teilnehmen“. Eine PIN brauchen dann nur Helfer und Gäste, die du dort mit „Person anlegen“ einträgst. '
                                          'Wer den Zugang verliert (storniert, gelöscht), fliegt auch aus der Live-Verbindung. Kalender-Links einzelner Partien gehen ohne Anmeldung.'),
        ('Jemand ohne Handy', 'Am Tisch Zahnrad › „Mitspieler verwalten“ › aus der Liste wählen. Nicht in der Liste: erst „Person anlegen“.'),
        ('Falscher Name, Doppeleintrag', '<b>Personen &amp; PINs</b> › Person › „Name ändern“ bzw. „Person löschen“ (Tische der Person bleiben).'),
        ('Mail geht nicht raus', '<b>Einstellungen › E-Mail-Versand</b>: Testmail schicken – die Meldung sagt, was fehlt. Beim Google-Skript: Code kopieren, im Skript ersetzen, als neue Version bereitstellen, <b>„Verbindung prüfen“</b>. Wartende Mails gehen danach von selbst raus, über der Tagesgrenze am nächsten Tag.'),
        ('Eigenes Passwort vergessen', 'Ein anderer Admin bzw. der Haupt-Admin hilft (neuer Einladungslink). Der Haupt-Admin selbst nutzt '
                                       'Startseite › Admin › „Passwort vergessen?“ mit dem Einrichtungscode. Beides beendet auch die Sperre nach Fehlversuchen.'),
        ('Handy mit Authenticator weg', 'Bei der Anmeldung den <b>Wiederherstellungscode</b> statt des App-Codes eingeben, danach Zwei-Faktor neu einrichten.'),
        ('Zahlen vom Vorjahr?', 'Startseite › Einstellungen › <b>Kennzahlen</b> (gesichert, mit Vergleich) und <b>Gewinn &amp; Verlust</b> (Einnahmen und Ausgaben je Jahr).'),
        ('Fehler gefunden, Wunsch?', '<b>Admin › „Bug melden / Wunsch“</b> – möglichst genau beschreiben (was, wo, welches Gerät). Mit E-Mail-Adresse bekommst du direkt eine Antwort.'),
    ], lw=52 * mm)

    y = box(y, 'Sicherheit – bitte immer beachten',
            'Admin-Passwort, Wiederherstellungscode und <b>Orga-Links</b> sind Schlüssel: nie in Gruppen-Chats posten, nicht weitergeben. '
            'Zum Teilen der Pinnwand nur die normale Adresse oder den „Teilen“-Knopf benutzen. Ein verlorener Orga-Link lässt sich unter '
            '<b>Admin › Orga-Links</b> sofort sperren. Fremde Geräte nach der Arbeit mit „Abmelden“ abmelden.')

    finish_page(); c.showPage(); c.save()
    print('Anleitung für Admins: %d Seiten, unten %.1f mm -> %s' % (page[0], y / mm, OUT))


if __name__ == '__main__':
    build()
