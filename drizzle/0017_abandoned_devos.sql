ALTER TABLE "subscriptions" ALTER COLUMN "price" SET DEFAULT 129900;
-- Reprice existing subscriptions that are still on the old ₹899 plan.
UPDATE "subscriptions" SET "price" = 129900 WHERE "price" = 89900;
