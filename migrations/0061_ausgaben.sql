-- Unabhängig von Anmeldungen und Con aufbewahren. Belege nur einzeln abrufen.
CREATE TABLE expenses (
  id TEXT PRIMARY KEY NOT NULL, con_id TEXT NOT NULL, con_name TEXT NOT NULL,
  category TEXT NOT NULL, date TEXT NOT NULL, number TEXT NOT NULL,
  payee TEXT NOT NULL, note TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount > 0), currency TEXT NOT NULL,
  paid_date TEXT NOT NULL DEFAULT '', paid_recorded_ms INTEGER,
  created_ms INTEGER NOT NULL, cancelled_ms INTEGER, cancel_reason TEXT NOT NULL DEFAULT '',
  receipt TEXT NOT NULL DEFAULT '', receipt_hash TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX expenses_active ON expenses(con_id, payee COLLATE NOCASE, number COLLATE NOCASE) WHERE cancelled_ms IS NULL;
CREATE INDEX expenses_con ON expenses(con_id, date);
CREATE TABLE expense_files (
  expense_id TEXT PRIMARY KEY NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  content TEXT NOT NULL
);
CREATE TRIGGER currency_expense AFTER INSERT ON expenses BEGIN
  INSERT INTO settings(key,value) VALUES('currency_locked','true') ON CONFLICT(key) DO NOTHING;
END;
