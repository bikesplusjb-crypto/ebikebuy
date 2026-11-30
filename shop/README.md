# EbikeBuy Passport: shop app (Build 28)

The repair-counter app for Bikes Plus, at **ebikebuy.com/shop/**. It lives in this repo, so Render publishes it along with the rest of the site. There's no build step and nothing new to host.

Staff sign in and get: a dashboard, the repair queue, customers, bikes with passport codes and QR labels, repair tickets (inspection, estimates with versions, recorded approvals, change orders), parts and stock with a full history, search, a USB scanner box, printing and CSV export.

Data lives in **Supabase** (database and sign-in). Each shop's records are walled off from every other shop by database rules, not by the web page.

## What's NOT in this build

- **Customer-facing passport pages / public QR links.** QR labels work only inside the signed-in app. A public page needs its own design (expiring, revocable links that show only what the owner agreed to), so it isn't here.
- **Real customer approvals.** No texts, emails or e-signatures. Staff record what the customer said, marked "pilot simulation" everywhere.
- Photos/uploads, payments, billing, a privacy policy for the app. Use **test or made-up customers** until you've done the pilot checklist.

---

## One-time setup (about 20 minutes)

> **Already done for Bikes Plus (Nov 30, 2026):** the Supabase project `ebikebuy-passport` exists, files 001, 002 and 004 have been run, the security test passed 52/52 on it, and `config.js` is filled in. Only step 4 (sign-in URLs) is left. Steps 1–3 are kept here for setting up a fresh project.

### 1. Create the Supabase project
1. Go to **supabase.com**, sign in, and click **New project**. Name it `ebikebuy-passport`, pick a strong database password (keep it in your password manager; it never goes in any file) and choose the **East US** region.
2. Wait for it to finish setting up.

### 2. Create the tables (run 4 files, in this order: 001, 002, 004, then the 003 test)
1. In Supabase, open **SQL Editor** (left menu) → **New query**.
2. Open `shop/sql/001_schema_rls.sql` on GitHub, click **Raw**, select all, copy, paste into the editor, and press **Run**. You should see "Success. No rows returned."
3. New query again. Do the same with `shop/sql/002_build28.sql`. Again "Success".
4. New query again. Do the same with `shop/sql/004_tighten_permissions.sql` (removes access to a few internal functions; Supabase's security check asks for this).
5. New query again. Do the same with `shop/sql/003_rls_tests.sql`. This is the security test. The top row should say **"52 passed, 0 failed"** and every row below should say PASS. It cleans up after itself; nothing is left in your database.

   If anything says FAIL, stop and send me the screenshot.

### 3. Connect the app to Supabase
1. In Supabase: **Project Settings → API Keys** (or the **Connect** button at the top). Copy:
   - the **Project URL** (looks like `https://abcdefghijkl.supabase.co`), and
   - the **publishable** key (`sb_publishable_…`) or the legacy **anon public** key (starts `eyJ…`).
2. On GitHub, open `shop/config.js`, click the pencil, and replace the two placeholder values. Keep the quotes.
3. **Never** paste the `service_role` key, a `sb_secret_…` key or the database password anywhere in this repo. (`node tests/run.js` fails if one shows up.)

### 4. Sign-in settings
In Supabase: **Authentication → URL Configuration**
- **Site URL:** `https://ebikebuy.com/shop/`
- **Redirect URLs**, add: `https://ebikebuy.com/shop/` and `https://ebikebuy.com/shop/index.html`

Under **Authentication → Sign In / Providers → Email**, leave **Confirm email** on. New staff get a confirmation email before they can sign in.

### 5. Publish
Commit the `shop/` folder, `robots.txt` and `tests/run.js` to a branch, open a pull request, and merge it. Render publishes it in about a minute, the same as any other page. Then visit **ebikebuy.com/shop/**.

(The original Build 28 brief asked for Netlify. That would mean a second host for no gain, since Render already serves this repo. If you ever do want it separate, see `DEPLOY.md`.)

### 6. First sign-in
1. Click **Create account** with your own email, confirm it from your inbox, then sign in.
2. **Create shop** → "Bikes Plus". You're the owner.
3. **Settings** → set the default sales tax % (check with your accountant which lines are taxable; each estimate line has its own Taxable box).
4. Try **Settings → Open a new demo shop** to click around with made-up data. It is a separate shop marked DEMO and never touches the real one.

### Adding staff
**Settings → Create join code.** Staff make their own account, then enter the 12-character code. They join as **Front desk**; change their role in Settings. Press **New code** any time to stop the old code working.

---

## How a repair moves

`Checked in → Inspection → Estimate pending → Approved → (Waiting for parts ⇄ In progress) → Ready for pickup → Completed`

Cancel is allowed from any open step, and a cancelled ticket can be reopened (back to Checked in). Ready for pickup can go back to In progress. **Approved** can only be set by recording the customer's decision on the estimate. The database enforces these rules, not just the buttons.

- **Estimates** are drafts until you press *Lock & mark sent*. After that the lines can't change. Changes mean a new version, and the old one is kept and marked replaced.
- **Once approved, the estimate is never edited.** Extra work goes on a **change order** with its own lines and its own approve/decline.
- **Parts from stock** on an approved estimate become *planned* parts. Stock only goes down when someone presses **Take from stock**, and the same part can't be taken twice (the database refuses).
- **Stock counts** only change through Receive, Adjust or Take from stock, so the stock history always adds up.
- Nothing is deleted. Customers, bikes and stock items are **archived**. Tickets, approvals, stock history and the activity log are permanent.

## USB QR scanner
Any USB scanner that acts like a keyboard works. Click the dashed **Scan QR here** box (or press **F2**) and scan. It understands bike passport codes (`EBP-…`), ticket numbers (`12`, `#12`, `T-12`) and serial numbers. With or without the scanner's Enter suffix is fine. Print a bike's label from the bike page → **Print QR label**. The label shows only the code and the shop name, never the owner's details.

## Checks
```
node tests/run.js
```
This covers the existing site checks plus the shop app's rules: money math, that the status rules match the database, the double-deduction guard, scanner parsing, search, CSV safety, and no secret keys in browser files. The database security test is `sql/003_rls_tests.sql` (step 2.5).

## Rolling back
- **The web page:** in Render, open the site → **Events/Deploys** → pick the previous deploy → **Rollback**. Then revert the commit on GitHub too, or the next commit brings the change back.
- **The database:** 002 only adds things and converts Build 27 test data. If you need to start over during the pilot, make a fresh Supabase project and repeat steps 1 to 3. On a paid Supabase plan, turn on daily backups before real customer data goes in.

## Files
| File | What it is |
|---|---|
| `index.html` | The page and its styles |
| `app.js` | Screens and buttons |
| `logic.js` | Rules that don't need the internet: status moves, money math, scanner, search, CSV (tested by `tests/run.js`) |
| `config.js` | Your Supabase URL and public key |
| `sql/001_schema_rls.sql` | Build 27 tables (run first) |
| `sql/002_build28.sql` | Build 28: all new tables, rules, security and functions |
| `sql/003_rls_tests.sql` | Security and rules test, 52 checks, leaves nothing behind |
| `sql/004_tighten_permissions.sql` | Removes API access to internal functions (run after 002) |
| `PILOT_TEST_CHECKLIST.md` | Counter test plan before real customers |
| `DEPLOY.md` | Hosting notes (Render; Netlify alternative) |
| `CHANGELOG.md` | What changed |
| `CLAUDE_CODE_BUILD28.md` | The original Build 28 brief |
| `.env.example` | The two settings, for reference only (this app has no build step and doesn't read `.env`) |

Note: everything in this repo is publicly served by Render, including these SQL files and docs. That's fine: they hold no secrets, and the protection is the database rules.
