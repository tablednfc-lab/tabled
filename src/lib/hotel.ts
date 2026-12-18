export const BUSINESS_TYPES = ["restaurant", "hotel", "both"] as const;

export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const BUSINESS_TYPE_META: Record<
  BusinessType,
  { label: string; description: string }
> = {
  restaurant: {
    label: "Restaurant only",
    description: "Tables, dine-in, takeaway and delivery ordering.",
  },
  hotel: {
    label: "Hotel only",
    description: "Rooms, guest services and in-room food ordering.",
  },
  both: {
    label: "Restaurant + Hotel",
    description: "Run a restaurant and hotel rooms from one account.",
  },
};

export function isBusinessType(value: string | null): value is BusinessType {
  return value === "restaurant" || value === "hotel" || value === "both";
}

export function businessHasHotel(value: string | null): boolean {
  return value === "hotel" || value === "both";
}

export function businessHasRestaurant(value: string | null): boolean {
  return value === "restaurant" || value === "both";
}

export const ROOM_STATUSES = [
  "available",
  "occupied",
  "cleaning",
  "maintenance",
] as const;

export type RoomStatus = (typeof ROOM_STATUSES)[number];

export const ROOM_STATUS_META: Record<
  RoomStatus,
  { label: string; className: string }
> = {
  available: {
    label: "Available",
    className: "bg-emerald-100 text-emerald-900 border-emerald-200",
  },
  occupied: {
    label: "Occupied",
    className: "bg-blue-100 text-blue-900 border-blue-200",
  },
  cleaning: {
    label: "Cleaning",
    className: "bg-amber-100 text-amber-900 border-amber-200",
  },
  maintenance: {
    label: "Maintenance",
    className: "bg-rose-100 text-rose-900 border-rose-200",
  },
};

export function isRoomStatus(value: string | null): value is RoomStatus {
  return (
    value === "available" ||
    value === "occupied" ||
    value === "cleaning" ||
    value === "maintenance"
  );
}

export function roomStatusLabel(value: string | null): string {
  return isRoomStatus(value) ? ROOM_STATUS_META[value].label : "Available";
}

export const REQUEST_STATUSES = [
  "pending",
  "accepted",
  "in_progress",
  "completed",
  "rejected",
] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const REQUEST_STATUS_META: Record<
  RequestStatus,
  { label: string; className: string }
> = {
  pending: {
    label: "Pending",
    className: "bg-amber-100 text-amber-900 border-amber-200",
  },
  accepted: {
    label: "Accepted",
    className: "bg-sky-100 text-sky-900 border-sky-200",
  },
  in_progress: {
    label: "In progress",
    className: "bg-indigo-100 text-indigo-900 border-indigo-200",
  },
  completed: {
    label: "Completed",
    className: "bg-emerald-100 text-emerald-900 border-emerald-200",
  },
  rejected: {
    label: "Rejected",
    className: "bg-rose-100 text-rose-900 border-rose-200",
  },
};

export function isRequestStatus(value: string | null): value is RequestStatus {
  return (
    value === "pending" ||
    value === "accepted" ||
    value === "in_progress" ||
    value === "completed" ||
    value === "rejected"
  );
}

export function requestStatusLabel(value: string | null): string {
  return isRequestStatus(value) ? REQUEST_STATUS_META[value].label : "Pending";
}

const REQUEST_TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  pending: ["accepted", "in_progress", "rejected"],
  accepted: ["in_progress", "completed", "rejected"],
  in_progress: ["completed", "rejected"],
  completed: [],
  rejected: [],
};

export function canTransitionRequest(
  from: string | null,
  to: RequestStatus,
): boolean {
  if (!isRequestStatus(from)) return false;
  return REQUEST_TRANSITIONS[from].includes(to);
}

export const FOLIO_PAYMENT_METHODS = ["cash", "upi", "card"] as const;

export type FolioPaymentMethod = (typeof FOLIO_PAYMENT_METHODS)[number];

export const FOLIO_PAYMENT_META: Record<
  FolioPaymentMethod,
  { label: string }
> = {
  cash: { label: "Cash" },
  upi: { label: "UPI" },
  card: { label: "Card" },
};

export function isFolioPaymentMethod(
  value: string | null,
): value is FolioPaymentMethod {
  return value === "cash" || value === "upi" || value === "card";
}

const ROOM_TOKEN_ALPHABET =
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * Generates an unguessable room QR token. Uses the platform CSPRNG and rejects
 * bytes that would bias the alphabet. The token carries no room/restaurant id
 * and is safe to expose in a QR URL — the server maps it back to a room.
 */
export function generateRoomToken(length = 32): string {
  const alphabet = ROOM_TOKEN_ALPHABET;
  const max = 256 - (256 % alphabet.length);
  let token = "";
  while (token.length < length) {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= max) continue;
      token += alphabet[byte % alphabet.length];
      if (token.length === length) break;
    }
  }
  return token;
}

export function isRoomToken(value: string | null): boolean {
  return typeof value === "string" && /^[0-9A-Za-z]{20,64}$/.test(value);
}

/** Shown to guests when a room's QR ordering switch is off. */
export const ROOM_ORDERING_DISABLED_MESSAGE =
  "Room ordering is currently unavailable. Please contact hotel staff.";

/** Shape of a hotel service request as returned by the owner requests API. */
export type HotelRequestRow = {
  id: string;
  roomId: string | null;
  roomLabel: string;
  stayId: string | null;
  serviceName: string;
  isPaid: boolean;
  amount: number;
  quantity: number;
  note: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
};
