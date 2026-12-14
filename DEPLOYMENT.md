# Deploy WARROOM to Vercel

WARROOM stores room state in PostgreSQL through Prisma. Local JSON files are not used for production, so every Vercel function instance reads and updates the same room records.
Anonymous player identities use a random, HTTP-only browser cookie; the server stores only a hash of the session token in PostgreSQL and does not trust player IDs sent by the browser.

## 1. Create a hosted PostgreSQL database

Create a PostgreSQL database through the Vercel Marketplace (for example, Neon). The database must provide:

- A pooled connection string for application traffic.
- A direct connection string for Prisma migrations.

Add these environment variables to the Vercel project:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Pooled PostgreSQL URL |
| `DIRECT_URL` | Direct PostgreSQL URL |

Use the same URLs locally in `.env`, based on [.env.example](./.env.example). Keep credentials out of source control.

## 2. Configure deployment environments

The Vercel build command is configured as `npm run vercel-build`. It runs `prisma migrate deploy` before building the app. Make sure both database variables are available during the build.

Configure a separate database and matching `DATABASE_URL` / `DIRECT_URL` for Preview deployments. This prevents a preview build from applying schema migrations to the Production database.

## 3. Deploy

Push the project to the Git provider connected to Vercel, or deploy it with the Vercel CLI. On installation, `postinstall` generates Prisma Client. Each deployment applies checked-in migrations before building.

For local development, create `.env` from `.env.example`, then run:

```bash
npm run db:migrate
npm run dev
```

Room state updates are synchronized by the app's polling interval. The database is the shared source of truth across browser sessions and Vercel instances.
Players keep their identity on the same browser for up to one year; this MVP does not include account registration or cross-device recovery.
