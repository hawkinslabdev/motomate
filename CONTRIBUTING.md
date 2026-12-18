# Contributing

Thank you for considering to helping me out. Please follow the steps below to get your local environment running; then submit a pull request to contribute. If you're more into planning features, please help me along planning features or joining discussions in (open) issues.

## Build

There are some trivial steps here:

### Prerequisites

* Node.js 24+
* npm 10+

### Setup

```bash
cd motomate && mkdir data
npm install
cp .env.example .env
npm run db:migrate
```

### Development

```bash
npm run dev          # Start dev server at http://localhost:5173
npm run check        # Svelte-check + TypeScript
npm run check:watch  # Watch mode
npm run lint         # ESLint + Prettier check
npm run format       # Auto-format with Prettier
npx svelte-check     # Run all checks
```

Before starting the development server, make sure to generate your database first:

#### Database

* **Schema**: `src/lib/db/schema.ts`
* **Migrations**: `./drizzle/`

```bash
npm run db:generate  # Generate migration from schema changes
npm run db:migrate   # Apply pending migrations
npm run db:studio    # Open Drizzle Studio (browser DB viewer)
```

For demo data, run `npm run db:seed-dev` on an empty database. It creates `admin@local.host` (password `motomate-dev-password`) with three vehicles and history from 2023 to today. The script refuses `NODE_ENV=production` and databases with other accounts. Invoke it with `--email <address>` to seed an existing account.

Manage accounts in the development database with the account CLI. Arguments follow `--`:

```bash
npm run cli -- user list
npm run cli -- user reset-password admin@local.host
npm run cli -- help
```

The CLI reads `DATABASE_URL` from `.env`. Tests for the CLI are in `src/tests/cli.test.ts`.

### Build & Preview

```bash
npm run build        # Production build → ./build/
npm run preview      # Preview production build locally
```

The build uses `@sveltejs/adapter-node` and is served through `server.js`. Production and preview startup run pending migrations before importing the SvelteKit handler or listening for requests. If migration fails, startup exits loudly instead of serving against an out-of-date schema. You can still run the same migration path directly with `node migrate.js`; keep `npm run db:migrate` and `node migrate.js` both working when changing migrations.

### Push Notifications

If you need to test push notifications locally, generate your own VAPID keys:

```bash
npx web-push generate-vapid-keys
```

Copy the generated keys into your `.env` as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
