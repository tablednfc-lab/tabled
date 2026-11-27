"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Flame,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatMoney, parseMoneyToMinor } from "@/lib/money";
import { cn } from "@/lib/utils";
import { ImageUploadField } from "@/components/image-upload-field";

export type ManagerItem = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  imagePublicId: string | null;
  isVeg: boolean;
  isSpicy: boolean;
  isAvailable: boolean;
};

export type ManagerCategory = {
  id: string;
  name: string;
  items: ManagerItem[];
};

type CategoryDraft = { id?: string; name: string };
type DeleteTarget =
  | { type: "category"; id: string; name: string; itemCount: number }
  | { type: "item"; id: string; name: string };

export function MenuManager({
  currency,
  initialCategories,
}: {
  currency: string;
  initialCategories: ManagerCategory[];
}) {
  const [categories, setCategories] = useState(initialCategories);
  const [search, setSearch] = useState("");
  const [categoryDraft, setCategoryDraft] = useState<CategoryDraft | null>(null);
  const [itemDraft, setItemDraft] = useState<{ item?: ManagerItem } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return categories;
    return categories
      .map((category) => ({
        ...category,
        items: category.items.filter(
          (item) =>
            item.name.toLowerCase().includes(query) ||
            item.description?.toLowerCase().includes(query),
        ),
      }))
      .filter((category) => category.items.length > 0);
  }, [categories, search]);

  const totalItems = categories.reduce(
    (sum, category) => sum + category.items.length,
    0,
  );

  function upsertItem(item: ManagerItem) {
    setCategories((current) =>
      current.map((category) => {
        const without = category.items.filter((entry) => entry.id !== item.id);
        if (category.id === item.categoryId) {
          return { ...category, items: [...without, item] };
        }
        return { ...category, items: without };
      }),
    );
  }

  async function toggleAvailability(item: ManagerItem) {
    setBusyItemId(item.id);
    try {
      const response = await fetch(`/api/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      const data = (await response.json()) as {
        item?: ManagerItem;
        error?: string;
      };
      if (!response.ok || !data.item) {
        toast.error(data.error ?? "We could not update the dish.");
        return;
      }
      upsertItem(data.item);
      toast.success(
        data.item.isAvailable ? "Dish is back on the menu." : "Dish marked sold out.",
      );
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusyItemId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const endpoint =
      deleteTarget.type === "category"
        ? `/api/categories/${deleteTarget.id}`
        : `/api/menu-items/${deleteTarget.id}`;
    try {
      const response = await fetch(endpoint, { method: "DELETE" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not delete it.");
        setDeleting(false);
        return;
      }
      if (deleteTarget.type === "category") {
        setCategories((current) =>
          current.filter((category) => category.id !== deleteTarget.id),
        );
      } else {
        setCategories((current) =>
          current.map((category) => ({
            ...category,
            items: category.items.filter((item) => item.id !== deleteTarget.id),
          })),
        );
      }
      toast.success(
        deleteTarget.type === "category" ? "Category deleted." : "Dish removed.",
      );
      setDeleteTarget(null);
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">Menu</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {totalItems} {totalItems === 1 ? "dish" : "dishes"} across{" "}
            {categories.length} {categories.length === 1 ? "category" : "categories"}.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => setCategoryDraft({ name: "" })}
            className="flex-1 sm:flex-none"
          >
            <Plus className="size-4" aria-hidden /> Category
          </Button>
          <Button
            onClick={() => setItemDraft({})}
            disabled={categories.length === 0}
            className="flex-1 bg-brand text-brand-foreground hover:bg-brand/90 sm:flex-none"
          >
            <Plus className="size-4" aria-hidden /> Add dish
          </Button>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search dishes"
          aria-label="Search dishes"
          className="h-10 pl-9"
        />
      </div>

      {categories.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
          <p className="font-medium">Your menu is empty</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Start with a category like Starters or Mains, then add your dishes.
          </p>
          <Button
            onClick={() => setCategoryDraft({ name: "" })}
            className="mt-5 bg-brand text-brand-foreground hover:bg-brand/90"
          >
            <Plus className="size-4" aria-hidden /> Add your first category
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center text-sm text-muted-foreground">
          No dishes match “{search}”.
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((category) => (
            <section
              key={category.id}
              className="overflow-hidden rounded-2xl border bg-card"
            >
              <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-medium">{category.name}</h2>
                  <Badge variant="secondary" className="text-xs font-normal">
                    {category.items.length}
                  </Badge>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Actions for ${category.name}`}
                    >
                      <MoreHorizontal className="size-4" aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onSelect={() =>
                        setCategoryDraft({ id: category.id, name: category.name })
                      }
                    >
                      <Pencil className="size-4" /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() =>
                        setDeleteTarget({
                          type: "category",
                          id: category.id,
                          name: category.name,
                          itemCount: category.items.length,
                        })
                      }
                    >
                      <Trash2 className="size-4" /> Delete category
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {category.items.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No dishes yet.{" "}
                  <button
                    type="button"
                    onClick={() =>
                      setItemDraft({ item: undefined })
                    }
                    className="font-medium text-brand underline-offset-4 hover:underline"
                  >
                    Add the first one
                  </button>
                </div>
              ) : (
                <ul className="divide-y">
                  {category.items.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                      <span
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded-[3px] border",
                          item.isVeg ? "border-emerald-600" : "border-rose-600",
                        )}
                        aria-label={item.isVeg ? "Vegetarian" : "Non-vegetarian"}
                      >
                        <span
                          className={cn(
                            "size-2 rounded-full",
                            item.isVeg ? "bg-emerald-600" : "bg-rose-600",
                          )}
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                          {item.name}
                          {item.isSpicy && (
                            <Flame
                              className="size-3.5 text-brand"
                              aria-label="Spicy"
                            />
                          )}
                        </p>
                        {item.description && (
                          <p className="truncate text-xs text-muted-foreground">
                            {item.description}
                          </p>
                        )}
                      </div>
                      <span className="hidden text-sm tabular-nums sm:block">
                        {formatMoney(item.price, currency)}
                      </span>
                      <div className="flex items-center gap-2">
                        {busyItemId === item.id ? (
                          <Loader2
                            className="size-4 animate-spin text-muted-foreground"
                            aria-hidden
                          />
                        ) : (
                          <Switch
                            checked={item.isAvailable}
                            onCheckedChange={() => toggleAvailability(item)}
                            aria-label={`${item.name} availability`}
                          />
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Actions for ${item.name}`}
                            >
                              <MoreHorizontal className="size-4" aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onSelect={() => setItemDraft({ item })}
                            >
                              <Pencil className="size-4" /> Edit dish
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() =>
                                setDeleteTarget({
                                  type: "item",
                                  id: item.id,
                                  name: item.name,
                                })
                              }
                            >
                              <Trash2 className="size-4" /> Remove
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}

      <CategoryDialog
        draft={categoryDraft}
        onClose={() => setCategoryDraft(null)}
        onSaved={(category) => {
          setCategories((current) => {
            const existing = current.find((entry) => entry.id === category.id);
            if (existing) {
              return current.map((entry) =>
                entry.id === category.id ? { ...entry, name: category.name } : entry,
              );
            }
            return [...current, { id: category.id, name: category.name, items: [] }];
          });
        }}
      />

      <ItemDialog
        draft={itemDraft}
        categories={categories}
        currency={currency}
        onClose={() => setItemDraft(null)}
        onSaved={(item) => {
          upsertItem(item);
          setItemDraft(null);
        }}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteTarget?.type === "category"
                ? `Delete “${deleteTarget.name}”?`
                : `Remove “${deleteTarget?.name}”?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.type === "category"
                ? `This also deletes the ${deleteTarget.itemCount} ${
                    deleteTarget.itemCount === 1 ? "dish" : "dishes"
                  } inside it. Past orders keep their record. This cannot be undone.`
                : "It will disappear from your menu. Past orders keep their record."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                confirmDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deleting && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CategoryDialog({
  draft,
  onClose,
  onSaved,
}: {
  draft: CategoryDraft | null;
  onClose: () => void;
  onSaved: (category: { id: string; name: string }) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(draft?.id);

  useEffect(() => {
    if (draft) {
      setName(draft.name);
      setError(null);
    }
  }, [draft]);

  function handleOpenChange(open: boolean) {
    if (!open) {
      setName("");
      setError(null);
      onClose();
    }
  }

  async function save() {
    if (name.trim().length < 1) {
      setError("Give the category a name.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(
        isEdit ? `/api/categories/${draft?.id}` : "/api/categories",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim() }),
        },
      );
      const data = (await response.json()) as {
        category?: { id: string; name: string };
        error?: string;
      };
      if (!response.ok || !data.category) {
        setError(data.error ?? "We could not save the category.");
        setSaving(false);
        return;
      }
      toast.success(isEdit ? "Category renamed." : "Category added.");
      onSaved(data.category);
      setName("");
      onClose();
    } catch {
      setError("We could not reach the server. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(draft)} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Rename category" : "New category"}</DialogTitle>
          <DialogDescription>
            Categories group dishes on your menu, like Starters or Desserts.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="category-name">Category name</Label>
          <Input
            id="category-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Starters"
            className="h-11 text-base"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                save();
              }
            }}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={saving}
            className="bg-brand text-brand-foreground hover:bg-brand/90"
          >
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {saving ? "Saving…" : isEdit ? "Save name" : "Add category"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ItemDialog({
  draft,
  categories,
  currency,
  onClose,
  onSaved,
}: {
  draft: { item?: ManagerItem } | null;
  categories: ManagerCategory[];
  currency: string;
  onClose: () => void;
  onSaved: (item: ManagerItem) => void;
}) {
  const editing = draft?.item;
  const [categoryId, setCategoryId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imagePublicId, setImagePublicId] = useState<string | null>(null);
  const [isVeg, setIsVeg] = useState(true);
  const [isSpicy, setIsSpicy] = useState(false);
  const [isAvailable, setIsAvailable] = useState(true);
  const [errors, setErrors] = useState<{ name?: string; price?: string; form?: string }>(
    {},
  );
  const [saving, setSaving] = useState(false);

  function reset() {
    setCategoryId("");
    setName("");
    setDescription("");
    setPrice("");
    setImageUrl("");
    setImagePublicId(null);
    setIsVeg(true);
    setIsSpicy(false);
    setIsAvailable(true);
    setErrors({});
  }

  useEffect(() => {
    if (!draft) return;
    const item = draft.item;
    if (item) {
      setCategoryId(item.categoryId);
      setName(item.name);
      setDescription(item.description ?? "");
      setPrice((item.price / 100).toString());
      setImageUrl(item.imageUrl ?? "");
      setImagePublicId(item.imagePublicId ?? null);
      setIsVeg(item.isVeg);
      setIsSpicy(item.isSpicy);
      setIsAvailable(item.isAvailable);
    } else {
      setCategoryId(categories[0]?.id ?? "");
    }
    setErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  function handleOpenChange(open: boolean) {
    if (!open) {
      reset();
      onClose();
    }
  }

  async function save() {
    const nextErrors: { name?: string; price?: string; form?: string } = {};
    if (name.trim().length < 1) nextErrors.name = "Give the dish a name.";
    const minor = parseMoneyToMinor(price);
    if (minor === null) nextErrors.price = "Enter a price, for example 250.";
    if (!categoryId) nextErrors.form = "Choose a category.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const response = await fetch(
        editing ? `/api/menu-items/${editing.id}` : "/api/menu-items",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            categoryId,
            name: name.trim(),
            description: description.trim() || null,
            price: minor,
            imageUrl: imageUrl.trim() || null,
            imagePublicId: imagePublicId || null,
            isVeg,
            isSpicy,
            isAvailable,
          }),
        },
      );
      const data = (await response.json()) as {
        item?: ManagerItem;
        error?: string;
      };
      if (!response.ok || !data.item) {
        setErrors({ form: data.error ?? "We could not save the dish." });
        setSaving(false);
        return;
      }
      toast.success(editing ? "Dish saved." : "Dish added to your menu.");
      onSaved(data.item);
      reset();
    } catch {
      setErrors({ form: "We could not reach the server. Try again." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={Boolean(draft)}
      onOpenChange={handleOpenChange}
    >
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit dish" : "Add a dish"}</DialogTitle>
          <DialogDescription>
            Guests see this on the menu at your tables.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="item-name">Dish name</Label>
            <Input
              id="item-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Paneer Tikka"
              className="h-11 text-base"
              aria-invalid={Boolean(errors.name)}
            />
            {errors.name && <p className="text-sm text-destructive">{errors.name}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="item-description">Description (optional)</Label>
            <Textarea
              id="item-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Charred cottage cheese with mint chutney"
              rows={2}
              className="text-base"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="item-category">Category</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger id="item-category" className="h-11 w-full">
                  <SelectValue placeholder="Choose a category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="item-price">Price ({currency})</Label>
              <Input
                id="item-price"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder="250"
                className="h-11 text-base"
                aria-invalid={Boolean(errors.price)}
              />
              {errors.price && (
                <p className="text-sm text-destructive">{errors.price}</p>
              )}
            </div>
          </div>

          <ImageUploadField
            kind="item"
            value={imageUrl}
            onChange={setImageUrl}
            publicId={imagePublicId}
            onPublicIdChange={setImagePublicId}
            itemId={editing?.id}
          />

          <div className="grid gap-3 rounded-xl border p-3 sm:grid-cols-3">
            <label className="flex items-center justify-between gap-2 text-sm">
              Vegetarian
              <Switch checked={isVeg} onCheckedChange={setIsVeg} aria-label="Vegetarian" />
            </label>
            <label className="flex items-center justify-between gap-2 text-sm">
              Spicy
              <Switch checked={isSpicy} onCheckedChange={setIsSpicy} aria-label="Spicy" />
            </label>
            <label className="flex items-center justify-between gap-2 text-sm">
              Available
              <Switch
                checked={isAvailable}
                onCheckedChange={setIsAvailable}
                aria-label="Available"
              />
            </label>
          </div>

          {errors.form && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {errors.form}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={saving}
            className="bg-brand text-brand-foreground hover:bg-brand/90"
          >
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {saving ? "Saving…" : editing ? "Save dish" : "Add dish"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
