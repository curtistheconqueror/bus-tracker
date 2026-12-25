-- DRAFT: apply ONLY to a new, dedicated, empty Operator project after review.
-- Deliberately outside supabase/migrations: those files target Shop Cloud.
-- This foundation does not provision accounts or authorize a live deployment.
begin;

-- The legacy database grants every authenticated user read/write access to the
-- Shop Cloud tables, including full board snapshots. An operator JWT must never
-- be issued by that project while those policies remain in place.
do $$
begin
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

create schema if not exists operator_private;
revoke all on schema operator_private from public, anon, authenticated;
grant usage on schema operator_private to authenticated;

-- Roles are assigned by trusted provisioning, not signup metadata. An unassigned
-- or disabled identity has no operator access. Only an administrator can write
-- membership. The owner cannot self-grant or grant additional roles via API.
create table public.operator_members (
  user_id uuid primary key references auth.users(id) on delete restrict,
  role text not null check (role in ('operator', 'dispatcher', 'owner')),
  enabled boolean not null default true,
  created_at timestamptz not null default statement_timestamp()
);

create table public.operator_settings (
  id smallint primary key check (id = 1),
  retention_days integer not null default 7 check (retention_days between 1 and 7),
  visibility text not null default 'own' check (visibility in ('own', 'all')),
  updated_at timestamptz not null default statement_timestamp()
);
insert into public.operator_settings(id) values (1);

create table public.operator_settings_history (
  id uuid primary key default gen_random_uuid(),
  changed_by uuid not null references public.operator_members(user_id) on delete restrict,
  changed_at timestamptz not null default statement_timestamp(),
  old_retention_days integer not null,
  new_retention_days integer not null,
  old_visibility text not null,
  new_visibility text not null
);

create table public.operator_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.operator_members(user_id) on delete restrict,
  -- The report window uses receipt time from the DB, never a writable device clock.
  created_at timestamptz not null default statement_timestamp(),
  bus_number text not null check (bus_number ~ '^[0-9]{1,10}$'),
  source text not null check (source in ('guided', 'damage', 'card')),
  category text not null check (length(btrim(category)) between 1 and 120),
  symptom text not null check (length(btrim(symptom)) between 1 and 300),
  details text not null default '' check (length(details) <= 3000),
  answers jsonb not null default '{}'::jsonb check (
    jsonb_typeof(answers) in ('object', 'array') and octet_length(answers::text) <= 12000
  ),
  damage_marks jsonb not null default '[]'::jsonb check (
    case when jsonb_typeof(damage_marks) = 'array' then
      jsonb_array_length(damage_marks) <= 256 and octet_length(damage_marks::text) <= 32000
    else false end
  ),
  card_type text check (card_type in ('pretrip', 'ibs')),
  status text not null default 'reported' check (status in ('reported', 'under_review', 'resolved')),
  constraint operator_reports_card_source check ((source = 'card') = (card_type is not null)),
  constraint operator_reports_actor_key unique (id, reporter_id)
);
create index operator_reports_by_reporter_recent on public.operator_reports(reporter_id, created_at desc);
create index operator_reports_recent on public.operator_reports(created_at desc);

-- Attachment declaration is not proof the object was received. The trusted
-- service verifies the uploaded object and MIME/size before showing attachment
-- completion. Object keys are immutable and scoped to an actual owned report.
create table public.operator_attachments (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null,
  reporter_id uuid not null default auth.uid(),
  slot smallint not null default 1 check (slot between 1 and 4),
  kind text not null check (kind in ('defect_card', 'damage_photo')),
  content_type text not null check (content_type in ('image/jpeg','image/png','image/webp','image/heic','image/heif')),
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  storage_path text generated always as (reporter_id::text || '/' || report_id::text || '/' || id::text) stored unique,
  created_at timestamptz not null default statement_timestamp(),
  verified_at timestamptz,
  unique (report_id, slot),
  foreign key (report_id, reporter_id) references public.operator_reports(id, reporter_id) on delete restrict
);
create index operator_attachments_report on public.operator_attachments(report_id);

-- Supabase default privileges can be broad. Revoke before granting only the
-- explicit table/column privileges required. RLS and column privileges work
-- together: timestamps, author, status and verification are not client-writable.
revoke all on public.operator_members, public.operator_settings,
  public.operator_settings_history, public.operator_reports, public.operator_attachments
  from public, anon, authenticated, service_role;

grant select on public.operator_members, public.operator_settings,
  public.operator_settings_history, public.operator_reports, public.operator_attachments to authenticated;
grant update(retention_days, visibility) on public.operator_settings to authenticated;
grant insert(id,bus_number,source,category,symptom,details,answers,damage_marks,card_type)
  on public.operator_reports to authenticated;
grant insert(id,report_id,slot,kind,content_type,size_bytes)
  on public.operator_attachments to authenticated;

-- Backend service key only in trusted deployment environment. Do not send it to
-- either browser client. Service uses these explicit grants in a fresh project.
grant select, insert, update on public.operator_members to service_role;
grant select on public.operator_settings, public.operator_settings_history,
  public.operator_reports, public.operator_attachments to service_role;
grant update(status) on public.operator_reports to service_role;
grant update(verified_at) on public.operator_attachments to service_role;

alter table public.operator_members enable row level security;
alter table public.operator_settings enable row level security;
alter table public.operator_settings_history enable row level security;
alter table public.operator_reports enable row level security;
alter table public.operator_attachments enable row level security;

-- Helpers are not exposed as RPCs: keep operator_private outside API exposed
-- schemas. Qualified references and empty search paths prevent path injection.
create function operator_private.current_role() returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.operator_members m where m.user_id = auth.uid() and m.enabled
$$;
revoke all on function operator_private.current_role() from public, anon, authenticated;
grant execute on function operator_private.current_role() to authenticated;

create function operator_private.visible_report(author uuid, reported timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select operator_private.current_role() in ('operator','dispatcher')
      and reported > statement_timestamp() - make_interval(hours => 24 * s.retention_days)
      and reported <= statement_timestamp()
      and (author = auth.uid() or s.visibility = 'all')
    from public.operator_settings s where s.id = 1
  ), false)
$$;
revoke all on function operator_private.visible_report(uuid,timestamptz) from public, anon, authenticated;
grant execute on function operator_private.visible_report(uuid,timestamptz) to authenticated;

create function operator_private.owned_recent_report(report uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.operator_reports r
    where r.id = report and r.reporter_id = auth.uid()
      and operator_private.visible_report(r.reporter_id,r.created_at)
  )
$$;
revoke all on function operator_private.owned_recent_report(uuid) from public, anon, authenticated;
grant execute on function operator_private.owned_recent_report(uuid) to authenticated;

-- No deletes. Reports aging out are hidden, never erased. Mechanics' eventual
-- review bridge can still see them. 'all' is limited to recent operator reports,
-- not the historic mechanic backlog. Everyone must have an active membership.
create policy operator_member_read_self on public.operator_members for select to authenticated
  using (user_id = auth.uid() and enabled);
create policy operator_settings_read on public.operator_settings for select to authenticated
  using (operator_private.current_role() in ('operator','dispatcher','owner'));
create policy operator_owner_settings_update on public.operator_settings for update to authenticated
  using (operator_private.current_role() = 'owner')
  with check (operator_private.current_role() = 'owner');
create policy operator_owner_history_read on public.operator_settings_history for select to authenticated
  using (operator_private.current_role() = 'owner');
create policy operator_reports_read on public.operator_reports for select to authenticated
  using (operator_private.visible_report(reporter_id, created_at));
create policy operator_reports_submit on public.operator_reports for insert to authenticated
  with check (operator_private.current_role() in ('operator','dispatcher') and reporter_id = auth.uid()
    and status = 'reported' and created_at = statement_timestamp());

-- Attached card photos may contain badge numbers, handwriting and signatures.
-- Even owner-enabled 'all' reports must NOT broaden photo access. Only the
-- original submitter within the active visibility window, or a trusted service.
create policy operator_attachments_read on public.operator_attachments for select to authenticated
  using (reporter_id = auth.uid() and operator_private.owned_recent_report(report_id));
create policy operator_attachments_declare on public.operator_attachments for insert to authenticated
  with check (reporter_id = auth.uid() and operator_private.owned_recent_report(report_id)
    and created_at = statement_timestamp() and verified_at is null);

create function operator_private.record_setting_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- This applies to privileged updates too: settings changes carry the owner's
  -- identity. For exceptional recovery use a separately audited admin procedure,
  -- not a service-role bypass. Reject no-op updates without creating history.
  if operator_private.current_role() is distinct from 'owner' then
    raise exception 'An active owner identity is required to change master settings' using errcode = '42501';
  end if;
  if (new.retention_days, new.visibility) is not distinct from (old.retention_days, old.visibility) then
    return null;
  end if;
  new.updated_at := statement_timestamp();
  insert into public.operator_settings_history(changed_by, old_retention_days, new_retention_days, old_visibility, new_visibility)
    values (auth.uid(), old.retention_days, new.retention_days, old.visibility, new.visibility);
  return new;
end $$;
revoke all on function operator_private.record_setting_change() from public, anon, authenticated;
create trigger operator_settings_audit before update on public.operator_settings
  for each row execute function operator_private.record_setting_change();

-- Private operator-only bucket. No public URLs, overwrite policy or broad
-- listing. A user must declare an owned recent report attachment before upload.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('operator-report-images','operator-report-images',false,10485760,
    array['image/jpeg','image/png','image/webp','image/heic','image/heif']);

create policy operator_image_read on storage.objects for select to authenticated using (
  bucket_id = 'operator-report-images' and exists (
    select 1 from public.operator_attachments a
    where a.storage_path = storage.objects.name and a.reporter_id = auth.uid()
      and operator_private.owned_recent_report(a.report_id)
  )
);
create policy operator_image_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'operator-report-images' and exists (
    select 1 from public.operator_attachments a
    where a.storage_path = storage.objects.name and a.reporter_id = auth.uid()
      and a.verified_at is null and operator_private.owned_recent_report(a.report_id)
  )
);

commit;
