BEGIN;
-- Keep new requests from arriving between the backfill and trigger installation.
LOCK TABLE trade_requests IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE trade_lines (
  trade_id uuid NOT NULL REFERENCES trade_requests(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  item_id uuid NOT NULL REFERENCES items(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  position integer NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 9999),
  card_id uuid NOT NULL,
  card_name text NOT NULL,
  finish "Finish" NOT NULL,
  condition "Condition" NOT NULL,
  language varchar(16),
  PRIMARY KEY (trade_id, item_id)
);
CREATE INDEX trade_lines_item_id_idx ON trade_lines(item_id);

-- Copy the original snapshots, including trades whose inventory has since changed.
INSERT INTO trade_lines
SELECT id, item_id, 0, quantity, requested_card_id, requested_card_name,
       requested_finish, requested_condition, requested_language FROM trade_requests;

-- Existing clients and seed scripts can still insert the first lot through the header.
ALTER TABLE trade_requests DROP CONSTRAINT trades_single_card,
  ADD CONSTRAINT trades_first_line_quantity CHECK (quantity BETWEEN 1 AND 9999);
CREATE FUNCTION ad_first_trade_line() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO trade_lines VALUES (NEW.id, NEW.item_id, 0, NEW.quantity, NEW.requested_card_id,
    NEW.requested_card_name, NEW.requested_finish, NEW.requested_condition, NEW.requested_language);
  RETURN NEW;
END;
$$;
CREATE TRIGGER first_trade_line AFTER INSERT ON trade_requests
  FOR EACH ROW EXECUTE FUNCTION ad_first_trade_line();

CREATE FUNCTION ad_fixed_trade_quantity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.quantity <> OLD.quantity THEN
    RAISE EXCEPTION 'Requested quantities are immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fixed_trade_quantity BEFORE UPDATE OF quantity ON trade_requests
  FOR EACH ROW EXECUTE FUNCTION ad_fixed_trade_quantity();
COMMIT;
