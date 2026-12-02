# Release 227: damage map compatibility

The browser app and Shop Cloud keep a separate revision for the map. A notes-only
edit does not make an old map newer. Clearing the map records an empty revision
so older content cannot bring the marks back. A stale draft that changed the
marks stays open; a notes-only draft can save without replacing the latest map.
Undo and Clear all are draft controls only. Saving changed marks does not
create a post-save Undo action. Use the normal Mark as Fixed or Delete actions
for the saved report; those actions are separate from placing or removing Xs. Independent offline edits to the same map choose a consistent
winner rather than merging; avoid editing the same report on two disconnected
devices. Master Import is a separate whole-board replacement.

When sending a versioned map, the app checks the shop's accepted copy before
recording it as synced. If the shop accepted a different version, only the map
is reconciled and a map edited again while sending is left alone. Revisions
more than seven days ahead are rejected to prevent invalid ranks from blocking
ordinary edits.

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
accepted map in Shop Cloud. If the app rolls back, leave the map-aware trigger
in place to protect existing marks until the forward fix. Do not remove Xs or
change an actual report to test a release.

Do not rerun `0002_shared_records.sql` after installing `0003_keep_newest_damage_map.sql`. The older script would replace the map-aware Defect Log trigger with the generic update trigger.
