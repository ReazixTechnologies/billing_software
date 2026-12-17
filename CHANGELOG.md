# Changelog

All notable changes to **Reazix Billing Software** are listed here.

---

## [2.0.1] - 2026-12-18

**Loyalty points with WhatsApp messages, barcode labels, and much faster printing.**

### How to update

**Current version:** 1.0.11  →  **New version:** 2.0.1

Click **Update** in the app's menu. Your invoices and settings are kept.
If the Update button is still there afterwards, close the app fully (or
restart the PC) and open it again: the update is already installed.
If the Update button does not work, download `Reazix-Billing.zip` from
billing.reazix.com and open it over your current folder.

### New
- **Total Discount** on the Sale Entry screen, under Bill Value (F8): take
  an amount or a percentage off the whole bill. It comes off after GST, so
  the GST on the bill stays the same.
- **Loyalty points** (Settings → Features, off to start). Set points slabs once, for example a bill of ₹1,000 to ₹4,999 gets 100 to 150 points at random. Every part of a slab can be changed: fixed, random, percent or per-₹ points, rounding, a lucky bonus, bill types, payment modes, days, hours and customers. Slab sets with dates run festival offers. Also: limits, expiry, point value, and "Try a bill amount" and "Test with last month's bills" to see the cost first.
- **Points on every bill** with a customer mobile number, added when the bill is saved, from the standard screen or Sale Entry. A message shows the points given and the new balance. Editing a bill never gives points twice. Cancelling or deleting a bill takes its points back, and a credit note that names the original bill takes back its share.
- **Redeem in Clients.** Each customer shows their points, value, history and next expiry. **Redeem** sends a 6-digit OTP to the customer's WhatsApp; with the right code the customer chooses goods worth the points or a discount. A new bill then opens with the points on it as a payment, so GST stays on the full price. Points can also be changed by hand, with a reason.
- **WhatsApp for the OTP** (Loyalty points → WhatsApp): connect the shop's own WhatsApp Business number, create Meta's OTP message and send a test. A code lasts 10 minutes, and 3 wrong tries lock that customer's redeeming for 30 minutes. The owner PIN can be chosen instead, or only for when the OTP cannot be sent.
- **Automatic WhatsApp message after a bill**: the points earned and the balance, about a minute after the bill is last saved, once per bill. Messages wait when there is no internet, the bill list shows where each one stands, failed ones can be sent again, and a monthly limit caps the cost. A customer can be left out in Clients.
- **On the printed bill**: points earned and the balance, on thermal and A4.
- **Loyalty report**: points owed and their value, given, used, expired, by month, top customers, and every redemption and change by hand.
- The points ledger is in the backup file and comes back on restore.
- **Print barcode labels:** Products → **Labels**. Tick products, type how
  many of each (or **Labels = stock**), choose a roll size for a label
  printer (50 × 25, 38 × 25, 2 across on 80 mm, or your own size) or an
  A4 sheet of 65, 48, 40 or 24 labels, and choose shop name, product name,
  code and price (MRP / Price). See the labels before printing; print
  straight to a chosen printer, or save a PDF. On a part-used sheet, skip
  the labels already gone. The tag button on a product's row prints just
  that product.
- **A barcode for products with none:** **New** beside the Barcode box, or
  **Give them barcodes** in the Labels window for every product at once.
  Each gets its own 13-digit code starting 200 (the range kept for codes a
  shop makes itself), so it never matches a real product's code.

### Better
- **Save & Print is about five times faster** (about 20 seconds down to
  under 4 on the same PC), with the same print quality. The copy for Saved
  Invoices is no longer drawn a second time.
- **Enter from the start of the bill:** a new bill opens on the date; Enter
  goes to Client Name, Mobile, GSTIN, then the product.
- Bill No., Date, Client Name, Mobile, GSTIN and Attended by are in bold.

### Fixed
- A discount on the whole bill stayed on for the next new bill too. It now
  belongs to its own bill only.

---

## [1.0.11] - 2026-12-13

**Sale Entry: payment on Save, a calculator, and the GST in full.**

### How to update

**Current version:** 1.0.10  →  **New version:** 1.0.11

Click **Update** in the app's menu. Your invoices and settings are kept.
This is the first small update: about 2 MB, usually downloaded in the
background before you click, so it installs in seconds.

### New
- **Payment on Save:** Save (or Ctrl+S) on the Sale Entry screen opens a
  small window: Paid or Unpaid, and how the customer paid: Cash, UPI,
  Card, UPI + Cash or Bank. Keys: P / U, 1 to 5, Enter saves, Esc goes
  back. A new bill opens as Paid in the mode used last. With Cash, type
  the cash given and it shows the change to return.
- **Card** as a payment mode on the invoice.
- **Calculator (F9)** on the Sale Entry screen, or the Calc button.
- **Attended by** on the Sale Entry screen, with your staff names from
  the Staff screen. It takes the place of Address there (the address is
  still under More details).

### Better
- **More details is an On / Off switch** in the bar at the bottom, and the
  app remembers it. Off (the start) keeps the screen to the bill alone;
  On shows the type of bill, address, payment and terms under it. The
  bar is tidier and stays on one line.
- **Enter goes Client Name → Mobile → GSTIN → the items**, one box at a
  time.
- "Party" is now **Client Name** (F2 still goes there).
- **More in the totals:** SGST, CGST (or IGST), Cess, Total GST, Round
  off; Value of goods, Discount, Taxable value, and the GST of each rate
  when the bill has more than one.

### Fixed
- On a new install, the app could reload by itself in the first few
  seconds and close a form that had just been opened.

---

## [1.0.10] - 2026-12-12

**Sale Entry fits one screen, and bills print in MARG style.**

### How to update

**Current version:** 1.0.9  →  **New version:** 1.0.10

Click **Update** in the app's menu. Your invoices and settings are kept.
From 1.0.9 this update still downloads the full package (about 25 MB);
the small updates start with the next one.

### Better
- **Sale Entry fits the window** at 100% zoom, as MARG does: the grid
  takes the room that is left, and Bill Value, the totals and Save stay
  in sight. Long bills scroll inside the grid.
- **More details are folded away.** Type of bill, the party's state and
  address, payment and terms open with **More details** (in the bar at
  the bottom), Shift+Enter or Customize.
- **Your shop's name and address** show in the Sale Entry title bar.
- A slimmer toolbar on the Sale Entry screen.

### New
- **MARG style print:** your logo, shop name, address, phone and GSTIN at
  the top (each only if filled in under Settings), the party and the bill
  number side by side, a ruled item grid with GST% and Amount, and a
  totals box ending in BILL AMOUNT.
- Bills made on the Sale Entry screen print in MARG style by themselves,
  also when you open a saved bill again to edit and print it. Pick another
  design under Customize → PDF Style and your bills keep that one.

---

## [1.0.9] - 2026-12-12

**Faster updates.**

### How to update

**Current version:** 1.0.8  →  **New version:** 1.0.9

Click **Update** in the app's menu. Your invoices and settings are kept.
This update still downloads the full package, the old way. The faster
updates start with the next one.

### Better
- **Small updates:** when only the app changed, Update downloads about
  2 MB instead of about 25 MB. The packages and OCR files already on the
  PC are kept. If they do not match, the full package is used, as before.
- **Ready before you click:** when the app finds an update, it downloads
  it in the background and checks its signature. The update window then
  says "Ready to install", and Update installs it without waiting for a
  download.
- **Faster download on Windows:** the slow PowerShell progress bar is
  turned off.

### Fixed
- Clicking Update twice no longer starts two updates at once. The second
  click says the update is already running.

---

## [1.0.8] - 2026-12-10

**New: Sale Entry, a billing screen laid out like MARG.**

### How to update

**Current version:** 1.0.7  →  **New version:** 1.0.8

Click **Update** in the app's menu. Your invoices and settings are kept.

### New
- **Sale Entry screen** (opens on New Invoice): Bill No., Date and the
  party at the top; a grid of PRODUCT, CODE, QTY, UNIT, RATE, DISC%, GST%
  and AMOUNT with the line being typed highlighted; under it the item's
  code and stock, and the bill's value, SGST / CGST and discount.
- **Bill with the keyboard, as in MARG:** Enter moves Product → Qty →
  Rate → Disc% → next line. Scan a barcode (or type the item code) and the
  product is added, ready for the next scan. Type part of a name and pick
  from the list with the arrows and Enter. Enter on an empty line goes to
  Save. F2 goes to the party, Ctrl+Delete removes a line, Ctrl+S saves,
  F11 prints.
- **Save starts the next bill**, ready for the next customer.
- Everything else is still there under **More details**: type of bill,
  the party's state and address, prices including GST, delivery charges,
  discount on the whole bill, payment, terms and the preview.
- Prefer the old layout? **Standard screen** at the top switches back
  (and **MARG-style screen** switches again).

---

## [1.0.7] - 2026-11-13

**Every barcode tag from MARG works: one product, many barcodes.**

### How to update

**Current version:** 1.0.6  →  **New version:** 1.0.7

Click **Update** in the app's menu. Your invoices and settings are kept.

### New
- **A product can have more than one barcode.** MARG prints a new barcode
  for every purchase lot (a shirt bought in February and the same shirt
  bought in October have different tags). Scanning any of them now bills
  the same product.
- **Add the barcodes to products you already imported:** on Products,
  **Import (Excel / CSV)** and choose MARG's batch-wise stock report (the
  one with Batch and Barcode columns). Each product gets its lots'
  barcodes; stock and prices are not changed.
- A new shop importing the batch-wise report gets one product per item,
  with every lot's barcode, the stock of all lots added up, and the latest
  lot's prices.
- The product window has a **More barcodes** box to see or add tags.
- Searching Products or the invoice finds a product by any of its barcodes.

---

## [1.0.6] - 2026-11-13

**New: bring your products and customers from MARG, Tally, Busy or Vyapar.**

### How to update

**Current version:** 1.0.5  →  **New version:** 1.0.6

Click **Update** in the app's menu. Your invoices and settings are kept.

### New
- **Import from Excel:** on Products and Clients, **Import (Excel / CSV)**
  now takes the Excel file (.xls or .xlsx) your old program exports, as it
  is: no need to change it to CSV or fill in our sample file.
- The old program's columns are found by themselves: item code, HSN, GST
  (or SGST + CGST), rate, purchase rate, MRP, stock, unit; party name,
  GSTIN, mobile, address.
- **A check before importing:** products at 0% GST (pick their GST),
  stock below zero (start it at 0), and products with no selling rate
  (the MRP is used).
- Report titles, repeated page headings and Total lines are left out.
  Batches of the same medicine are joined into one product with the stock
  added up. From a ledger list only customers are added, not suppliers or
  banks.
- Choosing the wrong file (a trial balance, or the item list on Clients)
  is caught and explained instead of importing wrong data.

---

## [1.0.5] - 2026-11-13

**New: Staff screen with sales commission.**

### How to update

**Current version:** 1.0.4  →  **New version:** 1.0.5

Click **Update** in the app's menu. Your invoices and settings are kept.

### New
- **Staff screen** (in the menu): add each person who works for you, with
  phone, role, joining date and commission %.
- **Commission report:** see each staff member's sales (before GST) and
  commission for this month, last month, this financial year or any dates.
  Click a name to see their invoices. Export to Excel or CSV.
- **Attended By on the invoice** now suggests your staff names as you type.
  The name is kept with the invoice for the report and no longer printed on
  the customer's bill.
- **Faster typing on the invoice:** Shift+Enter in an item line jumps to
  Payment. On Payment, Enter moves to the next choice (Unpaid, Paid, UPI,
  Cash...), and Shift+Enter moves on to Invoice Details.
- Staff are kept in backups and come back with Restore.

---

## [1.0.4] - 2026-11-12

**Installing on a new PC works first time.**

### How to update

**Current version:** 1.0.3  →  **New version:** 1.0.4

Click **Update** in the app's menu. Your invoices and settings are kept.

### Fixed
- **Install on Windows:** no more "Access to the path ... is denied" while
  installing. Windows Search reads the new files for a moment; the
  installer now waits and tries again.
- **First start on a new PC:** the app window opens at once on the product
  key screen, instead of waiting 90 seconds and saying the server did not
  answer (Windows and Mac).

---

## [1.0.3] - 2026-11-12

**Updates finish by themselves, on Windows and Mac.**

### How to update

**Current version:** 1.0.2  →  **New version:** 1.0.3

Click **Update** in the app's menu. Your invoices and settings are kept.
On Windows, if the app keeps showing "Updating…" for more than 3 minutes,
close the app and open it again: the update is already installed. From the
next update on, this does not happen.

### Fixed
- **Windows: Update no longer stays on "Updating…"** after the work is done.
- **The app restarts by itself after an update** (Windows and Mac), and
  opens in the new version. No need to close and open it.
- **Mac: shortcut keys are shown with the Control key** (Control + Q, not
  ⌘ + Q, which closes the browser). Both keys still work.

---

## [1.0.2] - 2026-11-12

**Shortcut keys, printing without the print window, and a roomier invoice screen.**

### How to update

**Current version:** 1.0.1  →  **New version:** 1.0.2

Click **Update** in the app's menu. Your invoices and settings are kept.

### New
- **Shortcut keys like MARG:** Alt+N new bill, Alt+M bill list, Alt+P
  purchases, Alt+C delivery challan, Alt+V receipts, Ctrl+I products,
  Ctrl+L clients, Alt+F10 reports, F2 new (on any screen), F11 print,
  Ctrl+F1 list of keys, Ctrl+Q lock. Change or turn off any key in
  Settings › Shortcut keys.
- **Enter goes to the next box** while filling a bill. Enter on the last box
  of an item row adds the next row. Turn it off in Settings › Shortcut keys.
- **Print without the print window:** in Settings › Print & PDF, choose your
  printer once. After that, Print sends the bill straight to it. If the
  printer does not take it, the normal print window opens instead.
- **Print also saves the bill's PDF** in Saved Invoices.
- **Phone No. and Attended By** on the Billed To card, both optional.
  Attended By is printed on the bill when filled.

### Safer
- **Updates are checked before they install:** every update is signed by
  Reazix, and the app installs only a signed update. A changed or fake file
  is refused and nothing on your PC is touched.
- **Only this PC can open the app's data:** a website cannot read your
  invoices through the browser, even with tricks.

### Changed
- **Invoice screen:** the bill preview is on the right with the Invoice Type
  card under it, and the form side is wider. The preview remembers where you
  left it and scrolls to the item you are typing.

---

## [1.0.1] - 2026-11-09

**Product key activation.**

### How to update

**Current version:** 1.0.0  →  **New version:** 1.0.1

Click **Update** in the app's menu. Your invoices and settings are kept.
After the update the app asks once for your product key.

### Changed
- **Product key:** the app now opens with a product key from Reazix, entered
  once and valid for life. The first screen shows this PC's code: send it to
  Reazix and paste the key you get back. One key works on one PC.
- **Shop details from the key:** a key can carry the business name, GSTIN and
  address. They fill the invoice header by themselves and stay fixed.
- **More counters:** a shop's second (third...) counter gets its own key, the
  same header, and its own invoice numbers (C2/..., C3/...), so two counters
  never print the same number.

---

## [1.0.0] - 2026-11-06

**The first release of Reazix Billing.**

### How to update

**Current version:** none  →  **New version:** 1.0.0

This is the first version, so there is nothing to update. Later versions
arrive through **Update** in the app's menu, or by downloading
`Reazix-Billing.zip` from billing.reazix.com and opening it over your current
folder. Your invoices and settings are kept.

### Included
- **GST invoicing:** tax invoices, proforma, credit notes, bill of supply and
  delivery challans, with CGST / SGST / IGST worked out from the place of supply.
- **GST returns:** GSTR-1 and GSTR-3B JSON exports, GSTR-2B reconciliation,
  e-Way Bill and e-invoice JSON.
- **Barcode scanning:** give each product a barcode, then scan it on an
  invoice with a USB or Bluetooth scanner. Each scan adds the product, or one
  more of it.
- **Stock and purchases:** products, purchase bills and orders, stock reports
  and manufacturing.
- **Money:** payments, receipts, expenses, cash book, TDS / TCS reports and
  income tax helpers.
- **Works offline:** your data stays on your computer, with daily backups and
  an optional PIN lock.

---
