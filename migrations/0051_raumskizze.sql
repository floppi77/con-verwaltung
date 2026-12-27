-- Raumskizze (0.57): in der Verwaltung gezeichneter Plan als Daten (Raumform, Tische mit Plätzen, Rechtecke, Türen, Fenster, Texte),
-- damit er sich wieder bearbeiten lässt. Das Bild daraus zeichnet der Browser und lädt es wie ein Foto hoch. NULL = hochgeladenes Bild.
ALTER TABLE room_plans ADD COLUMN sketch TEXT;
