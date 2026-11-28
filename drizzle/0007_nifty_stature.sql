CREATE TABLE "dining_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"table_id" text,
	"table_label" text NOT NULL,
	"code" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"customer_name" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"closed_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "session_id" text;--> statement-breakpoint
ALTER TABLE "dining_sessions" ADD CONSTRAINT "dining_sessions_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dining_sessions" ADD CONSTRAINT "dining_sessions_table_id_restaurant_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."restaurant_tables"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dining_sessions_code_idx" ON "dining_sessions" USING btree ("restaurant_id","code");--> statement-breakpoint
CREATE INDEX "dining_sessions_restaurantId_idx" ON "dining_sessions" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "dining_sessions_tableId_idx" ON "dining_sessions" USING btree ("table_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_session_id_dining_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."dining_sessions"("id") ON DELETE set null ON UPDATE no action;