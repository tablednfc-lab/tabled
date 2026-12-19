import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { createServer } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { generateRoomToken, ROOM_ORDERING_DISABLED_MESSAGE } from "./hotel";

const MIGRATIONS_FOLDER = join(process.cwd(), "drizzle");

type SessionUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: string;
};

let activeUser: SessionUser | null = null;

let pg: EmbeddedPostgres;
let dataDir: string;
let db: (typeof import("@/lib/db"))["db"];
let schema: typeof import("@/lib/db/schema");
let authSchema: typeof import("@/lib/db/auth-schema");
let sqlTag: typeof import("drizzle-orm")["sql"];
let eqOp: typeof import("drizzle-orm")["eq"];
let andOp: typeof import("drizzle-orm")["and"];

let roomsRoute: typeof import("@/app/api/hotel/rooms/route");
let roomRoute: typeof import("@/app/api/hotel/rooms/[id]/route");
let readyRoute: typeof import("@/app/api/hotel/rooms/[id]/ready/route");
let qrRoute: typeof import("@/app/api/hotel/rooms/[id]/qr/route");
let servicesRoute: typeof import("@/app/api/hotel/services/route");
let serviceRoute: typeof import("@/app/api/hotel/services/[id]/route");
let requestsRoute: typeof import("@/app/api/hotel/requests/route");
let requestRoute: typeof import("@/app/api/hotel/requests/[id]/route");
let staysRoute: typeof import("@/app/api/hotel/stays/route");
let stayRoute: typeof import("@/app/api/hotel/stays/[stayId]/route");
let settleRoute: typeof import("@/app/api/hotel/stays/[stayId]/settle/route");
let checkoutRoute: typeof import("@/app/api/hotel/stays/[stayId]/checkout/route");
let extendRoute: typeof import("@/app/api/hotel/stays/[stayId]/extend/route");
let publicContextRoute: typeof import("@/app/api/public/hotel/[token]/route");
let publicRequestsRoute: typeof import("@/app/api/public/hotel/[token]/requests/route");
let publicOrdersRoute: typeof import("@/app/api/public/hotel/[token]/orders/route");
let publicStatusRoute: typeof import("@/app/api/public/hotel/[token]/status/route");
let restaurantOrdersRoute: typeof import("@/app/api/public/orders/route");
let ownerOrderRoute: typeof import("@/app/api/orders/[id]/route");
let hotelData: typeof import("@/lib/hotel-data");

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port =
        typeof address === "object" && address ? address.port : 55432;
      server.close(() => resolve(port));
    });
  });
}

function uid() {
  return crypto.randomUUID();
}

function req(
  url: string,
  method: string,
  body?: unknown,
  headers?: Record<string, string>,
) {
  return new Request(`http://localhost:4000${url}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function params<T extends Record<string, string>>(value: T) {
  return { params: Promise.resolve(value) };
}

async function json(res: Response) {
  return (await res.json()) as Record<string, any>;
}

function login(userId: string) {
  activeUser = {
    id: userId,
    name: "Owner",
    email: "owner@test.local",
    emailVerified: true,
    role: "owner",
  };
}

async function createBusiness(opts: {
  businessType?: string;
  status?: string;
  taxPercent?: number;
  isActive?: boolean;
  name?: string;
  slug?: string;
} = {}) {
  const userId = uid();
  const restaurantId = uid();
  const slug = opts.slug ?? `biz-${restaurantId}`;
  await db.insert(authSchema.user).values({
    id: userId,
    name: "Owner",
    email: `u-${userId}@test.local`,
    emailVerified: true,
    role: "owner",
  });
  await db.insert(schema.restaurants).values({
    id: restaurantId,
    ownerId: userId,
    name: opts.name ?? "Test Business",
    slug,
    businessType: opts.businessType ?? "hotel",
    isActive: opts.isActive ?? true,
    taxPercent: opts.taxPercent ?? 0,
  });
  const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await db.insert(schema.subscriptions).values({
    id: uid(),
    restaurantId,
    status: opts.status ?? "active",
    currentPeriodEnd: future,
    trialEndsAt: future,
  });
  return { userId, restaurantId, slug };
}

async function addRoom(
  restaurantId: string,
  label: string,
  overrides: Partial<typeof schema.hotelRooms.$inferInsert> = {},
) {
  const [room] = await db
    .insert(schema.hotelRooms)
    .values({
      restaurantId,
      label,
      qrToken: generateRoomToken(),
      ...overrides,
    })
    .returning();
  return room;
}

async function addService(
  restaurantId: string,
  values: {
    name: string;
    isPaid?: boolean;
    price?: number;
    isActive?: boolean;
  },
) {
  const [service] = await db
    .insert(schema.hotelServices)
    .values({
      restaurantId,
      name: values.name,
      isPaid: values.isPaid ?? false,
      price: values.price ?? 0,
      isActive: values.isActive ?? true,
    })
    .returning();
  return service;
}

async function addMenuItem(
  restaurantId: string,
  values: { name: string; price: number; isAvailable?: boolean },
) {
  const [category] = await db
    .insert(schema.menuCategories)
    .values({ restaurantId, name: "Food" })
    .returning();
  const [item] = await db
    .insert(schema.menuItems)
    .values({
      restaurantId,
      categoryId: category.id,
      name: values.name,
      price: values.price,
      isAvailable: values.isAvailable ?? true,
    })
    .returning();
  return item;
}

async function addTable(restaurantId: string, label: string, code: string) {
  const [table] = await db
    .insert(schema.restaurantTables)
    .values({ restaurantId, label, code })
    .returning();
  const [session] = await db
    .insert(schema.diningSessions)
    .values({ restaurantId, tableId: table.id, tableLabel: label, status: "open" })
    .returning();
  return { table, session };
}

async function resetDb() {
  activeUser = null;
  await db.execute(sqlTag`
    TRUNCATE TABLE
      "hotel_folio_charges",
      "hotel_requests",
      "hotel_stays",
      "hotel_services",
      "hotel_rooms",
      "order_items",
      "order_requests",
      "orders",
      "dining_sessions",
      "restaurant_tables",
      "menu_items",
      "menu_categories",
      "print_jobs",
      "printer_settings",
      "subscriptions",
      "subscription_payments",
      "restaurants",
      "session",
      "account",
      "verification",
      "user"
    RESTART IDENTITY CASCADE
  `);
}

beforeAll(async () => {
  dataDir = mkdtempSync(join(tmpdir(), "tabled-pg-"));
  const port = await freePort();

  pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    port,
    user: "tabled_test",
    password: "tabled_test",
    persistent: false,
    autoRehydrateSymlinks: true,
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("tabled_test");

  process.env.DATABASE_URL = `postgres://tabled_test:tabled_test@127.0.0.1:${port}/tabled_test`;
  (process.env as Record<string, string>).NODE_ENV = "test";

  const bunTest = (await import("bun:test")) as unknown as {
    mock: { module: (specifier: string, factory: () => unknown) => void };
  };
  bunTest.mock.module("server-only", () => ({}));
  bunTest.mock.module("next/headers", () => ({
    headers: async () => new Headers(),
  }));
  bunTest.mock.module("@/lib/auth", () => ({
    auth: {
      api: {
        getSession: async () =>
          activeUser ? { user: activeUser, session: { id: "test" } } : null,
      },
    },
  }));

  const dbModule = await import("@/lib/db");
  db = dbModule.db;
  schema = await import("@/lib/db/schema");
  authSchema = await import("@/lib/db/auth-schema");
  const drizzleOrm = await import("drizzle-orm");
  sqlTag = drizzleOrm.sql;
  eqOp = drizzleOrm.eq;
  andOp = drizzleOrm.and;

  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

  roomsRoute = await import("@/app/api/hotel/rooms/route");
  roomRoute = await import("@/app/api/hotel/rooms/[id]/route");
  readyRoute = await import("@/app/api/hotel/rooms/[id]/ready/route");
  qrRoute = await import("@/app/api/hotel/rooms/[id]/qr/route");
  servicesRoute = await import("@/app/api/hotel/services/route");
  serviceRoute = await import("@/app/api/hotel/services/[id]/route");
  requestsRoute = await import("@/app/api/hotel/requests/route");
  requestRoute = await import("@/app/api/hotel/requests/[id]/route");
  staysRoute = await import("@/app/api/hotel/stays/route");
  stayRoute = await import("@/app/api/hotel/stays/[stayId]/route");
  settleRoute = await import("@/app/api/hotel/stays/[stayId]/settle/route");
  checkoutRoute = await import("@/app/api/hotel/stays/[stayId]/checkout/route");
  extendRoute = await import("@/app/api/hotel/stays/[stayId]/extend/route");
  publicContextRoute = await import("@/app/api/public/hotel/[token]/route");
  publicRequestsRoute = await import(
    "@/app/api/public/hotel/[token]/requests/route"
  );
  publicOrdersRoute = await import("@/app/api/public/hotel/[token]/orders/route");
  publicStatusRoute = await import("@/app/api/public/hotel/[token]/status/route");
  restaurantOrdersRoute = await import("@/app/api/public/orders/route");
  ownerOrderRoute = await import("@/app/api/orders/[id]/route");
  hotelData = await import("@/lib/hotel-data");
});

afterAll(async () => {
  try {
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  } catch {}
  try {
    await pg.stop();
  } catch {}
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {}
});

beforeEach(async () => {
  await resetDb();
});

describe("room management", () => {
  test("create room returns a secure token and available status", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const res = await roomsRoute.POST(
      req("/api/hotel/rooms", "POST", {
        label: "101",
        floor: "1",
        roomType: "Deluxe",
      }),
    );
    expect(res.status).toBe(201);
    const data = await json(res);
    expect(data.room.label).toBe("101");
    expect(data.room.floor).toBe("1");
    expect(data.room.status).toBe("available");
    expect(data.room.qrToken.length).toBe(32);
    expect(/^[0-9A-Za-z]{20,64}$/.test(data.room.qrToken)).toBe(true);
  });

  test("rejects duplicate room label in the same business", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    await roomsRoute.POST(req("/api/hotel/rooms", "POST", { label: "101" }));
    const res = await roomsRoute.POST(
      req("/api/hotel/rooms", "POST", { label: "101" }),
    );
    expect(res.status).toBe(400);
  });

  test("allows the same label in different businesses", async () => {
    const a = await createBusiness({ name: "A" });
    const b = await createBusiness({ name: "B" });
    login(a.userId);
    expect(
      (await roomsRoute.POST(req("/api/hotel/rooms", "POST", { label: "101" })))
        .status,
    ).toBe(201);
    login(b.userId);
    expect(
      (await roomsRoute.POST(req("/api/hotel/rooms", "POST", { label: "101" })))
        .status,
    ).toBe(201);
  });

  test("edit room updates fields and rejects duplicate labels", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "101");
    await addRoom(biz.restaurantId, "102");

    const ok = await roomRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}`, "PATCH", {
        label: "101A",
        floor: "2",
        roomType: "Suite",
        status: "maintenance",
      }),
      params({ id: room.id }),
    );
    expect(ok.status).toBe(200);
    const data = await json(ok);
    expect(data.room.label).toBe("101A");
    expect(data.room.floor).toBe("2");
    expect(data.room.roomType).toBe("Suite");
    expect(data.room.status).toBe("maintenance");

    const dup = await roomRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}`, "PATCH", { label: "102" }),
      params({ id: room.id }),
    );
    expect(dup.status).toBe(400);
  });

  test("empty update is rejected and unknown room returns 404", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "101");
    expect(
      (
        await roomRoute.PATCH(
          req(`/api/hotel/rooms/${room.id}`, "PATCH", {}),
          params({ id: room.id }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await roomRoute.PATCH(
          req(`/api/hotel/rooms/${uid()}`, "PATCH", { label: "X" }),
          params({ id: uid() }),
        )
      ).status,
    ).toBe(404);
  });

  test("deactivate room keeps the row and revokes guest access", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "101");
    const del = await roomRoute.DELETE(
      req(`/api/hotel/rooms/${room.id}`, "DELETE"),
      params({ id: room.id }),
    );
    expect(del.status).toBe(200);
    const [stored] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(stored.isActive).toBe(false);

    const guest = await publicContextRoute.GET(
      req(`/api/public/hotel/${room.qrToken}`, "GET"),
      params({ token: room.qrToken }),
    );
    expect(guest.status).toBe(404);
  });

  test("regenerate QR rotates the token and invalidates the old one", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "101");
    const oldToken = room.qrToken;

    const res = await qrRoute.POST(
      req(`/api/hotel/rooms/${room.id}/qr`, "POST", undefined, {
        host: "hotel.example.com",
      }),
      params({ id: room.id }),
    );
    expect(res.status).toBe(200);
    const data = await json(res);
    expect(data.room.qrToken).not.toBe(oldToken);
    expect(data.url.includes(`/h/${data.room.qrToken}`)).toBe(true);
    expect(data.qrDataUrl.startsWith("data:image/png")).toBe(true);

    const oldLookup = await publicContextRoute.GET(
      req(`/api/public/hotel/${oldToken}`, "GET"),
      params({ token: oldToken }),
    );
    expect(oldLookup.status).toBe(404);

    const newLookup = await publicContextRoute.GET(
      req(`/api/public/hotel/${data.room.qrToken}`, "GET"),
      params({ token: data.room.qrToken }),
    );
    expect(newLookup.status).toBe(200);
  });
});

describe("room QR ordering switch", () => {
  test("disabling pauses new orders and requests without changing the token", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "301");
    const item = await addMenuItem(biz.restaurantId, {
      name: "Veg Thali",
      price: 15000,
    });
    const service = await addService(biz.restaurantId, {
      name: "Extra water",
    });

    // Existing guest activity before the room is switched off.
    const beforeOrder = await publicOrdersRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
        items: [{ menuItemId: item.id, quantity: 1 }],
      }),
      params({ token: room.qrToken }),
    );
    expect(beforeOrder.status).toBe(200);
    const beforeRequest = await publicRequestsRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
        serviceId: service.id,
      }),
      params({ token: room.qrToken }),
    );
    expect(beforeRequest.status).toBe(201);

    login(biz.userId);
    const off = await qrRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}/qr`, "PATCH", { enabled: false }),
      params({ id: room.id }),
    );
    expect(off.status).toBe(200);
    expect((await json(off)).room.qrEnabled).toBe(false);

    const [stored] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(stored.qrEnabled).toBe(false);
    expect(stored.qrToken).toBe(room.qrToken);

    // The same token still resolves, but reports ordering as unavailable.
    const context = await publicContextRoute.GET(
      req(`/api/public/hotel/${room.qrToken}`, "GET"),
      params({ token: room.qrToken }),
    );
    expect(context.status).toBe(200);
    expect((await json(context)).orderingEnabled).toBe(false);

    // History stays visible; nothing is cancelled.
    const status = await publicStatusRoute.GET(
      req(`/api/public/hotel/${room.qrToken}/status`, "GET"),
      params({ token: room.qrToken }),
    );
    expect(status.status).toBe(200);
    const history = await json(status);
    expect(history.orders.length).toBe(1);
    expect(history.requests.length).toBe(1);

    const blockedOrder = await publicOrdersRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
        items: [{ menuItemId: item.id, quantity: 1 }],
      }),
      params({ token: room.qrToken }),
    );
    expect(blockedOrder.status).toBe(403);
    expect((await json(blockedOrder)).error).toBe(
      ROOM_ORDERING_DISABLED_MESSAGE,
    );

    const blockedRequest = await publicRequestsRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
        serviceId: service.id,
      }),
      params({ token: room.qrToken }),
    );
    expect(blockedRequest.status).toBe(403);
    expect((await json(blockedRequest)).error).toBe(
      ROOM_ORDERING_DISABLED_MESSAGE,
    );

    expect((await db.select().from(schema.orders)).length).toBe(1);
    expect((await db.select().from(schema.hotelRequests)).length).toBe(1);
    expect((await db.select().from(schema.hotelStays)).length).toBe(1);
    expect((await db.select().from(schema.hotelFolioCharges)).length).toBe(1);
  });

  test("enabling restores ordering through the same printed QR", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "302");
    const item = await addMenuItem(biz.restaurantId, {
      name: "Club Sandwich",
      price: 12000,
    });
    const service = await addService(biz.restaurantId, { name: "Towels" });

    const off = await qrRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}/qr`, "PATCH", { enabled: false }),
      params({ id: room.id }),
    );
    expect(off.status).toBe(200);

    const on = await qrRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}/qr`, "PATCH", { enabled: true }),
      params({ id: room.id }),
    );
    expect(on.status).toBe(200);
    const afterOn = await json(on);
    expect(afterOn.room.qrEnabled).toBe(true);
    expect(afterOn.room.qrToken === undefined).toBe(true);

    const [stored] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(stored.qrEnabled).toBe(true);
    expect(stored.qrToken).toBe(room.qrToken);

    const order = await publicOrdersRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
        items: [{ menuItemId: item.id, quantity: 1 }],
      }),
      params({ token: room.qrToken }),
    );
    expect(order.status).toBe(200);

    const request = await publicRequestsRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
        serviceId: service.id,
      }),
      params({ token: room.qrToken }),
    );
    expect(request.status).toBe(201);
  });

  test("only the owning hotel can toggle a room QR", async () => {
    const biz = await createBusiness();
    const other = await createBusiness();
    const room = await addRoom(other.restaurantId, "401");

    const anonymous = await qrRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}/qr`, "PATCH", { enabled: false }),
      params({ id: room.id }),
    );
    expect(anonymous.status).toBe(401);

    login(biz.userId);
    const cross = await qrRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}/qr`, "PATCH", { enabled: false }),
      params({ id: room.id }),
    );
    expect(cross.status).toBe(404);

    login(other.userId);
    const invalid = await qrRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}/qr`, "PATCH", { enabled: "no" }),
      params({ id: room.id }),
    );
    expect(invalid.status).toBe(400);

    const [stored] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(stored.qrEnabled).toBe(true);
  });
});

describe("QR token security and access control", () => {
  test("unknown token is rejected on every guest endpoint", async () => {
    const biz = await createBusiness();
    const bad = "A".repeat(32);
    expect(
      (
        await publicContextRoute.GET(
          req(`/api/public/hotel/${bad}`, "GET"),
          params({ token: bad }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await publicRequestsRoute.POST(
          req(`/api/public/hotel/${bad}/requests`, "POST", {
            customLabel: "Water",
          }),
          params({ token: bad }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await publicOrdersRoute.POST(
          req(`/api/public/hotel/${bad}/orders`, "POST", {
            items: [{ menuItemId: uid(), quantity: 1 }],
          }),
          params({ token: bad }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await publicStatusRoute.GET(
          req(`/api/public/hotel/${bad}/status`, "GET"),
          params({ token: bad }),
        )
      ).status,
    ).toBe(404);
    expect(biz.restaurantId).toBeTruthy();
  });

  test("revoked QR token is rejected", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "101", {
      qrRevokedAt: new Date(),
    });
    const res = await publicContextRoute.GET(
      req(`/api/public/hotel/${room.qrToken}`, "GET"),
      params({ token: room.qrToken }),
    );
    expect(res.status).toBe(404);
  });

  test("inactive business rejects guest access", async () => {
    const biz = await createBusiness({ isActive: false });
    const room = await addRoom(biz.restaurantId, "101");
    const res = await publicContextRoute.GET(
      req(`/api/public/hotel/${room.qrToken}`, "GET"),
      params({ token: room.qrToken }),
    );
    expect(res.status).toBe(404);
  });

  test("restaurant-only business cannot expose hotel QR endpoints", async () => {
    const biz = await createBusiness({ businessType: "restaurant" });
    const room = await addRoom(biz.restaurantId, "101");
    const res = await publicContextRoute.GET(
      req(`/api/public/hotel/${room.qrToken}`, "GET"),
      params({ token: room.qrToken }),
    );
    expect(res.status).toBe(404);
  });

  test("suspended subscription blocks guest access with 402", async () => {
    const biz = await createBusiness({ status: "suspended" });
    const room = await addRoom(biz.restaurantId, "101");
    const res = await publicContextRoute.GET(
      req(`/api/public/hotel/${room.qrToken}`, "GET"),
      params({ token: room.qrToken }),
    );
    expect(res.status).toBe(402);
  });

  test("restaurant-only owner is blocked from hotel owner APIs", async () => {
    const biz = await createBusiness({ businessType: "restaurant" });
    login(biz.userId);
    expect(
      (await roomsRoute.POST(req("/api/hotel/rooms", "POST", { label: "101" })))
        .status,
    ).toBe(403);
    expect(
      (
        await servicesRoute.POST(
          req("/api/hotel/services", "POST", { name: "Towels" }),
        )
      ).status,
    ).toBe(403);
    expect(
      (await requestsRoute.GET(req("/api/hotel/requests", "GET"))).status,
    ).toBe(403);
    expect(
      (await staysRoute.GET(req("/api/hotel/stays", "GET"))).status,
    ).toBe(403);
  });

  test("hotel-only and both business types can use hotel owner APIs", async () => {
    for (const businessType of ["hotel", "both"]) {
      const biz = await createBusiness({ businessType });
      login(biz.userId);
      const res = await roomsRoute.POST(
        req("/api/hotel/rooms", "POST", { label: "101" }),
      );
      expect(res.status).toBe(201);
    }
  });

  test("unauthenticated owner API calls return 401", async () => {
    activeUser = null;
    const res = await roomsRoute.POST(
      req("/api/hotel/rooms", "POST", { label: "101" }),
    );
    expect(res.status).toBe(401);
  });

  test("cross-restaurant room edits and deletes are rejected", async () => {
    const a = await createBusiness({ name: "A" });
    const b = await createBusiness({ name: "B" });
    const room = await addRoom(a.restaurantId, "101");
    login(b.userId);
    expect(
      (
        await roomRoute.PATCH(
          req(`/api/hotel/rooms/${room.id}`, "PATCH", { label: "Hacked" }),
          params({ id: room.id }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await roomRoute.DELETE(
          req(`/api/hotel/rooms/${room.id}`, "DELETE"),
          params({ id: room.id }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await qrRoute.POST(
          req(`/api/hotel/rooms/${room.id}/qr`, "POST"),
          params({ id: room.id }),
        )
      ).status,
    ).toBe(404);
  });
});

describe("guest service requests", () => {
  test("free service request opens a stay, occupies the room and creates no charge", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "101");
    const service = await addService(biz.restaurantId, {
      name: "Extra towels",
      isPaid: false,
    });

    const res = await publicRequestsRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
        serviceId: service.id,
        quantity: 2,
        note: "Soft ones please",
      }),
      params({ token: room.qrToken }),
    );
    expect(res.status).toBe(201);
    const data = await json(res);
    expect(data.request.serviceName).toBe("Extra towels");
    expect(data.request.quantity).toBe(2);
    expect(data.request.note).toBe("Soft ones please");
    expect(data.request.status).toBe("pending");
    expect(data.request.isPaid).toBe(false);
    expect(data.request.amount).toBe(0);

    const stays = await db.select().from(schema.hotelStays);
    expect(stays.length).toBe(1);
    expect(stays[0].status).toBe("open");
    expect(stays[0].roomId).toBe(room.id);

    const [storedRoom] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(storedRoom.status).toBe("occupied");

    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges.length).toBe(0);
  });

  test("free service completed never creates a folio charge", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "101");
    const service = await addService(biz.restaurantId, {
      name: "Housekeeping",
      isPaid: false,
    });
    const created = await json(
      await publicRequestsRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
          serviceId: service.id,
        }),
        params({ token: room.qrToken }),
      ),
    );
    const id = created.request.id;
    for (const status of ["accepted", "in_progress", "completed"]) {
      const res = await requestRoute.PATCH(
        req(`/api/hotel/requests/${id}`, "PATCH", { status }),
        params({ id }),
      );
      expect(res.status).toBe(200);
    }
    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges.length).toBe(0);
  });

  test("paid service charges the folio only when completed, multiplied by quantity", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "101");
    const service = await addService(biz.restaurantId, {
      name: "Laundry",
      isPaid: true,
      price: 5000,
    });
    const created = await json(
      await publicRequestsRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
          serviceId: service.id,
          quantity: 3,
        }),
        params({ token: room.qrToken }),
      ),
    );
    expect(created.request.isPaid).toBe(true);
    expect(created.request.amount).toBe(5000);
    const id = created.request.id;

    expect((await db.select().from(schema.hotelFolioCharges)).length).toBe(0);

    await requestRoute.PATCH(
      req(`/api/hotel/requests/${id}`, "PATCH", { status: "accepted" }),
      params({ id }),
    );
    expect((await db.select().from(schema.hotelFolioCharges)).length).toBe(0);

    await requestRoute.PATCH(
      req(`/api/hotel/requests/${id}`, "PATCH", { status: "in_progress" }),
      params({ id }),
    );
    expect((await db.select().from(schema.hotelFolioCharges)).length).toBe(0);

    const done = await requestRoute.PATCH(
      req(`/api/hotel/requests/${id}`, "PATCH", { status: "completed" }),
      params({ id }),
    );
    expect(done.status).toBe(200);

    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges.length).toBe(1);
    expect(charges[0].kind).toBe("service");
    expect(charges[0].requestId).toBe(id);
    expect(charges[0].amount).toBe(15000);
    expect(charges[0].quantity).toBe(3);
    expect(charges[0].isPaid).toBe(false);
  });

  test("invalid status transitions are rejected without duplicate charges", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "101");
    const service = await addService(biz.restaurantId, {
      name: "Mini bar",
      isPaid: true,
      price: 2000,
    });
    const created = await json(
      await publicRequestsRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
          serviceId: service.id,
        }),
        params({ token: room.qrToken }),
      ),
    );
    const id = created.request.id;

    const skip = await requestRoute.PATCH(
      req(`/api/hotel/requests/${id}`, "PATCH", { status: "completed" }),
      params({ id }),
    );
    expect(skip.status).toBe(409);
    expect((await db.select().from(schema.hotelFolioCharges)).length).toBe(0);

    await requestRoute.PATCH(
      req(`/api/hotel/requests/${id}`, "PATCH", { status: "accepted" }),
      params({ id }),
    );
    const done = await requestRoute.PATCH(
      req(`/api/hotel/requests/${id}`, "PATCH", { status: "completed" }),
      params({ id }),
    );
    expect(done.status).toBe(200);
    const again = await requestRoute.PATCH(
      req(`/api/hotel/requests/${id}`, "PATCH", { status: "completed" }),
      params({ id }),
    );
    expect(again.status).toBe(409);
    expect((await db.select().from(schema.hotelFolioCharges)).length).toBe(1);

    const invalid = await requestRoute.PATCH(
      req(`/api/hotel/requests/${id}`, "PATCH", { status: "cancelled" }),
      params({ id }),
    );
    expect(invalid.status).toBe(400);
  });

  test("rejected request can be reached from pending and posts no charge", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "101");
    const service = await addService(biz.restaurantId, {
      name: "Airport taxi",
      isPaid: true,
      price: 90000,
    });
    const created = await json(
      await publicRequestsRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
          serviceId: service.id,
        }),
        params({ token: room.qrToken }),
      ),
    );
    const id = created.request.id;
    const res = await requestRoute.PATCH(
      req(`/api/hotel/requests/${id}`, "PATCH", { status: "rejected" }),
      params({ id }),
    );
    expect(res.status).toBe(200);
    expect((await db.select().from(schema.hotelFolioCharges)).length).toBe(0);
  });

  test("custom request without a service is free and linked to the stay", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "101");
    const res = await publicRequestsRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
        customLabel: "Need a doctor",
        quantity: 1,
      }),
      params({ token: room.qrToken }),
    );
    expect(res.status).toBe(201);
    const data = await json(res);
    expect(data.request.serviceName).toBe("Need a doctor");
    expect(data.request.isPaid).toBe(false);
    const [row] = await db.select().from(schema.hotelRequests);
    expect(row.stayId).toBeTruthy();
    expect(row.serviceId).toBeNull();
  });

  test("validates quantity and payload", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "101");
    const base = `/api/public/hotel/${room.qrToken}/requests`;
    expect(
      (
        await publicRequestsRoute.POST(
          req(base, "POST", { customLabel: "Water", quantity: 0 }),
          params({ token: room.qrToken }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await publicRequestsRoute.POST(
          req(base, "POST", { customLabel: "Water", quantity: 51 }),
          params({ token: room.qrToken }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await publicRequestsRoute.POST(
          req(base, "POST", { quantity: 1 }),
          params({ token: room.qrToken }),
        )
      ).status,
    ).toBe(400);
    expect((await db.select().from(schema.hotelStays)).length).toBe(0);
  });

  test("rejects inactive services and services from another business", async () => {
    const a = await createBusiness({ name: "A" });
    const b = await createBusiness({ name: "B" });
    const room = await addRoom(a.restaurantId, "101");
    const inactive = await addService(a.restaurantId, {
      name: "Old service",
      isActive: false,
    });
    const foreign = await addService(b.restaurantId, { name: "Foreign" });
    const base = `/api/public/hotel/${room.qrToken}/requests`;
    expect(
      (
        await publicRequestsRoute.POST(
          req(base, "POST", { serviceId: inactive.id }),
          params({ token: room.qrToken }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await publicRequestsRoute.POST(
          req(base, "POST", { serviceId: foreign.id }),
          params({ token: room.qrToken }),
        )
      ).status,
    ).toBe(404);
  });

  test("owner request board filters open vs all and enforces tenancy", async () => {
    const a = await createBusiness({ name: "A" });
    const b = await createBusiness({ name: "B" });
    login(a.userId);
    const room = await addRoom(a.restaurantId, "101");
    const first = await json(
      await publicRequestsRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
          customLabel: "First",
        }),
        params({ token: room.qrToken }),
      ),
    );
    await json(
      await publicRequestsRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
          customLabel: "Second",
        }),
        params({ token: room.qrToken }),
      ),
    );
    await requestRoute.PATCH(
      req(`/api/hotel/requests/${first.request.id}`, "PATCH", {
        status: "accepted",
      }),
      params({ id: first.request.id }),
    );
    await requestRoute.PATCH(
      req(`/api/hotel/requests/${first.request.id}`, "PATCH", {
        status: "completed",
      }),
      params({ id: first.request.id }),
    );

    const open = await json(
      await requestsRoute.GET(req("/api/hotel/requests?filter=open", "GET")),
    );
    expect(open.requests.length).toBe(1);
    expect(open.requests[0].serviceName).toBe("Second");

    const all = await json(
      await requestsRoute.GET(req("/api/hotel/requests?filter=all", "GET")),
    );
    expect(all.requests.length).toBe(2);

    login(b.userId);
    const foreign = await requestRoute.PATCH(
      req(`/api/hotel/requests/${first.request.id}`, "PATCH", {
        status: "accepted",
      }),
      params({ id: first.request.id }),
    );
    expect(foreign.status).toBe(404);
  });

  test("guest status endpoint returns only the room's stay data", async () => {
    const a = await createBusiness({ name: "A" });
    const b = await createBusiness({ name: "B" });
    const roomA = await addRoom(a.restaurantId, "101");
    const roomB = await addRoom(b.restaurantId, "101");

    await publicRequestsRoute.POST(
      req(`/api/public/hotel/${roomA.qrToken}/requests`, "POST", {
        customLabel: "A request",
      }),
      params({ token: roomA.qrToken }),
    );

    const statusA = await json(
      await publicStatusRoute.GET(
        req(`/api/public/hotel/${roomA.qrToken}/status`, "GET"),
        params({ token: roomA.qrToken }),
      ),
    );
    expect(statusA.requests.length).toBe(1);
    expect(statusA.requests[0].serviceName).toBe("A request");

    const statusB = await json(
      await publicStatusRoute.GET(
        req(`/api/public/hotel/${roomB.qrToken}/status`, "GET"),
        params({ token: roomB.qrToken }),
      ),
    );
    expect(statusB.requests.length).toBe(0);
    expect(statusB.orders.length).toBe(0);
  });
});

describe("room food orders", () => {
  test("room order links to the room and open stay, and posts a food charge", async () => {
    const biz = await createBusiness({ taxPercent: 5 });
    const room = await addRoom(biz.restaurantId, "204");
    const item = await addMenuItem(biz.restaurantId, {
      name: "Paneer Tikka",
      price: 20000,
    });

    const res = await publicOrdersRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
        items: [{ menuItemId: item.id, quantity: 2 }],
        note: "No onion",
      }),
      params({ token: room.qrToken }),
    );
    expect(res.status).toBe(200);
    const data = await json(res);
    expect(data.duplicate).toBe(false);
    expect(data.total).toBe(42000);

    const [order] = await db.select().from(schema.orders);
    expect(order.id).toBe(data.orderId);
    expect(order.restaurantId).toBe(biz.restaurantId);
    expect(order.roomId).toBe(room.id);
    expect(order.tableLabel).toBe("Room 204");
    expect(order.orderType).toBe("room-service");
    expect(order.sessionId).toBeNull();
    expect(order.note).toBe("No onion");
    expect(order.subtotal).toBe(40000);
    expect(order.tax).toBe(2000);
    expect(order.total).toBe(42000);

    const items = await db.select().from(schema.orderItems);
    expect(items.length).toBe(1);
    expect(items[0].quantity).toBe(2);
    expect(items[0].price).toBe(20000);

    const stays = await db.select().from(schema.hotelStays);
    expect(stays.length).toBe(1);
    expect(stays[0].roomId).toBe(room.id);
    expect(stays[0].status).toBe("open");

    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges.length).toBe(1);
    expect(charges[0].stayId).toBe(stays[0].id);
    expect(charges[0].roomId).toBe(room.id);
    expect(charges[0].orderId).toBe(order.id);
    expect(charges[0].kind).toBe("food");
    expect(charges[0].amount).toBe(42000);
    expect(charges[0].isPaid).toBe(false);

    const [storedRoom] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(storedRoom.status).toBe("occupied");
    expect(await db.select().from(schema.diningSessions)).toEqual([]);
  });

  test("More Orders creates a separate order and keeps previous orders and charges", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "204");
    const itemA = await addMenuItem(biz.restaurantId, {
      name: "Tea",
      price: 5000,
    });
    const itemB = await addMenuItem(biz.restaurantId, {
      name: "Sandwich",
      price: 12000,
    });

    const first = await json(
      await publicOrdersRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
          items: [{ menuItemId: itemA.id, quantity: 1 }],
        }),
        params({ token: room.qrToken }),
      ),
    );
    const second = await json(
      await publicOrdersRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
          items: [{ menuItemId: itemB.id, quantity: 1 }],
        }),
        params({ token: room.qrToken }),
      ),
    );
    expect(second.orderId).not.toBe(first.orderId);

    const orders = await db.select().from(schema.orders);
    expect(orders.length).toBe(2);
    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges.length).toBe(2);
    expect(charges.map((c) => c.amount).sort((a, b) => a - b)).toEqual([
      5000, 12000,
    ]);
    expect(await db.select().from(schema.hotelStays)).toHaveLength(1);
  });

  test("idempotency key prevents duplicate orders and charges", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "204");
    const item = await addMenuItem(biz.restaurantId, {
      name: "Coffee",
      price: 8000,
    });
    const key = `idem-${uid()}`;
    const payload = {
      items: [{ menuItemId: item.id, quantity: 1 }],
      idempotencyKey: key,
    };
    const first = await json(
      await publicOrdersRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/orders`, "POST", payload),
        params({ token: room.qrToken }),
      ),
    );
    const second = await json(
      await publicOrdersRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/orders`, "POST", payload),
        params({ token: room.qrToken }),
      ),
    );
    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(second.orderId).toBe(first.orderId);
    expect(await db.select().from(schema.orders)).toHaveLength(1);
    expect(await db.select().from(schema.hotelFolioCharges)).toHaveLength(1);
    expect(await db.select().from(schema.hotelStays)).toHaveLength(1);
  });

  test("rejects unavailable, foreign and unknown menu items", async () => {
    const a = await createBusiness({ name: "A" });
    const b = await createBusiness({ name: "B" });
    const room = await addRoom(a.restaurantId, "204");
    const soldOut = await addMenuItem(a.restaurantId, {
      name: "Sold out",
      price: 1000,
      isAvailable: false,
    });
    const foreign = await addMenuItem(b.restaurantId, {
      name: "Foreign",
      price: 1000,
    });
    const base = `/api/public/hotel/${room.qrToken}/orders`;
    for (const menuItemId of [soldOut.id, foreign.id, uid()]) {
      const res = await publicOrdersRoute.POST(
        req(base, "POST", { items: [{ menuItemId, quantity: 1 }] }),
        params({ token: room.qrToken }),
      );
      expect(res.status).toBe(400);
    }
    expect(await db.select().from(schema.orders)).toHaveLength(0);
    expect(await db.select().from(schema.hotelStays)).toHaveLength(0);
  });

  test("rejects malformed order payloads", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "204");
    const base = `/api/public/hotel/${room.qrToken}/orders`;
    expect(
      (
        await publicOrdersRoute.POST(
          req(base, "POST", { items: [] }),
          params({ token: room.qrToken }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await publicOrdersRoute.POST(
          req(base, "POST", { items: [{ menuItemId: "x", quantity: 0 }] }),
          params({ token: room.qrToken }),
        )
      ).status,
    ).toBe(400);
  });

  test("restaurant ordering still works and does not touch hotel folios", async () => {
    const biz = await createBusiness({
      businessType: "restaurant",
      slug: "diner",
      taxPercent: 0,
    });
    const item = await addMenuItem(biz.restaurantId, {
      name: "Burger",
      price: 15000,
    });
    const { table } = await addTable(biz.restaurantId, "T1", "T1CODE");

    const first = await restaurantOrdersRoute.POST(
      req("/api/public/orders", "POST", {
        slug: "diner",
        orderType: "dine-in",
        tableCode: "T1CODE",
        items: [{ menuItemId: item.id, quantity: 1 }],
      }),
    );
    expect(first.status).toBe(200);
    const firstData = await json(first);

    const second = await json(
      await restaurantOrdersRoute.POST(
        req("/api/public/orders", "POST", {
          slug: "diner",
          orderType: "dine-in",
          tableCode: "T1CODE",
          items: [{ menuItemId: item.id, quantity: 2 }],
        }),
      ),
    );
    expect(second.orderId).toBe(firstData.orderId);

    const [order] = await db.select().from(schema.orders);
    expect(order.orderType).toBe("dine-in");
    expect(order.total).toBe(45000);
    expect(order.roomId).toBeNull();
    const items = await db.select().from(schema.orderItems);
    expect(items[0].quantity).toBe(3);
    expect(await db.select().from(schema.hotelFolioCharges)).toHaveLength(0);

    const forbidden = await restaurantOrdersRoute.POST(
      req("/api/public/orders", "POST", {
        slug: "diner",
        orderType: "room-service",
        tableCode: "T1CODE",
        items: [{ menuItemId: item.id, quantity: 1 }],
      }),
    );
    expect(forbidden.status).toBe(400);

    expect(table.id).toBeTruthy();
  });

  test("restaurant billing completion requires payment and closes the table session", async () => {
    const biz = await createBusiness({ businessType: "restaurant", slug: "diner2" });
    login(biz.userId);
    const item = await addMenuItem(biz.restaurantId, {
      name: "Pizza",
      price: 25000,
    });
    const { table, session } = await addTable(biz.restaurantId, "T2", "T2CODE");

    const placed = await json(
      await restaurantOrdersRoute.POST(
        req("/api/public/orders", "POST", {
          slug: "diner2",
          orderType: "dine-in",
          tableCode: "T2CODE",
          items: [{ menuItemId: item.id, quantity: 1 }],
        }),
      ),
    );

    const missingPayment = await ownerOrderRoute.PATCH(
      req(`/api/orders/${placed.orderId}`, "PATCH", { status: "completed" }),
      params({ id: placed.orderId }),
    );
    expect(missingPayment.status).toBe(400);

    const completed = await ownerOrderRoute.PATCH(
      req(`/api/orders/${placed.orderId}`, "PATCH", {
        status: "completed",
        paymentMethod: "cash",
      }),
      params({ id: placed.orderId }),
    );
    expect(completed.status).toBe(200);
    const completedData = await json(completed);
    expect(completedData.order.paymentMethod).toBe("cash");

    const [storedSession] = await db
      .select()
      .from(schema.diningSessions)
      .where(eqOp(schema.diningSessions.id, session.id));
    expect(storedSession.status).toBe("closed");
    expect(table.id).toBeTruthy();
  });

  test("room-service orders can be completed without a payment method", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "204");
    const item = await addMenuItem(biz.restaurantId, {
      name: "Soup",
      price: 9000,
    });
    const placed = await json(
      await publicOrdersRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
          items: [{ menuItemId: item.id, quantity: 1 }],
        }),
        params({ token: room.qrToken }),
      ),
    );
    const res = await ownerOrderRoute.PATCH(
      req(`/api/orders/${placed.orderId}`, "PATCH", { status: "completed" }),
      params({ id: placed.orderId }),
    );
    expect(res.status).toBe(200);
    const [order] = await db.select().from(schema.orders);
    expect(order.status).toBe("completed");
    expect(order.paymentMethod).toBeNull();
  });

  test("restaurant KOT printing still enqueues a print job when enabled", async () => {
    const biz = await createBusiness({ businessType: "restaurant", slug: "diner3" });
    await db.insert(schema.printerSettings).values({
      restaurantId: biz.restaurantId,
      enabled: true,
    });
    const item = await addMenuItem(biz.restaurantId, {
      name: "Dosa",
      price: 6000,
    });
    await addTable(biz.restaurantId, "T3", "T3CODE");
    const res = await restaurantOrdersRoute.POST(
      req("/api/public/orders", "POST", {
        slug: "diner3",
        orderType: "dine-in",
        tableCode: "T3CODE",
        items: [{ menuItemId: item.id, quantity: 1 }],
      }),
    );
    expect(res.status).toBe(200);
    const jobs = await db.select().from(schema.printJobs);
    expect(jobs.length).toBe(1);
    expect(jobs[0].kind).toBe("kot");
    expect(jobs[0].kotType).toBe("new");
  });

  test("suspended subscription blocks public restaurant ordering", async () => {
    const biz = await createBusiness({
      businessType: "restaurant",
      slug: "diner4",
      status: "suspended",
    });
    const item = await addMenuItem(biz.restaurantId, {
      name: "Idli",
      price: 4000,
    });
    await addTable(biz.restaurantId, "T4", "T4CODE");
    const res = await restaurantOrdersRoute.POST(
      req("/api/public/orders", "POST", {
        slug: "diner4",
        orderType: "dine-in",
        tableCode: "T4CODE",
        items: [{ menuItemId: item.id, quantity: 1 }],
      }),
    );
    expect(res.status).toBe(402);
  });
});

describe("folio, payment and checkout", () => {
  async function setupStayWithCharges() {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "305");
    const food = await addMenuItem(biz.restaurantId, {
      name: "Thali",
      price: 30000,
    });
    const paidService = await addService(biz.restaurantId, {
      name: "Spa",
      isPaid: true,
      price: 10000,
    });
    const freeService = await addService(biz.restaurantId, {
      name: "Water",
      isPaid: false,
    });

    const orderRes = await json(
      await publicOrdersRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
          items: [{ menuItemId: food.id, quantity: 1 }],
        }),
        params({ token: room.qrToken }),
      ),
    );
    const serviceReq = await json(
      await publicRequestsRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
          serviceId: paidService.id,
          quantity: 2,
        }),
        params({ token: room.qrToken }),
      ),
    );
    await publicRequestsRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
        serviceId: freeService.id,
      }),
      params({ token: room.qrToken }),
    );
    await requestRoute.PATCH(
      req(`/api/hotel/requests/${serviceReq.request.id}`, "PATCH", {
        status: "accepted",
      }),
      params({ id: serviceReq.request.id }),
    );
    await requestRoute.PATCH(
      req(`/api/hotel/requests/${serviceReq.request.id}`, "PATCH", {
        status: "completed",
      }),
      params({ id: serviceReq.request.id }),
    );

    const [stay] = await db.select().from(schema.hotelStays);
    return { biz, room, stay, orderRes, serviceReq };
  }

  test("folio summary totals food, paid services and balance", async () => {
    const { stay } = await setupStayWithCharges();
    const res = await stayRoute.GET(
      req(`/api/hotel/stays/${stay.id}`, "GET"),
      params({ stayId: stay.id }),
    );
    expect(res.status).toBe(200);
    const data = await json(res);
    expect(data.summary.total).toBe(50000);
    expect(data.summary.foodTotal).toBe(30000);
    expect(data.summary.serviceTotal).toBe(20000);
    expect(data.summary.paid).toBe(0);
    expect(data.summary.balance).toBe(50000);
    expect(data.charges.length).toBe(2);

    const list = await json(
      await staysRoute.GET(req("/api/hotel/stays", "GET")),
    );
    expect(list.stays.length).toBe(1);
    expect(list.stays[0].balance).toBe(50000);
  });

  test("checkout fails while balance is unpaid", async () => {
    const { stay, room } = await setupStayWithCharges();
    const res = await checkoutRoute.POST(
      req(`/api/hotel/stays/${stay.id}/checkout`, "POST"),
      params({ stayId: stay.id }),
    );
    expect(res.status).toBe(409);
    const [storedStay] = await db
      .select()
      .from(schema.hotelStays)
      .where(eqOp(schema.hotelStays.id, stay.id));
    expect(storedStay.status).toBe("open");
    const [storedRoom] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(storedRoom.status).toBe("occupied");
  });

  test("payment settles the folio but does not make the room available", async () => {
    const { stay, room } = await setupStayWithCharges();
    const badMethod = await settleRoute.POST(
      req(`/api/hotel/stays/${stay.id}/settle`, "POST", {
        paymentMethod: "bitcoin",
      }),
      params({ stayId: stay.id }),
    );
    expect(badMethod.status).toBe(400);

    const res = await settleRoute.POST(
      req(`/api/hotel/stays/${stay.id}/settle`, "POST", {
        paymentMethod: "upi",
      }),
      params({ stayId: stay.id }),
    );
    expect(res.status).toBe(200);
    const data = await json(res);
    expect(data.summary.paid).toBe(50000);
    expect(data.summary.balance).toBe(0);

    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges.every((c) => c.isPaid)).toBe(true);
    expect(charges.every((c) => c.paymentMethod === "upi")).toBe(true);
    expect(charges.every((c) => c.paidAt instanceof Date)).toBe(true);

    const [storedRoom] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(storedRoom.status).toBe("occupied");
    const [storedStay] = await db
      .select()
      .from(schema.hotelStays)
      .where(eqOp(schema.hotelStays.id, stay.id));
    expect(storedStay.status).toBe("open");
  });

  test("checkout succeeds after settlement, sends the room to cleaning and is not repeatable", async () => {
    const { stay, room } = await setupStayWithCharges();
    await settleRoute.POST(
      req(`/api/hotel/stays/${stay.id}/settle`, "POST", {
        paymentMethod: "cash",
      }),
      params({ stayId: stay.id }),
    );
    const res = await checkoutRoute.POST(
      req(`/api/hotel/stays/${stay.id}/checkout`, "POST"),
      params({ stayId: stay.id }),
    );
    expect(res.status).toBe(200);
    const data = await json(res);
    expect(data.ok).toBe(true);
    expect(data.summary.balance).toBe(0);

    const [storedStay] = await db
      .select()
      .from(schema.hotelStays)
      .where(eqOp(schema.hotelStays.id, stay.id));
    expect(storedStay.status).toBe("closed");
    expect(storedStay.closedAt instanceof Date).toBe(true);
    const [storedRoom] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(storedRoom.status).toBe("cleaning");
    expect(storedRoom.qrEnabled).toBe(false);
    expect(storedRoom.qrToken).toBe(room.qrToken);

    const repeat = await checkoutRoute.POST(
      req(`/api/hotel/stays/${stay.id}/checkout`, "POST"),
      params({ stayId: stay.id }),
    );
    expect(repeat.status).toBe(409);
  });

  test("a new guest after checkout gets a new stay and a clean folio", async () => {
    const { stay, room } = await setupStayWithCharges();
    await settleRoute.POST(
      req(`/api/hotel/stays/${stay.id}/settle`, "POST", {
        paymentMethod: "card",
      }),
      params({ stayId: stay.id }),
    );
    await checkoutRoute.POST(
      req(`/api/hotel/stays/${stay.id}/checkout`, "POST"),
      params({ stayId: stay.id }),
    );

    // Housekeeping releases the room and the desk re-enables the same QR.
    await roomRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}`, "PATCH", { status: "available" }),
      params({ id: room.id }),
    );
    await qrRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}/qr`, "PATCH", { enabled: true }),
      params({ id: room.id }),
    );

    const res = await publicRequestsRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
        customLabel: "Fresh towels",
      }),
      params({ token: room.qrToken }),
    );
    expect(res.status).toBe(201);
    const stays = await db.select().from(schema.hotelStays);
    expect(stays.length).toBe(2);
    const open = stays.find((s) => s.status === "open");
    const closed = stays.find((s) => s.status === "closed");
    expect(open!.id).not.toBe(closed!.id);

    const [storedRoom] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(storedRoom.status).toBe("occupied");

    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges.filter((c) => c.stayId === open!.id).length).toBe(0);
  });

  test("cross-restaurant folio access is rejected", async () => {
    const { stay } = await setupStayWithCharges();
    const other = await createBusiness({ name: "Other" });
    login(other.userId);
    expect(
      (
        await stayRoute.GET(
          req(`/api/hotel/stays/${stay.id}`, "GET"),
          params({ stayId: stay.id }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await settleRoute.POST(
          req(`/api/hotel/stays/${stay.id}/settle`, "POST", {
            paymentMethod: "cash",
          }),
          params({ stayId: stay.id }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await checkoutRoute.POST(
          req(`/api/hotel/stays/${stay.id}/checkout`, "POST"),
          params({ stayId: stay.id }),
        )
      ).status,
    ).toBe(404);
  });
});

describe("guest check-in, room allotment, extension and checkout", () => {
  function checkInPayload(
    roomId: string,
    overrides: Record<string, unknown> = {},
  ) {
    const now = Date.now();
    return {
      roomId,
      guestName: "Asha Rao",
      guestPhone: "+91 90000 00001",
      guestEmail: "asha.private@example.com",
      guestAddress: "12 Lake Road, Bengaluru",
      idProofType: "Aadhaar",
      idProofNumber: "1234 5678 9012",
      checkInAt: new Date(now - 60_000).toISOString(),
      expectedCheckOutAt: new Date(now + 20 * 60 * 60 * 1000).toISOString(),
      adults: 2,
      children: 1,
      ratePerNight: 150000,
      advanceAmount: 0,
      notes: "Late arrival",
      ...overrides,
    };
  }

  function postCheckIn(roomId: string, overrides: Record<string, unknown> = {}) {
    return staysRoute.POST(
      req("/api/hotel/stays", "POST", checkInPayload(roomId, overrides)),
    );
  }

  test("check-in saves the guest, allots the room, charges rent and enables the same QR", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "101", {
      status: "available",
      qrEnabled: false,
    });

    const res = await postCheckIn(room.id);
    expect(res.status).toBe(201);
    const data = await json(res);
    expect(data.stay.status).toBe("open");
    expect(data.stay.guestName).toBe("Asha Rao");
    expect(data.stay.guestPhone).toBe("+91 90000 00001");
    expect(data.stay.guestEmail).toBe("asha.private@example.com");
    expect(data.stay.guestAddress).toBe("12 Lake Road, Bengaluru");
    expect(data.stay.idProofType).toBe("Aadhaar");
    expect(data.stay.idProofNumber).toBe("1234 5678 9012");
    expect(data.stay.nights).toBe(1);
    expect(data.stay.adults).toBe(2);
    expect(data.stay.children).toBe(1);
    expect(data.stay.ratePerNight).toBe(150000);
    expect(data.stay.notes).toBe("Late arrival");
    expect(data.summary.total).toBe(150000);
    expect(data.summary.roomTotal).toBe(150000);
    expect(data.summary.balance).toBe(150000);

    const [storedRoom] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(storedRoom.status).toBe("occupied");
    expect(storedRoom.qrEnabled).toBe(true);
    expect(storedRoom.qrToken).toBe(room.qrToken);

    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges.length).toBe(1);
    expect(charges[0].kind).toBe("room");
    expect(charges[0].amount).toBe(150000);
    expect(charges[0].isPaid).toBe(false);

    const detail = await json(
      await stayRoute.GET(
        req(`/api/hotel/stays/${data.stay.id}`, "GET"),
        params({ stayId: data.stay.id }),
      ),
    );
    expect(detail.summary.roomTotal).toBe(150000);
    expect(detail.stay.guestAddress).toBe("12 Lake Road, Bengaluru");

    const list = await json(await staysRoute.GET(req("/api/hotel/stays", "GET")));
    expect(list.stays[0].balance).toBe(150000);
    expect(list.stays[0].guestPhone).toBe("+91 90000 00001");

    const publicContext = await publicContextRoute.GET(
      req(`/api/public/hotel/${room.qrToken}`, "GET"),
      params({ token: room.qrToken }),
    );
    expect(publicContext.status).toBe(200);
    const publicData = await json(publicContext);
    expect(publicData.orderingEnabled).toBe(true);
    expect(publicData.hasOpenStay).toBe(true);
    const serialized = JSON.stringify(publicData);
    expect(serialized.includes("90000 00001")).toBe(false);
    expect(serialized.includes("asha.private@example.com")).toBe(false);
    expect(serialized.includes("12 Lake Road")).toBe(false);
    expect(serialized.includes("1234 5678 9012")).toBe(false);
  });

  test("an advance is recorded as paid room rent without duplicating the rent charge", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "102");

    const res = await postCheckIn(room.id, {
      advanceAmount: 50000,
      advancePaymentMethod: "upi",
    });
    expect(res.status).toBe(201);
    const data = await json(res);
    expect(data.summary.total).toBe(150000);
    expect(data.summary.paid).toBe(50000);
    expect(data.summary.balance).toBe(100000);

    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges.length).toBe(2);
    expect(charges.every((charge) => charge.kind === "room")).toBe(true);
    expect(charges.reduce((sum, charge) => sum + charge.amount, 0)).toBe(150000);
    const paid = charges.find((charge) => charge.isPaid);
    expect(paid?.amount).toBe(50000);
    expect(paid?.paymentMethod).toBe("upi");

    const again = await postCheckIn(room.id);
    expect(again.status).toBe(409);
    expect(await db.select().from(schema.hotelFolioCharges)).toHaveLength(2);
  });

  test("check-in rejects a room already booked for overlapping dates", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "103");

    const now = Date.now();
    const tomorrow = new Date(now + 24 * 60 * 60 * 1000);
    tomorrow.setHours(10, 0, 0, 0);
    const futureEnd = new Date(tomorrow.getTime() + 10 * 60 * 60 * 1000);
    await db.insert(schema.hotelStays).values({
      restaurantId: biz.restaurantId,
      roomId: room.id,
      roomLabel: room.label,
      guestName: "Future Guest",
      status: "closed",
      checkInAt: tomorrow,
      expectedCheckOutAt: futureEnd,
    });

    const blocked = await postCheckIn(room.id, {
      expectedCheckOutAt: futureEnd.toISOString(),
    });
    expect(blocked.status).toBe(409);
    expect(
      (await json(blocked)).error.includes("booked for the selected dates"),
    ).toBe(true);

    const free = await postCheckIn(room.id, {
      expectedCheckOutAt: new Date(now + 8 * 60 * 60 * 1000).toISOString(),
    });
    expect(free.status).toBe(201);
  });

  test("extension updates the same stay, adds only extra rent and keeps the QR token", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "104");
    const checkedIn = await json(await postCheckIn(room.id));
    const stayId = checkedIn.stay.id;
    const newCheckout = new Date(
      new Date(checkedIn.stay.expectedCheckOutAt).getTime() +
        24 * 60 * 60 * 1000,
    );

    const res = await extendRoute.POST(
      req(`/api/hotel/stays/${stayId}/extend`, "POST", {
        expectedCheckOutAt: newCheckout.toISOString(),
      }),
      params({ stayId }),
    );
    expect(res.status).toBe(200);
    const data = await json(res);
    expect(data.stay.id).toBe(stayId);
    expect(data.stay.nights).toBe(2);
    expect(data.additionalNights).toBe(1);
    expect(data.additionalRent).toBe(150000);
    expect(data.summary.roomTotal).toBe(300000);
    expect(data.summary.balance).toBe(300000);
    expect(new Date(data.stay.expectedCheckOutAt).getTime()).toBe(
      newCheckout.getTime(),
    );

    expect(await db.select().from(schema.hotelStays)).toHaveLength(1);
    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges).toHaveLength(2);
    expect(charges.every((charge) => charge.kind === "room")).toBe(true);
    expect(charges.reduce((sum, charge) => sum + charge.amount, 0)).toBe(300000);

    const [storedRoom] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(storedRoom.qrToken).toBe(room.qrToken);
    expect(storedRoom.qrEnabled).toBe(true);

    const earlier = await extendRoute.POST(
      req(`/api/hotel/stays/${stayId}/extend`, "POST", {
        expectedCheckOutAt: checkedIn.stay.expectedCheckOutAt,
      }),
      params({ stayId }),
    );
    expect(earlier.status).toBe(400);

    const other = await createBusiness({ name: "Other" });
    login(other.userId);
    const cross = await extendRoute.POST(
      req(`/api/hotel/stays/${stayId}/extend`, "POST", {
        expectedCheckOutAt: newCheckout.toISOString(),
      }),
      params({ stayId }),
    );
    expect(cross.status).toBe(404);
  });

  test("checkout blocks unpaid stays, supports an auditable waiver and sends the room to cleaning", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "105");
    const checkedIn = await json(await postCheckIn(room.id));
    const stayId = checkedIn.stay.id;
    const balance = checkedIn.summary.balance;
    expect(balance).toBe(150000);

    const blocked = await checkoutRoute.POST(
      req(`/api/hotel/stays/${stayId}/checkout`, "POST"),
      params({ stayId }),
    );
    expect(blocked.status).toBe(409);
    let [storedStay] = await db
      .select()
      .from(schema.hotelStays)
      .where(eqOp(schema.hotelStays.id, stayId));
    expect(storedStay.status).toBe("open");

    const tooMuch = await checkoutRoute.POST(
      req(`/api/hotel/stays/${stayId}/checkout`, "POST", {
        waiverAmount: 200000,
        waiverReason: "Owner approval",
      }),
      params({ stayId }),
    );
    expect(tooMuch.status).toBe(400);

    const noReason = await checkoutRoute.POST(
      req(`/api/hotel/stays/${stayId}/checkout`, "POST", {
        waiverAmount: balance,
      }),
      params({ stayId }),
    );
    expect(noReason.status).toBe(400);

    const res = await checkoutRoute.POST(
      req(`/api/hotel/stays/${stayId}/checkout`, "POST", {
        waiverAmount: balance,
        waiverReason: "Owner approved goodwill credit",
      }),
      params({ stayId }),
    );
    expect(res.status).toBe(200);
    const data = await json(res);
    expect(data.summary.balance).toBe(0);
    expect(data.summary.adjustmentTotal).toBe(-balance);

    [storedStay] = await db
      .select()
      .from(schema.hotelStays)
      .where(eqOp(schema.hotelStays.id, stayId));
    expect(storedStay.status).toBe("closed");
    expect(storedStay.closedAt instanceof Date).toBe(true);
    // Guest history survives checkout.
    expect(storedStay.guestName).toBe("Asha Rao");
    expect(storedStay.guestPhone).toBe("+91 90000 00001");
    expect(storedStay.idProofNumber).toBe("1234 5678 9012");

    const [storedRoom] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(storedRoom.status).toBe("cleaning");
    expect(storedRoom.qrEnabled).toBe(false);
    expect(storedRoom.qrToken).toBe(room.qrToken);

    const adjustment = await db
      .select()
      .from(schema.hotelFolioCharges)
      .where(eqOp(schema.hotelFolioCharges.kind, "adjustment"));
    expect(adjustment).toHaveLength(1);
    expect(adjustment[0].amount).toBe(-balance);
    expect(adjustment[0].isPaid).toBe(false);
    expect(adjustment[0].description.includes("Owner approved")).toBe(true);

    // Settling later must not turn the waiver into a payment.
    await settleRoute.POST(
      req(`/api/hotel/stays/${stayId}/settle`, "POST", {
        paymentMethod: "cash",
      }),
      params({ stayId }),
    );
    const [adjustmentAfter] = await db
      .select()
      .from(schema.hotelFolioCharges)
      .where(eqOp(schema.hotelFolioCharges.kind, "adjustment"));
    expect(adjustmentAfter.isPaid).toBe(false);

    const publicAfter = await json(
      await publicContextRoute.GET(
        req(`/api/public/hotel/${room.qrToken}`, "GET"),
        params({ token: room.qrToken }),
      ),
    );
    expect(publicAfter.orderingEnabled).toBe(false);
    expect(publicAfter.hasOpenStay).toBe(false);
    const blockedGuest = await publicRequestsRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
        customLabel: "Towel",
      }),
      params({ token: room.qrToken }),
    );
    expect(blockedGuest.status).toBe(403);

    const repeat = await checkoutRoute.POST(
      req(`/api/hotel/stays/${stayId}/checkout`, "POST"),
      params({ stayId }),
    );
    expect(repeat.status).toBe(409);

    const extendClosed = await extendRoute.POST(
      req(`/api/hotel/stays/${stayId}/extend`, "POST", {
        expectedCheckOutAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      }),
      params({ stayId }),
    );
    expect(extendClosed.status).toBe(409);
  });

  test("check-in validates required guest fields and room ownership", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "106");

    for (const overrides of [
      { guestName: "" },
      { guestAddress: "" },
      { idProofType: "" },
      { idProofNumber: "" },
      { guestPhone: "" },
      { expectedCheckOutAt: new Date(Date.now() - 60_000).toISOString() },
      { advanceAmount: 999999 },
    ]) {
      const res = await postCheckIn(room.id, overrides);
      expect(res.status).toBe(400);
    }

    const other = await createBusiness({ name: "Other hotel" });
    login(other.userId);
    const cross = await postCheckIn(room.id);
    expect(cross.status).toBe(404);
    expect(await db.select().from(schema.hotelStays)).toHaveLength(0);
  });
});

describe("housekeeping release: cleaning to available", () => {
  function checkInPayload(roomId: string) {
    const now = Date.now();
    return {
      roomId,
      guestName: "Ravi Kumar",
      guestPhone: "+91 90000 00002",
      guestAddress: "5 Hill Road, Pune",
      idProofType: "Passport",
      idProofNumber: "P1234567",
      checkInAt: new Date(now - 60_000).toISOString(),
      expectedCheckOutAt: new Date(now + 20 * 60 * 60 * 1000).toISOString(),
      adults: 1,
      children: 0,
      ratePerNight: 90000,
      advanceAmount: 90000,
      advancePaymentMethod: "cash",
    };
  }

  async function checkedOutRoom(label: string) {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, label, {
      status: "available",
      qrEnabled: false,
    });
    const res = await staysRoute.POST(
      req("/api/hotel/stays", "POST", checkInPayload(room.id)),
    );
    const stayId = (await json(res)).stay.id;
    const checkout = await checkoutRoute.POST(
      req(`/api/hotel/stays/${stayId}/checkout`, "POST"),
      params({ stayId }),
    );
    expect(checkout.status).toBe(200);
    return { biz, room, stayId };
  }

  test("checkout sends the room to cleaning, then staff confirm cleaning to release it", async () => {
    const { room } = await checkedOutRoom("201");
    let [stored] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(stored.status).toBe("cleaning");

    const res = await readyRoute.POST(
      req(`/api/hotel/rooms/${room.id}/ready`, "POST", { confirm: true }),
      params({ id: room.id }),
    );
    expect(res.status).toBe(200);
    [stored] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(stored.status).toBe("available");
    // QR token must not change when releasing a room.
    expect(stored.qrToken).toBe(room.qrToken);
  });

  test("cleaning cannot be released without explicit confirmation", async () => {
    const { room } = await checkedOutRoom("202");
    for (const body of [{}, { confirm: false }, { confirm: "yes" }]) {
      const res = await readyRoute.POST(
        req(`/api/hotel/rooms/${room.id}/ready`, "POST", body),
        params({ id: room.id }),
      );
      expect(res.status).toBe(400);
    }
    const [stored] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(stored.status).toBe("cleaning");
  });

  test("only cleaning rooms can be released and only within the owner's hotel", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const available = await addRoom(biz.restaurantId, "203");
    const already = await readyRoute.POST(
      req(`/api/hotel/rooms/${available.id}/ready`, "POST", { confirm: true }),
      params({ id: available.id }),
    );
    expect(already.status).toBe(409);

    const { biz: roomBiz, room } = await checkedOutRoom("204");
    const other = await createBusiness({ name: "Other" });
    login(other.userId);
    const cross = await readyRoute.POST(
      req(`/api/hotel/rooms/${room.id}/ready`, "POST", { confirm: true }),
      params({ id: room.id }),
    );
    expect(cross.status).toBe(404);
    const [stored] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(stored.status).toBe("cleaning");

    login(roomBiz.userId);
    activeUser = null;
    const anonymous = await readyRoute.POST(
      req(`/api/hotel/rooms/${room.id}/ready`, "POST", { confirm: true }),
      params({ id: room.id }),
    );
    expect(anonymous.status).toBe(401);

    login(roomBiz.userId);
    const success = await readyRoute.POST(
      req(`/api/hotel/rooms/${room.id}/ready`, "POST", { confirm: true }),
      params({ id: room.id }),
    );
    expect(success.status).toBe(200);
  });

  test("room PATCH cannot short-circuit housekeeping or force occupied", async () => {
    const { room } = await checkedOutRoom("205");
    const bypass = await roomRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}`, "PATCH", { status: "available" }),
      params({ id: room.id }),
    );
    expect(bypass.status).toBe(409);
    let [stored] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(stored.status).toBe("cleaning");

    const forceOccupied = await roomRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}`, "PATCH", { status: "occupied" }),
      params({ id: room.id }),
    );
    expect(forceOccupied.status).toBe(409);

    const maintenance = await roomRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}`, "PATCH", { status: "maintenance" }),
      params({ id: room.id }),
    );
    expect(maintenance.status).toBe(200);
    [stored] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(stored.status).toBe("maintenance");
  });

  test("occupancy cannot change by editing while a guest is checked in", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "206", { status: "available" });
    const res = await staysRoute.POST(
      req("/api/hotel/stays", "POST", checkInPayload(room.id)),
    );
    expect(res.status).toBe(201);
    const blocked = await roomRoute.PATCH(
      req(`/api/hotel/rooms/${room.id}`, "PATCH", { status: "available" }),
      params({ id: room.id }),
    );
    expect(blocked.status).toBe(409);
  });

  test("full workflow: check-in, checkout, clean, then next guest checks in", async () => {
    const { biz, room } = await checkedOutRoom("207");

    // Room is cleaning, so it cannot be allotted yet.
    const tooEarly = await staysRoute.POST(
      req("/api/hotel/stays", "POST", checkInPayload(room.id)),
    );
    expect(tooEarly.status).toBe(409);

    const released = await readyRoute.POST(
      req(`/api/hotel/rooms/${room.id}/ready`, "POST", { confirm: true }),
      params({ id: room.id }),
    );
    expect(released.status).toBe(200);

    const next = await staysRoute.POST(
      req("/api/hotel/stays", "POST", {
        ...checkInPayload(room.id),
        checkInAt: new Date().toISOString(),
        expectedCheckOutAt: new Date(
          Date.now() + 20 * 60 * 60 * 1000,
        ).toISOString(),
        guestName: "Next Guest",
        guestPhone: "+91 90000 00003",
      }),
    );
    expect(next.status).toBe(201);
    const [stored] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(stored.status).toBe("occupied");
    expect(stored.qrEnabled).toBe(true);
    expect(stored.qrToken).toBe(room.qrToken);

    // Previous guest history is preserved.
    const stays = await db
      .select()
      .from(schema.hotelStays)
      .where(eqOp(schema.hotelStays.restaurantId, biz.restaurantId));
    expect(stays.length).toBe(2);
    const previous = stays.find((stay) => stay.status === "closed");
    expect(previous?.guestName).toBe("Ravi Kumar");
    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges.length).toBeGreaterThanOrEqual(2);
  });
});

describe("concurrency and transaction integrity", () => {
  test("concurrent guest requests share one open stay and never duplicate it", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "401");
    const responses = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        publicRequestsRoute.POST(
          req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
            customLabel: `Request ${i}`,
          }),
          params({ token: room.qrToken }),
        ),
      ),
    );
    for (const res of responses) expect(res.status).toBe(201);

    const stays = await db.select().from(schema.hotelStays);
    expect(stays.length).toBe(1);
    const requests = await db.select().from(schema.hotelRequests);
    expect(requests.length).toBe(6);
    expect(new Set(requests.map((r) => r.stayId)).size).toBe(1);
    expect(requests[0].stayId).toBe(stays[0].id);
  });

  test("concurrent room orders share one stay and each gets its own charge", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "402");
    const item = await addMenuItem(biz.restaurantId, {
      name: "Chai",
      price: 3000,
    });
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        publicOrdersRoute.POST(
          req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
            items: [{ menuItemId: item.id, quantity: 1 }],
          }),
          params({ token: room.qrToken }),
        ),
      ),
    );
    for (const res of responses) expect(res.status).toBe(200);
    expect(await db.select().from(schema.hotelStays)).toHaveLength(1);
    expect(await db.select().from(schema.orders)).toHaveLength(5);
    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges).toHaveLength(5);
    expect(new Set(charges.map((c) => c.orderId)).size).toBe(5);
  });

  test("concurrent duplicate submissions with the same idempotency key create one order", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "403");
    const item = await addMenuItem(biz.restaurantId, {
      name: "Juice",
      price: 7000,
    });
    const key = `race-${uid()}`;
    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        publicOrdersRoute.POST(
          req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
            items: [{ menuItemId: item.id, quantity: 1 }],
            idempotencyKey: key,
          }),
          params({ token: room.qrToken }),
        ),
      ),
    );
    const bodies = await Promise.all(responses.map((r) => json(r)));
    for (const res of responses) {
      expect(res.status === 200 || res.status === 409).toBe(true);
    }
    const orderIds = new Set(
      bodies.map((b) => b.orderId).filter((id) => typeof id === "string"),
    );
    expect(orderIds.size).toBe(1);
    expect(await db.select().from(schema.orders)).toHaveLength(1);
    expect(await db.select().from(schema.hotelFolioCharges)).toHaveLength(1);
    expect(await db.select().from(schema.hotelStays)).toHaveLength(1);
  });

  test("concurrent completion of a paid request posts exactly one charge", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "404");
    const service = await addService(biz.restaurantId, {
      name: "Dinner for two",
      isPaid: true,
      price: 50000,
    });
    const created = await json(
      await publicRequestsRoute.POST(
        req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
          serviceId: service.id,
        }),
        params({ token: room.qrToken }),
      ),
    );
    const id = created.request.id;
    await requestRoute.PATCH(
      req(`/api/hotel/requests/${id}`, "PATCH", { status: "accepted" }),
      params({ id }),
    );
    await requestRoute.PATCH(
      req(`/api/hotel/requests/${id}`, "PATCH", { status: "in_progress" }),
      params({ id }),
    );

    const responses = await Promise.all(
      Array.from({ length: 3 }, () =>
        requestRoute.PATCH(
          req(`/api/hotel/requests/${id}`, "PATCH", { status: "completed" }),
          params({ id }),
        ),
      ),
    );
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409, 409]);
    const charges = await db.select().from(schema.hotelFolioCharges);
    expect(charges.length).toBe(1);
    expect(charges[0].amount).toBe(50000);
  });

  test("ensureOpenStay rolls back with the caller's transaction", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "405");

    let failed = false;
    try {
      await db.transaction(async (tx) => {
        await hotelData.ensureOpenStay(tx, {
          restaurantId: biz.restaurantId,
          roomId: room.id,
          roomLabel: room.label,
        });
        throw new Error("simulated failure");
      });
    } catch (error) {
      failed = error instanceof Error && error.message === "simulated failure";
    }
    expect(failed).toBe(true);

    expect(await db.select().from(schema.hotelStays)).toHaveLength(0);
    const [storedRoom] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(storedRoom.status).toBe("available");
  });

  test("ensureOpenStay returns the same stay for concurrent transactions", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "406");
    const stays = await Promise.all(
      Array.from({ length: 5 }, () =>
        db.transaction((tx) =>
          hotelData.ensureOpenStay(tx, {
            restaurantId: biz.restaurantId,
            roomId: room.id,
            roomLabel: room.label,
          }),
        ),
      ),
    );
    expect(new Set(stays.map((s) => s.id)).size).toBe(1);
    expect(await db.select().from(schema.hotelStays)).toHaveLength(1);
  });

  test("database prevents duplicate charges for the same order and request", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "407");
    const [stay] = await db
      .insert(schema.hotelStays)
      .values({
        restaurantId: biz.restaurantId,
        roomId: room.id,
        roomLabel: room.label,
      })
      .returning();
    const [order] = await db
      .insert(schema.orders)
      .values({
        restaurantId: biz.restaurantId,
        roomId: room.id,
        tableLabel: `Room ${room.label}`,
        orderType: "room-service",
        subtotal: 100,
        total: 100,
      })
      .returning();

    await db.insert(schema.hotelFolioCharges).values({
      restaurantId: biz.restaurantId,
      stayId: stay.id,
      roomId: room.id,
      roomLabel: room.label,
      orderId: order.id,
      kind: "food",
      description: "Food",
      amount: 100,
    });
    let duplicateFailed = false;
    try {
      await db.insert(schema.hotelFolioCharges).values({
        restaurantId: biz.restaurantId,
        stayId: stay.id,
        roomId: room.id,
        roomLabel: room.label,
        orderId: order.id,
        kind: "food",
        description: "Food duplicate",
        amount: 100,
      });
    } catch {
      duplicateFailed = true;
    }
    expect(duplicateFailed).toBe(true);
  });

  test("database prevents two open stays for the same room", async () => {
    const biz = await createBusiness();
    const room = await addRoom(biz.restaurantId, "408");
    await db.insert(schema.hotelStays).values({
      restaurantId: biz.restaurantId,
      roomId: room.id,
      roomLabel: room.label,
      status: "open",
    });
    let openStayFailed = false;
    try {
      await db.insert(schema.hotelStays).values({
        restaurantId: biz.restaurantId,
        roomId: room.id,
        roomLabel: room.label,
        status: "open",
      });
    } catch {
      openStayFailed = true;
    }
    expect(openStayFailed).toBe(true);
  });
});

describe("stay-level isolation on the public room QR", () => {
  function checkInPayload(roomId: string, guestName: string, guestPhone: string) {
    const now = Date.now();
    return {
      roomId,
      guestName,
      guestPhone,
      guestAddress: "1 Test Lane",
      idProofType: "Aadhaar",
      idProofNumber: "1111 2222 3333",
      checkInAt: new Date(now - 60_000).toISOString(),
      expectedCheckOutAt: new Date(now + 20 * 60 * 60 * 1000).toISOString(),
      adults: 1,
      children: 0,
      ratePerNight: 100000,
      advanceAmount: 100000,
      advancePaymentMethod: "cash",
    };
  }

  test("a new guest on the same QR sees only their own requests and orders", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "101", {
      status: "available",
      qrEnabled: false,
    });
    const item = await addMenuItem(biz.restaurantId, {
      name: "Guest A Special",
      price: 20000,
    });
    const service = await addService(biz.restaurantId, { name: "Extra pillow" });

    // Guest A checks in.
    const checkInA = await staysRoute.POST(
      req("/api/hotel/stays", "POST", checkInPayload(room.id, "Guest A", "+91 90000 11111")),
    );
    expect(checkInA.status).toBe(201);
    const stayA = (await json(checkInA)).stay.id;

    // Guest A orders and requests through the unmodified QR.
    const orderA = await publicOrdersRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
        items: [{ menuItemId: item.id, quantity: 1 }],
        note: "Guest A note",
      }),
      params({ token: room.qrToken }),
    );
    expect(orderA.status).toBe(200);
    const requestA = await publicRequestsRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
        serviceId: service.id,
        note: "Guest A private note",
      }),
      params({ token: room.qrToken }),
    );
    expect(requestA.status).toBe(201);

    // Guest A sees their own history.
    const statusA = await json(
      await publicStatusRoute.GET(
        req(`/api/public/hotel/${room.qrToken}/status`, "GET"),
        params({ token: room.qrToken }),
      ),
    );
    expect(statusA.orders.length).toBe(1);
    expect(statusA.requests.length).toBe(1);
    expect(statusA.orders[0].items[0].name).toBe("Guest A Special");
    expect(statusA.requests[0].note).toBe("Guest A private note");

    // Guest A checks out; room goes to cleaning and is released.
    const settleA = await settleRoute.POST(
      req(`/api/hotel/stays/${stayA}/settle`, "POST", { paymentMethod: "cash" }),
      params({ stayId: stayA }),
    );
    expect(settleA.status).toBe(200);
    const checkout = await checkoutRoute.POST(
      req(`/api/hotel/stays/${stayA}/checkout`, "POST", {}),
      params({ stayId: stayA }),
    );
    expect(checkout.status).toBe(200);
    const released = await readyRoute.POST(
      req(`/api/hotel/rooms/${room.id}/ready`, "POST", { confirm: true }),
      params({ id: room.id }),
    );
    expect(released.status).toBe(200);

    // While no guest is checked in, the QR exposes no history at all.
    const emptyStatus = await json(
      await publicStatusRoute.GET(
        req(`/api/public/hotel/${room.qrToken}/status`, "GET"),
        params({ token: room.qrToken }),
      ),
    );
    expect(emptyStatus.orders).toEqual([]);
    expect(emptyStatus.requests).toEqual([]);

    // Guest B checks into the same room with the same QR token.
    login(biz.userId);
    const checkInB = await staysRoute.POST(
      req("/api/hotel/stays", "POST", {
        ...checkInPayload(room.id, "Guest B", "+91 90000 22222"),
        checkInAt: new Date().toISOString(),
      }),
    );
    expect(checkInB.status).toBe(201);
    const stayB = (await json(checkInB)).stay.id;
    expect(stayB === stayA).toBe(false);

    const statusB = await json(
      await publicStatusRoute.GET(
        req(`/api/public/hotel/${room.qrToken}/status`, "GET"),
        params({ token: room.qrToken }),
      ),
    );
    expect(statusB.orders).toEqual([]);
    expect(statusB.requests).toEqual([]);

    // Guest B's own activity appears, and only that.
    const requestB = await publicRequestsRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/requests`, "POST", {
        serviceId: service.id,
        note: "Guest B needs a towel",
      }),
      params({ token: room.qrToken }),
    );
    expect(requestB.status).toBe(201);
    const statusB2 = await json(
      await publicStatusRoute.GET(
        req(`/api/public/hotel/${room.qrToken}/status`, "GET"),
        params({ token: room.qrToken }),
      ),
    );
    expect(statusB2.requests.length).toBe(1);
    expect(statusB2.requests[0].note).toBe("Guest B needs a towel");
    expect(statusB2.orders).toEqual([]);
    const serialized = JSON.stringify(statusB2);
    expect(serialized.includes("Guest A private note")).toBe(false);
    expect(serialized.includes("Guest A Special")).toBe(false);

    // The token never changed across all three stays.
    const [storedRoom] = await db
      .select()
      .from(schema.hotelRooms)
      .where(eqOp(schema.hotelRooms.id, room.id));
    expect(storedRoom.qrToken).toBe(room.qrToken);

    // Owner retains Guest A's history in the authenticated dashboard.
    login(biz.userId);
    const all = await json(
      await requestsRoute.GET(req("/api/hotel/requests?filter=all", "GET")),
    );
    expect(all.requests.length).toBe(2);
    const guestARequest = all.requests.find(
      (row: { note: string | null }) => row.note === "Guest A private note",
    );
    expect(guestARequest?.stayId).toBe(stayA);

    const orders = await db.select().from(schema.orders);
    const guestAOrder = orders.find((order) => order.note === "Guest A note");
    expect(guestAOrder?.stayId).toBe(stayA);
  });

  test("room orders are bound to the checking-in stay, not just the room", async () => {
    const biz = await createBusiness();
    login(biz.userId);
    const room = await addRoom(biz.restaurantId, "102", { status: "available" });
    const item = await addMenuItem(biz.restaurantId, { name: "Coffee", price: 8000 });

    const checkIn = await staysRoute.POST(
      req("/api/hotel/stays", "POST", checkInPayload(room.id, "Solo", "+91 90000 33333")),
    );
    const stayId = (await json(checkIn)).stay.id;

    const order = await publicOrdersRoute.POST(
      req(`/api/public/hotel/${room.qrToken}/orders`, "POST", {
        items: [{ menuItemId: item.id, quantity: 1 }],
      }),
      params({ token: room.qrToken }),
    );
    expect(order.status).toBe(200);
    const [stored] = await db.select().from(schema.orders);
    expect(stored.stayId).toBe(stayId);
  });
});
