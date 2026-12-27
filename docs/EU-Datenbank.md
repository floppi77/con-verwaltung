# Datenbank fest in der EU

[English version below](#database-in-the-eu)

In der Datenbank stehen Namen, Adressen und Allergien eurer Gäste. Cloudflare legt sie ohne weitere Angabe in der Nähe an. Das ist meist in Europa, aber **nicht garantiert**. Soll sie fest in der EU bleiben, musst du das **beim Anlegen** wählen. Nachträglich lässt sich eine Datenbank nicht mehr umstellen ([Cloudflare: Data location](https://developers.cloudflare.com/d1/configuration/data-location/)).

| Deine Lage | Das ist zu tun |
|---|---|
| Noch nichts installiert | [Weg A](#weg-a-vor-der-installation) |
| Installiert, aber noch nichts eingetragen | [Weg B](#weg-b-nach-der-installation-ohne-daten) |
| Schon Anmeldungen oder andere Daten | [Weg C](#weg-c-mit-vorhandenen-daten) |

Am Ende bitte immer [prüfen](#prüfen).

## Weg A: Vor der Installation

1. Bei Cloudflare [D1 SQL database](https://dash.cloudflare.com/?to=/:account/workers/d1) öffnen und auf **Create Database** klicken.
2. Als Namen `con-verwaltung` eintragen.
3. Bei **Data location** die Auswahl **Specify jurisdiction** nehmen und in der Liste die EU („European Union“) wählen.
4. Auf **Create** klicken.
5. Jetzt den Knopf **Deploy to Cloudflare** drücken ([Anleitung](../README.md#eigene-con-einrichten)). Bei der Datenbank die vorhandene `con-verwaltung` nehmen, keine neue anlegen.
6. [Prüfen](#prüfen). Benutzt die App doch eine andere Datenbank, hilft Weg B.

## Weg B: Nach der Installation, ohne Daten

Dauert etwa 5 Minuten. Alles, was du in der App schon eingetragen hast, gibst du danach neu ein, auch deinen Admin-Zugang.

1. Eine neue Datenbank anlegen wie in Weg A, Schritte 1 bis 4, aber mit dem Namen `con-verwaltung-eu`.
2. Die **Database ID** der neuen Datenbank kopieren. Sie steht bei Cloudflare auf der Seite der Datenbank.
3. In deinem GitHub-Projekt die Datei `wrangler.jsonc` öffnen und auf den Stift klicken. Bei `d1_databases` Name und ID der neuen Datenbank eintragen, so dass dort steht:

   ```jsonc
   "d1_databases": [
     { "binding": "DB", "database_name": "con-verwaltung-eu", "database_id": "HIER-DIE-ID", "migrations_dir": "migrations" }
   ],
   ```

4. **Commit changes** klicken. Cloudflare veröffentlicht nach 1 bis 3 Minuten von selbst neu.
5. Deine Con-Verwaltung neu laden. **Die Einrichtung beginnt von vorn.** Daran erkennst du, dass jetzt die neue, leere Datenbank benutzt wird.
6. [Prüfen](#prüfen), danach die alte Datenbank bei Cloudflare löschen.

Spätere Updates behalten Name und ID deiner Datenbank.

## Weg C: Mit vorhandenen Daten

Dieser Weg braucht einen PC mit [Node.js](https://nodejs.org) und etwas Übung mit der Kommandozeile. Die Datensicherung in der App reicht dafür nicht: Rechnungen, Belege, Raumplan-Bilder und Admin-Zugänge sind darin nicht enthalten oder werden nicht zurückgespielt.

Such dir eine ruhige Zeit aus. Was während des Umzugs eingetragen wird, fehlt danach.

1. Eine neue Datenbank anlegen wie in Weg A, Schritte 1 bis 4, mit dem Namen `con-verwaltung-eu`.
2. Alles aus der alten Datenbank holen und in die neue einspielen:

   ```bash
   npx wrangler@latest d1 export con-verwaltung --remote --output=umzug.sql
   ```

   ```bash
   npx wrangler@latest d1 execute con-verwaltung-eu --remote --file=umzug.sql
   ```

3. Weiter mit Weg B, Schritte 2 bis 4. Die Einrichtung beginnt hier **nicht** von vorn, alle Daten sind da.
4. Stichproben machen: Cons, Anmeldungen, Rechnungen, Anmeldung als Admin.
5. [Prüfen](#prüfen). Erst danach die alte Datenbank bei Cloudflare löschen.
6. Die Datei `umzug.sql` löschen. Sie enthält alle persönlichen Daten.

## Prüfen

- **Liegt die Datenbank in der EU?** Bei Cloudflare unter [D1 SQL database](https://dash.cloudflare.com/?to=/:account/workers/d1) die Datenbank öffnen. Dort muss die EU als Rechtsraum („Jurisdiction“) stehen. Eine Region wie „WEUR“ (Westeuropa) reicht nicht, sie ist nur der momentane Ort. Mit Node.js geht es auch so, in der Zeile `jurisdiction` muss `eu` stehen:

  ```bash
  npx wrangler@latest d1 info con-verwaltung
  ```

- **Weiß es die App?** Ab Version 0.93.5 sieht sie bei jedem Veröffentlichen selbst nach. Liegt die Datenbank fest in der EU, steht das im ersten Schritt des Einrichtungsassistenten, und die Datenschutz-Vorlage nennt den Standort von selbst.
- **Benutzt die App diese Datenbank?** Bei Cloudflare unter [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) › deine App › **Bindings** steht hinter `DB` der Name der Datenbank.

## Was die Einstellung nicht abdeckt

Fest in der EU liegt damit die Datenbank. Aufrufe laufen weiter über das weltweite Netz von Cloudflare. Auch die Live-Verbindung der Pinnwand hält Namen und Tische kurz im Speicher. Sie startet in der Nähe der ersten Besucher und ist nicht an die EU gebunden. Die [Datenschutz-Vorlage](Datenschutz-Vorlage.md) nennt Cloudflare deshalb als Empfänger. Das ist keine Rechtsberatung.

---

# Database in the EU

The database holds your guests’ names, addresses and allergies. If you don’t specify anything, Cloudflare creates it nearby. That is usually in Europe, but it is **not guaranteed**. If it must stay in the EU, you have to choose that **when you create it**. A database cannot be changed afterwards ([Cloudflare: Data location](https://developers.cloudflare.com/d1/configuration/data-location/)).

| Your situation | What to do |
|---|---|
| Nothing installed yet | [Option A](#option-a-before-installing) |
| Installed, but nothing entered yet | [Option B](#option-b-after-installing-no-data-yet) |
| Registrations or other data already there | [Option C](#option-c-with-existing-data) |

Please always [check](#check) at the end.

## Option A: Before installing

1. At Cloudflare, open [D1 SQL database](https://dash.cloudflare.com/?to=/:account/workers/d1) and click **Create Database**.
2. Enter `con-verwaltung` as the name.
3. Under **Data location**, select **Specify jurisdiction** and choose the EU (“European Union”) from the list.
4. Click **Create**.
5. Now press the **Deploy to Cloudflare** button ([instructions](../README.md#set-up-your-own-convention)). For the database, use the existing `con-verwaltung` instead of creating a new one.
6. [Check](#check). If the app is using a different database after all, option B helps.

## Option B: After installing, no data yet

Takes about 5 minutes. Anything you have already entered in the app has to be entered again, including your admin access.

1. Create a new database as in option A, steps 1 to 4, but name it `con-verwaltung-eu`.
2. Copy the **Database ID** of the new database. Cloudflare shows it on the page of the database.
3. In your GitHub project, open the file `wrangler.jsonc` and click the pencil. Under `d1_databases`, enter the name and ID of the new database so that it reads:

   ```jsonc
   "d1_databases": [
     { "binding": "DB", "database_name": "con-verwaltung-eu", "database_id": "ID-GOES-HERE", "migrations_dir": "migrations" }
   ],
   ```

4. Click **Commit changes**. Cloudflare publishes the app again by itself after 1 to 3 minutes.
5. Reload your Con-Verwaltung. **The setup starts from the beginning.** That tells you the new, empty database is now in use.
6. [Check](#check), then delete the old database at Cloudflare.

Later updates keep the name and ID of your database.

## Option C: With existing data

This option needs a computer with [Node.js](https://nodejs.org) and some experience with the command line. The backup in the app is not enough for this: invoices, receipts, room plan pictures and admin accounts are not included or are not restored.

Pick a quiet time. Anything entered during the move will be missing afterwards.

1. Create a new database as in option A, steps 1 to 4, named `con-verwaltung-eu`.
2. Fetch everything from the old database and load it into the new one:

   ```bash
   npx wrangler@latest d1 export con-verwaltung --remote --output=umzug.sql
   ```

   ```bash
   npx wrangler@latest d1 execute con-verwaltung-eu --remote --file=umzug.sql
   ```

3. Continue with option B, steps 2 to 4. Here the setup does **not** start from the beginning, all data is there.
4. Spot-check: cons, registrations, invoices, signing in as admin.
5. [Check](#check). Only then delete the old database at Cloudflare.
6. Delete the file `umzug.sql`. It contains all personal data.

## Check

- **Is the database in the EU?** At Cloudflare, open the database under [D1 SQL database](https://dash.cloudflare.com/?to=/:account/workers/d1). It must show the EU as its jurisdiction. A region such as “WEUR” (Western Europe) is not enough, that is only its current location. With Node.js you can also check it like this, the line `jurisdiction` must say `eu`:

  ```bash
  npx wrangler@latest d1 info con-verwaltung
  ```

- **Does the app know?** From version 0.93.5 it checks by itself every time it is published. If the database always stays in the EU, the first step of the setup wizard says so, and the privacy template states the location by itself.
- **Is the app using this database?** At Cloudflare, under [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) › your app › **Bindings**, the name of the database is shown next to `DB`.

## What the setting does not cover

It is the database that stays in the EU. Requests still go through Cloudflare’s worldwide network. The live connection of the board also keeps names and tables in memory for a short time. It starts near the first visitors and is not tied to the EU. That is why the [privacy template](Privacy-Template.md) names Cloudflare as a recipient. This is not legal advice.
