-- Für die Zimmerverteilung (nur bei Übernachtung abgefragt):
-- Geschlecht: 'm' männlich, 'w' weiblich, 'd' divers (nur wenn ein Admin es anbietet), '' unbekannt (ältere Anmeldungen, Tagesgäste)
-- Rauchen (freiwillig): 'nein' Nichtraucher, 'ja' Raucher, '' keine Angabe
ALTER TABLE registrants ADD COLUMN gender TEXT NOT NULL DEFAULT '';
ALTER TABLE registrants ADD COLUMN smoker TEXT NOT NULL DEFAULT '';
