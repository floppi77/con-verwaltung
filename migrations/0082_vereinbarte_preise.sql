-- Vereinbarte Preise einer Anmeldung: Kostenzeilen je Person als JSON, festgehalten beim Ändern der Preisliste. NULL = es gelten die jetzigen Preise. Nur hinzufügend.
ALTER TABLE registrations ADD COLUMN agreed TEXT;
