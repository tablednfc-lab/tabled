import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

export const restaurants = pgTable(
  "restaurants",
  {
    id: id(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    tagline: text("tagline"),
    description: text("description"),
    logoUrl: text("logo_url"),
    logoPublicId: text("logo_public_id"),
    coverUrl: text("cover_url"),
    coverPublicId: text("cover_public_id"),
    address: text("address"),
    phone: text("phone"),
    currency: text("currency").notNull().default("INR"),
    taxPercent: integer("tax_percent").notNull().default(0),
    theme: text("theme").notNull().default("ember"),
    businessType: text("business_type").notNull().default("restaurant"),
    isActive: boolean("is_active").notNull().default(true),
    acceptTakeaway: boolean("accept_takeaway").notNull().default(false),
    acceptDelivery: boolean("accept_delivery").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("restaurants_slug_idx").on(table.slug),
    index("restaurants_ownerId_idx").on(table.ownerId),
  ],
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    plan: text("plan").notNull().default("tabled-monthly"),
    status: text("status").notNull().default("trialing"),
    price: integer("price").notNull().default(129900),
    currency: text("currency").notNull().default("INR"),
    trialEndsAt: timestamp("trial_ends_at"),
    currentPeriodEnd: timestamp("current_period_end"),
    cancelledAt: timestamp("cancelled_at"),
    suspendedAt: timestamp("suspended_at"),
    lastPaymentAmount: integer("last_payment_amount"),
    lastPaymentMonths: integer("last_payment_months"),
    lastPaymentAt: timestamp("last_payment_at"),
    note: text("note"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("subscriptions_restaurantId_idx").on(table.restaurantId),
  ],
);

export const subscriptionPayments = pgTable(
  "subscription_payments",
  {
    id: id(),
    subscriptionId: text("subscription_id")
      .notNull()
      .references(() => subscriptions.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull().default("INR"),
    months: integer("months").notNull(),
    paidAt: timestamp("paid_at").notNull(),
    note: text("note"),
    recordedBy: text("recorded_by"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("subscription_payments_subscriptionId_idx").on(table.subscriptionId),
  ],
);

export const menuCategories = pgTable(
  "menu_categories",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("menu_categories_restaurantId_idx").on(table.restaurantId)],
);

export const menuItems = pgTable(
  "menu_items",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => menuCategories.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    price: integer("price").notNull(),
    imageUrl: text("image_url"),
    imagePublicId: text("image_public_id"),
    isAvailable: boolean("is_available").notNull().default(true),
    isVeg: boolean("is_veg").notNull().default(true),
    isSpicy: boolean("is_spicy").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("menu_items_restaurantId_idx").on(table.restaurantId),
    index("menu_items_categoryId_idx").on(table.categoryId),
  ],
);

export const restaurantTables = pgTable(
  "restaurant_tables",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    code: text("code").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("restaurant_tables_code_idx").on(
      table.restaurantId,
      table.code,
    ),
    index("restaurant_tables_restaurantId_idx").on(table.restaurantId),
  ],
);

export const diningSessions = pgTable(
  "dining_sessions",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    tableId: text("table_id").references(() => restaurantTables.id, {
      onDelete: "set null",
    }),
    tableLabel: text("table_label").notNull(),
    status: text("status").notNull().default("open"),
    customerName: text("customer_name"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    closedAt: timestamp("closed_at"),
  },
  (table) => [
    index("dining_sessions_restaurantId_idx").on(table.restaurantId),
    index("dining_sessions_tableId_idx").on(table.tableId),
  ],
);

export const orders = pgTable(
  "orders",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => diningSessions.id, {
      onDelete: "set null",
    }),
    tableId: text("table_id").references(() => restaurantTables.id, {
      onDelete: "set null",
    }),
    tableLabel: text("table_label").notNull(),
    roomId: text("room_id").references(() => hotelRooms.id, {
      onDelete: "set null",
    }),
    // Guest stay this order belongs to. Room-service orders are scoped to the
    // stay so a new guest scanning the same room QR never sees a previous
    // guest's order history.
    stayId: text("stay_id").references(() => hotelStays.id, {
      onDelete: "set null",
    }),
    orderType: text("order_type").notNull().default("dine-in"),
    customerName: text("customer_name"),
    customerPhone: text("customer_phone"),
    deliveryAddress: text("delivery_address"),
    note: text("note"),
    status: text("status").notNull().default("pending"),
    subtotal: integer("subtotal").notNull(),
    tax: integer("tax").notNull().default(0),
    total: integer("total").notNull(),
    paymentMethod: text("payment_method"),
    paidAt: timestamp("paid_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("orders_restaurantId_idx").on(table.restaurantId),
    index("orders_createdAt_idx").on(table.createdAt),
    index("orders_stayId_idx").on(table.stayId),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: id(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    menuItemId: text("menu_item_id").references(() => menuItems.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    price: integer("price").notNull(),
    quantity: integer("quantity").notNull(),
    note: text("note"),
  },
  (table) => [index("order_items_orderId_idx").on(table.orderId)],
);

export const orderRequests = pgTable("order_requests", {
  key: text("key").primaryKey(),
  orderId: text("order_id").references(() => orders.id, {
    onDelete: "cascade",
  }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const printerSettings = pgTable(
  "printer_settings",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(false),
    paperWidth: text("paper_width").notNull().default("80"),
    connectionType: text("connection_type").notNull().default("browser"),
    printerName: text("printer_name"),
    model: text("model"),
    host: text("host"),
    port: integer("port"),
    bluetoothAddress: text("bluetooth_address"),
    bluetoothName: text("bluetooth_name"),
    tokenHash: text("token_hash"),
    tokenHint: text("token_hint"),
    status: text("status").notNull().default("unconfigured"),
    lastSeenAt: timestamp("last_seen_at"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("printer_settings_restaurantId_idx").on(table.restaurantId),
  ],
);

export const printJobs = pgTable(
  "print_jobs",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    orderId: text("order_id").references(() => orders.id, {
      onDelete: "cascade",
    }),
    kotType: text("kot_type").notNull().default("new"),
    kind: text("kind").notNull().default("kot"),
    dedupeKey: text("dedupe_key").notNull(),
    snapshot: jsonb("snapshot").notNull(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    claimedAt: timestamp("claimed_at"),
    printedAt: timestamp("printed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("print_jobs_dedupeKey_idx").on(table.dedupeKey),
    index("print_jobs_restaurantId_idx").on(table.restaurantId),
    index("print_jobs_status_idx").on(table.status),
    index("print_jobs_orderId_idx").on(table.orderId),
  ],
);

export const deviceTokens = pgTable(
  "device_tokens",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id").references(() => restaurants.id, {
      onDelete: "cascade",
    }),
    token: text("token").notNull(),
    platform: text("platform").notNull().default("android"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("device_tokens_token_idx").on(table.token),
    index("device_tokens_restaurantId_idx").on(table.restaurantId),
    index("device_tokens_userId_idx").on(table.userId),
  ],
);

/**
 * Manual inventory: the stock master. `currentQuantity` is a cached on-hand
 * value in the item's own unit; the append-only `stock_movements` ledger is
 * the permanent source of truth and must be updated atomically with it.
 * Quantities use NUMERIC(14,3) — never floating point.
 */
export const inventoryItems = pgTable(
  "inventory_items",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sku: text("sku"),
    category: text("category").notNull(),
    unit: text("unit").notNull(),
    currentQuantity: numeric("current_quantity", { precision: 14, scale: 3 })
      .notNull()
      .default("0"),
    reorderLevel: numeric("reorder_level", { precision: 14, scale: 3 })
      .notNull()
      .default("0"),
    unitCost: integer("unit_cost"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("inventory_items_restaurantId_idx").on(table.restaurantId),
    // SKU is optional; Postgres allows multiple NULLs under a unique index, so
    // this only enforces uniqueness when a SKU is actually provided.
    uniqueIndex("inventory_items_restaurantId_sku_idx").on(
      table.restaurantId,
      table.sku,
    ),
    check(
      "inventory_items_unit_check",
      sql`${table.unit} in ('kg','g','litre','ml','piece','packet','bottle','box','dozen')`,
    ),
    check("inventory_items_currentQuantity_check", sql`${table.currentQuantity} >= 0`),
    check("inventory_items_reorderLevel_check", sql`${table.reorderLevel} >= 0`),
    check("inventory_items_unitCost_check", sql`${table.unitCost} is null or ${table.unitCost} >= 0`),
  ],
);

/**
 * Append-only stock ledger. `quantity` is NUMERIC(14,3); sign/interpretation
 * per movement `type` is defined by the future API layer. `createdBy` records
 * which owner user performed the manual movement.
 */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    inventoryItemId: text("inventory_item_id")
      .notNull()
      .references(() => inventoryItems.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    reason: text("reason").notNull(),
    note: text("note"),
    reference: text("reference"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("stock_movements_restaurantId_idx").on(table.restaurantId),
    index("stock_movements_inventoryItemId_idx").on(table.inventoryItemId),
    index("stock_movements_createdAt_idx").on(table.createdAt),
    check(
      "stock_movements_type_check",
      sql`${table.type} in ('in','out','adjust','waste')`,
    ),
  ],
);

/**
 * Hotel rooms. Each room gets a cryptographically random, unguessable QR token
 * used by guest pages (`/h/[token]`). The token is revoked by setting
 * `qrRevokedAt` (e.g. when regenerating), and deactivated by `isActive`.
 * `qrEnabled` pauses new guest orders/requests without touching the token.
 * Rooms are never hard-deleted from the dashboard — use `isActive`.
 */
export const hotelRooms = pgTable(
  "hotel_rooms",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    floor: text("floor"),
    roomType: text("room_type"),
    status: text("status").notNull().default("available"),
    qrToken: text("qr_token").notNull(),
    qrRevokedAt: timestamp("qr_revoked_at"),
    // Per-room QR ordering switch. Turning it off keeps the token intact and
    // only blocks new guest orders/requests, so the printed QR works again
    // when it is turned back on.
    qrEnabled: boolean("qr_enabled").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("hotel_rooms_qrToken_idx").on(table.qrToken),
    uniqueIndex("hotel_rooms_restaurant_label_idx").on(
      table.restaurantId,
      table.label,
    ),
    index("hotel_rooms_restaurantId_idx").on(table.restaurantId),
    check(
      "hotel_rooms_status_check",
      sql`${table.status} in ('available','occupied','cleaning','maintenance')`,
    ),
  ],
);

/**
 * Guest services a hotel offers (towels, cleaning, water, ...). `isPaid`
 * services post a payable charge to the room folio; free services do not.
 * `price` is in minor units (paise).
 */
export const hotelServices = pgTable(
  "hotel_services",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    isPaid: boolean("is_paid").notNull().default(false),
    price: integer("price").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("hotel_services_restaurantId_idx").on(table.restaurantId)],
);

/**
 * A guest's stay in a room. Opening a stay marks the room occupied; the room
 * only returns to `available` when the owner completes checkout. Food orders
 * and paid service requests attach to the open stay for billing.
 */
export const hotelStays = pgTable(
  "hotel_stays",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    roomId: text("room_id").references(() => hotelRooms.id, {
      onDelete: "set null",
    }),
    roomLabel: text("room_label").notNull(),
    guestName: text("guest_name"),
    guestPhone: text("guest_phone"),
    guestEmail: text("guest_email"),
    guestAddress: text("guest_address"),
    idProofType: text("id_proof_type"),
    idProofNumber: text("id_proof_number"),
    notes: text("notes"),
    status: text("status").notNull().default("open"),
    openedAt: timestamp("opened_at").defaultNow().notNull(),
    // Actual arrival captured by the owner at check-in. `openedAt` is kept for
    // backwards compatibility with stays opened by an early guest action.
    checkInAt: timestamp("check_in_at").defaultNow().notNull(),
    expectedCheckOutAt: timestamp("expected_check_out_at"),
    // Actual checkout. `closedAt` is also used by the legacy checkout flow.
    closedAt: timestamp("closed_at"),
    nights: integer("nights").notNull().default(1),
    ratePerNight: integer("rate_per_night").notNull().default(0),
    adults: integer("adults").notNull().default(1),
    children: integer("children").notNull().default(0),
    advanceAmount: integer("advance_amount").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("hotel_stays_restaurantId_idx").on(table.restaurantId),
    index("hotel_stays_roomId_idx").on(table.roomId),
    index("hotel_stays_status_idx").on(table.status),
    // At most one open stay per room. This is the last line of defence against
    // concurrent guest actions opening duplicate stays.
    uniqueIndex("hotel_stays_open_room_idx")
      .on(table.roomId)
      .where(sql`${table.status} = 'open'`),
    check("hotel_stays_status_check", sql`${table.status} in ('open','closed')`),
    check("hotel_stays_nights_check", sql`${table.nights} >= 1`),
    check("hotel_stays_rate_check", sql`${table.ratePerNight} >= 0`),
    check("hotel_stays_adults_check", sql`${table.adults} >= 1`),
    check("hotel_stays_children_check", sql`${table.children} >= 0`),
    check(
      "hotel_stays_advance_check",
      sql`${table.advanceAmount} >= 0`,
    ),
  ],
);

/**
 * Guest service requests raised from a room QR. `serviceName` is a snapshot so
 * history survives service edits/deletions. Free services never produce a
 * folio charge.
 */
export const hotelRequests = pgTable(
  "hotel_requests",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    roomId: text("room_id").references(() => hotelRooms.id, {
      onDelete: "set null",
    }),
    roomLabel: text("room_label").notNull(),
    stayId: text("stay_id").references(() => hotelStays.id, {
      onDelete: "set null",
    }),
    serviceId: text("service_id").references(() => hotelServices.id, {
      onDelete: "set null",
    }),
    serviceName: text("service_name").notNull(),
    isPaid: boolean("is_paid").notNull().default(false),
    amount: integer("amount").notNull().default(0),
    quantity: integer("quantity").notNull().default(1),
    note: text("note"),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("hotel_requests_restaurantId_idx").on(table.restaurantId),
    index("hotel_requests_roomId_idx").on(table.roomId),
    index("hotel_requests_stayId_idx").on(table.stayId),
    index("hotel_requests_status_idx").on(table.status),
    index("hotel_requests_createdAt_idx").on(table.createdAt),
    check(
      "hotel_requests_status_check",
      sql`${table.status} in ('pending','accepted','in_progress','completed','rejected')`,
    ),
    check("hotel_requests_quantity_check", sql`${table.quantity} > 0`),
  ],
);

/**
 * Append-only folio ledger for a stay. `amount` is the line total in minor
 * units (paise). Food orders post a `food` charge; paid services post a
 * `service` charge. Free services never create a row.
 */
export const hotelFolioCharges = pgTable(
  "hotel_folio_charges",
  {
    id: id(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    stayId: text("stay_id")
      .notNull()
      .references(() => hotelStays.id, { onDelete: "cascade" }),
    roomId: text("room_id").references(() => hotelRooms.id, {
      onDelete: "set null",
    }),
    roomLabel: text("room_label").notNull(),
    orderId: text("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    requestId: text("request_id").references(() => hotelRequests.id, {
      onDelete: "set null",
    }),
    kind: text("kind").notNull().default("food"),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull().default(1),
    amount: integer("amount").notNull(),
    isPaid: boolean("is_paid").notNull().default(false),
    paidAt: timestamp("paid_at"),
    paymentMethod: text("payment_method"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("hotel_folio_charges_restaurantId_idx").on(table.restaurantId),
    index("hotel_folio_charges_stayId_idx").on(table.stayId),
    index("hotel_folio_charges_isPaid_idx").on(table.isPaid),
    // One food charge per order and one service charge per request. These
    // partial unique indexes make duplicate charges impossible even if two
    // requests race.
    uniqueIndex("hotel_folio_charges_order_idx")
      .on(table.orderId)
      .where(sql`${table.orderId} is not null`),
    uniqueIndex("hotel_folio_charges_request_idx")
      .on(table.requestId)
      .where(sql`${table.requestId} is not null`),
    check(
      "hotel_folio_charges_kind_check",
      sql`${table.kind} in ('food','service','room','adjustment')`,
    ),
    check("hotel_folio_charges_quantity_check", sql`${table.quantity} > 0`),
    check(
      "hotel_folio_charges_paymentMethod_check",
      sql`${table.paymentMethod} is null or ${table.paymentMethod} in ('cash','upi','card')`,
    ),
  ],
);

export const restaurantsRelations = relations(restaurants, ({ one, many }) => ({
  owner: one(user, {
    fields: [restaurants.ownerId],
    references: [user.id],
  }),
  categories: many(menuCategories),
  items: many(menuItems),
  tables: many(restaurantTables),
  orders: many(orders),
  hotelRooms: many(hotelRooms),
  hotelServices: many(hotelServices),
  hotelStays: many(hotelStays),
  hotelRequests: many(hotelRequests),
  hotelFolioCharges: many(hotelFolioCharges),
  inventoryItems: many(inventoryItems),
  stockMovements: many(stockMovements),
  subscription: one(subscriptions, {
    fields: [restaurants.id],
    references: [subscriptions.restaurantId],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  restaurant: one(restaurants, {
    fields: [subscriptions.restaurantId],
    references: [restaurants.id],
  }),
}));

export const menuCategoriesRelations = relations(
  menuCategories,
  ({ one, many }) => ({
    restaurant: one(restaurants, {
      fields: [menuCategories.restaurantId],
      references: [restaurants.id],
    }),
    items: many(menuItems),
  }),
);

export const menuItemsRelations = relations(menuItems, ({ one }) => ({
  restaurant: one(restaurants, {
    fields: [menuItems.restaurantId],
    references: [restaurants.id],
  }),
  category: one(menuCategories, {
    fields: [menuItems.categoryId],
    references: [menuCategories.id],
  }),
}));

export const restaurantTablesRelations = relations(
  restaurantTables,
  ({ one, many }) => ({
    restaurant: one(restaurants, {
      fields: [restaurantTables.restaurantId],
      references: [restaurants.id],
    }),
    orders: many(orders),
    sessions: many(diningSessions),
  }),
);

export const diningSessionsRelations = relations(
  diningSessions,
  ({ one, many }) => ({
    restaurant: one(restaurants, {
      fields: [diningSessions.restaurantId],
      references: [restaurants.id],
    }),
    table: one(restaurantTables, {
      fields: [diningSessions.tableId],
      references: [restaurantTables.id],
    }),
    orders: many(orders),
  }),
);

export const ordersRelations = relations(orders, ({ one, many }) => ({
  restaurant: one(restaurants, {
    fields: [orders.restaurantId],
    references: [restaurants.id],
  }),
  session: one(diningSessions, {
    fields: [orders.sessionId],
    references: [diningSessions.id],
  }),
  table: one(restaurantTables, {
    fields: [orders.tableId],
    references: [restaurantTables.id],
  }),
  room: one(hotelRooms, {
    fields: [orders.roomId],
    references: [hotelRooms.id],
  }),
  stay: one(hotelStays, {
    fields: [orders.stayId],
    references: [hotelStays.id],
  }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  menuItem: one(menuItems, {
    fields: [orderItems.menuItemId],
    references: [menuItems.id],
  }),
}));

export const inventoryItemsRelations = relations(
  inventoryItems,
  ({ one, many }) => ({
    restaurant: one(restaurants, {
      fields: [inventoryItems.restaurantId],
      references: [restaurants.id],
    }),
    movements: many(stockMovements),
  }),
);

export const stockMovementsRelations = relations(
  stockMovements,
  ({ one }) => ({
    restaurant: one(restaurants, {
      fields: [stockMovements.restaurantId],
      references: [restaurants.id],
    }),
    inventoryItem: one(inventoryItems, {
      fields: [stockMovements.inventoryItemId],
      references: [inventoryItems.id],
    }),
    createdByUser: one(user, {
      fields: [stockMovements.createdBy],
      references: [user.id],
    }),
  }),
);

export const hotelRoomsRelations = relations(hotelRooms, ({ one, many }) => ({
  restaurant: one(restaurants, {
    fields: [hotelRooms.restaurantId],
    references: [restaurants.id],
  }),
  stays: many(hotelStays),
  requests: many(hotelRequests),
  orders: many(orders),
}));

export const hotelServicesRelations = relations(hotelServices, ({ one }) => ({
  restaurant: one(restaurants, {
    fields: [hotelServices.restaurantId],
    references: [restaurants.id],
  }),
}));

export const hotelStaysRelations = relations(
  hotelStays,
  ({ one, many }) => ({
    restaurant: one(restaurants, {
      fields: [hotelStays.restaurantId],
      references: [restaurants.id],
    }),
    room: one(hotelRooms, {
      fields: [hotelStays.roomId],
      references: [hotelRooms.id],
    }),
    requests: many(hotelRequests),
    charges: many(hotelFolioCharges),
  }),
);

export const hotelRequestsRelations = relations(hotelRequests, ({ one }) => ({
  restaurant: one(restaurants, {
    fields: [hotelRequests.restaurantId],
    references: [restaurants.id],
  }),
  room: one(hotelRooms, {
    fields: [hotelRequests.roomId],
    references: [hotelRooms.id],
  }),
  stay: one(hotelStays, {
    fields: [hotelRequests.stayId],
    references: [hotelStays.id],
  }),
  service: one(hotelServices, {
    fields: [hotelRequests.serviceId],
    references: [hotelServices.id],
  }),
}));

export const hotelFolioChargesRelations = relations(
  hotelFolioCharges,
  ({ one }) => ({
    restaurant: one(restaurants, {
      fields: [hotelFolioCharges.restaurantId],
      references: [restaurants.id],
    }),
    stay: one(hotelStays, {
      fields: [hotelFolioCharges.stayId],
      references: [hotelStays.id],
    }),
    room: one(hotelRooms, {
      fields: [hotelFolioCharges.roomId],
      references: [hotelRooms.id],
    }),
    order: one(orders, {
      fields: [hotelFolioCharges.orderId],
      references: [orders.id],
    }),
    request: one(hotelRequests, {
      fields: [hotelFolioCharges.requestId],
      references: [hotelRequests.id],
    }),
  }),
);

export type Subscription = typeof subscriptions.$inferSelect;
export type Restaurant = typeof restaurants.$inferSelect;
export type NewRestaurant = typeof restaurants.$inferInsert;
export type MenuCategory = typeof menuCategories.$inferSelect;
export type NewMenuCategory = typeof menuCategories.$inferInsert;
export type MenuItem = typeof menuItems.$inferSelect;
export type NewMenuItem = typeof menuItems.$inferInsert;
export type RestaurantTable = typeof restaurantTables.$inferSelect;
export type NewRestaurantTable = typeof restaurantTables.$inferInsert;
export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
export type OrderItem = typeof orderItems.$inferSelect;
export type NewOrderItem = typeof orderItems.$inferInsert;
export type OrderRequest = typeof orderRequests.$inferSelect;
export type NewOrderRequest = typeof orderRequests.$inferInsert;
export type DiningSession = typeof diningSessions.$inferSelect;
export type NewDiningSession = typeof diningSessions.$inferInsert;
export type InventoryItem = typeof inventoryItems.$inferSelect;
export type NewInventoryItem = typeof inventoryItems.$inferInsert;
export type StockMovement = typeof stockMovements.$inferSelect;
export type NewStockMovement = typeof stockMovements.$inferInsert;
export type HotelRoom = typeof hotelRooms.$inferSelect;
export type NewHotelRoom = typeof hotelRooms.$inferInsert;
export type HotelService = typeof hotelServices.$inferSelect;
export type NewHotelService = typeof hotelServices.$inferInsert;
export type HotelStay = typeof hotelStays.$inferSelect;
export type NewHotelStay = typeof hotelStays.$inferInsert;
export type HotelRequest = typeof hotelRequests.$inferSelect;
export type NewHotelRequest = typeof hotelRequests.$inferInsert;
export type HotelFolioCharge = typeof hotelFolioCharges.$inferSelect;
export type NewHotelFolioCharge = typeof hotelFolioCharges.$inferInsert;
