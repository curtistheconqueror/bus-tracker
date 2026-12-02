# Release 227: damage map compatibility

The browser app and Shop Cloud keep a separate revision for the map. A notes-only
edit does not make an old map newer. Clearing the map records an empty revision
so older content cannot bring the marks back. An open editor based on an older
revision refuses to save and keeps the draft open. Two deliberate offline edits
to the same map are not automatically combined; avoid editing the same report on
two devices while offline. Whole-board replacement from a Master Import is a
separate, deliberately destructive operation and is not a merge.

Before publishing the application, apply the reviewed
`supabase/migrations/0003_keep_newest_damage_map.sql` to the existing production
Shop Cloud project using its normal migration process. This replaces only the
existing before-update trigger for `bus_defects`: no column, data backfill, credentials,
access policies, or other tables change. Verify the trigger and function exist.
CI runs the migration on an isolated PostgreSQL fixture, never on the shop.
A newer map can merge even if its defect row is older; it does not replace
that row's notes, state, owner, or deletion. Schema checks and live verification
must not change any actual fleet record.

The prior app can display one X only. Once a current app has saved a map
revision, refresh an older tab before editing it. Its ordinary record changes
still sync, but its unversioned or same-revision map edits cannot override the
accepted map in Shop Cloud. If the app rolls back, leave the additive trigger
in place to protect existing marks until the forward fix. Do not remove Xs or
change an actual report to test a release.
