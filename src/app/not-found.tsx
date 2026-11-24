import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center px-4">
          <Logo />
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="max-w-md text-center">
          <p className="text-sm font-medium uppercase tracking-widest text-brand">
            404
          </p>
          <h1 className="mt-2 font-display text-3xl tracking-tight">
            This page isn&apos;t on the menu.
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            The link may be old, or the restaurant may have changed its menu
            address. Try scanning the QR code on your table again.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <Button asChild>
              <Link href="/">Go home</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/r/spice-garden/table/t4">Open the demo menu</Link>
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
