# AhmaMart — Messages to your customers (email + invoice)

Until now only **you** got an alert (WhatsApp). With this feature the **customer** automatically gets:

| When | Email the customer receives |
|---|---|
| Order placed | **Order received + invoice** (items, delivery charge, total, address, payment, order code) |
| You set status → *confirmed* | **Order confirmed** |
| You set status → *shipped* | **Dispatched** — with the **courier name and tracking number** |
| You set status → *delivered* | **Delivered** (+ link to request a return) |
| You set status → *cancelled* | **Cancelled** |

Every email has *Track your order* and *View invoice* buttons and a WhatsApp link. Customers can also open / print / save their **invoice as PDF** any time at `invoice.html` (they enter order code + phone), from **My orders**, **Track order** and the order receipt.
An **SMS** can be added too (optional, see section 6).

## 1. One-time setup — 4 steps

### Step 1 — Email service (Resend)
The emails are sent through [Resend](https://resend.com) (it has a free plan; check their site for the current limits).
1. Create a Resend account → **Domains** → **Add domain** → `ahmamart.com`. Resend shows a few DNS records (SPF / DKIM). Add them where you bought the domain, then press **Verify**. (Without a verified domain, emails can only be sent to your own address.)
2. **API Keys** → create a key (permission: *Sending access*) and copy it.

### Step 2 — Supabase secrets
In a terminal (inside the project, with the Supabase CLI logged in):
```
supabase secrets set RESEND_API_KEY=re_xxxxxxxx
supabase secrets set MAIL_FROM="AhmaMart <orders@ahmamart.com>"
supabase secrets set MAIL_REPLY_TO=helloahmamar@gmail.com
supabase secrets set NOTIFY_SECRET=choose-a-long-random-word
```
`MAIL_FROM` must use the domain you verified. `MAIL_REPLY_TO` is where customer replies arrive. Optional: `SITE_URL` (default https://ahmamart.com), `STORE_WHATSAPP` (default 923296063123), `STORE_ADDRESS`.

### Step 3 — Deploy the function
```
supabase functions deploy notify-customer --no-verify-jwt
```

### Step 4 — Database
Supabase → **SQL Editor** → paste **`supabase-customer-notify.sql`** → **Run** (once; safe to run again). You should see `OK - customer notifications installed`.
Then upload all the files in this folder to your hosting.

### Test it
Open this address in your browser (replace the values) — you should receive a sample dispatch email:
```
https://<your-project>.supabase.co/functions/v1/notify-customer?test=<NOTIFY_SECRET>&to=your@email.com
```
Then place a real test order with your own email and change its status in the admin panel.

## 2. In the admin panel (Orders)
Each order card has a new **📨 Messages to the customer** box:
- **Chips** show what was already emailed (green ✓), what failed (red, hover to see why) or was not sent (e.g. the customer left no email).
- **Courier & tracking:** type the courier (TCS, Leopards, …) and the tracking number, press **Save**, *then* set the status to **shipped** — the dispatch email includes them. (If you mark an order shipped without them, you are asked first.) If you add tracking later, press **Send / re-send email → Dispatched**.
- **Send / re-send email:** pick any message and send it again (e.g. after correcting a wrong email address).
- **💬 WhatsApp customer** now opens a ready-written message that matches the order's status (confirmed / dispatched with tracking / delivered …).

The customer's **Track order** page also shows the courier and tracking number.

## 3. Good to know
- Each message is sent **once** per order (changing the status back and forth does not spam the customer). Only the admin can re-send on purpose.
- Orders placed **without an email address** are skipped (the chip says so) — use the WhatsApp button for those.
- If the email service is down or misconfigured, **the order and the status change are still saved**; the failure shows on the order card and in the function logs (Supabase → Edge Functions → notify-customer → Logs).
- The confirmation email goes out a few seconds after the order (so the email, address, delivery charge and payment details are saved first).
- Your own WhatsApp order alert (`notify-order`) is unchanged.
- The invoice page is private: it needs the order code **and** the phone number used for the order, and it is not indexed by Google.
- Edit the wording in `supabase/functions/notify-customer/index.ts` (function `copyFor`) and deploy again.

## 4. Order of the SQL files
`supabase-delivery.sql` and `supabase-customer-notify.sql` can be run in any order (both define the same `track_order`). Run `supabase-returns.sql` after them if you use returns.

## 5. If something does not work
| Symptom | Fix |
|---|---|
| Chip says *failed — Resend: 403 … domain is not verified* | Finish Step 1 (verify the domain) and make sure `MAIL_FROM` uses it. Then **Send / re-send**. |
| Chip says *failed — Email is not configured* | Step 2: set `RESEND_API_KEY` and `MAIL_FROM`, then deploy again. |
| Nothing is sent and no chip appears | Step 3 (function not deployed) or Step 4 (SQL not run). Check the function logs. |
| *Could not reach the email function* in admin | Deploy with `--no-verify-jwt` exactly as shown. |

## 6. Optional: SMS
SMS is **off** unless you set these secrets (it uses Twilio and costs money per message; delivery to Pakistani numbers and sender names depend on Twilio / operator rules, so please test with your own number first):
```
supabase secrets set TWILIO_SID=ACxxxx TWILIO_TOKEN=xxxx TWILIO_FROM=+1xxxxxxxxxx
```
After that, the same events also send a short SMS to the customer's phone. Most shops are fine with email + the WhatsApp button, so you can skip this.
