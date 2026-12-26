# Servicer handoffs (Sites 229 / application 241, live)

Defect Log → Log Defect → Interior Cleaning has three short-lived options:
Routine servicing required (routine mop or wipe-down), Detailing required
(deep cleaning or severe odor), and Biohazard cleanup required (vomit,
urine, blood or other bodily fluids). The Defect Log picker marks each 24h.
The original catalog options remain available for ongoing maintenance or
Down Sheet use. No existing record is retroactively assigned an expiry.

New handoffs saved in Defect Log use the first save's timestamp (not the time
the editor opened). At exactly 24 elapsed hours the handoff leaves the active
Defect Log, the active count, the Defects Logged share, and the dedicated
Servicing / Detailing filter. On an open page a timer also refreshes the
active view at the boundary. Search, ALL, and sharing do not reintroduce it.
Operator-Reported lookup observes the shorter deadline for these handoffs
only. Original ordinary defects keep their seven-day operator lookup.

An expired unconfirmed handoff is visible through the collapsed Expired
servicing handoffs disclosure. It remains a real observation, is not marked
fixed, and is never automatically deleted or used to change bus status.
An explicit Down Sheet entry is not removed. Routine handoffs do not
release an existing hold; detailing and biohazard default to removal from
service using the existing operability control. The user may verify cleanup
and mark the report fixed explicitly. A new recurrence on the same bus may
be logged after the old handoff expires; duplicate cleanup must not fold
separate servicing requests together.

No cloud schema, credentials, production records, operator-account settings,
or deployment audience changes. Older clients display the new issue strings
but do not enforce 24-hour filtering; refresh the app before using this workflow.
