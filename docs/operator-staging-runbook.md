# FleetStep operator workspace: authenticated staging
The operator build is a **separate application origin**. The current FleetStep
mechanic site (public Sites release 227/application 239) must not be replaced
or redeployed with this app, and operator accounts must never be provisioned in
the existing Shop Cloud project. The mechanic repository retains the preview
route for local synthetic testing. No demo roles or demo records are available
in the authenticated app.

## Build and configuration
- `npm run build:operator` creates `operator-app/dist`, separate from the
  mechanic application's `dist`. `npm run typecheck:operator` checks the
  isolated entry and its imports. The operator static bundle has no mechanic
  routes, service worker or shop data cache. Do not copy those into it.
- Provision a dedicated Supabase project only after verifying the account,
  organization, region and any incremental costs. Do not change existing
  Shop Cloud credentials, shared accounts, records or migrations.
- Apply `supabase/operator-foundation/0001_operator_workspace.sql` and
  `0002_operator_onboarding_review.sql` in that new project, in order.
  The old Shop Cloud table guard must prevent accidental application in
  the mechanic database. Verify both real hosted policies, not just the
  local authorization harness.
- Configure `operator-app/dist/operator-config.js` at deployment with ONLY the
  dedicated project public URL, publishable/anon key, exact operator project ref,
  and actual **different** Shop Cloud project ref. Interface:
  `window.__FLEETSTEP_OPERATOR_CONFIG__ = {url,publishableKey,projectRef,shopProjectRef}`.
  Never use a service-role key or the existing Shop Cloud key here. The stub
  deliberately fails closed without matching dedicated configuration; never
  replace it with a demo or a public role switch. Do not commit real runtime
  configuration. Keep Supabase auth redirect allowlists pinned to the separate
  operator staging/production URLs; verify email confirmation in the browser.
- Use verified email signup, pending access request and owner approval for
  operators/dispatchers. Provision the first owner and mechanic reviewer with
  verified individual Auth IDs through a trusted admin in the dedicated
  project, not a self-selected role; require MFA for privileged users before
  production. Owner visibility and retention settings are stored centrally.
- Reviewers see historical original operator observations and can update review
  status with an audit; this does not clear, move, update or repair a bus in
  Shop Cloud. The mechanic import bridge (trusted service, exact number and
  provenance, idempotent acceptance) must be validated separately.
- Photo capture remains in the synthetic preview only. Do not enable real
  card/photo submission until private upload, byte validation, retention,
  verified evidence access and abuse controls have passed real tests. It is
  safer to leave this path visibly unavailable than accept unverified evidence.

## Release gates (all use synthetic records)
1. Verify one dedicated project and isolated operator hosting origin, distinct
   from existing mechanic origin. Do not expose administrator/service credentials
   in the static build. Check origin isolation and old mechanic routes.
2. Authenticate separately as owner, reviewer, operator A, dispatcher B, pending
   user C, and disabled member D; verify email confirmation, sign-out, role
   approval/revocation and stale-account isolation. Verify different project JWTs
   are rejected by both APIs. Test owner permissions and captured audit.
3. Test direct authenticated API requests, not only UI visibility: own vs all
   recent, exact 168-hour cutoff, four/five digit identifiers, no client author
   status/time writes, reviewer status-only updates and audit, no cross-role
   data/evidence disclosures. Use a lost response + retry of the same UUID.
4. Verify mobile guided/damage reporting, owner review, expired observations
   still retained, and status update. Real iOS device and hosted auth/storage
   remain unverified until completed. No live shop records for QA.
5. Explicitly approve exact public release after the hosted gates pass. Add a
   small mechanic entry link only after the separate endpoint and access
   boundary are proven; do not publish an isolated fake login or demo as live.

## Local tests
Run `npm run build:operator`, `npm run typecheck:operator`, the normal mechanic
`npm test`, `node --test tests/operator-live-client.test.mjs`, and the
PGlite SQL check instructions in [operator access foundation](operator-access-foundation.md).
The browser contract test uses a separate loopback static host and synthetic
intercepted HTTP calls; it has no production network/auth.
`PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROME_BIN=/path/to/chromium node scripts/check-operator-live-app.mjs`.
It is not evidence of hosted Supabase, real email verification, or production
release approval.
