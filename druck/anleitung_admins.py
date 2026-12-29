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
from anleitung_teile import Bilder, leiste, pinnwand, updates  # noqa: E402
from rechte import PLAY, ROLES, rights  # noqa: E402

REPO = 'https://github.com/floppi77/con-verwaltung'
VERSION = __import__('json').loads((ROOT / 'package.json').read_text())['version']  # Stand, mit dem das PDF erzeugt wurde
OUT = ROOT / 'docs' / 'Anleitung-Admins.pdf'


def build():
    c = canvas.Canvas(str(OUT), pagesize=A4)
    c.setTitle('Con-Verwaltung: Anleitung für Admins'); c.setAuthor('Con-Verwaltung'); c.setSubject('Version ' + VERSION)
    BOTTOM = 22 * mm
    page = [1]
    logo = logo_image(ROOT / 'public' / 'logo-512.png')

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

    B = Bilder(c, need, 'de')

    # ---------- Seite 1: Worum es geht ----------
    y = header(c, logo, 'Anleitung für Admins', 'Die Con-Verwaltung bedienen', 'Für neue Admins: vom ersten Anmelden bis nach der Con')
    y -= 8 * mm
    y = text(y, 'Die Con-Verwaltung organisiert eure Brettspiel-Con an einem Ort: die <b>Anmeldung</b> (mit Zimmern, Essen, Kosten und Warteliste), '
                'die <b>Spieltisch-Pinnwand</b> (Tische eröffnen, mitspielen, Mitteilungen, Rückfragen zum Essen, Spiele und Flohmarkt) und alles, '
                'was die Orga dafür braucht. Du musst nichts installieren, alles läuft im Browser am PC und am Handy. '
                'Diese Anleitung erklärt, wo du was findest und wie eine Con typischerweise abläuft. Oben lässt sich die Oberfläche mit dem Sprachknopf '
                'zwischen Deutsch und Englisch umschalten; als Admin stellst du unter <b>Einstellungen › Auftritt › Sprache</b> die Sprache für alle ein.', 10)

    y = heading(y, 'Drei Teile, die du kennen solltest')
    y = table(y, [
        ('Startseite', 'Die Adresse eurer Con-Verwaltung (z. B. <b>con-verwaltung.…workers.dev</b>). Hier stehen alle Cons. Als Admin legst du '
                       'hier neue Cons an und veröffentlichst und archivierst sie. Was für alle Cons gilt (E-Mail-Versand, Admins, Konten), steht unter <b>„Einstellungen“</b>. Ganz oben dort führt der <b>Einrichtungsassistent</b> Schritt für Schritt durch die Grundeinstellungen.'),
        ('Pinnwand einer Con', 'Die Adresse <b>…/c/&lt;kürzel&gt;</b>, z. B. …/c/spiele-con-2027. Das sehen die Teilnehmenden: Spieltische, '
                               'Infos, Spiele &amp; Flohmarkt. Als Admin kannst du dort jeden Tisch bearbeiten und Leute eintragen.'),
        ('Verwaltung', 'Die Einstellungen einer Con (<b>…/c/&lt;kürzel&gt;/verwaltung</b>). Du kommst über den Knopf <b>„Verwaltung“</b> '
                       'auf der Startseite oder auf der Pinnwand oben über <b>„Verwaltung“</b> hin.'),
    ])

    y = B.breit(y, 'start', 'Die Startseite als Admin: oben die Leiste, darunter alle Cons. „+ Neue Con“ legt eine an.', 72 * mm)

    y = heading(y, 'Wer darf was?')
    y = table(y, ROLES['de'])
    y = rights(c, y, need, 'de')
    y = box(y, *PLAY['de'], fill=GREEN_SOFT, color=GREEN_DARK)

    # ---------- Erste Schritte ----------
    y = heading(y, 'Erste Schritte', 60 * mm)
    y = step(y, 1, 'Einladung annehmen',
             'Der Haupt-Admin schickt dir einen <b>Einladungslink</b> (gilt 7 Tage, nur einmal). Öffnen, einen <b>Benutzernamen</b> '
             '(3–32 Zeichen, ohne Leerzeichen) und ein <b>Passwort</b> (mindestens 10 Zeichen) festlegen. Danach bist du angemeldet.')
    y = step(y, 2, 'Zwei-Faktor-Anmeldung einrichten (dringend empfohlen)',
             'Auf der Startseite unter <b>Einstellungen › Zugang &amp; Konten › Dein Admin-Zugang › „Zwei-Faktor-Anmeldung einrichten“</b> den QR-Code mit einer Authenticator-App '
             'scannen (z. B. Google Authenticator, Microsoft Authenticator, 2FAS, Aegis), Code eingeben. Den <b>Wiederherstellungscode</b> '
             'ausdrucken und sicher weglegen. Damit kommst du rein, falls das Handy weg ist.')
    y = step(y, 3, 'Später und auf anderen Geräten anmelden',
             'Auf der <b>Startseite</b> oben rechts <b>„Admin“</b> oder auf einer Pinnwand ganz unten <b>„Admin-Anmeldung“</b>. '
             'Benutzername, Passwort, Code aus der App. Das Gerät bleibt 30 Tage angemeldet, wenn du dich nicht vorher abmeldest.')
    y = step(y, 4, 'Zurechtfinden',
             'Oben steht auf allen Seiten dieselbe <b>Leiste</b>, der nächste Abschnitt erklärt sie. In der Verwaltung: oben der <b>Überblick</b> („Zu erledigen“, Zahlen), darunter sechs Gruppen zum Aufklappen.')

    y = B.breit(y - 3 * mm, 'ueberblick', 'Die Verwaltung einer Con: links die Gruppen, rechts der Überblick. Jede Zeile unter „Zu erledigen“ führt direkt zur richtigen Stelle.', 64 * mm)
    y = B.handys(y, [('h-verwaltung', 'Verwaltung am Handy', 'Erst die Liste der Gruppen, ein Tipp öffnet den Bereich.'), ('h-admin', 'Pinnwand als Admin', 'Dieselbe Leiste, dazu alle Tische zum Bearbeiten.'), ('h-ankunft', 'Ankunft am Handy', 'Namen antippen genügt, daneben steht das Zimmer.')], .72)

    y = leiste(y, B, heading, text, table)

    # ---------- Startseite ----------
    y = heading(y, 'Die Startseite')
    y = table(y, [
        ('Laufende und kommende Cons', 'Für alle sichtbar. Hier oben auch <b>„+ Neue Con“</b>.'),
        ('Entwürfe', 'Nur Admins und Orga sehen sie. Jede neue Con ist erst ein Entwurf. <b>„Veröffentlichen“</b> macht sie sichtbar.'),
        ('Vergangene Cons', 'Nach dem Ende bleibt eine Con <b>eine Woche</b> für alle sichtbar (z. B. für die Statistik).'),
        ('Archivierte Cons', 'Danach wird sie <b>automatisch archiviert</b>: nur noch Admins sehen sie, alle anderen nur „Diese Con ist vorbei“. '
                             'Auf Wunsch (Einstellungen › System › Archiv) werden archivierte Cons <b>nach 3 Monaten</b> gelöscht; Einwilligungen für Einladungen bleiben in der Einladungsliste.'),
        ('Knöpfe je Con', '<b>Verwaltung</b> · <b>Veröffentlichen</b> / <b>Als Entwurf</b> · <b>Archivieren</b> / <b>Wieder aktiv</b> · '
                          '<b>Löschen</b> (nur mit Eingabe des Kürzels, löscht alles endgültig).'),
        ('Einstellungen', 'Oben in der Leiste: der <b>Name der Seite</b> (Kopfzeile, Browser-Tab), die <b>Farben der Startseite</b> (unter „Name &amp; Farbschema“; sie gelten auch für die Einstellungen, jede Con behält ihre eigenen unter Con › „Name &amp; Aussehen“), die <b>Sprache für alle</b>, E-Mail-Versand und Updates. Fehlt der Mailversand, steht der Hinweis auch auf der Startseite. Gibt es eine neue Version, sieht der Haupt-Admin oben auf jeder Seite <b>„Update verfügbar“</b>.'),
    ])
    y = text(y, 'Eine <b>neue Con</b> legst du mit „+ Neue Con“ an. Du beginnst leer oder mit einer Vorlage, dann folgen Name, Kürzel für die Adresse (z. B. sommertreffen-2027), Zeitraum, '
                'zuletzt per Frage, was die Con nutzt (Pinnwand, Anmeldung, Essen; „Genauer einstellen“ zeigt alle Module). Danach geht es direkt in ihre Verwaltung. Mit Vorlage '
                '(frühere Con oder gesicherte Vorlage) kommen Räume, Aussehen, Module, Anmeldung mit Texten und Preisen, Essensplan und Löschfristen mit (keine Personen, keine Anmeldungen). '
                'Termine rücken um den Abstand der ersten Tage; eine <b>Vorschau</b> zeigt sie vor dem Anlegen. <b>„Als Vorlage sichern“</b> (Startseite, <b>„⋯“</b> an der Con, oder Con › Vorlagen) hebt die Einstellungen auf, auch wenn die Con gelöscht wird. <b>Con › Vorlagen</b> zeigt außerdem, worin sich zwei Cons oder Vorlagen unterscheiden.')

    y = B.breit(y, 'einstellungen', 'Einstellungen: gilt für alle Cons. Der Einrichtungsassistent oben links geht die wichtigsten Punkte der Reihe nach durch.')

    # ---------- Pinnwand ----------
    y = pinnwand(y, B, heading, sub, text, bullets)

    # ---------- Verwaltung ----------
    y = heading(y, 'Die Verwaltung: sechs Gruppen', 50 * mm)
    y = table(y, [
        ('Con', '<b>Ort &amp; Zeitraum</b> (Ort, Beginn, Ende) · <b>Name &amp; Aussehen</b> (Farbschema: 17 Vorlagen mit je drei Farben oder drei eigene, mit Vorschau in Hell und Dunkel; Logo, Favicon) · <b>Module</b> (was diese Con nutzt) · <b>Änderungshistorie</b>.'),
        ('Anmeldung einrichten', '<b>Anmeldung</b> (offen von–bis, Plätze, „Plätze vergibt die Orga“, „Wer darf sich anmelden?“) · '
                                   '<b>Texte</b> (Info, Datenschutz) · <b>Übernachtung &amp; Zimmer</b> · <b>Verpflegung &amp; Preise</b> (auch: einzelne Mahlzeiten abfragen) · <b>Zahlung</b> (Zahlungswege, Konto, Verwendungszweck) · <b>Rechtliches</b>.'),
         ('Teilnehmende', '<b>Anmeldungen</b> · <b>Zimmerplan</b> · <b>Ankunft</b> · <b>Export &amp; Druck</b> · <b>Rundmail</b> · <b>Einladungen</b>.'),
        ('Essen', '<b>Essensplan</b> (Mahlzeiten, Zeiten, Gerichte; <b>Selbstversorger-Con</b>) · '
                   '<b>Küche</b> · <b>Kochen &amp; Einkaufen</b> · <b>Rezeptsammlung</b>.'),
        ('Pinnwand', '<b>Spielräume &amp; Tische</b> („Tische eröffnen ab“, Mitspielen nur während der Con, Felder, Räume) · <b>Schnellauswahl</b> · <b>Personen &amp; PINs</b> (Namensregel, wer darf auf die Pinnwand, '
                        'Person anlegen) · <b>Mitteilungen</b> (auch mit Rückfrage zum Essen) · <b>Programm</b> · <b>Aushang &amp; Orga-Hinweise</b> · <b>Spiele &amp; Flohmarkt</b> (Einträge ansehen, ändern, entfernen).'),
        ('Admin', '<b>Orga-Links</b> · <b>Daten nach der Con</b> · <b>Protokoll</b> (wer hat wann was geändert) · <b>Bug melden / Wunsch</b>. '
                    'Für alle Cons: Startseite › <b>Einstellungen</b> mit den Gruppen <b>Auftritt</b>, <b>Zugang &amp; Konten</b>, <b>Finanzen &amp; Zahlen</b> und <b>System</b> (E-Mail-Versand, Datensicherung, Störungen, Updates, Leistung, Archiv, Protokoll).'),
    ])
    y = B.breit(y, 'aussehen', 'Con › Name &amp; Aussehen: Die Vorschau zeigt jedes Farbschema sofort in Hell und Dunkel, samt den Signalfarben.', 104 * mm)
    y = box(y, 'Speichern nicht vergessen',
            'Bei Formularen (z. B. Zeitraum, Anmeldung, Texte) erscheint unten eine Leiste mit <b>„Speichern“</b> und <b>„Verwerfen“</b>. '
            'Erst „Speichern“ übernimmt die Änderungen. Wechselst du vorher den Bereich, fragt die App nach: speichern, ohne Speichern weiter oder zurück. Listen wie Anmeldungen, Ankunft oder Schnellauswahl speichern dagegen sofort.')

    # ---------- Ablauf einer Con ----------
    y = heading(y, 'So läuft eine Con ab', 50 * mm)
    y = sub(y - 3 * mm, 'Monate vorher: Con vorbereiten')
    y = bullets(y, [
        'Con anlegen (Entwurf). Unter <b>Con</b>: <b>Ort &amp; Zeitraum</b> (der Ort gern mehrzeilig als Adresse; steht <b>{Con-Ort}</b> allein in einer Zeile, bleibt er auch in Texten und Mails so), <b>Name &amp; Aussehen</b> (Logo und Favicon als https-Adresse eines Bildes); unter <b>Essen</b> den Essensplan, je Mahlzeit <b>zu einer Uhrzeit</b> oder <b>in einem Zeitraum</b> (Beginn und Ende, z. B. 12:00 bis 13:30). Verschiebst du später den Zeitraum, fragt die App, ob Tische, Programm und Essen mitziehen, gelöscht werden oder bleiben.',
        'Unter <b>Con › Module</b> festlegen, was die Con nutzt (Standard: alles): Pinnwand, Räume, Tisch-Chat, Spiele, Flohmarkt, Statistik, Programm, Mein Plan, Anmeldung, Zimmer, Preise (aus: kostenlos), Konten, '
        'Einladungen, Rundmail, Essen, Kochen &amp; Einkaufen, Rezepte, Protokoll. Jedes hat eine kurze Beschreibung, „Schnell wählen“: Alles / Nur Pinnwand / Schlank / Nur Anmeldung. Die Bereiche sind anfangs zugeklappt, die App merkt sich je Gerät, was du aufklappst. '
        'Ausgeschaltetes verschwindet aus Verwaltung, Pinnwand und Anmeldung; die Daten bleiben. Schaltest du ein <b>Kernmodul</b> wie „Pinnwand“ aus, gehen alle Module mit aus, die es brauchen. Du schaltest sie danach einzeln wieder ein. Umschalten darf nur ein Admin.',
        'Unter <b>Pinnwand</b>: <b>Spielräume &amp; Tische</b> (dazu auf Wunsch eine <b>Tischliste</b>; bis zu drei <b>eigene Felder</b> beim Tisch eröffnen, z. B. „Sprache“ oder „Level“), <b>Schnellauswahl</b> (Kneipenquiz, Clocktower, Fillergames, Werwölfe von Düsterwald, '
        'eigene Spiele mit Symbol und Standardwerten), <b>Personen &amp; PINs › Namen auf der Pinnwand</b>: Vor- und Nachname („Anna Al.“) oder nur Nicknamen; den <b>Pinnwand-Namen</b> einer Person kann die Orga dort auch selbst ändern.',
    ])
    y = B.breit(y, 'raeume', 'Pinnwand › Spielräume &amp; Tische: Hier legst du fest, was beim Eröffnen eines Tisches abgefragt wird, geordnet nach Ort, Dauer, Partie, Regeln und eigenen Feldern.', 92 * mm)
    y = bullets(y, [
        'Schalte beim Tisch eröffnen nur die Felder ein, die ihr braucht: Mit vielen Feldern werden das Eröffnen und die Karten unübersichtlich. Damit jemand die Regeln erklären kann, unter <b>Spielräume &amp; Tische › Felder beim Tisch eröffnen</b> die Schalter <b>„Ich erkläre die Regeln“</b> und <b>„Regelerklärer benötigt“</b> einschalten. '
        'Sucht ein Tisch jemanden, steht das gleich auf der Karte. Wer die Regeln kennt, trägt sich dort mit einem Tipp ein, auch ohne mitzuspielen. Dann steht auf der Karte „Regeln werden erklärt“, und alle am Tisch bekommen eine Benachrichtigung (wenn eingeschaltet).',
        'Zum Schluss <b>„Veröffentlichen“</b> (Startseite); die <b>Vorabprüfung</b> zeigt vorher, was noch fehlt.',
    ])
    y = sub(y, 'Anmeldung öffnen')
    y = bullets(y, [
        '<b>Wo übernachten die Gäste?</b> (Anmeldung einrichten › Übernachtung &amp; Zimmer) <b>„Wir bieten Zimmer an“</b> oder <b>„Jeder kümmert sich selbst darum“</b>. Im zweiten Fall braucht es keine Zimmer: Alle melden sich nur für Tage an, das Formular spricht von „Teilnahme“, und die Höchstzahl steht bei <b>„Plätze pro Tag“</b>.',
        '<b>Wie viele Plätze gibt es?</b> <b>„Aus den Zimmern berechnen“</b> zählt die Belegung der angelegten Zimmer. Ohne Zimmer sind es 0 Plätze, die Seite warnt dann. <b>„Gesamtzahl eintragen“</b> passt, wenn die Plätze feststehen, die Zimmer aber noch nicht, etwa bei zwei Häusern: Die Anmeldung zählt bis zu dieser Zahl, es gilt ein Preis für alle, und die Zimmer legst du später an und verteilst sie im Zimmerplan.',
        '<b>Zimmerarten</b> haben eine <b>Belegung</b> (Personen pro Zimmer) '
        'und <b>Betten</b> (höchstens, z. B. 5-Bett-Zimmer mit Belegung 2: im Zimmerplan von Hand bis 5). Schalter <b>„Zimmerart bei der Anmeldung wählen“</b>: '
        'aus = Gäste wählen nur „Übernachtung“, es gilt ein Preis pro Nacht, die Zimmer ordnest du zu. Zimmerarten mit Anzahl legst du trotzdem an, oder du trägst eine Gesamtzahl ein. Zimmerwünsche, Geschlecht und Rauchen kann ein Admin abschalten.',
        'Wer mehrere Personen anmeldet, wird direkt nach den <b>Zimmerwünschen</b> gefragt, also wer mit wem in ein Zimmer möchte: alle zusammen, getrennt oder selbst aufgeteilt. Die Antwort ist freiwillig. Für Personen aus anderen Anmeldungen gibt es das Feld „Wunsch-Zimmerpartner“.',
        'Unter <b>Anmeldung</b> stellst du die <b>Tagesgäste pro Tag</b> ein (getrennt von der Übernachtung; ohne Übernachtung heißt das Feld „Plätze pro Tag“). Dazu gehört der Schalter <b>„Plätze vergibt die Orga“</b> (Standard). Ist das aus, wird automatisch '
        'angemeldet, solange Übernachtungs- bzw. Tagesplätze frei sind, danach <b>Warteliste</b> bis zur eingestellten Zahl (0 = keine); ist auch sie voll, '
        'zeigt die Anmeldeseite „ausgebucht“. Vergibt die Orga die Plätze, ist die Zahl ein Richtwert mit Warnung.',
        'Unter <b>Verpflegung &amp; Preise</b> (ohne Verpflegung nur <b>„Preise“</b>) stehen alle Preise: Übernachtung je Zimmerart oder einer für alle; Verpflegung „immer dabei“ = ein Preis inkl., „wählbar“ = ohne und mit, „keine“ = ohne (für Übernachtung und Tagesgäste getrennt), dazu frei benannte <b>Tarife</b> (z. B. „Vereinsmitglied“ −5 € pro Nacht, „Kind“ −50 %).',
        'Unter <b>Zahlung</b> wählst du die <b>Zahlungswege</b> (mehrere möglich: Überweisung mit QR-Code für die Banking-App in Euro und der Schweiz, PayPal mit fertigem Betrag im Link, Wero, Karte, eigene wie SEPA-Lastschrift). Die App ist keine Kasse: Über Bargeld führt ihr eigene Aufzeichnungen außerhalb der App oder nutzt eine zugelassene Kasse. Die <b>Kontodaten</b> trägst du nur bei „Überweisung“ ein, die App zeigt sie von selbst in der Zusage und unter „Meine Anmeldung“. Beim <b>Verwendungszweck</b> legst du nur den Anfang fest: Die Nummer der Anmeldung setzt die App immer dazu, auf Wunsch auch den Namen („SPIEL27-0042 Anna Fliege“). Die <b>Zahlungsinfo</b> ist nur für zusätzliche Hinweise, etwa eine Frist. Zahlungseingänge tragt ihr selbst ein.',
        'Zahlungen per <b>Karte</b> mit Kredit- und Debitkarten laufen über den <b>Zahlungslink</b> eines Anbieters wie Stripe, SumUp oder Mollie. Das Konto dort legt ihr selbst an, der Anbieter behält eine Gebühr ein. Bei Stripe setzt die App Betrag und Anmeldenummer in den Link; legt ihn dort mit frei wählbarem Betrag an. Bei anderen tippen Teilnehmende den Betrag ein. Vergleicht beim Eingang den Betrag.',
        'Ein <b>Rabatt für einen Zahlungsweg</b> ist bei jedem Weg möglich, in Prozent vom ganzen Preis oder als fester Betrag einmal je Anmeldung. Sobald ein Weg Rabatt hat, fragt die Anmeldung „Wie möchtest du bezahlen?“ und rechnet ihn gleich mit. Die Zusage nennt dann nur den gewählten Weg. Bis zur Zahlung lässt er sich ändern, von Teilnehmenden unter „Meine Anmeldung“ und von Admins unter „Anmeldung bearbeiten“. Aufschläge gibt es nicht, sie sind meist verboten.',
    ])
    y = B.breit(y, 'zahlung', 'Anmeldung einrichten › Zahlung: Kontodaten und Verwendungszweck stehen direkt bei „Überweisung“.', 112 * mm)
    y = bullets(y, [
        'Unter <b>Texte</b> stehen Infotext und <b>Datenschutzhinweis</b> (Vorlage: docs/Datenschutz-Vorlage.md, englisch Privacy-Template.md). ',
        '<b>„Datenschutz-Vorlage einfügen“</b> setzt die Vorlage ins Feld; die offenen [Stellen] sind farbig hinterlegt, „Zur nächsten offenen Stelle“ springt hin. Danach alles in [eckigen Klammern] ausfüllen oder streichen; vieles (Abfragen, Tarife, Mail-Anbieter, Fristen) setzt die App über Platzhalter aus den Einstellungen ein. <b>Alle Vorlagen sind Vorschläge und keine Rechtsberatung.</b> Das bestätigst du vor dem Einfügen. Oben im Text steht dazu eine Zeile in [eckigen Klammern], die du erst löschst, wenn der Text geprüft ist. ',
        'Platzhalter wie <b>{Con}</b>, <b>{Startdatum}</b>, <b>{Enddatum}</b>, <b>{Preise}</b> oder <b>{Löschung Anmeldedaten}</b> setzt die App beim Anzeigen ein. So passen die Texte auch nach „Neue Con aus Vorlage“. '
        'Zu sehen sind zuerst die häufigsten, <b>„Alle …“</b> zeigt den Rest. Antippen zeigt, was eingesetzt wird, in welches Feld und an welche Stelle; <b>„übernehmen“</b> fügt ihn ein (oder „direkt einfügen“ ankreuzen), und <b>„Vorschau“</b> zeigt die Texte so, wie Teilnehmende sie sehen, unter „In E-Mails“ auch die ganze Zusage-Mail.',
        'Bei <b>„Wer darf sich anmelden?“</b> wählst du <b>Alle</b> (wer die Adresse kennt), <b>Nur mit Einladung</b> oder <b>Erst Einladung, dann alle</b>. Bei Letzterem öffnet sich ab „Für alle offen ab“ '
        'die Anmeldung von selbst für die restlichen Plätze; vorher bekommen Eingeladene ohne Anmeldung eine <b>Erinnerung</b> (eine oder mehrere: 1 Woche, 3 Tage, 2 Tage, 1 Tag). Ohne Einladungslink sieht man nur einen Hinweis (mit „Einladung verloren?“); '
        'eine Einladung gilt für eine Anmeldung. Die Orga kann immer selbst eintragen.',
        '<b>„Anmeldung ist offen“</b> einschalten und die Adresse <b>…/c/&lt;kürzel&gt;/anmeldung</b> verteilen (bei „Nur mit Einladung“: Einladungen verschicken). '
        'Darunter zeigt <b>„Stand“</b>, was Teilnehmende gerade sehen: offen bis …, öffnet am …, nur mit Einladung oder „noch Entwurf“.',
    ])
    y = B.handys(y, [('h-anmeldung', 'Das Formular', 'Vier kurze Schritte: Kontakt, Aufenthalt, Essen, Abschluss.'), ('h-zimmerwahl', 'Wer mit wem ins Zimmer?', 'Ab zwei Übernachtenden: egal, alle zusammen oder selbst aufteilen, auch „zwei zusammen, dritter egal“.'), ('h-meine', 'Nach der Zusage', '„Meine Anmeldung“ zeigt Betrag, Zahlungsart und den fertigen Verwendungszweck.')], .8)
    y = bullets(y, [
        '<b>Einladungen</b> (unter Teilnehmende) gehen an frühere Teilnehmende (nur mit deren Einwilligung; wählbar: letzte Con, alle früheren Cons oder eine bestimmte) oder von Hand an einzelne Adressen (auch aus einer <b>Excel- oder CSV-Datei</b>, Vorlage unter „Welches Format?“; <b>„Mailvorschau ansehen“</b> zeigt die Mail; auf der Prüfseite steht, <b>wer die Einladung bekommt</b>. Einzelne Personen lassen sich dort abwählen). '
        'Setz den Haken <b>„Helfer, ohne Kosten“</b>, wenn jemand nichts zahlen soll (Begleitpersonen zahlen normal). Vor dem Versand zeigt eine <b>Prüfseite</b>, was die Anmeldung abfragt '
        '(mit „ändern“) und was noch fehlt; erst dort „Jetzt … verschicken“.',
    ])
    y = sub(y, 'Anmeldungen in drei Schritten bearbeiten', 40 * mm)
    y = step(y, 1, 'Zu entscheiden',
             'Wer sich anmeldet, bekommt nur eine <b>Eingangsbestätigung</b> (ohne Zahlungsinfos). In <b>Teilnehmende › Anmeldungen</b> steht die '
             'Anmeldung unter „Zu entscheiden“. Allergien sind mit <b>„Allergie!“</b> (Ähren-Symbol) markiert.')
    y = B.breit(y - 2 * mm, 'anmeldungen', 'Teilnehmende › Anmeldungen: Die Zahlen oben filtern die Liste. Links anhaken, dann erscheinen unten „Zusage“ und „Warteliste“.', 104 * mm)
    y = step(y, 2, 'Zusage oder Warteliste',
             'Links anhaken, wer kommen kann, dann unten <b>„Zusage“</b>; wer nicht mehr passt: <b>„Warteliste“</b>. Es öffnet sich ein Fenster mit dem Mailtext. '
             'Die Texte sind vorausgefüllt und lassen sich als <b>Textbaustein</b> speichern. <b>{Zahlung}</b> setzt Betrag, Verwendungszweck '
             'und Zahlungstext ein. Helfer bekommen „nichts zu überweisen“. Stehen mehr Personen auf der Warteliste als eingestellt, warnt das Fenster; weitermachen geht trotzdem.')
    y = B.breit(y - 2 * mm, 'zusage', 'Das Fenster zur Zusage: Der Text ist vorausgefüllt, {Zahlung} setzt Betrag, Konto und Verwendungszweck ein.', 104 * mm)
    y = step(y, 3, 'Bezahlt',
             'Ist das Geld da: bei der Anmeldung <b>„Bezahlt“</b> einschalten. Dann geht automatisch die <b>Zahlungsbestätigung mit dem '
             'Pinnwand-Zugang</b> raus (ein Link, der direkt anmeldet).')
    y = bullets(y, [
        'Meldet ein Kasten über der Liste Anmeldungen mit dem <b>Betrag 0 €</b>, war beim Anmelden noch kein Preis eingetragen. Trage ihn unter „Verpflegung &amp; Preise“ ein und tippe auf <b>„Mit jetzigen Preisen nachrechnen“</b>. Ohne Betrag gibt es keine Rechnung.',
        'In der Anmeldung gibt es je Person den Schalter <b>„Helfer, ohne Kosten“</b>. Diese Person zahlt nichts, die übrigen zahlen normal. Der Zugang geht an alle zusammen, sobald nichts mehr offen ist.',
        'Nur Admins: In den Anmeldungen <b>„Kontoauszug abgleichen“</b> wählen, dann die CSV-Datei deiner Bank wählen. Die App ordnet Zahlungen nach Nummer, Name und Betrag zu. Gebucht wird erst, was du geprüft und bestätigt hast. Zeilen, bei denen sie unsicher ist, sind nicht angehakt. Was sie auslässt, etwa Abgänge und Rückbuchungen, zeigt „Nicht berücksichtigte Zeilen ansehen“. Der Auszug bleibt auf deinem Gerät, doppelt einlesen bucht nichts doppelt.',
        'Gelöschte Anmeldungen liegen 30 Tage unter „Mehr Filter“ › <b>„Papierkorb“</b>. <b>„Zurückholen“</b> bringt sie mit Zahlung, Zimmer und Link zurück. Wer die eigene Anmeldung selbst löscht, ist sofort ganz weg.',
        'Die Stornoregel (Anmeldung › „Kostenlos stornieren bis“, dazu „Danach gilt“) steht auf der Anmeldeseite, in Zusage, Zahlungsbestätigung und beim Stornieren. '
        'Storniert jemand nach dem Bezahlen, zeigt die Anmeldung <b>„Rückzahlung fällig“</b> (vor der Frist) bzw. „nach der Frist“; überweisen musst du selbst, dann '
        '<b>„Zurückgezahlt“</b> anhaken (auch Teilbetrag, mit dem Tag der Überweisung; er liegt nie vor dem Zahlungseingang). Filter <b>„Rückzahlung offen“</b>.',
        'Das <b>Briefsymbol</b> neben jeder Anmeldung schickt eine Mail an genau diese Person.',
        '<b>„Datenauskunft“</b> (nur Admins) zeigt alles zu der Person Gespeicherte (Art. 15 DSGVO), auch die Orga-Bemerkung. Erst ansehen, dann verschicken. Teilnehmende fordern sie auch selbst an; unter <b>Einstellungen › Datenauskunft</b> wählst du, ob sie sofort rausgeht oder du erst eine Nachricht bekommst.',
        'Eine <b>Rundmail</b> geht an alle Zugesagten, alle, die noch nicht bezahlt haben, '
        'die Warteliste oder „Zu entscheiden“. Platzhalter wie <b>{Vorname}</b>, <b>{Nummer}</b>, <b>{Con-Datum}</b> werden eingesetzt; '
        'fehlt ein Wert, geht nichts raus und du bekommst eine Meldung. <b>„Mailvorschau ansehen“</b> zeigt die Mail vorher mit einer Beispielperson.',
        '<b>Anmeldung ändern</b> (nur Admins), z. B. eine Nacht weniger: Anmeldung öffnen, <b>„Bearbeiten“</b>, Nacht abwählen, <b>„Speichern und Hinweis schreiben“</b>. Der Betrag wird neu berechnet, die Mail mit „vorher / jetzt“ liegt bereit. Prüfen und abschicken.',
        'Für eine Absage <b>„Stornieren“</b> wählen (Zimmer werden frei). Nachrücken von der Warteliste: anhaken und Zusage schicken, oder <b>„Nachrücken lassen“</b>.',
        'Die Warteliste ordnet sich nach dem Zeitpunkt der Anmeldung. Admins sortieren im Filter „Warteliste“ um: am Griff (sechs Punkte) ziehen oder Griff antippen und Pfeiltasten. <b>„Nach Anmeldezeitpunkt sortieren“</b> stellt die alte Reihenfolge wieder her.',
    ])
    y = sub(y, 'Kurz vor der Con')
    y = bullets(y, [
        'Im <b>Zimmerplan</b> ordnet <b>„Vorschlag machen“</b> alle ohne Zimmer automatisch zu: zuerst so, wie es die Anmeldung wünscht, sonst gemeinsame Anmeldungen und Wunsch-Zimmerpartner zusammen, alle anderen nach Geschlecht (nie gemischt), möglichst auch nach Rauchen. Wer getrennte Zimmer möchte, kommt nie automatisch zusammen; Kinder bleiben bei ihrer Aufsichtsperson. '
        'Vorschlag ansehen, einzelne Zimmer ändern, dann <b>„Vorschlag übernehmen“</b>; erst dann wird gespeichert. Von Hand geht es weiterhin.',
    ])
    y = B.breit(y, 'zimmerplan', 'Teilnehmende › Zimmerplan: „Vorschlag machen“ füllt die Zimmer, geändert wird erst mit „Vorschlag übernehmen“.', 96 * mm)
    y = bullets(y, [
        'In der <b>Küche</b> steht oben je Tag und Mahlzeit, wie viele essen, davon vegetarisch, vegan und mit Allergie; Zeile antippen zeigt, wer. Darunter die Allergien nach Gruppen (z. B. „Nüsse · 4 Personen“) und die Ernährungsformen, jeweils mit Tagen; wer es ist, steht unter <b>„Mehr“</b>. <b>„Mit Namen drucken“</b> listet alle einzeln, <b>„Ohne Namen drucken“</b> zeigt Anzahl und Wortlaut der Angaben, aber nicht, wer es ist, z. B. für eine fremde Küche. Jeder Ausdruck holt vorher den neuesten Stand; die Uhrzeit steht oben auf dem Blatt. Die Gruppen entstehen aus Stichworten, entscheidend ist immer der Wortlaut.',
        '<b>Schwere Allergien</b> klärt ihr vor der Con persönlich mit der Person und der Küche; die Anmeldung bittet Teilnehmende, euch direkt anzusprechen. Unter „Verpflegung &amp; Preise“ kannst du einen <b>Hinweis der Küche</b> eintragen, z. B. was sie kochen kann und was nicht. Er steht in der Anmeldung bei Ernährung und Allergien.',
        'Steht bei einer Allergie oder Ernährungsform „höchstens 2 je Mahlzeit“ und dazu „zusammen 4 verschiedene Personen“, heißt das: Über die ganze Con essen vier vegetarisch, aber nie mehr als zwei bei derselben Mahlzeit, zum Beispiel Tagesgäste an verschiedenen Tagen. Wer mehrere Allergien hat, steht in mehreren Zeilen („1 davon auch: Milch“), zählt aber nur einmal.',
        'Wie gezählt wird, stellen nur Admins unter Essen › Küche um. <b>„Volle Tage“</b> ist voreingestellt: Wer mit Essen angemeldet ist, zählt an jedem Tag, an dem er da ist, bei allen Mahlzeiten aus dem Essensplan. <b>„Genau nach An- und Abreise“</b> zählt Übernachtende erst ab dem Abendessen am Anreisetag und nur bis zum Frühstück am Abreisetag. Bei vollen Tagen gilt: Nur wer bei einer <b>zusätzlich abgefragten Mahlzeit</b> „Nein“ sagt, oder sich in einer Rückfrage auf der Pinnwand abmeldet, fehlt dann bei dieser Mahlzeit.',
    ])
    y = B.breit(y, 'kueche', 'Essen › Küche: oben die Zahlen je Mahlzeit, darunter Allergien und Ernährungsformen mit Tagen.', 112 * mm)
    y = bullets(y, [
        'Mit dem <b>Link für die Küche</b> (Essen › Küche, nur Admins) sieht die Küche eine eigene Seite mit Personen je Mahlzeit, Allergien, Gerichten, Kochplan und Einkaufsliste, ohne Anmeldung und nur zum Ansehen und Drucken. Beim Erstellen wählst du <b>„Ohne Namen“</b> (Anzahlen und Wortlaut der Allergien, reicht meistens) oder <b>„Mit Namen“</b> (auch, wer welche Allergie hat; das sind Gesundheitsdaten). Hat jemand einen Namen mit in die Angabe geschrieben, steht dort ohne Namen „[Name]“ oder „[verdeckt: bitte bei der Orga nachfragen]“. Sieh dann in deiner Küchenansicht nach, was gemeint ist. Kontaktdaten sind ebenfalls verdeckt. <b>Vor dem Weitergeben kurz durchsehen.</b> „So stehen die Allergie-Angaben ohne Namen da“ zeigt den Wortlaut; Spitznamen, Tippfehler und Namen anderer Leute erkennt die App nicht. Mit <b>„Ändern“</b> berichtigen Admins eine Angabe dort, unter „Mehr“ oder in der Anmeldung. Den Link kannst du jederzeit sperren; nach dem Ende der Con zeigt er von selbst nichts mehr an.',
        'Unter <b>Export &amp; Druck</b> gibt es die Teilnehmerliste (mit Kästchen für Ankunft und Schlüssel), Namensschilder (Name und/oder Nickname, wahlweise groß), CSV für Excel. In <b>Anmeldungen</b> und <b>Ankunft</b> filtern die Zahlen oben die Liste per Klick (z. B. Übernachtung, Allergie). In langen Listen stehen seltenere Knöpfe hinter <b>„Mehr“</b>.',
        'Unter <b>Aushang &amp; Orga-Hinweise</b> druckst du den Aushang mit QR-Code zur Pinnwand fürs Haus (immer eine Seite, zeigt nur, was die Con nutzt) und die Orga-Hinweise für Helfer (auf Wunsch mit QR-Code eines Orga-Links). Der Schalter <b>„Mit QR-Code zur Pinnwand“</b> lässt sich ausschalten, wenn alle schon ihren Zugang haben. Dann stehen auf dem Aushang statt des QR-Codes Beginn und Ende, Essenszeiten, Räume und Programm, soweit eingetragen.',
        'Druckst du die Orga-Hinweise mit QR-Code, legt die App dafür selbst einen Orga-Link an, bei jedem Öffnen einen neuen. In der Liste steht dabei, dass er zu einem Ausdruck gehört: Sperrst du ihn, funktioniert der QR-Code auf dem Blatt nicht mehr.',
        'Unter Admin erstellst du <b>Orga-Links</b> für Helfer, mit Bezeichnung, z. B. „Anna“; später mit „Link anzeigen“ wieder abrufbar. Wer den Link öffnet, ist auf dem Gerät im Orga-Modus: Hilfe vor Ort, ohne Preise, Rechnungen, Einladungen und Einrichtung.',
    ])
    y = sub(y, 'Während der Con')
    y = bullets(y, [
        'In der <b>Ankunft</b> (unter Teilnehmende) steht oben, wer noch fehlt. Namen antippen = angekommen, daneben das Zimmer.',
        'Auf der <b>Pinnwand</b> im Admin-Modus: jeden Tisch bearbeiten, schließen, löschen; Mitspieler eintragen und entfernen (die Warteliste rückt nach); über das Zahnrad („Verwalten“) einen Regelerklärer wieder austragen; '
        'beim Kneipenquiz Gruppen auslosen. Alles steht im Verlauf als „von Orga“.',
        '<b>Mitteilungen</b> sind Ansagen an alle, mit Push. Das <b>Programm</b> erscheint in „Infos“, „Mein Plan“ und im Kalender-Abo.',
    ])
    y = B.breit(y, 'programm', 'Pinnwand › Programm: steht für alle in „Infos“, „Mein Plan“ und im Kalender-Abo.', 74 * mm)
    y = bullets(y, [
        'Unter <b>Pinnwand › Spiele &amp; Flohmarkt</b> kannst du mitgebrachte Spiele, Wunschspiele und Angebote durchsuchen, ändern oder entfernen, ohne die Verwaltung zu verlassen. Jedes Spiel hat eine Zeile mit der Zahl der Exemplare („2× mitgebracht“). Eigene Spiele eintragen und Nachrichten schreiben geht auf der Pinnwand.',
    ])
    y = B.breit(y, 'spiele', 'Pinnwand › Spiele &amp; Flohmarkt: mitgebrachte Spiele, Wunschspiele und Angebote an einer Stelle prüfen.', 86 * mm)
    y = bullets(y, [
        '<b>Vor der Con</b> fragt nur die <b>Anmeldung</b> nach dem Essen: wer mitisst, vegetarisch oder vegan, Allergien. Wer mit Essen angemeldet ist, zählt bei allen Mahlzeiten. Isst bei einzelnen nicht jeder mit, zum Beispiel beim Abendessen am Anreisetag oder beim Mittagessen am Abreisetag, wählst du sie unter Anmeldung einrichten › Verpflegung &amp; Preise bei <b>„Zusätzlich Mahlzeiten abfragen“</b> aus. Dann antwortet jede Person, die an dem Tag da ist, mit Ja oder Nein.',
    ])
    y = B.breit(y, 'mahlzeiten', 'Anmeldung einrichten › Verpflegung &amp; Preise: Hier wählst du Mahlzeiten aus, bei denen die Anmeldung nachfragt.', 78 * mm)
    y = bullets(y, [
        '<b>Während der Con</b> fragst du unter Pinnwand › Mitteilungen mit einer <b>Rückfrage zum Essen</b>. Beim Anlegen wählst du, was die Antwort für die Küche bedeutet. <b>„Wer isst mit?“</b>: „Ja“ zählt dazu, „Nein“ zieht ab, ohne Antwort gilt die Anmeldung. <b>„Etwas anderes stattdessen“</b>, z. B. Pizza statt Abendessen: Wer zusagt, zählt bei der Pizza und nicht mehr beim Abendessen. <b>„Zusätzlich“</b>, z. B. Grillen oder Kuchen: eigene Zahl, die Mahlzeiten bleiben, wie sie sind.',
        'Es gilt immer die letzte Antwort, niemand zählt doppelt. In der Küche steht unter der Zahl, wie sie entsteht, z. B. „45 laut Anmeldung, 3 abgemeldet“. Pizza und Grillen haben eine eigene Zeile. Rückfragen aus älteren Versionen haben noch keine Bedeutung. Ein Hinweis unter Mitteilungen bittet dich, sie einmal zu wählen.',
    ])
    y = B.breit(y, 'rueckfrage', 'Pinnwand › Mitteilungen: Rückfrage zum Essen. Zuerst wählst du, was die Antwort für die Küche bedeutet.', 92 * mm)
    y = sub(y, 'Wenn ihr euch selbst verpflegt', 70 * mm)
    y = bullets(y, [
        'Unter <b>Essen › Essensplan</b> „Selbstversorger-Con“ einschalten und je Mahlzeit wählen: gemeinsam kochen, bestellen oder jeder für sich. '
        'In den Rückfragen zum Essen können Teilnehmende dann angeben, dass sie mitkochen oder was sie mitbestellen.',
        'Unter <b>Essen › Kochen &amp; Einkaufen</b> kannst du Kochteams aus den bestätigten Teilnehmenden auswählen (Teamname oder weitere Namen als Freitext), Bestellungen ergänzen und Rezepte für 1–4 Personen eintragen. '
        'Die Einkaufsliste rechnet die Mengen für die jeweilige Zielgruppe hoch (z. B. nur vegan). Allgemeine Einkäufe behalten ihre feste Menge.',
        'Die <b>Rezeptsammlung</b> (unter Essen, für alle Cons) enthält 20 Vorlagen (mit Fleisch, vegetarisch, vegan) und eigene Rezepte, mit Zubereitung und Allergenen je Zutat; '
        'suchen, filtern („ohne Gluten“ …), für beliebig viele Personen ansehen und drucken. Vorlagen ändern (Original wiederherstellbar) oder ausblenden, eigene anlegen. '
        'Dazu eine kleine Kochanleitung und die 14 Hauptallergene. In Kochen &amp; Einkaufen holt <b>„Aus der Rezeptsammlung“</b> ein Rezept in die Mahlzeit.',
        '<b>Einkaufsliste und Kochplan</b> lassen sich drucken: der Kochplan mit Mengen, Allergenen und Zubereitung, die Einkaufsliste mit dem Vorrat (Salz, Öl …) getrennt. '
        'Auf der Pinnwand sehen alle, wer kocht und welche Allergene die Gerichte haben; Bestellwünsche mit Namen sieht nur die Orga.',
    ])
    y = sub(y, 'Nach der Con')
    y = bullets(y, [
        'Eine Woche bleibt die Con für alle sichtbar, dann wird sie automatisch archiviert (nur noch für Admins).',
        '<b>Admin › Daten nach der Con</b> führt in vier Schritten durch das Löschen, jeder wird einzeln bestätigt: <b>1. Sensible Daten</b> (direkt nach der Con: Gesundheitsdaten nach Art. 9 DSGVO wie Allergien, Ernährungsform, Rauchen, '
        'dazu Bemerkungen, Geschlecht, „unter 18“, Zimmerwunsch), <b>2. Private Nachrichten</b> (Tisch-Chats, Direkt- und Flohmarkt-Nachrichten, Push-Abos), '
        '<b>3. Anmeldedaten</b> (nach der Abrechnung; Name und E-Mail bleiben nur bei Einwilligung für Einladungen), <b>4. Pinnwand-Daten</b> (wenn die Statistik nicht mehr gebraucht wird). Jeder Schritt geht auch <b>automatisch</b> X Tage nach der Con. '
        'Die <b>Reihenfolge ist frei</b>, kein Schritt braucht einen anderen. Nach dem Ende der Con gilt: Nach Schritt 2 lassen sich keine neuen Nachrichten schreiben, nach Schritt 4 kann sich niemand mehr neu auf der Pinnwand eintragen. '
        'Teilnehmer-Konten bleiben, bis jemand sie löscht.',
        'Für die nächste Con: „+ Neue Con“ › „Aus einer Vorlage oder früheren Con“.',
    ])
    y = B.breit(y, 'datenschutz', 'Admin › Daten nach der Con: vier Schritte, jeder einzeln oder automatisch.', 96 * mm)
    y = sub(y, 'Recht und Regeln')
    y = bullets(y, [
        'Unter Einstellungen › <b>Land &amp; Recht</b> wählst du Deutschland, Österreich, Schweiz, Großbritannien, USA oder ein anderes Land. Danach richten sich Vorlagen, Rechnungen, Kontofelder, Papierformat und Hinweise. Eigene Texte und fertige Rechnungen ändern sich nie. Darunter gibst du <b>Rechtsform</b> und Steuerstatus an, zum Beispiel Verein oder Privatveranstaltung. Die App macht dazu Vorschläge für Impressum und Rechnungen und übernimmt nur, was du anhakst. Das ist keine Rechtsberatung. '
        'Je Con unter <b>Verwaltung › Rechtliches</b>: Hinweis zum Widerruf und eine Entscheidungshilfe zur <b>Pauschalreise</b>. Sie fragt nach Übernachtung, Beförderung und Extras: Eine gemietete Jugendherberge mit Verpflegung und eigener Anreise spricht dagegen, eine Kreuzfahrt dafür. Alle Vorlagen und Vorschläge der App sind rechtlich ungeprüft. Eine Waage zeigt, wo Beratung besonders wichtig ist; Quellen: docs/Rechtsraeume.md. Beim Impressum (ebenfalls unter Einstellungen) öffnet <b>„Vorschau“</b> ein Fenster und zeigt auch noch nicht gespeicherten Text.',
        'Teilnehmende und Gäste können Beiträge auf der Pinnwand <b>melden</b>. Orga oder Admin entscheidet und begründet, die App entfernt nichts von selbst. Unter <b>„Benachrichtigungen auf diesem Gerät“</b> schaltest du ein, dass dein Handy oder PC sich bei jeder neuen Meldung sofort rührt (Admins für alle Cons, Orga-Links für ihre Con). Eine Vorlage für Pinnwand-Regeln liegt daneben.',
    ])
    y = sub(y, 'Geld, Rechnungen und Steuer')
    y = bullets(y, [
        'Die <b>Währung</b> unter Einstellungen › Name &amp; Farbschema vor der ersten Zahlung oder Rechnung wählen (EUR, CHF, USD oder GBP). Preise werden nicht umgerechnet. Danach bleibt die Währung gesperrt.',
        '<b>Finanzfunktionen bestätigen:</b> Schaltest du das Modul Rechnungen ein, bestätigt ein Admin einmal für alle Cons, dass er Steuersätze, Rechnungen und Auswertungen selbst prüft. Vorher entsteht keine Rechnung. Mit „Hinweis ansehen“ öffnest du ihn später wieder. „Was die App nicht kann und bekannte Fehler“ öffnet Umfang, Grenzen und die Fehlerliste früherer Versionen direkt in der App.',
        '<b>Preise ändern:</b> Neue Preise gelten für neue Anmeldungen. Wer schon angemeldet ist, behält seinen Preis, bis sich seine Buchung ändert. Die Steuer früherer Zahlungen bleibt in der Auswertung stehen.',
        'Schalte <b>Rechnungen</b> je Con ein. Unter Anmeldung › Rechnungen Aussteller und Steuersätze einrichten. Gelten für Zimmer, Speisen, Getränke oder Programm verschiedene Sätze, schalte dort <b>Preise nach Leistungen aufteilen</b> ein: Du trägst die Anteile je Nacht oder Tag ein, Beispiele zeigen das Ergebnis, der Preis bleibt gleich. Getränke gehen als Anteil in % oder als fester Betrag. Bis zu fünf weitere Leistungen benennst du selbst, zum Beispiel ein Shuttle. Kaufst du Zimmer oder Essen ein und verkaufst sie im eigenen Namen weiter, gibt es für Deutschland und Österreich <b>Nur die Marge (Reiseleistungen)</b>: Du trägst deine Einkaufskosten ein, die Rechnung bekommt den Pflichthinweis, „Abrechnung der Marge“ vergleicht geplante und tatsächliche Kosten. Was für dich gilt, klärst du mit deiner Steuerberatung. Für britische VAT in Fremdwährung den GBP-Kurs mit Datum und Quelle angeben. „Rechnungsvorschau (PDF)“ zeigt den Entwurf ohne Nummernvergabe. PDF-Rechnungen lassen sich mailen und unter „Meine Anmeldung“ herunterladen. Der Kontrollcode dient zum Abgleich auf der Prüfseite.',
        '<b>Beispielrechnung ansehen</b> zeigt deine Einstellungen als PDF, auch bevor es Anmeldungen gibt und bevor du speicherst. Eine Rechnung braucht einen zugesagten Platz und einen Betrag, auch bei Tagesgästen. Fehlt etwas, nennt die Seite den Grund.',
        'Steht eine Leistung mit <b>0 %</b> auf der Rechnung, trage unter „Steuer“ den Grund ein, etwa „durchlaufender Posten“ bei der Kurtaxe. Änderst du später den Betrag einer Anmeldung, kennzeichnet die Übersicht jede Rechnung, die nicht mehr passt. Storniere sie dann und stelle sie neu aus.',
        '<b>E-Rechnung:</b> Die App erstellt PDF-Rechnungen. Geht eine Rechnung ab 2027 an ein Unternehmen in Deutschland, weist sie dich auf die mögliche Pflicht zur E-Rechnung hin. Klär das mit eurer Steuerberatung.',
        '<b>Steuer ändern:</b> Ist schon Geld eingegangen, für das es noch keine Rechnung gibt, fragt die App, ob die neue Steuer auch dafür gilt, und nennt die Änderung je Jahr. „Nur für neue Zahlungen“ lässt gemeldete Zeiträume unverändert. „Auch für bisherige Zahlungen“ berichtigt eine falsche Einstellung. Ausgestellte Rechnungen ändern sich nie. Ein Storno allein lässt die Auswertung, wie sie war; erst eine neue Rechnung zählt anders, und die App nennt vorher Jahr und Betrag. Wer unter „Land &amp; Recht“ angibt, keine Umsatzsteuer auszuweisen, kann keine Rechnung mit Steuer erstellen.',
        '<b>Rechnungen verschicken:</b> Mit „Mehrere erstellen“ siehst du je Rechnung Empfänger, Betrag und Steuer und öffnest über „Ansehen“ die Vorschau. Auffällige stehen oben und sind nicht angehakt, zum Beispiel bei einem von Hand festgelegten Betrag. Prüfe sie vorher, denn eine erstellte Rechnung lässt sich nur noch stornieren. Jede erstellte Rechnung steht sofort unter „Meine Anmeldung“ zum Herunterladen. Eine Mail geht nur raus, wenn du „Gleich per Mail mit PDF schicken“ anhakst oder später „Per Mail senden“ antippst. Automatisch geht es auch: Bei der Zusage (Rechnung mit Zahlungsfrist) oder beim Zahlungseingang (Rechnung nennt den gezahlten Betrag) kommt die Rechnung auf deine Liste, und du gibst sie frei. Ohne Freigabe gehen Rechnungen erst raus, wenn du die Beispielrechnung angesehen und bestätigt hast. Änderst du danach Einstellungen, Aussteller oder Preise, warten neue Rechnungen wieder auf dich. In jedem Fall muss bei der Anmeldung eine Rechnungsadresse stehen. Fehlt sie, trägst du sie unter Teilnehmende › Anmeldungen in der aufgeklappten Anmeldung nach.',
    ])
    y = B.breit(y, 'rechnungen', 'Anmeldung einrichten › Rechnungen: ausgestellte Rechnungen, darunter Einstellungen und Aussteller.', 92 * mm)
    y = bullets(y, [
        'Für den <b>Gewinn und Verlust je Con</b> erfasst du mit dem Modul <b>Ausgaben</b> unter <b>Admin › Ausgaben</b> die Kosten und fotografierst den Bon dazu. Die App schlägt den Ausschnitt vor, du kannst ihn ändern und drehen. Hat der Bon keine Nummer, trägt „Keine Nummer auf dem Bon“ ein Kürzel ein. Unter „Belege auslagern“ lädst du Fotos und PDFs herunter und entfernst sie danach aus der Datenbank. Die <b>Gewinn- und Verlustrechnung</b> dort stellt Teilnahmebeiträge und bezahlte Ausgaben gegenüber, dazu ein Ausblick mit den offenen Posten, auch zum Drucken.',
        'Gewinn und Verlust über alle Cons findest du auf der Startseite unter <b>Einstellungen › Gewinn &amp; Verlust</b>. Wähle <b>Kalenderjahr</b> oder <b>Geschäftsjahr</b> (mit eigenem Startdatum) und ob Zahlungen nach <b>Zahlungsdatum</b> oder nach <b>Beginn der Con</b> zählen. Die Tabelle „Je Con“ zeigt, was welche Con beigetragen hat. Mit <b>„Eine Con“</b> siehst du alle Zahlungen einer einzelnen Con, egal in welchem Jahr, samt offenen Posten. Fürs Finanzamt zählt weiter das Jahr. Das ersetzt keine Buchführung.',
    ])
    y = B.breit(y, 'guv', 'Einstellungen › Gewinn &amp; Verlust: alle Cons eines Jahres auf einen Blick (Beispielzahlen).', 84 * mm)
    y = bullets(y, [
        'Zum <b>Einnahmenüberschuss (EÜR) und zur Buchhaltung</b> schaltest du auf derselben Seite oben um. Einnahmen und Ausgaben stehen dann netto da, die Umsatzsteuer getrennt. Vorsteuer trägst du bei der Ausgabe unter „davon Umsatzsteuer“ ein, Zahlungen ans Finanzamt als eigene Kategorie. Bei der Margenbesteuerung kreuzt du bei Zimmer- und Essensrechnungen „Für Übernachtungsgäste eingekauft“ an. Für die Steuerberatung gibt es darunter eine <b>Buchungsliste (CSV)</b> und eine <b>DATEV-Datei</b>. Eine Steuererklärung ersetzt das nicht.',
        '<b>Einstellungen › Daten für die Steuer</b> liefert auch für gelöschte Cons ein ZIP mit Übersicht, Zahlungsdaten, Verlauf, Rechnungen, Positionen, archivierten PDFs und Prüfsummen. Ratenzahlungen stehen dort einzeln, jede an ihrem Tag. Rechnungen einer gelöschten Con kannst du dort einzeln ansehen und stornieren. Eine Frist in Jahren aktiviert die automatische Löschung. Die Löschsperre schützt einzelne Cons. Ist die Frist kürzer als üblich, warnt die App. Klärt sie mit eurer Steuerberatung.',
    ])
    y = sub(y, 'Statistiken')
    y = bullets(y, [
        'Unter <b>Einstellungen › Statistiken</b> wählst du oben, was zählt: alle Cons, eine einzelne oder <b>„Eigene Auswahl …“</b>, zum Beispiel ohne Test-Cons. Der Link „Statistiken dieser Con“ im Überblick führt direkt dorthin. Es sind nur Zahlen, keine Namen.',
        'Der Reiter <b>„Überblick“</b> zeigt Zusagen, Warteliste, Einladungen und was daraus wurde, wie früh sich Leute anmelden, Betten, bezahlte Anmeldungen, Partien und beliebte Spiele. Unter <b>„Details“</b> stehen E-Mails nach Art und Monat, Uhrzeiten, Stunden am Spieltisch, Rekorde. '
        '<b>„Frühere Cons“</b> hält die Zahlen vergangener Cons fest, auch nach dem Löschen der Daten, mit Vergleich. Alles gibt es auch als CSV für Excel.',
    ])
    y = B.breit(y, 'statistik', 'Einstellungen › Statistiken: der Reiter „Überblick“ (Beispielzahlen).', 96 * mm)
    y = sub(y, 'Sicherung und Störungen')
    y = bullets(y, [
        'Bei der <b>Datensicherung</b> (Einstellungen › System) entsteht jede Nacht eine Sicherung, die letzten 7 Tage bleiben. Auf Wunsch schaltet der Haupt-Admin zusätzlich je eine <b>Sicherung pro Monat</b> ein, sie bleibt 6 Monate. Die Datenschutzhinweise passt die App dabei selbst an; selbst formulierte Texte nennt sie dir. Löschst du Daten nach der Con, fallen alle älteren Sicherungen weg. Alle liegen in derselben Datenbank. Lade deshalb ab und zu eine herunter, vor allem vor einem Update und direkt vor der Con. Herunterladen und zurückspielen kann nur der Haupt-Admin. Vor dem Zurückspielen siehst du, was dadurch verloren geht. Raumplan-Bilder, Rechnungs-PDFs und Belege sind nicht enthalten.',
    ])
    y = B.breit(y, 'sicherung', 'Einstellungen › Datensicherung: von Hand sichern, herunterladen, zurückspielen.', 56 * mm)
    y = bullets(y, [
        'Stürzt die Seite bei jemandem ab oder scheitert eine automatische Aufgabe, steht das unter Einstellungen › System › <b>Störungen</b> und im Überblick, ohne persönliche Daten.',
        'Unter Einstellungen › System › <b>Verbrauch</b> siehst du, wie viel bei Cloudflare verbraucht ist, dazu die letzten 7 Tage und die Größe der Datenbank. Den Tarif erkennt die App: Kostenlos zählt der Tag, bei „Workers Paid“ der Abrechnungsmonat. Der Haupt-Admin richtet das einmal ein: „Schlüssel bei Cloudflare anlegen“ antippen, dort bestätigen, Schlüssel kopieren und einfügen. Er darf Statistiken und Abrechnung nur lesen. Auf dem eigenen Server zählt die App selbst mit; Grenzen kannst du dort selbst eintragen.',
    ])
    y = B.breit(y, 'verbrauch', 'Einstellungen › Verbrauch: was heute schon verbraucht ist (Beispielzahlen).', 38 * mm)

    # ---------- Updates ----------
    y = updates(y, B, heading, text, step, box)

    # ---------- Häufige Fragen ----------
    y = heading(y, 'Häufige Fragen', 145 * mm)
    y = table(y, [
        ('Jemand hat keine Zugangs-Mail', 'Teilnehmende › Anmeldungen › Anmeldung öffnen › <b>„Zugang erneut schicken“</b>. Ohne Mailversand zeigt der Knopf '
                                          'die Links zum Weitergeben. Begleitpersonen: an ihre eigene Adresse, sonst in der Mail der anmeldenden Person. '
                                          'Steht dort rot <b>„Mail prüfen“</b>, wurde die Adresse abgelehnt. Ändern unter „Bearbeiten“.'),
        ('Anmelde-Link weg oder abgelaufen', 'Abgelaufenen Link trotzdem antippen oder auf der Pinnwand beim Einloggen „Anmelde-Link per Mail schicken“. Eine Woche vor der Con kommt automatisch ein frischer. Sonst '
                                              '<b>Einstellungen › Teilnehmer-Konten</b> › Zugang zurücksetzen.'),
        ('Ein Menüpunkt fehlt?', 'Vielleicht ist das Modul dazu aus: <b>Con › Module</b>. Sonst findet <b>„Springe zu …“</b> oben im Menü jeden Bereich.'),
        ('PIN vergessen (ohne Konto)', 'Mit E-Mail selbst über „PIN vergessen?“, sonst <b>Pinnwand › Personen &amp; PINs</b> › Person › '
                                       '„Neue PIN setzen“ (persönlich sagen).'),
        ('Pinnwand nur für Angemeldete?', 'Unter <b>Pinnwand › Personen &amp; PINs › „Wer darf auf die Pinnwand?“</b> wählst du automatisch (zu, sobald es eine '
                                          'Anmeldung gibt), fest zu oder fest offen. Ist sie offen, trägt sich jede Person mit Name und eigener PIN ein. Ist sie zu, sehen Inhalte nur Angemeldete, Orga und Admins, alle anderen „Einloggen“/„Teilnehmen“. Eine PIN brauchen dann nur Helfer und Gäste, die du dort mit „Person anlegen“ einträgst. '
                                          'Wer den Zugang verliert (storniert, gelöscht), fliegt auch aus der Live-Verbindung. Kalender-Links einzelner Partien gehen ohne Anmeldung.'),
        ('Jemand ohne Handy', 'Am Tisch Zahnrad › „Mitspieler verwalten“ › aus der Liste wählen. Nicht in der Liste: erst „Person anlegen“.'),
        ('Falscher Name, Doppeleintrag', '<b>Personen &amp; PINs</b> › Person › „Name ändern“ bzw. „Person löschen“ (Tische der Person bleiben, der Name dann als Gastgeber auch).'),
        ('„Server überlastet“ oder „Tageslimit erreicht“', 'Bei „überlastet“ kurz warten, meist versucht es die Seite selbst noch einmal. Das Tageslimit ist eine Grenze des kostenlosen Cloudflare-Tarifs. '
                                       'Bis zur angezeigten Uhrzeit geht nichts mehr, gespeichert bleibt alles. Ohne diese Tagesgrenze: kostenpflichtiger Tarif „Workers Paid“ bei Cloudflare.'),
        ('Mail geht nicht raus', 'Unter <b>Einstellungen › E-Mail-Versand</b> eine Testmail schicken. Die Meldung sagt, was fehlt. Beim Google-Skript: Code kopieren, im Skript ersetzen, als neue Version bereitstellen, <b>„Verbindung prüfen“</b>. Wartende Mails gehen danach von selbst raus, über der Tagesgrenze am nächsten Tag.'),
        ('Eigenes Passwort vergessen', 'Ein anderer Admin bzw. der Haupt-Admin hilft (neuer Einladungslink). Der Haupt-Admin selbst nutzt '
                                       'Startseite › Admin › „Passwort vergessen?“ mit dem Einrichtungscode. Beides beendet auch die Sperre nach Fehlversuchen.'),
        ('Handy mit Authenticator weg', 'Bei der Anmeldung den <b>Wiederherstellungscode</b> statt des App-Codes eingeben, danach Zwei-Faktor neu einrichten.'),
        ('Zahlen vom Vorjahr?', 'Startseite › Einstellungen › <b>Statistiken</b> (Reiter „Frühere Cons“, mit Vergleich) und <b>Gewinn &amp; Verlust</b> (Einnahmen und Ausgaben je Jahr).'),
        ('Fehler gefunden, Wunsch?', 'Unter <b>Admin › „Bug melden / Wunsch“</b> möglichst genau beschreiben (was, wo, welches Gerät). Mit E-Mail-Adresse bekommst du direkt eine Antwort.'),
    ], lw=44 * mm)

    y = box(y, 'Sicherheit: bitte immer beachten',
            'Admin-Passwort, Wiederherstellungscode und <b>Orga-Links</b> sind Schlüssel: nie in Gruppen-Chats posten, nicht weitergeben. '
            'Zum Teilen der Pinnwand nur die normale Adresse oder den „Teilen“-Knopf benutzen. Ein verlorener Orga-Link lässt sich unter '
            '<b>Admin › Orga-Links</b> sofort sperren. Fremde Geräte nach der Arbeit mit „Abmelden“ abmelden.')

    finish_page(); c.showPage(); c.save()
    print('Anleitung für Admins: %d Seiten, unten %.1f mm -> %s' % (page[0], y / mm, OUT))


if __name__ == '__main__':
    build()
