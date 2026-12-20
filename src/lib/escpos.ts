import type { BillSnapshot, KotSnapshot, PrintSnapshot } from "./kot-types";
import { formatBillDateTime } from "./bill-datetime";

/**
 * Minimal ESC/POS command builder for Bluetooth Classic thermal printers.
 *
 * The web app renders the ticket into ESC/POS bytes and hands the base64 string
 * to the Android shell, which just writes those bytes to the paired printer's
 * RFCOMM socket. Keeping the formatting here means Browser, Network and USB
 * printing are untouched and the byte output can be tested without hardware.
 */

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

const REPLACEMENTS: Record<string, string> = {
  "₹": "Rs.",
  "—": "-",
  "–": "-",
  "’": "'",
  "‘": "'",
  "“": '"',
  "”": '"',
  "×": "x",
  "·": ".",
  "•": "-",
};

function sanitize(value: string): string {
  return value.replace(/[₹—–’‘“”×·•]/g, (char) => REPLACEMENTS[char] ?? char);
}

/** ESC/POS printers on the cheap end only reliably accept single-byte ASCII. */
function toAscii(value: string): number[] {
  const bytes: number[] = [];
  for (const char of sanitize(value)) {
    const code = char.codePointAt(0) ?? 63;
    bytes.push(code >= 32 && code <= 126 ? code : 63);
  }
  return bytes;
}

function wrapText(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      if (word.length > width) {
        if (line) {
          lines.push(line);
          line = "";
        }
        let rest = word;
        while (rest.length > width) {
          lines.push(rest.slice(0, width));
          rest = rest.slice(width);
        }
        line = rest;
        continue;
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= width) line += ` ${word}`;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

class EscPosBuilder {
  readonly bytes: number[] = [];

  raw(...values: number[]) {
    this.bytes.push(...values);
    return this;
  }

  init() {
    return this.raw(ESC, 0x40);
  }

  align(position: "left" | "center" | "right") {
    const value = position === "center" ? 1 : position === "right" ? 2 : 0;
    return this.raw(ESC, 0x61, value);
  }

  bold(on: boolean) {
    return this.raw(ESC, 0x45, on ? 1 : 0);
  }

  doubleSize(on: boolean) {
    return this.raw(GS, 0x21, on ? 0x11 : 0x00);
  }

  text(value: string) {
    this.bytes.push(...toAscii(value));
    return this;
  }

  line(value = "") {
    this.text(value);
    return this.raw(LF);
  }

  dashed(width: number) {
    return this.line("-".repeat(width));
  }

  row(left: string, right: string, width: number) {
    const cleanLeft = sanitize(left);
    const cleanRight = sanitize(right);
    const space = Math.max(1, width - cleanLeft.length - cleanRight.length);
    return this.line(`${cleanLeft}${" ".repeat(space)}${cleanRight}`);
  }

  item(quantity: number, name: string, note: string | null, width: number) {
    const prefix = `${quantity}x `;
    const bodyWidth = Math.max(8, width - prefix.length);
    const wrapped = wrapText(name, bodyWidth);
    this.line(`${prefix}${wrapped[0] ?? ""}`);
    for (const extra of wrapped.slice(1)) {
      this.line(`${" ".repeat(prefix.length)}${extra}`);
    }
    if (note) {
      for (const noteLine of wrapText(note, Math.max(8, width - 2))) {
        this.line(`  ${noteLine}`);
      }
    }
    return this;
  }

  feed(lines: number) {
    return this.raw(ESC, 0x64, lines);
  }

  cut() {
    return this.raw(GS, 0x56, 0x42, 0x00);
  }
}

function ticketTitle(snapshot: KotSnapshot) {
  if (snapshot.kind === "test") return "TEST PRINT";
  if (snapshot.kotType === "additional") return "ADDITIONAL KOT";
  if (snapshot.kotType === "reprint") return "KOT - REPRINT";
  return "KITCHEN ORDER TICKET";
}

function dateLabel(iso: string) {
  return formatBillDateTime(iso);
}

export function buildEscPos(snapshot: PrintSnapshot): Uint8Array {
  return snapshot.kind === "bill"
    ? buildBillEscPos(snapshot)
    : buildKotEscPos(snapshot);
}

function buildKotEscPos(snapshot: KotSnapshot): Uint8Array {
  const width = snapshot.paperWidth === "58" ? 32 : 48;
  const b = new EscPosBuilder();

  b.init();
  b.align("center");
  b.bold(true).doubleSize(true).line(snapshot.restaurantName);
  b.doubleSize(false).bold(false);
  if (snapshot.restaurantPhone) b.line(snapshot.restaurantPhone);
  b.line();
  b.bold(true).line(ticketTitle(snapshot));
  b.bold(false);
  b.line();

  b.align("left");
  b.row("Order", `#${snapshot.orderShort}`, width);
  b.row("Table", snapshot.tableLabel, width);
  b.row("Type", snapshot.orderType, width);
  if (snapshot.customerName) b.row("Guest", snapshot.customerName, width);
  if (snapshot.customerPhone) b.row("Phone", snapshot.customerPhone, width);
  if (snapshot.deliveryAddress) {
    for (const addressLine of wrapText(snapshot.deliveryAddress, width)) {
      b.line(addressLine);
    }
  }
  b.line(`${dateLabel(snapshot.createdAt)}  ${snapshot.paperWidth}mm`);
  b.dashed(width);

  if (snapshot.kotType === "additional") {
    b.bold(true).line(`ADDITIONAL ITEMS - order #${snapshot.orderShort}`);
    b.bold(false);
    b.line();
  }

  for (const item of snapshot.items) {
    b.item(item.quantity, item.name, item.note, width);
  }

  if (snapshot.note) {
    b.line();
    b.bold(true).line("Note:");
    b.bold(false);
    for (const noteLine of wrapText(snapshot.note, Math.max(8, width - 2))) {
      b.line(`  ${noteLine}`);
    }
  }

  b.dashed(width);
  b.align("center").line(`${snapshot.restaurantName} - KOT`);
  b.align("left");
  b.feed(3).cut();

  return new Uint8Array(b.bytes);
}

/** Base64 the ESC/POS payload for the Android `bluetoothPrint` bridge call. */
export function escPosBase64(snapshot: PrintSnapshot): string {
  const bytes = buildEscPos(snapshot);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function money(minorUnits: number) {
  return `Rs. ${(minorUnits / 100).toFixed(2)}`;
}

/** Final customer bill: itemised lines, subtotal, tax and total. */
function buildBillEscPos(bill: BillSnapshot): Uint8Array {
  const width = bill.paperWidth === "58" ? 32 : 48;
  const b = new EscPosBuilder();

  b.init();
  b.align("center");
  b.bold(true).doubleSize(true).line(bill.restaurantName);
  b.doubleSize(false).bold(false);
  if (bill.restaurantAddress) {
    for (const addressLine of wrapText(bill.restaurantAddress, width)) {
      b.line(addressLine);
    }
  }
  if (bill.restaurantPhone) b.line(bill.restaurantPhone);
  b.line();
  b.bold(true).line("CUSTOMER BILL");
  b.bold(false);
  b.line();

  b.align("left");
  b.row("Bill", `#${bill.orderShort}`, width);
  b.row("Table", bill.tableLabel, width);
  b.row("Type", bill.orderType, width);
  if (bill.customerName) b.row("Guest", bill.customerName, width);
  b.line(dateLabel(bill.createdAt));
  b.dashed(width);

  for (const item of bill.items) {
    b.item(item.quantity, item.name, null, width);
    b.row(
      `  ${item.quantity} x ${money(item.unitPrice)}`,
      money(item.amount),
      width,
    );
  }

  b.dashed(width);
  b.row(`Subtotal (${bill.itemCount} items)`, money(bill.subtotal), width);
  if (bill.taxPercent > 0) {
    b.row(`Tax (${bill.taxPercent}%)`, money(bill.tax), width);
  }
  // Keep TOTAL on one line within the printable width: normal font (never
  // double-size, which halves the usable columns and forces the amount to
  // wrap on 58mm paper), label left, complete amount right-aligned.
  b.bold(true).row("TOTAL", money(bill.total), width);
  b.bold(false);
  b.dashed(width);
  b.row("Payment", bill.paymentLabel ?? "Not marked paid", width);
  if (bill.paidAt) b.line(`Paid ${dateLabel(bill.paidAt)}`);

  if (bill.note) {
    b.line();
    b.bold(true).line("Note:");
    b.bold(false);
    for (const noteLine of wrapText(bill.note, Math.max(8, width - 2))) {
      b.line(`  ${noteLine}`);
    }
  }

  b.line();
  b.align("center").line(`Thank you for dining with ${bill.restaurantName}.`);
  b.align("left");
  b.feed(3).cut();

  return new Uint8Array(b.bytes);
}
