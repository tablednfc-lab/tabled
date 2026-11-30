# Tabled Print Bridge (Windows)

Prints Kitchen Order Tickets (KOT) automatically on an ESC/POS thermal printer.
The bridge runs on the restaurant's Windows PC and polls Tabled securely — it
never opens a port to the internet.

## Requirements

- Windows 10/11 PC on the same network as the printer (or with the USB printer installed)
- [Node.js 18+](https://nodejs.org)
- A supported ESC/POS thermal printer: Epson TM series, Xprinter, TVS, Star, Bixolon, etc.

## Setup

1. **Connect the printer**
   - Network: note the printer's IP address (usually printed on a self-test page). Port `9100` is standard.
   - USB: install the Windows driver so the printer appears in *Settings → Printers*. Note the exact name.

2. **Get a bridge token**
   - In Tabled: *Dashboard → Printer & KOT → Print bridge & token → Create bridge token*.
   - Copy it immediately — it is shown only once.

3. **Install the bridge**
   ```bat
   cd print-bridge
   npm install
   copy config.example.json config.json
   ```
   Edit `config.json`:
   ```json
   {
     "apiBaseUrl": "https://your-tabled-app-url",
     "token": "tbl_xxxxxxxxxxxxxxxx",
     "connectionType": "network",
     "host": "192.168.1.50",
     "port": 9100,
     "printerName": "Kitchen Printer",
     "paperWidth": "80",
     "pollMs": 4000
   }
   ```
   For a USB printer set `"connectionType": "usb"` and put the exact Windows
   printer name in `"printerName"`.

4. **Run it**
   ```bat
   npm start
   ```
   You should see `Tabled print bridge starting`. In Tabled, press **Test print**.

## Run automatically at login (optional)

Create a `start-bridge.bat`:
```bat
@echo off
cd /d C:\path\to\print-bridge
node index.js
```
Add it to *Task Scheduler* → *At log on*.

## How reliability works

- Each order creates a print job with a unique id and status
  (`pending → printing → printed`, or `failed` after 5 attempts).
- If the printer or PC is offline, jobs wait safely on the server — **orders are never lost**.
- Failed jobs retry automatically and remain in *Print history* for a manual reprint.
- The server hands each job to exactly one bridge (atomic claim), so two PCs do not print the same ticket.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Bridge token rejected` | Create a new token in Printer settings and update `config.json`. |
| Nothing prints | Run **Test print** in Tabled; check `npm start` is still running. |
| Network printer unreachable | Ping the IP; confirm port `9100` is open from this PC. |
| USB printer not found | Install the driver; use the exact printer name. |
| Garbled / blank paper | Switch paper width between `58` and `80` in both Tabled and `config.json`. |
| Duplicate ticket after a crash | Check print history; the job shows its attempts. Avoid manual reprint unless needed. |
