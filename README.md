# Con-Verwaltung

[English](#english) · [Anleitung für Veranstalter (PDF)](docs/Anleitung-Veranstalter.pdf) · [Anleitung für Admins (PDF)](docs/Anleitung-Admins.pdf)

Nichtkommerzielle Nutzung ist kostenlos. **Auch Vereine können für gewinnorientierte Cons eine [kommerzielle Lizenz](#kommerzielle-lizenz) benötigen.**

Organisiere deine Brettspiel-Con von der Anmeldung bis zur Abrechnung. Auf der Live-Pinnwand finden Gäste freie Plätze, eröffnen Spieltische und planen ihre Partien. Die Oberfläche gibt es auf Deutsch und Englisch.

**[Live-Demo ausprobieren](https://con-verwaltung.bgcondemo.workers.dev/c/demo)**, auch als Admin, ohne Passwort. Alles ist öffentlich und wird jede Nacht zurückgesetzt. Bitte nur erfundene Daten verwenden.

[![Demo-Con: Pinnwand mit Spieltischen, freien Plätzen und Filtern](docs/live-demo.png)](https://con-verwaltung.bgcondemo.workers.dev/c/demo)

## Was kann die Con-Verwaltung?

- Du verschickst Einladungen und Rundmails, legst Tarife und Ermäßigungen fest und führst eine Warteliste.
- Für die Zimmer schlägt die App eine Aufteilung vor. Sie berücksichtigt Familien und Zimmerwünsche.
- Mahlzeiten fragst du vorab ab, teilst Kochteams ein und erstellst Einkaufslisten aus Rezepten. Die Küche bekommt einen eigenen Link zum Ansehen und Drucken, mit oder ohne Namen.
- Auf der Pinnwand finden alle freie Plätze im Raumplan und sprechen sich im Tisch-Chat ab. Wer nachrückt oder wessen Partie verlegt oder abgesagt wird, bekommt eine Push-Nachricht.
- Wer noch Leute sucht, lädt passende Mitspieler ein. Regeln erklären geht auch, ohne selbst mitzuspielen.
- „Mein Plan“ sammelt Partien, Mahlzeiten und Programm. Den Plan kannst du im eigenen Kalender abonnieren.
- Teilnehmende kündigen mitgebrachte Spiele an, wünschen sich welche und verkaufen gebrauchte auf dem Flohmarkt.
- Zahlungen trägst du bei der Anmeldung ein, mit Betrag und Tag des Eingangs; Teilzahlungen und Rückzahlungen gehen auch. Bezahlt wird per Überweisung mit QR-Code, PayPal, Wero, Karte über einen Zahlungslink oder auf eigenen Wegen. Die App erstellt und verschickt PDF-Rechnungen, stellt Einnahmen und Ausgaben zusammen und exportiert sie für die Steuer. Steuersätze, Rechnungen und Auswertungen prüfst du selbst. Was die Finanzfunktionen nicht können und welche Fehler frühere Versionen hatten, steht unter [Finanzfunktionen](docs/Finanzfunktionen.md).
- [Ausgaben](docs/Ausgaben.md) und Belege verwaltest du nach Kategorien, auch privat ohne Anmeldung oder Rechnungen. Das Modul schaltest du je Con ein. Gewinn und Verlust siehst du je Con und je Kalender- oder Geschäftsjahr, auch als Einnahmenüberschussrechnung mit Buchungsliste und DATEV-Datei.
- Die Datenbank wird jede Nacht gesichert. Sicherungen kannst du herunterladen und zurückspielen. Gelöschte Anmeldungen bleiben 30 Tage im Papierkorb.
- Nach der Con wertest du Statistiken aus und legst die nächste aus einer Vorlage an.

## Eigene Con einrichten

Du brauchst ein [GitHub-Konto](https://github.com/signup) und ein [Cloudflare-Konto](https://dash.cloudflare.com/sign-up). Die App läuft in deinem eigenen Konto. Innerhalb der Gratisgrenzen von Cloudflare kostet der Betrieb 0 €.

**Sollen die Daten fest in der EU liegen?** Das geht nur beim Anlegen der Datenbank, nicht nachträglich. Mach dann **vor** dem Klick auf den Knopf Folgendes:

1. Öffne bei Cloudflare [D1 SQL database](https://dash.cloudflare.com/?to=/:account/workers/d1) und klicke auf **Create Database**.
2. Name: `con-verwaltung`. Wähle bei **Data location** **Specify jurisdiction** und dann die EU („European Union“). Klicke auf **Create**.
3. Nimm beim Installieren diese vorhandene Datenbank, statt eine neue anzulegen.

[Genaue Anleitung mit Kontrolle am Ende, auch wenn schon alles installiert ist](docs/EU-Datenbank.md)

**Und dann installieren:**

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/floppi77/con-verwaltung)

1. Klicke auf **Deploy to Cloudflare** und wähle einen Einrichtungscode (`SETUP_CODE`, mindestens 12 Zeichen). Bewahre ihn sicher auf: Er ermöglicht auch später den Notfallzugang.
2. Öffne die angezeigte Adresse, lege dein Admin-Konto an und folge dem Einrichtungsassistenten.
3. Prüfe vor dem Anmeldestart [E-Mail-Versand](docs/E-Mail-Versand.md), [Datenschutz](docs/Datenschutz-Vorlage.md) und [Impressum](docs/Impressum-Vorlage.md). Die Vorlagen sind keine Rechtsberatung: Als Veranstalter prüfst du die Texte vor der Nutzung selbst oder lässt sie fachlich prüfen.

[Updates installieren](docs/Update.md) · [Änderungen](CHANGELOG.md) · [Demo-Modus](docs/Demo.md) · [Entwicklung](docs/Entwicklung.md) · [Mitmachen und Fehler melden](CONTRIBUTING.md)

### Kommerzielle Lizenz

[PolyForm Noncommercial 1.0.0](LICENSE.md) erlaubt die kostenlose Nutzung für nichtkommerzielle Zwecke. **Die Rechtsform „Verein“ allein reicht dafür nicht aus.** Ein Teilnahmebeitrag zur Deckung von Raum- und Verpflegungskosten macht eine Con nicht automatisch kommerziell.

Wer eine Con mit Gewinnabsicht veranstaltet, braucht dafür grundsätzlich eine **kommerzielle Lizenz**, auch als Verein. Für bestimmte Organisationen, darunter „charitable organizations“, erlaubt [PolyForm die Nutzung ausdrücklich](LICENSE.md#noncommercial-organizations), unabhängig von der Finanzierung. Diese Erlaubnis bleibt unberührt.

Lizenzanfragen und Fragen zur Einordnung: [con@jpfa.eu](mailto:con@jpfa.eu).

---

## English

[Deutsch](#con-verwaltung) · [Guide for organisers (PDF)](docs/Guide-Organisers.pdf) · [Guide for admins (PDF)](docs/Guide-Admins.pdf)

Free for non-commercial use. **Clubs running a convention for profit may also need a [commercial licence](#commercial-licence).**

Run your board game convention from registration to final accounts. Guests can find open seats, host games and plan their day on a live board. The interface is available in English and German.

**[Try the live demo](https://con-verwaltung.bgcondemo.workers.dev/c/demo)**. No password needed, even for admin access. Use the flag at the top to switch to English. Everything is public and resets nightly. Please use fictional data only.

[![Demo-Con board showing game tables, available seats and filters](docs/live-demo-en.png)](https://con-verwaltung.bgcondemo.workers.dev/c/demo)

### What can you do?

- Send invitations and group emails, set rates and discounts, and manage a waiting list.
- Let the app suggest room assignments. It takes families and room preferences into account.
- Collect meal choices in advance, assign cooking teams and generate shopping lists from recipes. The kitchen gets its own link to view and print, with or without names.
- On the board, everyone finds open seats on the room map and chats with their table. You get a push notification when you move off the waiting list or your game is moved or cancelled.
- Invite players who are looking for a game, or teach the rules without taking a seat.
- “My plan” collects games, meals and events. You can subscribe to it in your own calendar.
- Participants list the games they are bringing, share a wish list and sell used games at the flea market.
- You enter payments on the registration, with the amount and the day received; instalments and refunds work too. People pay by bank transfer with QR code, PayPal, Wero, card via a payment link or your own methods. The app creates and sends PDF invoices, compiles income and expenses and exports them for tax purposes. You check tax rates, invoices and reports yourself. [Finance features](docs/Finance-Features.md) lists what the app cannot do and known errors of earlier versions.
- Track costs and receipts by category, even for private events without registration or invoicing. You switch this on for each convention. See profit and loss per convention and per calendar or financial year, also as a German cash-basis statement (EÜR) with a list of transactions and a DATEV file.
- The database is backed up every night. You can download and restore backups. Deleted registrations stay in the trash for 30 days.
- After the event, review the statistics and start the next convention from a template.

### Set up your own convention

You need a [GitHub account](https://github.com/signup) and a [Cloudflare account](https://dash.cloudflare.com/sign-up). The app runs in your own account at no cost within Cloudflare’s free tier limits.

**Should the data stay in the EU?** You can only choose that when the database is created, not afterwards. In that case, do this **before** you click the button:

1. At Cloudflare, open [D1 SQL database](https://dash.cloudflare.com/?to=/:account/workers/d1) and click **Create Database**.
2. Name: `con-verwaltung`. Under **Data location**, select **Specify jurisdiction** and then the EU (“European Union”). Click **Create**.
3. When installing, use this existing database instead of creating a new one.

[Detailed instructions with a check at the end, also if everything is already installed](docs/EU-Datenbank.md#database-in-the-eu)

**Then install:**

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/floppi77/con-verwaltung)

1. Click **Deploy to Cloudflare** and choose a setup code (`SETUP_CODE`, at least 12 characters). Keep it secure: it also grants emergency access.
2. Open the URL Cloudflare gives you, create your admin account and follow the setup wizard.
3. Before opening registration, check [email delivery](docs/E-Mail-Versand.md) (German), your [privacy notice](docs/Privacy-Template.md) and your [legal notice](docs/Legal-Notice-Template.md). The templates are not legal advice: as the organiser, check the texts yourself before using them or have them checked by a professional.

[Contributing and reporting issues](CONTRIBUTING.md#english) · [Reporting a vulnerability privately](SECURITY.md#english)

[Changelog](CHANGELOG.en.md)

Further reading in German: [Updates](docs/Update.md) · [Demo mode](docs/Demo.md) · [Development](docs/Entwicklung.md)

### Commercial licence

[PolyForm Noncommercial 1.0.0](LICENSE.md) allows free use for non-commercial purposes. **Being a club or association does not automatically qualify.** Charging a fee to cover venue and meal costs does not by itself make a convention commercial.

Running a convention for profit generally requires a **commercial licence**, even for a club. [PolyForm expressly permits use by certain organisations](LICENSE.md#noncommercial-organizations), including charitable organisations, regardless of how they are funded. That permission still applies.

To request a licence or ask whether you need one, contact [con@jpfa.eu](mailto:con@jpfa.eu).

© 2026 Joachim Pfaffl
