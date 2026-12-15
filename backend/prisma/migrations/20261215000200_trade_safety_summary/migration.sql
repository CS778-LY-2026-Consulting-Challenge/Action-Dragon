BEGIN;

ALTER TABLE trade_lines
  ADD COLUMN set_code text,
  ADD COLUMN set_name text,
  ADD COLUMN collector_number text,
  ADD COLUMN catalog_language text,
  ADD COLUMN printing_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN unit_price_usd numeric(10,2),
  ADD COLUMN price_observed_at timestamptz(3);

-- The header trigger inserts the first line, and the API inserts subsequent lines.
-- Capture both paths here so reads never depend on a later catalogue refresh.
CREATE FUNCTION ad_snapshot_trade_summary() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT c.set_code, c.set_name, c.collector_number, c.lang,
         i.printing_confirmed AND i.card_id = c.id,
         CASE WHEN i.printing_confirmed AND i.card_id = c.id
                AND (NEW.language IS NULL OR c.lang IS NULL OR lower(NEW.language) = lower(c.lang))
              THEN CASE NEW.finish WHEN 'NONFOIL' THEN c.price_usd WHEN 'FOIL' THEN c.price_usd_foil END
         END, c.price_updated_at
    INTO NEW.set_code, NEW.set_name, NEW.collector_number, NEW.catalog_language,
         NEW.printing_confirmed, NEW.unit_price_usd, NEW.price_observed_at
    FROM card_catalog c JOIN items i ON i.id = NEW.item_id
    WHERE c.id = NEW.card_id;
  NEW.printing_confirmed := coalesce(NEW.printing_confirmed, false);
  IF NEW.unit_price_usd IS NULL THEN NEW.price_observed_at := NULL; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trade_summary_insert BEFORE INSERT ON trade_lines
  FOR EACH ROW EXECUTE FUNCTION ad_snapshot_trade_summary();

-- Existing pending requests receive their first quote when this feature is installed.
CREATE TRIGGER trade_summary_backfill BEFORE UPDATE OF position ON trade_lines
  FOR EACH ROW EXECUTE FUNCTION ad_snapshot_trade_summary();
UPDATE trade_lines l SET position = l.position FROM trade_requests t
  WHERE l.trade_id = t.id AND t.status = 'PENDING';
DROP TRIGGER trade_summary_backfill ON trade_lines;

-- For older accepted and closed requests, recover printing identifiers only.
UPDATE trade_lines l SET set_code = c.set_code, set_name = c.set_name,
  collector_number = c.collector_number, catalog_language = c.lang
  FROM card_catalog c, trade_requests t
  WHERE c.id = l.card_id AND t.id = l.trade_id AND t.status <> 'PENDING';
COMMIT;
