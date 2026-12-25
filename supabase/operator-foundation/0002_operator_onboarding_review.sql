-- DRAFT: isolated Operator project only, after 0001_operator_workspace.sql.
-- This migration does not issue accounts, change the existing Shop Cloud, or
-- import/reconcile mechanic records. Apply to a tested release only.
begin;

do $$
begin
  if to_regclass('public.operator_members') is null
    or to_regclass('public.operator_reports') is null
    or to_regclass('public.operator_attachments') is null then
    raise exception 'Operator foundation 0001 must be installed first';
  end if;
  if exists (
    select 1 from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on c.relnamespace = n.oid
    where n.nspname = 'public' and c.relname in (
      'fleet_snapshots', 'buses', 'bus_defects', 'down_sheet_entries',
      'bus_lists', 'bus_list_entries', 'bus_list_templates', 'shop_memory'
    )
  ) then
    raise exception 'Operator workspace must use a separate Supabase project, not Shop Cloud';
  end if;
end $$;

alter table public.operator_members drop constraint operator_members_role_check;
alter table public.operator_members add constraint operator_members_role_check
  check (role in ('operator', 'dispatcher', 'owner', 'reviewer'));

-- Signup only creates a pending request. No operator access arises until an
-- active owner approves that exact requested role. Auth email is read from the
-- verified account, never the submitted form. Display name is self-declared.
create table public.operator_membership_requests (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete restrict,
  requested_role text not null check (requested_role in ('operator','dispatcher')),
  display_name text not null default '' check (length(display_name) <= 120),
  account_email text not null check (length(account_email) between 3 and 320),
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  requested_at timestamptz not null default statement_timestamp(),
  decided_at timestamptz,
  decided_by uuid references public.operator_members(user_id) on delete restrict,
  constraint operator_request_decision_check check (
    (status = 'pending' and decided_at is null and decided_by is null)
    or (status in ('approved','declined') and decided_at is not null and decided_by is not null)
  )
);
create index operator_requests_pending on public.operator_membership_requests(requested_at)
  where status = 'pending';

create table public.operator_membership_history (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references auth.users(id) on delete restrict,
  actor_user_id uuid not null references public.operator_members(user_id) on delete restrict,
  role text not null check (role in ('operator','dispatcher')),
  action text not null check (action in ('approved','declined','enabled','disabled')),
  old_enabled boolean,
  new_enabled boolean,
  changed_at timestamptz not null default statement_timestamp(),
  constraint operator_membership_event_check check (
    (action = 'approved' and old_enabled is null and new_enabled is true)
    or (action = 'declined' and old_enabled is null and new_enabled is null)
    or (action = 'enabled' and old_enabled is false and new_enabled is true)
    or (action = 'disabled' and old_enabled is true and new_enabled is false)
  )
);
create index operator_membership_events_target on public.operator_membership_history(target_user_id,changed_at desc);

create table public.operator_report_review_history (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.operator_reports(id) on delete restrict,
  reviewer_id uuid not null references public.operator_members(user_id) on delete restrict,
  old_status text not null check (old_status in ('reported','under_review','resolved')),
  new_status text not null check (new_status in ('reported','under_review','resolved')),
  changed_at timestamptz not null default statement_timestamp(),
  constraint operator_report_review_changed check (old_status <> new_status)
);
create index operator_report_review_events_report on public.operator_report_review_history(report_id,changed_at desc);

revoke all on public.operator_membership_requests, public.operator_membership_history,
  public.operator_report_review_history from public, anon, authenticated, service_role;
grant select on public.operator_membership_requests, public.operator_membership_history,
  public.operator_report_review_history to authenticated;
grant insert(requested_role,display_name) on public.operator_membership_requests to authenticated;

alter table public.operator_membership_requests enable row level security;
alter table public.operator_membership_history enable row level security;
alter table public.operator_report_review_history enable row level security;

-- No public RPC here: operator_private must remain outside exposed API schemas.
-- A member cannot reopen provisioning by issuing a new request. Disabled
-- members can only be enabled by an authorized owner or trusted administrator.
create function operator_private.may_request_membership() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null
      and length(btrim(u.email)) between 3 and 320
  )
  and not exists (select 1 from public.operator_members m where m.user_id = auth.uid())
$$;
revoke all on function operator_private.may_request_membership() from public, anon, authenticated, service_role;
grant execute on function operator_private.may_request_membership() to authenticated;

-- If an administrator later promotes an old operator account, its prior
-- onboarding request/history must no longer expose it in the owner roster.
create function operator_private.owner_manages_target(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(operator_private.current_role() = 'owner', false)
    and not exists (
      select 1 from public.operator_members m
      where m.user_id = target and m.role not in ('operator','dispatcher')
    )
$$;
revoke all on function operator_private.owner_manages_target(uuid) from public, anon, authenticated, service_role;
grant execute on function operator_private.owner_manages_target(uuid) to authenticated;

create function operator_private.stamp_membership_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not operator_private.may_request_membership() then
    raise exception 'Verified, unassigned account required' using errcode = '42501';
  end if;
  new.user_id := auth.uid();
  select u.email into strict new.account_email from auth.users u where u.id = auth.uid();
  new.display_name := btrim(new.display_name);
  new.status := 'pending';
  new.requested_at := statement_timestamp();
  new.decided_at := null;
  new.decided_by := null;
  return new;
end $$;
revoke all on function operator_private.stamp_membership_request() from public, anon, authenticated, service_role;
create trigger operator_request_stamp before insert on public.operator_membership_requests
  for each row execute function operator_private.stamp_membership_request();

create policy operator_requests_read_self on public.operator_membership_requests for select to authenticated
  using (user_id = auth.uid());
create policy operator_owner_requests_read on public.operator_membership_requests for select to authenticated
  using (operator_private.owner_manages_target(user_id));
create policy operator_requests_create on public.operator_membership_requests for insert to authenticated
  with check (user_id = auth.uid() and operator_private.may_request_membership()
    and requested_role in ('operator','dispatcher') and status = 'pending'
    and requested_at = statement_timestamp() and decided_at is null and decided_by is null);
create policy operator_owner_members_read on public.operator_members for select to authenticated
  using (role in ('operator','dispatcher') and operator_private.current_role() = 'owner');
create policy operator_owner_membership_history_read on public.operator_membership_history for select to authenticated
  using (operator_private.owner_manages_target(target_user_id));

-- These are the only ordinary owner membership write entry points. No direct
-- table UPDATE or browser role assignment. The request lock, conditional
-- insert, and audit share one transaction. A retry of the same decision is
-- harmless; conflicting decisions and already-provisioned identities fail closed.
create function public.operator_decide_membership(request_user_id uuid, approve boolean)
returns public.operator_membership_requests
language plpgsql security definer set search_path = '' as $$
declare
  request_row public.operator_membership_requests%rowtype;
  inserted_user uuid;
  target_role text;
  current_email text;
  current_email_confirmed_at timestamptz;
begin
  if operator_private.current_role() is distinct from 'owner' or approve is null then
    raise exception 'Active owner and decision required' using errcode = '42501';
  end if;
  -- Lock the owner's active membership through this write so a concurrent
  -- administrator revocation serializes with the decision.
  perform 1 from public.operator_members m
    where m.user_id = auth.uid() and m.role = 'owner' and m.enabled for share;
  if not found then
    raise exception 'Active owner required' using errcode = '42501';
  end if;
  select r.* into request_row from public.operator_membership_requests r
    where r.user_id = request_user_id for update;
  if not found then
    raise exception 'Eligible membership request not found' using errcode = '42501';
  end if;
  -- Lock the verified Auth record as well as the request: a changed email
  -- must not be approved from stale displayed identity details. The auth.users
  -- key lock also serializes a concurrent new membership FK insert.
  select u.email,u.email_confirmed_at into current_email,current_email_confirmed_at
    from auth.users u where u.id = request_user_id for update;
  if not found then
    raise exception 'Eligible membership request not found' using errcode = '42501';
  end if;
  -- Lock any current membership, so a concurrent admin promotion cannot turn
  -- an otherwise valid operator action into a change to a privileged account.
  select m.role into target_role from public.operator_members m
    where m.user_id = request_user_id for update;
  if target_role is not null and target_role not in ('operator','dispatcher') then
    raise exception 'Eligible membership request not found' using errcode = '42501';
  end if;
  if request_row.status = (case when approve then 'approved' else 'declined' end) then
    return request_row;
  end if;
  if request_row.status <> 'pending' then
    raise exception 'Membership request already decided' using errcode = '55000';
  end if;
  if exists (select 1 from public.operator_members m where m.user_id = request_user_id) then
    raise exception 'Account already provisioned; use administrator reconciliation' using errcode = '55000';
  end if;
  if approve then
    if current_email_confirmed_at is null or current_email is distinct from request_row.account_email then
      raise exception 'Verified account email changed; use administrator reconciliation' using errcode = '55000';
    end if;
    -- A new concurrent administrator provision conflicts rather than replacing
    -- the chosen role. Never use UPSERT or UPDATE to grant membership.
    insert into public.operator_members(user_id,role,enabled)
      values (request_user_id,request_row.requested_role,true)
      on conflict(user_id) do nothing returning user_id into inserted_user;
    if inserted_user is null then
      raise exception 'Account already provisioned; use administrator reconciliation' using errcode = '55000';
    end if;
  end if;
  update public.operator_membership_requests r set
    status = case when approve then 'approved' else 'declined' end,
    decided_at = statement_timestamp(), decided_by = auth.uid()
    where r.user_id = request_user_id returning r.* into request_row;
  insert into public.operator_membership_history(target_user_id,actor_user_id,role,action,old_enabled,new_enabled)
    values (request_user_id,auth.uid(),request_row.requested_role,request_row.status,null,
      case when approve then true else null end);
  return request_row;
end $$;
revoke all on function public.operator_decide_membership(uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.operator_decide_membership(uuid,boolean) to authenticated;

create function public.operator_set_member_enabled(member_user_id uuid,enabled boolean)
returns public.operator_members
language plpgsql security definer set search_path = '' as $$
declare
  member_row public.operator_members%rowtype;
  prior_enabled boolean;
begin
  if operator_private.current_role() is distinct from 'owner'
    or operator_set_member_enabled.enabled is null then
    raise exception 'Active owner and enabled value required' using errcode = '42501';
  end if;
  perform 1 from public.operator_members m
    where m.user_id = auth.uid() and m.role = 'owner' and m.enabled for share;
  if not found then
    raise exception 'Active owner required' using errcode = '42501';
  end if;
  select m.* into member_row from public.operator_members m
    where m.user_id = member_user_id and m.role in ('operator','dispatcher') for update;
  if not found then
    raise exception 'Eligible operator or dispatcher not found' using errcode = '42501';
  end if;
  prior_enabled := member_row.enabled;
  if prior_enabled = operator_set_member_enabled.enabled then
    return member_row;
  end if;
  update public.operator_members m set enabled = operator_set_member_enabled.enabled
    where m.user_id = member_user_id and m.role in ('operator','dispatcher')
    returning m.* into member_row;
  if not found then
    raise exception 'Eligible operator or dispatcher not found' using errcode = '42501';
  end if;
  insert into public.operator_membership_history(target_user_id,actor_user_id,role,action,old_enabled,new_enabled)
    values (member_user_id,auth.uid(),member_row.role,
      case when member_row.enabled then 'enabled' else 'disabled' end,
      prior_enabled,member_row.enabled);
  return member_row;
end $$;
revoke all on function public.operator_set_member_enabled(uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.operator_set_member_enabled(uuid,boolean) to authenticated;

-- The reviewer is admin-provisioned and distinct from Owner. Reviewer sees
-- operator observations for all dates, not Shop Cloud records. Private evidence
-- must have completed trusted-service byte verification, never simply declared.
-- Existing operator own/all and seven-day rules remain exactly as in 0001.
create policy operator_reviewer_reports_read on public.operator_reports for select to authenticated
  using (operator_private.current_role() = 'reviewer');
create policy operator_reviewer_verified_attachments_read on public.operator_attachments for select to authenticated
  using (operator_private.current_role() = 'reviewer' and verified_at is not null
    and verified_at <= statement_timestamp());
create policy operator_reviewer_verified_image_read on storage.objects for select to authenticated using (
  bucket_id = 'operator-report-images'
  and operator_private.current_role() = 'reviewer'
  and exists (
    select 1 from public.operator_attachments a
    where a.storage_path = storage.objects.name and a.verified_at is not null
      and a.verified_at <= statement_timestamp()
  )
);
create policy operator_reviewer_history_read on public.operator_report_review_history for select to authenticated
  using (operator_private.current_role() = 'reviewer');

-- Move review status writes from the initial service role grant to a single
-- authenticated reviewer RPC, with immutable actor/time and state history.
-- A no-op retry does not generate a duplicate event, even if an acknowledgement
-- was lost. Report observations, actor, receipt timestamps, and shop workflow
-- remain untouched. Admin-only exceptional recovery needs separate audit.
revoke update(status) on public.operator_reports from service_role;
create function operator_private.record_report_review_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if operator_private.current_role() is distinct from 'reviewer' then
      raise exception 'Active reviewer identity required' using errcode = '42501';
    end if;
    insert into public.operator_report_review_history(report_id,reviewer_id,old_status,new_status)
      values (old.id,auth.uid(),old.status,new.status);
  end if;
  return new;
end $$;
revoke all on function operator_private.record_report_review_change() from public, anon, authenticated, service_role;
create trigger operator_review_status_audit before update of status on public.operator_reports
  for each row execute function operator_private.record_report_review_change();

create function public.operator_review_report(report_id uuid,next_status text)
returns public.operator_reports
language plpgsql security definer set search_path = '' as $$
declare
  report_row public.operator_reports%rowtype;
begin
  if operator_private.current_role() is distinct from 'reviewer' then
    raise exception 'Active reviewer required' using errcode = '42501';
  end if;
  perform 1 from public.operator_members m
    where m.user_id = auth.uid() and m.role = 'reviewer' and m.enabled for share;
  if not found then
    raise exception 'Active reviewer required' using errcode = '42501';
  end if;
  if next_status is null or next_status not in ('reported','under_review','resolved') then
    raise exception 'Invalid report status' using errcode = '22023';
  end if;
  select r.* into report_row from public.operator_reports r where r.id = report_id for update;
  if not found then
    raise exception 'Report not found' using errcode = 'P0002';
  end if;
  if report_row.status = next_status then
    return report_row;
  end if;
  update public.operator_reports r set status = next_status where r.id = report_id
    returning r.* into report_row;
  return report_row;
end $$;
revoke all on function public.operator_review_report(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.operator_review_report(uuid,text) to authenticated;

commit;
