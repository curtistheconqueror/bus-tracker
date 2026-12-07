# Temporary scan reader backup

The four scan endpoints select their primary exactly as before. If a specific
reader has no override, it inherits `DOWN_SHEET_SCAN_MODEL` and then the
original code default.

The optional Sites runtime value `SCAN_FALLBACK_MODEL` defaults to
`google/gemini-3.8-flash`. Set it to `off` to disable the alternate model
without changing any primary selection or key. The Down Sheet can still offer
manual drafting when a hosted read is unavailable. Preserve unrelated runtime
values when changing this setting.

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
checks fleet identities and allows corrections and deselection. This path
only adds or updates selected entries, keeps other buses and prior repair
cards, and never records a sheet replacement or removal. It shares the
existing undo flow.

Before deployment, run the exact reviewed commit through CodeRabbit and the
repository gates. Test on an isolated browser with synthetic records only.
Check both possible models against the same synthetic pages if an authorized
staging key is available. No production photo upload is needed to verify the
error handling or the local draft.
