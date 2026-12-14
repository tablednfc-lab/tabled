"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { THEMES } from "@/lib/themes";
import { ImageUploadField } from "@/components/image-upload-field";
import { BUSINESS_TYPES, BUSINESS_TYPE_META, isBusinessType } from "@/lib/hotel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD"];

export type SettingsRestaurant = {
  id: string;
  name: string;
  slug: string;
  tagline: string | null;
  description: string | null;
  logoUrl: string | null;
  logoPublicId: string | null;
  coverUrl: string | null;
  coverPublicId: string | null;
  address: string | null;
  phone: string | null;
  currency: string;
  taxPercent: number;
  theme: string;
  businessType: string;
  isActive: boolean;
  acceptTakeaway: boolean;
  acceptDelivery: boolean;
};

export function SettingsForm({ restaurant }: { restaurant: SettingsRestaurant }) {
  const router = useRouter();
  const [form, setForm] = useState({
    name: restaurant.name,
    slug: restaurant.slug,
    tagline: restaurant.tagline ?? "",
    description: restaurant.description ?? "",
    logoUrl: restaurant.logoUrl ?? "",
    coverUrl: restaurant.coverUrl ?? "",
    address: restaurant.address ?? "",
    phone: restaurant.phone ?? "",
    currency: restaurant.currency,
    taxPercent: String(restaurant.taxPercent),
    theme: restaurant.theme,
    businessType: isBusinessType(restaurant.businessType)
      ? restaurant.businessType
      : "restaurant",
    isActive: restaurant.isActive,
    acceptTakeaway: restaurant.acceptTakeaway,
    acceptDelivery: restaurant.acceptDelivery,
  });
  const [errors, setErrors] = useState<{ name?: string; slug?: string; form?: string }>(
    {},
  );
  const [saving, setSaving] = useState(false);
  const [logoPublicId, setLogoPublicId] = useState<string | null>(
    restaurant.logoPublicId,
  );
  const [coverPublicId, setCoverPublicId] = useState<string | null>(
    restaurant.coverPublicId,
  );
  const [copied, setCopied] = useState(false);

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: { name?: string; slug?: string; form?: string } = {};
    if (form.name.trim().length < 2) nextErrors.name = "Enter your restaurant's name.";
    if (form.slug.trim().length < 2) nextErrors.slug = "Use at least 2 characters.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const tax = Number.parseFloat(form.taxPercent);
    setSaving(true);
    try {
      const response = await fetch(`/api/restaurants/${restaurant.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          slug: form.slug.trim(),
          tagline: form.tagline.trim() || null,
          description: form.description.trim() || null,
          logoUrl: form.logoUrl.trim() || null,
          logoPublicId,
          coverUrl: form.coverUrl.trim() || null,
          coverPublicId,
          address: form.address.trim() || null,
          phone: form.phone.trim() || null,
          currency: form.currency,
          taxPercent: Number.isFinite(tax)
            ? Math.min(Math.max(Math.round(tax), 0), 30)
            : 0,
          isActive: form.isActive,
          acceptTakeaway: form.acceptTakeaway,
          acceptDelivery: form.acceptDelivery,
          businessType: form.businessType,
          theme: form.theme,
        }),
      });
      const data = (await response.json()) as {
        restaurant?: { slug: string };
        error?: string;
      };
      if (!response.ok || !data.restaurant) {
        setErrors({ form: data.error ?? "We could not save the changes." });
        setSaving(false);
        return;
      }
      toast.success("Settings saved.");
      router.refresh();
    } catch {
      setErrors({ form: "We could not reach the server. Try again." });
    } finally {
      setSaving(false);
    }
  }

  async function copyLink() {
    const link = `${window.location.origin}/r/${form.slug}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      toast.success("Menu link copied.");
    } catch {
      toast.error("Could not copy the link.");
    }
  }

  return (
    <form onSubmit={save} className="space-y-6" noValidate>
      <div className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium">Your public menu</p>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">
              /r/{form.slug}
            </p>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={copyLink}>
              <Copy className="size-3.5" aria-hidden />
              {copied ? "Copied" : "Copy link"}
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/r/${form.slug}`} target="_blank">
                Open <ExternalLink className="size-3.5" aria-hidden />
              </Link>
            </Button>
          </div>
        </div>
      </div>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-medium">Business type</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose what you run from this account. Hotel features appear only when
          you turn on hotel rooms.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {BUSINESS_TYPES.map((type) => {
            const meta = BUSINESS_TYPE_META[type];
            const selected = form.businessType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => update("businessType", type)}
                aria-pressed={selected}
                className={
                  selected
                    ? "rounded-xl border-2 border-brand bg-brand-muted/40 p-3 text-left ring-2 ring-brand/15"
                    : "rounded-xl border bg-background p-3 text-left transition-colors hover:border-brand/40"
                }
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">{meta.label}</p>
                  {selected && <Check className="size-4 text-brand" aria-hidden />}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {meta.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-medium">Restaurant details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="settings-name">Name</Label>
            <Input
              id="settings-name"
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              className="h-11 text-base"
              aria-invalid={Boolean(errors.name)}
            />
            {errors.name && <p className="text-sm text-destructive">{errors.name}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-slug">Menu link</Label>
            <div className="flex items-center overflow-hidden rounded-md border bg-background focus-within:ring-[3px] focus-within:ring-ring/50">
              <span className="shrink-0 border-r bg-muted px-3 py-2.5 text-sm text-muted-foreground">
                /r/
              </span>
              <input
                id="settings-slug"
                value={form.slug}
                onChange={(event) => update("slug", event.target.value)}
                className="h-11 w-full bg-transparent px-3 text-base outline-none"
                aria-invalid={Boolean(errors.slug)}
              />
            </div>
            {errors.slug && <p className="text-sm text-destructive">{errors.slug}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-phone">Phone</Label>
            <Input
              id="settings-phone"
              type="tel"
              inputMode="tel"
              value={form.phone}
              onChange={(event) => update("phone", event.target.value)}
              placeholder="+91 98765 43210"
              className="h-11 text-base"
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="settings-tagline">Tagline</Label>
            <Input
              id="settings-tagline"
              value={form.tagline}
              onChange={(event) => update("tagline", event.target.value)}
              placeholder="North Indian comfort food, made fresh daily"
              className="h-11 text-base"
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="settings-description">Description</Label>
            <Textarea
              id="settings-description"
              value={form.description}
              onChange={(event) => update("description", event.target.value)}
              placeholder="Tell guests what makes your restaurant special."
              rows={3}
              className="text-base"
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="settings-address">Address</Label>
            <Input
              id="settings-address"
              value={form.address}
              onChange={(event) => update("address", event.target.value)}
              placeholder="12 Market Road, Bengaluru"
              className="h-11 text-base"
            />
          </div>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-medium">Menu settings</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="settings-currency">Currency</Label>
            <Select
              value={form.currency}
              onValueChange={(value) => update("currency", value)}
            >
              <SelectTrigger id="settings-currency" className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((currency) => (
                  <SelectItem key={currency} value={currency}>
                    {currency}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-tax">Tax on orders (%)</Label>
            <Input
              id="settings-tax"
              type="number"
              inputMode="decimal"
              min={0}
              max={30}
              value={form.taxPercent}
              onChange={(event) => update("taxPercent", event.target.value)}
              className="h-11 text-base"
            />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-lg border p-3 sm:col-span-2">
            <div>
              <p className="text-sm font-medium">Accept new orders</p>
              <p className="text-xs text-muted-foreground">
                Turn this off to pause ordering while you close or reset the kitchen.
              </p>
            </div>
            <Switch
              checked={form.isActive}
              onCheckedChange={(checked) => update("isActive", checked)}
              aria-label="Accept new orders"
            />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <p className="text-sm font-medium">Takeaway orders</p>
              <p className="text-xs text-muted-foreground">
                Let guests order takeaway from your public menu (no table needed).
              </p>
            </div>
            <Switch
              checked={form.acceptTakeaway}
              onCheckedChange={(checked) => update("acceptTakeaway", checked)}
              aria-label="Accept takeaway orders"
            />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <p className="text-sm font-medium">Delivery orders</p>
              <p className="text-xs text-muted-foreground">
                Let guests order delivery with an address and phone number.
              </p>
            </div>
            <Switch
              checked={form.acceptDelivery}
              onCheckedChange={(checked) => update("acceptDelivery", checked)}
              aria-label="Accept delivery orders"
            />
          </div>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-medium">Menu theme</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick the colours and mood guests see when they open your menu.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {THEMES.map((theme) => {
            const selected = form.theme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => update("theme", theme.id)}
                aria-pressed={selected}
                className={
                  selected
                    ? "rounded-xl border-2 border-brand bg-brand-muted/40 p-3 text-left ring-2 ring-brand/15"
                    : "rounded-xl border bg-background p-3 text-left transition-colors hover:border-brand/40"
                }
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span
                      className="size-4 rounded-full border border-black/10"
                      style={{ backgroundColor: theme.brand }}
                      aria-hidden
                    />
                    <span
                      className="size-4 rounded-full border border-black/10"
                      style={{ backgroundColor: theme.brandMuted }}
                      aria-hidden
                    />
                    <span
                      className="size-4 rounded-full border border-black/10"
                      style={{ backgroundColor: theme.surface }}
                      aria-hidden
                    />
                  </span>
                  {selected && <Check className="size-4 text-brand" aria-hidden />}
                </div>
                <p className="mt-2 text-sm font-medium">{theme.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {theme.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-medium">Photos</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Add your logo and a cover photo from your gallery. The cover appears at
          the top of your menu.
        </p>
        <div className="mt-4 grid gap-5">
          <ImageUploadField
            kind="logo"
            label="Restaurant logo"
            value={form.logoUrl}
            onChange={(url) => update("logoUrl", url)}
            publicId={logoPublicId}
            onPublicIdChange={setLogoPublicId}
            disabled={saving}
          />
          <ImageUploadField
            kind="cover"
            label="Cover photo"
            value={form.coverUrl}
            onChange={(url) => update("coverUrl", url)}
            publicId={coverPublicId}
            onPublicIdChange={setCoverPublicId}
            disabled={saving}
          />
        </div>
      </section>

      {errors.form && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {errors.form}
        </div>
      )}

      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={saving}
          className="h-11 bg-brand px-6 text-brand-foreground hover:bg-brand/90"
        >
          {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {saving ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
