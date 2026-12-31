# Staging and launch checklist (owner review only)

No new Supabase project, Vercel project, domain or real Google credential has been created. Do not use production data or credentials until owner review.

## 1. Supabase sandbox
1. Create a dedicated project for Portal staging. Run `supabase/migrations/202612310001_portal.sql` against a fresh project. Test using two dummy students and two advisors.
2. In Auth settings disable public signups, enable email, configure SMTP and rate limits, set Site URL / allowed redirect URLs to the exact staging origin. In Magic Link email template use `{{ .Token }}` for email OTP (not a link-only template). Invite template can retain the provider invitation link. Verify a controlled invite and OTP delivery, expiry, logout and refresh. No production keys in git.
3. First admin: create a controlled Auth user in the Supabase dashboard, then insert the actual UID, normalized email and name into `public.profiles` with `role='admin'` via SQL Editor. Never expose an admin signup endpoint. All subsequent student/advisor invites from the admin UI. RLS blocks unauthorized users even if a signup accidentally exists.
4. Private Storage bucket `student-documents` is created by migration, 10 MB limit, allowlisted formats. Verify authorized download, cross-account denial, URL sharing, deletion/retention and backups. Do not collect government IDs or account passwords. Establish approved privacy notice/retention and regional hosting before actual rollout.
5. Configure public project URL and publishable key in Vercel. Service role key is **server-only**. Preview and production credentials must be separate. For a failed invite after email acceptance, admin should check Auth and profiles; never silently redirect to success with no profile.

## 2. Google Calendar (IvyBridge account only)
- Use a dedicated organizational Google Calendar with Google Meet enabled, not a founder's personal calendar. Obtain explicit owner authorization for Google OAuth, create OAuth Desktop/Web credentials as appropriate, and use a refresh token for the calendar owner authorized to create/edit events and query availability. Least privilege: Calendar events and free/busy scopes sufficient for the implementation; do not grant Gmail read access. Store secrets as Vercel server-only runtime variables; never commit tokens or expose them to the browser. Set GOOGLE_CALENDAR_ID and IVYBRIDGE_MEETING_EMAIL, and verify the correct account.
- Advisor confirms a student request in Portal. Backend checks student assignment, proposed time, organizational calendar availability and reserves a slot before generating a unique event and Meet conference. Google sends Calendar invitation emails via sendUpdates=all; no Gmail read/send is needed. Verify recipient receipt with synthetic accounts, not real prospects. The API retrieves the event by deterministic ID on a retry; if Meet creation is pending, retry same time and do not call it confirmed. A cancellation deletes the Google event and updates Portal.
- Optional existing booking URL `https://calendar.app.google/QXESU74MFC7xdMUD6`: verify actual calendar ownership and duration before setting NEXT_PUBLIC_GOOGLE_BOOKING_URL. It is external; appointments made there do not automatically sync. The primary workflow is the authenticated request-and-confirm action.
- This first version uses one organizational calendar and 30-minute sessions; per-advisor scheduling availability and Google-side modifications are not synced automatically. For overlapping staff availability, use separate calendars later. Calendar remains the authority on external invitations. Pending claims intentionally block an uncertain time until reconciliation. If provider error occurs before confirmation, admin must verify no event exists (deterministic ID 'ib' + hyphenless appointment UUID) before clearing a calendar_claims row; do not double-book by blindly deleting a claim. Verify logged state after a failed cancellation. No automatic real invitations during development.
- The meeting quota is informational, not a hard booking limit. Decide allowance counting, notice and cancellation policy contractually before enforcement.

## 3. Vercel and website link
- Existing project keeps root `vercel.json`, Framework Other, output public; it is unchanged. Create a **separate staging project** importing the same repo with Root Directory `portal`, Framework Next.js, choose the feature branch for preview, and use staging environment variables only. Verify all flows before adding the production subdomain.
- Do not merge/deploy to live until Ecson approves. After activation, add `portal.ivybridgeadvisory.org` in the separate Vercel project and the required DNS record following Vercel instructions (preserve MX and all unrelated DNS). Update portal origin and Auth callbacks. Then set the one empty `PORTAL_URL` constant in `public/assets/site-structure.js` to the verified portal URL. The shared nav gate is off by default so no public route points to a non-existent host. Both language variants get an accessible entry when enabled.
- Run live staging smoke tests: login, two-student cross-access attack, roles, invitation email, document upload/download, two concurrent confirms, conflict, cancellation, external recipient visibility and mobile. Review access/consent/backup policy first. Only then request production launch approval.

Official references:
- https://supabase.com/docs/guides/auth
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/storage/security/access-control
- https://developers.google.com/workspace/calendar/api/guides/create-events
- https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query
- https://developers.google.com/workspace/calendar/api/v3/reference/events/insert
