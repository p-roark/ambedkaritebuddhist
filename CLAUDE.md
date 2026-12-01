# Ambedkarite Buddhist Community Website - Claude Instructions

## Project Overview

Website of the **Ambedkarite Buddhist Community of Canada (ABCC)**, a registered non-profit in Ontario. It provides invite-only membership, events, donations (Interac e-Transfer), a contact system, resources, and an admin dashboard, and promotes the teachings of Dr. B.R. Ambedkar and Buddhism.

**Mission:** Build an inclusive digital home for Ambedkarite Buddhists in Canada that supports newcomers, celebrates community, and maintains transparency in nonprofit operations.

- **Live:** www.ambedkaritebuddhist.org (branch `release`)
- **Preview:** ambedkaritebuddhist-preview.workers.dev (branch `dev`, the default branch)
- **Full technical reference:** [docs/architecture.md](docs/architecture.md) — read it before making changes.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router), TypeScript (strict)
- **Hosting:** Cloudflare Workers (free plan) via OpenNext (`@opennextjs/cloudflare`)
- **Database:** Cloudflare D1 (SQLite) with Drizzle ORM — schema in `src/db/schema.ts`, SQL migrations in `migrations/`
- **Storage:** Cloudflare R2 (event and cover images)
- **Auth:** Auth.js / NextAuth v5 (JWT) — Google sign-in, plus an optional email sign-in link
- **Email:** Gmail API through a Google Workspace service account
- **Styling:** Tailwind CSS
- **Tests / lint:** Vitest, ESLint 9 flat config (`eslint.config.mjs`)
- **Package manager:** pnpm only

Not used: Vercel, Cloudflare Pages, PostgreSQL, Prisma (the `prisma/` folder is legacy), Stripe, Cloudinary.

---

## Workflow

1. Branch from `dev` (`feat/…`, `fix/…`, `chore/…`, `docs/…`).
2. Run `pnpm type-check`, `pnpm lint` and `pnpm test --run`; all must pass (lint warnings are tolerated for now).
3. Open a PR into `dev`. Merging deploys the preview site.
4. Releasing is a PR merging `dev` into `release`, which deploys the live site.

Pushes to `dev` / `release` build, **apply D1 migrations automatically**, and deploy (`.github/workflows/deploy.yml`). Migrations must stay compatible with the code already running (add, don't drop or rename in the same release).

**Content decisions:** form wording, consent text and governance content are decided by Sumit Karmarkar. Ask before changing them.

New behaviour that isn't ready for everyone goes behind a **feature switch** (Dashboard → Features, `src/lib/feature-flags.ts`), off by default.

---

## Design System

### Color Palette
```typescript
// Primary Colors
const colors = {
  primary: {
    saffron: '#E8B20E',     // Golden Saffron (main CTA, headers)
    blue: '#2D4D9B',        // Ambedkarite Blue (secondary actions)
  },
  background: {
    white: '#FFFFFF',
    light: '#F6F6F6',
  },
  text: {
    dark: '#1F2937',
    medium: '#6B7280',
    light: '#9CA3AF',
  }
}
```

### Typography
- **Headings:** Inter (sans-serif, clean, modern)
- **Body:** Noto Sans (readable, supports multiple scripts)
- **Font Sizes:** Follow WCAG AA accessibility standards (minimum 16px for body)

### Design Principles
- **Mobile-first:** Prioritize mobile experience
- **Accessibility:** WCAG 2.1 AA compliance mandatory
- **Clean & Minimalist:** Buddhist aesthetic with breathing room
- **Card-based:** Use cards for events, goals, news items
- **Progress indicators:** Visual feedback for donations and goals

---

## Project Structure

```
src/
├── app/
│   ├── (main)/        # Site pages: home, about, events, join, profile, dashboard, …
│   ├── (standalone)/  # Pages without site chrome (maintenance)
│   └── api/           # Route handlers (route.test.ts beside each)
├── components/        # admin/, auth/, layout/, providers/, sections/, ui/
├── db/                # getDb() and Drizzle schema
├── lib/               # Shared and server logic (+ *.test.ts)
├── test/              # Vitest setup and SQLite D1 stand-in
└── middleware.ts      # Maintenance / under-construction routing
migrations/            # D1 SQL migrations
docs/                  # architecture.md and design notes
```

---

## Development Guidelines

### Code Style
- Use TypeScript strictly - no `any` types
- Follow ESLint and Prettier configurations
- Use functional components with hooks
- Prefer named exports over default exports
- Keep components small and focused (< 200 lines)

### Naming Conventions
- **Files:** kebab-case for files (`user-profile.tsx`)
- **Components:** PascalCase (`UserProfile`)
- **Functions:** camelCase (`handleSubmit`)
- **Constants:** UPPER_SNAKE_CASE (`MAX_UPLOAD_SIZE`)

### Component Structure
```tsx
// 1. Imports
import { useState } from 'react'
import { Button } from '@/components/ui/button'

// 2. Types
interface ComponentProps {
  title: string
}

// 3. Component
export function Component({ title }: ComponentProps) {
  // 4. Hooks
  const [state, setState] = useState()

  // 5. Handlers
  const handleClick = () => {}

  // 6. Render
  return <div>{title}</div>
}
```

### Git Commit Conventions
Use conventional commits:
- `feat:` New feature
- `fix:` Bug fix
- `docs:` Documentation changes
- `style:` Code style changes (formatting)
- `refactor:` Code refactoring
- `test:` Test additions or updates
- `chore:` Build process or auxiliary tool changes

Example: `feat: add event registration form`

---

## Important Considerations

### Cultural Sensitivity
- This project honors Dr. B.R. Ambedkar and Buddhist principles
- Use respectful language when referring to community and teachings
- Include appropriate symbols (lotus 🪷, dhamma wheel ☸️) tastefully
- Maintain dignity and respect in all content

### Accessibility (Critical)
- All interactive elements must be keyboard navigable
- Color contrast ratios must meet WCAG AA standards
- All images must have descriptive alt text
- Forms must have proper labels and error messages
- Test with screen readers

### Security
- Never commit secrets or API keys
- Validate all user inputs (client and server side)
- Use Drizzle query builders (or bound parameters) — never build SQL from strings
- Implement rate limiting on forms
- Guard every admin route with `requireAdmin()` (`src/lib/admin-auth.ts`)

### Performance
- Optimize images (Next.js `Image` where practical)
- Stay within Cloudflare free-plan limits (~50 subrequests and ~50 D1 queries per request; batch bulk work)
- Lazy load components and images
- Implement proper caching strategies
- Monitor Core Web Vitals
- Target Lighthouse score > 90

---

## Testing

- Unit-test validation and other logic in `src/lib/` (`*.test.ts` beside the file).
- Route handlers have `route.test.ts` files that run against an in-memory SQLite stand-in for D1 (`src/test/sqlite-db.ts`).
- Add tests for anything touching registration, members, email sending or money.

---

## Documentation Standards

- Keep [docs/architecture.md](docs/architecture.md) current when the stack, routes, bindings or workflows change
- Add JSDoc comments to complex functions
- Write admin-facing text in plain language; admins are community volunteers

---

## When Working on This Project

1. **Read** [docs/architecture.md](docs/architecture.md) first
2. **Prioritize accessibility** - it's not optional
3. **Mobile-first approach** - design and test on mobile first
4. **Ask for clarification** if cultural, community or governance aspects are unclear
5. **Write tests** for critical features (registration, emails, donations)
6. **Document as you go** - don't defer documentation
7. **Consider nonprofit constraints** - stay on free/low-cost services and within free-plan limits
8. **Think long-term** - code will be maintained by community volunteers

---

## Useful Commands

```bash
pnpm install
pnpm dev                     # Next.js dev server with emulated Cloudflare bindings
pnpm pages:dev               # Build and run in the local Workers runtime (OpenNext preview)
pnpm workers:build           # Production build (what CI runs)

pnpm type-check              # TypeScript
pnpm lint                    # ESLint (lint:fix to auto-fix)
pnpm format                  # Prettier
pnpm test                    # Vitest, watch mode; `pnpm test --run` for one run

pnpm db:migrate:local        # Apply migrations to local D1
pnpm db:generate             # Draft a migration from schema changes
pnpm db:studio               # Drizzle Studio
```

Remote migrations (`db:migrate:remote-dev`, `db:migrate:remote-prod`) normally run in CI.

---

## Contact

**Project Lead:** Pankaj Patil
**Email:** pankaj9um@gmail.com
**Organization:** Ambedkarite Buddhist Organization Canada (Nonprofit)

---

## License

To be determined (MIT or GPL recommended for nonprofit open source)
