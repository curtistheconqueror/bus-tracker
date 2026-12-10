# Temporary scan reader backup

The four scan endpoints select their primary exactly as before. If a specific
reader has no override, it inherits `DOWN_SHEET_SCAN_MODEL` and then the
original code default.

Hosted fallback requires a dedicated Worker secret, `SCAN_FALLBACK_OPENROUTER_API_KEY`.
Assign a guardrail directly to that key that enforces **ZDR only** for Google
and excludes Safety Retention. Verify prompt/input logging is disabled for
the fallback setup. Keep the primary key and its approved workspace and
account routing as they are. OpenRouter's per-request `zdr: true` respects
the effective guardrail and account choice about Safety Retention.

After the endpoint and handling policy have been approved for shop photos,
set `SCAN_FALLBACK_PROVIDER=google-vertex/global` and
`SCAN_FALLBACK_DATA_POLICY=zdr-only`. Set
`SCAN_FALLBACK_APPROVED_KEY_SHA256` to the hex SHA-256 of the reviewed
fallback secret itself, with no trailing newline. Calculate it in the
authorized secret-management environment and keep the raw key out of logs,
shell history and source control. A missing, shared or rotated key cannot
pass this approval check. The application checks key identity. The
guardrail remains an administrative control. Disable backup before changing
the guardrail or key, then reverify both before enabling it again.

Most shared Vertex routes use Safety Retention and so are excluded.
An approved Google Cloud zero-retention agreement and correctly declared
bring-your-own-key route may be needed to make the pinned endpoint eligible.

The only supported backup is `google/gemini-3.8-flash`. The request pins
the standard Vertex endpoint, disables provider fallback, denies data
collection, and requires structured-output support. Set `SCAN_FALLBACK_MODEL=off`
or remove the dedicated key or its approval to disable it. The primary still
uses `OPENROUTER_API_KEY` and its original model and provider routing. Manual
recovery stays available. If an earlier setup already changed the shared
OpenRouter routing or Google retention setting, have the workspace owner
verify the previously approved policy before restoring it. Leave backup off
until the dedicated endpoint is eligible and verified with a synthetic
image on an authorized staging key.

See [provider routing](https://openrouter.ai/docs/guides/routing/provider-selection),
[zero data retention](https://openrouter.ai/docs/guides/features/zdr), and the
[model endpoint listing](https://openrouter.ai/api/v1/models/google/gemini-3.8-flash/endpoints).

Each request makes at most two calls. Missing models, provider timeout,
transport failure and selected provider/server errors qualify for one attempt
on a distinct model. Invalid requests, auth, billing, permissions, ambiguous
rate limits, and malformed successful responses get no automatic second
charge. The fallback requires provider support for the request parameters.
The first look gets 7.5 seconds per attempt and 15 seconds overall. Each full
page read gets up to 22 seconds per attempt and 40 seconds overall. The Down
Sheet client also bounds a multi-page read to two minutes and cancels when the
scanner closes. These deadlines still apply in primary-only mode. Restoring
the pre-backup timing behavior requires rolling back the Worker and client
build. Diagnostics include only status, a fixed category and attempt count.

## Down Sheet review and recovery

When each page produces a usable read, the scanner shows missing printed
lines and the exact buses coming off. The operator can continue with the
existing full-sheet confirmation or cancel the entire import. That flow
keeps the existing Undo Import behavior.

When the reader fails, a page has no usable fleet rows, or preparing a
later photo fails, the scanner keeps the photos and any earlier usable rows,
with page and line labels. **Retry or Change Photos** returns to the photo
controls. A failed retry keeps the draft, including edits and notes that
have not been reviewed yet. After an explicit warning, a successful retry
starts fresh review. The draft identifies older page labels if you changed
the photo selection. You can edit the rows, check which ones to copy, and
type or paste more (`bus | reason | optional mechanic or vendor` or the
same fields separated by tabs). Recovery stays in memory until the scanner
closes. Copied rows keep the bus number, reason, mechanic or vendor, category,
and repair in five tab-separated data columns, with a header and a final row
count to catch incomplete pastes. Formula-like text
gets a visible `Text: ` prefix so a spreadsheet paste treats it as text.
Paste the full block back into recovery to restore the original values.
A blank reason stays blank so the reviewer can add it from the paper.
Local upload validation still shows its upload or retake error.
If clipboard access fails, select the text from the copy field or retry.

If the device cannot verify the printed grid, it looks for the repeated bus
number column and a few recognizable grouped rows. These candidates start
unchecked. Compare each reason with the paper, enter the assignment, and
check the photo for missing, crossed-out or handwritten rows.
Open **View or adjust page** to crop or rotate a retained photo, then choose
**Read crop on device**. A crop keeps existing edits and checkboxes and adds
unchecked rows. If a crop reads the same bus differently, compare both rows
with the photo and select one row per bus for this save. When a second row
is a different repair, keep its details and add that repair in the Down Sheet
editor after saving the first. The cropped image stays on the device.

On a device without current or previous Shop Cloud configuration, check each
row to save and choose **Review and Save Checked Rows**. The confirmation
lists new entries and repairs that will be added to existing entries.
Existing repair history and assignments are kept. An explicit reassignment
belongs in the normal editor. Confirm writes the Down Sheet and its fallback
Undo data together, without changing fleet defects or locations or recording
a sheet replacement. Cancel returns to the draft without a record write.
A pending road call needs **Add Down Bus** because it also changes fleet
status. Fallback keeps the draft available so the operator can copy those rows.
**Undo Fallback Save** reverses unchanged rows from the last such save and
keeps later unrelated sheet edits. If a saved row changed or a newer save
replaced the displayed Undo, Undo stops and keeps the sheet and snapshot.
The map displays the membership flag from the sheet. While a fallback
addition is unchanged and is the only active entry for its bus, ordinary
automatic membership saves keep the prior durable flag and save other fleet
fields as usual. Master Import restores the backup's fleet values. Editing a
recovered row through the ordinary editor saves its membership normally.
An explicit membership change updates the sheet and invalidates that row's
Undo snapshot. Undo also stops if an older client has already persisted a
conflicting flag, or if the fleet identity or active sheet rows changed.

A device configured now or previously for Shop Cloud can copy the reviewed
rows. The fallback save and Undo require local storage because shared Undo
would need revision-aware writes and deletes. The on-device reader does not
promote unverified pages or margin entries into a complete read.

## Separate issue in ordinary editor storage

A synthetic refusal of the fleet write showed that the ordinary Down Sheet
editor closes while the Down Sheet can still save the changed row. The
entry editor ignores the result of the fleet write, then advances the page
state. A separate effect writes the sheet from that state. The existing
storage services write and announce the two records independently. This
predates scanner recovery and can leave a sheet card without its fleet
repair.

Fix that editor separately with a save that keeps the draft and reports a
refusal until both records are durable. Completion, Undo, and shared
record reconciliation need their own compatibility checks.

## Deferred shared batch Undo

Shop Cloud push sends buses, defects and sheet rows in separate requests.
It uses timestamp-based upserts, with tombstone updates keyed by row ID.
There is no current operation that compares all reviewed row revisions, saves
only their selected changes, and binds a reversible receipt in one transaction.
A missing local addition also does not withdraw a shared row after a push.

A shared version needs a server-side transaction scoped to one shop. The
confirm step should carry expected row revisions and fleet identities, apply
only additions or reviewed repair fields, and record an idempotent receipt.
The inverse should verify those same rows still have the receipt's revisions,
reverse only that operation, and refuse the entire Undo on conflict. Reversing
a new row across devices needs an explicit conditional withdrawal that other
clients honor. Ordinary cloud push and pull must recognize the result without
replaying an older queued row. Test with two devices, an offline queued edit,
retries after a lost response, and conflicts both before and after Confirm.

The previous PR prototype reproduced a defect resurrection, a stale
restoration, and deletion of a newer sheet edit in a synthetic Shop Cloud
round trip. The current release path removes that batch operation. The
existing local snapshot comparison can warn about edits already visible on
one device. Shop Cloud uses separate table writes and per-record timestamps,
so neither can compare and reverse a draft revision across both
collections.

Design shared batch Undo separately. Verify revision checks on every
affected repair and entry, preservation of newer edits, and safe retries
through partial failure, reload, and stale clients before offering a shared
batch action. No change to Shop Cloud behavior ships with this recovery
flow.

Before deployment, run the exact reviewed commit through CodeRabbit and the
repository gates. Verify with synthetic photos on an isolated browser.
A live Gemini smoke test requires an authorized staging key and the approved
provider and retention policy above.
