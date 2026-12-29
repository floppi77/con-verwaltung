#!/usr/bin/env python3
"""Erzeugt docs/Guide-Admins.pdf: englische Fassung von druck/anleitung_admins.py (gleiches Layout, gleiche Kapitel).
Bei Änderungen an der deutschen Anleitung hier mitziehen.

Aufruf (im Projektordner):  python3 druck/guide_admins_en.py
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
VERSION = __import__('json').loads((ROOT / 'package.json').read_text())['version']  # version the PDF was generated with
OUT = ROOT / 'docs' / 'Guide-Admins.pdf'


def build():
    c = canvas.Canvas(str(OUT), pagesize=A4)
    c.setTitle('Con-Verwaltung: Guide for admins'); c.setAuthor('Con-Verwaltung'); c.setSubject('Version ' + VERSION)
    BOTTOM = 22 * mm
    page = [1]
    logo = logo_image(ROOT / 'public' / 'logo-512.png')

    def finish_page():
        c.setStrokeColor(BORDER); c.setLineWidth(0.8); c.line(M, 17 * mm, W - M, 17 * mm)
        c.setFillColor(MUTED); c.setFont('Sans-Medium', 9)
        c.drawString(M, 11.5 * mm, 'Con-Verwaltung ' + VERSION + ' · Guide for admins · ' + REPO.replace('https://', ''))
        c.drawRightString(W - M, 11.5 * mm, 'Page %d' % page[0])

    def new_page():
        finish_page(); c.showPage(); page[0] += 1
        bh = 16 * mm
        c.setFillColor(GREEN_DARK); c.rect(0, H - bh, W, bh, stroke=0, fill=1)
        c.setFillColor(white); c.setFont('Sans-Black', 14); c.drawString(M, H - bh + 5.6 * mm, 'Using Con-Verwaltung')
        c.setFont('Sans-Medium', 10); c.setFillColor(HexColor('#bfe3cc')); c.drawRightString(W - M, H - bh + 5.8 * mm, 'Guide for admins')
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

    B = Bilder(c, need, 'en')

    # ---------- Page 1: what it is about ----------
    y = header(c, logo, 'Guide for admins', 'Using Con-Verwaltung', 'For new admins: from the first sign-in to after the con')
    y -= 8 * mm
    y = text(y, 'Con-Verwaltung organises your board game con in one place: <b>registration</b> (with rooms, meals, costs and waiting list), '
                'the <b>game table board</b> (open tables, join in, announcements, meal questions, games and flea market) and everything '
                'the organisers need for it. You don\'t need to install anything. It all runs in the browser, on a PC and on a phone. '
                'This guide explains where to find what and how a con typically runs. The interface can be switched between German and English '
                'with the language button at the top; as an admin you set the language for everyone under <b>Settings › Appearance › Language</b>.', 10)

    y = heading(y, 'Three parts you should know')
    y = table(y, [
        ('Start page', 'The address of your Con-Verwaltung site (e.g. <b>con-verwaltung.…workers.dev</b>). All cons are listed here. As an admin you '
                       'create new cons here and publish and archive them. What applies to all cons (email sending, admins, accounts, language) is under <b>“Settings”</b>. At the very top there, the <b>setup wizard</b> takes you through the basic settings step by step.'),
        ('Board of a con', 'The address <b>…/c/&lt;short name&gt;</b>, e.g. …/c/spiele-con-2027. This is what participants see: game tables, '
                           'infos, games &amp; flea market. As an admin you can edit every table there and add people.'),
        ('Management', 'The settings of a con (<b>…/c/&lt;short name&gt;/verwaltung</b>). You get there via the <b>“Management”</b> button '
                       'on the start page or at the top of the board via <b>“Management”</b>.'),
    ])

    y = B.breit(y, 'start', 'The start page as an admin: the bar at the top, all cons below. “+ New con” creates one.', 72 * mm)

    y = heading(y, 'Who may do what?')
    y = table(y, ROLES['en'])
    y = rights(c, y, need, 'en')
    y = box(y, *PLAY['en'], fill=GREEN_SOFT, color=GREEN_DARK)

    # ---------- First steps ----------
    y = heading(y, 'First steps', 60 * mm)
    y = step(y, 1, 'Accept the invitation',
             'The main admin sends you an <b>invitation link</b> (valid for 7 days, once only). Open it, choose a <b>username</b> '
             '(3–32 characters, no spaces) and a <b>password</b> (at least 10 characters). After that you are signed in.')
    y = step(y, 2, 'Set up two-factor sign-in (strongly recommended)',
             'On the start page under <b>Settings › Access &amp; accounts › Your admin access › “Set up two-factor sign-in”</b> and scan the QR code with an authenticator app '
             '(e.g. Google Authenticator, Microsoft Authenticator, 2FAS, Aegis) and enter the code. Print the <b>recovery code</b> '
             'and keep it safe. It gets you in if your phone is gone.')
    y = step(y, 3, 'Signing in later and on other devices',
             'On the <b>start page</b> top right <b>“Admin”</b> or on a board at the very bottom <b>“Admin sign-in”</b>. '
             'Username, password, code from the app. The device stays signed in for 30 days unless you sign out earlier.')
    y = step(y, 4, 'Finding your way',
             'Every page has the same <b>bar</b> at the top; the next section explains it. At the top of Management is the <b>Overview</b> (“To do” first, the figures below; tap to go there), '
             'below it six groups. Tap to open them (as a list on a phone).')

    y = B.breit(y - 3 * mm, 'ueberblick', 'The management of a con: groups on the left, the overview on the right. Each line under “To do” takes you straight to the right place.', 64 * mm)
    y = B.handys(y, [('h-verwaltung', 'Management on a phone', 'First the list of groups, one tap opens the section.'), ('h-admin', 'Board as an admin', 'The same bar, plus all tables for editing.'), ('h-ankunft', 'Arrival on a phone', 'Just tap the name, the room is next to it.')], .72)

    # ---------- Start page ----------
    y = leiste(y, B, heading, text, table)

    y = heading(y, 'The start page')
    y = table(y, [
        ('Running and upcoming cons', 'Visible to everyone. Also <b>“+ New con”</b> up here.'),
        ('Drafts', 'Only admins and organisers see them. Every new con starts as a draft. <b>“Publish”</b> makes it visible.'),
        ('Past cons', 'After the end a con stays visible to everyone for <b>one week</b> (e.g. for the statistics).'),
        ('Archived cons', 'After that it is <b>archived automatically</b>: only admins still see it, everyone else just “This con is over”. '
                          'If you wish (Settings › System › Archive), archived cons are deleted <b>after 3 months</b>; consents for invitations stay in the invitation list.'),
        ('Buttons per con', '<b>Management</b> · <b>Publish</b> / <b>As draft</b> · <b>Archive</b> / <b>Active again</b> · '
                            '<b>Delete</b> (only by typing the short name; deletes everything for good).'),
        ('Settings', 'In the bar at the top: the <b>name of the site</b> (header, browser tab), the <b>colours of the start page</b> (under “Name &amp; colour scheme”; they also apply to the settings, each con keeps its own under Con › “Name &amp; appearance”), the <b>language for everyone</b>, email sending and updates. If email sending is missing, the start page shows a note as well. If there is a new version, the main admin sees <b>“Update available”</b> at the top of every page.'),
    ])
    y = text(y, 'You create a <b>new con</b> with “+ New con”. Start empty or from a template, then name, short name for the address (e.g. summer-meet-2027), period, '
                'finally a few questions on what the con uses (board, registration, food; “More settings” shows all modules). Then you land in its management. With a template '
                '(earlier con or saved template), rooms, appearance, modules, registration with texts and prices, meal plan and deletion periods come along (no people, no registrations). '
                'Dates move by the gap between the first days; a <b>preview</b> shows them before creating. <b>“Save as template”</b> (start page, <b>“⋯”</b> on the con, or Con › Templates) keeps the settings even after the con is deleted. <b>Con › Templates</b> also shows how two cons or templates differ.')

    y = B.breit(y, 'einstellungen', 'Settings: they apply to all cons. The setup wizard at the top left goes through the most important points one by one.')

    # ---------- Pinnwand ----------
    y = pinnwand(y, B, heading, sub, text, bullets)

    # ---------- Management ----------
    y = heading(y, 'Management: six groups', 50 * mm)
    y = table(y, [
        ('Con', '<b>Location &amp; dates</b> (location, start, end) · <b>Name &amp; appearance</b> (colour scheme: 17 templates with three colours each or three of your own, with a preview in light and dark; logo, favicon) · <b>Modules</b> (what this con uses) · <b>Change history</b> (restore settings).'),
        ('Set up registration', '<b>Registration</b> (open from–until, places, “Organisers allocate places”, “Who may register?”) · '
                                '<b>Texts</b> (info, privacy) · <b>Overnight stay &amp; rooms</b> · <b>Meals &amp; prices</b> · <b>Payment</b> (payment options, account, reference) · <b>Legal matters</b>.'),
        ('Participants', '<b>Registrations</b> · <b>Room plan</b> · <b>Arrival</b> · <b>Export &amp; print</b> · <b>Group email</b> · <b>Invitations</b>.'),
        ('Food', '<b>Meal plan</b> (meals, times, dishes; <b>self-catering con</b>) · '
                 '<b>Kitchen</b> · <b>Cooking &amp; shopping</b> · <b>Recipe collection</b>.'),
        ('Board', '<b>Game rooms &amp; tables</b> (“Open tables from”, join only during the con, fields, rooms) · <b>Quick pick</b> · <b>People &amp; PINs</b> (name rule, who may use the board, '
                  'create person) · <b>Announcements</b> · <b>Programme</b> · <b>Notice &amp; organiser notes</b> · <b>Games &amp; flea market</b> (view, change, remove entries).'),
        ('Admin', '<b>Organiser links</b> · <b>Data after the con</b> · <b>Log</b> (who changed what and when) · <b>Report bug / wish</b>. '
                  'For all cons: start page › <b>Settings</b> with the groups <b>Appearance</b>, <b>Access &amp; accounts</b>, <b>Finances &amp; figures</b> and <b>System</b> (email sending, backups, problems, updates, performance, archive, log).'),
    ])
    y = B.breit(y, 'aussehen', 'Con › Name &amp; appearance: the preview shows every colour scheme in light and dark straight away, including the signal colours.', 104 * mm)
    y = box(y, 'Don\'t forget to save',
            'In forms (e.g. period, registration, texts) a bar with <b>“Save”</b> and <b>“Discard”</b> appears at the bottom. '
            'Only “Save” applies the changes. If you switch sections before that, the app asks: save, continue without saving or go back. Lists such as registrations, arrival or quick picks save immediately.')

    # ---------- How a con runs ----------
    y = heading(y, 'How a con runs', 50 * mm)
    y = sub(y - 3 * mm, 'Months before: preparing the con')
    y = bullets(y, [
        'Create the con (draft). Under <b>Con</b>: <b>Location &amp; dates</b> (the location can have several lines, like an address; if <b>{Con-Location}</b> is alone on a line, it keeps them in texts and emails too), <b>Name &amp; appearance</b> (logo and favicon as the https address of an image); under <b>Food</b> the meal plan, with each meal <b>at a set time</b> or <b>during a time window</b> (start and end, e.g. 12:00 to 13:30). If you move the dates later, the app asks whether tables, programme and meals should move along, be deleted or stay.',
        'Under <b>Con › Modules</b> decide what the con uses (default: everything): board, rooms &amp; tables, table chat, games, programme, my plan, registration, prices (off: free), '
        'food, cooking &amp; shopping, log and more. Each has a short description; “Quick choice”: everything / board only / lean / registration only. The areas are collapsed at first; the app remembers on each device what you expand. '
        'Switched-off parts disappear from management, board and registration; the data stays. If you switch off a <b>core module</b> such as “Board”, all modules that need it are switched off too. Afterwards you switch them on again one by one. Only an admin may switch.',
        'Under <b>Board</b>: <b>Game rooms &amp; tables</b> (optionally a <b>table list</b>; up to three <b>custom fields</b> when opening a table, e.g. “Language” or “Level”), <b>Quick pick</b> (pub quiz, Clocktower, filler games, Werewolves, '
        'your own games with icon and defaults), <b>People &amp; PINs › Names on the board</b>: first and last name (“Anna Al.”) or nicknames only; the organisers can also change a person\'s <b>board name</b> there.',
    ])
    y = B.breit(y, 'raeume', 'Board › Game rooms &amp; tables: here you decide what is asked when someone opens a table, grouped by place, duration, game, rules and custom fields.', 92 * mm)
    y = bullets(y, [
        'Only switch on the fields you need when opening a table: many fields make opening and the cards cluttered. So that someone can explain the rules, go to <b>Game rooms &amp; tables › Fields when opening a table</b> and switch on <b>“I\'ll explain the rules”</b> and <b>“Rules explainer needed”</b>. '
        'If a table is looking for someone, its card says so straight away. Anyone who knows the rules signs up there with one tap, even without playing. The card then says “Rules explained”, and everyone at the table gets a notification (if switched on).',
        'Finally <b>“Publish”</b> (start page); the <b>pre-check</b> first shows what is still missing.',
    ])
    y = sub(y, 'Opening registration')
    y = bullets(y, [
        '<b>Where do guests stay overnight?</b> (Set up registration › Overnight stay &amp; rooms) <b>“We offer rooms”</b> or <b>“Everyone arranges their own”</b>. In the second case no rooms are needed: everyone registers for days only, the form speaks of “participation”, and the maximum is under <b>“Places per day”</b>.',
        '<b>How many places are there?</b> <b>“Calculate from the rooms”</b> counts the occupancy of the rooms you set up. Without rooms that is 0 places, and the page warns you. <b>“Enter a total number”</b> fits when the places are fixed but the rooms are not, for example with two houses: registration counts up to this number, one price applies to everyone, and you add the rooms later and allocate them in the room plan.',
        '<b>Room types</b> have an <b>occupancy</b> (people per room) '
        'and <b>beds</b> (maximum, e.g. 5-bed room with occupancy 2: up to 5 by hand in the room plan). Switch <b>“Choose room type when registering”</b>: '
        'off = guests only choose “overnight stay”, one price per night applies, you assign the rooms. You still set up room types with a number, or you enter a total number. An admin can switch off room requests, gender and smoking.',
        'Anyone registering several people is asked straight away about <b>room requests</b>, that is <b>who would like to share a room with whom</b>: all together, separate or split up themselves. Answering is optional. For people from other registrations there is the “Preferred roommate” field.',
        'Under <b>Registration</b> you set the <b>day guests per day</b> (separate from overnight stays; without overnight stays the field is called “Places per day”). It also has the switch <b>“Organisers allocate places”</b> (default). If it is off, people are registered '
        'automatically while overnight or day places are free, after that the <b>waiting list</b> up to the set number (0 = none); if that is full too, '
        'the registration page shows “fully booked”. If the organisers allocate places, the number is a guide with a warning. Under <b>Meals &amp; prices</b> (just <b>“Prices”</b> without meals) you find all prices: overnight stay per room type or one for all; meals “always included” = one price incl., “optional” = without and with, “none” = without (separately for overnight stays and day guests), plus freely named <b>rates</b> (e.g. “Club member” −€5 per night, “Child” −50 %).',
        'Under <b>Payment</b> you choose the <b>payment options</b> (several possible: bank transfer with a QR code for the banking app in euros and Switzerland, PayPal with the amount already in the link, Wero, card, your own such as SEPA direct debit). The app is not a till: keep your own records of cash outside the app or use an approved till. You enter the <b>account details</b> only under “Bank transfer”; the app shows them by itself in the confirmation and under “My registration”. For the <b>payment reference</b> you only set the start: the app always adds the registration number and, if you like, the name (“SPIEL27-0042 Anna Fliege”). The <b>payment info</b> is only for extra notes such as a deadline. You record incoming payments yourselves.',
        'Payments by <b>card</b> with credit and debit cards use the <b>payment link</b> of a provider such as Stripe, SumUp or Mollie. You create the account there yourselves; the provider keeps a fee. With Stripe the app puts the amount and registration number into the link; create it so that customers choose the amount. With others, participants type in the amount. Compare the amount when it arrives.',
        'A <b>discount for a payment method</b> is possible for each method, as a percentage of the whole price or as a fixed amount once per registration. As soon as one method has a discount, registration asks “How would you like to pay?” and includes it right away. The confirmation then only shows the chosen method. It can be changed until payment, by participants under “My registration” and by admins under “Edit registration”. There are no surcharges, as they are mostly prohibited.',
    ])
    y = B.breit(y, 'zahlung', 'Set up registration › Payment: account details and payment reference are right under “Bank transfer”.', 112 * mm)
    y = bullets(y, [
        'Under <b>Texts</b> you find the info text and the <b>privacy notice</b> (template: docs/Privacy-Template.md, translated from the German version, which applies). ',
        '<b>“Insert privacy template”</b> puts the template into the field; open [passages] are highlighted, “To the next open place” jumps there. Then fill in or delete everything in [square brackets]; the app fills in much (questions asked, rates, email provider, periods) from your settings via placeholders. <b>All templates are suggestions, not legal advice.</b> You confirm this before inserting one. The text starts with a line in [square brackets] saying so; delete it only once the text has been checked. ',
        'Placeholders such as <b>{Con}</b>, <b>{Startdatum}</b>, <b>{Enddatum}</b>, <b>{Preise}</b> or <b>{Löschung Anmeldedaten}</b> are filled in by the app when displayed, in the language set for everyone. This way the texts still fit after “New con from template”. '
        'The most common ones are shown first, <b>“All …”</b> shows the rest. Tapping one shows what is inserted, in which field and where; <b>“apply”</b> inserts it (or tick “insert directly”), and <b>“Preview”</b> shows the texts as participants see them; under “In emails” also the whole acceptance email.',
        'Under <b>“Who may register?”</b> you choose <b>Everyone</b> (who knows the address), <b>Invitation only</b> or <b>Invitation first, then everyone</b>. With the last one, from “Open to everyone from” '
        'registration opens by itself for the remaining places; before that, invited people without a registration get a <b>reminder</b> (one or more: 1 week, 3 days, 2 days, 1 day). Without an invitation link people only see a note (with “Lost your invitation?”); '
        'one invitation is valid for one registration. The organisers can always register people themselves.',
        'Switch on <b>“Registration is open”</b> and share the address <b>…/c/&lt;short name&gt;/anmeldung</b> (with “Invitation only”: send invitations). '
        'Below, <b>“Status”</b> shows what participants currently see: open until …, opens on …, invitation only or “still a draft”.',
    ])
    y = B.handys(y, [('h-anmeldung', 'The form', 'Four short steps: contact, stay, meals, finish.'), ('h-zimmerwahl', 'Who shares with whom?', 'From two overnight guests: no preference, all together or split up, including “two together, the third doesn’t mind”.'), ('h-meine', 'After the acceptance', '“My registration” shows the amount, payment method and the finished payment reference.')], .8)
    y = bullets(y, [
        '<b>Invitations</b> (under Participants) go to previous participants (only with their consent; choose: last con, all previous cons or a specific one) or by hand to individual addresses (also from an <b>Excel or CSV file</b>, template under “Which format?”; <b>“View email preview”</b> shows the email; the review page lists <b>who gets the invitation</b>. You can deselect individual people there). '
        'Set the tick <b>“Helper, free”</b> if someone shouldn\'t pay (companions pay as usual). Before sending, a <b>check page</b> shows what the registration asks for '
        '(with “change”) and what is still missing; only there “Send … now”.',
    ])
    y = sub(y, 'Handling registrations in three steps', 40 * mm)
    y = step(y, 1, 'To decide',
             'Whoever registers only gets a <b>confirmation of receipt</b> (without payment details). In <b>Participants › Registrations</b> the '
             'registration is under “To decide”. Allergies are marked with <b>“Allergy!”</b> (wheat symbol).')
    y = B.breit(y - 2 * mm, 'anmeldungen', 'Participants › Registrations: the figures at the top filter the list. Tick on the left, then “Acceptance” and “Waiting list” appear at the bottom.', 104 * mm)
    y = step(y, 2, 'Acceptance or waiting list',
             'Tick on the left who can come, then <b>“Acceptance”</b> at the bottom; whoever no longer fits: <b>“Waiting list”</b>. A window with the email text opens. '
             'The texts are pre-filled and can be saved as a <b>text snippet</b>. <b>{Zahlung}</b> inserts the amount, payment reference '
             'and payment text. Helpers get “nothing to transfer”. If more people are on the waiting list than set, the window warns you; you can still continue.')
    y = B.breit(y - 2 * mm, 'zusage', 'The acceptance window: the text is pre-filled, {Zahlung} inserts the amount, account and payment reference.', 104 * mm)
    y = step(y, 3, 'Paid',
             'Once the money has arrived: switch on <b>“Paid”</b> for the registration. The <b>payment confirmation with the '
             'board access</b> then goes out automatically (a link that signs people in directly).')
    y = bullets(y, [
        'If a box above the list reports registrations with the <b>amount 0</b>, no price had been entered when people registered. Enter it under “Meals &amp; prices” and tap <b>“Recalculate with current prices”</b>. Without an amount there is no invoice.',
        'In the registration there is a switch <b>“Helper, free”</b> for each person. That person pays nothing, the others pay as usual. Access goes to everyone together once nothing is outstanding.',
        'Admins only: in the registrations choose <b>“Match bank statement”</b>, then the CSV file from your bank. The app matches payments by number, name and amount. Only what you have checked and confirmed is recorded. Lines it is unsure about are not ticked. What it leaves out, such as outgoing payments and reversals, is listed under “Show lines not taken into account”. The statement stays on your device, and importing it twice records nothing twice.',
        'Deleted registrations stay for 30 days under “More filters” › <b>“Bin”</b>. <b>“Restore”</b> brings them back with payment, room and link. Anyone who deletes their own registration is gone immediately.',
        'The cancellation policy (Registration › “Free cancellation until”, plus “After that”) is shown on the registration page, in the acceptance, the payment confirmation and when cancelling. '
        'If someone cancels after paying, the registration shows <b>“Refund due”</b> (before the deadline) or “after the deadline”; you transfer the money yourself, then '
        'tick <b>“Refunded”</b> (partial amounts too, with the day of the transfer; it is never earlier than the payment). Filter <b>“Refund open”</b>.',
        'The <b>envelope icon</b> next to each registration sends an email to exactly this person.',
        '<b>“Data access”</b> (admins only) shows everything stored about the person (Art. 15 GDPR), including the organiser note. View first, then send. Participants can also request it themselves; under <b>Settings › Data report</b> you choose whether it goes out right away or you get a message first.',
        'A <b>group email</b> goes to everyone accepted, everyone who hasn\'t paid yet, '
        'the waiting list or “To decide”. Placeholders such as <b>{Vorname}</b>, <b>{Nummer}</b>, <b>{Con-Datum}</b> are filled in; '
        'if a value is missing, nothing goes out and you get a message. <b>“View email preview”</b> shows the email beforehand with an example person.',
        'Emails go out in the language set for everyone; confirmations that people trigger themselves come in the language they chose. Your own texts are sent exactly as written.',
        '<b>Change a registration</b> (admins only), e.g. one night less: open the registration, <b>“Edit”</b>, untick the night, <b>“Save and write notice”</b>. The amount is recalculated and the “before / now” email is ready. Check it and send it.',
        'For a cancellation choose <b>“Cancel”</b> (rooms become free). Moving up from the waiting list: tick and send an acceptance, or <b>“Move up”</b>.',
        'The waiting list is ordered by time of registration. Admins reorder it in the “Waiting list” filter: drag the handle (six dots), or tap the handle and use the arrow keys. <b>“Sort by time of registration”</b> restores the original order.',
    ])
    y = sub(y, 'Shortly before the con')
    y = bullets(y, [
        'In the <b>room plan</b>, <b>“Make a suggestion”</b> assigns everyone without a room automatically: first the way the registration asked for it, otherwise joint registrations and preferred roommates together, everyone else by gender (never mixed), if possible also by smoking. People who want separate rooms are never put together automatically; children stay with their supervisor. '
        'Look at the suggestion, change individual rooms, then <b>“Accept suggestion”</b>; only then is it saved. Doing it by hand still works.',
    ])
    y = B.breit(y, 'zimmerplan', 'Participants › Room plan: “Make a suggestion” fills the rooms, nothing changes until “Accept suggestion”.', 96 * mm)
    y = bullets(y, [
        'In the <b>Kitchen</b>, at the top you see how many people eat at each meal of each day, and how many of them are vegetarian, vegan or have an allergy; tap a row to see who. Below are the allergies in groups (e.g. “Nuts · 4 people”) and the diets, each with its days; who it is, is under <b>“More”</b>. <b>“Print with names”</b> lists everyone individually, <b>“Print without names”</b> shows the numbers and the wording of the details, but not who it is, e.g. for an external kitchen. Every printout fetches the latest figures first; the time is at the top of the sheet. The groups are built from keywords, what counts is always the wording.',
        'Clarify <b>severe allergies</b> in person with the participant and the kitchen before the con; the registration asks participants to talk to you directly. Under “Meals &amp; prices” you can enter a <b>note from the kitchen</b>, e.g. what it can cook and what it cannot. It appears in the registration next to diet and allergies.',
        'If an allergy or diet says “at most 2 per meal” together with “4 different people in total”, this means: four people eat vegetarian over the whole con, but never more than two at the same meal, for example day guests on different days. Someone with several allergies appears in several rows (“1 of them also: milk”) but counts only once.',
        'Only admins can change how it counts, under Food › Kitchen. <b>“Full days”</b> is the default: anyone registered with meals counts for all meals in the meal plan on every day they are there. <b>“Exactly by arrival and departure”</b> only counts overnight guests from dinner on the day they arrive to breakfast on the day they leave. With full days, only people who answer “no” to a <b>meal you ask about separately</b> or opt out in a meal question on the board are then missing from that meal.',
    ])
    y = B.breit(y, 'kueche', 'Food › Kitchen: the numbers per meal at the top, below them allergies and diets with their days.', 112 * mm)
    y = bullets(y, [
        'The <b>link for the kitchen</b> (Food › Kitchen, admins only) gives the kitchen its own page with people per meal, allergies, dishes, cooking plan and shopping list, without signing in and for viewing and printing only. When creating it you choose <b>“Without names”</b> (numbers and the wording of the allergies, usually enough) or <b>“With names”</b> (also who has which allergy; this is health data). If someone wrote a name into their note, the version without names shows “[Name]” or “[hidden: please ask the organisers]”. Look up what is meant in your own kitchen view. Contact details are hidden too. <b>Look through it briefly before passing it on.</b> “How the allergy details look without names” shows the wording; the app does not recognise nicknames, typos or other people’s names. With <b>“Change”</b> admins correct an entry there, under “More” or in the registration. You can revoke the link at any time; after the end of the con it shows nothing any more by itself.',
        'Under <b>Export &amp; print</b> you get the participant list (with boxes for arrival and key), name badges (name and/or nickname, optionally large), CSV for Excel. In <b>Registrations</b> and <b>Arrival</b> the figures at the top filter the list with a click (e.g. overnight stay, allergy). In long lists the less common buttons are behind <b>“More”</b>.',
        'Under <b>Notice &amp; organiser notes</b> you print a notice with a QR code to the board for the venue (always one page, showing only what the con uses) and the organiser notes for helpers (optionally with the QR code of an organiser link). The switch <b>“With QR code to the board”</b> can be turned off once everyone already has their access. The notice then shows start and end, meal times, rooms and programme instead of the QR code, as far as they are entered.',
        'If you print the organiser notes with a QR code, the app creates an organiser link for it, a new one each time you open them. The list says that it belongs to a printout: if you block it, the QR code on the sheet stops working.',
        'Under Admin you create <b>organiser links</b> for helpers, with a label, e.g. “Anna”; retrievable later with “Show link”. Whoever opens the link is in organiser mode on that device: help on site, without prices, invoices, invitations and setup.',
    ])
    y = sub(y, 'During the con')
    y = bullets(y, [
        'In <b>Arrival</b> (under Participants) those still missing are at the top. Tap a name = arrived, the room next to it.',
        'On the <b>board</b> in admin mode: edit, close or delete any table; add and remove players (the waiting list moves up); remove a rules explainer again via the cog (“Manage”); '
        'draw groups for the pub quiz. Everything appears in the history as “by organisers”.',
        '<b>Announcements</b> are messages to everyone, with a push to their phones. The <b>Programme</b> is shown in “Infos” and in “My plan” with calendar subscription.',
    ])
    y = B.breit(y, 'programm', 'Board › Programme: shown to everyone in “Infos”, “My plan” and the calendar subscription.', 74 * mm)
    y = bullets(y, [
        'Under <b>Board › Games &amp; flea market</b> you can search, change or remove games brought along, wish games and offers without leaving Management. Each game has one row with the number of copies (“brought 2×”). Entering your own games and writing messages works on the board.',
    ])
    y = B.breit(y, 'spiele', 'Board › Games &amp; flea market: check games brought along, wishes and offers in one place.', 86 * mm)
    y = bullets(y, [
        '<b>Before the con</b> only <b>registration</b> asks about meals: who is eating, vegetarian or vegan, allergies. Anyone registered with meals counts for all meals. If not everyone is having a certain one, for example dinner on the arrival day or lunch on the departure day, choose it under Set up registration › Meals &amp; prices in <b>“Ask about individual meals”</b>. Everyone who is there that day then answers yes or no.',
    ])
    y = B.breit(y, 'mahlzeiten', 'Set up registration › Meals &amp; prices: choose the meals the registration should ask about.', 78 * mm)
    y = bullets(y, [
        '<b>During the con</b> you ask under Board › Announcements with a <b>question about meals</b>. When you create it, you choose what the answer means for the kitchen. <b>“Who is eating?”</b>: “yes” adds, “no” subtracts, without an answer the registration applies. <b>“Something else instead”</b>, e.g. pizza instead of dinner: whoever says yes counts for the pizza and no longer for dinner. <b>“In addition”</b>, e.g. a barbecue or cake: a number of its own, the meals stay as they are.',
        'The latest answer always applies and nobody is counted twice. In the kitchen, the line below the number shows how it comes about, e.g. “45 from sign-ups, 3 opted out”. Pizza and barbecue have a line of their own. Questions from older versions have no meaning set yet. A note under Announcements asks you to choose one.',
    ])
    y = B.breit(y, 'rueckfrage', 'Board › Announcements: question about meals. First you choose what the answer means for the kitchen.', 92 * mm)
    y = sub(y, 'If you cater for yourselves', 70 * mm)
    y = bullets(y, [
        'Under <b>Food › Meal plan</b> switch on “Self-catering con” and choose for each meal: cook together, order or everyone for themselves. '
        'In the meal questions participants can then say that they help cook or what they order.',
        'Under <b>Food › Cooking &amp; shopping</b> choose cooking teams from the confirmed participants (team name or further names as free text), add orders and enter recipes for 1–4 people. '
        'The shopping list scales the quantities up for the respective target group (e.g. vegan only). General purchases keep their fixed quantity.',
        'The <b>Recipe collection</b> (under Food, for all cons) holds 20 templates (with meat, vegetarian, vegan) and your own recipes, with preparation and allergens per ingredient; '
        'search, filter (“without gluten” …), view and print for any number of people. Change templates (the original can be restored) or hide them, create your own. '
        'Plus short cooking instructions and the 14 main allergens. In Cooking &amp; shopping, <b>“From the recipe collection”</b> takes a recipe into the meal. The recipe templates are in German.',
        '<b>Shopping list and cooking plan</b> can be printed: the cooking plan with quantities, allergens and preparation, the shopping list with the pantry (salt, oil …) separately. '
        'On the board everyone sees who cooks and which allergens the dishes contain; order requests with names are only visible to the organisers.',
    ])
    y = sub(y, 'After the con')
    y = bullets(y, [
        'The con stays visible to everyone for a week, then it is archived automatically (only for admins).',
        '<b>Admin › Data after the con</b> takes you through deleting in four steps, each confirmed separately: <b>1. Sensitive data</b> (right after the con: health data under Art. 9 GDPR such as allergies, diet, smoking, '
        'plus remarks, gender, “under 18”, room preference), <b>2. Private messages</b> (table chats, direct and flea market messages, push subscriptions), '
        '<b>3. Registration data</b> (after the accounts are settled; name and email only remain with consent to invitations), <b>4. Board data</b> (when the statistics are no longer needed). Each step can also run <b>automatically</b> X days after the con. '
        'The <b>order is up to you</b>, no step depends on another. Once the con is over: after step 2 no new messages can be written, after step 4 nobody can add themselves to the board any more. '
        'Participant accounts remain until someone deletes them.',
        'For the next con: “+ New con” › “From a template or an earlier con”.',
    ])
    y = B.breit(y, 'datenschutz', 'Admin › Data after the con: four steps, each by hand or automatically.', 96 * mm)
    y = sub(y, 'Law and rules')
    y = bullets(y, [
        'Under Settings › <b>Country &amp; law</b> you choose Germany, Austria, Switzerland, United Kingdom, USA or another country. Templates, invoices, account fields, paper size and notes follow it. Your own texts and finished invoices never change. Below that you enter your <b>legal form</b> and tax status, for example association or private event. The app then makes suggestions for the legal notice and invoices and applies only what you tick. This is not legal advice. '
        'Per con under <b>Management › Legal matters</b>: note on the right to cancel and a decision aid for <b>package travel</b>. It asks about accommodation, transport and extras: a hired youth hostel with meals where everyone travels independently points away from it, a cruise points to it. All templates and suggestions in the app are legally unchecked. Scales show where advice is particularly important; sources: docs/Rechtsraeume.md (German). For the legal notice (also under Settings), <b>“Preview”</b> opens a window that also shows text you have not saved yet.',
        'Participants and guests can <b>report</b> posts on the board. Organisers or admins decide and give reasons, the app never removes anything by itself. Under <b>“Notifications on this device”</b> you can have your phone or computer alert you straight away to every new report (admins for all cons, organiser links for their con). A template for board rules is next to it.',
    ])
    y = sub(y, 'Money, invoices and tax')
    y = bullets(y, [
        'The <b>currency</b> is set under Settings before the first payment or invoice (EUR, CHF, USD or GBP). Prices are not converted. The currency is then locked.',
        '<b>Confirming the finance features:</b> when you switch on the invoices module, an admin confirms once for all cons that they check tax rates, invoices and reports themselves. No invoice is created before that. “View the notice” opens it again later. “What the app cannot do, and known errors” opens scope, limits and the list of errors in earlier versions right in the app.',
        '<b>Changing prices:</b> new prices apply to new registrations. Anyone already registered keeps their price until their booking changes. The tax of earlier payments stays as it is in the report.',
        '<b>Invoices</b> can be enabled per convention. Under Registration › Invoices set the issuer and tax rates. If room, food, drinks or programme have different rates, switch on <b>Split prices by service</b> there: enter the shares per night or day, examples show the result, and the price stays the same. Drinks can be a share in % or a fixed amount. You can add up to five other services with your own names, such as a shuttle. If you buy in rooms or food and resell them in your own name, there is <b>Margin only (travel services)</b> for Germany and Austria: enter your purchase costs, the invoice gets the required note, and “Margin statement” compares planned and actual costs. Ask your tax adviser what applies to you. For UK VAT in foreign currency enter the GBP exchange rate, date and source. “Preview invoice (PDF)” shows a draft without assigning a number. PDF invoices can be emailed and downloaded under “My registration”. Use the check code to verify the payment details.',
        '<b>View sample invoice</b> shows your settings as a PDF, even before there are registrations and before you save. An invoice needs a confirmed place and an amount, for day guests too. If something is missing, the page says why.',
        'If a service appears on the invoice at <b>0%</b>, enter the reason under “Tax”, for example “disbursement” for a tourist tax. If you change the amount of a registration later, the overview marks every invoice that no longer matches. Cancel it and issue a new one.',
        '<b>Electronic invoices:</b> the app creates PDF invoices. If an invoice goes to a business in Germany from 2027 on, the app points out that an electronic invoice (E-Rechnung) may be required. Ask your tax adviser.',
        '<b>Changing the tax:</b> if money has already come in without an invoice, the app asks whether the new tax applies to it too and names the change per year. “For new payments only” leaves filed periods unchanged. “For earlier payments too” corrects a wrong setting. Issued invoices never change. Cancelling an invoice leaves the report as it was; only a new invoice counts differently, and the app names year and amount beforehand. If “Country &amp; law” says you do not charge VAT, you cannot create an invoice with tax.',
        '<b>Sending invoices:</b> with “Create several” you see recipient, amount and tax for each invoice and open the preview with “View”. Unusual ones are at the top and not ticked, for example if the amount was set by hand. Check them first, because once created an invoice can only be cancelled. Every invoice you create is available for download under “My registration” straight away. An email only goes out if you tick “Send by email with PDF right away” or tap “Send by email” later. It also works automatically: on confirmation (invoice with a due date) or when payment arrives (the invoice states the amount paid), the invoice goes on your list and you approve it. Invoices are only sent without approval once you have viewed and confirmed the sample invoice. If you change settings, issuer or prices after that, new invoices wait for you again. In any case the registration needs a billing address. If it is missing, add it under Participants › Registrations in the opened registration.',
    ])
    y = B.breit(y, 'rechnungen', 'Set up registration › Invoices: issued invoices, with settings and issuer below.', 92 * mm)
    y = bullets(y, [
        'For <b>profit and loss per con</b>, record costs under <b>Admin › Expenses</b> (module <b>Expenses</b>) and add a photo of the receipt. The app suggests the crop; you can change and rotate it. If the receipt has no number, “No number on the receipt” enters a reference. Under “Move receipts out” you download photos and PDFs and then remove them from the database. The <b>profit and loss statement</b> there compares participation fees with paid expenses, plus an outlook including open items, printable too.',
        'You find profit and loss across all cons on the start page under <b>Settings › Profit &amp; loss</b>. Choose <b>calendar year</b> or <b>financial year</b> (with your own start date) and whether payments count by <b>payment date</b> or by <b>start of the con</b>. The “By con” table shows what each con contributed. With <b>“One con”</b> you see all payments for a single con, whatever the year, including open items. For the tax office the year still counts. This does not replace bookkeeping.',
    ])
    y = B.breit(y, 'guv', 'Settings › Profit &amp; loss: all cons of a year at a glance (example figures).', 96 * mm)
    y = bullets(y, [
        'For <b>cash basis (EÜR) and accounting</b>, switch at the top of the same page. Income and expenses are then shown net, with VAT separately. Enter input VAT with the expense under “VAT included”, payments to the tax office as their own category. With the margin scheme, tick “Bought in for overnight guests” on room and food bills. For your tax adviser there is a <b>list of transactions (CSV)</b> and a <b>DATEV file</b> below. This does not replace a tax return.',
        '<b>Settings › Tax data</b> provides a ZIP with a summary, payments, history, invoices, items, archived PDFs and checksums, with each instalment on its own day, even after a convention has been deleted. You can view and cancel individual invoices of a deleted convention there. Setting a retention period in years enables automatic deletion. A hold protects individual conventions. The app warns you if the period is shorter than usual. Check it with your tax adviser.',
    ])
    y = sub(y, 'Statistics')
    y = bullets(y, [
        'Under <b>Settings › Statistics</b> choose at the top what counts: all cons, a single one or <b>“Own selection …”</b>, for example without test cons. The link “Statistics for this con” in the overview takes you straight there. These are only numbers, no names.',
        'The <b>“Overview”</b> tab shows confirmations, waiting list, invitations and what came of them, how early people register, beds, paid registrations, games played and popular games. Under <b>“Details”</b> you find emails by type and month, times of day, hours at the gaming table, records. '
        '<b>“Past cons”</b> keeps the figures of past cons, even after their data has been deleted, with a comparison. Everything is also available as CSV for Excel.',
    ])
    y = B.breit(y, 'statistik', 'Settings › Statistics: the “Overview” tab (sample figures).', 96 * mm)
    y = sub(y, 'Backups and problems')
    y = bullets(y, [
        'With <b>Backups</b> (Settings › System), a backup is made every night, the last 7 days are kept. If you like, the main admin can also switch on one <b>backup per month</b>, kept for 6 months. The app updates the privacy notices for you and lists any you wrote yourselves. If you delete data after the con, all older backups are removed. All of them are stored in the same database, so download one now and then, above all before an update and right before the con. Only the main admin can download and restore. Before restoring you see what would be lost. Room plan pictures, invoice PDFs and receipts are not included.',
    ])
    y = B.breit(y, 'sicherung', 'Settings › Backups: back up by hand, download, restore.', 56 * mm)
    y = bullets(y, [
        'If the page crashes for someone or an automatic task fails, it is listed under Settings › System › <b>Problems</b> and in the overview, without personal data.',
        'Under Settings › System › <b>Usage</b> you see how much has been used at Cloudflare, plus the last 7 days and the size of the database. The app recognises your plan: the free plan counts per day, “Workers Paid” per billing month. The main admin sets it up once: tap “Create the token at Cloudflare”, confirm there, copy the token and paste it. It may only read statistics and billing data. On your own server the app keeps count itself; you can enter your own limits there.',
    ])
    y = B.breit(y, 'verbrauch', 'Settings › Usage: what has been used today (sample figures).', 38 * mm)

    # ---------- Updates ----------
    y = updates(y, B, heading, text, step, box)

    # ---------- Frequently asked questions ----------
    y = heading(y, 'Frequently asked questions', 145 * mm)
    y = table(y, [
        ('Someone has no access email', 'Participants › Registrations › open the registration › <b>“Send access again”</b>. Without email sending the button shows the links to pass on. '
                                        'Companions: at their own address, otherwise in the email to the person who registered. If it shows <b>“Check email”</b> in red, the address was rejected. Change it under “Edit”.'),
        ('Sign-in link lost or expired', 'Tap the expired link anyway, or choose “Email me a sign-in link” when signing in on the board. A week before the con a fresh one is sent automatically. Otherwise '
                                              '<b>Settings › Participant accounts</b> › reset access.'),
        ('A menu item is missing?', 'Its module may be switched off: <b>Con › Modules</b>. Otherwise <b>“Jump to …”</b> at the top of the menu finds every section.'),
        ('Forgotten PIN (no account)', 'With a stored email address, they use “Forgot PIN?” themselves. Otherwise <b>Board › People &amp; PINs</b> › person › '
                                       '“Set new PIN” and tell the person in person.'),
        ('Board for registered people only?', 'Under <b>Board › People &amp; PINs › “Who may use the board?”</b> you choose automatic (closed as soon as there is a '
                                              'registration), always closed or always open. If open, everyone joins with a name and their own PIN. If closed, only signed-in people, organisers and admins see it, everyone else gets “Sign in”/“Take part”. Only helpers and guests without a registration then need a PIN; add them there with “Create person”. '
                                              'Anyone who loses access (cancelled, deleted) is also dropped from the live connection. Calendar links of individual games work without signing in.'),
        ('Someone without a phone', 'At the table cog › “Manage players” › choose from the list. Not in the list: first “Create person”.'),
        ('Wrong name, duplicate', '<b>People &amp; PINs</b> › person › “Change name” or “Delete person” (the person\'s tables remain, and so does the name as their host).'),
        ('“Servers overloaded” or “limit for today”', 'With “overloaded”, wait a moment; the page usually retries by itself. The limit for today is set by Cloudflare\'s free plan. '
                                       'Until the time shown nothing works, saved data is kept. Without this daily limit: Cloudflare\'s paid plan “Workers Paid”.'),
        ('Email doesn\'t go out', 'Under <b>Settings › Email sending</b> send a test email. The message says what is missing. Google script: copy the code, replace it in the script, deploy it as a new version, <b>“Check connection”</b>. Waiting emails then go out by themselves, above the daily limit the next day.'),
        ('Forgot your own password', 'Another admin or the main admin helps (new invitation link). The main admin uses '
                                     'Start page › Admin › “Forgot password?” with the setup code. Both also lift the block after too many failed attempts.'),
        ('Phone with authenticator gone', 'When signing in, enter the <b>recovery code</b> instead of the app code, then set up two-factor again.'),
        ('Figures from last year?', 'Start page › Settings › <b>Statistics</b> (tab “Past cons”, with comparison) and <b>Profit &amp; loss</b> (income and expenses per year).'),
        ('Found a bug, have a wish?', 'Under <b>Admin › “Report bug / wish”</b> describe it as precisely as possible (what, where, which device). Add your email address to get a direct reply.'),
    ], lw=44 * mm)

    y = box(y, 'Security: please always keep in mind',
            'Admin password, recovery code and <b>organiser links</b> are keys: never post them in group chats, don\'t pass them on. '
            'To share the board, only use the normal address or the “Share” button. A lost organiser link can be blocked immediately under '
            '<b>Admin › Organiser links</b>. Sign out of other people\'s devices after work with “Sign out”.')

    finish_page(); c.showPage(); c.save()
    print('Guide for admins: %d pages, unten %.1f mm -> %s' % (page[0], y / mm, OUT))


if __name__ == '__main__':
    build()
