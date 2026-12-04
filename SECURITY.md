# Sicherheit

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
