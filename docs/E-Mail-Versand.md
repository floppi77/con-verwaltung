# E-Mail-Versand einrichten

**Am einfachsten:** als Admin auf der Startseite der Con-Verwaltung **„E-Mail-Versand einrichten“** – dort steht alles Schritt für Schritt, mit fertigem Code (Schlüssel schon eingesetzt).

Gebraucht für Anmeldebestätigungen, Rundmails, Einladungen und „PIN vergessen“. Die Mails gehen aus deinem Google-Konto über ein kleines Apps-Script (kostenlos, bis ca. 100 Mails am Tag).

1. https://script.google.com öffnen → **Neues Projekt**, Name z. B. „Con-Verwaltung Mail“.
2. Den Inhalt von [`public/mail-relay.gs`](../public/mail-relay.gs) hineinkopieren.
3. Bei `SECRET` einen langen, zufälligen Schlüssel eintragen (mind. 16 Zeichen; die Startseite der Con-Verwaltung schlägt einen vor). Speichern.
4. **Bereitstellen › Neue Bereitstellung › Typ: Web-App**: „Ausführen als: **Ich**“, „Zugriff: **Jeder**“ → Bereitstellen.
5. Google fragt einmal nach der Berechtigung „E-Mails in Ihrem Namen senden“ → zulassen.
6. Die angezeigte **Web-App-URL** (`https://script.google.com/macros/s/…/exec`) kopieren.
7. In der Con-Verwaltung als Admin auf der Startseite unter **„E-Mail-Versand einrichten“** URL und Schlüssel eintragen, speichern und eine **Testmail** schicken.

Hinweise: Die Mail-Adressen der Teilnehmenden sieht niemand (auch die Orga nicht) – sie werden nur für den Link verwendet. Wer den Schlüssel nicht kennt, kann über das Skript keine Mails verschicken.
