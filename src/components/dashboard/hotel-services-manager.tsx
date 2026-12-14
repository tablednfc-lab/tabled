"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatMoney, parseMoneyToMinor } from "@/lib/money";

export type HotelServiceRow = {
  id: string;
  name: string;
  isPaid: boolean;
  price: number;
  isActive: boolean;
};

export function HotelServicesManager({
  services,
  currency,
}: {
  services: HotelServiceRow[];
  currency: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [isPaid, setIsPaid] = useState(false);
  const [price, setPrice] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function addService(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim().length < 1) {
      setError("Name the service.");
      return;
    }
    let priceMinor: number | undefined;
    if (isPaid) {
      const parsed = parseMoneyToMinor(price);
      if (parsed === null) {
        setError("Enter a valid price.");
        return;
      }
      priceMinor = parsed;
    }
    setAdding(true);
    setError(null);
    try {
      const response = await fetch("/api/hotel/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          isPaid,
          price: priceMinor ?? 0,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "We could not add the service.");
        return;
      }
      toast.success("Service added.");
      setName("");
      setPrice("");
      setIsPaid(false);
      router.refresh();
    } catch {
      setError("We could not reach the server. Try again.");
    } finally {
      setAdding(false);
    }
  }

  async function togglePaid(service: HotelServiceRow, paid: boolean) {
    setBusyId(service.id);
    try {
      const response = await fetch(`/api/hotel/services/${service.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPaid: paid, price: paid ? service.price : 0 }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not update the service.");
        return;
      }
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(service: HotelServiceRow) {
    setBusyId(service.id);
    try {
      const response = await fetch(`/api/hotel/services/${service.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not remove the service.");
        return;
      }
      toast.success("Service removed.");
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
          Guest services
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The services guests can request from their room QR code. Mark a service
          paid to add its price to the room bill.
        </p>
      </div>

      <form
        onSubmit={addService}
        className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[1fr_auto_auto] sm:items-end"
      >
        <div className="space-y-2">
          <Label htmlFor="service-name">Service name</Label>
          <Input
            id="service-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Extra towels"
            className="h-11 text-base"
            aria-invalid={Boolean(error)}
          />
        </div>
        <div className="flex items-center gap-2 pb-2">
          <Switch
            id="service-paid"
            checked={isPaid}
            onCheckedChange={setIsPaid}
            aria-label="Paid service"
          />
          <Label htmlFor="service-paid" className="cursor-pointer text-sm">
            Paid
          </Label>
        </div>
        {isPaid ? (
          <div className="space-y-2">
            <Label htmlFor="service-price">Price</Label>
            <Input
              id="service-price"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              placeholder="0.00"
              inputMode="decimal"
              className="h-11 text-base"
            />
          </div>
        ) : (
          <div className="hidden sm:block" />
        )}
        <Button
          type="submit"
          disabled={adding}
          className="h-11 bg-brand text-brand-foreground hover:bg-brand/90 sm:col-start-2"
        >
          {adding ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Plus className="size-4" aria-hidden />
          )}
          {adding ? "Adding…" : "Add service"}
        </Button>
        {error && (
          <p className="text-sm text-destructive sm:col-span-full">{error}</p>
        )}
      </form>

      {services.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
          <Sparkles className="mx-auto size-6 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium">No services yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Add services like towels, water or laundry so guests can request them.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <ul className="divide-y">
            {services.map((service) => (
              <li
                key={service.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{service.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {service.isPaid
                      ? `${formatMoney(service.price, currency)} · paid`
                      : "Free"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <Switch
                      checked={service.isPaid}
                      disabled={busyId === service.id}
                      onCheckedChange={(paid) => togglePaid(service, paid)}
                      aria-label={`Toggle paid for ${service.name}`}
                    />
                    <span className="hidden text-xs text-muted-foreground sm:inline">
                      Paid
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => remove(service)}
                    disabled={busyId === service.id}
                    aria-label={`Remove ${service.name}`}
                  >
                    {busyId === service.id ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Trash2 className="size-4" aria-hidden />
                    )}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}