# AhmaMart — Order printing, CSV export and Sales reports (Admin)

**No SQL is needed.** Just upload the new files (see the end) and hard-refresh the admin panel.

---

## 1. Printing orders (Admin → Orders)

Every order card now has three buttons:

| Button | What it prints |
|---|---|
| 🧾 **Invoice** | Customer invoice: items, delivery charge, total, payment status. |
| 📦 **Packing slip** | For the packer: items, quantities and variants only, no prices. |
| 🏷️ **Label** | Shipping label with the customer's name, phone and address, order code, and the amount to collect (COD). |

**Many orders at once:** tick the small checkbox on each order card. A bar appears above the list. Choose *Invoices*, *Packing slips* or *Labels* and every ticked order prints in one go (oldest order first). "Select all shown" ticks everything that matches the current filter/search.

**Label size:** pick *4 × 6 in (thermal)* for a thermal label printer, or *A4 sheet* (4 labels per page) for a normal printer.

**Save as PDF:** the print dialog of your browser has "Save as PDF" as a printer. Use it to email an invoice.

**Payment shown on the documents**
- COD: the invoice and label show **Amount to collect**.
- Advance payment (bank / JazzCash / EasyPaisa, or online gateway): shown as **Paid** only after the order is *confirmed*, *shipped* or *delivered*. Until then the invoice says "Advance payment awaiting verification" and the label says **PAYMENT PENDING**, so nobody ships an unpaid order by mistake.

## 2. Orders CSV export

In the same bar: **Export orders (CSV)**.
- If some orders are ticked, only those are exported. Otherwise all orders currently shown.
- Optional **From / To** dates narrow it down by order date.
- Opens correctly in Excel and Google Sheets (UTF-8, Urdu names fine). Phone numbers and TIDs keep their leading zeros.
- Cancelled orders are included in the file (so your own records are complete); the status column shows them.
- Cells that begin with `= + - @` are protected, so a customer cannot plant a spreadsheet formula.

## 3. Reports tab (Admin → Reports)

Choose a period: **Today, Yesterday, 7 days, 30 days, This month, Last month, This year, All time, Custom**. Your choice is remembered.

You get:
- **6 summary cards** (sales, orders, average order, items sold, delivered, cancelled), each compared with the previous period of the same length.
- **Chart** of sales per day (per month when the period is longer than ~3 months) with a table below it.
- **Best-selling products** (switch between by units and by sales) with the most sold variant.
- **Sales by status, by payment method, top categories**, and **products in stock that did not sell** in the period.
- **Stock alerts**: out-of-stock and low-stock products, how many sold in the last 30 days and roughly how many days of stock are left.
- **CSV downloads** for sales per day/month, best sellers and stock alerts, and **Print report**.

### Low-stock alert
- Set the limit in the Reports tab (default **5**). A product with stock at or below it is "low".
- A red **badge** with the count appears on the *Reports* menu item, a banner shows on the dashboard, and the low/out-of-stock list is on the dashboard too.

## 4. How the numbers are counted (please read)

- **Sales** = the order total including delivery charge (`grand total`) of every order that is **not cancelled**. It counts orders when they are *placed*, not when the money arrives, so a pending advance order is already in sales. Use the status table to see how much is delivered.
- **Dates** use the time zone of the browser you open the admin in (set your computer to Pakistan time).
- There is **no cost price** in the store data, so the reports show sales, not profit.
- The panel now loads orders in pages, so stores with more than 1000 orders are reported correctly (up to 30,000 orders).

## 5. Limits

- Low-stock alerts are shown **inside the admin panel only** (badge, banner, list). There is no email or WhatsApp push.
- Printing uses the browser's print dialog; there is no barcode / QR on the label.
- Allow pop-ups/printing for your site if your browser blocks the print window.

## 6. Files to upload

Replace/add in your site folder (keep the same names):

```
app.js            (updated)
style.css         (updated)
print-admin.js    (NEW)
sales-admin.js    (NEW)
*.html            (only the ?v= cache number changed)
_source/          (readable sources, optional)
```

Then open the admin and press **Ctrl + Shift + R** once so the browser loads the new files.
