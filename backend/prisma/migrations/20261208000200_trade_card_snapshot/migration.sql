BEGIN;

ALTER TABLE trade_requests
  ADD COLUMN requested_card_id UUID,
  ADD COLUMN requested_card_name TEXT,
  ADD COLUMN requested_finish "Finish",
  ADD COLUMN requested_condition "Condition",
  ADD COLUMN requested_language VARCHAR(16);

-- Older trades have no historical snapshot. Preserve the identity visible at migration time.
ALTER TABLE trade_requests DISABLE TRIGGER set_updated_at;
UPDATE trade_requests t
SET requested_card_id = i.card_id, requested_card_name = k.name,
    requested_finish = i.finish, requested_condition = i.condition, requested_language = i.language
FROM items i JOIN card_catalog k ON k.id = i.card_id
WHERE i.id = t.item_id;
ALTER TABLE trade_requests ENABLE TRIGGER set_updated_at;

ALTER TABLE trade_requests
  ALTER COLUMN requested_card_id SET NOT NULL,
  ALTER COLUMN requested_card_name SET NOT NULL,
  ALTER COLUMN requested_finish SET NOT NULL,
  ALTER COLUMN requested_condition SET NOT NULL;

CREATE FUNCTION ad_capture_requested_card() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT i.card_id, k.name, i.finish, i.condition, i.language
    INTO NEW.requested_card_id, NEW.requested_card_name, NEW.requested_finish,
         NEW.requested_condition, NEW.requested_language
    FROM items i JOIN card_catalog k ON k.id = i.card_id
    WHERE i.id = NEW.item_id FOR SHARE OF i;
  ELSIF (NEW.requested_card_id, NEW.requested_card_name, NEW.requested_finish,
         NEW.requested_condition, NEW.requested_language) IS DISTINCT FROM
        (OLD.requested_card_id, OLD.requested_card_name, OLD.requested_finish,
         OLD.requested_condition, OLD.requested_language) THEN
    RAISE EXCEPTION 'The requested card snapshot is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trade_card_snapshot BEFORE INSERT OR UPDATE OF
  requested_card_id, requested_card_name, requested_finish, requested_condition, requested_language
  ON trade_requests FOR EACH ROW EXECUTE FUNCTION ad_capture_requested_card();

COMMIT;
