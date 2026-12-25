# Operator workspace foundation — private preview

This branch adds a synthetic, local-only prototype at `/operator-preview`.
It does not change the mechanic routes, navigation, cloud sync, deployment,
application version, or real records. It is not a production login.

## What's working in the preview

- Recent Defects groups the signed-in demo person's reports by bus number,
  with a rolling seven-day window, search and three observation statuses.
- The demo dispatcher has the same simplified workspace with different
  report ownership. The owner demo changes the retention window (1, 3 or 7
  days, default 7) and report visibility (own or all recent operator reports).
  A production owner must have a verified individual identity; the demo role
  selector is not that login.
- Guided symptom reports use a plain-language category, specific observation,
  optional follow-up choices (including Not sure), and optional notes.
  The operator confirms observations before submission.
- Damage reporting reuses the existing four-view Body Shop drawing and X
  mark controls. It does not set a maintenance diagnosis or bus status.
- Scan defect card supports the pre-trip / defect card and IBS inspection
  report. Photo capture and local review are wired; no OCR, upload, or
  automatic diagnosis. Up to two 10 MiB images. For preview, manually enter
  the observed symptom. Pre-trip checks indicate OK, while IBS checks indicate
  an issue; unchecked pre-trip fields must never be treated as confirmed
  defects without operator review. Photos are temporary object URLs, cleaned
  up when leaving the form. No real badge/signature/photo fixture is included.
- Preview state is memory-only and resets when reloaded. No local fleet
  storage writes or network requests are used for report submission.

## Production path

See [operator access and report foundation](operator-access-foundation.md).
Do not connect operator identities to the existing shared mechanic Shop Cloud
account. Individual authentication, isolated storage, permission checks,
centrally persisted owner settings, private image upload and a trusted
mechanic review/import bridge must be verified before production. The preview
does not replace mandatory pre-trip reporting or vehicle dispatch clearance.
Before wiring OCR, support multiple verified findings per card (potentially
both sides of a card), confirm bus/date and uncertain marks, and allow review
or correction before any downstream filing. Do not retain or expose employee
badge/signature in broad reports. A source photo is evidence, not a diagnosis.

## Local checks

Build: `npm run build`. Pure model tests:
`node --test tests/operator-reporting.test.mjs`. The full existing suite is
`npm test`. Open `/operator-preview` in a local test environment only.

Optional phone-browser smoke test (Playwright installed separately):
`PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROME_BIN=/path/to/chromium node scripts/check-operator-preview.mjs`.
It uses a loopback server, blocks other network requests, submits synthetic
reports, checks ownership/retention, reviews damage and photo capture, and
asserts no mechanic board storage is created. Physical iOS camera behavior is
not yet verified.

### Climate/heat guidance
A separate Heat / AC / bus too hot or cold category captures driver dash/footwell
and overhead vents independently from front and rear passenger areas. After the
location (or Not sure), operators can describe airflow and whether the area is
still too hot or cold. A short, conditional note explains why overhead climate
vents can supply warm air below the selected setpoint, without dismissing a
report or recommending a mechanical diagnosis. The optional control settings
disclosure collects observed driver dash heat, AC system switch, blower, and
setpoint only where relevant. Changing the area clears earlier observations
that no longer clearly apply. Values persist as labelled report answers.

### Door, kneeler and interlock observations
The Bus won't move / door safety (interlocks) category records four retrospective
observations: which door/equipment was open or deployed, whether the bus was
fully stopped before it opened/kneeled, gear at the time, and whether movement
started, continued or was prevented. Every question has a Not sure answer; no
operator is asked to perform a functional test. The helper distinguishes
possible normal movement inhibition from already-rolling and unexpected-motion
reports, never declares the interlock functional, never dismisses a report, and
reminds operators to fully stop using the service brake, follow dispatch safety
procedures and not recreate an event. A mechanic must evaluate the report.

### Fleet number compatibility
The existing property uses four- and five-digit identifiers. All preview entry
paths, review and the unapplied database constraint accept both without padding,
truncation, or numeric coercion; e.g. 2502, 02502 and 25020 remain distinct.
The future mechanic handoff's pure exact-match resolver refuses a missing or
duplicate fleet number rather than guessing from a prefix. Actual mechanic
delivery remains unwired.
