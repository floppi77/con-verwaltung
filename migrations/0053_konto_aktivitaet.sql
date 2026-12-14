-- Teilnehmer-Konten: zuletzt aktiv (Anmelden oder Nutzung der Pinnwand mit dem Konto) statt nur letzter Login –
-- wer angemeldet bleibt, loggt sich nie neu ein. Grundlage für „Konten nach X Jahren ohne Nutzung löschen“.
ALTER TABLE accounts ADD COLUMN last_active_ms INTEGER NOT NULL DEFAULT 0;
-- Vorwarnung per E-Mail vor dem automatischen Löschen (0 = keine offen); jede Aktivität setzt sie zurück.
ALTER TABLE accounts ADD COLUMN purge_warned_ms INTEGER NOT NULL DEFAULT 0;
-- Bestand: Wer noch irgendwo angemeldet ist, gilt als jetzt aktiv (bisher wurde Nutzung nicht erfasst – im Zweifel behalten).
UPDATE accounts SET last_active_ms = CASE
  WHEN EXISTS (SELECT 1 FROM account_sessions s WHERE s.account_id = accounts.id)
    OR EXISTS (SELECT 1 FROM person_sessions ps JOIN people p ON p.id = ps.person_id WHERE p.account_id = accounts.id)
  THEN CAST(strftime('%s', 'now') AS INTEGER) * 1000
  ELSE MAX(created_ms, last_login_ms) END;
