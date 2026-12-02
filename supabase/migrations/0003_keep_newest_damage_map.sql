-- Defects have two independent clocks. The whole-row timestamp retains the
-- original last-write-wins rule for notes, status, ownership and tombstones.
-- The map revision orders the map keys alone, including an explicit clear.
create or replace function public.keep_newest_defect_damage_map() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  revision_pattern constant text := '^[0-9]{16}-[0-9a-f]{32}$';
  old_revision text := old.detail->>'damageMapEditedAt';
  new_revision text := new.detail->>'damageMapEditedAt';
  -- Same bound as the client. Text ordering avoids parsing malformed ranks.
  max_rank text := lpad((floor(extract(epoch from statement_timestamp()) * 1000)::bigint + 604800000)::text, 16, '0');
  old_has_revision boolean := coalesce(old_revision ~ revision_pattern and left(old_revision, 16) collate "C" <= max_rank collate "C", false);
  incoming_map_wins boolean := coalesce(new_revision ~ revision_pattern and left(new_revision, 16) collate "C" <= max_rank collate "C", false)
    and (not old_has_revision or new_revision collate "C" > old_revision collate "C");
  map_source jsonb;
  field_name text;
  discarded_location text;
  kept_location text;
  suffix text;
  map_writer text := new.device_label;
begin
  if new.updated_at < old.updated_at then
    -- No stale row can resurrect or delete a record. An active row with a
    -- newer map may update just the map, keeping the accepted row timestamp.
    if not incoming_map_wins or old.deleted_at is not null or new.deleted_at is not null then
      return null;
    end if;
    map_source := new.detail;
    new := old;
    -- Realtime devices must see the actual map writer, not suppress it as an echo.
    new.device_label := map_writer;
  elsif old_has_revision and not incoming_map_wins then
    -- Lost or equal revisions cannot alter the accepted map, even if the
    -- rest of the row is newer. Missing keys after a clear stay missing.
    map_source := old.detail;
  end if;

  if map_source is null and new_revision is not null and not coalesce(new_revision ~ revision_pattern and left(new_revision, 16) collate "C" <= max_rank collate "C", false) then
    -- An invalid rank is never stored as a predecessor.
    new.detail := new.detail - 'damageMapEditedAt';
  end if;
  if map_source is not null then
    discarded_location := new.detail->>'damageLocation';
    kept_location := map_source->>'damageLocation';
    if discarded_location is not null and discarded_location is distinct from kept_location then
      suffix := 'Damage location: ' || discarded_location;
      if new.details = suffix then new.details := '';
      elsif right(new.details, length(suffix) + 1) = (chr(10) || suffix) then
        new.details := left(new.details, length(new.details) - length(suffix) - 1);
      end if;
    end if;

    if jsonb_typeof(new.detail) is distinct from 'object' then
      new.detail := '{}'::jsonb;
    end if;
    foreach field_name in array array['damageMapEditedAt','damageLocation','damageMark','damageMarks'] loop
      new.detail := new.detail - field_name;
      if map_source ? field_name then
        new.detail := jsonb_set(new.detail, array[field_name], map_source->field_name);
      end if;
    end loop;

    if kept_location is not null then
      suffix := 'Damage location: ' || kept_location;
      if new.details <> suffix and right(new.details, length(suffix) + 1) <> (chr(10) || suffix) then
        new.details := case when new.details = '' then suffix else new.details || chr(10) || suffix end;
      end if;
    end if;
  end if;
  new.synced_at := now();
  return new;
end;
$$;

-- Replace only the Defect Log trigger; running the generic before-update
-- trigger as well would cancel map-only updates of otherwise stale rows.
drop trigger if exists bus_defects_preserve_damage_map on public.bus_defects;
drop trigger if exists bus_defects_keep_newest on public.bus_defects;
create trigger bus_defects_keep_newest before update on public.bus_defects
  for each row execute function public.keep_newest_defect_damage_map();
