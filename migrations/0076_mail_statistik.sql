-- Statistiken: verschickte Mails je Tag, Con und Art (nur Zahlen, überleben das Löschen). Nur hinzufügend.
CREATE TABLE mail_stats (day TEXT NOT NULL, con_id TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, con_id, kind)) WITHOUT ROWID;
-- Rückrechnung aus dem, was noch da ist (Tag in UTC, ohne Testadressen auf .invalid)
INSERT INTO mail_stats (day, con_id, kind, n)
  SELECT date(sent_ms / 1000, 'unixepoch'), con_id, 'einladung', COUNT(*) FROM invites
  WHERE status = 'sent' AND sent_ms IS NOT NULL AND lower(trim(email)) NOT LIKE '%.invalid' GROUP BY 1, 2;
INSERT INTO mail_stats (day, con_id, kind, n)
  SELECT date(reminded_ms / 1000, 'unixepoch'), con_id, 'erinnerung', COUNT(*) FROM invites
  WHERE reminded_ms IS NOT NULL AND lower(trim(email)) NOT LIKE '%.invalid' GROUP BY 1, 2;
INSERT INTO mail_stats (day, con_id, kind, n)
  SELECT date(r.sent_ms / 1000, 'unixepoch'), r.con_id, CASE WHEN m.audience IN ('zusage', 'warteliste') THEN 'zusage' ELSE 'rundmail' END, COUNT(*)
  FROM mailing_recipients r JOIN mailings m ON m.id = r.mailing_id
  WHERE r.status = 'sent' AND r.sent_ms IS NOT NULL AND lower(trim(r.email)) NOT LIKE '%.invalid' GROUP BY 1, 2, 3;
-- Zugangs-Mails: Personen einer Anmeldung teilen sich eine Mail (gleicher Zeitpunkt, gleiche Adresse); 1 und 2 sind Merker, keine Zeiten
INSERT INTO mail_stats (day, con_id, kind, n)
  SELECT date(sent_ms / 1000, 'unixepoch'), con_id, 'zugang', COUNT(*) FROM (
    SELECT DISTINCT a.registration_id, a.sent_ms, g.con_id, lower(trim(COALESCE(NULLIF(p.email, ''), g.email))) AS mail
    FROM access_mails a JOIN registrations g ON g.id = a.registration_id JOIN registrants p ON p.id = a.registrant_id WHERE a.sent_ms > 1000000000000)
  WHERE mail NOT LIKE '%.invalid' GROUP BY 1, 2;
INSERT INTO mail_stats (day, con_id, kind, n)
  SELECT date(sent_ms / 1000, 'unixepoch'), con_id, 'rechnung', COUNT(*) FROM invoices
  WHERE sent_ms IS NOT NULL AND lower(trim(COALESCE(sent_to, ''))) NOT LIKE '%.invalid' GROUP BY 1, 2;
-- Ab hier ist alles vollständig gezählt
INSERT INTO mail_stats (day, con_id, kind, n) VALUES (date('now'), '', 'start', 0);
