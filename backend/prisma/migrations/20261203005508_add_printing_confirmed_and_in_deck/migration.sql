-- AlterTable
ALTER TABLE "items" ADD COLUMN     "in_deck" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "printing_confirmed" BOOLEAN NOT NULL DEFAULT false;
