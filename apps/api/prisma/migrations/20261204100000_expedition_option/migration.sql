-- The option of a choice place a trip took (mining rules). Trips from before the rules keep NULL.
ALTER TABLE "expeditions" ADD COLUMN "option_id" TEXT;
