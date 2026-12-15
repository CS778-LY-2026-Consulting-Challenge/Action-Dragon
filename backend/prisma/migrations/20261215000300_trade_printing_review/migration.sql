BEGIN;
LOCK TABLE items IN SHARE ROW EXCLUSIVE MODE;
ALTER TABLE trade_requests ADD COLUMN owner_reviewed_revision integer NOT NULL DEFAULT 0,
  ADD COLUMN requester_reviewed_revision integer NOT NULL DEFAULT 0;
ALTER TABLE trade_lines ADD COLUMN printing_revision integer NOT NULL DEFAULT 0,
  ADD COLUMN revised_printing_confirmed boolean;

-- Keep the original snapshot and track withdrawals even when the owner restores
-- confirmation before either participant reopens the request.
CREATE FUNCTION ad_revise_pending_printing() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE trade_lines l SET printing_revision = l.printing_revision + 1,
      revised_printing_confirmed = NEW.printing_confirmed AND NEW.card_id = l.card_id
    FROM trade_requests t
    WHERE l.item_id = NEW.id AND t.id = l.trade_id AND t.status = 'PENDING'
      AND (OLD.printing_confirmed OR l.printing_revision > 0);
  RETURN NEW;
END;
$$;
CREATE TRIGGER trade_printing_review AFTER UPDATE OF printing_confirmed ON items
  FOR EACH ROW WHEN (OLD.printing_confirmed IS DISTINCT FROM NEW.printing_confirmed)
  EXECUTE FUNCTION ad_revise_pending_printing();

UPDATE trade_lines l SET printing_revision = 1, revised_printing_confirmed = false
  FROM items i, trade_requests t WHERE l.item_id = i.id AND t.id = l.trade_id
  AND t.status = 'PENDING' AND l.printing_confirmed AND NOT i.printing_confirmed;
COMMIT;
