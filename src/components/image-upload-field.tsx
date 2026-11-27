"use client";

import { useId, useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type UploadKind = "logo" | "cover" | "item";

const MAX_BYTES = 5 * 1024 * 1024;

const COPY: Record<UploadKind, { label: string; hint: string }> = {
  logo: {
    label: "Logo",
    hint: "Square works best. JPG, PNG or WebP up to 5 MB.",
  },
  cover: {
    label: "Cover photo",
    hint: "Wide photo shown at the top of your menu. Up to 5 MB.",
  },
  item: {
    label: "Dish photo",
    hint: "Guests see this next to the dish. Up to 5 MB.",
  },
};

export function ImageUploadField({
  kind,
  value,
  onChange,
  publicId,
  onPublicIdChange,
  itemId,
  label,
  disabled = false,
}: {
  kind: UploadKind;
  value: string;
  onChange: (url: string) => void;
  publicId?: string | null;
  onPublicIdChange?: (publicId: string | null) => void;
  itemId?: string;
  label?: string;
  disabled?: boolean;
}) {
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = COPY[kind];

  async function upload(file: File) {
    setError(null);

    if (file.size > MAX_BYTES) {
      setError("That photo is larger than 5 MB. Choose a smaller image.");
      return;
    }

    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("kind", kind);

      const response = await fetch("/api/uploads", { method: "POST", body });
      const data = (await response.json()) as {
        url?: string;
        publicId?: string;
        error?: string;
      };

      if (!response.ok || !data.url) {
        setError(data.error ?? "We could not upload that photo.");
        return;
      }

      onChange(data.url);
      onPublicIdChange?.(data.publicId ?? null);
      toast.success(`${copy.label} uploaded.`);
    } catch {
      setError("We could not reach the server. Try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove() {
    setError(null);
    setRemoving(true);
    try {
      if (publicId) {
        const response = await fetch("/api/uploads", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ publicId, kind, itemId }),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setError(data?.error ?? "We could not remove that photo.");
          return;
        }
      }
      onChange("");
      onPublicIdChange?.(null);
      toast.success(`${copy.label} removed.`);
    } catch {
      setError("We could not reach the server. Try again.");
    } finally {
      setRemoving(false);
    }
  }

  const previewClass =
    kind === "logo" ? "size-20" : kind === "cover" ? "w-full max-w-sm aspect-[2/1]" : "w-32 aspect-[4/3]";

  return (
    <div className="space-y-2">
      <Label htmlFor={inputId}>{label ?? copy.label}</Label>

      <div className="flex items-start gap-3">
        <div
          className={`${previewClass} shrink-0 overflow-hidden rounded-xl border bg-muted`}
        >
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value}
              alt={`${copy.label} preview`}
              className="size-full object-cover"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <ImagePlus className="size-5" aria-hidden />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || uploading || removing}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Upload className="size-4" aria-hidden />
              )}
              {uploading ? "Uploading…" : value ? "Replace photo" : "Choose from gallery"}
            </Button>
            {value && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                disabled={disabled || uploading || removing}
                onClick={remove}
              >
                {removing ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Trash2 className="size-4" aria-hidden />
                )}
                Remove
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{copy.hint}</p>
        </div>
      </div>

      <input
        ref={fileRef}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif"
        className="sr-only"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />

      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none hover:text-foreground">
          Or paste an image link
        </summary>
        <Input
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            onPublicIdChange?.(null);
          }}
          placeholder="https://…"
          className="mt-2 h-10 text-sm"
          disabled={disabled}
        />
      </details>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
