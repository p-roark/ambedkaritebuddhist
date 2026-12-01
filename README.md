# Ambedkarite Buddhist Community Website

Website of the Ambedkarite Buddhist Community of Canada (ABCC). Invite-only membership, events, donations, resources, a contact system and an admin dashboard — running on Cloudflare Workers.

- **Live:** https://www.ambedkaritebuddhist.org (`release` branch)
- **Preview:** https://ambedkaritebuddhist-preview.workers.dev (`dev` branch)

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS + shadcn/ui |
| Database | Cloudflare D1 (SQLite) via Drizzle ORM |
| Auth | Auth.js / NextAuth v5 (JWT; Google + optional email link) |
| Storage | Cloudflare R2 (event images) |
| Email | Gmail API (Workspace service account) |
| Hosting | Cloudflare Workers via OpenNext |
| Package Manager | pnpm |

> For full architecture details see [docs/architecture.md](docs/architecture.md).

---

## Getting Started

### Prerequisites

- Node.js 18+
- pnpm
- Cloudflare account with D1 and R2 configured (see `wrangler.toml`)

### Install

```bash
pnpm install
```

### Environment Variables

Copy `.env.example` to `.env.local` and fill in the values:

```bash
cp .env.example .env.local
```

Key variables:

```env
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=<min 32 chars>
ADMIN_EMAIL=your@email.com
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_DATABASE_ID=
CLOUDFLARE_D1_TOKEN=
```

### Run Locally

```bash
pnpm db:migrate:local   # first time: set up the local D1 database
pnpm dev                # Next.js dev server with emulated Cloudflare bindings
pnpm pages:dev          # build and run in the local Workers runtime
```

---

## Database

This project uses **Cloudflare D1** (SQLite) with **Drizzle ORM**.

```bash
# Apply migrations to local database
pnpm db:migrate:local

# Remote databases are migrated automatically by CI on deploy

# Generate a new migration after editing src/db/schema.ts
pnpm db:generate

# Open Drizzle Studio (visual DB browser)
pnpm db:studio
```

Schema is defined in `src/db/schema.ts`.

---

## Build & Deploy

```bash
# Build for Cloudflare Workers (what CI runs)
pnpm workers:build

# Type check
pnpm type-check

# Lint
pnpm lint

# Format
pnpm format
```

Deployment is automatic via GitHub Actions (`.github/workflows/deploy.yml`), which builds, applies D1 migrations and deploys:
- `dev` branch → preview
- `release` branch → live

Work on a feature branch, open a PR into `dev`, and release by merging `dev` into `release`.

---

## Testing

```bash
pnpm test --run    # Unit and route tests (Vitest)
pnpm test          # Watch mode
```

---

## Project Structure

```
src/
├── app/
│   ├── (main)/       # Site pages, member pages, admin dashboard
│   ├── (standalone)/ # Maintenance page
│   └── api/          # Route handlers
├── components/       # UI, layout, sections
├── db/               # Drizzle client + schema
└── lib/              # Auth, R2, utilities
migrations/           # SQL migration files
docs/                 # Architecture documentation
```

---

## Contributing

- Use TypeScript strictly — no `any` types
- Follow kebab-case for files, PascalCase for components
- Use conventional commits: `feat:`, `fix:`, `docs:`, `refactor:`
- Use `pnpm` — never npm or yarn
- Run `pnpm type-check`, `pnpm lint` and `pnpm test --run` before opening a PR

---

## Resources

- [Architecture & Technical Reference](docs/architecture.md)
- [Next.js Docs](https://nextjs.org/docs)
- [Cloudflare D1 Docs](https://developers.cloudflare.com/d1/)
- [Drizzle ORM Docs](https://orm.drizzle.team)
- [Auth.js Docs](https://authjs.dev)
- [OpenNext for Cloudflare](https://opennext.js.org/cloudflare)
- [shadcn/ui](https://ui.shadcn.com)
