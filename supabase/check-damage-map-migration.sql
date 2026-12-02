-- Run only in an isolated PostgreSQL database. Never use the shop database.
\set ON_ERROR_STOP on
begin;
create table public.bus_defects (
  defect_id text primary key,
  detail jsonb not null,
  details text not null,
  updated_at timestamptz not null
);
\ir migrations/0003_keep_newest_damage_map.sql
insert into public.bus_defects values ('fixture','{"damageMapEditedAt":"1796162400000","damageMark":{"view":"rear","x":210,"y":90},"damageMarks":[{"view":"front","x":211,"y":91},{"view":"rear","x":210,"y":90}]}','Before','2026-12-01T22:00:00Z');
update public.bus_defects set detail='{"other":"preserved"}',details='Old tab changes notes',updated_at='2026-12-01T22:05:00Z';
do $$
begin
 if not exists(select 1 from public.bus_defects where detail->>'other'='preserved' and jsonb_array_length(detail->'damageMarks')=2 and details='Old tab changes notes') then
   raise exception 'Missing revision must not erase marks';
 end if;
end;
$$;
update public.bus_defects set detail='{"damageMapEditedAt":"1796162460000"}',details='Clear',updated_at='2026-12-01T22:06:00Z';
update public.bus_defects set detail='{"damageMapEditedAt":"1796162400000","damageMark":{"view":"rear","x":210,"y":90}}',details='Replay',updated_at='2026-12-01T22:07:00Z';
do $$
begin
 if not exists(select 1 from public.bus_defects where detail='{"damageMapEditedAt":"1796162460000"}' and details='Replay') then
   raise exception 'A newer explicit clear must survive coordinate replay';
 end if;
end;
$$;
rollback;
