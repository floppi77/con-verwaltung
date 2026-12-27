-- Wann eine Con archiviert wurde (für „archivierte Cons nach … Monaten automatisch löschen“).
-- Schon archivierte Cons zählen ab jetzt – niemand verliert dadurch sofort Daten.
ALTER TABLE cons ADD COLUMN archived_ms INTEGER;
UPDATE cons SET archived_ms = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE status = 'archived';
