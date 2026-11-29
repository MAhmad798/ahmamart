# AhmaMart — Online payment with automatic confirmation (Safepay)

**What changes:** until now every payment was manual (customer sends TID + screenshot, you check it). With a gateway switched on, the checkout shows **"Pay online (Card / Wallet)"**. The customer pays on the gateway's secure page; the moment the payment succeeds, the order becomes **paid + confirmed automatically** and the customer receives the *Order confirmed* email. Advance (TID + screenshot) and Cash on Delivery still work exactly as before — advance orders are still checked by you.

> ## ⚠️ Read this first — honest status
> The code is written and tested against a **simulated** Safepay. It has **not** been run against a real Safepay account, because that needs **your own merchant account and API keys**. Safepay may differ in small details (field names, states). So:
> 1. Do the whole setup with **sandbox** keys first and place a test order.
> 2. Switch on "Pay online" for customers only after the test order became *paid / confirmed* by itself.
> The code is safe by design: an order is marked paid **only** after our server asks Safepay directly and Safepay says "paid". If something does not match, the order simply stays unpaid (nothing is wrongly marked paid), and you can still confirm it by hand.

PayFast and JazzCash-merchant: the PayFast code (`payfast-create` / `payfast-webhook`) exists too and can be chosen in Admin → Payments, but it is equally untested and needs its own merchant account (see PAYMENTS-SETUP.md, Step 2). **Safepay is the recommended, simpler one.**

## Step 1 — Safepay account
1. Sign up at getsafepay.com as a merchant (they verify your business; this can take some days). Ask them which methods are enabled (cards, JazzCash, EasyPaisa, bank).
2. In the Safepay dashboard (sandbox first) copy the **Public key** and the **Secret key**.

## Step 2 — Supabase secrets
```
supabase secrets set SAFEPAY_PUBLIC_KEY=your_public_key SAFEPAY_SECRET_KEY=your_secret_key SAFEPAY_ENV=sandbox SITE_URL=https://ahmamart.com
```
`SAFEPAY_ENV` is `sandbox` (test, default) or `production` (real money). Change it only after a successful test.

## Step 3 — Deploy the two functions
```
supabase functions deploy safepay-create --no-verify-jwt
supabase functions deploy safepay-webhook --no-verify-jwt
```
(`--no-verify-jwt` is required: the website uses the public key and Safepay's server does not log in.)

## Step 4 — Database
Supabase → SQL Editor → paste **`supabase-gateway.sql`** → Run (after `supabase-payment-methods.sql`; safe to run again). You should see `OK - …`. It adds the on/off switch and the rule *"online + paid + still pending → confirmed"*.

## Step 5 — Webhook (recommended)
Safepay dashboard → Webhooks → add: `https://wfdedrzkqtndnqulvpos.supabase.co/functions/v1/safepay-webhook`
(The site also asks Safepay itself when the customer returns, so a missing webhook only makes confirmation a few seconds slower in rare cases — but keep it set for customers who close the tab.)

## Step 6 — Turn it on
Upload all files to your hosting. Admin → **Payments** → press **Check setup** (it must say ✅ and *sandbox*) → choose **Safepay** → **Save**.
Place a test order with the sandbox card details from Safepay. Expected result:
- the customer is sent to Safepay and back to your site with "Payment received — thank you!";
- Admin → Orders shows the order as 💳 Online · **paid**, status **confirmed**;
- the customer gets the *Order confirmed* email (needs `CUSTOMER-NOTIFICATIONS-SETUP.md`).

When all this works: set `SAFEPAY_ENV=production` with the live keys, redeploy nothing (secrets apply at once), and test once with a small real order.

## To switch it off
Admin → Payments → **Off — manual only** → Save. Customers go back to advance / COD immediately.

## How it works (security)
- The amount is always read from the database, never from the browser. Online payment is for **Pakistan** orders whose delivery charge is known; international orders (delivery "to be confirmed") use advance payment.
- `safepay-create` makes a Safepay payment (tracker), stores its number on the order and sends the customer to Safepay's page.
- `safepay-webhook` (called by Safepay, or by the site when the customer comes back) **asks Safepay for the real state** of the stored tracker. Only if Safepay reports it as paid, the order is marked `paid`; a database rule then sets `pending → confirmed`. Anything else sent to this function is ignored.
- Cancelled orders and orders already confirmed by hand are never changed by the rule.
- A customer who pays but closes the tab is still confirmed through the webhook. If neither arrives, the order stays *unpaid* — check it in the Safepay dashboard and confirm by hand.

## If something does not work
| Symptom | Fix |
|---|---|
| Admin → Payments says "not installed yet" | Run `supabase-gateway.sql`. |
| Check setup: "did not answer" | Deploy `safepay-create` (Step 3). |
| Check setup: "Missing setting(s)" | Set the listed secrets (Step 2). |
| Customer is sent back with "payment page did not open" | Check function logs: Supabase → Edge Functions → safepay-create → Logs (usually wrong keys / wrong `SAFEPAY_ENV`). |
| Paid in Safepay but order stays unpaid | Check logs of `safepay-webhook`; Safepay field names may differ — send me the log line and it is a small fix. Confirm that order by hand meanwhile. |
