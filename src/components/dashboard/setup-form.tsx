"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { slugify } from "@/lib/slug";

const CURRENCIES = [
  { value: "INR", label: "Indian rupee (₹)" },
  { value: "USD", label: "US dollar ($)" },
  { value: "EUR", label: "Euro (€)" },
  { value: "GBP", label: "British pound (£)" },
  { value: "AED", label: "UAE dirham (AED)" },
  { value: "SGD", label: "Singapore dollar (S$)" },
];

export function SetupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [tagline, setTagline] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [taxPercent, setTaxPercent] = useState("5");
  const [errors, setErrors] = useState<{ name?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  const effectiveSlug = slugEdited ? slugify(slug) : slugify(name);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim().length < 2) {
      setErrors({ name: "Enter your restaurant's name." });
      document.getElementById("restaurant-name")?.focus();
      return;
    }

    const tax = Number.parseFloat(taxPercent);
    setErrors({});
    setSubmitting(true);
    try {
      const response = await fetch("/api/restaurants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: effectiveSlug || undefined,
          tagline: tagline.trim() || null,
          address: address.trim() || null,
          phone: phone.trim() || null,
          currency,
          taxPercent: Number.isFinite(tax)
            ? Math.min(Math.max(Math.round(tax), 0), 30)
            : 0,
        }),
      });
      const data = (await response.json()) as {
        restaurant?: { slug: string };
        error?: string;
      };
      if (!response.ok || !data.restaurant) {
        setErrors({ form: data.error ?? "We could not set up your restaurant." });
        setSubmitting(false);
        return;
      }
      toast.success("Restaurant created. Add your first dishes next.");
      router.push("/dashboard/menu");
      router.refresh();
    } catch {
      setErrors({ form: "We could not reach the server. Please try again." });
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <div className="space-y-2">
        <Label htmlFor="restaurant-name">Restaurant name</Label>
        <Input
          id="restaurant-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Spice Garden"
          className="h-11 text-base"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "restaurant-name-error" : undefined}
        />
        {errors.name && (
          <p id="restaurant-name-error" className="text-sm text-destructive">
            {errors.name}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="restaurant-slug">Menu link</Label>
        <div className="flex items-center overflow-hidden rounded-md border bg-background focus-within:ring-[3px] focus-within:ring-ring/50">
          <span className="shrink-0 border-r bg-muted px-3 py-2.5 text-sm text-muted-foreground">
            /r/
          </span>
          <input
            id="restaurant-slug"
            value={effectiveSlug}
            onChange={(event) => {
              setSlugEdited(true);
              setSlug(event.target.value);
            }}
            placeholder="spice-garden"
            className="h-11 w-full bg-transparent px-3 text-base outline-none"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Guests open this address, or scan a table QR code. You can change it later.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="restaurant-tagline">Tagline (optional)</Label>
        <Input
          id="restaurant-tagline"
          value={tagline}
          onChange={(event) => setTagline(event.target.value)}
          placeholder="North Indian comfort food, made fresh daily"
          className="h-11 text-base"
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="restaurant-address">Address (optional)</Label>
          <Input
            id="restaurant-address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="12 Market Road, Bengaluru"
            className="h-11 text-base"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="restaurant-phone">Phone (optional)</Label>
          <Input
            id="restaurant-phone"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="+91 98765 43210"
            className="h-11 text-base"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="restaurant-currency">Currency</Label>
          <Select value={currency} onValueChange={setCurrency}>
            <SelectTrigger id="restaurant-currency" className="h-11 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CURRENCIES.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="restaurant-tax">Tax on orders (%)</Label>
          <Input
            id="restaurant-tax"
            type="number"
            inputMode="decimal"
            min={0}
            max={30}
            step={1}
            value={taxPercent}
            onChange={(event) => setTaxPercent(event.target.value)}
            className="h-11 text-base"
          />
        </div>
      </div>

      {errors.form && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {errors.form}
        </div>
      )}

      <Button
        type="submit"
        disabled={submitting}
        className="h-11 w-full bg-brand text-brand-foreground hover:bg-brand/90"
      >
        {submitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {submitting ? "Setting up…" : "Create restaurant"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        We&apos;ll add four sample tables and three menu categories to get you started.
      </p>
    </form>
  );
}
