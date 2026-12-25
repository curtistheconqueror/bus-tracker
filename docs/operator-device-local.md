# FleetStep — Operator (device-local release)
Curtis chose device-local storage now and explicitly deferred Supabase. Operators
and dispatchers each set up a local profile on their own device/browser; this is
not authenticated multi-user access. No fake owner login or server-side role is
offered. The isolated authenticated foundation remains saved on
`dot/operator-production-staging` for later.

## Current operator release
- Recent Defects: only the local profile's own seven-day report window. Old
  records remain stored but age out of the list; exact four- and five-digit bus
  IDs are preserved. The operator does not receive the mechanic backlog.
- Guided symptoms, climate and retrospective interlock questions, four-view
  body damage marks, pre-trip / IBS card photo capture and manual confirmation.
  No automatic OCR, diagnosis, or bus clearance.
- Observations and card image blobs are committed together in IndexedDB;
  failures do not say saved. The app can reopen and save offline after the
  shell loads and caches successfully. Photo review works after reopening.
- Local records say Saved locally, not sent to maintenance. Share report opens
  the device's native share sheet or copies text; no automatic dispatch or
  external upload. Text sharing excludes card photos and badge/signature data
  unless the operator explicitly included it in their note.
- No Supabase, service credentials, shared records, or existing mechanic
  deployment changes. A person with access to the same browser can see that
  local profile. Clearing browser/site data, private-browsing exit, or storage
  eviction can remove local reports. Global settings, true owner authentication,
  cross-device review and the authenticated import bridge are deferred.
- The operator app will have its own publicly accessible static origin, per
  Curtis's selection. Only code is public; no personal or shop data is bundled,
  transmitted or centrally hosted. Operators should use their own devices.

## Release workflow
Run `npm run build:operator` (local-only entry) and `npm run typecheck:operator`.
The generated `operator-app/dist` includes only the local app and its static
offline shell; never copy the mechanic site's deploy output into it. The
authenticated app's HTTP-contract test belongs on the independent staging branch.
Check `node --test tests/operator-local-client.test.mjs` and full `npm test`.
Run the real browser smoke with synthetic device-local records:
`PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROME_BIN=/path/to/chromium node scripts/check-operator-device-local.mjs`.
Verify profile setup, all three report paths, photo retrieval, native text
share simulation, 7-day aging, persistence after reload, offline reopen and
save, separate browser isolation, and zero external requests.

Production operator Site binding is distinct from the existing FleetStep
mechanic Site. Existing production remains application 239 / Sites 227. Do not
replace it or use the operator site for mechanic records. The exact release
source remains in the private GitHub repository; the Sites static deployment
repo contains the verified generated local assets and release provenance.

Operator Site: `https://fleetstep-operator.curtistheconqueror.chatgpt.site`.
Project binding is `appgprj_6b2de2308f8c81918c18d9362420a93f` (separate
static hosting). The existing mechanic project must never be used for this
static build. First public deployment requires successful storage/browser
checks and exact artifact verification. Record the saved version and
deployment after publication.
