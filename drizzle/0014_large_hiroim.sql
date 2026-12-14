CREATE TABLE "hotel_folio_charges" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"stay_id" text NOT NULL,
	"room_id" text,
	"room_label" text NOT NULL,
	"order_id" text,
	"request_id" text,
	"kind" text DEFAULT 'food' NOT NULL,
	"description" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"amount" integer NOT NULL,
	"is_paid" boolean DEFAULT false NOT NULL,
	"paid_at" timestamp,
	"payment_method" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_folio_charges_kind_check" CHECK ("hotel_folio_charges"."kind" in ('food','service')),
	CONSTRAINT "hotel_folio_charges_quantity_check" CHECK ("hotel_folio_charges"."quantity" > 0),
	CONSTRAINT "hotel_folio_charges_paymentMethod_check" CHECK ("hotel_folio_charges"."payment_method" is null or "hotel_folio_charges"."payment_method" in ('cash','upi','card'))
);
--> statement-breakpoint
CREATE TABLE "hotel_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"room_id" text,
	"room_label" text NOT NULL,
	"stay_id" text,
	"service_id" text,
	"service_name" text NOT NULL,
	"is_paid" boolean DEFAULT false NOT NULL,
	"amount" integer DEFAULT 0 NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_requests_status_check" CHECK ("hotel_requests"."status" in ('pending','accepted','in_progress','completed','rejected')),
	CONSTRAINT "hotel_requests_quantity_check" CHECK ("hotel_requests"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "hotel_rooms" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"label" text NOT NULL,
	"floor" text,
	"room_type" text,
	"status" text DEFAULT 'available' NOT NULL,
	"qr_token" text NOT NULL,
	"qr_revoked_at" timestamp,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_rooms_status_check" CHECK ("hotel_rooms"."status" in ('available','occupied','cleaning','maintenance'))
);
--> statement-breakpoint
CREATE TABLE "hotel_services" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"name" text NOT NULL,
	"is_paid" boolean DEFAULT false NOT NULL,
	"price" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hotel_stays" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"room_id" text,
	"room_label" text NOT NULL,
	"guest_name" text,
	"guest_phone" text,
	"status" text DEFAULT 'open' NOT NULL,
	"opened_at" timestamp DEFAULT now() NOT NULL,
	"closed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_stays_status_check" CHECK ("hotel_stays"."status" in ('open','closed'))
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "room_id" text;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "business_type" text DEFAULT 'restaurant' NOT NULL;--> statement-breakpoint
ALTER TABLE "hotel_folio_charges" ADD CONSTRAINT "hotel_folio_charges_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_folio_charges" ADD CONSTRAINT "hotel_folio_charges_stay_id_hotel_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."hotel_stays"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_folio_charges" ADD CONSTRAINT "hotel_folio_charges_room_id_hotel_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."hotel_rooms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_folio_charges" ADD CONSTRAINT "hotel_folio_charges_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_folio_charges" ADD CONSTRAINT "hotel_folio_charges_request_id_hotel_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."hotel_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_requests" ADD CONSTRAINT "hotel_requests_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_requests" ADD CONSTRAINT "hotel_requests_room_id_hotel_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."hotel_rooms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_requests" ADD CONSTRAINT "hotel_requests_stay_id_hotel_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."hotel_stays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_requests" ADD CONSTRAINT "hotel_requests_service_id_hotel_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."hotel_services"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_rooms" ADD CONSTRAINT "hotel_rooms_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_services" ADD CONSTRAINT "hotel_services_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD CONSTRAINT "hotel_stays_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_stays" ADD CONSTRAINT "hotel_stays_room_id_hotel_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."hotel_rooms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hotel_folio_charges_restaurantId_idx" ON "hotel_folio_charges" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "hotel_folio_charges_stayId_idx" ON "hotel_folio_charges" USING btree ("stay_id");--> statement-breakpoint
CREATE INDEX "hotel_folio_charges_isPaid_idx" ON "hotel_folio_charges" USING btree ("is_paid");--> statement-breakpoint
CREATE INDEX "hotel_requests_restaurantId_idx" ON "hotel_requests" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "hotel_requests_roomId_idx" ON "hotel_requests" USING btree ("room_id");--> statement-breakpoint
CREATE INDEX "hotel_requests_stayId_idx" ON "hotel_requests" USING btree ("stay_id");--> statement-breakpoint
CREATE INDEX "hotel_requests_status_idx" ON "hotel_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "hotel_requests_createdAt_idx" ON "hotel_requests" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "hotel_rooms_qrToken_idx" ON "hotel_rooms" USING btree ("qr_token");--> statement-breakpoint
CREATE UNIQUE INDEX "hotel_rooms_restaurant_label_idx" ON "hotel_rooms" USING btree ("restaurant_id","label");--> statement-breakpoint
CREATE INDEX "hotel_rooms_restaurantId_idx" ON "hotel_rooms" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "hotel_services_restaurantId_idx" ON "hotel_services" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "hotel_stays_restaurantId_idx" ON "hotel_stays" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "hotel_stays_roomId_idx" ON "hotel_stays" USING btree ("room_id");--> statement-breakpoint
CREATE INDEX "hotel_stays_status_idx" ON "hotel_stays" USING btree ("status");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_room_id_hotel_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."hotel_rooms"("id") ON DELETE set null ON UPDATE no action;