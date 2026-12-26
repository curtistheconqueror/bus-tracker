# Pull-to-refresh (application release 242)

On an installed FleetStep home-screen app, start one downward pull on the
noninteractive page header while the page is at the top. At 84 CSS pixels the
indicator changes to Release to refresh; releasing below the threshold or
cancelling does nothing. Releasing while armed checks the existing service
worker for an update, then reloads through the standard Refresh function.
Regular browser tabs retain the browser's own refresh gesture. They still
have the icon to explicitly check for app updates.

The gesture never starts on a bus, scrollable list, button, input or navigation
link. It cancels for horizontal motion, multi-touch, scrolling, zoom, offline
state, route changes, open dialogs, unsaved maintenance/operator drafts and
failed-save banners. Before the reload it rechecks safety, including whether
an editor opened during the asynchronous update check. In ordinary visible
settings, saved changes have already been written locally. The gesture does
not alter sync rules, manually force a Shop Cloud sync, or submit any report.

The top app refresh uses a circular-arrow glyph and an accessible name.
The Defect Feed's distinct filter-reset glyph keeps existing behavior: clears
search and time/state filter, does not reload, preserves the display setting.
Operator read-only report refresh is labeled Refresh reports; its separate
top icon checks the app version and is disabled during an unfinished report.
The shared header icon also refuses to reload through an open edit or pending
operator confirmation; the map command keeps its existing explicit action.

Tested with pure gesture/state checks and Chromium touch emulation at phone
size. A physical iPhone installed home-screen app test is still necessary to
confirm Safari's gesture handoff and actual visual feel. Do not test with
production drafts or edit real fleet data for verification.
