# Architecture & Technical Reference

> **For AI agents and developers:** how the website is built, deployed and connected. Read this before making changes. Last reviewed December 2026 (migrations up to `0035`).

---

## Table of Contents

1. [Tech Stack Overview](#tech-stack-overview)
2. [Cloudflare Infrastructure](#cloudflare-infrastructure)
3. [Branches, Environments & Deployment](#branches-environments--deployment)
4. [Project Structure](#project-structure)
5. [Database](#database)
6. [Authentication](#authentication)
7. [Members and registration](#members-and-registration)
8. [Address search](#address-search)
9. [Emailing members](#emailing-members)
10. [Board election nominations](#board-election-nominations)
11. [API Routes](#api-routes)
12. [Storage](#storage)
13. [Environment Variables & Secrets](#environment-variables--secrets)
14. [Local Development](#local-development)
15. [Key Utilities & Patterns](#key-utilities--patterns)
16. [Database Schema Quick Reference](#database-schema-quick-reference)
17. [Common Gotchas](#common-gotchas)

---

## Tech Stack Overview

| Layer | Technology | Notes |
|---|---|---|
| Framework | Next.js 16 (App Router) | React 18 |
| Language | TypeScript (strict) | |
| Styling | Tailwind CSS | Design tokens in `tailwind.config.ts` |
| Hosting | **Cloudflare Workers** (free plan) | Built with **OpenNext** (`@opennextjs/cloudflare`) |
| Database | Cloudflare D1 (SQLite) | via **Drizzle ORM**; schema in `src/db/schema.ts` |
| Storage | Cloudflare R2 | Event images and cover images |
| Auth | Auth.js / NextAuth v5 (beta) | JWT sessions; Google + optional email sign-in link |
| Email | Gmail API | Google Workspace service account with domain-wide delegation |
| Testing | Vitest | Route and library tests use an in-memory SQLite D1 stand-in (`src/test/sqlite-db.ts`) |
| Lint | ESLint 9 (flat config) | `eslint.config.mjs`, extends `eslint-config-next` |
| Package manager | pnpm | Never npm or yarn |

Not used (despite older notes): Vercel, Cloudflare Pages / `next-on-pages`, PostgreSQL, Prisma, Stripe, Cloudinary, Resend. The `prisma/` folder is **legacy and unused**.

---

## Cloudflare Infrastructure

There is no Node.js server: the OpenNext build (`.open-next/worker.js`) runs as a Cloudflare Worker, with static files served from the `ASSETS` binding.

| Binding | Resource | Purpose |
|---|---|---|
| `DB` | D1 `ambedkaritebuddhist` | Preview database |
| `DB-PROD` | D1 `ambedkaritebuddhist-prod` | Live database |
| `EVENT_IMAGES` | R2 `ambedkaritebuddhist-images` | Preview images |
| `EVENT_IMAGES_PROD` | R2 `ambedkaritebuddhist-images-prod` | Live images |
| `ASSETS` | `.open-next/assets` | Static files |

Both deployments share one `wrangler.toml`. The **`DEPLOYMENT`** variable on the worker chooses the resources: `prod` → `DB-PROD` / `EVENT_IMAGES_PROD`, anything else → `DB` / `EVENT_IMAGES` (see `src/db/index.ts`, `src/lib/r2.ts`). `DEPLOYMENT=prod` is set on the live worker in the Cloudflare dashboard, not in `wrangler.toml`.

Workers Logs are on (`[observability]`), showing per-request CPU time and errors in the dashboard.

### Free-plan limits shape the code

A request may make about **50 outgoing requests (subrequests) and 50 D1 queries**, with limited CPU time. Anything bulk — sending email to many members, batch updates — must be split into batches that the browser drives with repeated calls (see [Emailing members](#emailing-members)).

### Accessing bindings

Always inside a request handler, never at module level:

```ts
import { getDb } from '@/db'
import { getEventImagesBucket } from '@/lib/r2'

export async function GET() {
  const db = getDb()                    // picks DB or DB-PROD
  const bucket = getEventImagesBucket() // picks EVENT_IMAGES or EVENT_IMAGES_PROD
}
```

Routes use `export const dynamic = 'force-dynamic'`. They do **not** use `runtime = 'edge'`; OpenNext runs the Node.js runtime on Workers with `nodejs_compat`.

---

## Branches, Environments & Deployment

| Branch | Deploys to | Database |
|---|---|---|
| `dev` (default) | Preview — `ambedkaritebuddhist-preview.workers.dev` | `DB` |
| `release` | Live — `www.ambedkaritebuddhist.org` | `DB-PROD` |

Workflow:

1. Branch from `dev` (`feat/…`, `fix/…`, `chore/…`) and open a PR into `dev`.
2. Merging into `dev` deploys the preview site.
3. Releasing is a PR merging `dev` into `release`.

GitHub Actions (`.github/workflows/deploy.yml`) on every push to `dev` or `release`: `pnpm install --frozen-lockfile` → `pnpm workers:build` → apply D1 migrations to the matching database → `wrangler deploy`. **Migrations are applied automatically**, before the new code goes live, so every migration must be safe to run against the old code too (add columns/tables; don't drop or rename in the same release).

There is no `main` branch.

---

## Project Structure

```
src/
├── app/
│   ├── (main)/              # Site pages with header/footer
│   │   ├── page.tsx         # Home
│   │   ├── about/ ambedkar/ contact/ donations/ events/ gallery/ resources/
│   │   ├── join/            # Invite-link registration (/join?code=…)
│   │   ├── auth/            # /auth/login, /auth/email-link
│   │   ├── profile/ family/ # Member pages
│   │   ├── dashboard/       # Admin dashboard (tabs)
│   │   └── under-construction/
│   ├── (standalone)/        # Pages without site chrome (maintenance)
│   ├── api/                 # Route handlers (see API Routes)
│   ├── robots.ts, sitemap.ts, layout.tsx
├── components/
│   ├── admin/               # Dashboard panels (members, features, email, …)
│   ├── auth/                # Gates, registration form, address search
│   ├── layout/              # Header, navigation, footer, donate modal
│   ├── providers/ sections/ ui/
├── db/                      # getDb() and the Drizzle schema
├── lib/                     # Server and shared logic (+ *.test.ts next to it)
├── test/                    # Vitest setup and SQLite D1 stand-in
├── middleware.ts            # Maintenance / under-construction routing
└── env.d.ts                 # Cloudflare binding types
migrations/                  # D1 SQL migrations (0001…0035)
docs/                        # This file and design notes
```

---

## Database

- **Cloudflare D1** (SQLite) with **Drizzle ORM**. `src/db/schema.ts` is the source of truth.
- Migrations are plain SQL in `migrations/`, applied by Wrangler (`wrangler d1 migrations apply`). Number new ones sequentially (`0034_…sql`).
- JSON values are stored as text; parse and validate them before use.

```bash
pnpm db:migrate:local        # local D1 (miniflare)
pnpm db:migrate:remote-dev   # preview D1 (normally done by CI)
pnpm db:migrate:remote-prod  # live D1 (normally done by CI)
pnpm db:generate             # draft a migration from schema.ts changes
pnpm db:studio               # Drizzle Studio
```

---

## Authentication

### Technology

- **NextAuth.js v5 (beta)** — `next-auth@5.0.0-beta.30`
- **Strategy:** JWT (no database sessions — `jwt` strategy is required for edge runtime)
- **Providers:** Google OAuth (requires env vars) + `email-link` (one-time links emailed to members; behind the "Email sign-in link" feature switch, off by default)

### Configuration

`src/lib/auth.ts` — full NextAuth config with:

- **signIn callback:** Allows Google or a verified email link, always with an email
- **jwt callback:** Fetches user role and membership from D1 and adds to token
- **session callback:** Maps JWT token fields to the `session.user` object

### Session Shape

```ts
session.user = {
  id: string
  email: string
  name: string
  image?: string
  role: 'ADMIN' | 'LEADER' | 'MEMBER' | 'STUDENT'
}
```

### Admin Authorization

Use `requireAdmin()` from `src/lib/admin-auth.ts` in any admin API route:

```ts
import { requireAdmin } from '@/lib/admin-auth'

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request)
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  // admin.email is available
}
```

Admin status is determined by:
1. `ADMIN_EMAIL` environment variable match, OR
2. `role = 'ADMIN'` in the `users` D1 table

### Auth Routes

- Sign-in page: `/auth/login`
- NextAuth handler: `/api/auth/[...nextauth]`
- Email sign-in link: `POST /api/sign-in-link` emails a one-time link (only to an existing account's email, or to a new person arriving from a valid invite link; the reply is the same either way). The link opens `/auth/email-link`, whose "Sign in" button calls the `email-link` provider. Links are stored hashed in `SignInLink`, expire after 15 minutes, work once, and are limited to 3 per email per 15 minutes and 10 per network address per hour (`src/lib/email-sign-in.ts`).
- Either way of signing in reaches the same account: the jwt callback looks the member up by email.
- Membership is by invitation: a signed-in user with no account and no valid invite is blocked. Invitees register at `/join?code=…` (see Members and registration).

---

## Members and registration

Membership is **by invitation**.

1. An admin creates an invite code (Dashboard → Referral Codes) for 1–300 people. Links look like `/join?code=BHIM-XXX-XXXX` (`src/lib/referral.ts`).
2. The invitee signs in (Google or email link) and completes the registration form: name, Canadian phone (stored as `416-555-0123`), address, residency status, required 18+ confirmation, optional board/committee interest, and required consent linking to `/about#purposes`. The accepted consent version is stored per member (`src/lib/registration-config.ts`).
3. Existing members complete the form at their next sign-in; admins skip it.
4. Validation lives in `src/lib/registration.ts` (shared by client and server) and `src/lib/registration-server.ts`.

New Canadian area codes go in `CANADIAN_AREA_CODES` in `src/lib/registration-config.ts`.

### Feature switches

Dashboard → Features stores switches in D1 (`src/lib/feature-flags.ts`, `feature-flags-server.ts`); they apply immediately. Defaults: event registration **off**, family members **off**, new member registration on, donations on, photo uploads on, address search on, email sign-in link **off**, delete deactivated members **off**, board election nominations **off**.

### Email senders

Settings → Email holds the organization email plus an optional sender per purpose (registrations, contact messages, member announcements, sign-in links, donations, events, elections, family invites). A blank purpose falls back to the organization email. Senders must be real Workspace mailboxes, not groups or aliases. The Donations address is also the e-Transfer address shown on the donate forms.

---

## Address search

Registration and profile forms have a "Find your address" box (`src/components/auth/address-search.tsx`), behind the **Address search** feature switch (on by default). It calls `GET /api/address-search?q=…` (signed-in users only), which asks the Government of Canada Geolocator (Natural Resources Canada, `https://geolocator.api.geo.ca`, free, no key) and keeps only house-number street addresses (`src/lib/address-search.ts`). Picking one fills street, city and province; the Geolocator has no postal codes, so members still type the postal code. Street, city and province are read-only and filled by picking a result. Members whose address isn't found choose **"Can't find your address? Type it in instead"**, which unlocks the fields; the fields also unlock when the Geolocator can't be reached. On save the server looks a new or changed address up again (`src/lib/address-verification-server.ts`) and stores `User.addressVerifiedAt`: the date if the Geolocator knows it, otherwise null (**not verified**, shown to admins). Addresses are never refused for not being found; at registration an older unverified address is looked up again, on profile edits an unchanged one is left as is. Admin edits are saved unverified. Every value still goes through the form checks in `src/lib/registration.ts`.

---

## Emailing members

Dashboard → **Email Members** (admins only, `src/components/admin/member-emails/`): pick a template, edit the subject and message, choose active members (filters: all, registered, board/committee interest; search), preview as the first chosen member, send a test to yourself, then send. Templates live in `EmailTemplate` (four starters seeded by migration 0033) and are edited in the same tab. Messages are plain text with `{{first_name}}`, `{{name}}` and `{{org_name}}` filled per member; `[CAPITALS IN BRACKETS]` blanks are flagged before sending (`src/lib/member-email.ts`).

Sending (`src/lib/member-emails-server.ts`) copies the recipients into `MemberEmailRecipient` when the email is created, then `POST /api/admin/member-emails/:id/send` sends the next batch of 15 (a free-plan Worker may make 50 outgoing requests and 50 database queries per request); the dashboard calls it until nothing is pending. Each batch first claims its recipients, so two windows never email the same person; claims left by an interrupted request are retried after 10 minutes. Failed recipients keep their error and can be retried; interrupted emails can be resumed from **Sent emails**. Emails go from the **Member announcements** address in Settings → Email. Gmail access tokens are reused per sender for 45 minutes (`src/lib/email.ts`).

**Attachments** (`src/lib/email-attachments.ts`, `attachment-picker.tsx`): up to 3 files, 5 MB in total (PDF, JPG, PNG, Word, Excel, PowerPoint). The browser base64-encodes each file (76-character lines) and uploads the text to `POST /api/admin/member-emails/attachments`, which checks the extension and the file's first bytes and stores it privately in R2 under `email-attachments/<id>` (refused by `/api/events/image`). The email record keeps the list in `MemberEmail.attachments` (migration 0036). Emails with files are sent as multipart messages through Gmail's upload endpoint (raw message, no second base64 pass), in batches of 5; encoding in the browser keeps Worker CPU low. Files used by a created email stay in R2 so sending can resume or retry; files removed before sending are deleted.

---

## Board election nominations

Behind the **Board election nominations** feature switch (off by default). Wording of the form and declarations comes from the Election Commissioners (`src/lib/elections.ts`); bump `DECLARATIONS_VERSION` if declarations change.

**Who does what**

| Who | Where | Can |
|---|---|---|
| Admins | Dashboard → Elections (`src/components/admin/elections-panel.tsx`) | Create the election (title, page text, thank-you message, open/close times in Toronto time, status), add positions, choose Commissioners, keep the approved voters' list. Admins do **not** see candidate details. |
| Approved voters | `/elections` | Submit one nomination per election, read-only afterwards. |
| Election Commissioners | `/elections/review` | See every nomination (incl. phone), set status (Submitted, Eligible, Not eligible, Withdrawn) and a private note, **edit a candidate's details** (position, ballot name, phone, city, profile texts, replacement photo; same rules as the form, required reason, logged as `details_edited` with before/after; old photo kept in R2; not once the election is completed), export CSV, download photos as a ZIP, publish candidates, complete the election with a note. Commissioners are named members in `ElectionCommissioner`; being an admin is not enough. |
| Signed-in members | `/elections/candidates` | After publishing: ballot name, city, profile and photo of **Eligible** candidates only. |

**Election lifecycle.** Draft (hidden) → Active (nominations open between the open/close times) → **Completed** by the Commissioners on `/elections/review`, with a required internal note (`Election.completedAt/completedBy/completionNote`; admins and Commissioners only) → Archived by an admin (hidden from members). Members see the most recent Active election, else the most recent Completed one (with its Candidates page if published). Admins can reopen a completed election (clears the completion; the log keeps it) and **Start a new election** in Dashboard → Elections, which copies the last election's wording and first position and starts as Draft. Approved-voter flags and Commissioners carry over between elections.

**Rules enforced on the server** (`src/app/api/elections/nominations/route.ts`): signed in and registered, active, `User.approvedVoter`, inside the election's open/close window (close time is the end of the minute, e.g. 23:59:59), one nomination per member (`Nomination_election_user_unique`), all fields and every declaration valid, photo JPG/PNG by its bytes and ≤ 5 MB. Form rules are shared with the browser (`validateNomination`, `checkPhotoFile`).

**Photo capture.** The nomination form's photo field (`src/components/elections/photo-picker.tsx`) has **Take a photo** (phones and tablets open the front camera app via `capture="user"`; laptops get a webcam window, `webcam-dialog.tsx`, using `getUserMedia`) and **Choose a photo**. Before upload, `preparePhotoFile` / `shrinkToJpeg` (`src/lib/photo-capture.ts`) keep JPG/PNG under 5 MB as they are and turn anything bigger or in another format (HEIC, WebP) into a JPEG of at most 2000 px, so the server rules are unchanged.

**Storage and privacy.** Photos go to R2 under `nominations/<electionId>/<nominationId>.jpg|png` and are served only by `/api/elections/nominations/[id]/photo` (candidate, Commissioners, or any registered member once published and Eligible). `/api/events/image` refuses `nominations/` keys. Phone numbers and notes are only in Commissioners' routes.

**Log.** `ElectionLog` records submissions (with a full snapshot, IP and browser), status/note changes, exports, publishing, completion (with the note), election and position changes, Commissioner changes and voter approvals. Triggers make it append-only.

**Emails** (`src/lib/emails/nomination.ts`) come from the **Elections** sender (Settings → Email; when blank, the organization email, like every other purpose): a copy to the candidate, and a notice to that same address for the Commissioners. Migration 0034 also adds the "Nominations are open" template to Email Members.

**Home page "What's new".** Signed-in members see a strip above the hero (`src/components/sections/whats-new.tsx`) with a card for the current election, built from `/api/elections` by `electionWhatsNew` (`src/lib/whats-new.ts`): before opening → opening date; open → "Nominate yourself" (approved voters), "View your nomination" (already nominated) or "Election details"; closed → "Meet the candidates" once published; Commissioners also get "Review nominations". Hidden when the switch is off, there is no election, or it is completed. Add future items to the same strip.

**Times.** Stored as UTC ISO; shown and edited in Toronto time (`src/lib/toronto-time.ts`). `Nomination.submittedAtToronto` keeps the readable Toronto timestamp.

---

## API Routes

Route handlers live in `src/app/api/**/route.ts`. All use `dynamic = 'force-dynamic'`. Admin routes call `requireAdmin()` first.

| Area | Paths |
|---|---|
| Auth | `/api/auth/[...nextauth]`, `/api/sign-in-link` |
| Members | `/api/registration`, `/api/registration/validate`, `/api/profile`, `/api/profile/family`, `/api/profile/family/accept-invite`, `/api/me/status`, `/api/address-search` |
| Public | `/api/events`, `/api/events/image`, `/api/events/drive-images`, `/api/contact/messages`, `/api/donations`, `/api/donation-email`, `/api/features` |
| Events | `/api/events/[id]/register` |
| Elections | `/api/elections`, `/api/elections/nominations`, `/api/elections/nominations/[id]/photo`, `/api/elections/candidates`; Commissioners: `/api/elections/review` (+ `nominations/[id]`, `nominations/[id]/log`, `export`, `photos`, `publish`, `complete`) |
| Admin | `/api/admin/elections` (+ `[id]`, `[id]/posts`, `[id]/posts/[postId]`), `/api/admin/election-commissioners`, `/api/admin/voters`, `/api/admin/members` (+ `[id]`, `export`), `/api/admin/referral-codes`, `/api/admin/messages`, `/api/admin/events` (+ `[id]`, `[id]/images`), `/api/admin/cover-images` (+ `[key]`), `/api/admin/donations` (+ `objectives`, `objectives/[id]`), `/api/admin/features`, `/api/admin/email-senders`, `/api/admin/email-test`, `/api/admin/email-templates` (+ `[id]`), `/api/admin/member-emails` (+ `[id]`, `[id]/send`, `[id]/retry`, `test`) |

Tests sit next to the route (`route.test.ts`) and run against the SQLite stand-in.

---

## Storage

R2 holds event images and cover images (`EVENT_IMAGES` / `EVENT_IMAGES_PROD`, chosen by `DEPLOYMENT`). Event image keys are stored as a JSON array in the event row; parse them with `parseEventImageKeys()` from `src/lib/r2.ts`. Images are served through `/api/events/image`, which reads from R2. Gallery folders can also come from public Google Drive folders (`src/lib/google-drive.ts`, needs `GOOGLE_DRIVE_API_KEY`).

---

## Environment Variables & Secrets

Set as **secrets on each Cloudflare worker** (live and preview), and in `.env.local` / `.dev.vars` for local work. See `.env.example`.

| Name | Purpose |
|---|---|
| `AUTH_SECRET` / `NEXTAUTH_SECRET`, `NEXTAUTH_URL` | Auth.js |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `GMAIL_SERVICE_ACCOUNT_EMAIL`, `GMAIL_PRIVATE_KEY` | Sending email via the Gmail API |
| `ADMIN_EMAIL` | Bootstrap admin |
| `GOOGLE_DRIVE_API_KEY` | Drive gallery folders |
| `DEPLOYMENT` | `prod` on the live worker |
| `UNDER_CONSTRUCTION` | `wrangler.toml` var; `"true"` shows the under-construction page |

GitHub Actions needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets. Never commit secrets.

---

## Local Development

```bash
pnpm install
pnpm dev               # next dev; Cloudflare bindings emulated from wrangler.toml (next.config.js)
pnpm pages:dev         # OpenNext preview: build + run in the Workers runtime locally
pnpm db:migrate:local  # set up the local D1

pnpm type-check        # tsc --noEmit
pnpm lint              # eslint .   (lint:fix to auto-fix)
pnpm test              # vitest (watch); `pnpm test --run` for a single run
pnpm workers:build     # the same build CI runs
```

Run `pnpm type-check`, `pnpm lint` and `pnpm test --run` before opening a PR. Lint must have no errors; warnings are tolerated for now.

---

## Key Utilities & Patterns

### Referral Codes (`src/lib/referral.ts`)

Format: `BHIM-XXX-YYYY` (e.g., `BHIM-ABC-7K2M`)

```ts
import { generateReferralCode, isValidReferralCodeFormat } from '@/lib/referral'

const code = generateReferralCode()
const isValid = isValidReferralCodeFormat('BHIM-ABC-7K2M') // true
```

### Display Names (`src/lib/user-name.ts`)

Smart name resolution from multiple sources:
```ts
import { pickDisplayName } from '@/lib/user-name'
const name = pickDisplayName(user) // Picks best available name
```

### Image Paths (`src/lib/image-path.ts`, `src/lib/event-images.ts`)

Helpers for resolving event cover images and R2-stored gallery images.

### Constants (`src/lib/constants.ts`)

App-wide constants — check here before hardcoding values.

---

## Database Schema Quick Reference

### User Roles

```ts
type UserRole = 'ADMIN' | 'LEADER' | 'MEMBER' | 'STUDENT'
```

Default role on registration: `MEMBER`

### Event Status

```ts
type EventStatus = 'Upcoming' | 'Registration Started' | 'Event Ended'
```

### Contact Message Status

```ts
type MessageStatus = 'PENDING' | 'RESOLVED'
```

### Payment Status

Stored as string in `eventRegistrations.paymentStatus`:
- `'pending'`
- `'paid'`
- `'free'`

### JSON Columns

The following columns store JSON-encoded data as strings (D1/SQLite limitation):

| Table | Column | Type |
|---|---|---|
| `events` | `eventImages` | `string[]` — array of R2 object keys |
| `eventRegistrations` | `selectedFamilyMemberIds` | `number[]` — family member IDs |
| `eventRegistrations` | `nonMemberGuestDetails` | `object` — guest name/email/phone |

Always parse these with `JSON.parse()` and validate before use.

---

## Common Gotchas

1. **Don't read bindings at module level.** Call `getDb()` / `getEventImagesBucket()` inside handlers.
2. **Preview and live share code but not data.** `DEPLOYMENT` picks the database and bucket; check which site you're looking at.
3. **Migrations run automatically on deploy**, before the new code is live. Keep them backward compatible.
4. **Stay under free-plan limits** (~50 subrequests and ~50 D1 queries per request). Batch bulk work.
5. **Email senders must be real Workspace mailboxes**; groups and aliases fail with the service account.
6. **Prisma, Vercel, Stripe, Cloudinary are not used.** Ignore `prisma/`.
7. **JWT sessions only.** The jwt callback looks members up in D1 by email.
8. **pnpm only.** `pnpm-lock.yaml` is the only lockfile.
