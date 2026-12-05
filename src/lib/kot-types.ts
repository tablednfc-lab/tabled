export type PaperWidth = "58" | "80";
export type PrinterConnection = "browser" | "network" | "usb" | "bluetooth";

export type KotItem = {
  name: string;
  quantity: number;
  note: string | null;
};

export type KotSnapshot = {
  kind: "kot" | "test";
  kotType: "new" | "additional" | "reprint" | "test";
  restaurantName: string;
  restaurantAddress: string | null;
  restaurantPhone: string | null;
  orderId: string;
  orderShort: string;
  tableLabel: string;
  orderType: string;
  customerName: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
  note: string | null;
  createdAt: string;
  items: KotItem[];
  paperWidth: PaperWidth;
};

export type BillItem = {
  name: string;
  quantity: number;
  unitPrice: number;
  amount: number;
};

/** Final customer bill. Separate from KOT jobs; printed on demand. */
export type BillSnapshot = {
  kind: "bill";
  kotType: "bill";
  restaurantName: string;
  restaurantAddress: string | null;
  restaurantPhone: string | null;
  orderId: string;
  orderShort: string;
  tableLabel: string;
  orderType: string;
  customerName: string | null;
  note: string | null;
  createdAt: string;
  paidAt: string | null;
  paymentLabel: string | null;
  items: BillItem[];
  itemCount: number;
  subtotal: number;
  taxPercent: number;
  tax: number;
  total: number;
  currency: string;
  paperWidth: PaperWidth;
};

export type PrintSnapshot = KotSnapshot | BillSnapshot;
