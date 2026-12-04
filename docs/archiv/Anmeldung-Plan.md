# Con-Anmeldung – Konzept (Phase 9)

> **Archiv:** Planungsstand von Anfang Dezember 2026, nicht mehr gepflegt. Was die App heute kann, steht im [README](../../README.md) und im [CHANGELOG](../../CHANGELOG.md).

Stand: 2.12.2026, Wunsch des Users. 9a–9f und die Verknüpfung Anmeldung–Pinnwand fertig (2.12.2026). Entscheidungen unten.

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
- **Schlüsselausgabe als PDF:** Liste aller Übernachtungsgäste mit Name und Zimmernummer, sortiert nach Name (zum Abhaken bei der Ausgabe) und wahlweise nach Zimmer. Erzeugt im Browser über die Druckansicht („Drucken › Als PDF sichern“) – geht auf PC, iPad und Handy ohne Zusatzprogramm.
- **Sichtbarkeit:** Wer wann angemeldet hat und wer auf der Warteliste steht, sieht **nur die Orga**. Teilnehmende sehen nur ihre eigene Anmeldung; es gibt keine öffentliche Teilnehmerliste.
- **Nachrücken nur durch die Orga:** Ist die Höchstzahl erreicht, landen neue Anmeldungen auf der Warteliste (mit Zeitpunkt). Niemand rückt automatisch nach – die Orga wählt aus, wer nachrückt; die Person bekommt dann eine Mail.
- **Ghosten:** Die Orga kann eine Anmeldung „ghosten“. Für die Person sieht es aus wie ein normaler Wartelistenplatz („Du stehst auf der Warteliste“), sie rückt aber nie nach, zählt in keiner Summe mit und bekommt keine Einladungen. In der Orga-Liste steht sie unter einem eigenen Filter „Geghostet“ und lässt sich jederzeit zurückholen.

## Einladungen zur nächsten Con

Bei „Neue Con aus Vorlage“ (oder später in der Anmeldung der neuen Con): **„Teilnehmende von &lt;alte Con&gt; einladen“**. Eingeladen werden nur, wer „Zu künftigen Cons einladen“ angehakt hat und nicht storniert hat. Die Mail enthält den Infotext-Anfang und einen **persönlichen Link**, der das Formular mit Name, Nickname und E-Mail vorausfüllt. Jede Mail enthält einen Abmelde-Link („keine Einladungen mehr“).

Versand über das vorhandene Mail-Relay (Apps-Script im Google-Konto der Orga). **Nur der Admin** kann einladen (Orga-Links sehen keine Adressen anderer Cons). Abmelden nur per Knopf auf der Seite. Einwilligung bei der neuen Anmeldung wird nie vorab angehakt. **Grenze:** ein normales Google-Konto schickt etwa 100 Mails pro Tag. Die App verteilt größere Einladungsrunden deshalb automatisch auf mehrere Tage und zeigt den Fortschritt („63 von 150 verschickt, Rest morgen“). Für Bestätigungsmails hält sie einen Teil des Tageskontingents frei.

**Von Hand einladen (2.12.):** Orga und Admin können Adressen eintippen (eine pro Zeile, gern mit Namen) und per Mail einladen – oder für eine Adresse einen persönlichen Link erzeugen und selbst weitergeben (geht auch ohne Mailversand). Die Orga sieht dabei nur von Hand Eingeladene.

## Einstellungsmenü für alle Geräte

Das bisherige „Einstellungen“-Fenster ist jetzt eine eigene **Verwaltungsseite** `…/c/<kürzel>/verwaltung` (der Knopf „⚙️ Einstellungen“ auf der Pinnwand führt dorthin):

- **Handy:** Liste der Bereiche → Bereich öffnet sich bildschirmfüllend, „Zurück“ oben links, Speichern-Leiste unten fest.
- **iPad hoch / PC:** links die Bereiche (Con & Aussehen, Anmeldung, Zimmer, Verpflegung, Anmeldungen, Räume, Personen & PINs, Infos, Essensabfragen, Spiele & Flohmarkt, Orga-Links), rechts der Inhalt. Anmeldungen als Tabelle mit Detailspalte.
- Lange Formulare in klappbare Abschnitte; jede Änderung zeigt „nicht gespeichert“, bis gespeichert ist.

## Weitere Vorschläge (zur Auswahl)

1. **Begrenzte Plätze mit Warteliste** – entschieden, siehe unten (Nachrücken nur durch die Orga).
2. **Kosten automatisch berechnen** – entschieden, siehe unten.
3. ✅ **Zahlungserinnerung:** Rundmail an „Angemeldete, die noch nicht bezahlt haben“.
4. ✅ **Pinnwand-Zugang aus der Anmeldung (2.12.):** In „Meine Anmeldung“ kommt jede bestätigte Person mit „Auf die Pinnwand“ dorthin – Name vorbelegt („Vorname N.“, Nickname übernommen), PIN selbst wählen. Wer schon auf der Pinnwand steht, gibt denselben Namen und die bisherige PIN ein; „ohne Handy“ Eingetragene übernehmen ihre Einträge. Einmal verknüpft, meldet derselbe Knopf die Person auf einem neuen Gerät ohne PIN an (der persönliche Anmelde-Link genügt). Die Orga sieht in der Liste „Pinnwand: Name“ und kann von Hand verknüpfen oder lösen. Warteliste: kein Zugang.
   **Essen (2.12.):** Wer verknüpft ist, sieht auf der Pinnwand sein Essen laut Anmeldung (z. B. „Übernachtung mit Essen (3 Nächte) · vegetarisch“) und trägt nichts mehr ein. Für den Abreisetag legt die Orga per Knopf „Mittag am letzten Tag abfragen“ eine Essensabfrage an; die Ernährungsform aus der Anmeldung ist dort vorausgewählt. Offen, falls gewünscht: Anmelde-Essen auch in die Zählung je Mahlzeit übernehmen (braucht eine Regel, welche Mahlzeiten eine Nacht mit Essen umfasst).
5. ✅ **Check-in vor Ort:** Orga hakt „angekommen“ ab; Teilnehmerliste nach Anreisetag zum Drucken.
6. ✅ **Namensschilder/Zimmerliste als PDF** aus den Anmeldungen (Export & Druck).
7. ✅ **Minderjährige (2.12.):** Schalter „Unter 18“ je Person, nur mit volljähriger Aufsichtsperson vor Ort (Name Pflicht); Orga kann die Frage ausschalten.
8. ✅ **Datenschutz (2.12.):** Verwaltung › Admin › „Daten nach der Con“: Anmeldedaten löschen (Name/E-Mail bleiben nur bei Einladungs-Einwilligung) und Pinnwand-Daten löschen – erst nach Con-Ende, nur Admin, mit „LÖSCHEN“. Vorlage für den Datenschutzhinweis: docs/Datenschutz-Vorlage.md. Teilnehmende löschen ihre Anmeldung selbst über „Meine Anmeldung“ (nicht wenn bezahlt).

## Umsetzung in Teilen

- ✅ **9a** Datenmodell (Migration 0010, rein additiv), Einstellungen Anmeldung/Zimmer/Verpflegung, Tests.
- ✅ **9b** Anmeldeseite mit Infotext, Bestätigungsmail, „Meine Anmeldung“ (ändern/stornieren).
- ✅ **9c** Anmeldungen verwalten: Liste, Summen, bezahlt, Bemerkung, Zimmer, Warteliste/Nachrücken, Ghosten, CSV, Schlüssel-PDF, Mails.
- ✅ **9d** Einladungen an die vorige Con, Versand über mehrere Tage, Abmelde-Link.
- ✅ **9e** Verwaltungsseite für Handy, iPad und PC; die Pinnwand-Einstellungen sind umgezogen: Con & Zeitraum, Aussehen, Räume, Personen & PINs, Mitteilungen & Essenszeiten, Essensabfragen, für den Admin Orga-Links und Admin-Passwort. Eine Speichern-Leiste für alle Formulare. Spiele & Flohmarkt prüft die Orga weiter direkt auf der Pinnwand.
- ✅ **9f** Felder beim Tisch eröffnen wählbar, eigenes Feld.
- Je Teil: lokal testen, dann nach OK veröffentlichen.

## Entscheidungen

- **Kosten (2.12.):** Die App berechnet den Betrag. Die Orga trägt Preise ein für
  - **Übernachtung** pro Person und Nacht, je Zimmerart,
  - **Übernachtung mit Essen** pro Person und Nacht, je Zimmerart (Paketpreis, z. B. Vollpension),
  - **Tagesgast** pro Tag,
  - **Verpflegung** pro Tag (für Tagesgäste, falls wählbar oder Pflicht).

  Jede Anmeldung zeigt den Betrag mit Aufschlüsselung und einen eigenen Verwendungszweck (z. B. `VPS27-0042`). Die Orga kann den Betrag je Anmeldung überschreiben (Rabatt, Helfer).

- **Begleitung, Pinnwand, Plätze (2.12., Annahmen bestätigt):** mehrere Personen in einer Anmeldung (E-Mail für Begleitpersonen freiwillig; Status, Zahlung und Bemerkung gelten je Anmeldung, Zimmer und Ernährung je Person); Anmeldung und Pinnwand werden verknüpft; Höchstzahl einstellbar mit Warteliste, Nachrücken wählt die Orga.
- **Schlüssel-PDF, Ghosten, Sichtbarkeit (2.12.):** siehe „Anmeldungen verwalten“.
- **Farbschema je Con (2.12.):** Die Orga wählt unter „Con & Aussehen“ ein Farbschema (Vorlagen oder eigene Farbe). Es gilt für Pinnwand, Anmeldeseite und Verwaltung, hell und dunkel, und färbt auch das Standard-Symbol (Logo/Favicon), solange kein eigenes Logo eingetragen ist.
- **Logo der Con-Verwaltung (2.12.):** Die Startseite bekommt ein eigenes Logo mit Favicon.
- **Felder beim Tisch eröffnen (2.12., Idee):** Nicht jede Con hat mehrere Räume, manche haben nummerierte Tische. Die Orga wählt, welche Felder es beim Eröffnen eines Tisches gibt (z. B. Raum, Tisch-Nr., Dauer, Mit-Leitung, Beschreibung) und kann ein **eigenes Feld** mit eigener Beschriftung hinzufügen; es erscheint nur, wenn es eingeschaltet und beschriftet ist. Umsetzung als eigener Teil **9f** (betrifft die Pinnwand, nicht die Anmeldung).
