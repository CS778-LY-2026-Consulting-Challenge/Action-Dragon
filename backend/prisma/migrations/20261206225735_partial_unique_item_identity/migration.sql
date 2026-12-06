-- DropIndex
DROP INDEX "items_collection_id_card_id_finish_condition_language_key";

-- Hand-written: Prisma cannot express a partial index. Same approach as
-- wishlist_any_printing and trades_one_active_request in the first migration.
-- An archived row must not keep its slot, or deleting a card and adding it
-- back again would be rejected as a duplicate.

CREATE UNIQUE INDEX items_one_live_row
     ON items(collection_id, card_id, finish, condition, language)
     NULLS NOT DISTINCT
     WHERE archived_at IS NULL;