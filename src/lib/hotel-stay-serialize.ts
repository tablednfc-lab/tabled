import type { hotelStays } from "./db/schema";

export type HotelStayRecord = typeof hotelStays.$inferSelect;

export type HotelStayJson = {
  id: string;
  roomId: string | null;
  roomLabel: string;
  guestName: string | null;
  guestPhone: string | null;
  guestEmail: string | null;
  guestAddress: string | null;
  idProofType: string | null;
  idProofNumber: string | null;
  notes: string | null;
  status: string;
  openedAt: string;
  checkInAt: string;
  expectedCheckOutAt: string | null;
  closedAt: string | null;
  nights: number;
  ratePerNight: number;
  adults: number;
  children: number;
  advanceAmount: number;
  createdAt: string;
};

/**
 * Owner-facing stay shape. Guest contact/ID fields are only ever returned to
 * the authenticated owner APIs and dashboard pages, never to public QR routes.
 */
export function serializeStay(stay: HotelStayRecord): HotelStayJson {
  return {
    id: stay.id,
    roomId: stay.roomId,
    roomLabel: stay.roomLabel,
    guestName: stay.guestName,
    guestPhone: stay.guestPhone,
    guestEmail: stay.guestEmail,
    guestAddress: stay.guestAddress,
    idProofType: stay.idProofType,
    idProofNumber: stay.idProofNumber,
    notes: stay.notes,
    status: stay.status,
    openedAt: stay.openedAt.toISOString(),
    checkInAt: stay.checkInAt.toISOString(),
    expectedCheckOutAt: stay.expectedCheckOutAt
      ? stay.expectedCheckOutAt.toISOString()
      : null,
    closedAt: stay.closedAt ? stay.closedAt.toISOString() : null,
    nights: stay.nights,
    ratePerNight: stay.ratePerNight,
    adults: stay.adults,
    children: stay.children,
    advanceAmount: stay.advanceAmount,
    createdAt: stay.createdAt.toISOString(),
  };
}
