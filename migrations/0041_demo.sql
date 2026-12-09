-- Demo-Modus (nur wirksam mit dem Cloudflare-Secret DEMO_MODE, siehe docs/Demo.md). Auf allen anderen Instanzen bleiben Spalte und Tabelle leer.
-- Besucher-Admin der Demo („Als Demo-Admin ausprobieren“): kann sich nie mit Passwort anmelden und hat eingeschränkte Rechte.
ALTER TABLE admins ADD COLUMN demo INTEGER NOT NULL DEFAULT 0;
-- Demo-Postausgang: Mails, die im Demo-Modus nicht verschickt, sondern nur gezeigt werden
CREATE TABLE demo_outbox (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  to_addr     TEXT    NOT NULL,
  subject     TEXT    NOT NULL,
  body        TEXT    NOT NULL,
  created_ms  INTEGER NOT NULL
);
