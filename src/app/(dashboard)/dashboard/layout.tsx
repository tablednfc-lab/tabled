import { requireUser, getOwnerRestaurant } from "@/lib/session";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const restaurant = await getOwnerRestaurant(user.id);

  if (!restaurant) return <>{children}</>;

  return (
    <DashboardShell
      restaurant={{
        name: restaurant.name,
        slug: restaurant.slug,
        logoUrl: restaurant.logoUrl,
        businessType: restaurant.businessType,
      }}
      currency={restaurant.currency}
    >
      {children}
    </DashboardShell>
  );
}
