#!/usr/bin/env python3
"""Erzeugt docs/Guide-Organisers.pdf: englische Fassung von druck/anleitung_veranstalter.py (gleiches Layout, gleiche Kapitel).
Bei Änderungen an der deutschen Anleitung hier mitziehen.

Aufruf (im Projektordner):  python3 druck/guide_organisers_en.py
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
VERSION = __import__('json').loads((ROOT / 'package.json').read_text())['version']  # version the PDF was generated with
DEPLOY = 'https://deploy.workers.cloudflare.com/?url=' + REPO
OUT = ROOT / 'docs' / 'Guide-Organisers.pdf'


def link(url, text=None):
    return f'<a href="{url}" color="#1a5c34"><u>{text or url.replace("https://", "")}</u></a>'


def build():
    c = canvas.Canvas(str(OUT), pagesize=A4)
    c.setTitle('Con-Verwaltung: Guide for organisers'); c.setAuthor('Con-Verwaltung'); c.setSubject('Version ' + VERSION)
    BOTTOM = 22 * mm
    page = [1]
    logo = logo_image(ROOT / 'public' / 'logo-512.png')  # Con-Verwaltung logo

    def finish_page():
        c.setStrokeColor(BORDER); c.setLineWidth(0.8); c.line(M, 17 * mm, W - M, 17 * mm)
        c.setFillColor(MUTED); c.setFont('Sans-Medium', 9)
        c.drawString(M, 11.5 * mm, 'Con-Verwaltung ' + VERSION + ' · Guide for organisers · ' + REPO.replace('https://', ''))
        c.drawRightString(W - M, 11.5 * mm, 'Page %d' % page[0])

    def new_page():
        finish_page(); c.showPage(); page[0] += 1
        bh = 16 * mm
        c.setFillColor(GREEN_DARK); c.rect(0, H - bh, W, bh, stroke=0, fill=1)
        c.setFillColor(white); c.setFont('Sans-Black', 14); c.drawString(M, H - bh + 5.6 * mm, 'Setting up your own Con-Verwaltung site')
        c.setFont('Sans-Medium', 10); c.setFillColor(HexColor('#bfe3cc')); c.drawRightString(W - M, H - bh + 5.8 * mm, 'Guide for organisers')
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

    B = Bilder(c, need, 'en')

    # ---------- Page 1 ----------
    y = header(c, logo, 'Guide for organisers', 'Your own Con-Verwaltung site', 'Management for board game cons · free on Cloudflare')
    y -= 8 * mm
    y = text(y, 'With Con-Verwaltung your con gets a <b>registration</b> (with rooms, meals, costs and waiting list) and its '
                'own <b>game table board</b>: open tables, join in, find someone to explain the rules, waiting list with notification, table chat, announcements '
                'and programme from the organisers, “My plan” with calendar subscription, food, brought games and wish games, flea market. Whoever has paid gets an <b>account</b> for the board that is also valid '
                'for future cons. You run it '
                '<b>yourself</b>, in your own Cloudflare account. The data belongs to you, and you can create as many cons as you like. '
                'You don\'t need to program. Allow about <b>30 minutes</b>. The interface is available in German and English; '
                'after setup, choose <b>Settings › Appearance › Language</b> on the start page to use English for everyone.', 10)
    y = text(y, 'Project and current version of this guide: ' + link(REPO), 9.6)

    y = heading(y, 'What you need')
    y = table(y, [
        ('Cloudflare account', 'Free, no credit card: ' + link('https://dash.cloudflare.com/sign-up') + '. '
                               'Then <b>confirm the email address</b>, otherwise nothing can be published.'),
        ('GitHub account', 'Free: ' + link('https://github.com/signup') + '. Cloudflare creates your own copy of the project there; '
                           'your images also go through it (see “Images”).'),
        ('Setup code', 'A word you make up with <b>at least 12 characters</b>, e.g. from a password generator. '
                       'With it you set the admin password and reset it if you forget it. '
                       '<b>Keep it safe permanently</b> (e.g. in a password manager): it is your emergency key.'),
        ('Logo (recommended)', 'Square image, PNG or JPG, at least 512 × 512 pixels. Details below under “Images”.'),
        ('Favicon (optional)', 'Small square icon for the browser tab, PNG, 192 × 192 pixels.'),
        ('Mailbox (recommended)', 'For registration confirmations, <b>board access</b>, group emails, invitations, “forgot password/PIN”: '
                                  'a mailbox (e.g. GMX, WEB.DE, Gmail, Proton Mail), a sending service (Brevo, Mailjet, Mailgun) or a Google account. Without email, much only works via links to pass on.'),
    ])
    y -= 2 * mm
    y = box(y, 'Costs and licence',
            'On Cloudflare\'s free plan we recommend up to around 120 participants, for larger cons the paid plan from US$5 a month. How much you use depends on how often the board is used. '
            '<b>PolyForm Noncommercial 1.0.0</b> allows free non-commercial use. Even clubs running a con for profit need '
            'a <b>commercial licence</b> unless PolyForm expressly permits their use. Contact: con@jpfa.eu.')

    # ---------- Steps ----------
    y = heading(y, 'Step by step')
    y = step(y, 1, 'Create accounts',
             'Create a Cloudflare and a GitHub account (links above) and click the confirmation email from Cloudflare.')
    y = step(y, 2, 'Choose your address at Cloudflare',
             'In the Cloudflare dashboard open <b>Compute › Workers &amp; Pages</b> on the left: ' + link('https://dash.cloudflare.com/?to=/:account/workers-and-pages') + '. '
             'If Cloudflare asks for a <b>workers.dev subdomain</b>, choose a short name, e.g. that of your club. '
             'It will later appear publicly in the address: <b>con-verwaltung.&lt;subdomain&gt;.workers.dev</b>. If Cloudflare doesn\'t ask, '
             'it assigns a random name at the first publish; you can change it on the same page under '
             '<b>“Your subdomain” › “Change”</b>. Best do this right away, before anyone saves the board on their phone.')
    y = step(y, 3, 'Create the database in the EU (recommended)',
             'The database holds your guests\' names, addresses and allergies. Whether it always stays in the EU can <b>only be chosen when it is created</b>, not afterwards. '
             'So do this now, <b>before</b> the deploy button: at Cloudflare open ' + link('https://dash.cloudflare.com/?to=/:account/workers/d1', 'D1 SQL database') + ' and click <b>“Create Database”</b>. '
             'Name: <b>con-verwaltung</b>. Under <b>“Data location”</b> select <b>“Specify jurisdiction”</b>, then the EU <b>(“European Union”)</b> and <b>“Create”</b>. '
             'Already installed? It still works, easiest right at the start: ' + link(REPO + '/blob/main/docs/EU-Datenbank.md#database-in-the-eu', 'docs/EU-Datenbank.md') + '. Not in the EU and no preference? Skip this step.')
    y = step(y, 4, 'Press the deploy button',
             'On the project page ' + link(REPO) + ' click <b>“Deploy to Cloudflare”</b> (directly: ' + link(DEPLOY, 'deploy link') + '). '
             'Cloudflare asks for your GitHub account and creates your own copy there, plus a database and live connection. '
             'Keep the suggested names (<b>con-verwaltung</b>). If you created the database yourself in step 3, use that existing one instead of a new one. In the <b>SETUP_CODE</b> field enter your setup code. '
             'Then let it publish. This takes a few minutes. At the end Cloudflare shows the address of your instance.')
    y = step(y, 5, 'Set up in three steps',
             'Open the address <b>https://con-verwaltung.&lt;subdomain&gt;.workers.dev</b>. The start page guides you through it (the language button at the top switches to English): '
             'Under <b>1 · Access</b> you enter the setup code and name of your Con-Verwaltung site, under <b>2 · Admin access</b> your username and a password with at least 10 characters, '
             'under <b>3 · First con</b> name, short name for the address (e.g. <b>summer-meet-2027</b>), period with start and end. '
             'You are then the <b>main admin</b> and signed in. On the start page, do <b>“Prepare updates”</b> right away: '
             'enter the GitHub address, <b>“Set up the update function”</b>, on GitHub <b>“Commit changes”</b>. You do this once; it takes a minute.')
    y = B.breit(y - 2 * mm, 'einrichten', 'This is how setup starts: setup code and the name of your site, then your admin access.', 78 * mm)
    y = B.breit(y, 'assistent', 'Then the setup wizard takes you through the location of the database, country, language, colours and more. Each step can be skipped and done later.', 84 * mm)
    y = step(y, 6, 'Secure your admin access',
             'The board of the con is at <b>…/c/&lt;short name&gt;</b>. There at the very bottom <b>“Admin sign-in”</b>, then at the top '
             '<b>“Management”</b>. This opens the <b>management page</b>. At the top is the <b>Overview</b> (key figures, “To do”), on the left six groups: <b>Con</b>, <b>Set up registration</b>, '
             '<b>Participants</b>, <b>Food</b>, <b>Board</b> and <b>Admin</b>; a click opens a group (as a list on a phone). What applies to all cons is on the start page under <b>“Settings”</b>: there under '
             '<b>Access &amp; accounts › Your admin access</b> switch on <b>two-factor sign-in</b> with an authenticator app (also offered right after setup) '
             'and print the <b>recovery code</b>. More admins? Invite them under <b>Settings › Access &amp; accounts › Admins</b>: each person gets an '
             'invitation link and sets their own password. Under <b>Settings › Appearance › Language</b> you choose German or English for everyone.')
    y = step(y, 7, 'Set up email sending',
             'On the start page (as admin) <b>Settings › System › Email sending</b> and choose a route: <b>your own mailbox</b> (GMX, WEB.DE, T-Online, Gmail, Posteo, Proton Mail …), '
             '<b>Brevo</b>, <b>Mailjet</b>, <b>Mailgun</b> or <b>Google account</b>. The page shows matching instructions with links and suggests the daily limit; '
             'send a <b>test email</b> first, then save. Emails go out in the language set for everyone.')
    y = B.breit(y - 2 * mm, 'mail', 'Email sending: choose how emails go out, the matching instructions appear below.', 88 * mm)
    y = step(y, 8, 'Set up the con',
             'In Management under <b>Con</b>: <b>Modules</b> (what the con uses, e.g. board only, registration only or free without prices; default: everything), <b>Location &amp; dates</b> (also the time zone if the con takes place abroad), <b>Name &amp; appearance</b> (colour scheme with a preview in light and dark, also three colours of your own; logo, favicon); under <b>Food</b> the <b>meal plan</b> (meals at a set time or with start and end; for self-catering: cook / order / everyone for themselves per meal; shopping lists under Cooking &amp; shopping, 20 recipe templates with allergens under Recipe collection); '
             'under <b>Board</b>: <b>Game rooms &amp; tables</b> (rooms, optionally a table list showing what is taken, up to three custom fields, “Rules explainer needed”) and <b>Quick pick</b> (pub quiz, Clocktower, filler games, Werewolves, your own games). For helpers under <b>Admin</b>: <b>organiser links</b> (no password); for the kitchen, a <b>kitchen link</b> for viewing and printing only under <b>Food › Kitchen</b>. <b>“Jump to …”</b> at the top of the menu finds every section. Changed something by mistake? <b>Con › Change history</b> restores any changed setting. '
             'On the start page set the status (menu with the three dots on the con): <b>draft</b> is seen only by admin and organisers, <b>active</b> by everyone; after the con <b>“Archive”</b>. '
             'Then it is listed under <b>“Archived cons”</b> to look back at. The bar at the top leads back with <b>“Cons”</b>.')
    y = B.breit(y - 2 * mm, 'module', 'Con › Modules: “Quick choice” sets the con up, below you can switch each module separately.', 84 * mm)
    y = step(y, 9, 'Open registration (if you use it)',
             'Under <b>Set up registration</b>: period, places, rooms, prices, texts. It also works without your own rooms (everyone arranges their own accommodation) or with just a total number of places while the rooms are not fixed yet. Under <b>Payment</b> you choose the <b>payment options</b>: bank transfer (enter the account there, participants get a <b>QR code</b> for the banking app), PayPal, Wero, card or your own, if you like with a <b>discount</b> for one of them. <b>Legal matters</b> covers the right to cancel and package travel. Under <b>Meals &amp; prices</b> you can create <b>rates</b>, freely named, e.g. “Club member” €5 less per night or “Child 6–13 years” 50 %; each person chooses one when registering (leave it empty if you don\'t need any). For half or full board create one room type each, e.g. “House 1 · double · HB” and “House 1 · double · FB”. For the '
             '<b>privacy notice</b>, choose <b>“Insert privacy template”</b> under Texts and fill in the remaining passages in [square brackets]. The app fills in much from your settings. This is <b>not legal advice</b>, check it yourself before use or have it checked (explanations: ' + link(REPO + '/blob/main/docs/Privacy-Template.md', 'docs/Privacy-Template.md')
             + '); the app fills in the name and period of the con itself. Then switch on <b>“Registration is open”</b> (the <b>pre-check</b> first shows what is still missing) and send out the address <b>…/c/&lt;short name&gt;/anmeldung</b>. '
             'Whoever registers only gets a <b>confirmation of receipt</b>. Under <b>Participants › Registrations</b> you tick who can come (<b>acceptance</b> with '
             'payment request) and who goes on the <b>waiting list</b>. Texts can be saved as snippets. If something changes by agreement (e.g. one night less), an admin adjusts the registration with <b>“Edit”</b> and sends the notice. When you mark a registration as <b>paid</b>, '
             'the payment confirmation with <b>board access</b> comes automatically (also valid for future cons).')
    y = B.breit(y - 2 * mm, 'zahlung', 'Set up registration › Payment: payment options, account details and payment reference in one place.', 104 * mm)
    y = B.handys(y, [('h-anmeldung', 'The form', 'Four short steps: contact, stay, meals, finish.'), ('h-meine', 'After the acceptance', 'Amount, payment method and payment reference are ready.'), ('h-pinnwand', 'The board', 'After payment, access to the board arrives by email.')], .8)
    y = step(y, 10, 'Spread the word',
             'Under <b>Board › Notice &amp; organiser notes</b> open the <b>notice</b> with a QR code to the board and the <b>organiser notes</b> for helpers '
             'and then print them or save as PDF (works on a phone too). If everyone already has their access, turn off <b>“With QR code to the board”</b>: the notice then shows start and end, meal times, rooms and programme, as far as they are entered. Under <b>Participants</b> for previous participants: <b>Invitations</b> (for an invitation con set “Who may register?” under Registration); '
             'for everyone registered: <b>Group email</b>. Both have <b>text snippets</b> to reuse and placeholders such as {Vorname} or {Con-Datum}.')

    # ---------- Participants, accounts, board ----------
    y = leiste(y, B, heading, text, table)

    y = heading(y, 'Participants, accounts and board', 40 * mm)
    y = bullets(y, [
        '<b>Access</b> comes by email: as soon as a registration is <b>paid</b> (free ones: as soon as confirmed), an email with '
        'a <b>link that signs people in directly</b> comes automatically (valid for 14 days; an expired one offers a new one, and a fresh one is sent automatically a week before the con). A password is optional. Participants can choose the username for it when registering. On the board the person is still called e.g. “Anna Al.” (nickname in brackets). Without email sending: '
        'Participants › Registrations › <b>“Send access”</b> shows the links to pass on.',
        'You set who may use the board under <b>Board › People &amp; PINs</b>. Automatically it is registered people only as soon as the con uses registration '
        '(or always open/closed). If it is open, everyone adds themselves with a name and their own PIN. If it is closed, only signed-in people, organisers and admins see the board; everyone else gets “Sign in” or “Take part”. '
        'Only helpers and guests without a registration then need a PIN; add them there with <b>“Create person”</b>. Players are chosen from '
        'the list.',
        'Everyone enters first and last names; the board shows “Anna Al.” (if two match “Anna Alb.”), nickname '
        'optionally in brackets. Or under <b>People &amp; PINs</b> “nicknames only”. Then the nickname is the name.',
        'Enter <b>payments</b> on the registration under <b>Participants › Registrations</b>, with the amount and the day received. Instalments and refunds work too. Registrations deleted by mistake stay in the <b>bin</b> for 30 days.',
        'Tick <b>Helper, free of charge</b> per person (also when inviting); tick off <b>arrival</b>.',
        'If the admin has switched on the <b>Invoices</b> module, under <b>Registration › Invoices</b> an admin enters the issuer (club/company, tax number, bank account) and the tax type. Then choose a registration, check the draft with “Preview invoice (PDF)”, then select <b>“Create invoice”</b>. You can view it, print it or email it with the PDF. On confirmation or payment the app can also prepare invoices for you to approve. For an advance invoice, record the total received so far on the registration first. The final invoice deducts the advance.',
        'For the <b>rooms</b>, overnight guests state their gender and optionally whether they smoke. This is about protecting non-smokers, as clothes smell in the room too (you offer “diverse” under '
        '<b>Overnight stay &amp; rooms</b>; if you never put strangers together, an admin switches off both questions there). <b>Room plan › “Make a suggestion”</b> respects who asked to share or to have separate rooms, otherwise puts joint registrations and preferred roommates together, '
        'everyone else by gender (never mixed) and non-smokers with non-smokers where possible. You can look at the suggestion, change it and apply it.',
        '<b>Accounts</b> are valid for all cons until the person deletes them or you do under <b>Settings › Participant accounts</b>. There also: reset '
        'access and <b>two-factor sign-in</b> for participants (off, optional or required; default: optional).',
        'The <b>programme</b> (welcome, tournaments, quiz) under <b>Board › Programme</b> is shown in “Infos” and in <b>“My plan”</b>. There everyone sees '
        'their games, waiting list, meals and the programme as a timeline and can <b>subscribe in their calendar</b> (updates itself; for Google, set it up once on a computer).',
        '<b>Notifications</b> can be checked at the bottom under <b>“Sign in &amp; notifications”</b> › <b>Send test</b> (iPhone: only as an app on the home screen). '
        'If a game is <b>moved or deleted</b>, everyone at the table is told: with a note at the top of the board and on their phone. '
        'Under “Sign in &amp; notifications” everyone can also choose a push for a new table or a free place with a <b>favourite</b> (star next to the game) and a <b>reminder</b> before their own games. '
        'Without a connection the board shows the plan and information as last loaded.',
        '<b>Running games</b> appear as a slim row at the top of the day (game, time, place, number of players), so the tables still to come are visible straight away. Tapping opens the full card, also for joining.',
        'Whoever opens a table can tick “I\'ll explain the rules” or “Rules explainer needed”. Both show on the card straight away. Anyone who knows the rules signs up with one tap, even without playing, '
        'and everyone at the table is told. Switch it on under <b>Board › Game rooms &amp; tables › Fields when opening a table</b>.',
        'Under <b>Board › Games &amp; flea market</b> you can search, change or remove entries right in Management. Each row shows how many copies are being brought.',
        'With a table list, <b>“Rooms”</b> shows which table in each room is free when; every table has its own view, '
        'also as a <b>table tent</b> with a QR code (Management › Notice &amp; organiser notes). Advanced: <b>room plans</b> with a picture or a self-drawn room sketch per room with the tables on it (Game rooms &amp; tables, tap a room). '
        'Under <b>“Find a game”</b> people say when they are free; the board shows matching tables, and table hosts choose which of the people looking to invite.',
    ])
    # ---------- Images ----------
    y = heading(y, 'The different accounts and what they may do', 40 * mm)
    y = text(y, 'Give everyone only the access they need. Organiser and kitchen links can be revoked at any time.')
    y = table(y, ROLES['en'])
    y = rights(c, y, need, 'en')
    y = box(y, *PLAY['en'], fill=GREEN_SOFT, color=GREEN_DARK)

    y = heading(y, 'Images: logo and favicon', 22 * mm)
    y = text(y, 'Con-Verwaltung doesn\'t store the logo and favicon itself, only their <b>address</b>. So for both you need a '
                '<b>direct image address</b> that starts with <b>https://</b> and shows only the image in the browser (no preview page).')
    y = table(y, [
        ('Logo', 'Appears at the top of the board as a <b>circle</b> on a white background (64 pixels, 49 pixels on a phone; larger on notices). '
                 'Make it <b>square</b>, as other aspect ratios are distorted. Keep the important part in the middle, with about 10 % margin: '
                 'the corners are cut off.'),
        ('Logo format', '<b>PNG</b> (transparent background works) or JPG/WebP, <b>512 × 512 pixels</b> (at least 256 × 256), '
                        'ideally under 300 KB. SVG works too.'),
        ('Favicon', 'The icon in the <b>browser tab</b> and in bookmarks. <b>PNG, square, 192 × 192 pixels</b> (at least 48 × 48). '
                    'Use a simple, bold shape, as it is shown very small. Takes effect the next time the page is opened.'),
    ], lw=40 * mm)

    y = heading(y, 'Where to put the images? Best in your GitHub project', 22 * mm)
    y = bullets(y, [
        'On GitHub open your project <b>con-verwaltung</b> (created by the deploy button) and go to the <b>public</b> folder.',
        'At the top <b>“Add file” › “Upload files”</b>, drag in the images, at the bottom <b>“Commit changes”</b>. Cloudflare then publishes again '
        'automatically; after one or two minutes the images are there.',
        'File names only with lower-case letters, digits and hyphens, e.g. <b>own-logo.png</b> and <b>own-favicon.png</b>. '
        'Do <b>not</b> overwrite existing files (such as icon-192.png).',
        'The address is then <b>https://con-verwaltung.&lt;subdomain&gt;.workers.dev/own-logo.png</b>. Open it once in the browser: '
        'only the image should appear.',
        'Enter it: Management › <b>Con › Name &amp; appearance</b> › <b>logo address</b> or <b>favicon address</b>. The preview '
        'next to it shows whether it works. Save.',
    ])
    y = box(y, 'Other places',
            'Also possible: your own club website that provides a direct https address to the image. '
            'Google Drive, Dropbox or OneDrive shares are <b>not suitable</b> (those are preview pages, not images), and neither are '
            'links from WhatsApp or Discord (they expire) and images from other people\'s websites. Only use your own images or ones you have permission for.',
            fill=SURFACE2, color=TEXT)

    # ---------- Good to know ----------
    y = heading(y, 'Good to know')
    y = bullets(y, [
        '<b>Lost the phone with the authenticator app?</b> Enter the <b>recovery code</b> when signing in. '
        '<b>Forgot your password?</b> Start page › Admin › <b>“Forgot password?”</b> with the <b>setup code</b> (resets the main admin, '
        'two-factor is then off). Other admins get a new invitation link from the main admin.',
        'For the <b>next con</b>, choose on the start page <b>“New con”</b> › <b>“From a template or an earlier con”</b>. '
        'Appearance, modules, rooms, registration with texts and prices and the meal plan are copied, dates are shifted. People and registrations stay with the old con. One week after the end a con is <b>archived</b> automatically, '
        'then only the admin sees it. If you wish, Con-Verwaltung deletes archived cons <b>after 3 months</b> (Settings › System › Archive); consents for invitations are kept.',
        'Everything is in your Cloudflare account; you are responsible for it. PINs and passwords only as a check value. '
        'After the con delete under <b>Admin › Data after the con</b> in four steps, in any order: sensitive data (e.g. allergies), private messages, registration and board data (name and email only remain with '
        'consent to invitations; participant accounts remain until someone deletes them). Database always in the EU: see step 3.',
        'Report <b>bugs or wishes</b> in Management under <b>Admin › “Report bug / wish”</b>. This goes directly to the developer '
        '(with device and browser, and your email address if you would like a reply). Or: ' + link(REPO + '/issues', 'github.com/floppi77/con-verwaltung/issues') + '.',
    ])

    # ---------- Updates ----------
    y = updates(y, B, heading, text, step, box)
    y = text(y, 'What changes in each version: ' + link(REPO + '/blob/main/CHANGELOG.en.md', 'CHANGELOG.en.md') + ' · detailed update instructions: ' + link(REPO + '/blob/main/docs/Update.md', 'docs/Update.md') + '.')

    finish_page(); c.showPage(); c.save()
    print('Guide for organisers: %d pages, unten %.1f mm -> %s' % (page[0], y / mm, OUT))


if __name__ == '__main__':
    build()
