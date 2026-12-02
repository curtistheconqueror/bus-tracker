-- Run only in an isolated PostgreSQL database. Never use the shop database.
\set ON_ERROR_STOP on
begin;
create table public.bus_defects (
  defect_id text primary key,
  state text not null,
  detail jsonb not null,
  details text not null,
  deleted_at timestamptz,
  updated_at timestamptz not null,
  synced_at timestamptz not null,
  device_label text not null
);
-- The original Defect Log trigger has to be replaced, not run alongside 0003.
create function public.keep_newest_write() returns trigger language plpgsql as $$
begin
  if new.updated_at < old.updated_at then return null; end if;
  new.synced_at := now();
  return new;
end;
$$;
create trigger bus_defects_keep_newest before update on public.bus_defects
  for each row execute function public.keep_newest_write();
\ir migrations/0003_keep_newest_damage_map.sql
\ir migrations/0003_keep_newest_damage_map.sql

do $$
declare
  r1 constant text := '0001796162400000-00000000000000000000000000000001';
  r2 constant text := '0001796162400000-00000000000000000000000000000002';
  r3 constant text := '0001796162400000-00000000000000000000000000000003';
  r4 constant text := '0001796162400000-00000000000000000000000000000004';
  r5 constant text := '0001796162400000-00000000000000000000000000000005';
  r6 constant text := '0001796162400000-00000000000000000000000000000006';
  rear constant jsonb := '{"view":"rear","x":210,"y":90}';
  front constant jsonb := '{"view":"front","x":211,"y":91}';
  record_row public.bus_defects%rowtype;
begin
  if (select count(*) from pg_trigger where tgrelid='public.bus_defects'::regclass and not tgisinternal) <> 1 then
    raise exception 'Exactly one Defect Log update trigger is required';
  end if;
  insert into public.bus_defects values
    ('fixture','open',jsonb_build_object('damageMapEditedAt',r1,'damageMark',rear,'damageMarks',jsonb_build_array(front,rear)),
     'Before',null,'2026-12-01T22:00:00Z','2026-12-01T22:00:00Z','first');

  update public.bus_defects set detail='{"other":"preserved"}',details='Old tab changes notes',state='completed',
    updated_at='2026-12-01T22:05:00Z';
  select * into strict record_row from public.bus_defects;
  if record_row.detail is distinct from jsonb_build_object('other','preserved','damageMapEditedAt',r1,'damageMark',rear,'damageMarks',jsonb_build_array(front,rear))
    or record_row.details <> 'Old tab changes notes' or record_row.state <> 'completed' or record_row.synced_at <> now() then
    raise exception 'Missing revision must preserve marks but accept newer non-map columns';
  end if;

  update public.bus_defects set detail=jsonb_build_object('other','stale','damageMapEditedAt',r2,'damageMark',front),
    details='Stale prose',state='open',updated_at='2026-12-01T22:04:00Z',device_label='delayed writer';
  select * into strict record_row from public.bus_defects;
  if record_row.detail is distinct from jsonb_build_object('other','preserved','damageMapEditedAt',r2,'damageMark',front)
    or record_row.details <> 'Old tab changes notes' or record_row.state <> 'completed'
    or record_row.updated_at <> '2026-12-01T22:05:00Z'::timestamptz or record_row.synced_at <> now()
    or record_row.device_label <> 'delayed writer' then
    raise exception 'Strictly newer map with an older row must preserve newer notes, status and timestamp';
  end if;

  update public.bus_defects set detail=jsonb_build_object('damageMapEditedAt',r2,'damageLocation','Rear · Bumper','damageMark',rear),
    details=E'Equal map changes notes\nDamage location: Rear · Bumper',updated_at='2026-12-01T22:06:00Z';
  select * into strict record_row from public.bus_defects;
  if record_row.detail is distinct from jsonb_build_object('damageMapEditedAt',r2,'damageMark',front)
    or record_row.details <> 'Equal map changes notes' then
    raise exception 'Equal revision must preserve accepted map, remove losing location suffix and allow newer prose';
  end if;

  update public.bus_defects set detail=jsonb_build_object('damageMapEditedAt',r3,'damageLocation','Front · Grille'),
    details='Stale prose',updated_at='2026-12-01T22:00:00Z';
  select * into strict record_row from public.bus_defects;
  if record_row.detail is distinct from jsonb_build_object('damageMapEditedAt',r3,'damageLocation','Front · Grille')
    or record_row.details <> E'Equal map changes notes\nDamage location: Front · Grille' then
    raise exception 'Map-only named location must replace prior map keys and retain accepted prose';
  end if;

  update public.bus_defects set detail=jsonb_build_object('damageMapEditedAt',r4),details='Stale clear prose',updated_at='2026-12-01T22:00:00Z';
  update public.bus_defects set detail=jsonb_build_object('damageMapEditedAt',r3,'damageLocation','Front · Grille','damageMark',rear),
    details=E'Replay prose\nDamage location: Front · Grille',updated_at='2026-12-01T22:07:00Z';
  select * into strict record_row from public.bus_defects;
  if record_row.detail is distinct from jsonb_build_object('damageMapEditedAt',r4) or record_row.details <> 'Replay prose' then
    raise exception 'A newer explicit clear on an older row must survive older coordinates and suffix replay';
  end if;

  update public.bus_defects set detail=jsonb_build_object('damageMapEditedAt','9999999999999999-ffffffffffffffffffffffffffffffff','damageMark',rear),
    updated_at='2026-12-01T22:07:00Z';
  if (select detail from public.bus_defects) is distinct from jsonb_build_object('damageMapEditedAt',r4) then
    raise exception 'An out-of-range edit cannot replace an accepted map';
  end if;

  update public.bus_defects set detail=jsonb_build_object('damageMapEditedAt',r5,'damageMark',rear),
    deleted_at='2026-12-01T22:00:00Z',updated_at='2026-12-01T22:00:00Z';
  if found then raise exception 'Stale deletion must not overlay a map or erase an active record'; end if;
  update public.bus_defects set deleted_at='2026-12-01T22:08:00Z',updated_at='2026-12-01T22:08:00Z';
  update public.bus_defects set detail=jsonb_build_object('damageMapEditedAt',r6,'damageMark',rear),
    deleted_at=null,updated_at='2026-12-01T22:07:00Z';
  if found then raise exception 'Stale resurrection must not overlay a map onto a tombstone'; end if;
  select * into strict record_row from public.bus_defects;
  if record_row.deleted_at is distinct from '2026-12-01T22:08:00Z'::timestamptz
    or record_row.detail is distinct from jsonb_build_object('damageMapEditedAt',r4) then
    raise exception 'Latest tombstone and accepted clear must survive stale resurrection';
  end if;
end;
$$;
rollback;
