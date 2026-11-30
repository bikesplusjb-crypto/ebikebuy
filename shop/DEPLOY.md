# Deploying the shop app

## Render (what's used): nothing extra to set up
The shop app is plain files in `shop/` inside the ebikebuy repo. Render already publishes this repo as a static site (build command blank, publish directory `.`), so merging to `main` puts the app at `https://ebikebuy.com/shop/` within about a minute.

Before the first real use:
1. Supabase is set up and `sql/003_rls_tests.sql` shows 52 passed, 0 failed (README steps 1–3).
2. `shop/config.js` has your Project URL and publishable/anon key. No secret key.
3. Supabase → Authentication → URL Configuration lists `https://ebikebuy.com/shop/` (README step 4).
4. `node tests/run.js` passes.
5. Work through `PILOT_TEST_CHECKLIST.md` with made-up customers.

To preview before going live, open a pull request. If Render pull-request previews are turned on for the site, it builds a preview link. Add that preview URL to Supabase's Redirect URLs while you test.

## Netlify (only if you ever want the app on its own host)
1. Copy the `shop/` folder into a new GitHub repo, so `index.html` sits at the top of that repo.
2. Netlify → **Add new site → Import an existing project** → choose that repo.
3. **Build command:** leave blank. **Publish directory:** `.`
4. Deploy, then add the Netlify URL (e.g. `https://your-site.netlify.app/`) to Supabase → Authentication → URL Configuration (Site URL and Redirect URLs).
5. No environment variables are needed. The app reads `config.js` directly; there's no build step to inject them.

This file is setup instructions. It isn't proof that a deploy happened: check the live URL.
