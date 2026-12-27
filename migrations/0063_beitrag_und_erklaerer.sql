-- Nur hinzufügend.
-- registrants.cost_kept: Beitrag der Person in Cent, wenn „Sensible Daten löschen“ ihren Tarif entfernt hat (sonst NULL) – damit ein späterer Helfer-Wechsel die Ermäßigung der anderen nicht verliert.
ALTER TABLE registrants ADD COLUMN cost_kept INTEGER;
-- game_tables.explainer_ms: seit wann jemand zum Regelerklären eingetragen ist (für die Erinnerung).
ALTER TABLE game_tables ADD COLUMN explainer_ms INTEGER;
