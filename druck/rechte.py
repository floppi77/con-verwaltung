"""Übersicht „Wer darf was?“ für alle vier Anleitungen (Deutsch und Englisch) – nur hier pflegen.
Maßgeblich sind die Prüfungen im Server; test/rechte.test.ts ruft sie für Gast, Orga, Admin und Haupt-Admin wirklich auf."""
from build_pdfs import GREEN_DARK, GREEN_SOFT, M, MUTED, SURFACE2, TEXT, W, Paragraph, mm, rounded, style, white

ROLES = {
    'de': [
        ('Haupt-Admin', 'Wer die Con-Verwaltung eingerichtet hat. <b>Es gibt nur einen.</b> Darf alles wie ein Admin, dazu als Einziger: weitere Admins einladen und entfernen, Sicherungen herunterladen, hochladen, löschen und zurückspielen. Sieht den Hinweis „Update verfügbar“. Anmeldung mit <b>Benutzername + Passwort</b>.'),
        ('Admin', 'Plant und verwaltet <b>alle Cons</b>: einrichten, Preise, Zusagen, Rechnungen, Ausgaben, Einladungen, Einstellungen, Konten. Vom Haupt-Admin eingeladen, eigener Benutzername + Passwort (auf Wunsch mit Zwei-Faktor-Code).'),
        ('Orga', 'Hilft <b>vor Ort</b> bei genau einer Con. Bekommt einen <b>Orga-Link</b>, ohne Passwort. Keine Preise, Rechnungen, Einladungen und keine Vorplanung.'),
        ('Küche', 'Bekommt einen <b>Küchen-Link</b> für genau eine Con, ohne Passwort. Sieht nur, was zum Kochen nötig ist, <b>mit oder ohne Namen</b>, und kann nichts ändern. Nach dem Ende der Con zeigt der Link nichts mehr an.'),
        ('Teilnehmende', 'Sehen und ändern nur die <b>eigene Anmeldung</b>. Nach der Zahlung bekommen sie ein <b>Konto</b> für die Pinnwand (ein Tipp auf den Link in der Zugangs-Mail genügt, gilt auch für künftige Cons).'),
        ('Gäste', 'Ohne Konto: Name + 4-stellige PIN. Nur, wenn die Pinnwand für alle offen ist oder die Orga sie als Person anlegt.'),
    ],
    'en': [
        ('Main admin', 'Whoever set up Con-Verwaltung. <b>There is only one.</b> Can do everything an admin can and is the only one who can invite and remove admins and download, upload, delete and restore backups. Sees the “Update available” notice. Signs in with <b>username + password</b>.'),
        ('Admin', 'Plans and manages <b>all cons</b>: setup, prices, acceptances, invoices, expenses, invitations, settings, accounts. Invited by the main admin, own username + password (with a two-factor code if wanted).'),
        ('Organisers', 'Help <b>on site</b> at exactly one con. They get an <b>organiser link</b>, without a password. No prices, invoices, invitations or advance planning.'),
        ('Kitchen', 'Gets a <b>kitchen link</b> for exactly one con, without a password. Sees only what is needed for cooking, <b>with or without names</b>, and cannot change anything. After the end of the con the link shows nothing any more.'),
        ('Participants', 'See and change only their <b>own registration</b>. After payment they get an <b>account</b> for the board (one tap on the link in the access email is enough, also valid for future cons).'),
        ('Guests', 'Without an account: name + 4-digit PIN. Only if the board is open to everyone or the organisers create them as a person.'),
    ],
}
#      Spalten: Küche, Teilnehmende, Orga, Admin, Haupt-Admin
HEAD = {'de': ['Küche', 'Teiln.', 'Orga', 'Admin', 'Haupt-<br/>Admin'], 'en': ['Kitchen', 'Partici-<br/>pants', 'Orga-<br/>nisers', 'Admin', 'Main<br/>admin']}
NOTE = {'de': 'Orga und Admins können auch selbst mitspielen: dafür melden sie sich zusätzlich mit ihrer eigenen Pinnwand-Person an.', 'en': 'Organisers and admins can play too: they also sign in with their own board person.'}
ROWS = [
    ('Personen je Mahlzeit, Allergien, Gerichte, Kochplan und Einkaufsliste ansehen und drucken', 'View and print people per meal, allergies, dishes, cooking plan and shopping list', '10111'),
    ('Eigene Anmeldung ansehen, ändern, stornieren; eigene Datenauskunft', 'View, change and cancel own registration; request own data', '01000'),
    ('Pinnwand: Tische eröffnen, mitspielen, Chat, Nachrichten', 'Board: open tables, join games, chat, messages', '01000'),
    ('Alle Tische bearbeiten; Personen, Räume, Programm, Mitteilungen, Essensabfragen', 'Edit all tables; people, rooms, programme, announcements, meal polls', '00111'),
    ('Anmeldeliste, „bezahlt“ vermerken, stornieren, löschen', 'Registration list, mark as paid, cancel, delete', '00111'),
    ('Ankunft, Zimmerplan, Rundmail', 'Arrival, room plan, group email', '00111'),
    ('Gemeldete Beiträge prüfen und entscheiden', 'Review and decide on reported posts', '00111'),
    ('Con und Anmeldung einrichten, Zeitraum, Zimmerarten, Preise, Tarife, Module', 'Set up con and registration, dates, room types, prices, rates, modules', '00011'),
    ('Zusage und Warteliste, Buchungen ändern, Kontoabgleich', 'Acceptance and waiting list, change bookings, match bank statement', '00011'),
    ('Einladungen, Rechnungen, Ausgaben, Kennzahlen', 'Invitations, invoices, expenses, key figures', '00011'),
    ('Orga-Links und Küchen-Links erstellen und sperren; Protokoll', 'Create and revoke organiser and kitchen links; log', '00011'),
    ('Cons anlegen, veröffentlichen, archivieren, löschen; Daten nach der Con löschen', 'Create, publish, archive and delete cons; delete data after the con', '00011'),
    ('Einstellungen für alle Cons, Konten, Finanzen, „Jetzt sichern“', 'Settings for all cons, accounts, finances, “Back up now”', '00011'),
    ('Admins einladen und entfernen', 'Invite and remove admins', '00001'),
    ('Sicherungen herunterladen, hochladen, löschen, zurückspielen', 'Download, upload, delete and restore backups', '00001'),
]


def rights(c, y, need, lang):
    """Zeichnet die Übersicht als Tabelle; bricht nur zwischen Zeilen um und wiederholt dann den Kopf."""
    cw = 15.6 * mm; x0 = W - M - 5 * cw; lw = x0 - M - 6 * mm
    st, hs = style(9, 'Sans', TEXT, 11.8), style(8.4, 'Sans-Bold', white, 10, alignment=1)

    def head(y):
        rounded(c, M, y - 10 * mm, W - 2 * M, 10 * mm, 8, fill=GREEN_DARK)
        for i, t in enumerate(HEAD[lang]):
            p = Paragraph(t, hs); _, h = p.wrap(cw, 1000); p.drawOn(c, x0 + i * cw, y - 5 * mm - h / 2)
        return y - 10 * mm

    y = head(need(y, 40 * mm))
    for n, (de, en, who) in enumerate(ROWS):
        p = Paragraph(de if lang == 'de' else en, st); _, h = p.wrap(lw, 1000); rh = h + 2.9 * mm
        ny = need(y, rh)
        y = head(ny) if ny != y else y
        if n % 2 == 0: rounded(c, M, y - rh, W - 2 * M, rh, 6, fill=SURFACE2)
        p.drawOn(c, M + 4 * mm, y - 1.5 * mm - h)
        for i, w in enumerate(who):
            mx, my = x0 + i * cw + cw / 2, y - rh / 2
            if w == '1':
                c.setFillColor(GREEN_SOFT); c.circle(mx, my, 2.7 * mm, stroke=0, fill=1)
                c.setStrokeColor(GREEN_DARK); c.setLineWidth(1.5); c.setLineCap(1); c.setLineJoin(1)
                q = c.beginPath(); q.moveTo(mx - 1.2 * mm, my); q.lineTo(mx - .3 * mm, my - 1 * mm); q.lineTo(mx + 1.3 * mm, my + 1.1 * mm); c.drawPath(q)
            else:
                c.setStrokeColor(MUTED); c.setLineWidth(1); c.line(mx - 1 * mm, my, mx + 1 * mm, my)
        y -= rh
    note = Paragraph(NOTE[lang], style(8.4, 'Sans', MUTED, 11)); _, h = note.wrap(W - 2 * M - 8 * mm, 1000); y = need(y, h + 2 * mm)
    note.drawOn(c, M + 4 * mm, y - 1.6 * mm - h)
    return y - h - 7 * mm
