# Payment status fix (30 Nov 2026)

## Problem
COD orders were showing as paid ("PREPAID" on labels, "Paid in advance" on invoices) because many were saved in the database as
`advance` (the `[COD - cash on delivery]` note was ignored when `payment_method` was filled with the default `advance`).

## What is true now (admin, invoice, packing slip, label, CSV, customer invoice page, e-mails, WhatsApp alert)

| Order type | Shows PAID when | Until then it shows |
|---|---|---|
| Cash on Delivery | status = delivered, or you press **Mark payment received** | **NOT PAID** - collect Rs. X |
| Advance (JazzCash/EasyPaisa/SadaPay) | you set status to confirmed / shipped / delivered, or press **Mark payment received** | **NOT VERIFIED / PENDING** |
| Online (gateway) | the gateway reports paid, or you press **Mark payment received** | **NOT PAID** |
| Any cancelled order | - | **CANCELLED** |

* Admin > Orders: every order has a chip at the top (`COD . NOT PAID`) and the Payment box says the same. A **Mark payment received** button appears while an order is unpaid.
* Label: COD = black "CASH ON DELIVERY Rs. X - NOT PAID - collect this amount". Paid = "PAID - do not collect any money". Advance not verified = "PAYMENT PENDING - do not dispatch".
* Invoice (admin print + customer page): "Payment status: ..." line and a coloured box with the amount.

## What to do (3 steps)
1. Upload the files of this zip to your hosting (replace the old ones). The version tag in the HTML files was bumped, so browsers load the new JS.
2. Supabase > SQL Editor: run `supabase-fix-payment-status.sql` once. It repairs the old COD orders and stops it happening again.
3. Redeploy the two e-mail / WhatsApp functions:
   `supabase functions deploy notify-customer notify-order --no-verify-jwt`

Editable sources are in `_source/`; minify with `esbuild _source/app.js --minify --charset=ascii --outfile=app.js` (same for `print-admin.js` and `invoice.js`).

## Repair: "invalid input syntax for type json" when placing an order
If orders fail with this message, run `supabase-fix-place-order-v2.sql` in the Supabase SQL Editor. `place_order_v2` now passes its values to `place_order()` by name
(also fixed in `supabase-payment-methods.sql` and `supabase-variants.sql`, so re-running those files is safe).
