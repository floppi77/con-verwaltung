-- Nach „Daten nach der Con löschen“ bleiben von Anmeldungen mit Einladungs-Einwilligung nur Name und E-Mail.
-- Sie bekommen den eigenen Status 'purged': zählen nirgends mehr als angemeldet (Liste, Plätze, Rundmail, Zugang),
-- dienen nur noch als Quelle für Einladungen.
UPDATE registrations SET status = 'purged' WHERE token_hash LIKE 'geloescht:%';
