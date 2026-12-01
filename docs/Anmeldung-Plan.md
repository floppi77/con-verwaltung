# Con-Anmeldung – Konzept (Phase 9)

Stand: 2.12.2026, Wunsch des Users. Noch nicht umgesetzt; offene Entscheidungen unten.

## Ziel

Alle Teilnehmenden melden sich **vor der Con** über eine eigene Seite an. Die Orga legt vorher fest, was angeboten wird (Übernachtung, Zimmer, Verpflegung), sieht alle Anmeldungen, hakt Zahlungen ab, schreibt Bemerkungen und verteilt Zimmer. Ab der zweiten Con kann die Orga die Teilnehmenden der vorigen Con per E-Mail einladen.

## Für Teilnehmende: Anmeldeseite `…/c/<kürzel>/anmeldung`

Oben der **Infotext zur Con** (Ort, Anreise, Ablauf, Kosten – von der Orga, mit Absätzen und Links). Darunter das Formular:

| Feld | Pflicht | Hinweis |
| --- | --- | --- |
| Vorname, Nachname | ja | je höchstens 40 Zeichen |
| Nickname | nein | höchstens 8 Zeichen, wie auf der Pinnwand |
| E-Mail | ja | Bestätigung und „Meine Anmeldung“-Link gehen hierhin |
| Allein / mit Begleitung | ja | siehe Entscheidung 1 |
| Tagesgast / mit Übernachtung | ja | nur die Arten, die die Orga anbietet |
| Tage bzw. Nächte | ja | Tagesgast: welche Tage; Übernachtung: welche Nächte (Standard: alle) |
| Zimmerart | bei Übernachtung | z. B. Einzel-, Doppel-, Mehrbettzimmer – nur mit freien Betten |
| Wunsch-Zimmerpartner | nein | Freitext |
| Verpflegung | je nach Orga | ja/nein (bei Tagesgästen: aus, wählbar oder Pflicht) |
| Ernährung | je nach Orga | normal / vegetarisch / vegan (nur was angeboten wird) |
| Allergien, Unverträglichkeiten | nein | Freitext, nur für Orga/Küche |
| Bemerkung an die Orga | nein | Freitext |
| Einwilligung Datenschutz | ja | kurzer Text der Orga, Häkchen |
| „Zu künftigen Cons einladen“ | nein | **nur damit** darf die Orga später Einladungen schicken |

Nach dem Absenden: Bestätigungsseite und Mail mit Zusammenfassung, Kosten/Zahlungsinfo (falls eingestellt) und einem **persönlichen Link „Meine Anmeldung“**. Damit lässt sich die Anmeldung ansehen, bis zu einem Stichtag ändern oder stornieren. Kein Passwort nötig.

## Für die Orga: Einstellungen › Anmeldung

**Allgemein:** Anmeldung an/aus; offen von – bis; Höchstzahl Teilnehmende (leer = unbegrenzt) mit Warteliste; Ändern/Stornieren durch Teilnehmende bis …; Infotext; Datenschutztext; Zahlungsinfo (Kontoinhaber, IBAN, Verwendungszweck – nur als Text, die App bucht nichts).

**Übernachtung und Zimmer:** Tagesgäste erlaubt ja/nein; Übernachtung angeboten ja/nein. **Zimmerarten** mit Betten je Zimmer und Anzahl (z. B. „Doppelzimmer · 2 Betten · 12 Zimmer“), Preise pro Person und Nacht: ohne Essen und mit Essen. Daraus legt die App die Zimmer an (DZ 1…12); die Orga kann Zimmernummern/Namen anpassen (z. B. „Haus B 104“). Die Anmeldeseite bietet nur Zimmerarten mit freien Betten an.

**Verpflegung:** angeboten ja/nein; für Übernachtungsgäste inklusive / wählbar; für Tagesgäste aus / wählbar / Pflicht; vegetarisch angeboten; vegan angeboten; Preis Tagesgast pro Tag, Preis Verpflegung pro Tag. Die Angaben fließen in die Essensabfragen ein (Ernährungsform vorbelegt).

## Für die Orga: Anmeldungen verwalten

- **Liste** aller Anmeldungen mit Suche und Filtern: offen/bezahlt, Tagesgast/Übernachtung, ohne Zimmer, Warteliste, storniert.
- **Kopfzeile mit Summen:** angemeldet / Plätze, Übernachtungen je Nacht, Tagesgäste je Tag, belegte/freie Betten je Zimmerart, vegetarisch/vegan, offen zu zahlen.
- **Je Person:** alle Angaben; **bezahlt** (Häkchen mit Datum, optional Betrag); **Bemerkung der Orga** (nur für die Orga sichtbar); **Zimmer zuweisen** (Auswahl nur passender Zimmer mit freien Betten, Zimmerpartner-Wunsch daneben); Status ändern (bestätigt, Warteliste, storniert); Mail an diese Person.
- **Zimmerplan:** alle Zimmer mit Belegung, Personen per Auswahl zuweisen; Wünsche, die schon erfüllt sind, sind markiert.
- **Export als CSV** (für Haus, Küche, Kasse) und **Mail an alle** bzw. an eine Auswahl (z. B. „noch nicht bezahlt“).

## Einladungen zur nächsten Con

Bei „Neue Con aus Vorlage“ (oder später in der Anmeldung der neuen Con): **„Teilnehmende von &lt;alte Con&gt; einladen“**. Eingeladen werden nur, wer „Zu künftigen Cons einladen“ angehakt hat und nicht storniert hat. Die Mail enthält den Infotext-Anfang und einen **persönlichen Link**, der das Formular mit Name, Nickname und E-Mail vorausfüllt. Jede Mail enthält einen Abmelde-Link („keine Einladungen mehr“).

Versand über das vorhandene Mail-Relay (Apps-Script im Google-Konto der Orga). **Grenze:** ein normales Google-Konto schickt etwa 100 Mails pro Tag. Die App verteilt größere Einladungsrunden deshalb automatisch auf mehrere Tage und zeigt den Fortschritt („63 von 150 verschickt, Rest morgen“). Für Bestätigungsmails hält sie einen Teil des Tageskontingents frei.

## Einstellungsmenü für alle Geräte

Das bisherige „Einstellungen“-Fenster wird zu einer eigenen **Verwaltungsseite** `…/c/<kürzel>/orga`:

- **Handy:** Liste der Bereiche → Bereich öffnet sich bildschirmfüllend, „Zurück“ oben links, Speichern-Leiste unten fest.
- **iPad hoch / PC:** links die Bereiche (Con & Aussehen, Anmeldung, Zimmer, Verpflegung, Anmeldungen, Räume, Personen & PINs, Infos, Essensabfragen, Spiele & Flohmarkt, Orga-Links), rechts der Inhalt. Anmeldungen als Tabelle mit Detailspalte.
- Lange Formulare in klappbare Abschnitte; jede Änderung zeigt „nicht gespeichert“, bis gespeichert ist.

## Weitere Vorschläge (zur Auswahl)

1. **Begrenzte Plätze mit Warteliste** und Nachrücken durch die Orga (Mail an die Person).
2. **Kosten automatisch berechnen** – entschieden, siehe unten.
3. **Zahlungsfrist und Erinnerung:** Mail „noch nicht bezahlt“ an alle Offenen mit einem Klick.
4. **Pinnwand-Zugang aus der Anmeldung:** Wer angemeldet ist, kommt über „Meine Anmeldung“ direkt auf die Pinnwand (Name vorbelegt, PIN wählen); Pinnwand-Name aus Vorname + Initial oder Nickname.
5. **Check-in vor Ort:** Orga hakt „angekommen“ ab (Liste nach Anreisetag).
6. **Namensschilder/Zimmerliste als PDF** aus den Anmeldungen.
7. **Minderjährige:** Häkchen „unter 18“ (mit Begleitperson) – nur wenn die Orga das abfragen will.
8. **Datenschutz:** Anmeldedaten (außer Name/E-Mail für Einladungen mit Einwilligung) lassen sich nach der Con per Knopf löschen; Teilnehmende können ihre Daten über „Meine Anmeldung“ einsehen und löschen.

## Umsetzung in Teilen

- **9a** Datenmodell (Migration 0010, rein additiv), Einstellungen Anmeldung/Zimmer/Verpflegung, Tests.
- **9b** Anmeldeseite mit Infotext, Bestätigungsmail, „Meine Anmeldung“ (ändern/stornieren).
- **9c** Anmeldungen verwalten: Liste, Summen, bezahlt, Bemerkung, Zimmer, CSV, Mails.
- **9d** Einladungen an die vorige Con, Versand über mehrere Tage, Abmelde-Link.
- **9e** Neue Verwaltungsseite für Handy, iPad und PC (bestehende Einstellungen ziehen mit um).
- Je Teil: lokal testen, dann nach OK veröffentlichen.

## Entscheidungen

- **Kosten (2.12.):** Die App berechnet den Betrag. Die Orga trägt Preise ein für
  - **Übernachtung** pro Person und Nacht, je Zimmerart,
  - **Übernachtung mit Essen** pro Person und Nacht, je Zimmerart (Paketpreis, z. B. Vollpension),
  - **Tagesgast** pro Tag,
  - **Verpflegung** pro Tag (für Tagesgäste, falls wählbar oder Pflicht).

  Jede Anmeldung zeigt den Betrag mit Aufschlüsselung und einen eigenen Verwendungszweck (z. B. `VPS27-0042`). Die Orga kann den Betrag je Anmeldung überschreiben (Rabatt, Helfer).

## Noch offen (Annahme in Klammern, falls nichts anderes kommt)

1. Begleitung (mehrere Personen in einer Anmeldung, jede mit eigenen Angaben; E-Mail für Begleitpersonen freiwillig).
2. Pinnwand-Zugang aus der Anmeldung (ja, verknüpfen).
3. Teilnehmerzahl begrenzen (ja, Höchstzahl einstellbar, mit Warteliste).
