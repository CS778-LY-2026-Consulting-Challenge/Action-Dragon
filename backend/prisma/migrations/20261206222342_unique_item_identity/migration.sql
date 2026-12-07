/*
  Warnings:

  - A unique constraint covering the columns `[collection_id,card_id,finish,condition,language]` on the table `items` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "items_collection_id_card_id_finish_condition_language_key" ON "items"("collection_id", "card_id", "finish", "condition", "language") NULLS NOT DISTINCT;
