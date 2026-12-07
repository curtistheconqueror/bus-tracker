# Temporary scan reader backup

The four scan endpoints select their primary exactly as before. If a specific
reader has no override, it inherits `DOWN_SHEET_SCAN_MODEL` and then the
original code default.

Hosted fallback is off until the deployment explicitly sets
`SCAN_FALLBACK_PROVIDER=google-vertex/global` and
`SCAN_FALLBACK_DATA_POLICY=zdr-only`. First approve OpenRouter and that
specific Google Vertex endpoint for the photo data, then verify that the
OpenRouter workspace or guardrail applied to the server key is set to **ZDR
only** for Google, excludes Safety Retention, and has prompt/input logging
disabled. The deployment flag records that verification. OpenRouter's
per-request `zdr: true` inherits the account or guardrail setting for Safety
Retention.

The only supported backup is `google/gemini-3.8-flash`. The request pins
the standard Vertex endpoint, disables provider fallback, denies data
collection, and requires structured-output support. Set `SCAN_FALLBACK_MODEL=off`
or remove either approval value to disable it. The original primary and the
Down Sheet manual recovery remain available. Preserve unrelated environment
values when changing these settings. Confirm the approved endpoint remains
eligible and test it with a synthetic image on an authorized staging key
before enabling it for shop photos.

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
scanner closes. Diagnostics include only status, a fixed category and attempt
count.

## Down Sheet review and recovery

When each page produces a usable read, the scanner shows missing printed
lines and the exact buses coming off. The operator can continue with the
existing full-sheet confirmation or cancel the entire import. That flow
keeps the existing Undo Import behavior.

When a page fails or has no usable fleet rows, the scanner keeps the photos
and any earlier usable rows, with page and line labels. You can edit those
rows, check which ones to copy, and type or paste more
(`bus | reason | optional mechanic or vendor`, or three tab-separated
columns). Recovery stays in memory until the scanner closes.

**Add Down Bus** opens the regular editor with no bus preselected. Use the
existing **Add to That Entry** action when the bus already has an active row.
Confirm each repair in that editor. Closing the editor returns to the
recovery. The recovery itself has no batch save, removal, Undo record, or
Shop Cloud write.

## Deferred shared batch Undo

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
