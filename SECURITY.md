# Sicherheit

[English](#english)

## Eine Sicherheitslücke melden

Bitte **nicht** als öffentliches Issue. Stattdessen auf GitHub unter **Security › Report a vulnerability** ([direkt hier](https://github.com/floppi77/con-verwaltung/security/advisories/new)) eine private Meldung schreiben. Die sieht nur der Betreuer des Projekts.

Hilfreich sind:
- was passiert und was passieren müsste,
- die Schritte, um es nachzustellen (Adresse, Rolle: Teilnehmende, Helfer mit Orga-Link, Admin),
- die betroffene Version (steht auf der Startseite unten).

Es gibt keine bezahlte Prämie. Die Meldung wird so schnell wie möglich beantwortet. Behobene Lücken stehen mit Dank im [CHANGELOG](CHANGELOG.md), wenn du das möchtest.

## Unterstützte Versionen

Nur die jeweils neueste Version. Eigene Kopien (Deploy-Knopf) holen Korrekturen mit **„Update holen“** – siehe [docs/Update.md](docs/Update.md).

## Was die App selbst tut

- Admin-Passwörter nur als PBKDF2-Prüfwert, PINs gesalzen gehasht, Sperre nach Fehlversuchen, Zwei-Faktor-Anmeldung für Admins und Teilnehmende.
- Zugangsdaten für den Mailversand verschlüsselt (Schlüssel aus dem Einrichtungscode).
- Sicherheits-Header gegen Einbetten in fremde Seiten und Typ-Raten; Adressen gehen nicht an fremde Seiten (Referrer-Policy `same-origin`).
- Daten nach der Con löschbar bzw. automatisch nach 3 Monaten im Archiv (auf Wunsch).

---

## English

[Deutsch](#sicherheit)

### Reporting a vulnerability

**Do not open a public issue.** Instead, use **Security › Report a vulnerability** on GitHub to [send a private report](https://github.com/floppi77/con-verwaltung/security/advisories/new) to the project maintainer.

Please include:

- What happened and what you expected to happen.
- Steps to reproduce the problem, including the page address and your role (participant, helper with an organiser link, or admin). Omit PINs, access tokens and personal data.
- The affected version, shown at the bottom of the home page.

There is no bug bounty. The maintainer will respond as soon as possible. If you wish, you’ll receive credit in the [changelog](CHANGELOG.md) when the vulnerability is fixed.

### Supported versions

Only the latest version is supported. If you used the Deploy button to create your own copy, run **“Update holen”** in GitHub Actions to get fixes. See the [update instructions](docs/Update.md) (in German).

### Built-in safeguards

- The app stores PBKDF2 hashes of admin passwords and salted hashes of PINs. It blocks repeated failed sign-in attempts and supports two-factor authentication for admins and participants.
- Email delivery credentials are encrypted with a key derived from the setup code.
- Security headers prevent other sites from embedding the app and disable MIME type sniffing. The `same-origin` referrer policy keeps page addresses from being sent to other sites.
- Organisers can delete data after the convention or opt for automatic deletion after three months in the archive.
