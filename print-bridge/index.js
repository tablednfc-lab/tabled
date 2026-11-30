#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");

/**
 * Tabled local print bridge.
 *
 * Runs on the restaurant's Windows PC, polls the Tabled server for KOT jobs and
 * prints them on a local ESC/POS thermal printer. It only makes outbound HTTPS
 * requests with a per-restaurant token — no inbound ports are opened.
 */

const CONFIG_PATH = process.env.TABLED_BRIDGE_CONFIG
  ? path.resolve(process.env.TABLED_BRIDGE_CONFIG)
  : path.join(__dirname, "config.json");

function log(...args) {
  const stamp = new Date().toISOString().slice(11, 19);
  console.log(`[${stamp}]`, ...args);
}

function loadConfig() {
  if (fs.existsSync(CONFIG_PATH)) {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    return raw;
  }
  return {
    apiBaseUrl: process.env.TABLED_API_URL,
    token: process.env.TABLED_BRIDGE_TOKEN,
    connectionType: process.env.TABLED_PRINTER_CONNECTION || "network",
    host: process.env.TABLED_PRINTER_HOST,
    port: Number(process.env.TABLED_PRINTER_PORT || 9100),
    printerName: process.env.TABLED_PRINTER_NAME,
    paperWidth: process.env.TABLED_PAPER_WIDTH || "80",
    pollMs: Number(process.env.TABLED_POLL_MS || 4000),
  };
}

function validate(config) {
  const missing = [];
  if (!config.apiBaseUrl) missing.push("apiBaseUrl");
  if (!config.token) missing.push("token");
  if (config.connectionType === "network" && !config.host) missing.push("host");
  if (config.connectionType === "usb" && !config.printerName)
    missing.push("printerName");
  if (missing.length) {
    console.error(
      `Missing configuration: ${missing.join(", ")}. Edit ${CONFIG_PATH} or set environment variables.`,
    );
    process.exit(1);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function interfaceFor(config) {
  if (config.connectionType === "usb") {
    return `printer:${config.printerName}`;
  }
  return `tcp://${config.host}:${config.port || 9100}`;
}

async function printJob(config, job) {
  let ThermalPrinter;
  let PrinterTypes;
  let CharacterSet;
  try {
    ({ ThermalPrinter, PrinterTypes, CharacterSet } = require("node-thermal-printer"));
  } catch {
    throw new Error(
      "node-thermal-printer is not installed. Run `npm install` in the print-bridge folder.",
    );
  }

  const width = config.paperWidth === "58" ? 32 : 42;
  const printer = new ThermalPrinter({
    type: PrinterTypes.EPSON,
    interface: interfaceFor(config),
    width,
    characterSet: CharacterSet ? CharacterSet.PC437_USA : undefined,
    removeSpecialCharacters: true,
    lineCharacter: "-",
  });

  const snapshot = job.snapshot;
  const isTest = snapshot.kind === "test";
  const title =
    isTest
      ? "TEST PRINT"
      : snapshot.kotType === "additional"
        ? "ADDITIONAL KOT"
        : snapshot.kotType === "reprint"
          ? "KOT - REPRINT"
          : "KITCHEN ORDER TICKET";

  const line = (label, value) => {
    const left = String(label);
    const right = String(value);
    const dots = Math.max(1, width - left.length - right.length);
    printer.println(`${left}${" ".repeat(dots)}${right}`);
  };

  printer.alignCenter();
  printer.bold(true);
  printer.setTextDoubleHeight();
  printer.println(snapshot.restaurantName || "Restaurant");
  printer.setTextNormal();
  printer.bold(false);
  if (snapshot.restaurantPhone) printer.println(snapshot.restaurantPhone);
  printer.newLine();

  printer.bold(true);
  printer.println(`== ${title} ==`);
  printer.bold(false);
  printer.drawLine();

  printer.alignLeft();
  line("Order", `#${snapshot.orderShort}`);
  line("Table", snapshot.tableLabel || "-");
  line("Type", String(snapshot.orderType || "").toUpperCase());
  if (snapshot.customerName) line("Guest", snapshot.customerName);
  if (snapshot.customerPhone) line("Phone", snapshot.customerPhone);
  if (snapshot.deliveryAddress) {
    printer.println("Address:");
    printer.println(snapshot.deliveryAddress);
  }
  line(
    "Time",
    new Date(snapshot.createdAt).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }),
  );
  if (job.attempts > 1) line("Attempt", String(job.attempts));
  printer.drawLine();

  if (snapshot.kotType === "additional") {
    printer.bold(true);
    printer.println(`ADDITIONAL ITEMS - order #${snapshot.orderShort}`);
    printer.bold(false);
    printer.drawLine();
  }

  for (const item of snapshot.items || []) {
    printer.bold(true);
    printer.println(`${item.quantity} x ${item.name}`);
    printer.bold(false);
    if (item.note) printer.println(`   * ${item.note}`);
  }

  if (snapshot.note) {
    printer.drawLine();
    printer.println(`NOTE: ${snapshot.note}`);
  }

  printer.drawLine();
  printer.alignCenter();
  printer.println(snapshot.restaurantName || "");
  printer.newLine();
  printer.newLine();
  printer.cut();

  await printer.execute();
}

async function fetchNext(config) {
  const response = await fetch(`${config.apiBaseUrl}/api/print/jobs/next`, {
    headers: { Authorization: `Bearer ${config.token}` },
    cache: "no-store",
  });
  if (response.status === 401) {
    throw new Error("Bridge token rejected. Create a new token in Printer settings.");
  }
  if (!response.ok) {
    throw new Error(`Server returned ${response.status}`);
  }
  return response.json();
}

async function reportResult(config, jobId, ok, error) {
  try {
    await fetch(`${config.apiBaseUrl}/api/print/jobs/${jobId}/result`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ok, error: error || null }),
    });
  } catch (err) {
    log("Could not report result (will retry automatically):", err.message);
  }
}

async function main() {
  const config = loadConfig();
  validate(config);
  log("Tabled print bridge starting");
  log(`Server: ${config.apiBaseUrl}`);
  log(`Printer: ${interfaceFor(config)} (${config.paperWidth}mm)`);

  let running = true;
  process.on("SIGINT", () => {
    log("Stopping…");
    running = false;
  });

  while (running) {
    let job = null;
    try {
      const data = await fetchNext(config);
      job = data.job;
    } catch (err) {
      log(err.message);
      await sleep(Math.max(config.pollMs || 4000, 8000));
      continue;
    }

    if (!job) {
      await sleep(config.pollMs || 4000);
      continue;
    }

    log(`Printing ${job.kotType} KOT #${job.snapshot?.orderShort} (${job.id})`);
    try {
      await printJob(config, job);
      await reportResult(config, job.id, true);
      log("Printed.");
    } catch (err) {
      log("Print failed:", err.message);
      await reportResult(config, job.id, false, err.message);
      await sleep(2000);
    }
  }
}

main().catch((err) => {
  console.error("Bridge crashed:", err);
  process.exit(1);
});
