CREATE TABLE "subscription_payments" (
	"id" text PRIMARY KEY NOT NULL,
	"subscription_id" text NOT NULL,
	"amount" integer NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"months" integer NOT NULL,
	"paid_at" timestamp NOT NULL,
	"note" text,
	"recorded_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "suspended_at" timestamp;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "last_payment_amount" integer;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "last_payment_months" integer;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "last_payment_at" timestamp;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_subscription_id_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscription_payments_subscriptionId_idx" ON "subscription_payments" USING btree ("subscription_id");