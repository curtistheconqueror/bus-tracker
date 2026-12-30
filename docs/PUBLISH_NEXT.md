# Publish next

**STATUS: NONE PENDING.** Application release 243 is live as Sites Version 237 (incremental Tech Services missing-device choices),
deployed 2026-12-30 05:14:04.670106 UTC from 810758762e7c47706ad4e05b040d991ff59ee1a9.

Site: https://pace-south-bus-tracker.curtistheconqueror.chatgpt.site/

Previous-live rollback is Sites 236 / application 243 at `6d5901bb2b3de3f3a2ee0f275a27f4e6a91b3fc6`.
Retain the environment revision 13 scanner mode and the map-aware Shop Cloud trigger.

Publication evidence is in [RELEASES.md](RELEASES.md#sites-237--application-243---2026-12-30).

## Remaining device checks

On an isolated phone browser, open Defect Log → Tech Services and confirm the six missing-device choices. Search NO DASH CAM, NO IBM MONITOR and NO FAREBOX POWER, then save/reopen/share only synthetic records. Review scanner contrast cases without changing real records. Tire positions remain a separate PR.

On a physical phone, open Recent Defects and Describe a problem; confirm Burning smell / smoke is first and the area choices and safety reminder are visible. Use isolated synthetic reports for save/reload/share checks. Do not reproduce a real safety event or upload real records for testing.

On a physical phone in isolated synthetic data, check Further diagnosis required below Additional Details. Save, reopen and clear; check amber Focus/Share Page tag, orange plain-text marker, and no carry into Save & Add Another. No actual maintenance records should be modified for QA.

On an isolated device, review a synthetic sheet with repeated printed and handwritten bus rows. Verify the merged preview appears only when multiple occurrences are checked and does not move selection targets. Review original wording and uncertain digits before importing; never replace the actual Down Sheet for QA.

On a physical iPhone installed home-screen app, pull from the noninteractive page header at the top and release after the indicator arms; confirm the app reloads. Short or cancelled pulls should not reload. Test editor protection only with isolated synthetic data. The top icon refreshes the app; the feed filter-reset icon shows all buses without reloading.

On a physical phone, check that total/average share one blue line below counts and there is clearance above view controls. No record edits needed.

On an isolated phone browser, log a synthetic Interior Cleaning handoff, share the Servicing / Detailing filter, then check the 24-hour boundary and unconfirmed archive. Confirm the bus status never automatically clears. Do not edit or share live fleet records for verification.

On a physical iPhone, reopen the Welcome picker, check Maintenance Foreman and the Non-Union badge are separate, then use an isolated browser with synthetic operator-tagged reports to verify Transportation role routing, seven-day search and operator-report persistence. Do not alter or upload real maintenance records. Cross-device lookup is intentionally not connected.

On an iPhone, open a Defect Log bus location editor from its card or Log Defect form, confirm the six common destinations are first, open Other locations, select a different destination, and cancel without editing production records. Check portrait/landscape legibility; perform actual move verification only on isolated synthetic data.

On a physical iPhone, open Defect Log → Share, select Shift and Add buses, search/select multiple eligible bus numbers, leave one out and restore it, and clear the list. Verify preview/readability in portrait and landscape; cancel the native share sheet without sending production information. Actual iOS share-sheet and keyboard behavior remain unverified. Do not change live records.

On a physical phone, search for a bus, then tap the filter-reset icon beside Live Defect Feed. Verify all buses return, the view preference remains and the page does not reload. Do not edit live records.

Use isolated synthetic data to open Fixed Repairs, choose This bus, then simulate a new completed repair arriving. Verify it does not enter the open selection. If a selected repair changes, verify Copy and Share stay blocked until the dialog is reopened. Do not send or change actual shop records to verify.

In Defect Log, open a new defect without choosing a category. Tap Quick Search once for the scrollable list of up to 15 saved favorites without the repeated frequency label; tap again or press Type to search and fill the category. In Fixed Repairs, open Share and switch between This repair and This bus, then uncheck a repair and verify the text preview. Cancel without sending, then tap the header Undo icon and cancel its confirmation. Do not change any real records for these checks.

On a phone in Defect Log, expand a bus and verify estimated work beneath its defect count; Focus should show the same estimate. Check Compact and search for that bus to compare to the feed total. Clear search and confirm the average per bus appears beside the multi-bus total. No record edits are needed.

On a physical iPhone, open Defect Log → Focus → Share as Page. Verify the location gets its own larger line, the status/count and timestamp are easier to read, and the bus number stays largest. Cancel the native share rather than sending real shop data for verification.

Open the Fixed Repairs new repair form and verify Diagnostic Hours shows 0 when unset. Cancel without creating a repair.

Open Battery, Starting and Charging in Defect Log or Down Sheet. Confirm No power / No crank, no start is above No crank and the existing jump and battery replacement options are unchanged. Cancel without saving.

On a physical device, open the Farebox picker in Defect Log or Down Sheet. Coin Bypass should appear before the other coin defects. Cancel without saving.

On a physical phone, open Defect Log and verify Save & Add Another and Save & Close on a new defect. If doing a save test, use an isolated offline browser with synthetic bus data; never create a production defect just to verify. Check Amerex → CNG → No modules detected in both pickers without saving.

In Defect Log, open Bodywork or use phone More → Damage Map. On a physical phone and tablet, add multiple Xs in one view and another X on a different view. Verify the count, Undo last X and Clear all Xs, then close without saving a real record. Interior Damage still hides the map. Refresh older tabs before editing saved defect marks.

On the actual device, check both the Defect Log and Down Sheet repair pickers: search for Interlocks INOP under Pneumatic System and confirm ABS warning is second under Brakes. Close without saving any real records.

On an iPad or Android tablet, scroll the Down Sheet and confirm the blue strip
no longer covers rows. Section names and their descriptions should be larger,
with count chips and phone rendering unchanged. Do not edit records to verify.

In the Defect Log and Down Sheet repair pickers, open Brakes and look for the
two service-brake pull directions. Cancel without saving a real record.

On a physical iPad or Android tablet, verify REFRESH on its own row, SCAN and
SHARE together, and PAGES below. PAGES starts closed; opening it overlays the
sheet without movement, and tapping away closes it. On a phone in portrait or
landscape, confirm the existing navigation and actions are unchanged. Open and
cancel Scan to check the existing entry screen without selecting real photos.

On iPad or another tablet, verify the added space after the control panel and
the 2 px black border around Maintenance Down Sheet. Compare portrait and
landscape on a phone to confirm no change. No real records need to be edited.


On phone-sized hardware, verify the status stripe and footer positioning using
synthetic defects only. Chromium confirmed fixed geometry and footer coverage.


On a physical iPhone, check Detailed light-theme card and defect outlines and,
where Closing Line is enabled, the white label on the black closing strip.
Check the full width with the optional vertical number rail and that Off still
hides the footer. Do not modify real records to verify.


On a physical iPhone, confirm that LATEST and OLDEST are readable and stacked
without crowding VIEW or CLOSE; a filtered bus card still shows the oldest
dated active defect. Expand the card to confirm full issue details and the
larger original LOGGED, UPDATED, and LAST REPORTED labels; do not change any
real record to verify.


On a physical iPhone, confirm the Fixed Repairs emoji/category subtitles are
easier to read and longer names wrap without covering the repair description.


On a physical iPhone, check that the slightly larger Maintenance Down Sheet
title remains clear and does not crowd the count or Show Completed control.


On a physical iPhone, verify THIS SHIFT does not add the older-buses banner or
move the Defect Log feed, and ALL brings all dates back. Check the gap between
bus numbers and repair text in the expanded filter drawer, the Maintenance →
Union welcome title below Close, and the DECOMMISSIONED tile label.

On the Down Sheet, verify REFRESH / SCAN / SHARE, the three tabs starting closed,
the Mystery watch list, and the open-bus count. Check Settings → Down Sheet →
CLEAR DOWNSHEET confirmation and undo only on an isolated device with synthetic
records; do not clear the real sheet. Do not scan, transmit, or share live data
to verify the controls.

On a physical iPhone, check that the Defect Log shows the header, then
+ LOG DEFECT and SEARCH, then LIVE DEFECT FEED. There should be no DAILY STATS
bar or blank gap left by its removal, including when opening and closing Scan.

On a physical iPhone, confirm the REFRESH / SCAN / SHARE row, the three
scanner tiles and their routes on a device with local fleet data, the Defects
Logged share controls, the feed-row Quick Filters, and More → AI OPERATOR on
the map. Confirm Scan Batches and Clean Up arrival from Settings. Test Undo
Last and the Clean Up confirmation only with synthetic records on an isolated
test device, not on the real fleet. Do not share or upload live data to test
the controls. In the Share preview only, confirm PREVIOUS SHIFT falls back to
THIS SHIFT, and LAST 24H opens the matching 24H chip. Home Screen and offline
acceptance remain unverified.

Continue the native ALL picker and Previous Shift checks from
[releases 207–209](archive/PUBLISH_RELEASE_207_209.md) and the Log Defect
location and Down Sheet checks from [releases 198–206](archive/PUBLISH_RELEASE_198_206.md).
These are device follow-ups, not pending source releases.

## PR39 (MCP read surface) — NOT MERGED, and not part of any release above

**Nothing in this section is pending publication.** PR39 is an open, unmerged
pull request, held by Curtis's own release gates. The STATUS line at the top of
this file is Codex's own, about Codex's release queue — pending, published or
none — and says nothing about this section. No release is claimed in here as
this section's own: it outlives the releases around it, so one claimed in it
would be describing something else by the time anybody read it. The rollback
block below names releases on purpose, each tied to a date. It is kept here so that
the gates travel with the branch, and it becomes a release section only if and
when PR39 is merged — at which point its STATUS, its source SHA and its
rollback are all written fresh against whatever is live then.

PR #39 adds five read-only MCP tools at `/api/mcp`. Last code-bearing source:
`c784431c18d2fe1550bcaef3106ca4de12659f5b`. **`0e6d9aa` is NOT the code head** —
it is the SHA CodeRabbit's clean pass covered, and four code commits followed
it (`6d09cf3`, `eb65f07`, `aef93a9`, `c784431`), each fixing a defect found
after that pass. Freeze and reverify the actual merged release SHA before packaging, and
publish no build older than the code head — `347672f` and `0e6d9aa` are both
older than it, and singling either out implies the rest are safe.
CI [39532393605](https://github.com/curtistheconqueror/bus-tracker/actions/runs/39532393605)
passed lint, build and 399 tests on merge candidate
`86e84e51bae874e9c55c079ff2b1c891f065ce37` (`0e6d9aa` into `a7e1aa3`).
Any newer code requires reconciliation and current-head checks.

**THAT CI RUN AND ITS 399 TESTS DESCRIBE AN OLDER CANDIDATE, not this head.**
`main` is merged into this branch rather than rebased onto, because the branch
is published. **When that has been done, how often, and which releases it
brought in are deliberately not written here**: that is history, and this file
is not where it lives — the same reason no SHA below is authoritative. Read
`git log --merges --first-parent` on the branch for the sequence, and
`git show <merge>^2:docs/PUBLISH_NEXT.md` for the release each merge brought in.
Use `--first-parent`: without it, the merges `main` carried in with it are mixed
into the same list. Two rows of that list are this branch's own merges INTO
`main` (`Merge pull request #37` and `#38`); for those `^2` is the branch side
and answers with this file, not with a release.

Two files are where such a merge conflicts, and each has one right resolution.
`tests/helpers/modules.mjs` conflicts when this branch and `main` have both
appended export lines at the same end: take the union, and check that every
module path in the result exists. This file conflicts because Codex rewrites it
whole for each release while this branch appends the section below it: take
`main`'s version whole and re-append the section, so that a release's STATUS
line is always Codex's own and PR39 never claims it.

Measured on this head, in a container rather than in CI, rather than carried
over from an earlier run: the production build succeeds, ESLint is clean, and
**540 of 540 tests pass**. That figure is a measurement of one tree and nothing
more — it moves with any change that adds a test, so re-measure it here, and CI
must re-run on the actual merge SHA before anything is packaged.

**A COUNT FROM A PR CHECK NEED NOT BE A COUNT OF THIS HEAD.**
`.github/workflows/ci.yml` fires on `pull_request` and its `actions/checkout`
step passes no `ref`, so what a check on this pull request builds and tests is
the merge GitHub computes between this head and the base branch, not this head.
The two differ by whatever tests `main` has gained since the last merge into
this branch, and **while the base is an ancestor of this head that is nothing**:
merging a base already contained in the head produces the head's own tree, so
`refs/pull/39/merge^{tree}` and `HEAD^{tree}` are then the same object and the
two counts must agree. They did on the merge above, at 540. They diverge again
the moment `main` gains a test, and a check reporting more tests than are
measured here is that gap rather than a file the container failed to run. So
compare a count only against a run on the same tree, and establish that it is
the same tree instead of assuming either way.

**ONE BROWSER TEST NEEDS `CHROME_BIN` SET IN A CONTAINER LIKE THIS ONE, AND
WITHOUT IT FAILS FOR A REASON THAT IS NOT A DEFECT.** Two test files read
`CHROME_BIN` — this one and `tests/down-sheet-tablet.test.mjs`, which resolves
the same wrapper and passes without it because it allows 85 seconds.
`tests/defect-log-black-footer.test.mjs` tries `google-chrome`, `chromium` and
`chromium-browser` in that order and spawns the first that answers `--version`,
with a 30 second budget. Here the first is a wrapper onto full Chromium, which
exceeds that budget and dies `ETIMEDOUT`. Pointing `CHROME_BIN` at Playwright's
`chrome-headless-shell` instead is not enough on its own: the shell refuses to
run as root without `--no-sandbox`, which this test does not pass, so it exits
1 saying so. Both readings are environment, not behaviour — the test is sound
and `main`-owned, and nothing in it touches the MCP.

So `CHROME_BIN` wants a one-line wrapper that execs
`chrome-headless-shell --no-sandbox "$@"`, and with that the file passes 5 of 5
and the whole suite 540 of 540. Worth knowing before somebody reads a red
`ETIMEDOUT` here as a regression: it is neither this branch's nor a defect.

Nothing about the gates below changed. Merging `main` in, and correcting what
this section says, are both maintenance so the branch can land when Curtis
clears them; neither is a claim that any gate is met.

Curtis authorized publication of the verified ready scope on 2026-10-21 and
temporarily accepted the unresolved Major URL-token risk for his initial
single-user read-only connection. Keep the
[OPEN risk record](MCP_SECURITY_FOLLOWUP.md) in subsequent release handoffs;
do not describe it as fixed or CodeRabbit-approved.

Before merge/publication, confirm the coordinating Supabase work has verified
effective reader isolation and dedicated reader authorization, then configure
the five runtime variables through the approved secure path. This record does
not assert provisioning, authorization checks or runtime configuration are done.
Do not duplicate identity creation, bundle future writes, or disclose a real
token or token-bearing URL. No application migration is executed by this
documentation change; separately coordinated Supabase changes need their own
verification record.

After publishing to the existing site, verify the frozen source and application
and Sites versions; smoke the existing UI routes, unauthenticated rejection,
authenticated MCP initialization/discovery, and actual authorized cloud tool
reads without exposing credentials or private records. Record outcomes and
remaining client/device checks. A handshake alone is insufficient.

**ROLLBACK IS THE LIVE BASELINE AT PUBLISH TIME, AND IT IS RE-PINNED WHENEVER
`main` IS MERGED IN.** It read application 191 / Sites 187,
`b33775685b61acafdf4325807c82e92281c9fc2c` (`sites-v187`) — written on 2026-10-20
and carried through the merge of 2026-11-18 without being re-read. By then it was
162 commits behind, so rolling this release back as written would have reverted
application releases 192 through 197 as well, including 197's page-resume and
hydration-readiness fix, when the only intent is to take `/api/mcp` away.
Measured: `git rev-list --count b337756..5e2e139^2` = 162, pinned to that
merge rather than to `origin/main`, which moves and now answers 251.

**Rollback for this section is WHATEVER IS LIVE WHEN IT IS FROZEN. Read it off
the top of this file at that moment; do not trust a SHA written here.** It is a
rule now and not a number, because every number put here went out of date
before the section was ever used:

- 2026-11-18: still named Sites 187, from 20 October. Rolling back as written
  would have reverted releases 192 through 197 when the only intent was to take
  `/api/mcp` away — 162 commits stale.
- re-pinned to Sites 194 / release 197; releases 198 to 206 overtook it.
- re-pinned to 206; release 207 overtook it.
- 2026-11-24: 207 and 209 are out, and live is Sites Version 197 / release 209.
- 2026-11-24, later the same day: release 210 is out and live is Sites Version
  198. The line above was stale within two hours.

Five pins, five times stale. A rollback that undoes unrelated releases is a
defect rather than a stale note, which is why this carries no number of its own.
Do not mark live until deployment and these checks complete.
