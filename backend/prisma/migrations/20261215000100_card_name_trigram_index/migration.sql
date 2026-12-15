-- Hand-written: card search filters names with ILIKE '%q%' (Prisma contains
-- with mode insensitive). The B-tree index on name only helps with sorting,
-- so a substring match still reads every printing. A trigram GIN index lets
-- PostgreSQL find the matching names directly. pg_trgm ships with PostgreSQL
-- and is a trusted extension, so the database owner can create it.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateIndex
CREATE INDEX "card_catalog_name_trgm_idx" ON "card_catalog" USING GIN ("name" gin_trgm_ops);
