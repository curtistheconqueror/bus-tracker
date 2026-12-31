# Publish next

**STATUS: NONE PENDING.** Application release 244 is live as Sites Version 240 (repair date windows and recurrence), deployed 2026-12-31 07:33:39.011452 UTC from 1b7a2fcd1e84ddb431aff5e1b67443d125a39d79.

Site: https://pace-south-bus-tracker.curtistheconqueror.chatgpt.site/

Previous-live rollback is Sites 239 / application 244 at `fed24e42f22ff6344875a11c97e022a79f5aaf29`. Retain environment revision 13 and existing Shop Cloud trigger.

Publication evidence is in [RELEASES.md](RELEASES.md#sites-240--application-244---2026-12-31).

## Remaining device checks

On an isolated phone browser with synthetic records, verify Check Engine Light and Farebox Quick Lists at 48H and 7D, then compare all three share formats. Verify fixed/removed reports can be logged anew, active duplicates require a deliberate choice, and counted-return Undo refuses intervening saves. Do not change or share real fleet records for QA.

On a physical phone refresh, open Defects Logged from Defect Log, and confirm both SHARE TEXT and SHARE PAGE are matching buttons beside each other and Copy List is separate below. Confirm actual share sheet only on synthetic records; never send real shop records for QA.

On a physical phone, refresh and open More → Parts. Check saved part numbers and Kneeler module 010416, search, and Copy All. Test edits and backup/restore only with isolated synthetic records. Both hosted CI runs subsequently passed.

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
