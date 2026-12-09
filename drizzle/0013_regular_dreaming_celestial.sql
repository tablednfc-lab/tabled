CREATE TABLE "inventory_items" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"name" text NOT NULL,
	"sku" text,
	"category" text NOT NULL,
	"unit" text NOT NULL,
	"current_quantity" numeric(14, 3) DEFAULT '0' NOT NULL,
	"reorder_level" numeric(14, 3) DEFAULT '0' NOT NULL,
	"unit_cost" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_items_unit_check" CHECK ("inventory_items"."unit" in ('kg','g','litre','ml','piece','packet','bottle','box','dozen')),
	CONSTRAINT "inventory_items_currentQuantity_check" CHECK ("inventory_items"."current_quantity" >= 0),
	CONSTRAINT "inventory_items_reorderLevel_check" CHECK ("inventory_items"."reorder_level" >= 0),
	CONSTRAINT "inventory_items_unitCost_check" CHECK ("inventory_items"."unit_cost" is null or "inventory_items"."unit_cost" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"inventory_item_id" text NOT NULL,
	"type" text NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"reference" text,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movements_type_check" CHECK ("stock_movements"."type" in ('in','out','adjust','waste'))
);
--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_inventory_item_id_inventory_items_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_items_restaurantId_idx" ON "inventory_items" USING btree ("restaurant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_items_restaurantId_sku_idx" ON "inventory_items" USING btree ("restaurant_id","sku");--> statement-breakpoint
CREATE INDEX "stock_movements_restaurantId_idx" ON "stock_movements" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "stock_movements_inventoryItemId_idx" ON "stock_movements" USING btree ("inventory_item_id");--> statement-breakpoint
CREATE INDEX "stock_movements_createdAt_idx" ON "stock_movements" USING btree ("created_at");