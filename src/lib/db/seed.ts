import { eq } from "drizzle-orm";
import { auth } from "../auth";
import { db } from "../db";
import { user as authUser } from "./auth-schema";
import {
  menuCategories,
  menuItems,
  orderItems,
  orders,
  restaurantTables,
  restaurants,
} from "./schema";

const DEMO_EMAIL = "demo@tabled.app";
const DEMO_PASSWORD = "demo12345";
const DEMO_SLUG = "spice-garden";

type SeedItem = {
  name: string;
  description: string;
  price: number;
  isVeg: boolean;
  isSpicy?: boolean;
  imageUrl?: string;
};

const MENU: { name: string; items: SeedItem[] }[] = [
  {
    name: "Starters",
    items: [
      {
        name: "Paneer Tikka",
        description: "Charred cottage cheese, mint chutney, pickled onion.",
        price: 32000,
        isVeg: true,
        isSpicy: true,
        imageUrl:
          "https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?w=600&q=80&auto=format&fit=crop",
      },
      {
        name: "Chicken Malai Tikka",
        description: "Creamy cardamom marinade, finished in the tandoor.",
        price: 38000,
        isVeg: false,
        imageUrl:
          "https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?w=600&q=80&auto=format&fit=crop",
      },
      {
        name: "Crispy Corn",
        description: "Sweet corn tossed with curry leaf and chilli.",
        price: 24000,
        isVeg: true,
        isSpicy: true,
        imageUrl:
          "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=600&q=80&auto=format&fit=crop",
      },
      {
        name: "Tandoori Mushroom",
        description: "Button mushrooms, hung curd and smoked paprika.",
        price: 30000,
        isVeg: true,
        imageUrl:
          "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=600&q=80&auto=format&fit=crop",
      },
    ],
  },
  {
    name: "Mains",
    items: [
      {
        name: "Butter Chicken",
        description: "Slow-cooked tomato and cream, served with a swirl of butter.",
        price: 42000,
        isVeg: false,
        imageUrl:
          "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=600&q=80&auto=format&fit=crop",
      },
      {
        name: "Dal Makhani",
        description: "Black lentils simmered overnight with butter and cream.",
        price: 30000,
        isVeg: true,
        imageUrl:
          "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=600&q=80&auto=format&fit=crop",
      },
      {
        name: "Paneer Butter Masala",
        description: "Cottage cheese in a silky tomato gravy.",
        price: 36000,
        isVeg: true,
        imageUrl:
          "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=600&q=80&auto=format&fit=crop",
      },
      {
        name: "Hyderabadi Biryani",
        description: "Dum-cooked basmati, saffron, fried onion and raita.",
        price: 45000,
        isVeg: false,
        isSpicy: true,
        imageUrl:
          "https://images.unsplash.com/photo-1563379091339-03246963d96c?w=600&q=80&auto=format&fit=crop",
      },
      {
        name: "Garlic Naan",
        description: "Tandoor-baked, brushed with garlic butter.",
        price: 7000,
        isVeg: true,
      },
      {
        name: "Jeera Rice",
        description: "Basmati rice tempered with cumin.",
        price: 18000,
        isVeg: true,
      },
    ],
  },
  {
    name: "Drinks",
    items: [
      {
        name: "Masala Chai",
        description: "Assam tea, ginger, cardamom and milk.",
        price: 9000,
        isVeg: true,
      },
      {
        name: "Sweet Lassi",
        description: "Thick curd, sugar and a pinch of cardamom.",
        price: 12000,
        isVeg: true,
      },
      {
        name: "Fresh Lime Soda",
        description: "Sweet or salted, with plenty of lime.",
        price: 10000,
        isVeg: true,
      },
    ],
  },
];

async function main() {
  const existingRestaurant = await db.query.restaurants.findFirst({
    where: eq(restaurants.slug, DEMO_SLUG),
  });
  if (existingRestaurant) {
    console.log("Demo restaurant already exists — nothing to seed.");
    return;
  }

  const existingUser = await db.query.user.findFirst({
    where: eq(authUser.email, DEMO_EMAIL),
  });

  let ownerId: string;
  if (existingUser) {
    ownerId = existingUser.id;
  } else {
    const result = await auth.api.signUpEmail({
      body: {
        email: DEMO_EMAIL,
        password: DEMO_PASSWORD,
        name: "Asha Rao",
      },
    });
    ownerId = result.user.id;
    console.log(`Created demo account ${DEMO_EMAIL}`);
  }

  const [restaurant] = await db
    .insert(restaurants)
    .values({
      ownerId,
      name: "Spice Garden",
      slug: DEMO_SLUG,
      tagline: "North Indian comfort food, cooked fresh in the tandoor.",
      description:
        "A neighbourhood kitchen serving classics from the north — smoky tandoor starters, slow-simmered curries and breads baked to order.",
      address: "12 Market Road, Indiranagar, Bengaluru",
      phone: "+91 98765 43210",
      currency: "INR",
      taxPercent: 5,
      coverUrl:
        "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1600&q=80&auto=format&fit=crop",
    })
    .returning();

  const itemIds = new Map<string, string>();

  for (const [index, category] of MENU.entries()) {
    const [createdCategory] = await db
      .insert(menuCategories)
      .values({
        restaurantId: restaurant.id,
        name: category.name,
        sortOrder: index,
      })
      .returning();

    for (const [itemIndex, item] of category.items.entries()) {
      const [createdItem] = await db
        .insert(menuItems)
        .values({
          restaurantId: restaurant.id,
          categoryId: createdCategory.id,
          name: item.name,
          description: item.description,
          price: item.price,
          imageUrl: item.imageUrl ?? null,
          isVeg: item.isVeg,
          isSpicy: item.isSpicy ?? false,
          isAvailable: true,
          sortOrder: itemIndex,
        })
        .returning();
      itemIds.set(item.name, createdItem.id);
    }
  }

  const tables = await db
    .insert(restaurantTables)
    .values(
      [1, 2, 3, 4, 5, 6].map((number) => ({
        restaurantId: restaurant.id,
        label: `Table ${number}`,
        code: `t${number}`,
      })),
    )
    .returning();

  const tableByCode = new Map(tables.map((table) => [table.code, table]));

  const demoOrders = [
    {
      tableCode: "t3",
      customerName: "Riya",
      note: "Less spicy, please.",
      status: "pending",
      items: [
        { name: "Paneer Tikka", quantity: 2 },
        { name: "Butter Chicken", quantity: 1 },
        { name: "Garlic Naan", quantity: 2 },
      ],
    },
    {
      tableCode: "t5",
      customerName: null,
      note: null,
      status: "preparing",
      items: [
        { name: "Hyderabadi Biryani", quantity: 1 },
        { name: "Sweet Lassi", quantity: 2 },
      ],
    },
  ];

  for (const demo of demoOrders) {
    const table = tableByCode.get(demo.tableCode);
    if (!table) continue;
    const priced = demo.items
      .map((line) => {
        const id = itemIds.get(line.name);
        const source = MENU.flatMap((category) => category.items).find(
          (item) => item.name === line.name,
        );
        if (!id || !source) return null;
        return { id, name: line.name, price: source.price, quantity: line.quantity };
      })
      .filter((line): line is NonNullable<typeof line> => Boolean(line));

    const subtotal = priced.reduce(
      (sum, line) => sum + line.price * line.quantity,
      0,
    );
    const tax = Math.round((subtotal * restaurant.taxPercent) / 100);

    const [order] = await db
      .insert(orders)
      .values({
        restaurantId: restaurant.id,
        tableId: table.id,
        tableLabel: table.label,
        customerName: demo.customerName,
        note: demo.note,
        status: demo.status,
        subtotal,
        tax,
        total: subtotal + tax,
      })
      .returning();

    await db.insert(orderItems).values(
      priced.map((line) => ({
        orderId: order.id,
        menuItemId: line.id,
        name: line.name,
        price: line.price,
        quantity: line.quantity,
      })),
    );
  }

  console.log("Seeded Spice Garden with 3 categories, 13 dishes, 6 tables and 2 orders.");
  console.log(`Demo login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Seed failed", error);
    process.exit(1);
  });
