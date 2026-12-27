-- Con-Flohmarkt: Angebote und Nachrichten zwischen Verkäufer und Interessenten. Nur hinzufügend.
-- Bezahlt wird nicht über die App – Käufer und Verkäufer verabreden sich.

CREATE TABLE market_items (
  id          TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  seller_id   TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  price       TEXT NOT NULL DEFAULT '',        -- frei, z. B. „15 €“, „VB“, „Tausch“
  condition   TEXT NOT NULL DEFAULT '',        -- neu, wie neu, gut, bespielt
  note        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'reserved', 'sold')),
  buyer_id    TEXT,                            -- reserviert/verkauft an (Person dieser Con)
  created_ms  INTEGER NOT NULL,
  updated_ms  INTEGER NOT NULL
);
CREATE INDEX market_items_con ON market_items (con_id, created_ms);

-- Gespräch = (Angebot, Interessent). Nur Verkäufer und Interessent sehen es.
CREATE TABLE market_messages (
  id          TEXT PRIMARY KEY,
  item_id     TEXT NOT NULL REFERENCES market_items(id) ON DELETE CASCADE,
  buyer_id    TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  from_id     TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  created_ms  INTEGER NOT NULL,
  read_ms     INTEGER
);
CREATE INDEX market_messages_thread ON market_messages (item_id, buyer_id, created_ms);
CREATE INDEX market_messages_buyer ON market_messages (buyer_id);
