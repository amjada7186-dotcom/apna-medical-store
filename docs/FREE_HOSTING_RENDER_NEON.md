# Free test hosting: Render + Neon

Test data only. No payment card is needed; if either site asks for one, stop.

## 1. Database (neon.com)
1. Sign up with GitHub and stay on the **Free** plan.
2. Create a project `apna-test`, region **Singapore**.
3. Connect → turn **Connection pooling off** → copy the connection string (`postgresql://...`). Keep it private.

## 2. Website (render.com)
1. Sign up with GitHub and allow Render to read the `apna-medical-store` repository.
2. New → **Blueprint** → choose the repository and the branch `build/initial-app`.
3. Enter when asked:
   - `DATABASE_URL`: the Neon connection string
   - `ADMIN_EMAIL`: your email
   - `ADMIN_PASSWORD`: a new password of 12+ characters
   - `SITE_PASSWORD`: a different password; the browser asks for it before showing the site (any user name)
4. Apply, and wait for **Live**. Open the `https://...onrender.com` address Render shows.

Automatic deploys are off. To update: **Manual Deploy → Deploy latest commit**.

## Build and start commands
- Build: `npm ci --include=dev && npm run build`
- Start: `npm run start:render` (applies migrations, checks all tables, then starts)

A service created by hand (not as a Blueprint) does not read `render.yaml`: set both under Settings.

## Limits
- The site sleeps after 15 idle minutes; the next visit takes about a minute.
- 750 free hours a month; 512 MB memory.
- Neon free: 1 GB storage, 100 compute hours a month. Images and prescriptions are stored there.
- Not for real customers.

## Smoke test
Follow the list in [TEST_DEPLOYMENT.md](TEST_DEPLOYMENT.md), using `docs/test-products.csv` and made-up details.
