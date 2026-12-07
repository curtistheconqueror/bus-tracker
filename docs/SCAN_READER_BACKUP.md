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
unchecked rows. Compare any repeated reads with the photo and keep distinct
repairs for the same bus. The cropped image stays on the device.

The bundled OCR worker, engine and model are cached on the first on-device
read. An installed shell alone cannot run cold offline OCR. Use the manual
draft with the retained photos if those files have not been cached.
Advance both the OCR path and the shell cache name when changing the
bundled files. Every cached response uses a versioned key so an older
active worker cannot read a partially written replacement shell. Rolling
back to the prior worker purges this release's cache on activation.

**Copy-only staging option.** Copy the checked rows before closing the scanner.
Use **Add Down Bus** for a new entry or open the bus's existing Down Sheet
entry and add the selected repairs there. A failed or on-device read stays
in the draft. The ordinary hosted replacement confirmation is available
after every page returns a usable hosted read.

## Integration needed for reviewed Confirm

The attempted local Confirm saved the Down Sheet and its Undo receipt under
one localStorage key. An ordinary action in another tab can still write an
older list of rows over the committed sheet while leaving the newer receipt.
Deferred and Recommended actions are two examples. An expected snapshot in
the recovery writer alone cannot protect the save from these other writers.
Ordinary editing and some imports also write the fleet and sheet separately
and can leave a partial change if one write fails.

A reviewed Confirm needs a commit that accepts an explicit set of additions
and updates against current sheet revisions and fleet identities. All
writers of the same sheet must validate or merge the revisions they used.
The commit must leave unrelated repairs intact and report any conflict or
refusal without closing the draft. Save the operation's receipt together
with the commit and have Undo verify that the rows it would reverse still
match that receipt.

Shop Cloud push currently uses separate requests for buses, defects and sheet
rows and applies timestamp-based upserts. A shared Confirm and Undo need a
server-side transaction with revision checks, idempotent retries and a
conditional withdrawal that other clients honor. A local receipt would also
need explicit disposition before the rows can sync. Test with an offline
queued edit, a second tab and device, a lost response, and a failed sign-in.

Before deployment, run the exact reviewed commit through CodeRabbit and the
repository gates. Verify with synthetic photos on an isolated browser.
A live Gemini smoke test requires an authorized staging key and the approved
provider and retention policy above.
