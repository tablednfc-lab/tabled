import type { Metadata } from "next";
import { requireRestaurant } from "@/lib/session";
import { SettingsForm } from "@/components/dashboard/settings-form";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { restaurant } = await requireRestaurant();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl tracking-tight sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your restaurant profile, menu link and ordering preferences.
        </p>
      </div>
      <SettingsForm
        restaurant={{
          id: restaurant.id,
          name: restaurant.name,
          slug: restaurant.slug,
          tagline: restaurant.tagline,
          description: restaurant.description,
          logoUrl: restaurant.logoUrl,
          logoPublicId: restaurant.logoPublicId,
          coverUrl: restaurant.coverUrl,
          coverPublicId: restaurant.coverPublicId,
          address: restaurant.address,
          phone: restaurant.phone,
          currency: restaurant.currency,
          taxPercent: restaurant.taxPercent,
          theme: restaurant.theme,
          businessType: restaurant.businessType,
          isActive: restaurant.isActive,
          acceptTakeaway: restaurant.acceptTakeaway,
          acceptDelivery: restaurant.acceptDelivery,
        }}
      />
    </div>
  );
}
