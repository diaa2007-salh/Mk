# MK Fashion

Foundation for the MK Fashion storefront and staff operations app.

## Requirements

- Node.js 20.9 or later
- PostgreSQL 14 or later
- Upstash Redis for production rate limiting

## Local setup

1. Copy `.env.example` to `.env` and set a local PostgreSQL `DATABASE_URL`, a random `AUTH_SECRET` (at least 32 characters), and `APP_ORIGIN=http://localhost:3000`.
2. Install the exact locked dependencies with `npm ci`.
3. Generate the Prisma client with `npm run db:generate`, validate it with `npm run db:validate`, and apply migrations to a local development database with `npm run db:migrate`.
4. Seed baseline roles, branches, products, variants, and stock with `npm run db:seed`. This does not invent administrative-area records.
5. Start the app with `npm run dev`.
6. Run `npm run env:check`, `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` before deployment.

The development/test seed creates sample products and stock; production seed runs skip these samples. An initial owner is created only when both `SEED_OWNER_EMAIL` and `SEED_OWNER_PASSWORD` are set. No default credentials are provided. The Algeria administrative-area seed is an import pipeline only: it intentionally contains no wilaya/commune rows until a current authoritative dataset, license, revision, and checksum have been verified and recorded in `prisma/seed-data/algeria/README.md`.

## Checks

- `npm run env:check` validates runtime environment configuration.
- Development and test may use `http://localhost` for `APP_ORIGIN`; production requires an HTTPS origin. Redis URL and token must be configured together. Production requires both; development/test may omit both and use the documented process-local rate-limit fallback.
- `npm run db:validate` validates the Prisma schema.
- `npm run typecheck`, `npm run lint`, and `npm test` run static and unit checks.
- `TEST_DATABASE_URL` must point to a dedicated database with `test` in its database name before `npm run test:integration`. That suite truncates the database.
- For Playwright: run migrations and `npm run db:seed` against that same test database, set `SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD`, then run `npm run test:e2e:prepare` and `npm run test:e2e`. Install the browser once with `npx playwright install chromium`.

## Separate PostgreSQL test database

Create a disposable PostgreSQL database whose database name contains `test`, for example `mk_fashion_test`. Never point `TEST_DATABASE_URL` at a development or production database; the integration suite truncates tables.

1. Start PostgreSQL locally and create the database.
2. Set `TEST_DATABASE_URL` to the test database connection string.
3. Set `DATABASE_URL` to the same test connection string for migration and seed commands.
4. Set `AUTH_SECRET` to a test-only value of at least 32 characters.
5. Set `SEED_OWNER_EMAIL` and `SEED_OWNER_PASSWORD` only when running Playwright seed/setup.
6. Run `npm run db:validate`, `npm run db:generate`, `npm run db:migrate`, and `npm run db:seed`.
7. Run `npm run test:integration` for the 12 PostgreSQL integration tests.

Optional Redis credentials may be omitted for local test and development; the process-local limiter is used. Cloudinary credentials are required only for product-image upload tests or real image management.