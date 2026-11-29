# AhmaMart — Product pagination and optimized photos

Two problems fixed together:

1. **Every product was downloaded at once.** With 200+ products the home page had to fetch, build and keep hundreds of cards (and every photo of every product) before showing anything.
2. **Photos were not optimized.** One size for everyone, no `width` / `height`, old JPEG format.

## What changed for customers

| | Before | Now |
|---|---|---|
| Home page | every product of every category | one block per category with the **first 12**, loaded only when scrolled near; "View all N" opens the category |
| Category page / search | everything in one go | **24 products per page**, count ("Showing 24 of 187"), **Load more** button, plus automatic loading while scrolling (3 pages, then the button) |
| Sorting | none | Featured, Newest, Price low→high, Price high→low, Name A–Z |
| Back button | list restarted at the top | returns to the same place in the list |
| Product page | needed the whole catalogue | loads **only that product** (+ related products) |
| Cart | matched against the whole catalogue | only the cart's products are checked (fresh price and stock) |
| Photos on cards | one 800 px JPEG, extra photos always downloaded | **WebP**, a phone gets the 400 px file; extra photos are downloaded only when the card is touched / about to rotate |
| Page jumping | images without size | every `<img>` has `width` / `height` (+ skeleton cards of the real card height) so nothing moves while loading |
| First screen | wait for scripts, then data | the data requests start from a tiny script in `<head>`, in parallel with the scripts |

The page address keeps the position: `category.html?id=2&page=3&sort=price_asc`. "Load more" is a real link, so search engines can follow it.

## What you must do

1. Upload all files of this zip (replace `app.js`, `style.css`, the `.html` files; new: `images-admin.js`).
2. **Optional but recommended once you pass ~100 products:** run **`supabase-catalog.sql`** once (Supabase → SQL Editor → paste → Run). It only adds indexes (category, price, newest, search). The site works without it, just slower on big catalogues.
3. Open Admin → **Photos** → press **Optimize N photos** once. It converts the photos you uploaded before this update (original files are kept; past orders still use them). Keep the page open until it says *Finished*.
4. Hard-refresh once (Ctrl + Shift + R).

New photos need nothing: every product / category photo you upload from now on is converted automatically in the browser to WebP in 400 / 800 / 1200 px.

## How the photos work

* Uploaded as `name_400.webp`, `name_800.webp`, `name_1200.webp` (a photo is never enlarged, so a small photo may have fewer sizes). The saved address is the largest; the site rebuilds the `srcset` from it.
* Cards use `sizes="(max-width:560px) 50vw, 240px"`, the product page `100vw / 560px`.
* The first 4 cards of a page are eager with `fetchpriority="high"` (this is what the browser measures as the largest paint); everything else is `loading="lazy"`.
* Photos not stored in your Supabase storage (pasted web addresses) cannot be converted: they still work, with a single size.
* Browsers that cannot encode WebP (very old) fall back to JPEG in the same three sizes.

## Behaviour notes (please read)

* **Search** now runs in the database. Same rules as before (the whole phrase in the name, or every word found in the name / category path, with the synonym list like shoe = sneaker). One small difference: a word that merely *appears inside* a longer synonym no longer matches (for example "wallet" used to also show a product named "… Pack" because "backpack" is in the same synonym group).
* **"Just for you"** shows the 12 newest in-stock products; **Super Deals** picks the biggest discounts among the 18 newest discounted products.
* **Ordering inside a category** is unchanged by default (oldest first, "Featured"). Pick "Newest first" from the Sort box.
* **Admin** still loads everything (needed for stock, reports and editing), 1000 rows per request, so it is fine up to tens of thousands of products. The product list in the admin is not paged.
* Reports, printing and CSV work as before.
* Counts next to category names in the search suggestions were removed (a count needs a database query per category).

## Tested

Simulated shop with 300 products: no product query without a limit; home loads 42 cards instead of 300; 24 per page with Load more / auto-load / deep link `?page=3` / sort; database search matches the old search on 20 test words (1 intended difference, above); product, cart (deleted product removed, a network error never empties the cart), Back-button position; photo converter (2400 px → 400/800/1200 WebP, never enlarged, real WebP output); images get the right `srcset` file on a phone; the admin optimizer converts and re-points products, extra photos and categories. Not tested against your live Supabase project, Safari / iOS or a real phone.
