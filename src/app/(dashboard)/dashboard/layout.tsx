import { and, desc, eq, inArray } from "drizzle-orm";
import { requireUser, getOwnerRestaurant } from "@/lib/session";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { db } from "@/lib/db";
import { hotelRequests } from "@/lib/db/schema";
import { businessHasHotel, type HotelRequestRow } from "@/lib/hotel";

const OPEN_REQUEST_STATUSES = ["pending", "accepted", "in_progress"];

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const restaurant = await getOwnerRestaurant(user.id);

  if (!restaurant) return <>{children}</>;

  const initialRequests: HotelRequestRow[] = businessHasHotel(
    restaurant.businessType,
  )
    ? (
        await db.query.hotelRequests.findMany({
          where: and(
            eq(hotelRequests.restaurantId, restaurant.id),
            inArray(hotelRequests.status, OPEN_REQUEST_STATUSES),
          ),
          orderBy: [desc(hotelRequests.createdAt)],
          limit: 100,
        })
      ).map((row) => ({
        id: row.id,
        roomId: row.roomId,
        roomLabel: row.roomLabel,
        stayId: row.stayId,
        serviceName: row.serviceName,
        isPaid: row.isPaid,
        amount: row.amount,
        quantity: row.quantity,
        note: row.note,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }))
    : [];

  return (
    <DashboardShell
      restaurant={{
        name: restaurant.name,
        slug: restaurant.slug,
        logoUrl: restaurant.logoUrl,
        businessType: restaurant.businessType,
      }}
      currency={restaurant.currency}
      initialRequests={initialRequests}
    >
      {children}
    </DashboardShell>
  );
}
