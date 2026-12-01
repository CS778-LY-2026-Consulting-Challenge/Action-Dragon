BEGIN;
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Finish" AS ENUM ('NONFOIL', 'FOIL', 'OTHER', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "Condition" AS ENUM ('NM', 'LP', 'MP', 'HP', 'DMG', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "TradeStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "areas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(100) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "display_name" VARCHAR(80) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "avatar_url" TEXT,
    "area_id" UUID,
    "location_opt_in" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venues" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "area_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "address" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "venues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_catalog" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "scryfall_id" UUID,
    "oracle_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "set_code" TEXT NOT NULL,
    "collector_number" TEXT NOT NULL,
    "image_url" TEXT,

    CONSTRAINT "card_catalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "collection_id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "finish" "Finish" NOT NULL DEFAULT 'UNKNOWN',
    "language" VARCHAR(16),
    "condition" "Condition" NOT NULL DEFAULT 'UNKNOWN',
    "quantity" INTEGER NOT NULL,
    "trade_quantity" INTEGER NOT NULL DEFAULT 0,
    "purchase_price" DECIMAL(12,2),
    "currency" CHAR(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wishlist_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "oracle_id" UUID NOT NULL,
    "card_id" UUID,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wishlist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trade_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "requester_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "status" "TradeStatus" NOT NULL DEFAULT 'PENDING',
    "venue_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "trade_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "trade_request_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "areas_city_name_key" ON "areas"("city", "name");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_area_id_location_opt_in_idx" ON "users"("area_id", "location_opt_in");

-- CreateIndex
CREATE UNIQUE INDEX "venues_area_id_name_key" ON "venues"("area_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "card_catalog_scryfall_id_key" ON "card_catalog"("scryfall_id");

-- CreateIndex
CREATE INDEX "card_catalog_oracle_id_idx" ON "card_catalog"("oracle_id");

-- CreateIndex
CREATE INDEX "card_catalog_name_idx" ON "card_catalog"("name");

-- CreateIndex
CREATE INDEX "card_catalog_set_code_collector_number_idx" ON "card_catalog"("set_code", "collector_number");

-- CreateIndex
CREATE UNIQUE INDEX "card_catalog_id_oracle_id_key" ON "card_catalog"("id", "oracle_id");

-- CreateIndex
CREATE UNIQUE INDEX "collections_user_id_name_key" ON "collections"("user_id", "name");

-- CreateIndex
CREATE INDEX "items_collection_id_idx" ON "items"("collection_id");

-- CreateIndex
CREATE INDEX "items_card_id_trade_quantity_idx" ON "items"("card_id", "trade_quantity");

-- CreateIndex
CREATE INDEX "wishlist_items_user_id_idx" ON "wishlist_items"("user_id");

-- CreateIndex
CREATE INDEX "wishlist_items_oracle_id_idx" ON "wishlist_items"("oracle_id");

-- CreateIndex
CREATE INDEX "wishlist_items_card_id_oracle_id_idx" ON "wishlist_items"("card_id", "oracle_id");

-- CreateIndex
CREATE INDEX "trade_requests_requester_id_status_idx" ON "trade_requests"("requester_id", "status");

-- CreateIndex
CREATE INDEX "trade_requests_owner_id_status_idx" ON "trade_requests"("owner_id", "status");

-- CreateIndex
CREATE INDEX "trade_requests_item_id_status_idx" ON "trade_requests"("item_id", "status");

-- CreateIndex
CREATE INDEX "trade_requests_venue_id_idx" ON "trade_requests"("venue_id");

-- CreateIndex
CREATE INDEX "messages_trade_request_id_created_at_id_idx" ON "messages"("trade_request_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "messages_sender_id_idx" ON "messages"("sender_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "venues" ADD CONSTRAINT "venues_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "collections" ADD CONSTRAINT "collections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "card_catalog"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_card_id_oracle_id_fkey" FOREIGN KEY ("card_id", "oracle_id") REFERENCES "card_catalog"("id", "oracle_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trade_requests" ADD CONSTRAINT "trade_requests_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trade_requests" ADD CONSTRAINT "trade_requests_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trade_requests" ADD CONSTRAINT "trade_requests_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "trade_requests" ADD CONSTRAINT "trade_requests_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_trade_request_id_fkey" FOREIGN KEY ("trade_request_id") REFERENCES "trade_requests"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Business invariants that Prisma 6 cannot express.
ALTER TABLE areas ADD CONSTRAINT areas_coordinates CHECK
  (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180);
ALTER TABLE users ADD CONSTRAINT users_normalized_email CHECK
  (email = lower(btrim(email)) AND length(email) > 0),
  ADD CONSTRAINT users_shared_area CHECK (NOT location_opt_in OR area_id IS NOT NULL);
ALTER TABLE items ADD CONSTRAINT items_stock CHECK
  (quantity > 0 AND trade_quantity BETWEEN 0 AND quantity),
  ADD CONSTRAINT items_purchase CHECK ((purchase_price IS NULL) = (currency IS NULL)
    AND (purchase_price IS NULL OR (purchase_price >= 0 AND purchase_price <> 'NaN'::numeric))
    AND (currency IS NULL OR currency ~ '^[A-Z]{3}$'));
ALTER TABLE wishlist_items ADD CONSTRAINT wishlist_positive_quantity CHECK (quantity > 0);
CREATE UNIQUE INDEX wishlist_any_printing ON wishlist_items(user_id, oracle_id) WHERE card_id IS NULL;
CREATE UNIQUE INDEX wishlist_specific_printing ON wishlist_items(user_id, card_id) WHERE card_id IS NOT NULL;
ALTER TABLE trade_requests ADD CONSTRAINT trades_distinct_users CHECK (requester_id <> owner_id),
  ADD CONSTRAINT trades_single_card CHECK (quantity = 1),
  ADD CONSTRAINT trades_event_times CHECK (
    (responded_at IS NULL OR responded_at >= created_at) AND
    (status NOT IN ('ACCEPTED', 'DECLINED', 'COMPLETED') OR responded_at IS NOT NULL) AND
    ((status = 'COMPLETED') = (completed_at IS NOT NULL)) AND
    (completed_at IS NULL OR completed_at >= responded_at));
CREATE UNIQUE INDEX trades_one_active_request ON trade_requests(requester_id, item_id)
  WHERE status IN ('PENDING','ACCEPTED');
ALTER TABLE messages ADD CONSTRAINT messages_content CHECK (
  char_length(content) BETWEEN 1 AND 2000 AND content ~ '[^[:space:]]');

CREATE FUNCTION ad_check_trade_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND
      (NEW.requester_id, NEW.owner_id, NEW.item_id) IS DISTINCT FROM
      (OLD.requester_id, OLD.owner_id, OLD.item_id) THEN
    RAISE EXCEPTION 'Trade participants and item are immutable' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM items i JOIN collections c ON c.id=i.collection_id
                 WHERE i.id=NEW.item_id AND c.user_id=NEW.owner_id) THEN
    RAISE EXCEPTION 'Owner must hold the requested item' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trade_identity BEFORE INSERT OR UPDATE OF requester_id,owner_id,item_id
  ON trade_requests FOR EACH ROW EXECUTE FUNCTION ad_check_trade_identity();

CREATE FUNCTION ad_check_message_sender() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM trade_requests t WHERE t.id=NEW.trade_request_id
             AND NEW.sender_id NOT IN (t.requester_id,t.owner_id)) THEN
    RAISE EXCEPTION 'Sender must participate in this trade' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER message_participant BEFORE INSERT OR UPDATE OF trade_request_id,sender_id
  ON messages FOR EACH ROW EXECUTE FUNCTION ad_check_message_sender();

CREATE FUNCTION ad_set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION ad_set_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON venues FOR EACH ROW EXECUTE FUNCTION ad_set_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON collections FOR EACH ROW EXECUTE FUNCTION ad_set_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON items FOR EACH ROW EXECUTE FUNCTION ad_set_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON wishlist_items FOR EACH ROW EXECUTE FUNCTION ad_set_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON trade_requests FOR EACH ROW EXECUTE FUNCTION ad_set_updated_at();
COMMIT;
