import type { KotSnapshot } from "./kot-types";

function esc(value: string | null | undefined) {
  if (!value) return "";
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function title(snapshot: KotSnapshot) {
  if (snapshot.kind === "test") return "TEST PRINT";
  if (snapshot.kotType === "additional") return "ADDITIONAL KOT";
  if (snapshot.kotType === "reprint") return "KOT · REPRINT";
  return "KITCHEN ORDER TICKET";
}

/**
 * Builds a standalone HTML document for a KOT so the browser print station can
 * send it to any printer installed on the machine (including thermal printers
 * set up as a Windows printer).
 */
export function renderKotHtml(snapshot: KotSnapshot) {
  const width = snapshot.paperWidth === "58" ? "58mm" : "80mm";
  const when = new Date(snapshot.createdAt);
  const dateLabel = Number.isNaN(when.getTime())
    ? ""
    : when.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });

  const items = snapshot.items
    .map(
      (item) => `
        <tr>
          <td class="qty">${item.quantity}×</td>
          <td class="name">${esc(item.name)}${
            item.note ? `<div class="line-note">${esc(item.note)}</div>` : ""
          }</td>
        </tr>`,
    )
    .join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>KOT ${esc(snapshot.orderShort)}</title>
<style>
  @page { size: ${width} auto; margin: 3mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "Courier New", ui-monospace, monospace;
    font-size: 12px;
    color: #000;
    width: ${width};
  }
  .center { text-align: center; }
  .brand { font-size: 16px; font-weight: 700; text-transform: uppercase; }
  .title {
    margin: 6px 0;
    border: 2px solid #000;
    padding: 3px;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 1px;
  }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  .muted { font-size: 11px; }
  hr { border: none; border-top: 1px dashed #000; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { vertical-align: top; padding: 2px 0; font-size: 13px; }
  td.qty { width: 30px; font-weight: 700; }
  .line-note { font-size: 10px; }
  .type { font-weight: 700; text-transform: uppercase; }
  .note { margin-top: 6px; border: 1px solid #000; padding: 4px; font-size: 11px; }
  .addl { font-weight: 700; font-size: 12px; }
  .footer { margin-top: 8px; text-align: center; font-size: 10px; }
</style>
</head>
<body>
  <div class="center">
    <div class="brand">${esc(snapshot.restaurantName)}</div>
    ${snapshot.restaurantPhone ? `<div class="muted">${esc(snapshot.restaurantPhone)}</div>` : ""}
  </div>
  <div class="center title">${title(snapshot)}</div>
  <div class="row"><span>Order</span><strong>#${esc(snapshot.orderShort)}</strong></div>
  <div class="row"><span>Table</span><strong>${esc(snapshot.tableLabel)}</strong></div>
  <div class="row"><span>Type</span><span class="type">${esc(snapshot.orderType)}</span></div>
  ${snapshot.customerName ? `<div class="row"><span>Guest</span><span>${esc(snapshot.customerName)}</span></div>` : ""}
  ${snapshot.customerPhone ? `<div class="row"><span>Phone</span><span>${esc(snapshot.customerPhone)}</span></div>` : ""}
  ${snapshot.deliveryAddress ? `<div class="row"><span>Address</span><span>${esc(snapshot.deliveryAddress)}</span></div>` : ""}
  <div class="row muted"><span>${dateLabel}</span><span>${esc(snapshot.paperWidth)}mm</span></div>
  <hr />
  ${
    snapshot.kotType === "additional"
      ? `<div class="addl">ADDITIONAL ITEMS — add to order #${esc(snapshot.orderShort)}</div>`
      : ""
  }
  <table>${items}</table>
  ${snapshot.note ? `<div class="note"><strong>Note:</strong> ${esc(snapshot.note)}</div>` : ""}
  <hr />
  <div class="footer">${esc(snapshot.restaurantName)} · KOT</div>
</body>
</html>`;
}
