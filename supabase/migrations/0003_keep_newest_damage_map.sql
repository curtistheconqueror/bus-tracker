-- The record timestamp still protects all normal columns. The map timestamp
-- protects the coordinate collection independently of notes and status saves
-- from older clients. An explicit new-client clear retains its revision.
create or replace function public.keep_newest_defect_damage_map() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  old_revision text := old.detail->>'damageMapEditedAt';
  new_revision text := new.detail->>'damageMapEditedAt';
  field_name text;
  old_location text;
  new_location text;
  suffix text;
begin
  if old_revision is null or old_revision !~ '^[0-9]{13}$' then return new; end if;
  if new_revision ~ '^[0-9]{13}$' and new_revision collate "C" > old_revision collate "C" then return new; end if;
  -- Lost or equal revisions cannot alter the last accepted map, even if the
  -- enclosing row is newer. Missing keys from a prior clear stay missing.
  new_location := new.detail->>'damageLocation';
  old_location := old.detail->>'damageLocation';
  if new_location is not null and new_location is distinct from old_location then
    suffix := 'Damage location: ' || new_location;
    if new.details = suffix then new.details := '';
    elsif right(new.details, length(suffix) + 1) = (chr(10) || suffix) then
      new.details := left(new.details, length(new.details) - length(suffix) - 1);
    end if;
  end if;
  foreach field_name in array array['damageMapEditedAt','damageLocation','damageMark','damageMarks'] loop
    new.detail := new.detail - field_name;
    if old.detail ? field_name then
      new.detail := jsonb_set(new.detail,array[field_name],old.detail->field_name);
    end if;
  end loop;
  if old_location is not null then
    suffix := 'Damage location: ' || old_location;
    if new.details <> suffix and right(new.details, length(suffix) + 1) <> (chr(10) || suffix) then
      new.details := case when new.details = '' then suffix else new.details || chr(10) || suffix end;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists bus_defects_preserve_damage_map on public.bus_defects;
create trigger bus_defects_preserve_damage_map before update on public.bus_defects
  for each row execute function public.keep_newest_defect_damage_map();
