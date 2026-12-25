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

The deliberately separate transactional migration is
[0001_operator_workspace.sql](../supabase/operator-foundation/0001_operator_workspace.sql).
**Do not move it into `supabase/migrations` or run it against production Shop Cloud.**
It fails immediately if any of the legacy public tables exist; it expects a
fresh isolated Supabase project with Auth and Storage. One-time application
only, by a trusted administrator; a second application fails and rolls back
rather than overwriting settings or role assignments.

## Login and roles

- Use individual signed-in identities; the trusted server verifies the Auth
  session and its project issuer/audience. A signup request for driver or
  dispatcher does not confer elevated privileges. Invite/verify and provision
  membership using the trusted administrator/service, with an explicit role.
- `operator_members` stores `user_id` (Auth UUID), `role` (operator,
  dispatcher, owner) and `enabled`. No browser can insert, edit or assign
  a member role. Disabled or unassigned identities have no access even if they
  possess a valid Auth session. Owner bootstrap is an administrator assignment,
  not a signup choice, local switch, or shared password. Owner should use MFA
  before rollout.
- Initially, operators and dispatchers have the same report privileges. They can
  submit reports and read only the current allowed window. They cannot change
  their reports' author, receipt time, review status, or any settings; they
  cannot delete reports.
- Owner is a distinct settings-only role. The initial owner can change the
  **Recent Defects** retention (integer 1–7 days; default 7) and visibility
  (`own` default or `all`). No generic settings blob or browser-configurable
  authorization. Each meaningful change is stamped and audited by the DB with
  the owner identity and old/new values. Other users' preferences and existing
  mechanic settings are unaffected. The owner role does not grant direct
  mechanic data access.
- Trusted service can read stored operator reports for review/integration and
  update only review status and attachment verification, plus administer account
  membership. Store service credentials only on the server; never ship them in
  client JS, operator storage, or logs.

## Report API contract

Use PostgREST with the **dedicated** Auth token (or a server-side facade with
equivalent least-privilege controls), never a client-supplied reporter identity.
The snake_case fields below can be mapped to camelCase in a UI adapter; the
server database's time and actor are authoritative. Generate UUIDs once per
submission for reliable retries and reconcile ambiguous results by ID; do not
use an UPDATE/upsert to overwrite a prior observation.

| Table | Fields and semantics |
| --- | --- |
| `operator_members` | `user_id`, `role`, `enabled`, `created_at`; read self only. |
| `operator_settings` | Singleton `id=1`, `retention_days=7`, `visibility='own'`, `updated_at`; settings read by active members, only owner may update the two named controls. |
| `operator_settings_history` | Immutable audit for owner settings changes; owner can read. |
| `operator_reports` | `id`, server `reporter_id`, server `created_at`, `bus_number` (four or five digits, exact text, no padding or numeric coercion), `source` (`guided`, `damage`, `card`), `category`, `symptom`, `details`, `answers` (bounded JSON), `damage_marks` (bounded array of existing map marks), `card_type` (`pretrip`, `ibs`, or null), server `status` (`reported`, `under_review`, `resolved`). |
| `operator_attachments` | `id`, `report_id`, server `reporter_id`, `slot` (1–4 unique per report), `kind` (`defect_card`, `damage_photo`), `content_type`, `size_bytes` (≤10 MiB), generated `storage_path`, server `created_at`, service-only `verified_at`. |

The row policy enforces a rolling receipt-time window of exactly 24 hours per
setting day, excluding the exact lower boundary (age < 168 hours by default). No client-filter workaround, backdating
or deletion. A bus with older reports falls off when its **last visible report**
ages out; individual reports age independently. An owner enabling **all** allows
the same recent window for other operator/dispatcher submissions, **not**
historical mechanic records. Free-text report details become visible too, so
the UI should warn the owner; never insert names, employee numbers or card
signatures into broad report fields. Images remain submitter-only regardless
of visibility. Refresh on foreground/auth/settings change, clear cached feed
on logout/role changes, and never retain a stale feed offline as if authorized.
A pending or absent old report does not mean that vehicle is cleared for service.

The report database is observations, not the existing Defect Log source of
truth. Future integration: a trusted service reads operator reports even after
aging out, deduplicates by stable report ID, and places observations into a
mechanic-only review queue. The mechanic confirms the catalog category and
diagnosis, and explicitly accepts a linked maintenance record. Carry the original
symptoms, damage marks and provenance separately; preserve two clocks, receipt
and mechanic repair. Update operator review status from accepted workflow events.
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
   attachment status. Enforce abuse/rate limits and authenticated upload quota
   before public rollout. Use authenticated reads, not public or long-lived
   signed URLs. Prevent shared caches and purge local preview data when leaving.
4. If OCR is added later, use explicit confirmation, minimize personal identifiers
   (badge and signature) and strip unnecessary EXIF. Treat extracted text as an
   editable suggestion; never automatically send a card to an external AI
   provider or mark a defect resolved based on a scan. The human confirms the
   extracted bus number and findings before submission.

## Verification and release gates

**Executed locally:** sixteen isolated SQL/authorization scenarios against
PGlite PostgreSQL 0.6.4 with minimal Supabase Auth/Storage schema and JWT-role
shims. Migration rejected a mock Shop Cloud database, then succeeded on the
clean database. Anonymous, unassigned and disabled access; two independent
reporters; exact exclusive age cutoff (inside/at/outside and future controls); spoofed report metadata; no update/delete; own report
submission; cross-user and expired attachment rejection; four bounded slots;
private key-specific upload/read; owner-only setting allowlist and atomic audit;
owner-enabled all visibility without photo exposure; one-day cutoff, exact four- and five-digit fleet-number preservation, and
privileged retention; service write-column restrictions all passed. This tests
the SQL policies, **not** hosted Supabase Storage/Auth/PostgREST integration. As a negative control, a temporary copy with the old inclusive comparison (>=) failed at the exact cutoff; the checked-in exclusive comparison passes.

Reproduce the local opt-in checks with [check-policies.mjs](../supabase/operator-foundation/check-policies.mjs).
Use a PGlite 0.6.4 JavaScript module already unpacked outside the repository;
do not add a package dependency or lockfile entry just for this test. For example,
if its tarball has been unpacked under `/tmp/operator-pglite/package`, run from the repository root:

```sh
PGLITE_MODULE=/tmp/operator-pglite/package/dist/index.js node supabase/operator-foundation/check-policies.mjs
```

Adjust the module path to your own trusted local installation. The script reads
the adjacent migration, creates an in-memory PostgreSQL database with disposable
Auth/Storage shims, and closes it in a finally block. It cannot accept a remote DB
URL or real credentials; it does not modify the app dependency tree. This is
intentionally not run by the ordinary application test script.

Before connecting any real operator:

- With a disposable local or dedicated staging Supabase project, apply only
  the separate migration. Verify all tables have RLS, only the documented
  grants are present, the bucket is private and `operator_private` is not
  exposed by PostgREST. Confirm the old project's policy inventory and
  credential/session remain unchanged. Verify a real operator JWT is rejected
  by Shop Cloud, and vice versa.
- Create synthetic verified identities A (operator), B (dispatcher), O
  (owner), U (unassigned) and D (disabled). Authenticate them independently.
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
- Review real operator entry, role routing, cache isolation, sign-in/logout,
  direct requests to every mechanic endpoint, service worker/cache isolation
  and existing mechanic app regression. Verify no accidental exposure of
  photos or badges in the All feed or diagnostic logs.
- No live deploy until owner has explicitly approved the exact release,
  private backend/provisioning and attachment workflow gates pass; no real
  maintenance record or card used for tests.
