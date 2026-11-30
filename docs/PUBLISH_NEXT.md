# Publish next

**STATUS: ONE RELEASE PENDING ON `main` — application release 224, from `0b922a7`. NOT PUBLISHED.** Curtis asked for it on 2026-11-29 and added the ABS move on 2026-11-30, before it was published. No sync, no storage key, no migration. Codex publishes when Curtis points it at this file.

**What is live:** Sites Version 209 / application release 223, deployed 2026-11-25 23:56:12.045352 UTC from `e0054a9dfca54281bfe112c3d5cd14c76a174e82`. Rollback for 224: Sites 209 at `e0054a9dfca54281bfe112c3d5cd14c76a174e82`.

Site: https://pace-south-bus-tracker.curtistheconqueror.chatgpt.site/

PR39 MCP remains held and excluded. Publication evidence is in [RELEASES.md](RELEASES.md).

| Release | What it is | State |
| --- | --- | --- |
| 224 | Pneumatic System gains **Interlocks INOP**, the wording for an operator's "no interlocks" before anybody knows which valve, and Brakes moves **ABS warning** up to second | On `main`, pending publication — **publish this** |

## 224 — Interlocks INOP, and ABS warning moved up

### Source

Release source: `0b922a7` (Interlocks INOP was `5486b7d`; the ABS move is `0b922a7` on top of it). Previous: `88aa047` (the Sites 209 record; live code is `e0054a9`).

```
$ git diff --name-only 88aa047..0b922a7
docs/PUBLISH_NEXT.md
src/components/shared/combo-field.tsx
src/lib/defects/repair-catalog.ts
tests/defects.test.mjs
```

`combo-field.tsx` changes a comment only (the catalog row count, 360 → 361). Proof of no infrastructure change — this returned nothing:

```
$ git diff --name-only 88aa047..0b922a7 -- supabase package.json package-lock.json .github public worker
```

### What changed

Curtis: *"many times operators write down on the defect card that the bus has no interlocks. At this time of noting the defect we need another option (Interlocks INOP)."*

1. **Pneumatic System → Interlocks INOP**, placed straight after R-12 service valve and R-14 parking brake valve. It is the symptom before the valve is known. Offered three ways (one symptom wording, one under each valve, or a grouped picker), he chose the one wording.
2. **It starts as May Stay In Service**, as he chose. It is not added to the downing list.
3. **Its note** (BEFORE YOU CLOSE THIS) says to edit the same defect to R-12 or R-14 once the valve is traced, so the history stays on one record, and points to Bus Accessories → Doors → Interlock for a fault on the door side. That existing wording is unchanged.
4. **Brakes → ABS warning moves from fourteenth to second**, behind Brake inspection. Curtis: *"it occurs too frequently to be that low."* Brake inspection stays first because the Down Sheet scanner's review falls back to a category's first wording when the category is changed. The Down Sheet scan prompt lists the catalog in this order, so its text changes; scanned rows are matched by name, not position.

No stored record is rewritten and no rename map is touched. A new wording reads back as itself on an older page; nothing on disk depends on it.

### Checks

- `npm test`: 497 tests, 495 pass, 0 fail, 2 skipped (the skips come from the tablet browser tests and are not part of this change). The new test pins the position after R-14, the In Service start, the note's three references and the door wording staying put.
- `npm run lint`: the one existing warning, in `.remember/tmp`.
- `npx tsc`: 241, same as before.
- Cold read by a separate reviewer: no findings on Interlocks INOP. On the ABS move, one: the comment left out the scan prompt's order, fixed in `0b922a7`. A test pins Brake inspection then ABS warning as the first two.
- Dev browser, Defect Log → + LOG DEFECT: typing "interlock" offers both **Interlock** (Doors) and **Interlocks INOP**. Picking the new one fills the category with 💨 Pneumatic System and shows the note.

### Device check after publishing

In the Defect Log's LOG DEFECT, type "interlock" in SPECIFIC DEFECT OR SYMPTOM, pick Interlocks INOP, read the note and CLOSE without saving. Do the same in the Down Sheet's repair picker. Then open Brakes in either picker and confirm ABS warning is second, under Brake inspection.

## Remaining device checks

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
