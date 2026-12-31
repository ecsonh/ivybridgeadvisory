# IvyBridge Student Portal | Review build

An **independent** Next.js / TypeScript application under `portal/`, not a rewrite of the existing public static Vercel project. Brand follows `AI_SITE_RULES.md` and `IVYBRIDGE_WEBSITE_PLAYBOOK.md`: #112E4A navy, #F4F7FA, white, muted gold, editorial serif, clean forms, responsive layout. Chinese and English UI.

## Review locally

```sh
cd portal
npm ci
npm run dev
```

Open http://localhost:3000/demo for **fictional in-memory data** and switch Student / Advisor / Admin. Reload resets the demo; no email, cloud document, or external calendar activity. The actual login at `/` fails closed until Supabase values are configured. See [SETUP.md](SETUP.md) for staging steps. Do not enter real student data in demo.

### Included
- Invite-only passwordless email OTP; administrator invites students/advisors, assigns advisors to students. Login never creates a new Auth user.
- Profile, program list and per-program admission status; advisor-controlled selection and deadline entry.
- Tasks, completion percentage, due dates and chronological timeline. Students can update task status only; advisors can assign and edit tasks.
- Private files via Supabase Storage, versioned uploads, review/revision feedback and authenticated download.
- Meeting requests, topic, assigned advisor, Taipei-time display, 30-minute Google Calendar/Meet confirmation and notification to attendees; cancellation and completion summary. Confirmed status requires an actual Meet URL outside demo. Rescheduling is cancel + request another time. Optional link to existing booking page, which remains separate from portal state until explicit reconciliation.
- Advisory/admin role restrictions enforced in PostgreSQL, not merely hidden UI. No tuition payments, chat, admissions probability, automatic reminder mail, or invented limits/prices.

## Technical model
`profiles` (role linked to auth user), `students`, `advisor_assignments`, `programs`, `applications`, `tasks`, `documents`, `appointments`, `calendar_claims`. The last table prevents concurrent overlapping pending portal confirmation attempts on the single organizational calendar. Auth and storage policies are default-deny; student mutation guards protect role, ownership, quota and task metadata. The privileged API revalidates bearer token and row ownership before invoking any privileged operation. Profile names/email and student IDs are separate from auth credentials.

## Tests
```sh
npm run test
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```
Set CHROMIUM_PATH if using an installed Chromium executable. Playwright starts the production build; run it without Supabase env vars for fictional demo and fail-closed checks. Tests cover real PostgreSQL migration/authorization via PGlite with local auth/storage shims, date conversion, user role flows, private storage access policy, desktop/mobile widths, login without configuration, program and task creation, uploads, reviews, meetings and account assignment. Staging external service tests are a separate gate.

## Review screenshots (local Chromium, synthetic data)

- [Desktop dashboard](docs/dashboard.png)
- [Appointments](docs/appointments.png)
- [Mobile dashboard](docs/mobile.png)

Verified on the review build: 9 model/database/Calendar contract tests and 10 browser tests (desktop + mobile), TypeScript, production build, 30 existing public HTML routes with no missing static internal paths/anchors, public JS syntax, and the disabled/enabled shared Portal header entry on both language homepages. Existing public Google booking link was verified live (45-minute free consultation, selectable times, Meet details after booking), and is available as an explicit external booking path; no appointment was actually booked. Auth/Google API credentials were not present on the existing Vercel project or available for the separate app. Real login/invitations/storage and automatic Meet delivery remain pending staging verification.
