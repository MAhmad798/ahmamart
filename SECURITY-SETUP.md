# AhmaMart — Security headers and admin access

## 1. What changed

### Security headers (hosting)
Every page and file is now sent with these headers (`vercel.json` for Vercel, `_headers` for Netlify / Cloudflare Pages — upload both, the host uses the one it understands):

| Header | What it does for you |
|---|---|
| **Content-Security-Policy** | The browser only loads scripts, data and frames from places you approved: your own site, Supabase (your project), the supabase-js library (jsDelivr), Google Analytics / Tag Manager, Meta Pixel, Cloudflare Turnstile. Stolen data cannot be sent to a stranger's server, and nobody can plant an extra `<object>`, `<base>` or foreign form. |
| **Strict-Transport-Security (HSTS)** | Browsers will only ever use https:// for your site (1 year). |
| **X-Frame-Options: DENY** (+ `frame-ancestors 'none'`) | Nobody can put your shop inside another website's frame ("clickjacking"). |
| **X-Content-Type-Options: nosniff** | Browsers do not guess file types. |
| **Referrer-Policy** | Other websites only see your domain name, not the full page address (order codes etc.). |
| **Permissions-Policy** | Camera, microphone, location, USB … are switched off for the site. |
| **Cross-Origin-Opener-Policy** | Separates your pages from pop-ups opened by other sites. |

**Honest limit:** the policy still allows `'unsafe-inline'` scripts, because the pages contain a few inline scripts (Analytics, theme) and the admin panel uses `onclick=` buttons. So it does not stop an attacker who finds a way to inject their *own inline* script. It does stop everything listed above. Removing `'unsafe-inline'` would need a rewrite of the admin buttons — possible later if you want.

### Admin access
- `ADMIN_KEY` (the "secret word" in the link) is **gone from the code**. Anything inside a web page's code can be read by anyone, so it was never a real secret and gave a false feeling of safety.
- Open the admin login with: `https://ahmamart.com/#admin` (the old `#owner-ahma-7k2` link no longer works). The address is not a secret — **nothing depends on hiding it any more**.
- The real protection (unchanged and now strengthened):
  1. Supabase login with your admin email + password, and the database check `is_admin()` on every admin table.
  2. **Login lock:** 5 wrong passwords → 10 minutes pause (in that browser). Supabase also limits attempts on its own server.
  3. **Auto sign-out:** 30 minutes without activity signs the admin out (a forgotten open panel on a shared or lost phone / computer).
  4. **2-step verification:** after the password the admin must type a 6-digit code from an authenticator app (section 6).

## 2. Setup
1. Upload all files to your hosting (the new `vercel.json` / `_headers` are in the folder). Vercel / Netlify apply them automatically on the next deploy. (GitHub Pages cannot send custom headers.)
2. **Test the headers:** open https://securityheaders.com and enter your address — you should see grade A or A+. Then browse the shop, add to cart, open checkout, open the admin (`/#admin`), place a test order. Nothing should look different.
3. Run **`supabase-security-check.sql`** (SQL Editor → Run). It changes nothing; it prints a table of checks. Fix anything marked **PROBLEM**; read the **REVIEW** lines once (check 6 shows who is admin — only *your* email should be there; check 7 / 8: a bucket holding payment screenshots must be private).

## 3. Strongly recommended in the Supabase dashboard (5 minutes, no code)
- **Authentication → Providers → Email:** if customers do not need accounts, switch **"Allow new users to sign up"** off. (If customers do log in, leave it on.)
- **Authentication → Sign In / Providers → Password:** minimum length 10+ and **"Prevent use of leaked passwords"** (if your plan has it).
- **Authentication → Rate limits:** keep the sign-in limits low.
- **Authentication → Attack Protection:** switch on **CAPTCHA** (Turnstile) for sign-in if you want a second wall at the login itself.
- Use a **long, unique admin password** (a password manager), and an email account with 2-step verification (login resets go there).
- Multi-factor (TOTP app) for the admin account: **done** — see section 6 below.

## 4. If something is blocked after deploying
Symptom: a feature suddenly does nothing and the browser console (F12) shows *"violates the following Content Security Policy directive"*.
- Quick relief: in `vercel.json` rename the key `Content-Security-Policy` to `Content-Security-Policy-Report-Only` (in `_headers` the same) and deploy. The site then works as before, and the console only *reports* what would be blocked.
- Permanent fix: add the website named in the message to the right place in the policy (`script-src` for scripts, `connect-src` for data requests, `img-src` for pictures, `frame-src` for embedded frames). If you add a new tool later (a chat widget, another pixel, a map), do this once.
- Known places that were checked: product photos from any https address, Supabase (data, storage, functions), Analytics / Pixel, Turnstile CAPTCHA, WhatsApp links, Safepay (the customer is *redirected* to its page, which the policy does not restrict) and PayFast (form posts to `*.apps.net.pk`). PayFast has not been tested live.

## 5. Things I did not change
- The Supabase **anon / publishable key** in the code is meant to be public (it only works within your database rules). Never put the **service-role key** or any secret in a website file — none is there.

## 6. Admin 2-step verification (authenticator app)

### What it is
After the admin email + password, the login now asks for a 6-digit code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, Authy, 1Password …). The code changes every 30 seconds. A stolen password alone no longer opens the admin panel.

### Turn it on (about 5 minutes, once)
1. Upload the new files to your hosting (`app.js`, all `.html` pages — they carry a new `?v=20261202a` so phones fetch the new script — and the other files in this folder).
2. Supabase dashboard → **Authentication → Sign In / Providers → Multi-Factor**: make sure **TOTP** is enabled (it is by default).
3. Open `https://ahmamart.com/#admin`, sign in with the admin email + password. Because no app is linked yet, the page shows a **QR code**: scan it with your authenticator app, type the 6-digit code, press **Verify**. This step cannot be skipped. **Also copy the "setup key" shown under the QR code into your password manager** — it is your backup if you lose the phone (you can add it to a new phone later).
4. Run **`supabase-admin-mfa.sql`** in the Supabase SQL Editor (once). This puts the same lock on the **database**: from now on `is_admin()` answers "yes" only for a session that passed password **and** code. Without this step the lock is only on the web page, and someone who knows the password could still talk to the API directly.
5. Run **`supabase-security-check.sql`** again — check 10 should say **OK**.

From then on, every admin login = password, then the 6-digit code.

### Good to know
- A saved login that has only the password (for example you signed in through the customer login page) does **not** open the admin panel; sign in again at `/#admin` and type the code.
- 5 wrong passwords **or wrong codes** → 10-minute pause (same lock as before).
- The admin is signed out after 30 minutes without activity (unchanged).
- If you run `supabase-create-admin.sql` again later (for example to change the admin email), it replaces `is_admin()` and the database lock disappears. Run `supabase-admin-mfa.sql` again afterwards. It is safe to run any number of times.
- Check 6 of the security check now shows your admin email from `is_admin_pw()` (your original admin function, renamed by the 2-step file).

### Lost the phone and have no backup key?
SQL Editor (put your admin email), then log in again — the page asks you to link a new app:

```sql
delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'you@example.com');
```

To switch only the database lock off (the page still asks for the code), see the comment block at the bottom of `supabase-admin-mfa.sql`.

### Not covered
- Customers' accounts have no 2-step verification; this is only for the admin.
- The email account that receives admin password-reset mails should also have 2-step verification (section 3).

