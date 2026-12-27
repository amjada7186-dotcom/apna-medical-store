# Private test deployment (Netlify free plan)

Project: `apna-medical-store-test`. Branch: `build/initial-app`. Test data only.

## One-time setup (in the Netlify dashboard)
1. Project configuration → Build & deploy → Link repository → GitHub → `amjada7186-dotcom/apna-medical-store`.
2. Set **Branch to deploy** to `build/initial-app`. Build settings come from `netlify.toml`.
3. Project configuration → Environment variables: add `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12+ characters, mark as secret).
4. Trigger a deploy. Netlify creates the database and applies the migration.
5. Check that visitor access requires a Netlify team login.

The first admin is created at the first staff login. Changing `ADMIN_PASSWORD` later does not change that account.

## Smoke test
1. `/admin/login`: sign in.
2. Categories, then CSV Import: upload `docs/test-products.csv`.
3. Products → Edit a test product → add an image.
4. `/login` with `9000000000`; the OTP is shown on screen (test mode).
5. Add to cart → checkout with a made-up address → cash on delivery.
6. Orders: confirm, process, pack, send out, complete.
7. Customer: My Orders → download invoice.
8. Upload a made-up image as a prescription and order the Rx test product.

## Limits of this environment
- Uploads are limited to 4 MB per file or ZIP.
- Images, prescriptions and all records are stored in the test database.
- The free plan has 300 credits a month shared by **all** projects in the team; if they run out, all pause.
- Each redeploy of this branch uses 15 credits.
