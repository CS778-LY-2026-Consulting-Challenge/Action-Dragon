BEGIN;
ALTER TABLE card_catalog
  ADD COLUMN lang TEXT,
  ADD COLUMN set_name TEXT,
  ADD COLUMN rarity TEXT,
  ADD COLUMN released_at DATE,
  ADD COLUMN image_uris JSONB,
  ADD COLUMN artist TEXT,
  ADD COLUMN finishes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN layout TEXT,
  ADD COLUMN mana_cost TEXT,
  ADD COLUMN type_line TEXT,
  ADD COLUMN oracle_text TEXT,
  ADD COLUMN prices JSONB,
  ADD COLUMN price_usd DECIMAL(10,2),
  ADD COLUMN price_usd_foil DECIMAL(10,2),
  ADD COLUMN price_updated_at TIMESTAMPTZ(3),
  ADD COLUMN digital BOOLEAN,
  ADD COLUMN card_faces JSONB;
COMMIT;
