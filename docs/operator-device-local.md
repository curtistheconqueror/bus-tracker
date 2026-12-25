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

## Published release — December 24, 2026 at 9:32 p.m. Central
Public URL: https://fleetstep-operator.curtistheconqueror.chatgpt.site/
- Application: initial device-local operator edition. Sites checkpoint **2**.
- Private GitHub source checkpoint: `2a5c519f44492f32fcabbcd36d2326a770ab46c7`,
  tree `220429f80f41360e7ac910f31661c4a3a5e196f7`.
- Static Sites source commit `f881f9ddd1bef736e86d7e13709d09948f8f0b77`.
  Saved version `appgprj_6b2de2308f8c81918c18d9362420a93f~appgver_0b88f90bd7088191801ba64401f756ff`,
  deployment `appgdep_6b2de3d01a648191b0023dafc9e0d7c5`, succeeded
  2026-12-25 03:32:35.326096 UTC, environment revision 0, public access.
- 558 regression tests passed on the initial release code; the final canonical-root
  offline shell fix changed only the static shell build and test. The dedicated
  browser smoke passed again with the deployed host's /index.html redirect
  simulated. Local full synthetic operator setup/report/photo/share/offline
  reload and device separation passed; physical iPhone acceptance not verified.
- Live root HTML matched except hosting-added Cloudflare script; live JS
  `index-CBWo1iEt.js` SHA256
  `8660600bcafcfbca15cac6e3c064a9400fd61d74c1b97e81e9257f3b2bb79985`,
  CSS `index-Dcsingo4.css`
  `e94a4b11fa923942e77bf312f4d41380e4720c32aa15285352b0cfc851e9af70`,
  service worker `62998319357d68d2de4506a1c67c06873eb9fc168dafa58dc3da81db453eb777`,
  and manifest byte-matched locally. Current mechanic Site returned HTTP 200;
  no live shop records or settings modified, no Supabase provisioned.
- Previous Sites checkpoint 1 (same initial app) saved version
  `appgprj_6b2de2308f8c81918c18d9362420a93f~appgver_7830f43216148191aaf6691b2723b55e`,
  deployment `appgdep_6b2de35f3684819181825092d4f0554f`, source
  `0a6f6ce41d733446770901f79606dc7b5da71a57`. Prefer checkpoint 2 because
  it uses the hosting provider's canonical root to avoid caching a redirect
  for offline reopen. Future updates must retain the same origin, IndexedDB
  name/version rules and photo transaction protections.

### Follow-up: recent bus lookup and operator-confirmed fixes

The search field covers every bus with a recent report in this browser, including
previously confirmed observations, using the original report date for the
seven-day window. Clearing search restores the complete local feed. Cross-device
fleet lookup remains unavailable until the owner approves a dedicated authenticated
shared backend; the later shared search should allow authorized operators to find
all recent operator observations by bus, not expose maintenance records.

A required pre-trip reminder is shown near the feed. A small Fixed action is
allowed only on narrowly classified parked-checkable lighting/glass observations,
never on card/mixed reports, tires, driving behavior, brakes, steering,
interlocks or other mechanical/safety-system observations. The operator must
personally confirm the exact reported item while parked. The existing report stays
intact, including the original creation date; a separate optional confirmation
timestamp is written atomically to the same IndexedDB report. This does not
change the mechanical report status, dispatch eligibility or maintenance defect
records. Operator reports will remain a distinct per-bus log even after shared
storage is connected, with explicit mechanic review required to create or link
maintenance defects. The existing database name and version are preserved.

Live follow-up checkpoint 3: 2026-12-25 04:04:00 UTC (Dec 24 10:04 PM Central).
GitHub deployed commit b4902e1d92d4081417f2fda624e7e056efabd4e4, tree
e92cafe854a8060f057c40367a67b1730c48f4ea; Site source
879bc682f8a39b823895be5a857382203a1c8bbd, saved version
appgver_8a95330865c08191b5b8ddcc3bdafc39, deployment
appgdep_6b2deb2c3a1c8191ace196aac33263b2, audience public, env revision 0.
Tests: all 560 repository regressions and native mobile-sized browser
confirmation/search/share/reload/offline tests passed; builds succeeded.
Verified deployed JS/CSS/SW/manifest; mechanic site remained HTTP 200.

Live checkpoint 4, 2026-12-25 04:08:28 UTC: “Describe issue” label only.
GitHub feature commit af09b1e54313fb27de7c80c87ba8364faa17ca9f, tree
672612fdb4836ee8b577563c1987ec56d774b8b5. Site source
d490c0a2b4de1ed2adef1a1f1f56d7d5969ef9a4, saved version
appgver_dda8c87a99e88191a1f42fec6b915180, deployment
appgdep_6b2dec38f9048191a5907e12319cf8ed. Typecheck, operator build and
mobile browser flow passed; exact live JavaScript and root asset verified.
