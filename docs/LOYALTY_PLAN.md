# Customer Loyalty Points: Blueprint

> **Status:** steps 1 and 2 (section 13) are built. Step 3 and later are not.
> Where this plan and the code differ (for example file names under `data/`),
> the code and the Help page `docs-site/pages/loyalty.mjs` are right.

> Status: **Planning**. Not built yet. Agreed with the owner on 2026-12-17.
> This document fixes the design before any code is written, so every step
> fits without rework.

## 1. The workflow (as the owner described it)

1. **Set up once:** the shopkeeper saves how many points each bill size
   gets, as a **range picked at random**. Bill of ₹1,000 → 100 to 150 points;
   bill of ₹5,000 → 500 to 550 points.
2. **Bill as usual:** name, phone number, products, **Save**. No extra step,
   no extra screen.
3. **Automatic WhatsApp message:** "You earned 132 points" goes to the
   customer **in the background**. The billing screen does not change and
   the next bill can start at once.
4. **Redeem from Clients:** the customer asks to use their points →
   shopkeeper opens the customer in **Clients** → **Redeem** → an **OTP goes
   to the customer's WhatsApp** → customer reads it out → shopkeeper types it
   → when the OTP is right, the redemption is granted. The customer chooses:
   - **goods worth the points** (the points pay for the goods), or
   - **a discount worth the points** on what they are buying.

Everything below is built to make exactly these four steps work, plus what is
needed to keep them safe and correct.

### Ground rules
1. **Off by default.** Settings → Features → Loyalty. When it is off, nothing
   in billing, Clients or reports changes.
2. **Local first.** Points data lives in the shop's `data/` folder. Billing
   never waits for the internet. Messages wait in an outbox when offline.
3. **Never block a sale.** If WhatsApp or points fail, the bill still saves.
4. **A ledger, never a bare number.** Every point given or used is a saved
   entry, so a balance can always be checked and rebuilt.
5. **Bills carry their own points record** (`data.loyaltyApplied`), like
   `data.stockApplied` today, so edit / cancel / return / restore undo
   exactly what was done.

---

## 2. Step 1: Points slabs (set up once, everything customisable)

**Settings → Loyalty → Points slabs.** Every value below is the shop
owner's to set. The defaults only fill the form the first time. Nothing is
fixed in code.

### 2.1 The slab table

```
 Slab set: [ Normal ▾ ]   [+ New set]  [Duplicate]  [Rename]  [Delete]

  On  Name          Bill from   Bill up to   Points                     Round  Extras
  ☑   Small         ₹    200    ₹    999     Random  40 – 60            5      ⋯
  ☑   Regular       ₹  1,000    ₹  4,999     Random 100 – 150           5      ⋯
  ☑   Big           ₹  5,000    ₹  9,999     Random 500 – 550           10     ⋯
  ☐   Premium       ₹ 10,000    (no limit)   2% of the bill             10     ⋯
  [+ Add slab]   [↑↓ reorder]   [Import / Export]

  Try a bill amount: [ ₹3,200 ]  →  "Regular": 100 to 150 points (₹10 to ₹15, 0.3% to 0.5% back)
```

Each slab (one row) has all of these, all editable:

| Field | Choices |
|---|---|
| **On / off** | Switch a slab off without deleting it. |
| **Name** | Any name ("Regular", "Gold bill"). It can be used in the WhatsApp message. |
| **Bill from** | Any amount. |
| **Bill up to** | Any amount, or no limit. Gaps between slabs are allowed (a bill in a gap follows "between slabs", 2.3). |
| **How points are given** | **Random between** min and max · **Fixed** number · **% of the bill** · **Points per ₹X** (for example 1 per ₹10) · **Fixed + random** (for example 100 + 0–50) |
| **Min / max** | For random: any whole numbers, min ≤ max. For % and per ₹X: an optional **cap** (most points this slab can give). |
| **How random** | **Even** (every number equally likely, default) · **Mostly low** · **Mostly high** · **Middle** (bell shape) |
| **Round to** | 1 / 5 / 10 / 50 / 100, rounding **down**, **nearest** or **up**. |
| **Lucky bonus** (optional) | A chance (for example 5%) of **extra points** or **×2 / ×3** on this bill. The message can say "Lucky bill!". |
| **Which bills** | Tax invoice, bill of supply, composition bill. Each can be on or off for this slab. |
| **Payment modes** | All, or only some (for example cash and UPI, not card). An unpaid bill follows 2.4. |
| **Days and times** (optional) | Only on chosen weekdays and / or between set hours (for example Tue–Thu, 2–5 pm). |
| **Customers** (optional) | Everyone · new customers only (first bill) · returning customers only · customers with at least N bills. |
| **Note** | A private note for the owner ("raised for Diwali 2026"). |

### 2.2 Slab sets (normal, festival, special)

- A shop can keep **several slab sets**: for example "Normal", "Diwali",
  "Wedding season", "Weekend".
- Each set has: **on / off**, **from date – to date** (optional),
  **weekdays** (optional) and a **priority**.
- On a bill's date, the app uses the **highest-priority set that is on and in
  date**. With none, it uses the set marked **Default**.
- Example: "Diwali" (25 Oct – 5 Nov, priority 2) replaces "Normal" (default)
  for those days, then "Normal" comes back by itself.
- **Duplicate** a set to make a festival version quickly. **Schedule** it
  ahead and it switches on and off by itself.

### 2.3 How a bill finds its slab
All of these are settings:

| Setting | Choices (default first) |
|---|---|
| **Bill amount used** | Total with GST · total before GST (taxable value) · total before any discount |
| **Products left out of the amount** | None · chosen products · chosen HSN codes · products marked "no points" on the product form |
| **Points used on this bill** | Not counted in the amount · counted |
| **Matching** | Slab whose from–up to range holds the amount · **highest "from" reached** (ignores "up to") |
| **More than one slab matches** | Higher points · first in the list · add them together |
| **Below the first slab** | No points · points per ₹X (set the rate) · a fixed number |
| **Above the last slab** | Use the last slab · no points · points per ₹X |
| **Between slabs (a gap)** | No points · the slab below · the slab above |

### 2.4 Bills that need special handling
| Setting | Choices (default first) |
|---|---|
| **Unpaid (credit) bills** | Points at once · when fully paid · in parts as payments come |
| **Bills with a discount** | Normal points · no points above X% discount · points on the amount after discount (via "Bill amount used") |
| **Edited bill, same slab** | Keep the number drawn · draw again |
| **Edited bill, other slab** | Draw a new number for the new slab · scale the old number by the amount |
| **Returns (credit note)** | Take back in proportion · take back all points of that bill · take back nothing |
| **Points already spent when a bill is returned** | Balance goes below zero · take the value from the refund · let it go |

### 2.5 Limits (all optional)
- Most points **per bill** · **per customer per day** · **per customer per
  month**.
- Most bills that earn **per customer per day** (stops splitting one
  purchase into many bills).
- **Smallest bill** that earns at all.
- Warning (not a block) when any slab gives back more than **N%** (the owner sets N,
  default 5%).

### 2.6 What a point is worth, and redeeming
| Setting | Choices |
|---|---|
| **1 point =** | Any rupee value (for example ₹0.10 or ₹1). The "% back" in the table updates live. |
| **Minimum points to redeem** | Any number |
| **Redeem in steps of** | 1 / 10 / 50 / 100 / any |
| **Most of a bill paid with points** | Any % (default 100%) |
| **Smallest bill to redeem on** | Any amount |
| **Products not payable with points** | None · chosen products / HSN |
| **Approval** | WhatsApp OTP · OTP above N points, PIN below · PIN only |
| **Earn points on a bill paid with points** | No · yes, on the part paid in money · yes, on the whole bill |

### 2.7 Expiry
| Setting | Choices |
|---|---|
| **Points expire** | Never · N days / months after earning · every year on a set date · after N months with no purchase |
| **Different expiry per slab set** | Off · on (for example Diwali points expire 31 Jan) |
| **Reminder** | Off · N days before (one or more reminders) |
| **Order points are used in** | Oldest first · soonest to expire first |

### 2.8 Names, words and messages
- Program name, word for points (Points / Coins / Stars / any), shown on bills
  and in messages.
- Every WhatsApp message text, in English and Hindi. Fields can be inserted:
  `{name}`, `{points}`, `{slab}`, `{balance}`, `{value}`, `{bill}`, `{amount}`,
  `{expiry}`, `{lucky}`, `{shop}`. Meta must approve each text once
  (section 10).
- What the printed bill shows: points earned / slab name / balance / value /
  expiry date. Each one on or off.

### 2.9 Safety for the settings themselves
- **Check before saving:** min ≤ max, "from" < "up to", overlapping slabs
  (warning, with what "more than one slab matches" will do), a set with no
  slabs, festival dates in the past.
- **Try a bill amount** (in the table) and **Test with last month's bills**:
  shows how many points last month's bills would have given, and their
  value, before the owner saves.
- **History of changes:** every save keeps the old settings with date and who
  changed it. **Restore** any earlier version.
- **Bills already saved keep their points.** New settings apply only to bills
  saved after the change. Editing an old bill (2.4) follows the setting the
  owner chose.
- **Export / import** slabs as a file, to copy them to another shop or computer.
- **Presets** to start from (Simple, Kirana, Fashion). After that, everything
  can be changed.

---

## 3. Step 2: Billing (unchanged for the clerk)

The clerk does what they do now: **name, phone, products, Save** on either
billing screen (standard or Sale Entry).

### What the app does on Save, by itself
1. **Finds the customer by phone number.** The phone number is the loyalty ID.
   - Number already in Clients → that customer.
   - New number → a new client is **saved automatically** with the name and
     phone typed on the bill (when Loyalty is on).
   - Same number, different name typed → the saved name is kept, and the
     bill shows the name typed.
   - No phone typed → the bill saves normally with no points, and a small note
     says "No phone number: no points".
2. **Picks the slab set, the slab and the points** (sections 2.1 to 2.5).
3. **Records the points** in one call to the local server, and stores them
   on the bill (`loyaltyApplied`).
4. **Queues the WhatsApp message** (step 3) and returns at once.
5. The usual **"Saved"** appears, with **"+132 points"** in it. The next bill
   opens as it does today (Save starts the next bill on Sale Entry).

The printed bill (A4 and thermal) can show a small box:
`Points earned: 132 · Balance: 640 points (₹64)`. Each line can be turned on or off.

The phone number box on the bill gets a quiet hint once a number is typed:
`★ 640 points` (the current balance), so the clerk can tell the customer.

---

## 4. Step 3: The automatic WhatsApp message

On Save, the message is put in the **outbox** (`data/loyalty/outbox/`) and
sent by the local server in the background, through **Meta's WhatsApp Cloud
API**:

> Hi Priya, thank you for shopping at Sharma General Store.
> You earned **132 points** on bill INV-0412 (₹1,240).
> Your balance: **640 points** (worth ₹64).

- **No screen change, no click.** The clerk sees only a small status dot
  on the bill in the list: queued / sent / delivered / failed.
- **Offline:** the message waits and goes when the internet is back, in order.
  The app's existing **Offline mode** switch holds all sending.
- **Retries:** after 1 min, 5 min, 30 min and 2 h, then marked failed with a
  **Send again** button.
- **WhatsApp not set up yet:** points still work, and messages wait with
  "Connect WhatsApp to send".
- **Optional:** attach the bill PDF to the same message.
- **Category:** Utility (a transaction message), about **₹0.115 + GST** each in
  India (Meta's rate from 1 Oct 2026; check Meta's rate card before quoting).
  The text must stay about the bill and points. Offers in the text would make
  Meta charge it as Marketing (about ₹0.86).
- Customers who asked not to get messages are skipped (a tick on the client).

---

## 5. Step 4: Redeem with WhatsApp OTP (from Clients)

**Clients → Priya Sharma → Redeem points**

```
 Priya Sharma · +91 98765 43210
 Balance: 640 points (worth ₹64)

 Redeem:  [ 500 ] points  = ₹50          [Use all]
                                          (minimum 100, in steps of 10)
 [ Send OTP on WhatsApp ]

 OTP sent to +91 98765 •••10. Ask the customer for it.
 Enter OTP: [ _ _ _ _ _ _ ]   [Verify]     Resend in 0:45

 ✓ Verified. ₹50 of points ready to use. What does the customer want?

   [ Goods worth ₹50 ]          [ ₹50 off this purchase ]
```

### 5.1 The OTP
- A 6-digit code, made and checked by the **local server** (never in the
  browser). Only a hash of it is kept, it is valid for **10 minutes**, and it
  allows **3 tries**.
- Sent as a WhatsApp **Authentication** template (Meta's own OTP format with
  a copy-code button), about **₹0.115 + GST**.
- **Resend** after 45 seconds, at most 3 times in 30 minutes for one customer.
- Wrong 3 times → locked for 30 minutes, noted in the customer's history.
- **WhatsApp not working** (no internet, not set up): the owner can approve
  with their **PIN** instead. This is noted as "approved by PIN, no OTP".

### 5.2 After a valid OTP: goods or discount
Both choices open a **new bill for this customer** with the points value
already applied. Points are only taken from the balance **when that bill is
saved**, and only as much as is actually used.

| Customer chooses | The bill that opens | Result |
|---|---|---|
| **Goods worth the points** | Customer's name and phone filled in, a line "Sharma Rewards points: −₹50". The clerk adds the goods. | If the goods come to ₹50 or less, the customer pays nothing. If more, they pay the rest. |
| **Discount worth the points** | Same, for their normal purchase. | ₹50 comes off their bill. They pay the rest as usual. |

- **Goods worth less than the points** (₹42 of goods for ₹50 of points): only
  ₹42 worth of points (420) is used. The other 80 stay in the balance.
- **Bill closed without saving:** no points are used, and the verified
  redemption is dropped. A new OTP is needed next time.
- **Already on a bill:** Redeem is also on the billing screen's customer
  box, and it runs the same OTP check without leaving the bill.

### 5.3 GST on redeemed points (CA to confirm)
The owner picks one in Settings → Loyalty:

- **A. Counted as a payment** (proposed default). GST is charged on the full
  value of the goods, and the points pay part or all of the bill, like a payment
  mode (`mode: "loyalty-points"` in `bill.payments`, the same shape
  `invoicePayment.js` writes). It is simple and safe for "goods worth the points"
  bills. The shop pays the GST on free goods.
- **B. Discount before GST.** The points value is spread over the bill's lines,
  so the taxable value and GST go down. "Goods worth the points" then becomes a
  bill with zero taxable value, which a CA should approve first.

Points must **not** use the app's current whole-bill discount: that one comes
off **after** GST and does not lower the taxable value (see `src/utils.js`).

---

## 6. Returns, edits, cancels

| What happens | Points |
|---|---|
| Bill edited, still in the same slab | Same random number kept. |
| Bill edited into another slab | A new number is drawn for the new slab. The difference is added or taken back. |
| Bill cancelled or deleted | Points earned are taken back. Points used on it go back to the customer. |
| Bill restored from Trash | Points applied again. No double points. |
| Credit note (goods returned) | Points taken back in proportion: ₹500 back out of ₹1,000 → half the points. |
| Earned points already spent | The balance goes below zero and is shown in red. Later bills fill it back (default). The owner can instead choose "take from the refund". |

The customer gets a WhatsApp message for each change ("132 points removed:
bill INV-0412 cancelled"). This can be turned off.

---

## 7. Clients screen changes

- **Points** column in the client list (balance), with sorting and a filter
  "has points".
- In each client: **Balance**, **Redeem points**, **History** (every earn
  and redeem, with bill numbers, dates, who did it and how it was approved:
  OTP or PIN), and **WhatsApp messages** sent with their status.
- **Add / remove points by hand:** owner's PIN, a reason (correction,
  goodwill, opening balance, other), saved in the history.
- **Change phone number:** moves the points and history to the new number,
  with an OTP to the new number.
- **No WhatsApp messages** tick (the customer asked not to get them).

---

## 8. Reports

- **Points owed:** all balances × point value. This is what the shop owes its
  customers, and the accountant needs it.
- **Points given and used,** by day and month, by staff.
- **Redemptions:** goods or discount, bill, OTP or PIN.
- **Hand changes:** every adjustment with its reason.
- **WhatsApp:** messages sent, delivered, failed, and cost per month.
- **Top customers** by points and by spend.

---

## 9. Data model

### 9.1 Settings: `meta.json` → `loyaltySettings`
Everything in section 2 is one settings object, with `version` so later
releases can change its shape safely.
```json
{
  "enabled": true,
  "version": 1,
  "programName": "Sharma Rewards",
  "pointName": "Points",
  "slabSets": [
    {
      "id": "normal", "name": "Normal", "default": true, "on": true,
      "from": null, "to": null, "weekdays": null, "priority": 1,
      "expiry": null,
      "slabs": [
        { "id": "s1", "on": true, "name": "Regular", "from": 1000, "upTo": 4999,
          "give": { "kind": "random", "min": 100, "max": 150, "base": 0,
                    "percent": null, "perAmount": null, "cap": null,
                    "shape": "even" },
          "round": { "to": 5, "mode": "down" },
          "lucky": { "chance": 0.05, "kind": "multiply", "value": 2 },
          "billTypes": ["tax-invoice", "bill-of-supply", "composition"],
          "paymentModes": null,
          "weekdays": null, "hours": null,
          "customers": { "kind": "all", "minBills": null },
          "note": "" }
      ]
    },
    { "id": "diwali", "name": "Diwali", "default": false, "on": true,
      "from": "2026-10-25", "to": "2026-11-05", "priority": 2,
      "expiry": { "mode": "date", "date": "2027-01-31" }, "slabs": [] }
  ],
  "match": { "amount": "total", "excludeProductIds": [], "excludeHsn": [],
             "countRedeemed": false, "rule": "range", "multiple": "higher",
             "below": { "kind": "none", "perAmount": null, "points": null },
             "above": { "kind": "last" }, "gap": { "kind": "none" } },
  "special": { "creditBills": "at-once", "discountedBills": "normal",
               "maxDiscountPercent": null, "editSameSlab": "keep",
               "editOtherSlab": "redraw", "returns": "proportional",
               "spentOnReturn": "negative" },
  "limits": { "perBill": null, "perDay": null, "perMonth": null,
              "billsPerDay": null, "minBill": 0, "warnPercent": 5 },
  "redeem": { "pointValue": 0.10, "min": 100, "step": 10, "maxBillPercent": 100,
              "minBill": 0, "excludeProductIds": [],
              "approval": { "kind": "otp", "pinBelow": null },
              "earnOnRedeemed": "money-part" },
  "expiry": { "mode": "never", "days": null, "months": 12, "date": "03-31",
              "inactiveMonths": null, "remind": [7], "order": "oldest" },
  "gstTreatment": "payment",
  "otp": { "length": 6, "validMinutes": 10, "tries": 3 },
  "messages": { "earn": true, "attachPdf": false, "reverse": true,
                "expiryReminder": false, "language": "en", "templates": {} },
  "bill": { "showEarned": true, "showSlab": false, "showBalance": true,
            "showValue": true, "showExpiry": false }
}
```
Old settings are kept in `data/loyalty/settings-history/<time>.json`
(section 2.9).

### 9.2 Customer: the existing client record, plus a few fields
```json
{
  "id": "…", "name": "Priya Sharma", "phone": "+919876543210",
  "loyalty": {
    "noMessages": false,
    "joined": "2026-12-17",
    "cache": { "balance": 640, "earned": 1500, "used": 860,
               "lastVisit": "2026-12-16", "rebuiltAt": "…" }
  }
}
```
The balance in `cache` is only for speed. The ledger is the truth, and
**Settings → Loyalty → Check balances** rebuilds every cache from it.

### 9.3 Ledger: `data/loyalty/ledger/<YYYY-MM>.json` (append only)
```json
{
  "id": "le_lx9a2k3", "clientId": "…", "phone": "+919876543210",
  "type": "earn", "points": 132,
  "billId": "INV-0412", "slabSet": "normal", "slab": "s1",
  "rule": { "kind": "random", "min": 100, "max": 150, "drawn": 130, "lucky": false },
  "expiresOn": null, "remaining": 132,
  "at": "2026-12-17T11:21:04Z", "by": "staff_ramesh", "note": ""
}
```
Types: `earn`, `redeem` (with `approvedBy: "otp" | "pin"` and FIFO
`usedFrom`), `reverse`, `expire`, `adjust` (reason required).

### 9.4 On the bill: `bill.data.loyaltyApplied`
```json
{ "phone": "+919876543210", "earned": 130, "slabSet": "normal", "slab": "s1",
  "draw": { "kind": "random", "min": 100, "max": 150, "drawn": 130, "lucky": false },
  "redeemed": 500, "redeemValue": 50, "redeemApprovedBy": "otp",
  "entryIds": ["le_lx9a2k3", "le_lx9a2k4"] }
```

### 9.5 Outbox and OTPs
- `data/loyalty/outbox/<id>.json`: message, template, phone, status, tries,
  Meta message ID, cost category.
- OTPs are kept **in the server's memory only** (hash, expiry, tries). They are
  never written to disk, so a restart simply cancels them.

### 9.6 Local server endpoints (new)
```
POST /api/loyalty/apply           on bill save: earn / redeem / reverse, all at once
GET  /api/loyalty/client/:id      balance, history, messages
POST /api/loyalty/adjust          by hand, PIN + reason
POST /api/loyalty/otp/send        { clientId, points }   → sends the WhatsApp OTP
POST /api/loyalty/otp/verify      { clientId, code }     → a redemption ticket for the bill
POST /api/loyalty/rebuild         rebuild every balance from the ledger
GET  /api/loyalty/report          owed, given, used, redemptions
GET  /api/whatsapp/status         connected? number, quality, sent this month
```
`/apply` reads and writes in one synchronous handler, like
`/api/meta/:key/increment`, so two counters can never spend the same points
twice. A redemption ticket from `/otp/verify` is single-use, tied to the
customer and the points, and valid for 30 minutes.

---

## 10. WhatsApp setup (fits the local app)

```
 Bill saved ──► local server ──► outbox (data/) ──► online? ──► Meta WhatsApp Cloud API ──► customer
 Redeem     ──► local server ──► OTP (memory)   ──────────────► Meta (Authentication template)
```
- **Nothing to host for steps 3 and 4:** sending only needs internet. Each
  shop's app talks straight to Meta.
- **Each shop needs:** a WhatsApp Business account verified with Meta, and a
  phone number not in use on the normal WhatsApp app.
- **First version:** Settings → WhatsApp: paste the Phone Number ID and access
  token, then **Send test message**. Later, a **Connect WhatsApp** button
  (Meta Embedded Signup, with Reazix registered as a Tech Provider).
- **Templates** (points earned, points removed, expiry reminder, OTP) come
  ready in English and Hindi. Settings has a **Submit for approval** button
  and shows each template's approval status.
- **Token safety:** kept in `data/`, read only by the local server, never sent
  to the browser. The app has no encryption key today (the PIN lock stores
  only a scrypt hash), so this adds one, kept in the operating system's
  keychain (macOS Keychain / Windows Credential Manager). A copied `data/`
  folder or backup then does not leak the token.
- **Cost control:** monthly cap (for example ₹300), and the month's count and
  cost on the WhatsApp settings page.
- **Delivery ticks** (delivered / read) need Meta's webhooks, which need a
  public address. That is optional. Without it, the app shows "sent" (Meta
  accepted it) or "failed". A small relay on billing.reazix.com can add ticks
  later, and is only required for marketing messages (opt-outs).

---

## 11. Safety
- Redeeming needs a valid OTP or the owner's PIN. Each redemption records which.
- Hand changes need the owner's PIN and a reason.
- Ledger entries are never edited. Corrections are new entries.
- Alert when one phone number earns on more than 5 bills a day.
- Settings changes (slabs, point value) are recorded with date and old values.
  Points already earned keep their number.
- A **Points owed** figure on the Dashboard, so the owner sees the
  shop's obligation grow.

---

## 12. Tests (pure rules, `scripts/loyalty-test.mjs`)
1. Slab choice at, just below and above each "from" / "up to", gaps, overlaps
   (higher / first / add), below the first and above the last slab.
2. Every way of giving points: random (all four shapes stay in range; shape
   checked over 10,000 draws), fixed, % with cap, per ₹X, fixed + random,
   rounding down / nearest / up to 1, 5, 10, 50, 100, lucky bonus odds.
3. Slab sets: dates, weekdays, priority, default fallback, switch-off.
4. Slab conditions: bill types, payment modes, days and hours, new / returning
   customers, limits per bill / day / month, bills per day.
5. Settings checks (min > max, overlaps) and "Test with last month's bills".
6. Same bill saved again: same number; moved to another slab: new number, difference only.
7. Cancel, delete, restore, credit note (proportional), no double counting.
8. Redeem: minimum, steps, FIFO with expiry, partial use (goods worth less).
9. OTP: right code, wrong code ×3 lock, expiry after 10 min, reuse of a used ticket refused.
10. Two redemptions at once on the same points: the second is refused.
11. GST option A (payment) and B (line spread, paise rounding exact).
12. Outbox: offline hold, retry order, Offline mode respected, failed → Send again.
13. Phone number cleaning: `98765 43210`, `+91-9876543210`, `09876543210` → one customer.

Plus a Playwright walk-through like the barcode labels test: bill →
points → message queued → Clients → Redeem → OTP (test mode) → goods bill.

---

## 13. What gets built, in order

| Step | What | Needs |
|---|---|---|
| **1** | Settings: slab table with every field, slab sets with dates, matching, limits, try-an-amount and test-with-last-month, change history. Auto-saved clients by phone. Points on save (both billing screens). Clients: balance, history, hand changes. Edits / cancels / returns. Reports. Redeem with **PIN** approval and the goods / discount bill. | Nothing online |
| **2** | WhatsApp: settings, test message, templates, outbox. **Automatic points message on save.** **OTP for redeem.** Cost cap. | Internet + the shop's WhatsApp Business account |
| **3** | Expiry and reminders, bill PDF in the message, delivery ticks via the relay, Connect WhatsApp button | Relay for ticks |
| **later** | Offers and festival messages to customers (marketing), tiers, referral | Relay + customer consent |

Step 1 is useful on its own and can be tested fully before WhatsApp is
connected. Step 2 then switches on exactly the owner's steps 3 and 4.

---

## 14. Still to decide
1. **Point value** default: ₹0.10? With ₹1, the example slabs give 10 to 15% back.
2. **GST:** payment (A, proposed) or discount before GST (B)? Ask the CA.
3. **Bill amount for slabs:** with GST (proposed) or before GST?
4. **Points on unpaid bills:** at once (proposed) or when paid?
5. **Returns after points were spent:** below-zero balance (proposed) or take from refund?
6. **Expiry:** never (proposed) or after some months?
