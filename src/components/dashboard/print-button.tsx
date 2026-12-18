"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton({
  label = "Print all QR codes",
}: {
  label?: string;
}) {
  return (
    <Button
      onClick={() => window.print()}
      className="bg-brand text-brand-foreground hover:bg-brand/90"
    >
      <Printer className="size-4" aria-hidden />
      {label}
    </Button>
  );
}
