CREATE TABLE "subscriptions" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"plan" text DEFAULT 'tabled-monthly' NOT NULL,
	"status" text DEFAULT 'trialing' NOT NULL,
	"price" integer DEFAULT 49900 NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"trial_ends_at" timestamp,
	"current_period_end" timestamp,
	"cancelled_at" timestamp,
	"note" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "theme" text DEFAULT 'ember' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "role" text DEFAULT 'owner' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "subscriptions_restaurantId_idx" ON "subscriptions" USING btree ("restaurant_id");