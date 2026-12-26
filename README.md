# Apna Medical Store

Online pharmacy: customer website (installable PWA), admin dashboard and REST API.
Next.js, React, TypeScript, Tailwind CSS, PostgreSQL, Prisma.

See [docs/FEATURE_CHECKLIST.md](docs/FEATURE_CHECKLIST.md) for what is verified, untested or missing.

## Run it

Needs Node.js 22+ and PostgreSQL 14+.

```bash
npm ci
cp .env.example .env        # fill in DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD
set -a; . ./.env; set +a    # load the variables into your shell
npm run db:migrate
npm run db:seed             # creates the main branch and the first admin
npm run build && npm start  # http://localhost:3000, staff login at /admin/login
```

## Test it

Tests erase the database they run against. Its name must end in `_test`.

```bash
npm run build
export TEST_DATABASE_URL=postgresql://user:password@localhost:5432/apna_test
npm test
npx playwright install chromium   # once
npm run test:e2e
```

## Before going live

- Set `APP_ENV=production` and remove `OTP_DEV_MODE`.
- Connect an SMS gateway (`SMS_WEBHOOK_URL`); Indian SMS needs DLT registration. Add a per-IP limit on `/api/auth/otp/send` at your proxy so nobody can run up your SMS bill.
- Enter drug licence, pharmacist, GSTIN and UPI ID in the admin settings.
- Have the Privacy Policy and Terms (drafts) and your pharmacy compliance duties reviewed.
- Uploaded files are stored in PostgreSQL: include them in backups. Serverless hosts limit request size (often a few MB), so large ZIP imports need a normal Node server.

## API for the Android app

Same endpoints as the website, under `/api`. Log in with `POST /api/auth/otp/send` and `/api/auth/otp/verify`,
then send the returned `token` as `Authorization: Bearer <token>`. Money values are integer paise.
Routes are listed in `src/server/routes/`.
