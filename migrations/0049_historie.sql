-- Änderungshistorie (0.55): geänderte Einstellungen vorher/nachher (nur geänderte Teile, nie Anmeldungen oder Personen)
-- und wann ein Eintrag wiederhergestellt wurde. Nur hinzufügend.
ALTER TABLE audit_log ADD COLUMN undo TEXT;
ALTER TABLE audit_log ADD COLUMN restored_ms INTEGER;
