"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, MoreHorizontal, Pause, Play, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type SubscriptionAction =
  | "mark-paid"
  | "activate"
  | "trial"
  | "past-due"
  | "cancel";

const LABELS: Record<SubscriptionAction, string> = {
  "mark-paid": "Record ₹499 payment (1 month)",
  activate: "Activate subscription",
  trial: "Reset 14-day trial",
  "past-due": "Mark as past due",
  cancel: "Cancel subscription",
};

export function SubscriptionActions({
  subscriptionId,
  restaurantName,
  status,
}: {
  subscriptionId: string;
  restaurantName: string;
  status: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<SubscriptionAction | null>(null);

  async function run(action: SubscriptionAction) {
    setBusy(action);
    try {
      const response = await fetch(`/api/admin/subscriptions/${subscriptionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not update the subscription.");
        return;
      }
      toast.success(`${restaurantName}: ${LABELS[action].toLowerCase()}.`);
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const actions: SubscriptionAction[] =
    status === "active"
      ? ["mark-paid", "past-due", "cancel"]
      : status === "cancelled"
        ? ["activate", "trial"]
        : ["mark-paid", "activate", "cancel"];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-800 hover:text-white"
          aria-label={`Manage subscription for ${restaurantName}`}
          disabled={busy !== null}
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <MoreHorizontal className="size-4" aria-hidden />
          )}
          Manage
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Subscription</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {actions.map((action) => (
          <DropdownMenuItem
            key={action}
            onSelect={() => run(action)}
            variant={action === "cancel" ? "destructive" : undefined}
          >
            {action === "mark-paid" || action === "activate" ? (
              <Check className="size-3.5" aria-hidden />
            ) : action === "trial" ? (
              <Play className="size-3.5" aria-hidden />
            ) : action === "past-due" ? (
              <Pause className="size-3.5" aria-hidden />
            ) : (
              <X className="size-3.5" aria-hidden />
            )}
            {LABELS[action]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
