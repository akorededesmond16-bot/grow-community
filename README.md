# Grow Community: product plan and starter

A multi-tenant platform where companies, schools, hospitals, NGOs and communities each get a private
workspace with staff classifications, tasks and assignments, file storage, and (for schools) classes,
subjects, students, grading and attendance.

## Stack (and why)
| Layer | Choice | Reason |
|---|---|---|
| Web app + API | Next.js 14 (App Router) + TypeScript | One codebase, responsive UI, easy PWA for phones |
| Database | PostgreSQL via Prisma | Relational data fits orgs, roles, classes, grades |
| Auth | Auth.js (email + password now, Google and email links later) | Real accounts, own sign-up |
| Files | S3-compatible storage (Cloudflare R2 or Supabase Storage) | Cheap, signed upload URLs, never stored in the DB |
| Hosting | Vercel (app) + Neon or Supabase (database) | Free tiers to start |

## Data model in one paragraph
`User` joins many `Organization`s through `Membership`. Each membership has one `Role` (the staff
classification), and each role has a permission `Level` (OWNER, ADMIN, MANAGER, MEMBER). Custom
classifications are just extra `Role` rows. Schools add `Class` (class + subject + teacher) and `Enrollment`
(students). `Task` targets everyone, a class, a role or a person; `Submission` holds answers, scores and
feedback. Every query is scoped by `orgId`, which is the multi-tenancy rule.

## Security rules already encoded
- Every route calls `requireMember(orgId)` before touching data.
- Targets (class, role, person) are verified to belong to the same org.
- Joiners can only pick MEMBER-level roles; teachers and admins are promoted by an owner or admin.
- Passwords hashed with bcrypt (cost 12). Inputs validated with zod.
- Still to add: rate limiting on login, email verification, audit log, file type and size checks.

## Setup
1. `cp .env.example .env` and fill in `DATABASE_URL` and `DIRECT_URL` (both from Supabase) and `NEXTAUTH_SECRET`.
2. `npm install`
3. `npx prisma db push`
4. `npm run dev`, then POST to `/api/signup`. Add `next.config.js`, `tsconfig.json`, `src/app/layout.tsx`
   and pages with `npx create-next-app` conventions; Claude Code can scaffold these from this repo.

## What is in this starter
`prisma/schema.prisma` full data model | `src/lib/permissions.ts` role templates and permission matrix |
`src/lib/auth.ts` login | `src/lib/access.ts` tenant guard | `api/signup` create or join org |
`api/tasks` create and list tasks with audience rules.

## Roadmap
1. **Foundation:** UI shell, login and sign-up pages, theme switcher (port the prototype's design), org dashboard.
2. **Core:** tasks, submissions, grading, announcements, calendar, people and role management.
3. **School:** classes and subjects, enrollment, attendance, gradebook, parent view.
4. **Files:** signed uploads to R2 or Supabase, per-org storage quotas.
5. **Growth:** email notifications, deadline reminders, invites by link, PWA install, billing (Paystack or Stripe),
   AI helper for drafting assignments.
6. **Launch:** privacy policy, backups, monitoring (Sentry), custom domain.

## Status
Untested starter. It was written without running `npm install`, so expect to fix small type or config issues.
