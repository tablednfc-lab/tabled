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
