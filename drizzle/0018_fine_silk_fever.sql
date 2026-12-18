ALTER TABLE "hotel_folio_charges" DROP CONSTRAINT "hotel_folio_charges_kind_check";--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "guest_email" text;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "guest_address" text;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "id_proof_type" text;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "id_proof_number" text;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "check_in_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "expected_check_out_at" timestamp;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "nights" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "rate_per_night" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "adults" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "children" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD COLUMN "advance_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hotel_folio_charges" ADD CONSTRAINT "hotel_folio_charges_kind_check" CHECK ("hotel_folio_charges"."kind" in ('food','service','room','adjustment'));--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD CONSTRAINT "hotel_stays_nights_check" CHECK ("hotel_stays"."nights" >= 1);--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD CONSTRAINT "hotel_stays_rate_check" CHECK ("hotel_stays"."rate_per_night" >= 0);--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD CONSTRAINT "hotel_stays_adults_check" CHECK ("hotel_stays"."adults" >= 1);--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD CONSTRAINT "hotel_stays_children_check" CHECK ("hotel_stays"."children" >= 0);--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD CONSTRAINT "hotel_stays_advance_check" CHECK ("hotel_stays"."advance_amount" >= 0);