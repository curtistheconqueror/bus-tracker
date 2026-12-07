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

Successful Down Sheet reads retain the unread-line notice, the actual buses
coming off, confirmation for full replacement, and Undo Import. Cancel in
that confirmation cancels the entire import. A hosted page failure keeps the
photos and earlier usable rows, with their page and line labels, for an
additive draft. The operator can type `bus | reason | optional mechanic or vendor`
or paste tab-separated columns. Review
checks fleet identities and allows corrections and deselection. A row with
an ambiguous assignee asks you to choose Mechanic or Vendor during review.
An off-property row keeps its vendor assignment unless you explicitly
change the assignment type. This path
only adds or updates selected entries, keeps other buses and prior repair
cards, and never records a sheet replacement or removal. **Undo Import**
reverses only the draft's touched rows and buses. It preserves edits on other
records. If a touched record has since changed, Undo stops and retains its
copy.

An interrupted draft records its touched rows in the device's existing undo
key before writing the sheet and fleet. The Down Sheet attempts to restore
those rows on reopen. The same screen's **Undo Import** can retry recovery
after a write failure. If recovery encounters a newer change to a touched
record, it keeps the recovery copy and stops. Shop Cloud push waits for a
settled copy of the sheet and fleet. Browser storage still has separate keys,
so other screens and older tabs can observe a transient partial update. This
recovery is local to the device.

## Shop Cloud release blocker

A synthetic push, local Undo, and pull through the real Shop Cloud client
reproduced three issues after a draft had already synced. The existing Undo
does not send tombstones for its new defects, so the next pull restores them.
Undo also sends the original timestamp on an existing defect it restored, so
the server keeps the newer draft version. For a sheet row created by the
draft, Undo timestamps its tombstone at Undo time, which can remove a later
edit made on another device before this device has seen that edit.

Keep release blocked until cloud reconciliation can reverse a known draft
revision, preserve subsequent server edits, and prevent stale clients from
bringing the draft back. Verify this with an isolated sync test covering both
devices and a retry after partial success. This PR's local recovery journal
does not change the shared-records conflict policy.

Before deployment, run the exact reviewed commit through CodeRabbit and the
repository gates. Test on an isolated browser with synthetic records only.
Check both possible models against the same synthetic pages if an authorized
staging key is available. No production photo upload is needed to verify the
error handling or the local draft.
