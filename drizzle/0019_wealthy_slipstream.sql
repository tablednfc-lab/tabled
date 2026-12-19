ALTER TABLE "orders" ADD COLUMN "stay_id" text;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_stay_id_hotel_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."hotel_stays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "orders_stayId_idx" ON "orders" USING btree ("stay_id");
--> statement-breakpoint
UPDATE "orders" AS o
SET "stay_id" = s.id
FROM "hotel_stays" AS s
WHERE o."stay_id" IS NULL
  AND o."order_type" = 'room-service'
  AND o."room_id" = s."room_id"
  AND s."check_in_at" <= o."created_at"
  AND (s."closed_at" IS NULL OR s."closed_at" >= o."created_at");
