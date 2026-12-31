# Fleet Maintenance Bus Tracker - Current Project Handoff

Updated: 2026-12-31
Repository: C:\Users\curti\pace-south-bus-tracker
Branch: main
Live application: https://pace-south-bus-tracker.curtistheconqueror.chatgpt.site/
Live release: Sites Version 240 (application release 244, repair date windows and recurrence)
Live feature checkpoint: commit 1b7a2fcd1e84ddb431aff5e1b67443d125a39d79

## Read this first

This file is the authoritative continuation guide. Older snapshots are preserved under docs/archive for historical reference only. Do not use an archived handoff as current implementation guidance.

The project is an offline-capable fleet maintenance operations application with seven surfaces:

1. Facility Map — physical location, operating status, fleet markers, fast movement, and AI Operator commands.
2. Interactive Down Sheet — scheduled repairs, shifts, assignments, estimates, photo import, and completion workflow.
3. Real-Time Defect Log — mobile-first field observations and smaller repairs that usually do not belong on the Down Sheet.
4. Fixed Repairs — offline completed-repair history used for future diagnosis, with carried defect facts plus editable fix, verification, part, technician, and completion-time fields.
5. Fleet Campaigns — independent device-local punch lists with custom columns, reusable report formats, completion initials/timestamps, and shareable text output. Also hosts the Work Time panel, which totals a person's day across campaign rows and Defect Log repairs; the panel takes its records as props and is built to be relocated.

6. Incidents — device-local records of events involving people and places.
7. Shop Talk — device-local hazards, heads-ups and suggestions, retaining handled notes.

## Latest publication

Sites 240 / application 244 (incremental). Repair Quick Lists support ALL, SHIFT (when configured), 1H, 4H, 8H, 24H, 48H, 3D and 7D; restricted lists and all three share formats match open repair records by original logged date, not last update. Check Engine Light is explicit. Fixed and removed reports are eligible for a fresh entry; active duplicates require an explicit Count this return then Save & Close, or Log as new defect. Separate reports keep their distinct identity through cleanup and transfer. Stale selections are refused, small accepted damage-map corrections remain possible, and counted-return Undo Last cannot replace intervening fleet or Down Sheet saves. No real fleet records, schema, access, environment or hosting changes.

[PR #102](https://github.com/curtistheconqueror/bus-tracker/pull/102), reviewed head `41bbe377f114633912328e8cde99b96577a15a56`, merge `2fb040b186550aaec907276fa74269bd01bad494`, tree `720abe365fa5cb2366c9efcff75a818b885d331b`. [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/52914157304) checked out merge candidate `123bd8b47087baffc984bf2380a2c58e0e155f6a` with the identical tree: 591 passed, zero failed/skipped, lint/build and isolated PostgreSQL passed. [CodeRabbit](https://github.com/curtistheconqueror/bus-tracker/pull/102#issuecomment-8243635573) completed final exact-head review at 07:22 UTC after six findings were fixed with regression coverage; no actionable comments and no open defects remain. User approved both features and publication after checks. Live /, /parts, /defect-log, /down-sheet, /fixed-repairs, /recent-defects returned 200; deployed page JS and CSS byte-identical. Physical iPhone records were not accessed or modified.

Deployment `appgdep_6b36054d137881918687528f744a0327` succeeded 2026-12-31 07:33:39.011452 UTC; environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_d3b1cac7c9348191a9570221aa12878f`; Sites source `1b7a2fcd1e84ddb431aff5e1b67443d125a39d79`, same exact tested tree. Immediate rollback Sites 239/application 244, `fed24e42f22ff6344875a11c97e022a79f5aaf29`, saved `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_872d6fee881881918477547d67b2833f`.

### Previous publication — Sites 239 / application 244

Sites 239 / application 244 (incremental). Visual-only Defect Log quick-filter share polish: SHARE TEXT and SHARE PAGE are matching primary buttons side by side; COPY LIST is a separate outlined full-width action below. Selection count, filters, leave-out/put-back, disabled states, text, file and clipboard handlers remain unchanged. No record, schema, access, environment or hosting changes.

[PR #101](https://github.com/curtistheconqueror/bus-tracker/pull/101), exact reviewed head `9b7d77a804494b6635322c97fe10db7eddc5b73d`, merge `239a192fb8971d063542decc673c30b802d850a5`, tree `83bd6afacf4e9b6df690747abce95f0c18c76ad4`. [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/52896050249) checked out merge candidate `403045da61d0cdd7158f07717927165a9233a999` and passed all 580 tests, zero failures/skips, lint, build and isolated PostgreSQL migration. Local focused checks: 170 passed, including matching computed dimensions, color and borders at 320, 390, 667 and 1280 pixels, touch targets and share payloads. [Manual CodeRabbit review](https://github.com/curtistheconqueror/bus-tracker/pull/101#issuecomment-8243316958) explicitly covered the exact head and found no actionable comments; billing warning remains, no payment or renewal initiated. Live /, /parts, /defect-log, /down-sheet, /fixed-repairs and /recent-defects returned HTTP 200; exact built share-related page JS and CSS matched the live assets. No physical-phone records were accessed or modified.

Deployment `appgdep_6b35d199229c8191b59ccad81c95425e` succeeded 2026-12-31 03:53:03.257158 UTC; environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_872d6fee881881918477547d67b2833f`; Sites source `fed24e42f22ff6344875a11c97e022a79f5aaf29`. Immediate rollback Sites 238/application 244, `370ad1e69e67130926a5878944445dee2a2a4d29`, saved `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_98fbea7c2b448191a64580d8512c180f`.

### Previous publication — Sites 238 / application 244

Sites 238 / application 244. Parts directory: a device-local searchable reference with manual adding/editing and Copy All; automatically learns saved repair and remembered parts without claiming inventory counts. Part numbers retain leading zeros; Kneeler module 010416 is the only new predefined entry. Previously learned numbers are retained independently of repair cleanup; master backup/restore includes the directory and old backups do not erase it. Offline shell v9 includes /parts. No fleet records, cloud permissions, schema, environment, or access changed.

[PR #100](https://github.com/curtistheconqueror/bus-tracker/pull/100) merged at `b9a4d197d0515cda64227390797251bed597786a`, exact tree `70ae20e9c7bb05f887cdee2215e5c6cabb5ea72d`. Curtis approved publication and directed release during the GitHub Actions runner-assignment incident. Exact merge checkout passed lint and build; 579/580 tests in the local full suite, with one unrelated layout fixture timing out in the substitute Chromium shell dump-dom transport. The same unmodified fixture passed using real Chromium CDP navigation and DOM inspection; all 580 tests individually passed, including the Parts phone/desktop browser regression. No migration changes; prior baseline migration check passed. Hosted CI was still queued at publication. Live /parts, /, /defect-log, /down-sheet, /fixed-repairs and /recent-defects returned HTTP 200; Parts, navigation and share assets plus service worker v9 matched the deployment build byte-for-byte. Physical phone records were not inspected or modified.

Deployment `appgdep_6b358f2f45548191a7d7795cbfd51c4b` succeeded 2026-12-30 23:09:41.558298 UTC; environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_98fbea7c2b448191a64580d8512c180f`; Sites source `370ad1e69e67130926a5878944445dee2a2a4d29`. Immediate rollback Sites 237/application 243, `810758762e7c47706ad4e05b040d991ff59ee1a9`, saved `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_e98984057e7c81918d0e31b3d75cbd02`.

### Previous publication — Sites 237 / application 243

Sites 237 / application 243 (incremental) adds six Tech Services choices for physically missing equipment: Farebox, Ventra, CUBIC Screen, IBS Screen, Dash cam, and Camera / DVR. Existing fault choices and saved identities are unchanged. Exact Quick Search aliases expose missing equipment without misclassifying a no-power or display symptom. Explicit scanner absence wording is distinguished from absent power, image or display; ambiguous wording stays in fault/review handling and original reasons are preserved. Six manual choices passed save/reopen, display and text/HTML sharing checks; repeated printed/handwritten row regressions passed. The separate tire-position PR #76 is not included. No migration, fleet record, secrets, access or environment changes.

[PR #99](https://github.com/curtistheconqueror/bus-tracker/pull/99), corrected head `45ef4394fe178fddc0119fc2b693347f36222a64`, merged `cccb42625a965f03430facf4936c3e8be2e2d532`, tree `8276e5ade73129ace0c898df677c1f77bb0ecb4f`. [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/52679848553) ran the exact PR merge tree and passed all 573 tests, zero failures/skips, lint and build. The deployment build tree matches the tested source. Map, Defect Log, Down Sheet, Recent Defects and Fixed Repairs returned HTTP 200; live defect-search, page and catalog-related JavaScript byte-matched the build. The corrected picker has not been separately checked on a physical phone; no real fleet records changed.

Deployment `appgdep_6b349314ee948191bf47850bd3705068` succeeded 2026-12-30 05:14:04.670106 UTC; environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_e98984057e7c81918d0e31b3d75cbd02`; exact Sites source `810758762e7c47706ad4e05b040d991ff59ee1a9`. Immediate rollback: Sites 236 / application 243, source `6d5901bb2b3de3f3a2ee0f275a27f4e6a91b3fc6`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_1f3a53e10694819199118e3910ba1479`.

### Previous publication — Sites 236 / application 243

Sites 236 / application 243 (incremental) promotes Burning smell / smoke to the first operator symptom choice, with burning smell, visible smoke, or both. The guided follow-up asks From what area? (Not sure is valid), with optional odor and smoke-color descriptions and a dispatch/emergency reminder. No operator driving test or fixed confirmation is offered. The original sensory category and symptom strings remain the persisted format with a precise observation marker, so existing reports and the previous app version remain readable. Operator observations stay device-local and distinct from mechanic records. No production record, backend, cloud sync, access, or runtime setting changes.

[PR #98](https://github.com/curtistheconqueror/bus-tracker/pull/98), tested head `4c36a63d5b7ff768f31051b79c85615969355f51`, merged `69cb39a416535348e18df73b68419583d8ed0510`, exact tree `3b337e610c1704d1895466a52f9118a8416d4151`. [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/52385419218) passed all 569 tests with zero failures/skips. Real phone-sized browser tested native IndexedDB registration, area selection, changed symptom clearing old choices, review, save, reload, share text, and blocked parked-fix. The prior release's exact canonical reader accepted all three newly encoded observations. Live Recent Defects, Defect Log, Down Sheet and map returned HTTP 200. The emitted operator JS byte-matched the live asset. Physical phone interaction unverified; no actual fleet records were changed.

Deployment `appgdep_6b32cfc8a97c8191a968ab99dfc5899c` succeeded 2026-12-28 21:08:31.663429 UTC, environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_1f3a53e10694819199118e3910ba1479`, exact source `6d5901bb2b3de3f3a2ee0f275a27f4e6a91b3fc6`. Immediate rollback: Sites 235 / application 243, source `0405d9a9cc504e3d727bb9c9cbfe8306e7d31d3c`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_eb7429b9dd2481919988e44027c10e9d`.

### Previous publication — Sites 235 / application 243

Sites 235 / application 243 (incremental) adds an independent optional Further diagnosis required checkbox directly below Additional Details in the Defect Log editor. It displays an amber tag in expanded details, Compact, Focus and filtered sharing previews; Share Page renders an amber badge and text shares use an orange dot. Explicit clearing, local save, cloud detail serialization, legacy transfer omission, and duplicate folding preserve the per-defect flag. Save & Add Another begins with the checkbox off. No notes, status, availability, production records, runtime settings, or permissions were changed by publication.

[PR #97](https://github.com/curtistheconqueror/bus-tracker/pull/97), tested head `dac64e801f21c93b0f82f8224f4b569305a767a3`, merged `6313cf50cd8aa16564188a9a23d81a3b098568e6`, exact tree `a6788ccbb8271dcdbb1dfd1012a493cee4f9b549`. [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/52230688563) passed 565 tests with zero failures or skips, including phone-sized real editor save, reopen, uncheck, no carry into the next defect, amber computed color and synthetic share/sync checks. Real cross-device concurrent writes on legacy clients and physical iPhone interaction were not tested. Live map, Defect Log, Fixed Repairs, Down Sheet and Recent Defects returned HTTP 200; the relevant live JS and CSS byte-match the tested build.

Deployment `appgdep_6b31f23e98f88191a5b40c2a575058a8` succeeded 2026-12-28 05:23:16.645619 UTC, environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_eb7429b9dd2481919988e44027c10e9d`, exact source `0405d9a9cc504e3d727bb9c9cbfe8306e7d31d3c`. Immediate rollback: Sites 234 / application 243, source `0c474ea82c07c4c48da3efd3810501f7a7f12384`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_7569f6325eac8191a83363c84095b4f4`.

### Previous publication — Sites 234 / application 243

Sites 234 / application 243 preserves handwritten and repeated bus entries from Down Sheet photo scans. The review keeps each distinct selected physical occurrence as its own repair card, prioritizes handwritten fault text in the combined reason, retains existing repair card identity/progress, and avoids duplicate cards on an identical repeated scan. The selected-only merged preview sits below the review rows so checkbox toggles no longer move other rows or the Import action. No model-provider, fleet-record, cloud-sync, or permission changes were made during publication.

[PR #96](https://github.com/curtistheconqueror/bus-tracker/pull/96), final tested head `2d918e7b9ced64a7a4f3631301600fe1f3884ef1`, merge `e8700b1dc3b10d727bf5c03bae138ecca721d277`, exact tree `ddca9eb0c0b662afb6a51573772bc9f1c62725e8`. [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/52222392989) passed all 561 tests with zero failures or skips, lint/build and isolated PostgreSQL validation. Both reviewer findings independently reproduced on the previous head; real Chromium regression verifies stable rows and import action at 320, 375, 390, 768, 1024 and 1280px and correct merged-preview selection. Synthetic import and repeat-scan test preserve separate repair cards. Live map, Defect Log, Recent Defects and Down Sheet returned 200; relevant assets byte-match the deployed build. Two authorized original pages were re-read through the live endpoint (HTTP 200 each, unchanged pinned Haiku 5.5 route; 29 + 30 = 59 rows). All six handwritten fault rows were returned; a circled number without a fault was not made into a separate repair. Exact live-response replay on isolated synthetic fleet IDs confirmed separate printed and handwritten cards, preserved prior card identity, and repeat-safe import. Low-confidence bus numbers and catalog suggestions still require human review; no actual maintenance records were imported or changed. Raw photos and OCR output are not in the repository.

Deployment `appgdep_6b31e3a9d2ec81918e27f0660a5d5f64` succeeded 2026-12-28 04:21:04.358118 UTC, environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_7569f6325eac8191a83363c84095b4f4`, exact source `0c474ea82c07c4c48da3efd3810501f7a7f12384`. Immediate rollback: Sites 233 / application 242, source `3eab6869824a8cdf782189a756ec919c53a37aef`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_7e352c031a34819193f739465fea60f2`.

### Previous publication — Sites 233 / application 242

Sites 233 / application 242 adds installed-app pull-to-refresh, an icon-only app refresh, and a distinct Defect Feed filter-reset icon. Refresh is blocked during unsaved edits or pending confirmations; normal browser tabs retain native behavior. No records, sync rules, or environment settings changed.

[PR #95](https://github.com/curtistheconqueror/bus-tracker/pull/95) merge 7d153092ced18d998eed49b7bdce5ac6edd1086f, exact tree b620b3ae9d0a3ccca8227801feceda7db9126428. [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/51978076857) passed all 557 tests with no skips, including Chromium installed-mode touch simulation, short/cancelled pulls, real reload, and editor protection. Live JS/CSS matched the built assets; map, defects, recent defects and down sheet returned HTTP 200. Physical iPhone gesture feel remains unverified.

Deployment `appgdep_6b2ff7c46174819189a232109e38816f` succeeded 2026-12-26 17:22:19.655078 UTC, environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_7e352c031a34819193f739465fea60f2`, source `3eab6869824a8cdf782189a756ec919c53a37aef`. Immediate rollback: Sites 232 / application 241, source `6e22acbeecc09efbeb2ee04ff3b00c2a1bab03d1`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_ec47afe0e26481919cb1076a11e3a2f5`.

### Previous publication — Sites 232 / application 241

Sites 232 / application 241 (incremental) adds Bodywork options Front door not mounted to floor and Front door can't mount to floor. Both are searchable and keep existing estimate/operability defaults; the known location does not require an exterior damage map. No existing records changed.

[PR #94](https://github.com/curtistheconqueror/bus-tracker/pull/94) merge d74c249cd7f8a2236b618bc9a93603bab8fdb372, tree 9a757253aaedf5243c58746dbde363a87035eb5c. [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/51975962844) passed 553 checks with no skips, and live catalog JS matched the tested build.

Deployment `appgdep_6b2fece97dc48191b4a43441f343877c` succeeded 2026-12-26 16:35:58.811554 UTC, environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_ec47afe0e26481919cb1076a11e3a2f5` and source `6e22acbeecc09efbeb2ee04ff3b00c2a1bab03d1`. Immediate rollback: Sites 231 / application 241, source `30a0228784dc4b0db5e771c64c34322060924f3f`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_bc239ab6934c8191934e4751baf944c6`.

### Previous publication — Sites 231 / application 241

Sites 231 / application 241 (incremental) adds 11px more vertical clearance below the blue time strip without altering any data, metrics, or controls.

[PR #93](https://github.com/curtistheconqueror/bus-tracker/pull/93) merge 1057f254eb3d9d94567de4506e0e50d21ed4173a, exact tree 4d93d40021a9a8bdb777e83c21ea1aa72cd74413. [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/51969182411) passed 552 tests without skips; browser geometry checks require at least 22px clearance at 320/390px. Live Defect Log returned HTTP 200, CSS byte-matches the build.

Deployment `appgdep_6b2fdfb560748191a458c14f5823581e` succeeded 2026-12-26 15:39:38.971983 UTC, environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_bc239ab6934c8191934e4751baf944c6`, source `30a0228784dc4b0db5e771c64c34322060924f3f`. Rollback: Sites 230 / application 241, source `06c26e25fa7d8bade0989d91bad3bcde0f7a8d25`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_3f1f8b6fc5788191a5f1ea5f95f8b627`.

### Previous publication — Sites 230 / application 241

Sites 230 / application 241 (incremental) combines total estimated time and average per bus into one blue strip below the bus/defect count, with extra space above view controls. Calculations and records unchanged.

[PR #92](https://github.com/curtistheconqueror/bus-tracker/pull/92), merge 37b22489f215ca32c2da4e7243451e5eba30deba, tree 01c26f8f51721a5f7d9976e1db680891510539fd. [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/51967666134) passed all 552 checks, including 320px and 390px Chromium layout checks. Live JS/CSS byte-match tested build. Physical iPhone appearance not separately verified.

Deployment `appgdep_6b2fdcb378708191aa725fa66c74e593` succeeded 2026-12-26 15:26:49.158609 UTC, environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_3f1f8b6fc5788191a5f1ea5f95f8b627`, source `06c26e25fa7d8bade0989d91bad3bcde0f7a8d25`. Rollback: Sites 229, source `10f3c47c70c9a51a0e601af0446a0b467f9df3a9`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_f328a8078d188191b91ae7afc2400694`.

### Previous publication — Sites 229 / application 241

Sites 229 / application release 241 adds three timed Interior Cleaning handoffs (routine servicing, detailing, biohazard), with a dedicated Servicing / Detailing share filter and an expired-unconfirmed archive. New direct Defect Log reports expire from the active feed and forwarding lists 24 elapsed hours after first save. No automatic completion, deletion, bus status clearance, or Down Sheet removal. Older cleaning records, production data, environment and permissions remain unchanged. See [Servicer handoffs](docs/SERVICING_HANDOFF.md).

[PR #91](https://github.com/curtistheconqueror/bus-tracker/pull/91) merged at d15ff010ba2d31a6a7bc09cdb44f5d418ebd81a0, exact tested tree 8fd2da2bb418c385130667bf45de0c9b41d7bd36. [CI run 662](https://github.com/curtistheconqueror/bus-tracker/actions/runs/51903837643) passed all 552 tests (zero failures/skips), including the three existing Chromium suites, and lint/build plus isolated PostgreSQL validation. Local 545 passed, three Chromium suites skipped because local Chromium was unavailable. Managed interactive preview failed to start; feature-specific physical-device interaction is unverified. Live map, Defect Log, Down Sheet, Recent Defects and Fixed Repairs returned HTTP 200; changed JS/CSS assets byte-match the tested build. No actual fleet record was edited.

Deployment `appgdep_6b2f53241674819187546bedc5c82be4` succeeded 2026-12-26 05:39:53.847092 UTC, environment revision 13 unchanged. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_f328a8078d188191b91ae7afc2400694`, exact Site source `10f3c47c70c9a51a0e601af0446a0b467f9df3a9`. Immediate rollback: Sites 228 / application 240, source `7f878284958be9de0b544f0894bce0bb020fc45d`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_0ca706d611a08191b9eaab2b44b1bfc1`. Preserve the scanner mode and map-aware Shop Cloud trigger.

### Previous publication — Sites 228 / application 240

Sites Version 228 / application release 240 integrates Transportation → Bus Operator or Dispatch into the main origin at `/recent-defects`, with a correctly separated union badge and collapse glyph. Operator observations and photos are stored independently on the browser; the read-only maintenance panel projects only tagged OPERATOR REPORTED defects from that browser's local fleet board, subject to the seven-day original-date cutoff. The existing standalone operator site remains available with its separate storage. No Shop Cloud or Supabase permission, environment, or record changes. Shared cross-device lookup and account authentication remain deferred. See [Transportation workspace](docs/TRANSPORTATION_WORKSPACE.md).

Sites Version 227 is an incremental update to application release 239 (the user explicitly requested no new application version). The shared location editor prioritizes CNG West, Trouble Bay 12, Trouble Bay 11, Main Garage bays 1–10, Tow/Staging and Brake Test, based on the user's stated common destinations. Larger, separate radio rows show available spaces and keep the other destinations accessible. Defect Log movement entry points and the shared Down Sheet mystery editor use the same picker; the optional deferred review uses the same order. Selecting a destination does not move the bus until confirmed. Current/full destinations are unavailable, and map slots, move rules, records, and environment are retained.

[PR #89](https://github.com/curtistheconqueror/bus-tracker/pull/89), [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/51677418794) and local lint/build/diff checks passed; all 536 tests passed (zero skips/failures). Synthetic Chromium checked 320×568, 390×844 and 667×375, cancellation, selected destination and unchanged repair/Down Sheet records. CodeRabbit auto-review skipped; physical iPhone behavior remains unverified. Live JS and CSS byte-match the tested build, and four live routes returned HTTP 200. Deployment `appgdep_6b2d9b8f4cb08191b073adda33ce0314` succeeded at 2026-12-24 22:24:20.492022 UTC. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_f09d42f529b08191a121cb5d72f20ee1`, unchanged environment revision 13. Immediate rollback is Sites 226 / application 239 at `22daf3ab32cbecb1bc3bea6e7a751f0e4c148e27`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_1c35348642088191963cf52298e10cff`; preserve revision 13 and the map-aware Shop Cloud trigger. See [release record](docs/RELEASES.md#sites-227--application-239-incremental---2026-12-24).

### Previous publication — Sites 226 / application 239

Sites Version 226 / application release 239 adds a searchable multi-bus picker to Defect Log → Share. Time filters seed the selection; eligible hand-logged buses from other dates can be added, left out, restored, or chosen from an empty list. Added buses explicitly include their eligible all-date defects, while ordinary time-filtered buses stay scoped. Reporter and unresolved/hand-logged restrictions remain. All three share formats use the displayed selection and one render timestamp. No record, schema, or environment change.

[PR #88](https://github.com/curtistheconqueror/bus-tracker/pull/88) received independent data and UI quality-gate review. Three reproduced findings (clock boundary mismatch, download falsely marked Copied, short landscape drawer clipping) were corrected and re-gated. Local lint, build, all 534 tests (zero skips/failures), and [CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/51662517501) passed. Synthetic browser checks verified exact share formats, untouched records, keyboard dismissal and focus restoration, and short/landscape control reachability. CodeRabbit automatic review skipped; physical iPhone keyboard/native share sheet remain unverified.

Deployment `appgdep_6b2d82af9a2c8191a85a09f1e448c246` succeeded at 2026-12-24 20:38:13.439436 UTC. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_1c35348642088191963cf52298e10cff`, unchanged environment revision 13. Four live routes returned HTTP 200 and the changed Defect Log JS matched local build byte for byte. Immediate rollback is Sites 225 / application 238 at `754b21e11deca87ebbfd3f3d417c05bc9f39f23f`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_d4ce44fe516c819193493ef894224cd4`; keep revision 13 and the map-aware Shop Cloud trigger. See [release record](docs/RELEASES.md#sites-226--application-239---2026-12-24).

### Previous publication — Sites 225 / application 238

Sites Version 225 / application release 238 adds an icon-only, borderless circular arrow beside Live Defect Feed. One tap clears search and date filtering, restores all buses, and preserves Detailed/Compact, saved records, and the existing Undo behavior. It does not reload the page or contact the backend. No schema or environment change.

Local lint, build and all 531 tests passed on the exact source tree, including synthetic Chromium checks at 320 and 390 px with Undo visible. The production Defect Log route and its changed JS asset returned HTTP 200, and that asset matched the local build byte for byte. Down Sheet and Fixed Repairs also returned 200. Physical iPhone behavior was not verified; no production records were changed.

Deployment `appgdep_6b2c3ad0f5908191b8fd4976251f5e95` succeeded at 2026-12-23 21:19:18.940722 UTC. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_d4ce44fe516c819193493ef894224cd4`, environment revision 13. Immediate rollback is Sites 224 / application 237 at `4741ffcd08186069aaa827c7c258f0bf4a296273`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_0652f59a2248819195713159b47d31ae` (keep revision 13 and the map-aware Shop Cloud trigger). See [release record](docs/RELEASES.md#sites-225--application-238---2026-12-23).

### Previous publication — Sites 224 / application 237

Sites Version 224 / application release 237 restored hosted Down Sheet photo scanning on 2026-12-10. Scan Sheet identifies both photos, and the Down Sheet reader processes each page for the existing review and Confirm workflow. Sites uses `HOSTED_DOWN_SHEET_MODE=haiku-5.5-vertex-global` in environment revision 13. OpenRouter is pinned to Claude Haiku 5.5 on `google-vertex/global` with zero data retention required and provider fallback disabled.

[CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/48469318624) passed and [CodeRabbit](https://github.com/curtistheconqueror/bus-tracker/pull/87#pullrequestreview-6273642467) reviewed the deployed commit. The authenticated synthetic probe and ordinary Identify plus both individual page reads passed on the existing public Site. Ordinary reads returned all four expected rows in order and excluded the crossed-out row. The local phone-size review test verified the unread-line warning, removal preview, Cancel, Confirm and a failed second page with synthetic data. Production verification made no fleet or Down Sheet writes.

Deployment `appgdep_6b1a27e89fec8191a1136252cfc9f65f` succeeded at 04:17:50.246616 UTC. Saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_0652f59a2248819195713159b47d31ae`. Immediate rollback is `sites-v222` / application 236 at `11ed751fee5fe67e0a825c8add141111ae38abaa`, using the saved Sites 222 version and the original OpenRouter key as the only binding, with the old route and probe flags absent. The verified rollback deployment used environment revision 11. Keep the map-aware Shop Cloud trigger. See the [publication record](docs/RELEASES.md#sites-224--application-237---2026-12-10) and [scanner verification runbook](docs/HOSTED_SCAN_PROBE.md).

### Previous publication - Sites 222 / application 236

Sites Version 222 / application 236 deployed 2026-12-09 23:38:08.542212 UTC from 11ed751fee5fe67e0a825c8add141111ae38abaa. Fixed Repairs freezes the selection when Share opens so newly synced repairs do not join it. Copy and Share are blocked if a selected repair changes or disappears; reopen Share to refresh. Ambiguous duplicate repair records are excluded. No migration or shop record edits.

[CI run 646](https://github.com/curtistheconqueror/bus-tracker/actions/runs/48428787117) passed. [CodeRabbit](https://github.com/curtistheconqueror/bus-tracker/pull/85#issuecomment-7568475606) covered the exact source with no actionable findings on the final revision. Lint, build, and all 529 local tests passed, including a synthetic browser exercise of sync and imported records. The live map, Down Sheet, Defect Log and Fixed Repairs returned HTTP 200, and the live Fixed Repairs asset matched the build. Physical iOS and actual two-device sync were not tested.

Deployment appgdep_6b19e65a6ae08191ba0c564c7b96206e; saved version appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_64fffb2b95cc81919e1c0612f6a75750. Immediate rollback: Sites 221 / application 235 at c2508f9a4ba72707602b63d7cd060254e8057375, saved version appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_8eb6e16bdcb0819193cc551264817bf5. Keep the map-aware Shop Cloud trigger.

### Previous publication - Sites 221 / application 235

Sites Version 221 / application 235 deployed 2026-12-09 23:01:49.596657 UTC from c2508f9a4ba72707602b63d7cd060254e8057375. Quick Search shows up to fifteen catalog defects ranked by saved Defect Log frequency, removes the repeated Frequently logged wording, and retains category and subgroup hints and typed search. No migration or live record edits. Fixed Repairs was unchanged in this version.

[CI run 642](https://github.com/curtistheconqueror/bus-tracker/actions/runs/48425426378) passed, and [CodeRabbit](https://github.com/curtistheconqueror/bus-tracker/pull/86#issuecomment-7568622815) covered the exact source with no actionable findings. Local lint/build and 529 tests passed. Four live routes returned HTTP 200, and the live Defect Log asset matched the build; the old label is absent.

Deployment appgdep_6b19ddd7958481918673216fe64b3db3; saved version appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_8eb6e16bdcb0819193cc551264817bf5. Rollback is Sites 220 / app 234 at f467125e5ba29447f63a15f1a77bd87569804fac, saved version appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_ecbbc0c77fe48191820411dc9d3b596e. Keep the map-aware Shop Cloud trigger.

### Previous publication - Sites 220 / application 234

Sites Version 220 / application 234 deployed 2026-12-09 22:47:58.440533 UTC from f467125e5ba29447f63a15f1a77bd87569804fac. Defect Log Quick Search lists up to ten frequently logged defects on first tap before category selection, while preserving typed results and category autofill. Fixed Repairs supports selected same-bus repair sharing as text, with recorded part numbers, and uses a compact header Undo button with the existing destination-aware confirmation. The share dialog restores focus to its opener. No schema, Shop Cloud settings, hosting-audience, or production record changes.

[CI run 638](https://github.com/curtistheconqueror/bus-tracker/actions/runs/48422238306) passed. [CodeRabbit](https://github.com/curtistheconqueror/bus-tracker/pull/84#issuecomment-7567864886) covered the exact source and the keyboard/pointer focus thread is resolved. All 529 local tests passed, including 320/390 px Chromium checks. Facility Map, Down Sheet, Defect Log and Fixed Repairs returned HTTP 200; both changed assets matched the local build byte for byte. Physical iOS/Home Screen was not verified.

Deployment appgdep_6b19da981d9c8191aa3a18f5b99622af; saved version appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_ecbbc0c77fe48191820411dc9d3b596e. Immediate rollback: Sites 219 / application 233 at 07932689aa475d1b63706b68fd9b3dde2c1ba6c9, saved version appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_4f533e6e41248191ae981bf2ed9b1ba2. Keep the existing map-aware Shop Cloud trigger. Scanner/tire staging and PR39 are excluded.

### Previous publication - Sites 219 / application 233

Sites Version 219 / application 233 deployed 2026-12-09 20:11:38.927082 UTC from 07932689aa475d1b63706b68fd9b3dde2c1ba6c9. Defect Log shows estimated hours on each collapsed and expanded bus card, in Compact, and in Focus. The multi-bus feed shows the average estimated time per displayed bus next to the total. All use the existing estimate rules and follow the visible defect filters; completed repairs add no work. No storage, sharing, migration, or production record edits.

[CI run 631](https://github.com/curtistheconqueror/bus-tracker/actions/runs/48393605206) passed. [CodeRabbit](https://github.com/curtistheconqueror/bus-tracker/pull/81#issuecomment-7564157474) reviewed the exact source with no actionable findings. Local build, lint, and all 525 tests passed with Chromium enabled, including two synthetic buses at 320 px. Live Facility Map, Down Sheet and Defect Log returned 200, and the Defect Log asset matched the build byte for byte. Physical iOS/Home Screen is not verified.

Deployment appgdep_6b19b5f3eee081919e5c1f5e455d6a3f; saved version appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_4f533e6e41248191ae981bf2ed9b1ba2. Immediate rollback: Sites 218 / application 232 at 94557917f955307cb59d87fb52a053196d67eba7, saved version appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_a733e66bc4548191af869e575122b4b0. Keep the existing map-aware Shop Cloud trigger. Scanner/tire staging and PR39 are excluded.

### Previous publication - Sites 218 / application 232

Sites Version 218 / application 232 deployed 2026-12-09 04:25:12.017300 UTC from `94557917f955307cb59d87fb52a053196d67eba7`. Defect Log Focus → Share as Page puts the location on its own larger, bold line and enlarges the status, defect count, and share timestamp. The bus number, defect cards, plain-text share, and other exports are unchanged. No migration or production record edits.

[CI run 627](https://github.com/curtistheconqueror/bus-tracker/actions/runs/48227818560) passed. Local build, lint and 522 tests passed (three skips). [CodeRabbit](https://github.com/curtistheconqueror/bus-tracker/pull/80#issuecomment-7540223719) reviewed the exact source without actionable findings. The generated page was checked at 320 px and 390 px with synthetic data. Live Facility Map, Down Sheet and Defect Log returned 200; the changed JavaScript matched the packaged build. Native iOS Share preview was not tested.

Deployment `appgdep_6b18d8209ab0819191a10b396448e189`; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_a733e66bc4548191af869e575122b4b0`. Immediate rollback: Sites 217 / application 231 at `f648b95a0cccb8b4818607f99b8b8488de771e06`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_cf2b1dc7823c8191a371b5b77166cd5d`. Keep the existing map-aware Shop Cloud trigger. Scanner/tire staging and PR39 are excluded.

### Previous publication — Sites 217 / application 231

Sites Version 217 / application 231 deployed 2026-12-07 05:44:43.339587 UTC from `f648b95a0cccb8b4818607f99b8b8488de771e06`. Fixed Repairs displays **0** instead of 1 when Diagnostic Hours is unset. Saved values, zero-as-unrecorded behavior, and positive-hour validation are unchanged. No migrations, live record edits, scanner PR #75, or tire PR #76.

[CI run 609](https://github.com/curtistheconqueror/bus-tracker/actions/runs/47757344156) passed. Local build and lint passed with 520 tests and three existing skips. [CodeRabbit](https://github.com/curtistheconqueror/bus-tracker/pull/77#issuecomment-7472901226) reviewed the exact source with no actionable findings. Fixed Repairs, Facility Map, Defect Log, and Down Sheet returned 200. The live Fixed Repairs JavaScript matched the packaged file and contained the new placeholder.

Deployment `appgdep_6b1647c55c888191a5de43721a40c3ff`; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_cf2b1dc7823c8191a371b5b77166cd5d`. Immediate rollback: Sites 216 / application 230 at `33b71cbd65441d3707e8815367a33059a4e39c4f`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_a373891879f88191a5f91daade8393cb`. Keep the existing map-aware Shop Cloud trigger.

### Previous publication — Sites 216 / application 230

Sites Version 216 / application 230 deployed 2026-12-07 04:19:40.109808 UTC from `33b71cbd65441d3707e8815367a33059a4e39c4f`. Battery, Starting and Charging now includes **No power / No crank, no start**, immediately before No crank. Jump / boost bus, Battery replacement, and the existing starting symptoms are unchanged. Scanner PR #75, tire PR #76, and PR39 are excluded; no migration or record edits.

Production build, lint, and 520 tests passed (three browser skips). Live Facility Map, Defect Log, and Down Sheet returned HTTP 200. The served catalog matched the packaged asset byte for byte. Separate review was waived for this catalog-only release.

Deployment `appgdep_6b1633d5e96881918341fc46b4dafc8c`; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_a373891879f88191a5f91daade8393cb`. Immediate rollback: Sites 215 / application 229 at `e634fd1f17e09d9f7ccbbc7f41a28b73273b4ae7`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_163a1087a38481919df137c63c277e72`. Keep the existing map-aware Shop Cloud trigger.

### Previous publication — Sites 215 / application 229

Sites Version 215 / application 229 deployed 2026-12-03 22:12:56.639962 UTC from `e634fd1f17e09d9f7ccbbc7f41a28b73273b4ae7`. Added Coin Bypass under Tech Services → Farebox, before Coin mech INOP, Coin off line, and Coin bin missing. Existing Farebox entries are unchanged. PR39 remains excluded and the extra Share button in closed PR74 is not included.

[CI run 592](https://github.com/curtistheconqueror/bus-tracker/actions/runs/47214583617) and the targeted catalog order test passed. Facility Map, Defect Log and Down Sheet returned HTTP 200. Live catalog JavaScript matched the packaged build byte-for-byte, including the requested order in both catalog arrays. No production records were changed and no migration was needed. Separate review was waived by Curtis for this catalog-only release.

Native deployment `appgdep_6b11e961dad081918f0d71caef03eda9` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_163a1087a38481919df137c63c277e72`. Immediate rollback: Sites 214 / app 228 at `72d81c935073a898a92377e70f19d08dab590ae3`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_5837818f423c8191977a7cd05b364c6a`. Keep the existing map-aware Shop Cloud trigger.

### Previous publication — Sites 214 / application 228

Sites Version 214 / application 228 deployed 2026-12-03 05:26:55.473985 UTC from `72d81c935073a898a92377e70f19d08dab590ae3`. Use Save & Add Another to log a new defect and open a blank form for the same bus. Each defect keeps its own Down Sheet recommendation and membership; the next draft carries over only the bus. Save & Close finishes. Amerex → CNG now includes No modules detected. PR39 remains excluded.

[CI](https://github.com/curtistheconqueror/bus-tracker/actions/runs/47041375560) passed the build, lint, and isolated Chromium regression for a failed save and two independent defects on one bus. [CodeRabbit](https://github.com/curtistheconqueror/bus-tracker/pull/73) reviewed the final PR head `65aa97e862d56506121b2c556a5d294df829e1da`. A first Down Sheet link on an existing defect intentionally requires manual correction rather than whole-store Undo: a prior partial write is indistinguishable from an intentional unlinked record. Live Defect Log, Down Sheet and Fixed Repairs returned HTTP 200, and both changed assets matched the packaged build. No production records were saved and no migration was needed.

Native deployment `appgdep_6b10fd9ac5c48191a4a819ffef77c730` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_5837818f423c8191977a7cd05b364c6a`. Immediate rollback: Sites 213 / application 227 at `225cd8dfdf188d57fcc63402b2be54f013a5b173`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_5937302ed690819196062c7f533e3b57`. Keep the existing map-aware Shop Cloud trigger.

### Previous publication — Sites 213 / application 227

Sites Version 213 / application release 227 deployed 2026-12-02 17:01:12.434616 UTC from `225cd8dfdf188d57fcc63402b2be54f013a5b173`. Optional multiple Xs persist on one exterior defect across all four views. Undo last X and Clear all Xs are draft controls; saved defects use normal Mark as Fixed and Delete. No interior map, severity picker, extra defect-entry workflow, or Down Sheet recommendation change. PR39 remains excluded.

[CI run 577](https://github.com/curtistheconqueror/bus-tracker/actions/runs/46817279958) passed all 520 tests, including Chromium save/reopen and the isolated PostgreSQL migration fixture. [CodeRabbit](https://github.com/curtistheconqueror/bus-tracker/pull/72#pullrequestreview-6145314827) reviewed the exact head with no Major or Critical findings; [SD-QG](https://github.com/curtistheconqueror/bus-tracker/pull/72#pullrequestreview-6145389029) passed. The reviewed and merged trees matched. Live Map, Defect Log, Down Sheet and Fixed Repairs returned HTTP 200. Live draft smoke verified two curbside Xs, a third at the rear, Undo and Clear. No fleet record was saved during production verification. Physical device and simultaneous live edits were not exercised.

Production Shop Cloud migration `0003_keep_newest_damage_map.sql` was applied before deployment. Readback confirmed that enabled `public.bus_defects.bus_defects_keep_newest` calls `public.keep_newest_defect_damage_map()`. No fleet rows were rewritten. Keep the map-aware trigger when rolling back the app; the former client displays the latest X but cannot clear or change a versioned map. Do not rerun 0002.

Native deployment `appgdep_6b104ed021608191930247a7784943b7` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_5937302ed690819196062c7f533e3b57`. Immediate rollback: Sites 212 / application 226 at `5370b627b14e41e2f926264685c94b12f3ec07a2`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_a3e805fd00008191a2339f1e8b0cf147`.

### Previous publication — Sites 212 / application 226

Sites Version 212 / application release 226 deployed 2026-12-02 00:14:26.286960 UTC from `5370b627b14e41e2f926264685c94b12f3ec07a2`. The four exterior bus views now allow one optional X placed directly on the bus. Tap another point to move it; no named location or location dropdown. Saved defects can reveal the X under View damage X. Legacy named locations remain readable; no database migration.

[CodeRabbit reviewed the final PR #71 head](https://github.com/curtistheconqueror/bus-tracker/pull/71#pullrequestreview-6142483170); no new actionable findings. [CI run 560](https://github.com/curtistheconqueror/bus-tracker/actions/runs/46775419605), lint, production build and diff checks passed (509 tests pass, two browser skips). The live Defect Log initially showed cached named locations. The built-in Refresh loaded the new editor. Live smoke placed and moved the X at distinct Curb Side coordinates, placed it with the keyboard in Rear, and cleared it. No fleet record was saved. Physical touch check remains open.

Native deployment `appgdep_6b0f62dc22c48191870e220759a83dd9` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_a3e805fd00008191a2339f1e8b0cf147`. Immediate rollback: Sites 211 / application 225 at `6717287456d8b9b4366736e99fef91724cc995c7`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_fe84e63577f08191858aa87d1474dea1`. Refresh older clients before editing marked records. Sites 211 preserves the stored data but cannot display or distinguish coordinate-only marks. Older clients also cannot reliably clear a newer mark in a mixed-version edit.

### Previous publication — Sites 211 / application 225

Sites Version 211 / application release 225 deployed 2026-12-01 23:28:59.094600 UTC from `6717287456d8b9b4366736e99fef91724cc995c7`. The Defect Log groups all Bodywork choices with an optional four-view exterior map (18 zones). Exterior Damage is first; Interior Damage is second and uses notes only. The phone More menu has a Damage Map shortcut. Cross-category search remains available, clearly flagged; the map does not change any bus status. Location is mirrored in the existing Details text and Shop Cloud detail JSON; no schema migration, interior diagram or severity controls.

[CodeRabbit reviewed the final PR #70 head](https://github.com/curtistheconqueror/bus-tracker/pull/70#pullrequestreview-6142033283); no actionable findings on the final changes. [CI run 556](https://github.com/curtistheconqueror/bus-tracker/actions/runs/46768414584), lint, build, and diff checks passed; 504 tests passed with two browser skips. Matched reviewed, merged, and built source trees. Live Chromium verified the shortcut, Front / Windshield marking and clearing, Exterior before Interior, and Interior hiding the map, without saving real records. The first load immediately after publish hit a stale dynamic module error, which cleared on reload. Physical-device checks remain open.

Native deployment `appgdep_6b0f583501c88191a7a7830d29fc6087` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_fe84e63577f08191858aa87d1474dea1`. Immediate rollback: Sites 210 / application 224 at `0b922a79960d74ec0fd550280dc44c3474eab7ca`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_424c9533c5108191952298522ae97f40`.

Rollback to Sites 210 preserves notes and map metadata, but its older client can refuse edits on two unresolved same-issue reports on one bus filed within five days, even when they mark different zones. Refresh devices after publication and prefer a forward fix where practical; do not delete records to bypass the older check.

### Previous publication — Sites 210 / application 224

Sites Version 210 / application release 224 deployed 2026-11-30 21:47:45.318323 UTC from `0b922a79960d74ec0fd550280dc44c3474eab7ca`. Adds Pneumatic System → Interlocks INOP, with a note to refine the same record after diagnosis, and moves ABS warning to second under Brakes, after Brake inspection. No storage, migration, or hosting changes. PR39 remains excluded.

Production build, lint, diff checks, and [CI run 552](https://github.com/curtistheconqueror/bus-tracker/actions/runs/46519529604) passed. Local tests: 495 passed, 0 failed, 2 browser skips; TypeScript 241 existing diagnostics, 0 new. [CodeRabbit PR #69](https://github.com/curtistheconqueror/bus-tracker/pull/69#issuecomment-7292782005) reviewed the exact source and all four changed files. Map, Down Sheet, Defect Log and Fixed Repairs returned HTTP 200, and the live catalog asset matched the build byte for byte. The live Defect Log picker showed Interlocks INOP with its note and ABS warning second. The empty browser profile cannot open the Down Sheet add form without fleet data; no record was created or edited. Physical-device checks remain open.

Native deployment `appgdep_6b0deef47684819187eca0de860f6e50` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_424c9533c5108191952298522ae97f40`. Immediate rollback: Sites 209 / application 223 at `e0054a9dfca54281bfe112c3d5cd14c76a174e82`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_bb9cfbe271708191b6be8cc1cc22d07e`.

No other release is pending.

### Previous publication — Sites 209 / application 223

Sites Version 209 / application release 223 deployed 2026-11-25 23:56:12.045352 UTC from `e0054a9dfca54281bfe112c3d5cd14c76a174e82`. On tablet-size touch viewports only, hides the floating blue information strip that could cover Down Sheet rows. Section names (Off Property, Scheduled, Unscheduled, and Inspection) grow from 11 to 14 px, and their descriptions from 8 to 12 px. Count chips, the black frame, phone and desktop layouts, records, storage, and hosting are unchanged. PR39 remains held.

ESLint, production build and diff checks passed. [CI run 537](https://github.com/curtistheconqueror/bus-tracker/actions/runs/45724678311) passed 497 tests, including Chromium measurements of the actual tablet styles and the unchanged phone and desktop styles. [CodeRabbit PR #67](https://github.com/curtistheconqueror/bus-tracker/pull/67#issuecomment-7178172516) covered the exact release head. Public Map, Down Sheet, Defect Log and Fixed Repairs returned HTTP 200; the served Down Sheet CSS matched the build. Physical-device rendering and live repair data were not exercised.

Native deployment `appgdep_6b0775972e14819185f1c174f7514af7` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_bb9cfbe271708191b6be8cc1cc22d07e`. Public access and runtime revisions remain 2. Immediate rollback: Sites 208 / application 222 at `ea7071dc7cd9cb662b93c1e7ffe4aaaf23cbbe4f`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_555579f40ae8819180d1ad3648f69fe5`.

No other release is pending.

### Previous publication — Sites 208 / application 222

Sites Version 208 / application release 222 deployed 2026-11-25 23:48:20.875605 UTC from `ea7071dc7cd9cb662b93c1e7ffe4aaaf23cbbe4f`. Adds distinct Brakes symptoms “Pulls to R/S when service brakes are applied” and “Pulls to C/S when service brakes are applied” in the shared repair picker. Search returns both, and opposite-side reports are not mistakenly treated as duplicates. No migration or change to the tablet header, scan flow, storage, defect save rules, sync, or hosting. PR39 remains held.

ESLint, production build and diff checks passed. [CI run 534](https://github.com/curtistheconqueror/bus-tracker/actions/runs/45723711693) passed 497 tests. [CodeRabbit PR #66](https://github.com/curtistheconqueror/bus-tracker/pull/66#issuecomment-7178007435) covered all changed files at the exact release head. Map, Down Sheet, Defect Log and Fixed Repairs returned HTTP 200, and the served catalog asset matched the production build. No real fleet records were changed to verify.

Native deployment `appgdep_6b0773bf76888191942cba9bd80328c2` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_555579f40ae8819180d1ad3648f69fe5`. Public access and runtime revisions remain 2. Immediate rollback: Sites 207 / application 221 at `29538b916d5029ab3c11068424872db2cf2f142b`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_cfed301bf56081918b6d591d7a096b6d`.

No other release is pending.

### Previous publication — Sites 207 / application 221

Sites Version 207 / application release 221 deployed 2026-11-25 23:43:23.549182 UTC from `29538b916d5029ab3c11068424872db2cf2f142b`. Tablet-size touch viewports (761–1400 px wide and at least 600 px tall) use a compact Down Sheet header: REFRESH on its own row, SCAN and SHARE side by side, and PAGES below. PAGES starts closed and overlays the sheet without moving it. It uses the shared destinations, highlights Down Sheet, and respects Lite Mode. The existing tablet frame, phone/desktop navigation, other pages, Scan, Share, records, storage and hosting are unchanged. PR39 remains held.

ESLint, production build, and diff checks passed. [CI run 531](https://github.com/curtistheconqueror/bus-tracker/actions/runs/45723103426) passed 496 tests, including the Chromium check of the built Down Sheet on tablet, phone portrait/landscape, and desktop. The check also covers Pages overlay/dismissal, scanner entry and Share drawer, and Lite Mode. [CodeRabbit PR #65](https://github.com/curtistheconqueror/bus-tracker/pull/65#issuecomment-7177617066) covered all four changed files across the original and incremental reviews, including the exact release head; its browser-fixture exit finding was addressed and the final review had no new actionable findings. Map, Down Sheet, Defect Log and Fixed Repairs returned HTTP 200. Live Down Sheet CSS and JavaScript matched the build. Physical devices, photos, actual sharing, and live records were not exercised.

Native deployment `appgdep_6b0772968e208191b749afff78caa678` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_cfed301bf56081918b6d591d7a096b6d`. Public access and runtime revisions remain 2. Immediate rollback: Sites 206 / application 220 at `1eaf1bbf63bf2c4b1268d241cab1b9be6abf069f`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_404d375ff7dc81918b452159f040826b`.

No other release is pending.

### Previous publication — Sites 206 / application 220

Sites Version 206 / application release 220 deployed 2026-11-25 23:11:41.557026 UTC from `1eaf1bbf63bf2c4b1268d241cab1b9be6abf069f`. Adds an 18 px leading gap and a 2 px black outline around the actual Maintenance Down Sheet at touch viewports 761–1400 px wide and at least 600 px tall. Styles are isolated in the Down Sheet tablet stylesheet. Phone layouts, narrower split views, mouse-only desktops, navigation, scanner, workflows, data, storage and hosting are unchanged. Pages and header layouts shared as mockups are not part of this release. PR39 remains held.

ESLint, production build, diff checks, and [CI run 525](https://github.com/curtistheconqueror/bus-tracker/actions/runs/45718896889) passed, with 495 tests and no skips in CI. [CodeRabbit PR #64](https://github.com/curtistheconqueror/bus-tracker/pull/64#issuecomment-7177182948) reviewed all three changed files at the exact commit with no actionable findings. Map, Down Sheet, Defect Log, and Fixed Repairs returned HTTP 200; the live Down Sheet CSS matched the compiled artifact byte-for-byte. Physical tablet, phone and local fleet data were not exercised.

Native deployment `appgdep_6b076b2714808191ba75d4174e25ab3f` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_404d375ff7dc81918b452159f040826b`. Public access and runtime revisions remain 2. Immediate rollback: Sites 205 / application 219 at `d7df976b0cd7fec682407c9cc335a836dab6a6d6`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_f9d22b00e324819193666243659b5794`.

No other release is pending.

### Previous publication — Sites 205 / application 219

Sites Version 205 / application release 219 deployed 2026-11-25 23:04:58.042903 UTC from `d7df976b0cd7fec682407c9cc335a836dab6a6d6`. Addresses all four SD-QG findings on PR #62. The Detailed light-theme frame stays 1 px in every work state; the status color paints inside it so the header, rows, and footer do not shift. The outline swatch follows the saved card view and theme unless customized. The labeled closing line and its visibility settings are preserved. Added runtime geometry and source-binding regressions and declared the existing PostCSS 8.5.14 build-time dependency. Compact, fleet records, storage, sync, and hosting are unchanged. PR39 remains held.

ESLint and production build passed. [CI run 523](https://github.com/curtistheconqueror/bus-tracker/actions/runs/45717734939) ran 494 tests, all passing including the Chromium geometry check at 320, 390 and 1280 px. [CodeRabbit PR #63](https://github.com/curtistheconqueror/bus-tracker/pull/63#issuecomment-7177017490) reviewed the exact source with no actionable findings; its default lockfile exclusion was independently checked (one root dev-dependency entry, exact version retained, clean npm ci). Map, Down Sheet, Defect Log, Fixed Repairs and Settings returned HTTP 200; live Defect Log CSS matched the build bytes. Physical iPhone and real fleet data were not exercised.

Native deployment `appgdep_6b076993b7608191935489bfc35e7ede` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_f9d22b00e324819193666243659b5794`. Public access and runtime revisions remain 2. Immediate rollback: Sites 204 / application 218 at `50340aef96e9bc87f9b8d43b7c485af97fab3d9d`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_ede58b709fac81918d39415c9ef46061`.

No other release is pending.

### Previous publication — Sites 204 / application 218

Sites Version 204 / application release 218 deployed 2026-11-25 22:39:33.488072 UTC from `50340aef96e9bc87f9b8d43b7c485af97fab3d9d`. Detailed light-theme Defect Log cards have thin black bus and defect outlines, preserving chosen bus outline colors and colored work-state rails. When the existing Closing Line preference shows the footer, it is solid black with its original white-on-black label and height, including with the optional number rail. Compact, timestamps, records, storage, sync, and hosting are unchanged. PR39 MCP remains held and excluded.

ESLint, production build, all 491 local tests, and diff checks passed. [CI run 520](https://github.com/curtistheconqueror/bus-tracker/actions/runs/45714445250) passed. [CodeRabbit PR #62 review](https://github.com/curtistheconqueror/bus-tracker/pull/62#issuecomment-7176541937) covered the exact source commit and all four changed files with no actionable comments. Map, Down Sheet, Defect Log, and Fixed Repairs returned HTTP 200. The live Defect Log CSS and JavaScript matched the build byte-for-byte. Managed preview could not start; physical iPhone appearance and local fleet data were not verified.

Native deployment `appgdep_6b07639f63408191a9bb53e4e03e9ea2` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_ede58b709fac81918d39415c9ef46061`. Public access and runtime revisions remain 2. Immediate rollback: Sites 203 / application release 217 at `2c00cf88bbe51894ad588ac3585122fe025fdf92`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_71cfdae29cf88191bec50026bef6d549`.

No other release is pending.

### Previous publication — Sites 203 / application 217

Sites Version 203 / application release 217 deployed 2026-11-25 22:06:08.501348 UTC from `2c00cf88bbe51894ad588ac3585122fe025fdf92`. Detailed Defect Log bus cards show OLDEST directly below LATEST, using the original logged time of the oldest dated, not-completed, non-removed Defect Log record on that bus across feed windows and search. The repeated issue preview is removed from the detailed card face; the individual expanded rows and Compact preview are preserved. LATEST, OLDEST, and the expanded LOGGED, UPDATED, and LAST REPORTED timestamps grow from 9 px to 12 px at the default root size. Their underlying timestamps, sorting, data, storage, sync, and hosting configuration are unchanged. PR39 MCP remains held and excluded.

Exact-source ESLint, production build, 489 local tests, and diff checks passed. A mutation using the last update instead of the original logged time failed the new regression test. GitHub CI [run 518](https://github.com/curtistheconqueror/bus-tracker/actions/runs/45708842602) passed. [CodeRabbit reviewed the exact PR #61 head](https://github.com/curtistheconqueror/bus-tracker/pull/61#issuecomment-7175650210). The public Map, Down Sheet, Defect Log and Fixed Repairs returned HTTP 200. The served Defect Log JavaScript and stylesheet matched the checked production artifact byte-for-byte. The managed browser preview could not start, so actual physical iPhone layout and fleet data are unverified.

Native deployment `appgdep_6b075bc8d554819192aeefb860b2267e` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_71cfdae29cf88191bec50026bef6d549`. Public access and runtime revisions remain 2. Immediate rollback: Sites 202 / application release 216 at `8cdd02358b07301ca4739a5416865736c9686ef4`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_27f08c6b3e00819191b39b6a1a12bf47`.

No other release is pending.

### Previous publication — Sites 202 / application 216

Sites Version 202 / application release 216 deployed 2026-11-25 04:30:06.350181 UTC from `8cdd02358b07301ca4739a5416865736c9686ef4`. In Fixed Repairs → Completed Repair History, emoji/category subtitles such as Amerex and Suspension and Steering increase from 9 px to 12 px. Issue descriptions, other headings, data, storage, sync, and hosting configuration do not change. PR39 MCP remains held and excluded.

Exact-source ESLint, production build, 486 tests, and diff checks passed. GitHub CI run 514 succeeded. [CodeRabbit reviewed the exact PR #60 head](https://github.com/curtistheconqueror/bus-tracker/pull/60#issuecomment-7152790675) with no actionable findings. Isolated Chromium preview confirmed four synthetic cards at desktop and 360/415 px phone-like widths: 12 px labels, unchanged 13 px issue text, no overlap or horizontal overflow. The public Map, Down Sheet, Defect Log and Fixed Repairs returned HTTP 200; the served Fixed Repairs stylesheet includes the scoped 12 px rule. No real data was written. Physical iPhone verification remains open.

Native deployment `appgdep_6b06644737e081918ca934338170efdd` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_27f08c6b3e00819191b39b6a1a12bf47`. Public access and runtime revisions remain 2. Immediate rollback: Sites 201 / application release 215 at `24ccb374a578f7ffa80fa4037399aaa6ab5b953b`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_efe1de3a58d4819199e7ecfc58805473`.

No other release is pending.

### Previous publication — Sites 201 / application 215

Sites Version 201 / application release 215 deployed 2026-11-25 at 03:29:24.389651 UTC from `24ccb374a578f7ffa80fa4037399aaa6ab5b953b`. Only the Maintenance Down Sheet title default increased, from 15 px to 17 px. Legacy 15 px values without customization metadata take the new default; other stored sizes and colors are preserved, and a newly selected 15 px size is retained. No fleet data, sync, hosting configuration, or storage key changed. PR39 remains excluded.

Exact-source production build, ESLint, 486 tests, and `git diff --check` passed. GitHub CI run 510 succeeded and CodeRabbit completed on this exact PR #59 head without a release blocker. The live title rendered at 17 px in Chromium. Physical iPhone layout remains unverified.

Native deployment `appgdep_6b06560fac348191b1f15b181d5c1c21` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_efe1de3a58d4819199e7ecfc58805473`. Public access and the runtime environment remain unchanged. Rollback: Sites 200 / application release 214 at `4d205dbef009f1a74aff807dd6db474c6ddb97d3`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_b44b682c12d48191a184a89654ff3adc`.

No other release is pending.

### Previous publication — Sites 200 / applications 212–214

Sites Version 200 / application release 214 deployed 2026-11-25 at 03:11:32.770199 UTC from `4d205dbef009f1a74aff807dd6db474c6ddb97d3`, carrying 212 and 213. The Defect Log no longer adds the normal older-buses banner when changing windows; the unavailable-window and search notices remain. The Down Sheet has REFRESH, SCAN and SHARE, compact shift/counts/filter tabs, five watch lists, and CLEAR DOWNSHEET in Settings. Phone CSS addresses crowded Defect Log bus numbers, the welcome heading and the Map DECOMMISSIONED tile. No migration, sync, storage-key addition or rename; seven retired panel keys are left untouched on devices. PR39 MCP remains held and excluded.

Exact-source production build, 485 tests (zero failures or skips), ESLint and `git diff --check` passed. Managed Chromium preview verified closed-by-default panels, mutually exclusive switching and repeat-tap collapse, Mystery, Scan, the four Share drawer actions, Settings’ CLEAR DOWNSHEET control, and Maintenance → Union with all six roles and the heading below Close at desktop width. Preview and live Chromium verified THIS SHIFT and ALL without the normal older-buses banner or a feed-height change. Live Chromium opened the Down Sheet Share drawer, Mystery (open and close), and Scan dialog. No records were changed, no share or upload was performed, and Clear was not activated. Physical iPhone, phone CSS geometry (developer measurements in the archive), synthetic clear confirmation/undo, and installed/offline checks remain open.

Native deployment `appgdep_6b0651dfd5408191b3484bc0edcff59c` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_b44b682c12d48191a184a89654ff3adc`. Public URL, access policy revision 2 and runtime environment revision 2 are unchanged. Immediate rollback: Sites 199 / release 211 at `db6683d66884c3a25de88c896561a3226e1f67b2`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_c5dabcca09ec819181a8579372e1621f`.

The approved queue and detailed checks are archived in [PUBLISH_RELEASE_212_214.md](docs/archive/PUBLISH_RELEASE_212_214.md). The publish queue is reset to NONE PENDING.

### Previous publication — Sites 199 / application 211

Sites Version 199 / application release 211 deployed 2026-11-25 at 00:12:04.200721 UTC from `db6683d66884c3a25de88c896561a3226e1f67b2`. DAILY STATS and its five tiles are removed from the Defect Log; + LOG DEFECT and SEARCH sit under the header, or under the Scan drawer when open. The retired stats key is left untouched on existing devices. No migration, sync, storage-key addition, hosting change or fleet-record modification. PR39 MCP remains held and excluded.

Exact-source production build, 485 tests (zero failures or skips), ESLint and `git diff --check` passed. Live Facility Map, Down Sheet and Defect Log returned HTTP 200. The live Defect Log response contains the header actions, then LOG DEFECT and SEARCH, then LIVE DEFECT FEED, with no DAILY STATS bar. The cloud browser could not open the managed preview or bind the live tab, so visual spacing and a physical iPhone are not independently verified. The queue records the prior developer width checks.

Native deployment `appgdep_6b0627cca0708191a332f0b1b29af2c3` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_c5dabcca09ec819181a8579372e1621f`. The public URL, audience revision 2 and runtime environment revision 2 are unchanged. Immediate rollback: Sites 198 / application release 210 at `8ed0ce2dbf5c5eea6025b846440d43a650d4183c`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_e08cb5db2244819183afb7d356bac441`.

The approved queue is archived in [PUBLISH_RELEASE_211.md](docs/archive/PUBLISH_RELEASE_211.md). The publish queue is reset to NONE PENDING.

### Previous publication — Sites 198 / application 210

Sites Version 198 / application release 210 deployed 2026-11-24 at 23:04:43.361149 UTC from `8ed0ce2dbf5c5eea6025b846440d43a650d4183c`. The Defect Log header is REFRESH, SCAN and SHARE. SCAN offers three sheet-specific tiles; SHARE opens Defects Logged; QUICK FILTERS is on the feed row; UNDO LAST is shown only when usable. SCAN BATCHES and CLEAN UP moved to Settings; AI Operator is on the map and reachable in the phone More menu. No migration, storage-key rename, sync or hosting configuration change. PR39 MCP remains held and excluded.

Exact-source production build, all 485 tests (zero failures or skips), ESLint (no lint diagnostics), and `git diff --check` passed. Exact-build Chromium opened all three scanner dialogs without scanning or uploading; it opened the Defects Logged share and Quick Filters, followed Settings → Scan Batches, and reached the no-eligible-records alert through Settings → Clean Up. Live Chromium verified the new header and tile row, Down Sheet scanner, Share drawer and its three actions, Quick Filters, and the Settings Scan Batches route and panel. It also verified that the Clean Up control was present. The live browser had no device-local fleet, so the other two scanners were disabled there. No live undo, cleanup, file upload or share was executed, and no fleet records were changed. Physical iPhone/Safari, phone More → AI Operator, populated-device Undo Last and Clean Up, Home Screen and offline remain device checks.

Native deployment `appgdep_6b06180053cc8191a86605cf420b267c` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_e08cb5db2244819183afb7d356bac441`. The existing public URL, audience revision 2 and runtime environment revision 2 are unchanged. Immediate rollback: Sites 197 / application release 209 at `9a7cc1f417c53689ee62b5f564609e2a0dc5b32a`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_f9ecbfe3cdb88191b5ff93c099266722`.

The approved queue and phone checklist are in [PUBLISH_RELEASE_210.md](docs/archive/PUBLISH_RELEASE_210.md). The publish queue is reset to NONE PENDING.

### Previous publication — Sites 197 / applications 207–209

Sites Version 197 / application release 209 deployed 2026-11-24 at 21:03:26.739201 UTC from `9a7cc1f417c53689ee62b5f564609e2a0dc5b32a`. It includes 207 and 208: the Defect Log top box holds + LOG DEFECT and SEARCH; LIVE DEFECT FEED puts the count above the view controls; the unlit ALL drop-down exposes eight logged-time choices, including PREVIOUS SHIFT. Fixed Repairs offers PREVIOUS SHIFT as well. No migration, storage-key rename, sync, AI Operator, or hosting configuration change. PR39 MCP remains held and excluded.

Exact-source production build, all 484 tests (zero failures or skips), ESLint (no lint diagnostics), and `git diff --check` passed. No exact-source GitHub Actions run was reported. Chromium on the production build and the live site confirmed the eight options, PREVIOUS SHIFT face and shift-hours banner, clearing search when reselecting ALL, DETAILED/COMPACT selection, the unlit window picker, and the Fixed Repairs option. Live navigation rendered Defect Log, Fixed Repairs, Down Sheet, and Facility Map. No fleet records were added, edited, or moved. A physical iPhone's native picker, phone-width layout and actual card rendering with device-local defect records, Home Screen and offline checks were not independently verified.

Native deployment `appgdep_6b05fb91242481918428e2cfe699fe63` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_f9ecbfe3cdb88191b5ff93c099266722`. The existing public URL, access policy revision 2 and runtime environment revision 2 are unchanged. Previous-live rollback: Sites 196 / application release 206 at `e649c644c28b66f4bc7d4494726a79834a80164b`, saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_5a0ebd9dfc8c8191b3981192f36f6f0e`.

The former queue and remaining device checks are archived in [PUBLISH_RELEASE_207_209.md](docs/archive/PUBLISH_RELEASE_207_209.md).

### Previous publication — Sites 196 / application 206

Sites Version 196 / application release 206 deployed 2026-11-23 at 23:36:15.204248 UTC from `e649c644c28b66f4bc7d4494726a79834a80164b`. The Log Defect BUS box says "Tap twice to type bus#" and gives a selected bus a location pill opening the existing BUS LOCATION move window; successful moves replace UNDO LAST. B11/B12 are short labels in that pill. Down Sheet retains its existing bus selector. Releases 198–205 were already live in Sites 195 from `55812e1829f4a9469e901fb092980f3f86c5e536`; this publication retains them and adds 206. The prior queued handoff's Sites 194 / release 197 live baseline was stale.

Fresh exact-source production build, all 482 regression tests (zero failures/skips), ESLint (zero errors/warnings) and whitespace checks passed. An independent source review found no confirmed release blocker; no exact-source GitHub Actions run is claimed. Managed preview served the unchanged production build after the Vite development preview failed on its network-interface API. In cloud Chromium, the new placeholder, Bus 17533 plus CNG East pill, BUS LOCATION modal open/cancel and unchanged `Bus 17533 · CNG East` Down Sheet label passed. No move, save or undo was performed.

Native deployment `appgdep_6b04cdea6f6081919542269fc5b8fbc7` succeeded; saved version `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_5a0ebd9dfc8c8191b3981192f36f6f0e`. Runtime environment revision 2 and public audience revision 2 are unchanged. All eight live routes returned HTTP 200 with FLEETSTEP; all 63 public browser/static assets matched the tested build bytes. The live placeholder was checked in Chromium. That fresh live browser had no device-local fleet; selected-bus live modal and populated Down Sheet checks were not performed, and no fleet was seeded. Physical phone/Safari/Home Screen, touch keyboard and offline checks remain unverified. The accepted 360px placeholder clipping and missing focus return after modal close remain as documented. No production fleet records, cloud configuration, schema or credentials were changed.

Previous-live rollback: Sites 195 / application release 205 at `55812e1829f4a9469e901fb092980f3f86c5e536`. Its saved version is `appgprj_6a6f71ee10748191be94e962b3e665c2~appgver_12ff577f153081918db0ea71ee24759d`. The full former queue is in `docs/archive/PUBLISH_RELEASE_198_206.md`. PR39 was excluded.

### Previous publication — Sites 195 / application 205

Sites 195 deployed `55812e1829f4a9469e901fb092980f3f86c5e536` on 2026-11-23 at 04:34:18.238897 UTC, carrying releases 198–205. Successful deployment: `appgdep_6b03c244e16c819191e44012e05a7c4c`. This recovered record is grounded in authoritative Sites version/deployment state and the earlier verified publication; the checks for 205 were not rerun as part of 206. It is the actual previous-live rollback, superseding the stale queue's Sites 194 / release 197 baseline.

### Previous publication — Sites 194 / application 197

Sites Version 194 / application release 197 deployed 2026-11-18 at 03:28:47.647741 UTC from `12822f60c7e5d76d3702108b33711cc116ca4f61`. Installed copies reopen the remembered page after safe document/hydration readiness; Doors picker receives its display-only emoji. PR50 CodeRabbit final review covered this exact SHA with no actionable comments; CI451 (44229747699) passed. Production build and 470 tests passed; ESLint zero errors and one preexisting warning. Browser loopback regression proved delayed-script/stalled-destination recovery; live HTTP200 and exact corrected inline script verified on Map, Defect Log, Down Sheet and Settings. Live Defect Log rendering checked. Physical iOS/Home Screen and real garage network behavior remain unverified. The initial service-worker document request remains unbounded; readiness taking more than the 2.5-second script budget falls back to map for that run. Sites192 and193 were saved candidates, never deployed. Rollback: Sites191 at a9f610d42123cd6cfaaf32b61d8c78048d585c82.

### Previous publication

Sites Version 191 / application release 196 deployed 2026-11-17 at 07:12:36.997726 UTC from `a9f610d42123cd6cfaaf32b61d8c78048d585c82`. Curtis explicitly requested only two Defect Log changes and live publication: ADVANCED ACTIONS starts collapsed on each visit while its button remains; Detailed becomes the default and precedes Compact. Saved explicit card-view choices remain supported. Editor Advanced Details, other pages and operational records are unchanged.

PR49 CodeRabbit completed at `50810e7` with no actionable comments and minimal merge/security risk; exact-head CI 44035855706 passed. Local production build, 469 tests and lint pass (zero lint errors, one existing ignored .remember file warning). Standalone TypeScript has the same 238 diagnostics as the isolated pre-change baseline after normalizing file paths/line numbers; no new errors. Browser interaction and physical-device verification were unavailable in this task. Previous release verification is preserved below.

Rollback: Sites 190 / `sites-v190` at `a1d90e85a6489ab9c6ff636e50ed813d98363978`. Legacy-look archive remains untouched.

### Previous publication

Sites Version 190 was deployed 2026-11-17 at 06:11:14.623645 UTC from `a1d90e85a6489ab9c6ff636e50ed813d98363978`, after Curtis approved making the redesign live. It includes the entire previously queued application release 194 plus application release 195 (PR48 compact mobile navigation and optional defect cards). No prior queued feature was discarded. PR39 remains unmerged and excluded.

Exact-head CI passed; the merged source tree equals reviewed `05ea7aa`. Local production build, lint and 468 tests passed. All eight live routes returned 200; 76 emitted browser/static assets matched the release build. Live Chromium passed 24 route/viewport checks and navigation/card interaction flows. Four recoverable React #418 hydration warnings occurred on Settings: independent server/client clocks cross a minute boundary in its hidden SHIFT ENDS IN display. The component and clock module are byte-unchanged from the pre-redesign baseline. Fresh UTC/Chicago core-route checks were clean; this is not established as a cache issue. Physical iPhone/Safari/Home Screen, hardware safe areas, VoiceOver and native share are not claimed; the heat scanner and sheet identifier still need a real photograph.

Previous-live rollback is Sites 189 at `a009c08fad02aa6859ec6445784f744c6e269c8d`. The requested pre-redesign code remains on `legacy/pre-minimalist-20261117-103f00d` at `103f00d15e73d09642720963043b16b05347c440`. Full queued-work history is archived in `docs/archive/PUBLISH_RELEASE_194_195.md`; release evidence is in `docs/RELEASES.md`. Older publication sections below are historical.

## Domain ownership

Application 193 was published 2026-10-25 at 21:45:24.014279 UTC. ADVANCED
ACTIONS drawers use navy on the Defect Log and purple on the Down Sheet;
both openers are taller and DAILY STATS has a taller accent-edged bar.
Only two stylesheets and their tests changed; service-worker v7 is unchanged.
Local and exact-source CI lint/build/388 tests passed, and an independent cold
read found no actionable defect. Eight live HTTP routes and 40 asset byte
comparisons passed, including checks of the delivered CSS contracts.
Those are source/asset checks, not computed-style or browser interaction tests.
Phone/Safari/Home Screen and shop-computer/iPad drawer wrapping, contrast and
focus checks remain manual. See docs/RELEASES.md for evidence and limits.
Rollback is application 192 / Sites 188, `sites-v188` at
`2ddc026c139c45acec7c24128633841d96e7dee3`. Later documentation-only work was
preserved on main. PR39 remains separately held; no Supabase or credentials
were changed by this release.

Application 192 adds Incidents and Shop Talk alongside the five operational
surfaces above. Both use device-local stores, do not sync, and are excluded
from MASTER EXPORT/IMPORT. A device move or loss does not carry these records.
Incidents does not replace supervisor reporting. Shop Talk keeps handled notes.
The grouped HVAC picker adds Heating; No Heat Buses reads repair identity,
while A/C Buses continues to include heating repairs in the shared category.
The category glyph is now ❄️+♨️. No navigation badge was added.

Published 2026-10-23 02:26:48.844011 UTC. Eight HTTP routes and 40 deployed
asset byte comparisons passed, including service-worker v7 and both new
surface bundles. Local and exact-source CI lint/build/388 tests passed.
Fresh browser interaction, native phone/iPad/Safari and offline-device checks
remain unperformed here. An existing generated Defect Log preload reference
is absent from build output; the actual manifest asset was verified.
Rollback is application 191 / Sites 187, `sites-v187` at
`b33775685b61acafdf4325807c82e92281c9fc2c`.
PR39 MCP remains unmerged and excluded; no Supabase or credential changes were
made by this release. See docs/RELEASES.md for publication identifiers.

These boundaries prevent synchronization bugs:

- The Facility Map owns physical bus location and operating status. Repairs entered there must be explicitly routed to the Defect Log, Down Sheet, or both; the map must not maintain an ambiguous third defect log.
- The Down Sheet owns formal maintenance scheduling and active Down Sheet membership.
- The Defect Log owns records created directly from the Defect Log.
- Fixed Repairs reads completed structured defects from the fleet record and owns only their completion-detail edits; it is not a separate duplicate repair store.
- Fleet Campaigns owns independent working lists and must not mutate fleet, Down Sheet, Defect Log, or Fixed Repairs records. Its one read outside its own storage is the fleet, borrowed read-only so the Work Time panel can total Defect Log repair hours alongside campaign rows; the page never writes fleet storage back.
- Work time is an aggregation, not a store. It records nothing of its own: it reads hours already saved on campaign rows and on completed repairs, so a time total can never disagree with the record it came from.
- Repair and status changes may synchronize across surfaces; Down Sheet or Defect Log edits must not silently relocate a bus.
- A bus may have multiple independent repair records. The phone Defect Log groups them visually by bus but does not merge or discard the underlying records.

## Non-negotiable behavior

Preserve these rules through refactors and backend migration:

- Fleet identity is stable. Routine bus editing must not create duplicate IDs or duplicate fleet numbers.
- Occupied-space moves and swaps are atomic. Capacity failures must leave every bus unchanged.
- Existing LocalStorage payloads and migrations must remain readable until a verified server migration exists.
- Main Garage and In Service / On Road normalize to blue with no active defects and green with active defects.
- Shop work areas normalize to Work in Progress when appropriate. CNG East and CNG West defect-carrying buses normalize to Out of Service.
- A road call remains a separate condition. It does not become a down bus merely because roadside repair is in progress; tow-in or confirmed return can change that outcome.
- Down Sheet membership and the DS badge identify the same active buses regardless of physical location. Badge visibility and badge filters never alter membership.
- Mystery logic excludes decommissioned buses, Main Garage ready rows, bays 11 and 12, and road buses. It identifies eligible on-property work-area buses that are absent from the Down Sheet.
- Completing one linked repair must not erase unrelated active defects.
- Work states are Inspected, Diagnosed and Parts on order, and that set is closed. A state may be added later; one already written onto records must not be removed or renamed. An absent key means not ticked, and unticking deletes the stamp with the key so a name never outlives the tick that made it.
- A finding is what the shop found, not what the driver reported, and it renders through defectLabel so every surface shows it. Anything that builds its own defect line must go through that function rather than reassembling category and issue, or the finding silently stops reaching the Down Sheet. It is typed in the Defect Log's ADVANCED DETAILS, on the Down Sheet row editor once a repair is marked done, and on Fixed Repairs; the Defect Log's main form asks ESTIMATED TIME OF REPAIR in the slot the finding used to hold, at Curtis's request, as redundant with the description above it. A finding cleared on an open defect can be restored by the next Down Sheet save of a card still carrying the old wording — a pre-existing behaviour of `applyDownEntryToFleet`.
- ESTIMATED TIME OF REPAIR is a per-defect estimate and is NOT billable time. `repairHours` and `diagnosticHours` are hours worked and reach the Work Time panel; `estimateHours` never does. It outranks every other source of an estimate — the billable hours, the shop's own repair-time ledger, and the catalog. The Defect Log's box owns the defect's estimate and the Down Sheet's boxes own the sheet's: a card BUILT from an estimated defect is seeded from it, and nothing carries a sheet figure back onto the record, because a card still holding a seeded number would resurrect an estimate somebody had cleared.
- Fixed Repairs owns the view of its own history. It narrows by WHEN A REPAIR WAS FIXED — `completedAt`, falling back to `updatedAt` so a record cleared from the Down Sheet still dates correctly — never by when the defect was logged, and its share carries exactly the repairs on screen with the window named in the heading. Both drop-downs offer the same seven windows through to 30 days — they were two lists for one release, on the argument that a month is every record a live board has, which was wrong because a deferred defect sits on that board for as long as it takes. Its scope bar names every filter that narrowed the list: the window, the category and the search, each measured against the stage above it.
- PATH TO REPAIR is keyed for every repair and reachable from TWO screens: the PTR button inside the Defect Log's FOCUS view, and a PTR button on every Fixed Repairs history card. Curtis asked for the second — *"The path to repair should be for everything"* — and Fixed Repairs is where somebody is standing the moment after they finish the job. The panel itself is one component, `src/components/defects/path-to-repair-panel.tsx`; both hosts hold the libraries and pass them in, because each one's own button reads the writeups to choose between PTR and PTR +. Its colours are its own `--ptr-*` names, mapped by each host, so the Defect Log's page themes still drive it and Fixed Repairs gets its own green. Further entry points — the Defect Log's feed cards, the defect editor, the Down Sheet — remain open and are Curtis's call.
- Defect Log totals count direct Defect Log records only. Down Sheet or tracker records may display for continuity but do not inflate that count.
- A reviewed photo import is authoritative for the Down Sheet only: it replaces every prior Down Sheet row, reconciles every DS badge, lists buses coming off before approval, and remains undoable. It must never delete or complete Defect Log records.
- Export and import remain the durable recovery path while Shop Cloud is introduced, configured, and verified across devices.

## Historical release state — application 191

Application release 191 is live as Sites platform Version 187 from b33775685b61acafdf4325807c82e92281c9fc2c, deployed 2026-10-20 at 19:35:00.450217 UTC. PR38 adds COPY, SHARE and SHARE PAGE under the Defect Log FOCUS heading. Exports include all the selected bus's non-hidden Defect Log records despite board filters; a scope notice explains any difference from the filtered view. HTML is escaped and self-contained, filenames use the local date, prior-year records identify their year, and a polite live region announces copy/share/download outcomes. No stored data, schema, dependency, public asset, permission or hosting configuration changed.

Sites deployment appgdep_6ad7c25a710c819198921cf4db16f5ed succeeded with public audience unchanged. Local lint/build and 360 tests passed on GitHub's merge candidate 1aba8a8, whose full tree is identical to the actual merged release. PR-head CI 39368201168 and exact merged-source CI 39484398384 both passed; the latter's logs confirm 360 pass, zero fail. All seven CodeRabbit inline findings are resolved and its latest review covers c92e819 with no new actionable comments. Ten additional Node VM checks execute the actual sharing handlers with browser API stubs; these are not browser interaction checks.

Postpublication: all six public routes return 200 and 33 emitted assets match the tested bytes, including the Defect Log bundle carrying FOCUS sharing. A generated optional preload names an un-emitted file and returns 404, as on previous releases; the actual bundle is available. Browser-control tools were unavailable, so fresh layout/hydration, native phone share, VoiceOver, Safari/Home Screen and offline-device checks are not claimed. One minor limitation remains: a share finishing after focus changes can report its status on the later bus; its payload stays scoped to the original bus. Rollback: application 189/190 / Sites 186 from c9c03d661177c04706f7beb33f2e4c24bf728e58, tag sites-v186. Tags sites-v187 and sites-release191 identify the new release. No production records were touched. The divergent claude-contributions mirror branch was preserved because it cannot fast-forward to main. See docs/RELEASES.md and docs/archive/PUBLISH_RELEASE_191.md.

### Previous releases 189 and 190

Application releases 189 and 190 are live together as Sites platform Version 186 from c9c03d661177c04706f7beb33f2e4c24bf728e58, deployed 2026-10-14 at 21:07:34 UTC. Release 189 gives the DEFECTS LOGGED quick-filter count a selectable span shared with its drawer, and keeps that count current while the menu is open. Release 190 makes the Defect Log AI OPERATOR ask before leaving for Facility Map, opens grouped defect and Down Sheet repair pickers on section titles, and reduces typing stutter by leaving unchanged picker work alone. A typed query still searches the full catalog, and the Defect Category picker stays flat. No storage key, schema, dependency, permission, or public asset changed.

Sites deployment appgdep_6acfef0f1c9c8191b74b886401a42328 succeeded at the existing public URL with audience unchanged. The exact merged source passed the production build, lint and 359 tests locally; PR #37 CI run 38630239061 passed on the same feature tree, and CodeRabbit completed its review through 86afbc7 with no actionable comments or review threads. Six public routes returned HTTP 200, and the live Defect Log page bundle matched the tested build byte-for-byte (SHA256 ADB2BCC4D4918A0108F4FCC37BA5E76073EF078431E30455668A05BD58073543). Interactive hydration, physical Safari/Home Screen, offline device use, and subjective typing feel were not verified in this release check. Rollback is application 188 / Sites 185 from 3b19e339446a9784898aa1cdd1f37b514c3a9d7d. See docs/RELEASES.md and docs/archive/PUBLISH_RELEASE_189_190.md.

### Previous release 188

Application release 188 was published as Sites platform Version 185 from 3b19e339446a9784898aa1cdd1f37b514c3a9d7d on 2026-10-14 at 01:06:44.898408 UTC. The Defect Log feed has a session-only WHEN LOGGED selector; active search bypasses its window and SHOW ALL DATES remains outside the collapsed drawer. The corrected source refreshes the clock every 30 seconds, measures TODAY from real local midnight, and uses the same instant for limits, record ages and labels. No storage key, schema, dependency or permission changed.

Sites deployment appgdep_6aced59af00c819186aac11111341181 succeeded with public audience unchanged. Local lint, production build and 354 tests passed. CI run 38488281309 independently reports lint/build and 354 passing tests; its checkout was the PR test merge 0365b6e, so local merged-source verification is recorded separately. All CodeRabbit inline findings, issue comments and review bodies on PR34/35 were reviewed against the corrected source. PR34's two historical threads remain unresolved in GitHub despite their fixes being present; PR35's same-clock thread is resolved. Docstring coverage and the review runner's ESLint installation timeout do not establish product defects.

Postpublication: six routes return 200; 33 emitted live JS/CSS/icon/cache assets match the tested build bytes. The actual Defect Log bundle contains WHEN LOGGED, SEARCHING EVERY DATE and SHOW ALL DATES. An optional preload still names an un-emitted file and returns 404, as documented for the previous release. Browser automation failed to initialize, so hydration, filter interaction, idle shift rollover, physical Safari/Home Screen and offline acceptance are not claimed. No operational data was changed. Rollback is application 187 / Sites 184 from b182776394e2b3b59ef7b969c58bf35c9c93f6a2; sites-v185 and sites-release188 identify the newly deployed source. See docs/RELEASES.md and docs/archive/PUBLISH_RELEASE_188.md.

### Previous release 187

Application release 187 is live as Sites platform Version 184 from b182776394e2b3b59ef7b969c58bf35c9c93f6a2, published 2026-10-11. The reconciled source preserves the previously deployed Defect Log equal action row, narrow-screen wrapping and neutral PTR help text while adding the FS PNG Apple icon, separate maskable artwork, v6 offline cache, and version-6 MASTER EXPORT/IMPORT coverage for PTR writeups and shop repair times. Releases 182–185 were already included in the prior live source and remain included. No storage key was renamed and no Supabase schema changed.

Fresh production build, lint and all 350 tests passed locally and in exact-source GitHub CI. Sites deployment appgdep_6acc030438188191899ba2a8cd5c2ca7 succeeded. All six public pages respond successfully; Settings renders the new backup copy, and deployed icon/cache/runtime assets match the tested build. One generated optional preload names an un-emitted file and returns 404; the actual page bundle is present. Browser automation was unavailable, so hydration, physical Safari/Home Screen installation and offline device acceptance are not claimed. No real fleet data was changed.

The rollback checkpoint is Sites platform Version 183 from aebe0aad334ce328c78c009d7c3d6a70e1c43c2a. Earlier historical notes called that layout deployment application release 186; it did not contain the later icon release also numbered 186. Use source SHA and platform version for rollback. Tag sites-v184 identifies this deployed source; sites-release187 is an application-release alias.

Each device needs its own MASTER EXPORT after refreshing the new release. Import replaces board/state, PTR writeups and shop times; absent fields in older backups remain untouched and swap history merges. Shop Cloud configuration/auth and remembered scan hints are not in the backup. Installation/import/reconnection remain Curtis's actions.

The Version 171 baseline details below remain useful historical context:

Known responsive follow-up: an iPad audit found 15 editor controls below the 44px touch-target guideline. Those sizes predate Version 117 and were intentionally left unchanged in this phone-focused release; review them in a separate iPad-scoped pass without collapsing the tablet editor's two-column layout.

- Fixed Repairs has visible navigation back to Facility Map, Down Sheet, and Defect Log, full-record editing, Undo Fix, confirmed deletion, and a quiet Undo Last control.
- Fixed Repairs now contains its header, four navigation tabs, summaries, and card actions without inheriting the Facility Map's global element positioning. Add/Edit Fix Details, Undo Fix, and Delete remain in one streamlined phone row.
- Defect Log and Fixed Repairs keep Undo available inside their normal control panels instead of displaying a colored status banner after every saved change.
- The Defect Log editor keeps Save Defect, Close, and Save as Fixed fully aligned on phones; the middle actions sit above Down Sheet and the page restores its prior scroll position when the editor closes.
- Quick Filter copy/share output includes only defects that match the selected filter, including Defect / Condition Not Duplicated records.
- Bus Controls, IBS Screen wording, Check Engine symptoms, kneeler/ramp choices, and both Bike Rack repair paths remain available.

- Shared versioned fleet and Down Sheet storage readers accept legacy payloads, preserve future metadata, and refuse malformed or unsupported newer payloads instead of overwriting them.
- The repair catalog now includes coolant level sensor, frequent suspension and mirror defects, Brake mod light, Farebox won't lock, and CUBIC Screen BUS ER / MV ER.
- Repair-category emojis are defined centrally and shown without changing stored category values; phone defect text has a readable minimum size.
- Every bus editor can append a mileage reading with its date and an optional note. Earlier readings remain visible in history, and the latest dated reading is shown as the current actual mileage.
- Every successful fleet write keeps the previous valid board as a device-local last-known-good recovery copy. A single change that would remove five or more defects or five or more bus records is refused unless it is the user-confirmed backup import path.
- Fleet Tracker Settings exposes Restore Last Good Copy. This recovery snapshot is stored in the same browser and can also be lost if Safari clears all website data; exported files remain the durable offline recovery path.
- The Defect Log prompts for a one-tap full-board export after every 20 new direct Defect Log entries. A successful share or download resets that device's reminder baseline.
- Estimated mileage uses the latest actual reading plus 275 miles per elapsed operating day. Blue In Service and green In Service With Defects accrue; shop, out-of-service, decommissioned, and unknown states pause. Status transitions checkpoint the estimate so paused time is not counted.
- Inspection readiness uses the latest completed inspection baseline and flags 3,000 miles or 10 days, whichever arrives first. Existing buses without a completed inspection show Baseline Needed until one is recorded. Date-only completions reset the 10-day clock but cannot establish a new 3,000-mile due point.
- Approved photo imports replace every Down Sheet row and reconcile DS badges from the new reviewed list. The review names every prior bus coming off before approval, and Undo Import restores the prior Down Sheet and fleet snapshot.
- Photo replacement never deletes or completes Defect Log records and never relocates buses. Omitted inspection buses return to service according to unresolved defects; an unrelated safety-critical downing defect still keeps the bus out of service.
The Version 129 production build, lint gate, and all 153 regression tests passed before publication. Sites reported the production deployment successful on 2026-08-31.

## Repository and remotes

- origin — private GitHub backup at curtistheconqueror/bus-tracker
- sites — existing OpenAI Sites source remote

The history is intentionally linear. Do not rewrite published commits, force-push, or place Sites credentials in Git configuration. Use small descriptive commits as rollback points.

## Source map

- app/page.tsx — Facility Map orchestration and device persistence
- src/lib/fleet/facility-layout.ts — facility sections, slots, capacities, and migrations
- src/lib/fleet/facility-areas.ts — shared Facility Map and Defect Log section membership plus first-open-space relocation
- src/lib/cloud/cloud-client.ts, src/lib/cloud/cloud-sync.ts, and app/settings/_components/cloud-sync-control.tsx — optional Supabase sign-in, row synchronization, merge controls, and device status
- src/lib/fleet/smart-status.ts — destination-aware status rules
- src/lib/operator/operator-engine.ts and src/lib/operator/operator-batch.ts — AI Operator parsing and atomic actions
- app/down-sheet/ — Down Sheet route, stylesheet and route-specific UI; src/lib/down-sheet/ owns estimates, scan import and synchronization
- app/defect-log/ — Defect Log route, stylesheet and route-specific UI; src/lib/defects/ owns repair, filtering and linked-record logic
- app/fixed-repairs/ — completed-repair history route and styles; shared UI lives under src/components/
- src/lib/defects/repair-catalog.ts — structured repair categories and quick selections
- tests/*.test.mjs — release-gate regression coverage
- db/ and drizzle/ — intentionally dormant shared-backend scaffolding
- docs/roadmap/ — future product phases

## Device-local persistence

Primary stores are versioned browser records:

- pace-board-v1 — fleet records, locations, statuses, defects, and operational timestamps
- pace-board-settings-v1 — map visuals and device preferences
- pace-down-sheet-v1 — Down Sheet entries and linked workflow state
- pace-down-sheet-settings-v1 — Down Sheet view and text settings
- pace-defect-log-settings-v1 — Defect Log view and text settings
- pace-bus-lists-v1 — independent Fleet Campaigns and their row completion state
- pace-bus-list-templates-v1 — reusable custom Bus List report formats
- pace-board-recovery-v1 — last-known-good fleet payload for device-local recovery
- pace-board-backup-reminder-v1 — device-local count baseline for 20-entry export reminders
- pace-cloud-config-v1 — per-device Shop Cloud project, account, initials, and device-label settings
- pace-cloud-state-v1 and pace-cloud-sent-v1 — per-device sync status and successfully sent row fingerprints
- pace-cloud-auth-v1 — Supabase's persisted per-device shop session
- pace-ptr-v1 — device-local PATH TO REPAIR writeups, keyed by repair
- pace-repair-hours-v1 — device-local shop repair-time ledger, keyed by repair

Undo snapshots exist for destructive Down Sheet actions. Backup export includes the fleet, connected Down Sheet state, and interface settings. Treat real exported backups as operational data and never commit them.

## Photo scan integration

The Down Sheet scanner sends reviewed photos through app/api/down-sheet-scan/route.ts. The hosted runtime supplies OPENROUTER_API_KEY. The browser never receives the key. A missing or invalid key must produce a visible error and must not modify fleet data.

## Validation and release workflow

Before every release:

1. Inspect git status and preserve unrelated work.
2. Make the smallest coherent change.
3. Add focused regression coverage.
4. Run npm test.
5. Run npm run lint and separate legacy warnings from new failures.
6. Run git diff --check.
7. Commit only intended files.
8. Read docs/PUBLISH_NEXT.md first: it always names the next unpublished release and what to check once it is live, and its STATUS line says whether anything is pending. Then follow docs/SITES_PUBLISHING_RUNBOOK.md and save/publish through the existing Sites project only after user approval.
9. Record the live Sites version and source commit in docs/RELEASES.md and this handoff, and reset docs/PUBLISH_NEXT.md to STATUS: NONE PENDING in the same commit.

Do not create a new hosting project. Do not publish merely because a commit or build succeeded.

## Shared backend phase

The shared backend phase is now underway. Version 127 provides an optional Supabase client for Facility Map, Defect Log, and Down Sheet rows while keeping LocalStorage as the immediate offline store.

- A connected device checks for its own changed rows every 45 seconds while the app is visible and retries rows whose push did not complete.
- Bringing the shop copy onto a device is currently an explicit Settings action. It reuses the existing section-transfer merge rules and refuses destructive fleet writes.
- Shop Cloud must be configured and signed in separately on each phone or iPad. Fleet Campaigns, learned parts/findings, Fixed Repairs-specific details, realtime subscriptions, and server-authoritative conflict resolution remain future milestones.

## Product roadmaps

The future operator-facing defect-card replacement is documented at docs/roadmap/operator-reported-defects.md. It is separate from the current mechanic-focused Defect Log and requires shared authentication, permissions, attachments, and an audit trail.

## Safe continuation prompt

Open C:\Users\curti\pace-south-bus-tracker and read README.md, PROJECT_HANDOFF.md, CONTRIBUTING.md, docs/PUBLISH_NEXT.md, docs/RELEASES.md, and docs/SITES_PUBLISHING_RUNBOOK.md completely before acting. Inspect git status and recent commits. Preserve LocalStorage migrations, fleet identity, facility slot IDs, capacity-safe swaps, touch behavior, linked repair records, and all user data. Work in small stages, add focused tests, run npm test and git diff --check, and commit only the requested change. Never create a new hosting project or publish without explicit approval.

Live verification: home, Defect Log and Down Sheet returned HTTP 200; Defect Log server output starts Detailed with Advanced Actions collapsed and drawer absent; all 27 referenced emitted JavaScript assets matched the release build byte-for-byte. This is HTTP/source verification, not fresh browser interaction.
