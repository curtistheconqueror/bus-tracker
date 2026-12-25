# Transportation workspace integration (live, FleetStep 240 / Sites 228)

Based on main 589c024 (FleetStep 239 / Sites 227). The existing separate
operator Site remains published and unchanged. This release brings the
device-local operator workspace into the existing FleetStep origin at
`/recent-defects`. Selecting Transportation → Union → Bus Operator or
Transportation → Non-Union → Dispatch in the welcome role picker routes there.
An existing Transportation role can use Done; Switch workspace reopens the
role picker. These labels are navigation preferences only and do not confer
security permissions.

## Operator Reported lookup

The same bus number search covers personal operator observations saved in
IndexedDB and a separate, read-only list from the existing FleetStep browser's
local fleet board. This list requires the actual `workStates["operator-reported"]`
checkbox and a recent original report timestamp (seven days, exclusive at the
expiry boundary); never substitute last edited time. An old timestamp cannot
be refreshed into the recent list by editing a defect. Untagged defects,
invalid/future timestamps, stale data and unsupported board versions are
excluded. The list projects only bus number, issue, category, date and
maintenance-marked-fixed indication. No internal notes, mechanic identity,
parts, diagnostics, or service availability. Local operator confirmations never
modify maintenance records, and the maintenance-tagged panel is read-only.

## Deployment boundaries

- No Supabase project, connection, database policy, or Shop Cloud sync change.
- No shop data upload, new cloud credentials or anonymous shared-feed endpoint.
  A device without a local copy of maintenance reports will not see other
  people's data. For real cross-device operator search, build a restricted,
  authenticated server-side projection of the approved fields; never reuse
  the shop-wide shared account for operator access.
- The existing standalone site has a different origin and retains its own
  browser-local reports. It remains accessible; no automatic migration or
  deletion. Moving an existing operator's records requires explicit local
  export/import rather than silently transferring private data.
- Operator observations/photos remain separate from mechanic defects and
  never automatically create maintenance work or change service status.
- The new route is part of the offline shell and may be remembered on installed
  relaunch; regular maintenance navigation remains unchanged.
- Role summary CSS applies collapse icon sizing only to its direct-child glyph,
  not the union badge.

QA uses synthetic records only: native Chromium role selection, search for
recent tagged records, exclusion of old/untagged/private fields, separate
operator report save/reload, narrow 320px view, no external requests.

Published Dec 24, 2026 at 11:17 PM Central. See [release evidence](RELEASES.md#sites-228--application-240---2026-12-25).
