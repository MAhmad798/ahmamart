# AhmaMart — Protection against fake orders / spam

Before: anyone (or any bot) could place unlimited fake orders — there was no limit and no CAPTCHA at checkout (only reviews and returns had one). Now orders are protected **inside the database**, so the rules apply to **every** order, even if somebody skips your website and calls the order function directly with the public key.

## What is checked on every new order
| Check | Default | What happens |
|---|---|---|
| Blocked list | — | A blocked phone number or blocked connection cannot order. |
| Fake phone numbers | — | Fewer than 10 digits, `0000000000`, `1234567890` … are refused. |
| Same connection (internet address) | 8 per hour, 25 per day | Extra orders are refused. (Mobile networks share one address between many people, so these numbers are generous.) |
| Same phone number | 5 per day | Extra orders are refused. |
| Pending orders of one phone number | 3 at a time | A 4th order is refused until you confirm / cancel the others. This also stops bots from "locking up" your stock. |
| Duplicates | same phone + same products within 10 minutes | Refused (double clicks, refreshes, repeating bots). |
| Hidden trap field in the form | — | Simple form-filling bots give themselves away and nothing is sent. |
| CAPTCHA (optional) | Off | See below. |

A refused order is **not saved and takes no stock**. The customer sees a clear message with a WhatsApp link, and their details stay in the form. You, logged in as admin, are never limited. The customer's internet address itself is **not** stored — only an anonymous fingerprint of it, which is used to count orders and to block a sender.

## Setup (5 minutes)
1. Supabase → SQL Editor → paste **`supabase-order-guard.sql`** → Run (safe to run again). You should see `OK - order spam protection installed`.
2. Upload all files in this folder to your hosting.
3. Admin → **Spam guard**: check the limits (change them if you like) and press **Save**. That's it — protection is ON by default.

## Blocking someone
- In **Admin → Orders**, press **🚫 Block as spam** on a fake order. The phone number and the sender's connection are blocked, and the order is cancelled if it is still pending.
- Or add a number by hand in Admin → Spam guard → *Blocked customers*. **Unblock** removes it.

## Optional: CAPTCHA (Cloudflare Turnstile, free)
Turn this on only if bots still get through. It is enforced by the database: while it is on, an order is accepted only after the visitor solved the check (usually invisible).
1. Cloudflare dashboard → **Turnstile** → *Add widget* (domain: your website). Copy the **Site key** and the **Secret key**.
2. Set the secret and deploy the function:
   ```
   supabase secrets set TURNSTILE_SECRET=your_secret_key
   supabase functions deploy order-captcha --no-verify-jwt
   ```
3. Admin → Spam guard → paste the **site key**, choose *Cloudflare Turnstile*, and press **Check CAPTCHA setup**. It must show ✅ for the secret **and** ✅ "The database and the function see your connection the same way". If you do not get both ✅, **do not switch it on** (customers could not order).
4. Press **Save** (you are asked to confirm). Place a test order from your phone (mobile data, not the same Wi-Fi) to be sure.

To switch the CAPTCHA off again: Admin → Spam guard → CAPTCHA: Off → Save (immediately effective).

## Good to know / limits
- **Honest status:** the database rules are tested on a real PostgreSQL. The CAPTCHA part is tested with a simulated Cloudflare — it has not been run against your real Turnstile widget, so do the test order in step 4.
- Customers behind **shared internet** (some mobile networks, offices, hostels) share one connection address. If a genuine customer says "orders are refused", raise the per-connection limits in Admin → Spam guard.
- **Not covered here:** the payment-screenshot upload (advance payment) and the newsletter / contact forms have their own, separate exposure. If you see abuse there, tell me and I will add the same protection.
- A spammer who types **someone else's email** can still cause that person to receive one "order received" email per allowed order — the limits above keep this small. Use **Block as spam** to stop repeats.

## If something does not work
| Symptom | Fix |
|---|---|
| Admin → Spam guard says "not installed yet" | Run `supabase-order-guard.sql`. |
| Customers cannot order after switching the CAPTCHA on | Admin → Spam guard → CAPTCHA: Off → Save. Then check Step 3 above. |
| Check says "function did not answer" | Deploy `order-captcha` (Step 2). |
| Check says the two see the connection differently | Keep the CAPTCHA off; the limits still protect you. |
| A genuine customer is refused with "many orders from your connection" | Raise the limits, or unblock them. |
