# Operator workspace: access and report foundation (unapplied)

**Preview only.** No operator accounts were provisioned, no production data read or changed, and no migration applied to Shop Cloud. The operator preview must use synthetic data and must not accept or expose real operator cards until the separate backend has passed its authorization and storage gates.

## A hard security boundary in the current app

Shop Cloud currently uses **one shared login**. The checked-in migrations
[0001](../supabase/migrations/0001_cloud_backup.sql) and
[0002](../supabase/migrations/0002_shared_records.sql) grant *every* authenticated
identity access to snapshots and shared maintenance tables (read, and in many
cases insert/update). A new operator Auth account in that project would be able
to read the mechanic backlog with its JWT even if all mechanic controls were
hidden in the UI. Device-local role preferences do not close that hole.

Use a **dedicated Operator Supabase project**, separate auth issuer and database
from Shop Cloud. Do not create new driver/dispatcher logins in the existing
project. The same FleetStep branding can serve two workspaces, but production
operators should use a separately isolated origin/app shell (or equivalent
verified storage isolation) that does not read the mechanic's LocalStorage,
service worker caches, or shared Shop Cloud session. Merely adding a route on
the same origin is not a security boundary, especially on shared hardware.
Alternatively, a future migration can replace the old shared-login policies
with fully verified per-person authorization on all existing tables, buckets,
backups, and APIs; that larger migration is not part of this foundation.

The deliberately separate transactional migrations are
[0001_operator_workspace.sql](../supabase/operator-foundation/0001_operator_workspace.sql)
and [0002_operator_onboarding_review.sql](../supabase/operator-foundation/0002_operator_onboarding_review.sql).
**Do not move either into `supabase/migrations` or run against production Shop Cloud.**
Both fail immediately if any of the legacy public tables exist. Apply 0001 then
0002 to a fresh isolated Supabase project with Auth and Storage. One-time
application per migration by a trusted administrator; repeating a migration
fails and rolls back rather than overwriting settings or role assignments.

## Login and roles

- Use individual signed-in identities; the trusted server verifies the Auth
  session and its project issuer/audience. A signup request for driver or
  dispatcher does not confer privileges. Auth must verify the applicant's
  email before a membership request can be submitted. The request is stamped
  from the verified Auth account and remains Pending until an owner approves
  exactly the requested ordinary role. Owner approval rechecks the verified
  email to avoid approving stale identity details. A rejected request or changed
  email requires administrator reconciliation; no silent reset or reassignment.
- `operator_members` stores `user_id` (Auth UUID), `role` (operator,
  dispatcher, owner, reviewer) and `enabled`. No browser has a direct member
  write or arbitrary role assignment. Disabled/unassigned identities cannot
  access reports; they may see their own request receipt. Owner and reviewer
  bootstrap are administrator assignments, not signup choices, local switches,
  or shared passwords. Privileged accounts should use MFA before rollout.
- Initially, operators and dispatchers have the same report privileges. They can
  submit reports and read only the current allowed window. They cannot change
  their reports' author, receipt time, review status, or any settings; they
  cannot delete reports.
- Owner is a distinct settings and ordinary-membership administration role. The owner can change the
  **Recent Defects** retention (integer 1–7 days; default 7) and visibility
  (`own` default or `all`). No generic settings blob or browser-configurable
  authorization. Each meaningful change is stamped and audited by the DB with
  the owner identity and old/new values. Other users' preferences and existing
  mechanic settings are unaffected. The owner can view ordinary applications
  and memberships (including disabled ones), approve/decline a pending request,
  or disable/re-enable an ordinary member. Duplicate same decisions and toggles
  are idempotent; conflicting decisions are rejected. Audit records preserve
  actor, target, time, role and enabled transition. Owner cannot create, promote,
  disable, or list other owner/reviewer memberships; an administrator promotion
  hides that old ordinary account from the owner roster, request list and audit.
  Owner has no report or mechanic data access.
- Reviewer is a distinct administrator-provisioned role: read all operator
  reports including aged-out records, verified attachments only, and review
  status history. Reviewer can use the restricted report-review RPC to update
  only the status, with actor and old/new status in an immutable audit. No repair
  or shop data is written. A reviewer's status action is not a vehicle safety
  certification.
- Trusted service can read stored operator reports for review/integration and
  verify attachments, plus administer account membership. Migration 0002
  revokes the original direct service-role report-status update grant; the
  audited active-reviewer RPC is the app's status-write path. Store service
  credentials only on the server; never ship them in client JS, operator
  storage, or logs.

## Report API contract

Use PostgREST with the **dedicated** Auth token (or a server-side facade with
equivalent least-privilege controls), never a client-supplied reporter identity.
The snake_case fields below can be mapped to camelCase in a UI adapter; the
server database's time and actor are authoritative. Generate UUIDs once per
submission for reliable retries and reconcile ambiguous results by ID; do not
use an UPDATE/upsert to overwrite a prior observation.

| Table | Fields and semantics |
| --- | --- |
| `operator_members` | `user_id`, `role`, `enabled`, `created_at`; read self (active) or owner roster of ordinary roles only. |
| `operator_membership_requests` | `user_id`, `requested_role`, `display_name` (self-declared), `account_email` (server-derived verified identity), `status` (pending/approved/declined), `requested_at`, `decided_at`, `decided_by`. Read self or authorized owner; applicant inserts only `requested_role` and `display_name`. One request per identity, no direct update/delete. |
| `operator_membership_history` | Owner-only immutable approval, decline, enable/disable audit, with actor/target and old/new enabled. |
| `operator_settings` | Singleton `id=1`, `retention_days=7`, `visibility='own'`, `updated_at`; settings read by active operators, dispatchers and owners, only owner may update the two named controls. |
| `operator_settings_history` | Immutable audit for owner settings changes; owner can read. |
| `operator_reports` | `id`, server `reporter_id`, server `created_at`, `bus_number` (four or five digits, exact text, no padding or numeric coercion), `source` (`guided`, `damage`, `card`), `category`, `symptom`, `details`, `answers` (bounded JSON), `damage_marks` (bounded array of existing map marks), `card_type` (`pretrip`, `ibs`, or null), server `status` (`reported`, `under_review`, `resolved`). |
| `operator_report_review_history` | Reviewer-only immutable audit of changed report status, actor and old/new status. |
| `operator_attachments` | `id`, `report_id`, server `reporter_id`, `slot` (1–4 unique per report), `kind` (`defect_card`, `damage_photo`), `content_type`, `size_bytes` (≤10 MiB), generated `storage_path`, server `created_at`, service-only `verified_at`. |

PostgREST RPC calls (migration 0002):

- `operator_decide_membership({ request_user_id, approve })` — active owner
  only; approves exact pending ordinary role or declines, returns request row.
  Same completed decision returns existing row; opposite completed decision
  fails. A retry of approval cannot re-enable a disabled member.
- `operator_set_member_enabled({ member_user_id, enabled })` — active owner
  only; ordinary roles only; returns member row. No-op retry creates no audit.
- `operator_review_report({ report_id, next_status })` — active reviewer only;
  validates next status, returns report row, changes no observation fields,
  writes history only when status changes. No direct status edits.

The applicant should first read their own request; if absent, insert
`{ requested_role, display_name }` only; reconcile an ambiguous submission by
querying their own row, never UPSERT. A verified account without active approved
membership sees no operational data. A disabled member can only be re-enabled
by the owner/administrator, not by resubmitting signup. Membership requests
contain a verified email visible only to the submitter and authorized owner;
do not copy it into the shared defect feed or return account rosters to reviewers.

The row policy enforces a rolling receipt-time window of exactly 24 hours per
setting day, excluding the exact lower boundary (age < 168 hours by default). No client-filter workaround, backdating
or deletion. A bus with older reports falls off when its **last visible report**
ages out; individual reports age independently. An owner enabling **all** allows
the same recent window for other operator/dispatcher submissions, **not**
historical mechanic records. Free-text report details become visible too, so
the UI should warn the owner; never insert names, employee numbers or card
signatures into broad report fields. Images remain submitter-only in the ordinary operator/dispatcher view regardless
of visibility; a trusted reviewer has a separate verified-evidence policy. Refresh on foreground/auth/settings change, clear cached feed
on logout/role changes, and never retain a stale feed offline as if authorized.
A pending or absent old report does not mean that vehicle is cleared for service.

The report database is observations, not the existing Defect Log source of
truth. The independent reviewer queue reads operator reports even after aging
out, but does not automatically write anything to Shop Cloud. A future trusted
integration can deduplicate by stable report ID and put observations into a
separate mechanic workflow. The mechanic confirms catalog category and diagnosis,
and explicitly accepts a linked maintenance record. Carry original symptoms,
damage marks and provenance separately; preserve two clocks, receipt and repair.
If an eventual integration emits status updates, it must use an audited
authorized reviewer action, not revive the broad service-role grant.
Never grant the operator app the Shop Cloud credential; never let operator
submission move a bus, change operability, complete a shop repair or erase a
backlog item. In particular, Reported/Under review/Resolved is observation
workflow, not a vehicle safety certification.

## Document capture

The paper pre-trip card has the vehicle/date, notes, diagrams and checked-if-OK
items; the separate IBS sheet has issue checkboxes. Do not invert the
checkbox semantics or infer that every unmarked item is defective. For now the
capture path selects document type, takes or picks a photo, permits a local
preview and lets the user confirm the handwritten vehicle number and observed
symptoms. No automatic defect diagnosis, external OCR, or uploading actual
cards is part of this preview.

The future upload foundation in the migration:

1. Confirm the report; submit it and obtain its server ID first. Declare an
   attachment with a stable UUID and slot, recording only size/type metadata.
   The database generates its path from the authenticated author, parent report
   and attachment ID. A failed transfer can be retried; an attachment declaration
   is not proof that the file was received.
2. Upload just that path to private `operator-report-images` with overwrite
   turned off. Bucket limits 10 MiB and common image MIME types per object.
   RLS ties both declaration and upload to the user's own recent parent. Read
   permissions never broaden when owner switches to All. No ordinary user delete
   or overwrite of stored evidence.
3. Trusted service validates actual bytes, size/MIME, decode and safety; not just
   the declared metadata. Only then set `verified_at` and show a successful
   attachment status. Reviewer access is granted only for verified attachments.
   Enforce abuse/rate limits and authenticated upload quota
   before public rollout. Use authenticated reads, not public or long-lived
   signed URLs. Prevent shared caches and purge local preview data when leaving.
4. If OCR is added later, use explicit confirmation, minimize personal identifiers
   (badge and signature) and strip unnecessary EXIF. Treat extracted text as an
   editable suggestion; never automatically send a card to an external AI
   provider or mark a defect resolved based on a scan. The human confirms the
   extracted bus number and findings before submission.

## Verification and release gates

**Executed locally:** 29 isolated SQL/authorization scenarios against
PGlite PostgreSQL 0.6.4 with minimal Supabase Auth/Storage schema and JWT-role
shims. Migration rejected a mock Shop Cloud database, then succeeded on the
clean database. Anonymous, unassigned and disabled access; two independent
reporters; exact exclusive age cutoff (inside/at/outside and future controls); spoofed report metadata; no update/delete; own report
submission; cross-user and expired attachment rejection; four bounded slots;
private key-specific upload/read; owner-only setting allowlist and atomic audit;
owner-enabled all visibility without photo exposure; one-day cutoff, exact four- and five-digit fleet-number preservation, and
privileged retention; service write-column restrictions; verified signup; actor/email/role
spoof rejection; owner roster isolation; approvals, declines and disable/re-enable
with idempotent audit; stale email rejection; privileged-account protection;
reviewer history, verified-only images, status-only RPC and revocation all passed.
This tests
the SQL policies, **not** hosted Supabase Storage/Auth/PostgREST integration. As a negative control, a temporary copy with the old inclusive comparison (>=) failed at the exact cutoff; the checked-in exclusive comparison passes.

Reproduce the local opt-in checks with [check-policies.mjs](../supabase/operator-foundation/check-policies.mjs).
Use a PGlite 0.6.4 JavaScript module already unpacked outside the repository;
do not add a package dependency or lockfile entry just for this test. For example,
if its tarball has been unpacked under `/tmp/operator-pglite/package`, run from the repository root:

```sh
PGLITE_MODULE=/tmp/operator-pglite/package/dist/index.js node supabase/operator-foundation/check-policies.mjs
```

Adjust the module path to your own trusted local installation. The script reads
both adjacent migrations and [check-onboarding.mjs](../supabase/operator-foundation/check-onboarding.mjs), creates an in-memory PostgreSQL database with disposable
Auth/Storage shims, and closes it in a finally block. It cannot accept a remote DB
URL or real credentials; it does not modify the app dependency tree. This is
intentionally not run by the ordinary application test script.

Before connecting any real operator:

- With a disposable local or dedicated staging Supabase project, apply only
  the two separate migrations in order. Verify all tables have RLS, only the documented
  grants are present, the bucket is private and `operator_private` is not
  exposed by PostgREST. Confirm the old project's policy inventory and
  credential/session remain unchanged. Verify a real operator JWT is rejected
  by Shop Cloud, and vice versa.
- Create synthetic verified identities A (operator), B (dispatcher), O
  (owner), U (unassigned), D (disabled), R (reviewer), and V (unverified applicant). Authenticate them independently.
  Seed one one-day-old report A, one two-day-old report B, one A report older
  than seven days, one B report older than seven days. As A and B query
  `operator_reports` via direct API, not just UI: each sees only own recent
  row; U/D/anonymous do not see data and cannot submit.
- As A try insert including `reporter_id=B`, `created_at`, or `status=resolved`;
  direct update/delete of `operator_reports`, edit membership, and update
  `operator_settings.visibility`. Explicit column-write and RLS failures (or
  zero affected rows for denied UPDATE) are expected. Legitimate insert stamps
  A's server receipt time and Reported. No report should silently get a
  different actor/time across retries. Ensure frontend filters cannot override
  database policy.
- O updates singleton `visibility='all'`; A and B now see both recent rows
  but no old rows; O can read settings audit. Invalid retention 0 or 8, edits to
  settings ID/date, unauthenticated changes and membership self-grants must
  fail. Tighten retention to 1 and use server clock fixtures to confirm expiry
  (including exact 168-hour and one-second-past bounds in DST transitions).
  As trusted reviewer verify aged-out records persist. Restore own/7.
- A declares image slot on its own recent report; private Storage upload at
  generated key succeeds with a known synthetic image, at unknown keys fails.
  B cannot declare an attachment on A's report, list/read/upload A's image,
  even under All. Duplicate slots, slot 5, non-image and oversize declarations
  fail. Overwrite/delete via operator JWT fails; malformed actual image cannot
  become verified. Expired parent hides metadata and object even from author.
  Check private GET, list, actual upload request, token expiry and logout.
- Through real Auth/PostgREST, verify email confirmation and pending-request
  privacy; owner sees applicant and ordinary roster, approves exact role once,
  can decline, disable/re-enable ordinary accounts and audit every meaningful
  change (not retries). Verify stale email, forged request status/actor,
  unverified requests, self-grants, owner/reviewer promotion and disable attempts
  all fail. Verify old JWTs after member revocation and signup-email abuse
  controls. Privileged owner/reviewer accounts must be provisioned and MFA
  configured separately, and request decisions must be attributable.
- Through real reviewer login, verify all aged-out operator records remain and
  private evidence is accessible only once byte-verified. Attempt direct
  update/delete, forged status, arbitrary image upload and membership actions:
  they must fail. Check the review RPC preserves all observation fields and
  retries audit once. Verify owner/driver/dispatcher, anonymous, disabled
  reviewer and direct service-role status writes fail. Check reviewer private
  image GET and list after role revocation. No shop writes during review.
- Review real operator entry, role routing, cache isolation, sign-in/logout,
  direct requests to every mechanic endpoint, service worker/cache isolation
  and existing mechanic app regression. Verify no accidental exposure of
  photos or badges in the All feed or diagnostic logs.
- No live deploy until owner has explicitly approved the exact release,
  private backend/provisioning and attachment workflow gates pass; no real
  maintenance record or card used for tests.
