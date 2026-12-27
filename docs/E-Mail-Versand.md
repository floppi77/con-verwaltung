# E-Mail-Versand einrichten

**Am einfachsten:** als Admin auf der Startseite der Con-Verwaltung **„⚙️ Einstellungen“ › „System“ › „E-Mail-Versand“** (solange er fehlt, steht dort auch ein Hinweis mit **„Einrichten“**). Dort wählst du den Versandweg; die Seite zeigt passend dazu eine Anleitung mit Links zum Anbieter, du schickst eine **Testmail** und speicherst erst, wenn sie ankommt. Bis dahin bleibt der bisherige Versand unverändert.

Gebraucht für Anmeldebestätigungen, Zusagen, Rundmails, Einladungen, Pinnwand-Zugänge und „PIN vergessen“.

## Versandwege

| Weg | Gut für | Tagesgrenze (Vorschlag) | Was du brauchst |
|---|---|---|---|
| **Eigenes Postfach (SMTP)** | schnell eingerichtet, Mails kommen von eurer Adresse | 100 (Gmail: 400) | Server, Port, Benutzername, Passwort – für GMX, WEB.DE, T-Online, Gmail, Posteo und Proton Mail schon vorausgefüllt |
| **Brevo** | viele Mails, gute Zustellung, Server in der EU | 300 (Gratis-Tarif) | Konto, bestätigte Absenderadresse, API-Schlüssel |
| **Mailjet** | viele Mails, Anbieter aus Frankreich | 200 (Gratis-Tarif) | Konto, API-Schlüssel und geheimer Schlüssel |
| **Mailgun** | Erfahrene mit eigener Domain, EU-Region | 100 (Gratis-Tarif) | Konto, eigene Domain mit DNS-Einträgen, API-Schlüssel |
| **Google-Konto (Apps Script)** | ohne weiteres Konto | 90 | Google-Konto, fertiger Code von der Einrichtungsseite |

Die Gratis-Grenzen stammen von den Anbietern (Stand Dezember 2026) und können sich ändern – bitte beim Anbieter prüfen. Die Tagesgrenze ist auf der Einrichtungsseite einstellbar. Ist sie erreicht, warten Rundmails und Einladungen bis zum nächsten Tag; ein Teil (bis zu 20) bleibt immer für Bestätigungen, Zusagen und PIN-Links frei.

## Eigenes Postfach – Stolpersteine

- **GMX und WEB.DE:** vorher in den E-Mail-Einstellungen „POP3/IMAP Abruf“ › „POP3 und IMAP Zugriff erlauben“ einschalten, sonst wird die Anmeldung abgelehnt.
- **Gmail:** Bestätigung in zwei Schritten einschalten und ein **App-Passwort** anlegen (myaccount.google.com/apppasswords); das normale Passwort funktioniert nicht.
- **T-Online:** ein eigenes **„Passwort für E-Mail-Programme“** im Telekom-Kundencenter anlegen.
- **Proton Mail:** geht nur mit einem bezahlten Tarif und einer Adresse mit **eigener Domain** (z. B. orga@eure-con.de), nicht mit @proton.me. In Proton unter Einstellungen › „Alle Einstellungen“ › „IMAP/SMTP“ › „SMTP-Token“ ein Token anlegen. Es kommt ins Feld „Passwort“ und wird nur einmal angezeigt ([Proton-Hilfe](https://proton.me/de/support/smtp-submission)). Server: `smtp.protonmail.ch`, Port 587 (STARTTLS). Die „Proton Mail Bridge“ hilft hier nicht, sie läuft nur auf dem eigenen Rechner. Proton ist nicht für Massenmails gedacht und begrenzt sie je nach Konto ([Versandgrenzen](https://proton.me/de/support/email-sending-limits)). Verschickte Mails liegen auch bei Proton im Ordner „Gesendet“.
- **Absenderadresse** = die Adresse des Postfachs; andere Absender lehnen die Anbieter ab.
- **Ports:** 465 (SSL/TLS) oder 587 (STARTTLS). Port 25 sperrt Cloudflare.

## Sicherheit

- Passwörter und API-Schlüssel werden **verschlüsselt** in der Datenbank gespeichert (AES-GCM). Der Schlüssel dafür wird aus dem **Einrichtungscode (SETUP_CODE)** abgeleitet und steht nie in der Datenbank. **Änderst du den Einrichtungscode, müssen Passwort bzw. API-Schlüssel auf der Einrichtungsseite neu eingetragen werden.**
- Gespeicherte Passwörter und Schlüssel werden nie wieder angezeigt. Leer lassen = den gespeicherten behalten (z. B. wenn nur die Tagesgrenze geändert wird).
- Adressen auf `.invalid` (z. B. Testdaten) bekommen nie eine Mail.

## Datenschutz

Der gewählte Anbieter erhält Empfängeradresse und Inhalt jeder Mail – er ist Auftragsverarbeiter. Mit Brevo, Mailjet und Mailgun schließt ihr dazu den **Auftragsverarbeitungsvertrag (AVV/DPA)** im Konto ab; beim eigenen Postfach gilt der Vertrag mit eurem Mail-Anbieter. In der Datenschutzerklärung den Anbieter nennen (Vorlage: [Datenschutz-Vorlage.md](Datenschutz-Vorlage.md)).

## Google Apps Script von Hand

1. https://script.google.com öffnen → **Neues Projekt**, Name z. B. „Con-Verwaltung Mail“.
2. Den Inhalt von [`public/mail-relay.gs`](../public/mail-relay.gs) hineinkopieren.
3. Bei `SECRET` einen langen, zufälligen Schlüssel eintragen (mind. 16 Zeichen; die Einrichtungsseite setzt ihn automatisch ein). Speichern.
4. **Bereitstellen › Neue Bereitstellung › Typ: Web-App**: „Ausführen als: **Ich**“, „Zugriff: **Jeder**“ → Bereitstellen.
5. Google fragt einmal nach der Berechtigung „E-Mails in Ihrem Namen senden“ → zulassen.
6. Die **Web-App-URL** (`https://script.google.com/macros/s/…/exec`) auf der Einrichtungsseite eintragen, Testmail schicken, speichern.

## Google-Skript aktualisieren oder reparieren

1. Einstellungen › System › **E-Mail-Versand** › Schritt 2: **„Code kopieren“**.
2. Im Skript alles markieren, durch den kopierten Code ersetzen und speichern.
3. **Bereitstellen › Bereitstellungen verwalten › Stift-Symbol › Version „Neue Version“** › Bereitstellen. Die Web-App-URL bleibt so gleich.
4. Zurück in der Con-Verwaltung in Schritt 3 auf **„Verbindung prüfen“** tippen. Steht dort „Die Verbindung zum Google-Skript steht“, ist alles fertig. Speichern ist nicht nötig.

Jeder kopierte Code enthält einen neuen Schlüssel. Die Con-Verwaltung merkt ihn sich beim Kopieren und übernimmt ihn, sobald das Skript ihn verlangt. Bis dahin gilt der bisherige. (Ab Version 0.88.0. Davor musste man nach dem Kopieren zusätzlich „Testmail senden“ und „Speichern“ tippen.)

**Anhänge (Rechnungen als PDF):** Das Skript ab Version 0.73.0 kann Anhänge verschicken. Wer das Modul „Rechnungen“ nutzt und Rechnungen per Mail mit PDF senden will, ersetzt den Skriptinhalt durch den aktuellen von `public/mail-relay.gs` (am einfachsten mit **„Code kopieren“** auf der Einrichtungsseite) und stellt **neu bereit** (Bereitstellen › Bereitstellungen verwalten › Bearbeiten › Version: Neue Version). Ein älteres Skript würde die Mail ohne Anhang verschicken – deshalb fragt Con-Verwaltung vor jeder Mail mit Anhang nach und bricht mit einem klaren Hinweis ab, statt ohne PDF zu senden. Bei SMTP, Brevo, Mailjet und Mailgun ist nichts zu tun.
