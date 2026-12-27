"""Bilder und gemeinsame Abschnitte der vier Anleitungen (Deutsch und Englisch) – nur hier pflegen.
Die Bilder nimmt druck/bilder.pw.mjs aus der Demo-Con auf; alles zusammen: npm run anleitungen."""
from pathlib import Path

from reportlab.lib.utils import ImageReader

from build_pdfs import BORDER, GOLD, GOLD_SOFT, GREEN_DARK, H, M, MUTED, TEXT, W, Paragraph, mm, style

BILDER = Path(__file__).resolve().parent / 'bilder'
GANZ = ('start', 'leiste', 'einstellungen', 'ueberblick', 'updates', 'einrichten', 'assistent', 'mail')  # ganze Seite mit Leiste: volle Breite


class Bilder:
    """Zeichnet Bilder mit Rahmen und Unterschrift; need(y, höhe) bricht bei Bedarf auf die nächste Seite um."""

    def __init__(self, c, need, lang):
        self.c, self.need, self.lang = c, need, lang

    def _bild(self, name, x, y, w, h=None):
        """Oben links bei (x, y); ist h kleiner als das Bild, fällt unten etwas weg. Gibt die Höhe zurück."""
        p = BILDER / (self.lang + '-' + name + '.jpg')
        if not p.exists(): raise SystemExit('Bild fehlt: %s – bitte zuerst „npm run anleitungen“ ausführen.' % p.name)
        img = ImageReader(str(p)); iw, ih = img.getSize(); full = w * ih / iw; h = min(h or full, full); c = self.c
        c.saveState(); q = c.beginPath(); q.roundRect(x, y - h, w, h, 6); c.clipPath(q, stroke=0, fill=0)
        c.drawImage(img, x, y - full, w, full); c.restoreState()
        c.setStrokeColor(BORDER); c.setLineWidth(.9); c.roundRect(x, y - h, w, h, 6, stroke=1, fill=0)
        return h

    def hoehe(self, name, w):
        iw, ih = ImageReader(str(BILDER / (self.lang + '-' + name + '.jpg'))).getSize(); return w * ih / iw

    def breit(self, y, name, text, hoch=92 * mm, w=None):
        """Bild über die ganze Breite (oder schmaler, dann mittig) mit Unterschrift."""
        w = w or (W - 2 * M if name in GANZ else 136 * mm); h = min(self.hoehe(name, w), hoch)
        p = Paragraph(text, style(8.6, 'Sans', MUTED, 11.4)); _, th = p.wrap(w, 1000)
        y = self.need(y, h + th + 5 * mm)
        x = M + (W - 2 * M - w) / 2; self._bild(name, x, y, w, h); p.drawOn(self.c, x, y - h - 1.8 * mm - th)
        return y - h - th - 6.5 * mm

    def handys(self, y, items, teil=.86):
        """Bis zu drei Handy-Bilder nebeneinander: (Name, Überschrift, Text)."""
        gap = 9 * mm; w = (W - 2 * M - 2 * gap) / 3; h = self.hoehe(items[0][0], w) * teil
        tx = [Paragraph('<b>%s</b><br/>%s' % (t, b), style(8.6, 'Sans', TEXT, 11.4)) for _, t, b in items]; th = max(p.wrap(w, 1000)[1] for p in tx)
        y = self.need(y, h + th + 5 * mm); x0 = M + (3 - len(items)) * (w + gap) / 2
        for i, (n, _, _) in enumerate(items):
            x = x0 + i * (w + gap); self._bild(n, x, y, w, h); tx[i].drawOn(self.c, x, y - h - 2 * mm - tx[i].height)
        return y - h - th - 8 * mm


# ---------- Die Leiste oben ----------
LEISTE = {
    'de': {
        'h': 'Die Leiste oben: so findest du dich zurecht',
        't': 'Bist du angemeldet, steht auf jeder Seite ganz oben dieselbe Leiste. Sie liest sich von links nach rechts: <b>Links steht, was für alle Cons gilt. Dann wählst du eine Con, und alles rechts daneben gehört zu genau dieser Con.</b>',
        'c': 'Beispiel: Gewählt ist die „Demo-Con“. Verwaltung, Anmeldungen und Pinnwand öffnen deshalb die Demo-Con. Hell hervorgehoben ist der Bereich, in dem du gerade bist.',
        'r': [('1 · Cons', 'Die Startseite: alle Cons ansehen, anlegen, veröffentlichen und archivieren.'),
              ('2 · Einstellungen', 'Die Grundeinstellungen für alle Cons zusammen, zum Beispiel E-Mail-Versand, Impressum, Admins, Sprache, Datensicherung und Updates.'),
              ('3 · Con-Auswahl', 'Zeigt, welche Con gewählt ist. Antippen öffnet die Liste zum Wechseln, dabei bleibst du im selben Bereich. Zweimal antippen führt an den Anfang der Verwaltung. In der Liste stehen auch „Anmeldeseite (Vorschau)“ und „Neue Con“.'),
              ('4 · Verwaltung', 'Alles, was nur zur gewählten Con gehört: Zeitraum, Anmeldung, Preise, Zimmer, Essen, Pinnwand und mehr. Sie öffnet immer am Anfang, am PC mit dem Überblick, am Handy mit dem Menü.'),
              ('5 · Anmeldungen', 'Die Abkürzung zur Liste der Anmeldungen dieser Con. Du findest sie auch in der Verwaltung unter „Teilnehmende“.'),
              ('6 · Pinnwand', 'Die Pinnwand dieser Con, wie Teilnehmende sie sehen, plus deine Rechte.'),
              ('7 · Abmelden', 'Meldet dich auf diesem Gerät ab. Am Handy steht „Abmelden“ unten in der Con-Auswahl (3).')],
        'o': 'Wer mit einem <b>Orga-Link</b> hilft, sieht in der Leiste nur Verwaltung, Anmeldungen und Pinnwand seiner Con. Teilnehmende sehen die Leiste nicht.'},
    'en': {
        'h': 'The bar at the top: finding your way around',
        't': 'Once you are signed in, the same bar is at the top of every page. It reads from left to right: <b>on the left is what applies to all cons. Then you choose a con, and everything to the right of it belongs to exactly that con.</b>',
        'c': 'Example: “Demo-Con” is selected, so Management, Registrations and Board open the Demo-Con. The area you are in is highlighted.',
        'r': [('1 · Cons', 'The start page with all cons. This is where you create, publish and archive them.'),
              ('2 · Settings', 'The basic settings for all cons together, for example email sending, legal notice, admins, language, backups and updates.'),
              ('3 · Con selection', 'Shows which con is selected. Tap it to open the list; there you switch to another con and stay in the same area. Tapping twice takes you to the start of the management area. The same list has “Registration page (preview)” and “New con”.'),
              ('4 · Management', 'Everything that belongs only to the selected con: dates, registration, prices, rooms, food, board and more. It always opens at the start, on a computer with the overview, on a phone with the menu.'),
              ('5 · Registrations', 'The shortcut to the list of registrations for this con. You will also find it in Management under “Participants”.'),
              ('6 · Board', 'The game table board of this con, as participants see it, plus your rights to edit.'),
              ('7 · Sign out', 'Signs you out on this device. On a phone, “Sign out” is at the bottom of the con selection (3).')],
        'o': 'Anyone helping with an <b>organiser link</b> sees only Management, Registrations and Board of their con in the bar. Participants do not see the bar.'},
}


def leiste(y, B, heading, text, table):
    t = LEISTE[B.lang]
    y = heading(y, t['h'], 120 * mm); y = text(y, t['t']); y = B.breit(y, 'leiste', t['c']); y = table(y, t['r'])
    return text(y, t['o'])


# ---------- Die Pinnwand ----------
PINNWAND = {
    'de': {
        'h': 'Die Pinnwand: das sehen Teilnehmende',
        't': 'Auf der Pinnwand läuft alles rund ums Spielen. Sie ist fürs Handy gemacht, am PC sieht sie genauso aus, nur breiter. Oben wählst du den Tag. Darunter stehen offene Abfragen und das Programm, dann die Tische nach Uhrzeit.',
        'p1': [('h-pinnwand', 'Der Tag auf einen Blick', 'Laufende Partien stehen als schmale Zeile oben, die kommenden nach Uhrzeit darunter.'),
               ('h-neu', 'Tisch eröffnen', 'Spiel, Tag, Uhrzeit, Raum und Plätze. Häufiges liegt in der Schnellauswahl.'),
               ('h-plan', 'Mein Plan', 'Eigene Partien, Essen und Programm als Zeitleiste, auch als Kalender-Abo.')],
        'b1': ['<b>Mitspielen:</b> auf der Karte „Mitspielen“ antippen. Ist der Tisch voll, steht dort „Auf die Warteliste“. Wird ein Platz frei, rückt die erste Person automatisch nach und bekommt Bescheid.',
               '<b>Tisch-Chat:</b> Die Sprechblase sehen nur alle, die am Tisch sitzen, ihn eröffnet haben oder dort die Regeln erklären. Der <b>Briefumschlag</b> schickt dagegen eine Nachricht nur an die Person, die den Tisch eröffnet hat. Das geht auch, ohne mitzuspielen.',
               '<b>Regeln:</b> „Regelerklärer benötigt“ steht auffällig auf der Karte. Wer das Spiel kennt, trägt sich mit einem Tipp ein, auch ohne mitzuspielen.',
               '<b>Finden:</b> Lupe, „Freie Plätze“, „Räume“ und „Runde suchen“ stehen unter den Tagen. Ein Stern am Spielnamen macht es zum Favoriten; dann gibt es auf Wunsch eine Nachricht, sobald ein Tisch dafür entsteht.'],
        's2': 'Spiele, Wunschspiele und Flohmarkt',
        'p2': [('h-spiele', 'Mitgebracht', 'Wer bringt was mit, was ist verleihbar, und wie viele wollen es spielen?'),
               ('h-wunsch', 'Wünsche', 'Spiele, die noch niemand mitbringt. „Bring ich mit“ gibt allen Bescheid, die es wollen.'),
               ('h-markt', 'Flohmarkt', 'Spiele anbieten und anfragen, als reserviert oder verkauft markieren.')],
        'b2': ['<b>Mitgebrachte Spiele</b> trägt jede Person selbst ein, auf Wunsch als „verleihbar“. Dann darf das Spiel auch ohne sie gespielt werden. Bringen mehrere dasselbe mit, steht „2× mitgebracht“ da.',
               '<b>Wunschspiele</b> und „Will ich auch“ gibt es für alle, die angemeldet sind und bezahlt haben. So siehst du früh, welche Spiele fehlen.',
               '<b>Flohmarkt:</b> Fragen laufen als Nachricht in der Pinnwand. Bezahlt und übergeben wird direkt auf der Con, nicht über die App.',
               '<b>Aufräumen:</b> Haupt-Admin, Admin und Orga ändern oder entfernen Einträge anderer unter <b>Verwaltung › Pinnwand › Spiele &amp; Flohmarkt</b>. Spiele und Flohmarkt lassen sich unter <b>Con › Module</b> einzeln ausschalten.'],
        's3': 'Räume, Infos und der Blick als Admin oder Orga',
        'p3': [('h-raeume', 'Räume', 'Welcher Tisch ist wann frei? Auf Wunsch mit Raumplan oder Foto.'),
               ('h-infos', 'Infos', 'Mitteilungen der Orga, Programm und Essenszeiten an einer Stelle.'),
               ('h-admin', 'Als Admin oder Orga', 'Mit der dunklen Leiste oben lassen sich alle Tische bearbeiten.')],
    },
    'en': {
        'h': 'The board: what participants see',
        't': 'Everything around playing happens on the board. It is made for phones; on a PC it looks the same, just wider. Choose the day at the top. Below are open polls and the programme, then the tables by time.',
        'p1': [('h-pinnwand', 'The day at a glance', 'Running games are a slim row at the top, upcoming ones follow by time.'),
               ('h-neu', 'Open a table', 'Game, day, time, room and places. Frequent games are in the quick selection.'),
               ('h-plan', 'My plan', 'Your games, meals and programme as a timeline, also as a calendar subscription.')],
        'b1': ['<b>Joining:</b> tap “Join” on the card. If the table is full, it says “Join waiting list”. When a place becomes free, the first person moves up automatically and is notified.',
               '<b>Table chat:</b> only those who sit at the table, opened it or explain the rules there see the speech bubble. The <b>envelope</b> sends a message only to the person who opened the table. That works without joining, too.',
               '<b>Rules:</b> “Rules explainer needed” stands out on the card. Anyone who knows the game signs up with one tap, even without playing.',
               '<b>Finding games:</b> the search, “Free places”, “Rooms” and “Find a game” are below the days. A star next to the game name makes it a favourite; if you like, you get a message as soon as a table for it is opened.'],
        's2': 'Games, wishes and flea market',
        'p2': [('h-spiele', 'Brought along', 'Who brings what, what may be borrowed, and how many want to play it?'),
               ('h-wunsch', 'Wishes', 'Games nobody brings yet. “I’ll bring it” tells everyone who wants to play it.'),
               ('h-markt', 'Flea market', 'Offer games, ask about them, mark them as reserved or sold.')],
        'b2': ['<b>Games you bring</b> are entered by each person, if they like as “lendable”. Then the game may be played without them. If several people bring the same game, it says “brought 2×”.',
               '<b>Wishes</b> and “Me too” are available to everyone who has registered and paid. This shows you early on which games are missing.',
               '<b>Flea market:</b> questions are sent as a message on the board. Payment and handover happen in person at the con, not through the app.',
               '<b>Tidying up:</b> main admin, admins and organisers change or remove other people’s entries under <b>Management › Board › Games &amp; flea market</b>. Games and flea market can be switched off separately under <b>Con › Modules</b>.'],
        's3': 'Rooms, infos and the view as admin or organiser',
        'p3': [('h-raeume', 'Rooms', 'Which table is free when? With a floor plan or photo if you like.'),
               ('h-infos', 'Infos', 'Announcements, programme and meal times in one place.'),
               ('h-admin', 'As admin or organiser', 'With the dark bar at the top you can edit all tables.')],
    },
}


def pinnwand(y, B, heading, sub, text, bullets):
    t = PINNWAND[B.lang]
    y = heading(y, t['h'], 130 * mm); y = text(y, t['t']); y = B.handys(y, t['p1']); y = bullets(y, t['b1'])
    y = sub(y, t['s2'], 125 * mm); y = B.handys(y, t['p2'], .8); y = bullets(y, t['b2'])
    y = sub(y, t['s3'], 115 * mm); return B.handys(y, t['p3'], .8)


# ---------- Updates einspielen ----------
UPDATES = {
    'de': {
        'h': 'Updates einspielen',
        't': 'Neue Versionen bringen Verbesserungen und schließen Sicherheitslücken. Gibt es eine, sieht der Haupt-Admin oben auf jeder Seite <b>„Update verfügbar“</b>. Auf der Startseite steht dann dieser Hinweis mit beiden Schritten:',
        'c': 'Startseite mit Update-Hinweis: erst sichern, dann die neue Version holen. „Was neu ist“ zeigt alle Änderungen.',
        's': [('Daten sichern', '<b>„Jetzt sichern“</b> antippen. Wer mag, lädt die Sicherung danach zusätzlich als Datei herunter.'),
              ('Neue Version holen', '<b>„Update holen (GitHub)“</b> öffnet dein Projekt. Dort <b>„Run workflow“</b> und den grünen Knopf anklicken. Dafür brauchst du den Zugang zum GitHub-Projekt, meist hat ihn der Haupt-Admin. '
                                     'Nur beim ersten Mal: die Adresse des Projekts eintragen, dann <b>„Update-Funktion einrichten (GitHub)“</b> und dort <b>„Commit changes“</b>.'),
              ('Kurz warten und prüfen', 'Nach etwa einer Minute ist der Lauf grün. Cloudflare veröffentlicht die neue Version dann von selbst (1–3 Minuten). Unter <b>Einstellungen › System › Updates</b> steht, welche Version läuft.')],
        'bt': 'Gut zu wissen', 'b': 'Daten, Einstellungen und Bilder bleiben erhalten. Spiele <b>während einer laufenden Con</b> keine Updates ein. Geht etwas schief: in Cloudflare unter <b>Deployments</b> zur vorigen Version zurück, die Daten holst du unter <b>Datensicherung</b> zurück.',
    },
    'en': {
        'h': 'Installing updates',
        't': 'New versions bring improvements and close security holes. If there is one, the main admin sees <b>“Update available”</b> at the top of every page. The start page then shows this notice with both steps:',
        'c': 'Start page with the update notice: back up first, then get the new version. “What’s new” lists all changes.',
        's': [('Back up your data', 'Tap <b>“Back up now”</b>. If you like, also download the backup as a file afterwards.'),
              ('Get the new version', '<b>“Fetch update (GitHub)”</b> opens your project. Click <b>“Run workflow”</b> there and then the green button. This needs access to the GitHub project, which usually the main admin has. '
                                      'Only the first time: enter the address of the project, then <b>“Set up the update function (GitHub)”</b> and <b>“Commit changes”</b> there.'),
              ('Wait a moment and check', 'After about a minute the run is green. Cloudflare then publishes the new version by itself (1–3 minutes). <b>Settings › System › Updates</b> shows which version is running.')],
        'bt': 'Good to know', 'b': 'Data, settings and pictures are kept. Do not install updates <b>while a con is running</b>. If something goes wrong: go back to the previous version in Cloudflare under <b>Deployments</b>, and restore your data under <b>Backups</b>.',
    },
}


def updates(y, B, heading, text, step, box):
    t = UPDATES[B.lang]
    y = heading(y, t['h'], 95 * mm); y = text(y, t['t']); y = B.breit(y, 'updates', t['c'], 78 * mm)
    for i, (a, b) in enumerate(t['s']): y = step(y, i + 1, a, b)
    return box(y - 2 * mm, t['bt'], t['b'], fill=GOLD_SOFT, color=GOLD)
