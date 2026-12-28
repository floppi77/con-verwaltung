# Con-Verwaltung

[English](#english) · [Anleitung für Veranstalter (PDF)](docs/Anleitung-Veranstalter.pdf) · [Anleitung für Admins (PDF)](docs/Anleitung-Admins.pdf)

Nichtkommerzielle Nutzung ist kostenlos. **Auch Vereine können für gewinnorientierte Cons eine [kommerzielle Lizenz](#kommerzielle-lizenz) benötigen.**

Organisiere deine Brettspiel-Con von der Anmeldung bis zur Abrechnung. Auf der Live-Pinnwand finden Gäste freie Plätze, eröffnen Spieltische und planen ihre Partien. Die Oberfläche gibt es auf Deutsch und Englisch.

**[Live-Demo ausprobieren](https://con-verwaltung.bgcondemo.workers.dev/c/demo)** – auch als Admin, ohne Passwort. Alles ist öffentlich und wird jede Nacht zurückgesetzt. Bitte nur erfundene Daten verwenden.

[![Demo-Con: Pinnwand mit Spieltischen, freien Plätzen und Filtern](docs/live-demo.png)](https://con-verwaltung.bgcondemo.workers.dev/c/demo)

## Was kann die Con-Verwaltung?

- **Anmeldung:** Einladungen und Rundmails verschicken, Tarife und Ermäßigungen festlegen, Wartelisten führen.
- **Unterkunft:** Zimmeraufteilungen vorschlagen lassen, die Familien und Zimmerwünsche berücksichtigen.
- **Verpflegung:** Mahlzeiten abfragen, Kochteams einteilen und Einkaufslisten aus Rezepten erstellen. Die Küche bekommt einen eigenen Link nur zum Ansehen und Drucken, mit oder ohne Namen.
- **Spieltische:** Freie Plätze im Raumplan finden, im Tisch-Chat Absprachen treffen und Push-Nachrichten erhalten, wenn man nachrückt oder eine Partie verlegt oder abgesagt wird.
- **Spielpartner:** Passende Mitspieler einladen oder Regeln erklären, ohne selbst mitzuspielen.
- **Programm:** Partien, Mahlzeiten und Veranstaltungen in „Mein Plan“ sammeln und im eigenen Kalender abonnieren.
- **Spiele und Flohmarkt:** Mitgebrachte Spiele ankündigen, Spielwünsche äußern und Spiele zum Verkauf anbieten.
- **Abrechnung:** Zahlungen erfassen oder mit dem Kontoauszug abgleichen, Zahlungswege wählen (Überweisung mit QR-Code, PayPal, Wero, Karte über einen Zahlungslink, eigene), signierte PDF-Rechnungen verschicken und Daten fürs Finanzamt exportieren.
- **[Ausgaben](docs/Ausgaben.md):** Kosten und Belege nach Kategorien verwalten, auch privat ohne Anmeldung oder Rechnungen. Pro Con zuschaltbar. Gewinn- und Verlustrechnung je Con und für alle Cons eines Kalender- oder Geschäftsjahres, auch als Einnahmenüberschussrechnung mit Buchungsliste und DATEV-Datei.
- **Datensicherung:** Jede Nacht automatisch, zum Herunterladen und Zurückspielen. Gelöschte Anmeldungen bleiben 30 Tage im Papierkorb.
- **Nächste Con:** Statistiken auswerten und eine neue Con aus einer Vorlage anlegen.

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

Wer eine Con mit Gewinnabsicht veranstaltet, braucht dafür grundsätzlich eine **kommerzielle Lizenz** – auch als Verein. Für bestimmte Organisationen, darunter „charitable organizations“, erlaubt [PolyForm die Nutzung ausdrücklich](LICENSE.md#noncommercial-organizations), unabhängig von der Finanzierung. Diese Erlaubnis bleibt unberührt.

Lizenzanfragen und Fragen zur Einordnung: [con@jpfa.eu](mailto:con@jpfa.eu).

---

## English

[Deutsch](#con-verwaltung) · [Guide for organisers (PDF)](docs/Guide-Organisers.pdf) · [Guide for admins (PDF)](docs/Guide-Admins.pdf)

Free for non-commercial use. **Clubs running a convention for profit may also need a [commercial licence](#commercial-licence).**

Run your board game convention from registration to final accounts. Guests can find open seats, host games and plan their day on a live board. The interface is available in English and German.

**[Try the live demo](https://con-verwaltung.bgcondemo.workers.dev/c/demo)** – no password needed, even for admin access. Use the flag at the top to switch to English. Everything is public and resets nightly. Please use fictional data only.

[![Demo-Con board showing game tables, available seats and filters](docs/live-demo-en.png)](https://con-verwaltung.bgcondemo.workers.dev/c/demo)

### What can you do?

- **Registration:** Send invitations and group emails, set rates and discounts, and manage waiting lists.
- **Accommodation:** Get suggested room assignments that take families and room preferences into account.
- **Meals:** Collect meal choices, assign cooking teams and generate shopping lists from recipes. Give the kitchen its own view-and-print link, with or without names.
- **Game tables:** Find open seats on the room map, chat with your table and get push notifications when you move off the waiting list or a game is moved or cancelled.
- **Players and teachers:** Invite players looking for a game or teach the rules without taking a seat.
- **Schedule:** See games, meals and events in “My plan” and subscribe in your own calendar.
- **Games and flea market:** List games you’re bringing, share your wish list and offer games for sale.
- **Finances:** Record payments or match them with your bank statement, choose payment options (bank transfer with QR code, PayPal, Wero, card via a payment link, your own), send signed PDF invoices and export tax records.
- **Expenses:** Track costs and receipts by category, even for private events without registration or invoicing. Optional for each convention. Profit and loss per convention or year, also as a German cash-basis statement (EÜR) with a list of transactions and a DATEV file.
- **Backups:** Automatic every night, ready to download and restore. Deleted registrations stay in the trash for 30 days.
- **Next convention:** Review statistics and start a new convention from a template.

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
