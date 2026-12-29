"""Übersicht „Wer darf was?“ für alle vier Anleitungen (Deutsch und Englisch) – nur hier pflegen.
Maßgeblich sind die Prüfungen im Server; test/rechte.test.ts ruft sie für Gast, Orga, Admin und Haupt-Admin wirklich auf."""
from build_pdfs import GREEN_DARK, GREEN_SOFT, M, MUTED, SURFACE2, TEXT, W, Paragraph, mm, rounded, style, white

ROLES = {
    'de': [
        ('Haupt-Admin', 'Wer die Con-Verwaltung eingerichtet hat. <b>Es gibt nur einen.</b> Darf alles wie ein Admin, dazu als Einziger: weitere Admins einladen und entfernen, Sicherungen herunterladen, hochladen, löschen und zurückspielen. Sieht den Hinweis „Update verfügbar“ und spielt Updates ein. Anmeldung mit <b>Benutzername + Passwort</b>.'),
        ('Admin', 'Plant und verwaltet <b>alle Cons</b>: einrichten, Preise, Zusagen, Rechnungen, Ausgaben, Einladungen, Einstellungen, Konten. Vom Haupt-Admin eingeladen, eigener Benutzername + Passwort (auf Wunsch mit Zwei-Faktor-Code).'),
        ('Orga', 'Hilft <b>vor Ort</b> bei genau einer Con. Bekommt einen <b>Orga-Link</b>, ohne Passwort. Keine Preise, Rechnungen, Einladungen und keine Vorplanung.'),
        ('Küche', 'Bekommt einen <b>Küchen-Link</b> für genau eine Con, ohne Passwort. Sieht nur, was zum Kochen nötig ist, <b>mit oder ohne Namen</b>, und kann nichts ändern. Nach dem Ende der Con zeigt der Link nichts mehr an.'),
        ('Teilnehmende', 'Sehen und ändern nur die <b>eigene Anmeldung</b>. Nach der Zahlung bekommen sie ein <b>Konto</b> für die Pinnwand (ein Tipp auf den Link in der Zugangs-Mail genügt, gilt auch für künftige Cons).'),
        ('Gäste', 'Ohne Konto: Name + 4-stellige PIN. Nur, wenn die Pinnwand für alle offen ist oder die Orga sie als Person anlegt.'),
    ],
    'en': [
        ('Main admin', 'Whoever set up Con-Verwaltung. <b>There is only one.</b> Can do everything an admin can and is the only one who can invite and remove admins and download, upload, delete and restore backups. Sees the “Update available” notice and installs updates. Signs in with <b>username + password</b>.'),
        ('Admin', 'Plans and manages <b>all cons</b>: setup, prices, acceptances, invoices, expenses, invitations, settings, accounts. Invited by the main admin, own username + password (with a two-factor code if wanted).'),
        ('Organisers', 'Help <b>on site</b> at exactly one con. They get an <b>organiser link</b>, without a password. No prices, invoices, invitations or advance planning.'),
        ('Kitchen', 'Gets a <b>kitchen link</b> for exactly one con, without a password. Sees only what is needed for cooking, <b>with or without names</b>, and cannot change anything. After the end of the con the link shows nothing any more.'),
        ('Participants', 'See and change only their <b>own registration</b>. After payment they get an <b>account</b> for the board (one tap on the link in the access email is enough, also valid for future cons).'),
        ('Guests', 'Without an account: name + 4-digit PIN. Only if the board is open to everyone or the organisers create them as a person.'),
    ],
}
#      Spalten: Küche, Teilnehmende, Orga, Admin, Haupt-Admin
HEAD = {'de': ['Küche', 'Teiln.', 'Orga', 'Admin', 'Haupt-<br/>Admin'], 'en': ['Kitchen', 'Partici-<br/>pants', 'Orga-<br/>nisers', 'Admin', 'Main<br/>admin']}
# Hinweis direkt unter der Tabelle (Kasten in allen vier Anleitungen): Er gilt für alle, die leiten – nicht nur für Admins.
PLAY = {
    'de': ('Selbst mitspielen? Geht für Haupt-Admin, Admin und Orga',
           'Wer leitet, kann ganz normal teilnehmen: Tische eröffnen, mitspielen, chatten, Spiele mitbringen. Dafür meldest du dich auf der Pinnwand <b>zusätzlich mit deiner eigenen Person</b> an, '
           'zum Beispiel mit dem Konto aus deiner Anmeldung. Beides gilt gleichzeitig auf demselben Gerät: Oben bleibt die dunkle Leiste zum Leiten, an den Tischen stehst du mit deinem Namen. '
           'Mit dem Admin-Zugang oder dem Orga-Link allein hast du auf der Pinnwand keinen Namen und kannst nur andere an einem Tisch eintragen.'),
    'en': ('Want to play too? Main admin, admins and organisers all can',
           'Whoever is in charge can take part like everyone else: open tables, join games, chat, bring games. To do so, <b>also sign in on the board with your own person</b>, '
           'for example with the account from your registration. Both work at the same time on the same device: the dark bar for managing stays at the top, and at the tables you appear with your name. '
           'With the admin access or the organiser link alone you have no name on the board and can only add others to a table.'),
}
# Steht über der Tabelle, mit denselben Zeichen: 1 = ja, 2 = mit eigener Person, 0 = nein
LEGEND = {'de': [('1', 'Der <b>Haken</b> heißt: gehört zum Zugang.'), ('2', 'Der <b>Kreis</b> heißt: geht mit der eigenen Pinnwand-Person oder der eigenen Anmeldung.'), ('0', 'Der <b>Strich</b> heißt: geht nicht.')],
          'en': [('1', 'A <b>tick</b> means it is part of the access.'), ('2', 'A <b>circle</b> means it is possible with your own board person or your own registration.'), ('0', 'A <b>dash</b> means it is not possible.')]}
# Zeilen: (Deutsch, Englisch, Küche/Teilnehmende/Orga/Admin/Haupt-Admin): 1 = ja, 0 = nein, 2 = mit eigener Person. Zeile mit '' = Zwischenüberschrift
ROWS = [
    ('Selbst teilnehmen', 'Taking part yourself', ''),
    ('Eigene Anmeldung ansehen, ändern, stornieren; eigene Datenauskunft', 'View, change and cancel own registration; request own data', '01222'),
    ('Tische eröffnen, mitspielen, Warteliste, Regeln erklären', 'Open tables, join games, waiting list, explain rules', '01222'),
    ('Tisch-Chat, Nachrichten an andere, Runde suchen', 'Table chat, messages to others, look for a game', '01222'),
    ('Mitgebrachte Spiele und Wunschspiele eintragen', 'Enter games you bring and games you wish for', '01222'),
    ('Flohmarkt: Spiele anbieten und anfragen', 'Flea market: offer games and ask about them', '01222'),
    ('Mein Plan, Kalender-Abo, Benachrichtigungen, Rückfragen zum Essen beantworten', 'My plan, calendar subscription, notifications, answer meal questions', '01222'),
    ('Pinnwand leiten', 'Running the board', ''),
    ('Alle Tische bearbeiten, schließen, löschen; andere eintragen und entfernen', 'Edit, close and delete all tables; add and remove others', '00111'),
    ('Spiele, Wunschspiele und Flohmarkt-Angebote aller ändern und entfernen', 'Change and remove everyone’s games, wishes and flea market offers', '00111'),
    ('Personen anlegen, umbenennen, neue PIN setzen', 'Create and rename people, set a new PIN', '00111'),
    ('Räume, Tischliste, Raumplan, Schnellauswahl', 'Rooms, table list, floor plan, quick selection', '00111'),
    ('Mitteilungen, Programm, Aushang', 'Announcements, programme, notice', '00111'),
    ('Gemeldete Beiträge prüfen und entscheiden', 'Review and decide on reported posts', '00111'),
    ('Essen', 'Meals', ''),
    ('Personen je Mahlzeit, Allergien, Gerichte, Kochplan und Einkaufsliste ansehen und drucken', 'View and print people per meal, allergies, dishes, cooking plan and shopping list', '10111'),
    ('Essensplan, Rückfragen zum Essen, Kochen &amp; Einkaufen und Rezepte bearbeiten', 'Edit meal plan, meal questions on the board, cooking &amp; shopping and recipes', '00111'),
    ('Teilnehmende betreuen', 'Looking after participants', ''),
    ('Anmeldeliste, „bezahlt“ vermerken, stornieren, löschen, Export &amp; Druck', 'Registration list, mark as paid, cancel, delete, export &amp; print', '00111'),
    ('Ankunft, Zimmerplan, Rundmail', 'Arrival, room plan, group email', '00111'),
    ('Zusage und Warteliste, Buchungen ändern, Kontoabgleich', 'Acceptance and waiting list, change bookings, match bank statement', '00011'),
    ('Einladungen verschicken', 'Send invitations', '00011'),
    ('Con planen', 'Planning the con', ''),
    ('Zeitraum, Aussehen, Module, Anmeldung, Zimmerarten, Texte, Preise, Tarife', 'Dates, appearance, modules, registration, room types, texts, prices, rates', '00011'),
    ('Zahlung (Zahlungswege, Konto), Rechtliches, Regeln für die Pinnwand', 'Payment (options, account), legal matters, rules for the board', '00011'),
    ('Rechnungen, Ausgaben, Gewinn &amp; Verlust, Statistiken, Daten fürs Finanzamt', 'Invoices, expenses, profit &amp; loss, statistics, data for the tax office', '00011'),
    ('Orga-Links und Küchen-Links erstellen und sperren; Protokoll', 'Create and revoke organiser and kitchen links; log', '00011'),
    ('Cons anlegen, veröffentlichen, archivieren, löschen; Daten nach der Con löschen', 'Create, publish, archive and delete cons; delete data after the con', '00011'),
    ('Ganze Con-Verwaltung', 'The whole of Con-Verwaltung', ''),
    ('Name, Aussehen, Sprache, Land &amp; Recht, Impressum, E-Mail-Versand', 'Name, appearance, language, country &amp; law, legal notice, email', '00011'),
    ('Teilnehmer-Konten, Datenauskunft, Störungen, „Jetzt sichern“', 'Participant accounts, data requests, incidents, “Back up now”', '00011'),
    ('Updates einspielen (braucht den Zugang zum GitHub-Projekt)', 'Install updates (needs access to the GitHub project)', '00001'),
    ('Sicherungen herunterladen, hochladen, löschen, zurückspielen; Monatssicherungen einschalten', 'Download, upload, delete and restore backups; switch on monthly backups', '00001'),
    ('Verbrauch ansehen', 'See the usage', '00011'),
    ('Verbrauch: Lese-Schlüssel oder eigene Grenzen eintragen', 'Usage: add the read-only token or your own limits', '00001'),
    ('Admins einladen und entfernen', 'Invite and remove admins', '00001'),
]


def mark(c, mx, my, w):
    """Haken (1), Kreis (2) oder Strich (0) um den Mittelpunkt mx, my."""
    if w == '2':
        c.setFillColor(white); c.setStrokeColor(GREEN_DARK); c.setLineWidth(.9); c.circle(mx, my, 2.5 * mm, stroke=1, fill=1)
        c.setFillColor(GREEN_DARK); c.circle(mx, my, .8 * mm, stroke=0, fill=1)
    elif w == '1':
        c.setFillColor(GREEN_SOFT); c.circle(mx, my, 2.7 * mm, stroke=0, fill=1)
        c.setStrokeColor(GREEN_DARK); c.setLineWidth(1.5); c.setLineCap(1); c.setLineJoin(1)
        q = c.beginPath(); q.moveTo(mx - 1.2 * mm, my); q.lineTo(mx - .3 * mm, my - 1 * mm); q.lineTo(mx + 1.3 * mm, my + 1.1 * mm); c.drawPath(q)
    else:
        c.setStrokeColor(MUTED); c.setLineWidth(1); c.line(mx - 1 * mm, my, mx + 1 * mm, my)


def rights(c, y, need, lang):
    """Zeichnet die Zeichenerklärung und darunter die Übersicht als Tabelle; bricht nur zwischen Zeilen um und wiederholt dann den Kopf."""
    cw = 15.6 * mm; x0 = W - M - 5 * cw; lw = x0 - M - 6 * mm
    st, hs = style(9, 'Sans', TEXT, 11.8), style(8.4, 'Sans-Bold', white, 10, alignment=1)

    def head(y):
        rounded(c, M, y - 10 * mm, W - 2 * M, 10 * mm, 8, fill=GREEN_DARK)
        for i, t in enumerate(HEAD[lang]):
            p = Paragraph(t, hs); _, h = p.wrap(cw, 1000); p.drawOn(c, x0 + i * cw, y - 5 * mm - h / 2)
        return y - 10 * mm

    y = need(y, 62 * mm)  # Erklärung, Kopf und die ersten Zeilen bleiben zusammen
    for w, text in LEGEND[lang]:
        p = Paragraph(text, st); _, h = p.wrap(W - 2 * M - 14 * mm, 1000); rh = max(h, 5.4 * mm) + .8 * mm
        mark(c, M + 6 * mm, y - rh / 2, w); p.drawOn(c, M + 12 * mm, y - rh / 2 - h / 2); y -= rh
    y = head(y - 2.4 * mm)
    n = 0
    for k, (de, en, who) in enumerate(ROWS):
        if not who:  # Zwischenüberschrift: nie allein unten auf der Seite
            ny = need(y, 21 * mm); y = head(ny) if ny != y else y; n = 0
            p = Paragraph(de if lang == 'de' else en, style(9.4, 'Sans-Bold', GREEN_DARK, 12)); _, h = p.wrap(W - 2 * M - 8 * mm, 1000)
            p.drawOn(c, M + 4 * mm, y - 3 * mm - h); y -= h + 4.4 * mm; continue
        p = Paragraph(de if lang == 'de' else en, st); _, h = p.wrap(lw, 1000); rh = h + 2.9 * mm
        ny = need(y, rh)
        y = head(ny) if ny != y else y
        if n % 2 == 0: rounded(c, M, y - rh, W - 2 * M, rh, 6, fill=SURFACE2)
        p.drawOn(c, M + 4 * mm, y - 1.5 * mm - h)
        for i, w in enumerate(who):
            mx, my = x0 + i * cw + cw / 2, y - rh / 2
            mark(c, mx, my, w)
        y -= rh; n += 1
    return y - 7 * mm
