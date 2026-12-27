# Privacy notice – template for registration (English)

> This is an English translation of the German template [Datenschutz-Vorlage.md](Datenschutz-Vorlage.md). It is kept in step with it. **If the two differ, the German version applies.**

> ⚠️ **Only a suggestion, not legal advice.** The template describes what Con-Verwaltung technically stores and passes on – whether it is legally complete and correct for your event is for you to check (if in doubt with expert help, e.g. your umbrella organisation or a lawyer). As the controller, you are responsible for the content of your privacy notice. The template follows German law. Other countries have other rules.

**How to use this template**

1. Fill in or delete everything in [square brackets].
2. The easiest way: in the management under **Set up registration › Texts › Privacy**, tap **“Insert privacy template”**. With the interface set to English, the app inserts this English text from “Privacy notice for registration” onwards, without formatting characters, and shows how many places in [square brackets] are still open. Or copy the text from here and paste it there. It appears on the registration page as a collapsible section; participants confirm it with the tick box.
3. Text in {curly brackets} are **placeholders**: the app fills them in itself when the text is displayed – {Con} with the name of the con, {Con-Datum} with its dates, {Anmeldelink} and {Pinnwand} with the addresses. So do **not** fill in these places. The placeholder names stay German; dates and amounts are written in the language set for everyone (start page › ⚙️ Settings › Language). Because “New con from template” carries the text over to next year, it then fits by itself. **Texts › Preview** shows how participants will see it. All placeholders are listed above the text fields.

The template describes exactly what Con-Verwaltung stores and where data goes (state of the app: December 2026). After the con, the admin deletes data under **Management › Admin › Data after the con** in four steps: **sensitive data** (right after the con), **private messages**, **registration data** (after the accounts are settled; name and email only stay if the person agreed to invitations) and **board data**. The deletion periods are placeholders in the text ({Löschung sensible Daten}, {Löschung Nachrichten}, {Löschung Anmeldedaten}, {Löschung Pinnwand}): if **automatic deletion** is switched on for a step, the app inserts the actual date, e.g. “3 days after the con (on 1 December 2027)” – if you change the schedule, the text changes with it. If you prefer to delete a step by hand, replace the placeholder with your own period, e.g. “at the latest 3 months after the con”; the management points out empty placeholders. This template is **not legal advice**. If you run the con as an association or with many participants, it is best to have it checked once by someone qualified, for example the data protection officer of your umbrella organisation. Since version 0.68.0 the app keeps name, amount, payment reference and payment date of paid registrations even after deletion (start page › ⚙️ Settings › Payment records); delete them there once the retention period is over.

How long **board accounts** stay is in the placeholder {Löschung Konten}: it becomes the sentence “stays for future cons until you delete it …” and – if “Delete unused accounts automatically” is set under **start page › ⚙️ Settings › Participant accounts** – also “If it is not used for 3 years …, we delete it automatically; you get an email a month before.” Every sign-in and every day someone opens the board while signed in counts as use.

Since version 0.65.0, the app fills many places that used to be in [square brackets] **itself from the settings** – and adapts them when you change something: {Angaben Zimmer} (gender with or without “diverse”, smoking – only what is asked for overnight stays), {Angaben Tarif} and {Tarif sensibel} (your rates), {Angaben Rechnung} and {Aufbewahrung Rechnungen} (only if the “Invoices” module is on; since 0.73.0), {Angaben Mitkochen} and {Hinweis Mitkochen} (self-catering cons only), {Angaben Pinnwand-Name} and {Anzeige Pinnwand-Name} (name rule of the board), {Einladungs-Erinnerungen} (with “Invitation first, then everyone”), {Mail-Anbieter} (email sending as set up; with your own SMTP server please write it in yourself, except Proton Mail), {Standort Datenbank} (since 0.93.5; “within the EU at all times” only appears if Cloudflare is set that way, see [Database in the EU](EU-Datenbank.md#database-in-the-eu)), {Löschung Archiv}, {Löschung Protokoll}, {Löschung Sicherungen} (7 days, with monthly backups also 6 months) and {Stand} (month of the last change to the text); since 0.66.0 also {Con-Ort} (location from Con › Location & dates). If a place does not apply, it is left out – including whole bullet points. For older privacy texts, the management offers “Insert placeholders” under Texts › Privacy.

---

## Privacy notice for registration

**The controller** responsible for processing your data is:
[name of the association or the responsible person], [address], email: [contact address].
[If applicable: data protection officer: name, email.]

### What we need your data for

With this app we organise {Con} ({Con-Datum}) in {Con-Ort}: your registration, overnight stay and room, meals, payment, check-in on site and the game table board.

### What data we store

**When you register** (for you and the people you register with you):
- first name, last name, nickname (optional), email address (optional for companions)
- day guest or overnight stay, your days or nights, room type, room wish, assigned room
- {Angaben Zimmer}
- {Angaben Tarif}
- meals, diet (normal, vegetarian, vegan), if applicable your answer whether you eat along at individual meals (e.g. lunch on the last day){Angaben Mitkochen} and – optionally – allergies and intolerances
- your note to the organisers, amount, payment reference, whether you have paid or are taking part free of charge as a helper, after a cancellation whether and how much was refunded, whether you have arrived on site
- {Angaben Rechnung}
- the organisers' notes on your registration
- whether you would like invitations to future cons

**Your board account** (as soon as your registration is confirmed and paid; board: {Pinnwand}):
- first and last name, nickname, email address, username (chosen during registration if you like; it is only used to sign in and is not shown on the board), optionally a password (only as a check value, never in plain text), the key for two-factor sign-in if switched on, your sign-in links (only as a check value, valid for 14 days), when you last signed in and when you last used the account (the day you opened the board while signed in – needed to delete unused accounts)
- {Anzeige Pinnwand-Name}

**On the game table board** (if you use it):
- {Angaben Pinnwand-Name}
- without an account a 4-digit PIN (stored only in encrypted form) and optionally an email address for “Forgot PIN?”
- which game tables you play at or are on the waiting list for, tables you open, your comments and messages in the table chat, flea market and direct messages, games you bring, games you wish for or mark with “Me too”, answers to meal polls{Angaben Mitkochen}
- if you switch on notifications: a technical address of your browser for push messages and what else you want to receive (favourites, reminder before your games)
- if you mark games with the star: which games you want to play (like “I want to play”)
- if you use “I'm looking for a game”: when you are free and what you would like to play – everyone on the board sees this with your display name; the entry ends by itself
- if you subscribe to your plan as a calendar: a secret key for the calendar link (stored only as a check value). Your own appointments in “My plan” stay on your device only.
- on your device (for use without a connection): your plan and the board information, as long as you are signed in – deleted when you sign out and at the latest 14 days after the con

**Technical:**
- If the page crashes or an automatic task fails, we store the place, error message, version and type of device (e.g. “Safari, phone”) so we can fix the error. Names, addresses and what you typed are not included. We delete these entries after 60 days.
- After wrong PIN or password entries we briefly store your IP address to block further attempts (protection against misuse). We delete these entries at the latest 24 hours after the block ends.
- In your browser's storage (localStorage) the app keeps your registration on this device, your board sign-in and settings such as light/dark. This is necessary for the app to work. We use no advertising or analytics cookies and no tracking.

### Legal bases

- **Running the event** (Art. 6(1)(b) GDPR): registration, rooms, meals, payment, check-in, board and organisational emails to registered people (e.g. confirmation, travel information, payment reminder).
- **Your consent** (Art. 6(1)(a) GDPR): invitations to future cons{Einladungs-Erinnerungen}, push notifications, email address on the board. **Special categories of data** (Art. 9 GDPR): information on **allergies and intolerances** is health data; your **diet** (vegetarian, vegan), whether **you smoke**, and remarks in your **note** (e.g. about a wheelchair or medication) can also allow conclusions about your health or a religious or philosophical belief. Art. 9(2)(a) GDPR applies: you give this information voluntarily and thereby consent to the organisers and the kitchen using it only for your meals or the room allocation.
- **Legitimate interest** (Art. 6(1)(f) GDPR): protection against misuse (blocking after failed attempts), secure operation of the app.
- **Legal obligations** (Art. 6(1)(c) GDPR): keeping payment records, [if applicable, e.g. as an association obliged to keep accounts].

You can withdraw consent at any time with effect for the future: invitations via the unsubscribe link in every invitation; allergies, smoking and board email by deleting them or choosing “Not specified” in the app; everything else by email to [contact address].

### Who sees your data

- **The organisers** of the con see everything in your registration.
- **The kitchen** gets numbers per meal and the diets and – with names, so it can give you the right food – your allergies and intolerances (also remarks from meal polls on the board).
- [If applicable: **The accommodation** gets a list with names and rooms.]
- **Other participants** only see your board name, nickname, which tables you play at and what you write there on the board – not your registration data, email address or payments.{Hinweis Mitkochen}
- **After the con:** the board stays visible to everyone for **one week** after the end. Then the con is archived automatically: only the admin can still view it, everyone else only sees a note that it is over.

### Service providers and transfers to third countries

- **Hosting:** the app runs at Cloudflare, Inc. (USA) or Cloudflare Germany GmbH. The database is {Standort Datenbank}. Requests pass through Cloudflare's worldwide network. A data processing agreement (Data Processing Addendum) is in place with Cloudflare; Cloudflare is certified under the EU-US Data Privacy Framework.
- **Sending email:** we send emails via {Mail-Anbieter}. It receives your email address and the content of the email; a data processing agreement is in place with it.
- {Zahlungsdienste}
- **Push notifications** (only if you switch them on) go through the service of your browser vendor, e.g. Apple, Google or Mozilla.

Beyond this we do not pass on your data and do not sell it.

### How long we keep data

- **Sensitive information** – allergies and intolerances, diet, smoking, remarks from meal polls, your note to the organisers, gender, “under 18” with supervising person, room wish{Tarif sensibel} – is deleted {Löschung sensible Daten}; the con ends on {Enddatum}, after that nobody needs it any more.
- **Private messages** on the board (table chat, direct messages, flea market messages) and push subscriptions are deleted {Löschung Nachrichten}.
- **The remaining registration data** is deleted {Löschung Anmeldedaten}.
- **Payment records** (name, amount, payment reference, payment date) are kept as long as the law requires [e.g. up to 10 years under § 147 of the German Fiscal Code (AO) – only if this applies to you]. The organisers match incoming payments with their bank statement on their own device; the statement itself is not stored in the app, only the amount, the day and a check value of the line.
- {Aufbewahrung Rechnungen}
- **For invitations** we keep your name and email address, if you have agreed, until you withdraw your consent – even if the con itself is deleted.
- **Board data** is only visible to the admin one week after the con (archive) and is deleted {Löschung Pinnwand}.{Löschung Archiv}
- **Your board account** {Löschung Konten} That way you don't have to set it up again every year.
- **Organisers' log:** changes the organisers make to your registration (e.g. “paid”, “cancelled”, room) are recorded with your name and registration number in a log that only admins see – so it is clear who changed what (legitimate interest, Art. 6(1)(f) GDPR). The entries are deleted automatically {Löschung Protokoll}.
- **Bin:** if the organisers delete your registration, it stays in the bin for another 30 days in case it was a mistake. If you delete it yourself, it is gone immediately.
- **Backups:** a backup of the database is made every night and deleted {Löschung Sicherungen}. If you delete your registration or your account, a backup does not bring it back. [If you download backups: we delete downloaded backups after … weeks at the latest.]
- **Block entries with IP address:** at the latest 24 hours after the block ends.

### Required information

We need your name, email address and the information on days or overnight stay for the registration; without them it is not possible. You can leave out everything marked “optional”.

### Your rights

You have the right of access, rectification, erasure, restriction of processing, data portability and to object to processing based on legitimate interest (Art. 15–21 GDPR). You can request a list of all data stored about you yourself, under “My registration” or in your board account; it is sent to the email address you gave us. We remember for 90 days that you requested it. You can view and change much of it yourself under “My registration” (via your personal link, or on {Anmeldelink} with “Already registered? Resend the link to your registration”); otherwise an email to [contact address] is enough.

You can also lodge a complaint with a data protection supervisory authority, for example [the competent authority, e.g. “the State Commissioner for Data Protection in …”].

[If you also publish the German version: If the German and English versions differ, the German version applies.]

{Stand}
