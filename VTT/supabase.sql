-- SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
--
-- SPDX-License-Identifier: AGPL-3.0-or-later

begin;

create table if not exists public.vtt_rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null default 0,
  geometry_version bigint not null default 0,
  map jsonb,
  grid jsonb not null default '{"size":50,"x":0,"y":0,"feetPerCell":5}',
  tokens jsonb not null default '{}'
);

-- Older rooms have no recorded creation or activity date.
alter table public.vtt_rooms
  add column if not exists created_at timestamptz,
  add column if not exists last_activity_at timestamptz,
  add column if not exists chat_pruned_at timestamptz,
  add column if not exists attachments jsonb not null default '[]' check (jsonb_typeof(attachments) = 'array'),
  add column if not exists visibility_revision bigint not null default 0,
  add column if not exists collision_revision bigint not null default 0,
  add column if not exists character_revision bigint not null default 0,
  add column if not exists initiative jsonb not null
    default '{"revision":0,"active":false,"round":1,"currentTokenId":null,"hideUnseenNpcs":true,"entries":[]}',
  add column if not exists chat_cleared_through bigint not null default 0;
alter table public.vtt_rooms
  alter column created_at set default now(),
  alter column last_activity_at set default now(),
  alter column grid set default '{"size":50,"x":0,"y":0,"feetPerCell":5}';
create index if not exists vtt_rooms_owner_idx on public.vtt_rooms (owner_id);

create table if not exists public.vtt_settings (
  singleton boolean primary key default true check (singleton),
  max_map_placements integer not null default 10 check (max_map_placements > 0)
);
insert into public.vtt_settings (singleton) values (true) on conflict (singleton) do nothing;
alter table public.vtt_settings enable row level security;
revoke all on public.vtt_settings from public, anon, authenticated;

create or replace function public.vtt_map_placement_limit()
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce((select max_map_placements from public.vtt_settings where singleton), 10);
$$;

create table if not exists public.vtt_members (
  room_id uuid not null references public.vtt_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (room_id, user_id)
);
create index if not exists vtt_members_user_room_idx on public.vtt_members (user_id, room_id);

create table if not exists public.vtt_room_sheets (
  room_id uuid not null references public.vtt_rooms(id) on delete cascade,
  id text not null check (id ~ '^[a-z0-9][a-z0-9-]{0,47}/[a-z0-9][a-z0-9-]{0,47}$'),
  assigned_users uuid[] not null default '{}',
  primary key (room_id, id)
);
alter table public.vtt_room_sheets enable row level security;
revoke all on public.vtt_room_sheets from public, anon, authenticated;
create index if not exists vtt_room_sheets_reference_idx on public.vtt_room_sheets (id);

create table if not exists public.character_sheets (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^[a-z0-9][a-z0-9-]{0,47}/[a-z0-9][a-z0-9-]{0,47}$'),
  campaign_name text not null,
  character_name text not null,
  file_path text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  raw_json jsonb not null check (jsonb_typeof(raw_json) = 'object' and octet_length(raw_json::text) <= 131072),
  github_sha text not null,
  synced_hash text not null,
  revision bigint not null default 0,
  sync_revision bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_synced_at timestamptz not null default now()
);
alter table public.character_sheets
  add column if not exists creator_sheet boolean not null default false,
  add column if not exists sharing_scope text not null default 'private'
    check (sharing_scope in ('private', 'room_members', 'public')),
  add column if not exists allow_dm_assignment boolean not null default true,
  alter column file_path drop not null,
  alter column github_sha drop not null,
  alter column synced_hash drop not null;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.character_sheets'::regclass
      and conname = 'character_sheets_repository_hashes_check'
  ) then
    alter table public.character_sheets add constraint character_sheets_repository_hashes_check
      check (creator_sheet or (github_sha is not null and synced_hash is not null));
  end if;
end;
$$;
alter table public.character_sheets drop constraint if exists character_sheets_repository_path_check;
alter table public.character_sheets add constraint character_sheets_repository_path_check
  check (creator_sheet or file_path is not null);
alter table public.character_sheets enable row level security;
revoke all on public.character_sheets from public, anon, authenticated;
grant select on public.character_sheets to authenticated;

-- An owner can revoke an individual room even when the character stays discoverable elsewhere.
create table if not exists public.vtt_creator_room_exclusions (
  character_id uuid not null references public.character_sheets(id) on delete cascade,
  room_id uuid not null references public.vtt_rooms(id) on delete cascade,
  primary key (character_id, room_id)
);
alter table public.vtt_creator_room_exclusions enable row level security;
revoke all on public.vtt_creator_room_exclusions from public, anon, authenticated;

create or replace function public.vtt_creator_sheet_reference(p_sheet_id text, p_owner uuid)
returns text language sql immutable set search_path = '' as $$
  select 'creator-' || replace(p_owner::text, '-', '') || '/s-' || md5(p_sheet_id);
$$;

create or replace function public.vtt_creator_sheet_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'An account session is required.' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', raw_json ->> 'id',
      'name', character_name,
      'campaignName', campaign_name,
      'character', raw_json,
      'rowId', id,
      'reference', reference,
      'revision', revision,
      'createdBy', created_by,
      'createdAt', created_at,
      'updatedAt', updated_at
    ) order by updated_at desc, reference), '[]'::jsonb)
    from public.character_sheets
    where created_by = actor and creator_sheet
  );
end;
$$;

create or replace function public.vtt_creator_sheet_read(p_sheet_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(sheet) from public.character_sheets sheet
  where sheet.reference = public.vtt_creator_sheet_reference(p_sheet_id, auth.uid())
    and sheet.created_by = auth.uid() and sheet.creator_sheet;
$$;

-- Drop the unversioned overload so cached clients cannot bypass the shared revision.
drop function if exists public.vtt_creator_sheet_save(jsonb);
create or replace function public.vtt_creator_sheet_save(p_document jsonb, p_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  sheet_id text := p_document ->> 'id';
  sheet_name text := btrim(p_document ->> 'name');
  campaign text := btrim(p_document ->> 'campaign');
  reference_id text;
  saved public.character_sheets%rowtype;
begin
  if actor is null then raise exception 'An account session is required.' using errcode = '42501'; end if;
  perform public.vtt_validate_creator_character(p_document, sheet_id);
  reference_id := public.vtt_creator_sheet_reference(sheet_id, actor);

  if p_revision is null then
    insert into public.character_sheets (reference, campaign_name, character_name, created_by, raw_json, creator_sheet)
      values (reference_id, campaign, sheet_name, actor, p_document, true)
      on conflict (reference) do nothing returning * into saved;
    if found then return jsonb_build_object('conflict', false, 'record', to_jsonb(saved)); end if;
  end if;
  select * into saved from public.character_sheets
    where reference = reference_id and created_by = actor and creator_sheet for update;
  if not found then raise exception 'This saved character is no longer available.' using errcode = 'PT409'; end if;
  if saved.revision = p_revision and exists (select 1 from public.vtt_room_sheets where id = reference_id) then
    perform public.vtt_character_projection(p_document);
  end if;
  return public.vtt_commit_character(saved, p_revision, p_document);
end;
$$;

create or replace function public.vtt_creator_sheet_delete(p_sheet_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  sheet public.character_sheets%rowtype;
begin
  if actor is null then raise exception 'An account session is required.' using errcode = '42501'; end if;
  if p_sheet_id is null or char_length(p_sheet_id) not between 1 and 48
    or p_sheet_id !~ '^[a-z0-9][a-z0-9_-]{0,47}$' then
    raise exception 'Invalid character sheet ID.' using errcode = '22023';
  end if;
  select * into sheet from public.character_sheets
  where reference = public.vtt_creator_sheet_reference(p_sheet_id, actor)
    and created_by = actor and creator_sheet for update;
  if not found then return false; end if;
  if exists (select 1 from public.vtt_room_sheets where id = sheet.reference) then
    raise exception 'Remove this character from its VTT rooms before deleting it.' using errcode = 'PT409';
  end if;
  delete from public.character_sheets where id = sheet.id;
  return true;
end;
$$;

create or replace function public.vtt_character_access(ref text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.vtt_room_sheets s join public.vtt_rooms r on r.id = s.room_id
    join public.vtt_members m on m.room_id = r.id and m.user_id = (select auth.uid())
    where s.id = ref and (r.owner_id = m.user_id or m.user_id = any(s.assigned_users))
  );
$$;
revoke all on function public.vtt_character_access(text) from public, anon, authenticated;
grant execute on function public.vtt_character_access(text) to authenticated;
drop policy if exists vtt_character_read on public.character_sheets;
create policy vtt_character_read on public.character_sheets for select to authenticated
  using ((creator_sheet and created_by = (select auth.uid())) or public.vtt_character_access(reference));

create or replace function public.vtt_character_room_access(p_room uuid, p_actor uuid, p_reference text, p_seed boolean)
returns boolean language plpgsql stable set search_path = '' as $$
declare owner boolean;
begin
  select r.owner_id = p_actor into owner from public.vtt_rooms r join public.vtt_members m on m.room_id = r.id
    where r.id = p_room and m.user_id = p_actor;
  if not found or not (p_seed and owner) and not exists (
    select 1 from public.vtt_room_sheets s
    left join public.character_sheets sheet on sheet.reference = s.id
    where s.room_id = p_room and s.id = p_reference
      and (owner or p_actor = any(s.assigned_users) or (sheet.creator_sheet and sheet.created_by = p_actor))
  ) then raise exception 'Character sheet access denied.' using errcode = '42501'; end if;
  return owner;
end;
$$;

-- A new room cannot grant itself access to an existing global working copy.
create or replace function public.vtt_character_seed_access(p_room uuid, p_actor uuid, sheet public.character_sheets)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(p_actor = sheet.created_by, false) or exists (
    select 1 from public.vtt_room_sheets s join public.vtt_rooms r on r.id = s.room_id
    join public.vtt_members m on m.room_id = r.id and m.user_id = p_actor
    where s.id = sheet.reference and (r.owner_id = p_actor or (s.room_id = p_room and p_actor = any(s.assigned_users)))
  );
$$;

create or replace function public.vtt_validate_character_document(p_id text, p_document jsonb)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_document) is distinct from 'object' or octet_length(p_document::text) > 131072
    or p_document -> 'schemaVersion' is distinct from '1'::jsonb
    or p_document -> 'id' is distinct from to_jsonb(p_id)
    or jsonb_typeof(p_document -> 'name') is distinct from 'string'
    or char_length(btrim(p_document ->> 'name')) not between 1 and 160 then
    raise exception 'Invalid or oversized character document.';
  end if;
  if exists (
    with recursive nested(value, depth) as (
      select p_document, 0
      union all
      select child.value, nested.depth + 1 from nested cross join lateral (
        select item.value from jsonb_each(case when jsonb_typeof(nested.value) = 'object' then nested.value else '{}' end) item
        union all
        select item.value from jsonb_array_elements(case when jsonb_typeof(nested.value) = 'array' then nested.value else '[]' end) item
      ) child where nested.depth < 49
    ) select 1 from nested where depth = 49
  ) then raise exception 'Character fields are nested too deeply.'; end if;
end;
$$;

create or replace function public.vtt_validate_character(p_reference text, p_document jsonb)
returns void language sql immutable set search_path = '' as $$
  select public.vtt_validate_character_document(split_part(p_reference, '/', 2), p_document);
$$;

create or replace function public.vtt_validate_creator_character(p_document jsonb, p_id text)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_id is null or p_id !~ '^[a-z0-9][a-z0-9_-]{0,47}$'
    or jsonb_typeof(p_document -> 'campaign') is distinct from 'string'
    or char_length(btrim(p_document ->> 'campaign')) not between 1 and 160 then
    raise exception 'A valid character ID and campaign name are required.' using errcode = '22023';
  end if;
  perform public.vtt_validate_character_document(p_id, p_document);
end;
$$;

create or replace function public.vtt_character_projected_modifier(p_document jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare
  projected jsonb := p_document #> '{combat,initiativeModifier}';
  modifier numeric;
begin
  if jsonb_typeof(projected) = 'number' then
    modifier := projected::text::numeric;
    if modifier = trunc(modifier) and modifier between -1000 and 1000 then return modifier::integer; end if;
  end if;
  return null;
end;
$$;

create or replace function public.vtt_character_projection(p_document jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare modifier integer := public.vtt_character_projected_modifier(p_document);
begin
  if modifier is null then
    raise exception 'The character owner must save the sheet in the creator to initialize initiative before sharing.' using errcode = '22023';
  end if;
  return modifier;
end;
$$;

-- Both editors call this after authorizing the operation and locking the same row.
create or replace function public.vtt_commit_character(sheet public.character_sheets, p_revision bigint, p_document jsonb)
returns jsonb language plpgsql set search_path = '' as $$
begin
  if p_revision is distinct from sheet.revision then
    return jsonb_build_object('conflict', true, 'record', to_jsonb(sheet));
  end if;
  if p_document is distinct from sheet.raw_json then
    update public.character_sheets set raw_json = p_document,
      character_name = case when sheet.creator_sheet then btrim(p_document ->> 'name') else p_document ->> 'name' end,
      campaign_name = case when sheet.creator_sheet then btrim(p_document ->> 'campaign') else sheet.campaign_name end,
      revision = revision + 1, updated_at = clock_timestamp()
      where id = sheet.id returning * into sheet;
  end if;
  return jsonb_build_object('conflict', false, 'record', to_jsonb(sheet));
end;
$$;

create or replace function public.vtt_read_live_character(p_room uuid, p_reference text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.vtt_character_room_access(p_room, auth.uid(), p_reference, false);
  return (select to_jsonb(s) from public.character_sheets s where s.reference = p_reference);
end;
$$;

create or replace function public.vtt_save_live_character(p_room uuid, p_reference text, p_revision bigint, p_document jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sheet public.character_sheets%rowtype;
  before_edit jsonb;
  after_edit jsonb;
  saved jsonb;
  event_record jsonb;
  old_hp numeric;
  new_hp numeric;
  old_temp_hp numeric;
  new_temp_hp numeric;
  damage_taken numeric;
  healing numeric;
  field_path text;
begin
  perform 1 from public.vtt_rooms where id = p_room for key share;
  perform public.vtt_character_room_access(p_room, auth.uid(), p_reference, false);
  select * into sheet from public.character_sheets where reference = p_reference for update;
  if not found then raise exception 'Initialize the working character sheet first.'; end if;
  if p_revision = sheet.revision then
    if sheet.creator_sheet then
      perform public.vtt_validate_creator_character(p_document, sheet.raw_json ->> 'id');
      perform public.vtt_character_projection(p_document);
      if p_document -> 'campaign' is distinct from sheet.raw_json -> 'campaign' then
        raise exception 'Change the campaign in the character creator.' using errcode = '22023';
      end if;
      before_edit := sheet.raw_json;
      after_edit := p_document;
      foreach field_path in array array[
        'name', 'hp.current', 'hp.temp', 'hp.maxOverride', 'hp.bonusMax',
        'abilities.scores.str', 'abilities.scores.dex', 'abilities.scores.con',
        'abilities.scores.int', 'abilities.scores.wis', 'abilities.scores.cha',
        'settings.initiative.modifier', 'settings.initiative.addDex', 'settings.initiative.rollMode',
        'settings.rollQuery',
        'settings.abilityModifiers.dex', 'derivedOverrides.initiative', 'combat.initiativeModifier'
      ] loop
        before_edit := before_edit #- string_to_array(field_path, '.');
        after_edit := after_edit #- string_to_array(field_path, '.');
      end loop;
      if before_edit -> 'combat' = '{}'::jsonb then before_edit := before_edit - 'combat'; end if;
      if after_edit -> 'combat' = '{}'::jsonb then after_edit := after_edit - 'combat'; end if;
      if before_edit is distinct from after_edit then
        raise exception 'This character change is available only in the standalone creator.' using errcode = '22023';
      end if;
    else
      perform public.vtt_validate_character(p_reference, p_document);
    end if;
  end if;
  saved := public.vtt_commit_character(sheet, p_revision, p_document);
  if saved ->> 'conflict' = 'false' and p_revision = sheet.revision and p_document is distinct from sheet.raw_json
    and jsonb_typeof(sheet.raw_json #> '{hp,current}') = 'number'
    and jsonb_typeof(p_document #> '{hp,current}') = 'number' then
    old_hp := (sheet.raw_json #>> '{hp,current}')::numeric;
    new_hp := (p_document #>> '{hp,current}')::numeric;
    old_temp_hp := case when jsonb_typeof(sheet.raw_json #> '{hp,temp}') = 'number'
      then (sheet.raw_json #>> '{hp,temp}')::numeric else 0 end;
    new_temp_hp := case when jsonb_typeof(p_document #> '{hp,temp}') = 'number'
      then (p_document #>> '{hp,temp}')::numeric else 0 end;
    damage_taken := greatest(0, old_hp - new_hp) + greatest(0, old_temp_hp - new_temp_hp);
    healing := greatest(0, new_hp - old_hp);
    if damage_taken > 0 then
      event_record := public.vtt_record_chronicles_event(p_room, auth.uid(), sheet.character_name,
        'Damage taken', null, jsonb_build_object('kind', 'character-effect', 'total', damage_taken));
      if event_record is not null then
        update public.vtt_chronicles_events set effect_context = 'damage', amount = damage_taken
        where id = (event_record ->> 'id')::uuid;
      end if;
    end if;
    if healing > 0 then
      event_record := public.vtt_record_chronicles_event(p_room, auth.uid(), sheet.character_name,
        'Healing received', null, jsonb_build_object('kind', 'character-effect', 'total', healing));
      if event_record is not null then
        update public.vtt_chronicles_events set effect_context = 'healing', amount = healing
        where id = (event_record ->> 'id')::uuid;
      end if;
    end if;
  end if;
  return saved;
end;
$$;

-- Only the Netlify function can supply repository provenance or an authenticated actor ID.
create or replace function public.vtt_git_character(p_room uuid, p_actor uuid, p_reference text, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner boolean;
  sheet public.character_sheets%rowtype;
  data jsonb := p_data -> 'document';
  sha text := p_data ->> 'sha';
  hash text := p_data ->> 'hash';
begin
  if p_action not in ('read', 'read-seed', 'seed', 'import', 'record-export') then raise exception 'Invalid repository operation.'; end if;
  if p_action in ('seed', 'import', 'record-export') then perform 1 from public.vtt_rooms where id = p_room for key share; end if;
  owner := public.vtt_character_room_access(p_room, p_actor, p_reference, p_action in ('seed', 'read-seed'));
  if p_action in ('read', 'read-seed') then
    select * into sheet from public.character_sheets where reference = p_reference;
    if found and sheet.creator_sheet then raise exception 'Character sheet access denied.' using errcode = '42501'; end if;
    if found and p_action = 'read-seed' and not public.vtt_character_seed_access(p_room, p_actor, sheet) then
      raise exception 'Character sheet access denied.' using errcode = '42501';
    end if;
    return jsonb_build_object('owner', owner, 'record', case when sheet.id is not null then to_jsonb(sheet) end);
  end if;
  if p_action <> 'seed' and not owner then raise exception 'Only a room DM can synchronize repository JSON.' using errcode = '42501'; end if;
  if sha is null or sha !~ '^[0-9a-f]{40,64}$' or hash is null or hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid repository version.'; end if;

  if p_action = 'seed' then
    perform public.vtt_validate_character(p_reference, data);
    insert into public.character_sheets (reference, campaign_name, character_name, file_path, raw_json, github_sha, synced_hash, created_by)
      values (p_reference, p_data ->> 'campaign', data ->> 'name', p_data ->> 'path', data, sha, hash,
        (select r.owner_id from public.vtt_rooms r where r.id = p_room))
      on conflict (reference) do nothing;
    select * into sheet from public.character_sheets where reference = p_reference;
    if sheet.creator_sheet or not public.vtt_character_seed_access(p_room, p_actor, sheet) then
      raise exception 'Character sheet access denied.' using errcode = '42501';
    end if;
  else
    select * into sheet from public.character_sheets where reference = p_reference for update;
    if not found or sheet.creator_sheet then raise exception 'Initialize the repository character sheet first.'; end if;
    if p_data -> 'syncRevision' is distinct from to_jsonb(sheet.sync_revision)
      or (p_action = 'import' and p_data -> 'revision' is distinct from to_jsonb(sheet.revision)) then
      return jsonb_build_object('conflict', true, 'record', to_jsonb(sheet));
    end if;
    if p_action = 'import' then perform public.vtt_validate_character(p_reference, data);
    else data := sheet.raw_json;
    end if;
    if data is distinct from sheet.raw_json or sha <> sheet.github_sha or hash <> sheet.synced_hash then
      update public.character_sheets set raw_json = data, character_name = data ->> 'name', github_sha = sha, synced_hash = hash,
        revision = revision + (data is distinct from sheet.raw_json)::integer, sync_revision = sync_revision + 1,
        updated_at = case when data is distinct from sheet.raw_json then clock_timestamp() else updated_at end,
        last_synced_at = clock_timestamp() where id = sheet.id returning * into sheet;
    end if;
  end if;
  return jsonb_build_object('conflict', false, 'record', to_jsonb(sheet));
end;
$$;

revoke all on function public.vtt_character_room_access(uuid, uuid, text, boolean), public.vtt_validate_character(text, jsonb),
  public.vtt_validate_character_document(text, jsonb), public.vtt_validate_creator_character(jsonb, text),
  public.vtt_character_projected_modifier(jsonb), public.vtt_character_projection(jsonb),
  public.vtt_commit_character(public.character_sheets, bigint, jsonb),
  public.vtt_character_seed_access(uuid, uuid, public.character_sheets),
  public.vtt_read_live_character(uuid, text), public.vtt_save_live_character(uuid, text, bigint, jsonb),
  public.vtt_git_character(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.vtt_read_live_character(uuid, text), public.vtt_save_live_character(uuid, text, bigint, jsonb) to authenticated;
grant execute on function public.vtt_git_character(uuid, uuid, text, text, jsonb) to service_role;

-- Realtime deletes carry the primary key without a row-visibility check. Use an opaque row ID.
create table if not exists public.vtt_player_names (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 24)
);

create or replace function public.vtt_can_read_player_name(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user = auth.uid() or exists (
    select 1 from public.vtt_members member
    join auth.users guest on guest.id = member.user_id and guest.is_anonymous
    join public.vtt_rooms room on room.id = member.room_id and room.owner_id = auth.uid()
    join public.vtt_members dm on dm.room_id = room.id and dm.user_id = room.owner_id
    where member.user_id = p_user
  );
$$;

alter table public.vtt_player_names enable row level security;
revoke all on public.vtt_player_names from public, anon, authenticated;
grant select on public.vtt_player_names to authenticated;
drop policy if exists vtt_read_player_names on public.vtt_player_names;
create policy vtt_read_player_names on public.vtt_player_names for select to authenticated
  using (public.vtt_can_read_player_name(user_id));

create table if not exists public.vtt_visibility (
  room_id uuid primary key references public.vtt_rooms(id) on delete cascade,
  revision bigint not null,
  settings jsonb not null default '{"fogEnabled":false,"dynamicLightingEnabled":false,"sharedVision":false,"unseenTerrainOpacity":100,"explorationEnabled":false,"exploredTerrainOpacity":55,"solidWallCollision":false}',
  fog jsonb not null default '[]',
  barriers jsonb not null default '[]',
  previous_fog jsonb,
  previous_barriers jsonb,
  can_undo_fog boolean generated always as (previous_fog is not null) stored,
  can_undo_barriers boolean generated always as (previous_barriers is not null) stored
);

alter table public.vtt_visibility alter column settings set default
  '{"fogEnabled":false,"dynamicLightingEnabled":false,"sharedVision":false,"unseenTerrainOpacity":100,"explorationEnabled":false,"exploredTerrainOpacity":55,"solidWallCollision":false}';

alter table public.vtt_visibility
  add column if not exists regions jsonb not null default '[]',
  add column if not exists previous_regions jsonb,
  add column if not exists can_undo_regions boolean generated always as (previous_regions is not null) stored;

create table if not exists public.vtt_token_exploration (
  room_id uuid not null references public.vtt_rooms(id) on delete cascade,
  token_id uuid not null,
  revision bigint not null,
  memory_epoch bigint not null,
  explored jsonb not null default '[]' check (jsonb_typeof(explored) = 'array' and octet_length(explored::text) <= 64000),
  updated_at timestamptz not null default now(),
  primary key (room_id, token_id)
);

create table if not exists public.vtt_invites (
  room_id uuid primary key references public.vtt_rooms(id) on delete cascade,
  code uuid not null default gen_random_uuid()
);

create table if not exists public.vtt_maps (
  path text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  width integer not null check (width between 1 and 16000),
  height integer not null check (height between 1 and 16000),
  created_at timestamptz not null default now()
);
create index if not exists vtt_maps_owner_created_idx on public.vtt_maps (owner_id, created_at desc);
create index if not exists vtt_rooms_map_path_idx on public.vtt_rooms ((map ->> 'path'));

create table if not exists public.vtt_chat_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.vtt_rooms(id) on delete cascade,
  request_id uuid not null,
  display_name text not null check (char_length(display_name) between 1 and 24),
  body text not null check (char_length(body) between 1 and 300),
  roll jsonb,
  unique (room_id, request_id)
);
create index if not exists vtt_chat_messages_room_id_idx on public.vtt_chat_messages (room_id, id desc);
alter table public.vtt_chat_messages add column if not exists created_at timestamptz not null default now();

create table if not exists public.vtt_chronicles (
  room_id uuid primary key references public.vtt_rooms(id) on delete cascade,
  state jsonb not null default '{"tracking":false,"campaign":"","battle":"","accessUserIds":[],"startImage":null,"endImage":null}'
    check (jsonb_typeof(state) = 'object')
);

create table if not exists public.vtt_chronicles_events (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.vtt_rooms(id) on delete cascade,
  battle_id uuid,
  actor_id uuid not null references auth.users(id) on delete cascade,
  actor_name text not null,
  character text,
  round integer not null check (round between 1 and 10000),
  label text not null,
  formula text,
  total jsonb,
  roll jsonb not null check (jsonb_typeof(roll) = 'object'),
  roll_context text check (roll_context is null or roll_context in ('attack', 'spell', 'misc', 'none')),
  effect_context text check (effect_context is null or effect_context in ('damage', 'healing', 'misc', 'none')),
  amount numeric,
  created_at timestamptz not null default now()
);
create index if not exists vtt_chronicles_events_room_created_idx
  on public.vtt_chronicles_events (room_id, created_at, id);
alter table public.vtt_chronicles_events add column if not exists battle_id uuid;

-- Keep only the request keys of recently cleared chat messages for safe retries.
create table if not exists public.vtt_chat_receipts (
  room_id uuid not null references public.vtt_rooms(id) on delete cascade,
  request_id uuid not null,
  expires_at timestamptz not null,
  primary key (room_id, request_id)
);

-- Reservations survive browser or Storage API failures. The ID binds a deletion to one object.
create table if not exists public.vtt_media_deletions (
  path text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  object_id uuid not null
);
create index if not exists vtt_media_deletions_owner_idx on public.vtt_media_deletions (owner_id);

alter table public.vtt_rooms enable row level security;
alter table public.vtt_members enable row level security;
alter table public.vtt_invites enable row level security;
alter table public.vtt_chat_messages enable row level security;
alter table public.vtt_chronicles enable row level security;
alter table public.vtt_chronicles_events enable row level security;
alter table public.vtt_maps enable row level security;
alter table public.vtt_chat_receipts enable row level security;
alter table public.vtt_media_deletions enable row level security;
revoke all on public.vtt_rooms, public.vtt_members, public.vtt_invites, public.vtt_chat_messages, public.vtt_maps,
  public.vtt_chat_receipts, public.vtt_media_deletions, public.vtt_chronicles, public.vtt_chronicles_events
  from public, anon, authenticated;
grant select on public.vtt_rooms, public.vtt_members, public.vtt_chat_messages, public.vtt_maps to authenticated;

alter table public.vtt_visibility enable row level security;
revoke all on public.vtt_visibility from public, anon, authenticated;
grant select (room_id, revision, settings, fog, barriers, regions, can_undo_fog, can_undo_barriers, can_undo_regions)
  on public.vtt_visibility to authenticated;
drop policy if exists vtt_read_visibility on public.vtt_visibility;
create policy vtt_read_visibility on public.vtt_visibility for select to authenticated
  using (exists (
    select 1 from public.vtt_members m
    where m.room_id = vtt_visibility.room_id and m.user_id = (select auth.uid())
  ));

drop policy if exists vtt_read_membership on public.vtt_members;
create policy vtt_read_membership on public.vtt_members for select to authenticated
  using (user_id = (select auth.uid()));

alter table public.vtt_token_exploration enable row level security;
revoke all on public.vtt_token_exploration from public, anon, authenticated;
grant select (room_id, token_id, revision, memory_epoch, explored) on public.vtt_token_exploration to authenticated;
drop policy if exists vtt_read_exploration on public.vtt_token_exploration;
create policy vtt_read_exploration on public.vtt_token_exploration for select to authenticated using (exists (
  select 1 from public.vtt_rooms r
  join public.vtt_members m on m.room_id = r.id and m.user_id = (select auth.uid())
  left join public.vtt_visibility v on v.room_id = r.id
  cross join lateral (values (r.tokens -> vtt_token_exploration.token_id::text)) t(token)
  where r.id = vtt_token_exploration.room_id and t.token is not null
    and (r.owner_id = m.user_id or t.token ->> 'assignedUserId' = m.user_id::text or (
      v.settings -> 'sharedVision' = 'true'::jsonb and v.settings -> 'dynamicLightingEnabled' = 'true'::jsonb
      and v.settings -> 'explorationEnabled' = 'true'::jsonb and t.token -> 'vision' -> 'enabled' = 'true'::jsonb
      and coalesce((t.token -> 'vision' ->> 'rangeFt')::numeric, 0) > 0
    ))
));

-- Private Broadcast authorizes measurements and token previews by room membership.
drop policy if exists vtt_receive_measurements on realtime.messages;
create policy vtt_receive_measurements on realtime.messages for select to authenticated
  using (extension = 'broadcast' and exists (
    select 1 from public.vtt_members m where m.user_id = (select auth.uid())
      and 'vtt-measurements:' || m.room_id::text = (select realtime.topic())
  ));
drop policy if exists vtt_send_measurements on realtime.messages;
create policy vtt_send_measurements on realtime.messages for insert to authenticated
  with check (extension = 'broadcast' and exists (
    select 1 from public.vtt_members m where m.user_id = (select auth.uid())
      and 'vtt-measurements:' || m.room_id::text = (select realtime.topic())
  ));

drop policy if exists vtt_read_room on public.vtt_rooms;
create policy vtt_read_room on public.vtt_rooms for select to authenticated
  using (exists (select 1 from public.vtt_members where room_id = vtt_rooms.id and user_id = (select auth.uid())));

drop policy if exists vtt_read_chat on public.vtt_chat_messages;
create policy vtt_read_chat on public.vtt_chat_messages for select to authenticated
  using (exists (
    select 1 from public.vtt_members where room_id = vtt_chat_messages.room_id and user_id = (select auth.uid())
  ));

drop policy if exists vtt_read_map_library on public.vtt_maps;
create policy vtt_read_map_library on public.vtt_maps for select to authenticated
  using (owner_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vtt-media', 'vtt-media', false, 50000000, array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'])
on conflict (id) do update set
  public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace view public.vtt_media_references as
  select path, 'saved map'::text as kind, null::uuid as room_id from public.vtt_maps
  union all
  select map ->> 'path', 'room map', id from public.vtt_rooms where map ->> 'path' is not null
  union all
  select placement ->> 'path', 'attached map', r.id
  from public.vtt_rooms r cross join lateral jsonb_array_elements(r.attachments) placement
  union all
  select token.value ->> 'imagePath', 'portrait', room.id
  from public.vtt_rooms room cross join lateral jsonb_each(room.tokens) token
  where token.value ->> 'imagePath' is not null
  union all
  select state.value, 'chronicles image', chronicles.room_id
  from public.vtt_chronicles chronicles
  cross join lateral jsonb_each_text(chronicles.state) state
  where state.key in ('startImage', 'endImage') and state.value not in ('', 'null');

create or replace view public.vtt_media_objects as
  select id, name as path, owner_id, created_at,
    case when metadata ->> 'size' ~ '^[0-9]{1,18}$' then (metadata ->> 'size')::bigint else 0 end as bytes,
    coalesce(nullif(metadata ->> 'mimetype', ''), case lower(substring(name from '[^.]+$'))
      when 'mp4' then 'video/mp4'
      when 'webm' then 'video/webm'
      when 'png' then 'image/png'
      when 'jpg' then 'image/jpeg'
      when 'webp' then 'image/webp'
      when 'gif' then 'image/gif'
    end) as mime_type
  from storage.objects where bucket_id = 'vtt-media';

revoke all on public.vtt_media_references, public.vtt_media_objects from public, anon, authenticated;

-- Serialize media reference changes and reservations. Storage I/O happens after the transaction.
create or replace function public.vtt_lock_media()
returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(485842057, 1);
$$;

create or replace function public.vtt_can_upload_media(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.vtt_rooms where id::text = split_part(p_path, '/', 1) and owner_id = auth.uid()
  ) and not exists (select 1 from public.vtt_media_deletions where path = p_path);
$$;

create or replace function public.vtt_media_is_unversioned()
returns boolean language sql stable set search_path = '' as $$
  -- Older Storage installations lack the optional versioning column.
  select exists (select 1 from storage.buckets b where b.id = 'vtt-media'
    and coalesce(to_jsonb(b) ->> 'versioning_status', 'DISABLED') = 'DISABLED');
$$;

create or replace function public.vtt_can_delete_media(p_path text, p_object uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.vtt_media_deletions
    where path = p_path and object_id = p_object and owner_id = auth.uid()
  ) and not exists (select 1 from public.vtt_media_references where path = p_path)
    and public.vtt_media_is_unversioned();
$$;

drop policy if exists vtt_read_media on storage.objects;
create policy vtt_read_media on storage.objects for select to authenticated
  using (
    bucket_id = 'vtt-media' and (
      owner_id = (select auth.uid()::text) or exists (
        select 1 from public.vtt_members
        where room_id::text = split_part(storage.objects.name, '/', 1) and user_id = (select auth.uid())
      )
      or exists (
        select 1 from public.vtt_maps where path = storage.objects.name and owner_id = (select auth.uid())
      )
      or exists (
        select 1 from public.vtt_rooms r where r.map ->> 'path' = storage.objects.name
          or r.attachments @> jsonb_build_array(jsonb_build_object('path', storage.objects.name))
      )
    )
  );

drop policy if exists vtt_upload_media on storage.objects;
create policy vtt_upload_media on storage.objects for insert to authenticated
  with check (bucket_id = 'vtt-media' and owner_id = (select auth.uid()::text) and public.vtt_can_upload_media(name));

drop policy if exists vtt_delete_media on storage.objects;
create policy vtt_delete_media on storage.objects for delete to authenticated
  using (bucket_id = 'vtt-media');
-- Keep this bucket protected even if a project has another permissive Storage delete policy.
drop policy if exists vtt_delete_media_guard on storage.objects;
create policy vtt_delete_media_guard on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'vtt-media' or (
    owner_id = (select auth.uid()::text) and public.vtt_can_delete_media(name, id)
  ));

create or replace function public.vtt_create_room()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  room uuid;
begin
  if caller is null then raise exception 'Sign in to create a room.'; end if;
  insert into public.vtt_rooms (owner_id) values (caller) returning id into room;
  insert into public.vtt_members values (room, caller);
  insert into public.vtt_invites (room_id) values (room);
  return room;
end;
$$;

create or replace function public.vtt_get_invite(p_room uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select i.code from public.vtt_invites i
  join public.vtt_rooms r on r.id = i.room_id
  where i.room_id = p_room and r.owner_id = auth.uid();
$$;

create or replace function public.vtt_join_room(p_room uuid, p_invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if caller is null or not exists (
    select 1 from public.vtt_invites where room_id = p_room and code = p_invite
  ) then
    raise exception 'Invalid room invite.';
  end if;
  insert into public.vtt_members values (p_room, caller) on conflict do nothing;
end;
$$;

create or replace function public.vtt_integer(data jsonb, field text, low integer, high integer)
returns integer language plpgsql immutable set search_path = '' as $$
declare result integer;
begin
  if jsonb_typeof(data -> field) is distinct from 'number' or (data ->> field) !~ '^-?[0-9]{1,6}$' then
    raise exception 'Invalid %.', field;
  end if;
  result := (data ->> field)::integer;
  if result < low or result > high then raise exception 'Invalid %.', field; end if;
  return result;
end;
$$;

create or replace function public.vtt_origin(size integer, offset_px integer)
returns integer language sql immutable set search_path = '' as $$
  select ((offset_px % size) + size) % size;
$$;

create or replace function public.vtt_cell(extent integer, size integer, origin integer, pixel numeric)
returns integer language sql immutable set search_path = '' as $$
  select greatest(floor(-origin::numeric / size),
    least(ceil((extent - origin)::numeric / size) - 1, floor((pixel - origin) / size)))::integer;
$$;

create or replace function public.vtt_center(extent integer, size integer, origin integer, cell integer)
returns numeric language sql immutable set search_path = '' as $$
  select (greatest(0, origin + cell * size) + least(extent, origin + (cell + 1) * size)) / 2.0;
$$;

create or replace function public.vtt_board_bounds(base_map jsonb, attachments jsonb)
returns table (left_px integer, top_px integer, right_px integer, bottom_px integer)
language sql immutable set search_path = '' as $$
  select min(x), min(y),
    max(x + greatest(1, round((map_data ->> 'width')::numeric * scale / 100)::integer)),
    max(y + greatest(1, round((map_data ->> 'height')::numeric * scale / 100)::integer))
  from (
    select 0 as x, 0 as y, base_map as map_data, coalesce((base_map ->> 'scale')::numeric, 100) as scale
    where base_map is not null
    union all
    select (placement ->> 'x')::integer, (placement ->> 'y')::integer,
           placement, coalesce((placement ->> 'scale')::numeric, 100)
    from jsonb_array_elements(attachments) placement
  ) maps;
$$;

-- Keep legacy partial map cells. Cells outside the map use the same global lattice.
create or replace function public.vtt_global_center(lo integer, hi integer, size integer, origin integer, cell integer)
returns numeric language sql immutable set search_path = '' as $$
  select case when origin + cell * size < hi and origin + (cell + 1) * size > lo then
    lo + public.vtt_center(hi - lo, size, origin - lo, cell)
  else (greatest(-128000, origin + cell * size) + least(128000, origin + (cell + 1) * size)) / 2.0 end;
$$;

create or replace function public.vtt_token_center(token jsonb, grid jsonb, bounds integer[])
returns numeric[] language sql immutable set search_path = '' as $$
  select array[
    coalesce((token -> 'anchor' ->> 'x')::numeric, public.vtt_global_center(bounds[1], bounds[3], size,
      public.vtt_origin(size, (grid ->> 'x')::integer), (token ->> 'column')::integer)),
    coalesce((token -> 'anchor' ->> 'y')::numeric, public.vtt_global_center(bounds[2], bounds[4], size,
      public.vtt_origin(size, (grid ->> 'y')::integer), (token ->> 'row')::integer))
  ] from (select (grid ->> 'size')::integer as size) dimensions;
$$;

create or replace function public.vtt_movement_bounds(bounds integer[], grid jsonb)
returns integer[] language sql immutable set search_path = '' as $$
  select case when grid -> 'offMapEnabled' is distinct from 'true'::jsonb then bounds else array[
    greatest(-128000, ox + (floor((bounds[1] - ox)::numeric / size)::integer - cells) * size),
    greatest(-128000, oy + (floor((bounds[2] - oy)::numeric / size)::integer - cells) * size),
    least(128000, ox + (ceil((bounds[3] - ox)::numeric / size)::integer + cells) * size),
    least(128000, oy + (ceil((bounds[4] - oy)::numeric / size)::integer + cells) * size)
  ] end
  from (select (grid ->> 'size')::integer as size, coalesce((grid ->> 'offMapCells')::integer, 100) as cells) dimensions
  cross join lateral (select public.vtt_origin(size, (grid ->> 'x')::integer) as ox,
    public.vtt_origin(size, (grid ->> 'y')::integer) as oy) origin;
$$;

create or replace function public.vtt_fit_tokens(
  token_data jsonb, grid_data jsonb, base_map jsonb, attachments jsonb,
  previous_map jsonb, previous_attachments jsonb
)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  bounds record;
  previous_bounds record;
  grid_size integer := (grid_data ->> 'size')::integer;
  grid_x integer := public.vtt_origin(grid_size, (grid_data ->> 'x')::integer);
  grid_y integer := public.vtt_origin(grid_size, (grid_data ->> 'y')::integer);
  origin_x integer;
  origin_y integer;
  width_px integer;
  height_px integer;
  id_key text;
  token jsonb;
  col integer;
  row_no integer;
  next_col integer;
  next_row integer;
  anchor_x numeric;
  anchor_y numeric;
  center numeric[];
  keep_position boolean;
  map_bounds integer[];
  old_bounds integer[];
begin
  select * into bounds from public.vtt_board_bounds(base_map, attachments);
  select * into previous_bounds from public.vtt_board_bounds(previous_map, previous_attachments);
  if bounds is not distinct from previous_bounds then return token_data; end if;
  map_bounds := array[bounds.left_px, bounds.top_px, bounds.right_px, bounds.bottom_px];
  old_bounds := array[previous_bounds.left_px, previous_bounds.top_px, previous_bounds.right_px, previous_bounds.bottom_px];
  width_px := bounds.right_px - bounds.left_px;
  height_px := bounds.bottom_px - bounds.top_px;
  origin_x := grid_x - bounds.left_px;
  origin_y := grid_y - bounds.top_px;
  for id_key, token in select key, value from jsonb_each(token_data) loop
    col := (token ->> 'column')::integer;
    row_no := (token ->> 'row')::integer;
    center := public.vtt_token_center(token, grid_data, old_bounds);
    anchor_x := center[1];
    anchor_y := center[2];
    keep_position := grid_data -> 'offMapEnabled' is not distinct from 'true'::jsonb
      or (previous_bounds.left_px is null and token ? 'anchor')
      or (previous_bounds.left_px is not null and (anchor_x not between old_bounds[1] and old_bounds[3]
        or anchor_y not between old_bounds[2] and old_bounds[4]));
    if keep_position then
      next_col := floor((anchor_x - grid_x) / grid_size)::integer;
      next_row := floor((anchor_y - grid_y) / grid_size)::integer;
      token := token || jsonb_build_object('column', next_col, 'row', next_row);
      if bounds.left_px is null or center is distinct from public.vtt_token_center(token - 'anchor', grid_data, map_bounds) then
        token := token || jsonb_build_object('anchor', jsonb_build_object('x', anchor_x, 'y', anchor_y));
      else
        token := token - 'anchor';
      end if;
      token_data := jsonb_set(token_data, array[id_key], token);
      continue;
    end if;
    if bounds.left_px is null then continue; end if;
    next_col := public.vtt_cell(width_px, grid_size, origin_x, origin_x + col * grid_size);
    next_row := public.vtt_cell(height_px, grid_size, origin_y, origin_y + row_no * grid_size);
    token := (token - 'anchor') || jsonb_build_object('column', next_col, 'row', next_row);
    -- A previously clipped cell can become an interior cell. Preserve its token's visible position.
    if previous_bounds.left_px is not null and next_col = col and next_row = row_no
      and anchor_x > bounds.left_px and anchor_x < bounds.right_px
      and anchor_y > bounds.top_px and anchor_y < bounds.bottom_px
      and (anchor_x <> bounds.left_px + public.vtt_center(width_px, grid_size, origin_x, col)
        or anchor_y <> bounds.top_px + public.vtt_center(height_px, grid_size, origin_y, row_no)) then
      token := token || jsonb_build_object('anchor', jsonb_build_object('x', anchor_x, 'y', anchor_y));
    end if;
    token_data := jsonb_set(token_data, array[id_key], token);
  end loop;
  return token_data;
end;
$$;

create or replace function public.vtt_asset_exists(room_id uuid, path text)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(path ~ ('^' || room_id::text || '/[0-9a-f-]{36}\.(png|jpg|webp|gif|mp4|webm)$'), false)
    and exists (select 1 from storage.objects
      where bucket_id = 'vtt-media' and name = $2 and owner_id = auth.uid()::text)
    and not exists (select 1 from public.vtt_media_deletions d where d.path = $2);
$$;

-- Previous versions only kept metadata for each room's currently selected map.
insert into public.vtt_maps (path, owner_id, name, width, height)
select r.map ->> 'path', r.owner_id, coalesce(nullif(left(r.map ->> 'name', 120), ''), 'Saved map'),
  (r.map ->> 'width')::integer, (r.map ->> 'height')::integer
from public.vtt_rooms r
where r.map is not null
  and exists (select 1 from storage.objects where bucket_id = 'vtt-media' and name = r.map ->> 'path')
on conflict (path) do nothing;

-- Canonical solid geometry ignores IDs, endpoint ordering, and vision direction.
create or replace function public.vtt_collision_walls(barriers jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(distinct segment order by segment), '[]'::jsonb) from (
    select jsonb_build_array(least(wall -> 'start', wall -> 'end'), greatest(wall -> 'start', wall -> 'end')) as segment
    from jsonb_array_elements(barriers) as walls(wall)
    where wall -> 'enabled' is distinct from 'false'::jsonb and coalesce(wall ->> 'type', 'solid') = 'solid'
  ) solid;
$$;

create or replace function public.vtt_collision_segment_clear(
  previous double precision[], current_point double precision[], wall double precision[], radius double precision
)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  length_px double precision := wall[5];
  px double precision := previous[1] - wall[1];
  py double precision := previous[2] - wall[2];
  dx double precision := current_point[1] - previous[1];
  dy double precision := current_point[2] - previous[2];
  speed double precision := sqrt(dx * dx + dy * dy);
  x double precision := (wall[3] * px + wall[4] * py) / length_px;
  y double precision := (wall[3] * py - wall[4] * px) / length_px;
  vx double precision := (wall[3] * dx + wall[4] * dy) / length_px;
  vy double precision := (wall[3] * dy - wall[4] * dx) / length_px;
  squared_radius double precision := radius * radius;
  start_offset double precision := x - greatest(0, least(x, length_px));
  end_offset double precision := x + vx - greatest(0, least(x + vx, length_px));
  start_squared double precision := start_offset * start_offset + y * y;
  end_squared double precision := end_offset * end_offset + (y + vy) * (y + vy);
  t double precision;
  endpoint double precision;
  along double precision;
  across double precision;
  depth double precision;
begin
  if speed = 0 then return true; end if;
  if start_squared < squared_radius then
    -- The squared distance to a segment is convex. Require outward motion and improvement.
    return start_offset * vx + y * vy >= -1e-9 * speed and end_squared > start_squared + 1e-12;
  end if;
  if end_squared < squared_radius then return false; end if;
  -- Test entry through the side strip and the two endpoint disks.
  if vy <> 0 then
    t := ((case when vy < 0 then radius else -radius end) - y) / vy;
    if t >= 0 and t < 1 and x + vx * t between 0 and length_px then return false; end if;
  end if;
  foreach endpoint in array array[0::double precision, length_px] loop
    along := -((x - endpoint) * vx + y * vy) / speed;
    across := ((x - endpoint) * vy - y * vx) / speed;
    depth := squared_radius - across * across;
    if depth > 0 then
      t := (along - sqrt(depth)) / speed;
      if t >= 0 and t < 1 then return false; end if;
    end if;
  end loop;
  return true;
end;
$$;

create or replace function public.vtt_validate_move_path(
  path jsonb, barriers jsonb, start_center double precision[], end_center double precision[],
  bounds integer[], token_radius double precision
)
returns void language plpgsql immutable set search_path = '' as $$
declare
  vertex jsonb;
  previous double precision[];
  current_point double precision[];
  x numeric;
  y numeric;
  point_count integer;
  point_index integer := 0;
  segment jsonb;
  walls double precision[][] := '{}';
  wall double precision[];
  ax double precision;
  ay double precision;
  end_x double precision;
  end_y double precision;
  dx double precision;
  dy double precision;
  left_px double precision;
  right_px double precision;
  top_px double precision;
  bottom_px double precision;
  radius constant double precision := token_radius - 0.00001;
begin
  if jsonb_typeof(path) is distinct from 'array' or octet_length(path::text) > 16000 then
    raise exception 'Invalid token movement path.';
  end if;
  point_count := jsonb_array_length(path);
  if point_count not between 2 and 128 then raise exception 'Invalid token movement path length.'; end if;

  for segment in select value from jsonb_array_elements(public.vtt_collision_walls(barriers)) loop
    ax := (segment -> 0 ->> 'x')::double precision;
    ay := (segment -> 0 ->> 'y')::double precision;
    end_x := (segment -> 1 ->> 'x')::double precision;
    end_y := (segment -> 1 ->> 'y')::double precision;
    dx := end_x - ax;
    dy := end_y - ay;
    if dx = 0 and dy = 0 then continue; end if;
    walls := walls || array[array[ax, ay, dx, dy, sqrt(dx * dx + dy * dy),
      least(ax, end_x), greatest(ax, end_x), least(ay, end_y), greatest(ay, end_y)]];
  end loop;

  for vertex in select value from jsonb_array_elements(path) loop
    point_index := point_index + 1;
    if jsonb_typeof(vertex) is distinct from 'object' or vertex - 'x' - 'y' <> '{}'::jsonb
      or jsonb_typeof(vertex -> 'x') is distinct from 'number' or jsonb_typeof(vertex -> 'y') is distinct from 'number' then
      raise exception 'Invalid token movement point.';
    end if;
    x := (vertex ->> 'x')::numeric;
    y := (vertex ->> 'y')::numeric;
    if x not between -128000 and 128000 or y not between -128000 and 128000
      or (previous is not null and (x not between least(bounds[1], previous[1]) and greatest(bounds[3], previous[1])
        or y not between least(bounds[2], previous[2]) and greatest(bounds[4], previous[2]))) then
      raise exception 'Token movement must stay inside the permitted battlefield or move back toward it.';
    end if;
    current_point := array[x::double precision, y::double precision];
    if point_index = 1 and current_point is distinct from start_center then
      raise exception 'The movement path must start at the saved token position.';
    end if;
    if point_index = point_count and current_point is distinct from end_center then
      raise exception 'The movement path must end at the requested grid position.';
    end if;
    if previous is not null and current_point <> previous and cardinality(walls) > 0 then
      left_px := least(previous[1], current_point[1]) - token_radius;
      right_px := greatest(previous[1], current_point[1]) + token_radius;
      top_px := least(previous[2], current_point[2]) - token_radius;
      bottom_px := greatest(previous[2], current_point[2]) + token_radius;
      foreach wall slice 1 in array walls loop
        if left_px > wall[7] or right_px < wall[6] or top_px > wall[9] or bottom_px < wall[8] then continue; end if;
        if not public.vtt_collision_segment_clear(previous, current_point, wall, radius) then
          raise exception 'A solid wall blocks this move.';
        end if;
      end loop;
    end if;
    previous := current_point;
  end loop;
end;
$$;

create or replace function public.vtt_read_room_sheets(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  board public.vtt_rooms%rowtype;
  sheets jsonb;
begin
  select r.* into board from public.vtt_rooms r where r.id = p_room and exists (
    select 1 from public.vtt_members m where m.room_id = r.id and m.user_id = caller
  );
  if not found then raise exception 'Join the room before opening character sheets.'; end if;
  select coalesce(jsonb_agg(
    jsonb_build_object('id', s.id) ||
    case when sheet.creator_sheet then jsonb_build_object(
      'creator', true, 'rowId', sheet.id, 'documentId', sheet.raw_json ->> 'id',
      'name', sheet.character_name, 'campaignName', sheet.campaign_name,
      'allowDmAssignment', sheet.allow_dm_assignment)
    else '{}'::jsonb end ||
    case when board.owner_id = caller then jsonb_build_object('assignedUserIds', s.assigned_users,
      'ownerMemberId', case when sheet.creator_sheet and exists (
        select 1 from public.vtt_members m where m.room_id = p_room and m.user_id = sheet.created_by
      ) then sheet.created_by end)
    else '{}'::jsonb end order by s.id), '[]') into sheets
  from public.vtt_room_sheets s left join public.character_sheets sheet on sheet.reference = s.id
  where s.room_id = p_room and (board.owner_id = caller or caller = any(s.assigned_users) or
    (sheet.creator_sheet and sheet.created_by = caller));
  return jsonb_build_object('revision', board.character_revision, 'sheets', sheets);
end;
$$;

-- Discovery is eligibility to establish an association. Document reads still require room access.
create or replace function public.vtt_creator_can_import(sheet public.character_sheets, p_room uuid, p_actor uuid)
returns boolean language sql stable set search_path = '' as $$
  select sheet.creator_sheet and sheet.created_by is not null and (
    sheet.created_by = p_actor or (
      not exists (select 1 from public.vtt_creator_room_exclusions x where x.room_id = p_room and x.character_id = sheet.id)
      and (sheet.sharing_scope = 'public' or (sheet.sharing_scope = 'room_members' and exists (
        select 1 from public.vtt_members m where m.room_id = p_room and m.user_id = sheet.created_by
      )))
    )
  );
$$;

create or replace function public.vtt_creator_library_entry(
  sheet public.character_sheets, p_actor uuid, p_room uuid, p_associated boolean
)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  return jsonb_build_object(
    'id', sheet.reference, 'rowId', sheet.id, 'revision', sheet.revision,
    'name', sheet.character_name, 'campaignName', sheet.campaign_name, 'creator', true,
    'ownerName', coalesce(public.vtt_player_identity(sheet.created_by) ->> 'name', 'Former member'),
    'source', case
      when sheet.created_by = p_actor then 'mine'
      when sheet.sharing_scope = 'room_members' and exists (
        select 1 from public.vtt_members m where m.room_id = p_room and m.user_id = sheet.created_by
      ) then 'room_members'
      when sheet.sharing_scope = 'public' then 'public'
      else 'room'
    end,
    'associated', p_associated,
    'initiativeReady', public.vtt_character_projected_modifier(sheet.raw_json) is not null
  );
end;
$$;

create or replace function public.vtt_list_shareable_sheets(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if not exists (
    select 1 from public.vtt_rooms r join public.vtt_members m on m.room_id = r.id
    where r.id = p_room and r.owner_id = actor and m.user_id = actor
  ) then raise exception 'Only the DM can list characters to share.' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(public.vtt_creator_library_entry(sheet, actor, p_room, s.id is not null)
      order by sheet.campaign_name, sheet.character_name, sheet.reference), '[]')
    from public.character_sheets sheet
    left join public.vtt_room_sheets s on s.room_id = p_room and s.id = sheet.reference
    where sheet.creator_sheet and (s.id is not null or public.vtt_creator_can_import(sheet, p_room, actor))
  );
end;
$$;

create or replace function public.vtt_list_my_room_sheets(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if not exists (select 1 from public.vtt_members where room_id = p_room and user_id = actor) then
    raise exception 'Join this room before sharing characters.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(public.vtt_creator_library_entry(sheet, actor, p_room, s.id is not null)
      order by sheet.campaign_name, sheet.character_name, sheet.reference), '[]')
    from public.character_sheets sheet
    left join public.vtt_room_sheets s on s.room_id = p_room and s.id = sheet.reference
    where sheet.creator_sheet and sheet.created_by = actor
  );
end;
$$;

-- Callers authorize the actor and lock the room before inserting or removing an association.
create or replace function public.vtt_insert_room_sheet(
  board public.vtt_rooms, p_reference text, p_assigned uuid[]
)
returns jsonb language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.vtt_room_sheets where room_id = board.id) >= 64 then
    raise exception 'A room can import up to 64 character sheets.';
  end if;
  insert into public.vtt_room_sheets (room_id, id, assigned_users) values (board.id, p_reference, p_assigned);
  update public.vtt_rooms set revision = revision + 1, character_revision = character_revision + 1,
    last_activity_at = clock_timestamp() where id = board.id returning * into board;
  return to_jsonb(board);
end;
$$;

create or replace function public.vtt_remove_room_sheet(board public.vtt_rooms, p_reference text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  delete from public.vtt_room_sheets where room_id = board.id and id = p_reference;
  if not found then return to_jsonb(board); end if;
  update public.vtt_rooms set revision = revision + 1, character_revision = character_revision + 1,
    tokens = (select coalesce(jsonb_object_agg(key, case when value ->> 'characterSheetId' = p_reference
      then value - 'characterSheetId' else value end), '{}') from jsonb_each(board.tokens)),
    last_activity_at = clock_timestamp() where id = board.id returning * into board;
  return to_jsonb(board);
end;
$$;

create or replace function public.vtt_check_creator_import(
  sheet public.character_sheets, p_revision jsonb
)
returns void language plpgsql set search_path = '' as $$
begin
  if p_revision is distinct from to_jsonb(sheet.revision) then
    raise exception 'The character changed. Reload the library and try again.' using errcode = 'PT409';
  end if;
  perform public.vtt_validate_creator_character(sheet.raw_json, sheet.raw_json ->> 'id');
  perform public.vtt_character_projection(sheet.raw_json);
end;
$$;

create or replace function public.vtt_share_creator_in_room(
  p_room uuid, p_reference text, p_sheet_revision bigint, p_character_revision bigint
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  board public.vtt_rooms%rowtype;
  sheet public.character_sheets%rowtype;
begin
  select * into board from public.vtt_rooms where id = p_room for update;
  if not found or not exists (select 1 from public.vtt_members where room_id = p_room and user_id = actor) then
    raise exception 'Join this room before sharing characters.' using errcode = '42501';
  end if;
  select * into sheet from public.character_sheets
    where reference = p_reference and creator_sheet and created_by = actor for update;
  if not found then raise exception 'Only the owner can share this character.' using errcode = '42501'; end if;
  if exists (select 1 from public.vtt_room_sheets where room_id = p_room and id = p_reference) then
    return to_jsonb(board);
  end if;
  if p_character_revision is distinct from board.character_revision then
    raise exception 'Room character sheets changed. Reload the room choices and try again.' using errcode = 'PT409';
  end if;
  perform public.vtt_check_creator_import(sheet, to_jsonb(p_sheet_revision));
  delete from public.vtt_creator_room_exclusions where room_id = p_room and character_id = sheet.id;
  return public.vtt_insert_room_sheet(board, p_reference, array[actor]);
end;
$$;

create or replace function public.vtt_creator_sharing(p_sheet_id text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  sheet public.character_sheets%rowtype;
begin
  select * into sheet from public.character_sheets
    where reference = public.vtt_creator_sheet_reference(p_sheet_id, actor) and creator_sheet and created_by = actor;
  if not found then raise exception 'Only the owner can manage sharing for this character.' using errcode = '42501'; end if;
  return jsonb_build_object('reference', sheet.reference, 'revision', sheet.revision, 'scope', sheet.sharing_scope,
    'allowDmAssignment', sheet.allow_dm_assignment, 'rooms', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'characterRevision', r.character_revision, 'associated', s.id is not null,
        'canShare', m.user_id is not null,
        'label', case when m.user_id is not null then nullif(r.map ->> 'name', '') end
      ) order by r.last_activity_at desc nulls last, r.id), '[]')
      from public.vtt_rooms r
      left join public.vtt_members m on m.room_id = r.id and m.user_id = actor
      left join public.vtt_room_sheets s on s.room_id = r.id and s.id = sheet.reference
      where m.user_id is not null or s.id is not null
    ));
end;
$$;

create or replace function public.vtt_set_creator_sharing(
  p_sheet_id text, p_scope text, p_allow_dm_assignment boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  ref text := public.vtt_creator_sheet_reference(p_sheet_id, actor);
  sheet public.character_sheets%rowtype;
  room_id_to_lock uuid;
  locked_rooms uuid[] := '{}';
begin
  if p_scope is null or p_scope not in ('private', 'room_members', 'public') or p_allow_dm_assignment is null then
    raise exception 'Choose a sharing scope and assignment preference.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.character_sheets where reference = ref and creator_sheet and created_by = actor) then
    raise exception 'Only the owner can change character sharing.' using errcode = '42501';
  end if;
  -- Keep the room-to-sheet lock order used by imports, edits and initiative. If a new association
  -- appeared while locking the rooms, retry rather than taking another room lock out of order.
  for room_id_to_lock in
    select r.id from public.vtt_rooms r join public.vtt_room_sheets s on s.room_id = r.id
    where s.id = ref order by r.id for update of r
  loop
    locked_rooms := array_append(locked_rooms, room_id_to_lock);
  end loop;
  select * into sheet from public.character_sheets
    where reference = ref and creator_sheet and created_by = actor for update;
  if not found then raise exception 'This character is no longer available.' using errcode = '42501'; end if;
  if p_scope <> 'private' then perform public.vtt_character_projection(sheet.raw_json); end if;
  if p_allow_dm_assignment is distinct from sheet.allow_dm_assignment then
    if exists (select 1 from public.vtt_room_sheets where id = ref and not (room_id = any(locked_rooms))) then
      raise exception 'Room sharing changed. Review the rooms and try again.' using errcode = 'PT409';
    end if;
    if not p_allow_dm_assignment then
      update public.vtt_room_sheets s set assigned_users = array(
        select m.user_id from public.vtt_members m where m.room_id = s.room_id and m.user_id = actor
      ) where s.id = ref;
    end if;
    update public.vtt_rooms r set revision = revision + 1, character_revision = character_revision + 1
    where r.id = any(locked_rooms) and exists (
      select 1 from public.vtt_room_sheets s where s.room_id = r.id and s.id = ref
    );
  end if;
  update public.character_sheets set sharing_scope = p_scope, allow_dm_assignment = p_allow_dm_assignment
    where id = sheet.id and (sharing_scope, allow_dm_assignment) is distinct from (p_scope, p_allow_dm_assignment);
  return public.vtt_creator_sharing(p_sheet_id);
end;
$$;

create or replace function public.vtt_revoke_creator_room(p_sheet_id text, p_room uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  board public.vtt_rooms%rowtype;
  sheet public.character_sheets%rowtype;
begin
  select * into board from public.vtt_rooms where id = p_room for update;
  select * into sheet from public.character_sheets
    where reference = public.vtt_creator_sheet_reference(p_sheet_id, actor) and creator_sheet and created_by = actor for update;
  if not found then raise exception 'Only the owner can revoke character sharing.' using errcode = '42501'; end if;
  if board.id is null or not exists (select 1 from public.vtt_room_sheets where room_id = p_room and id = sheet.reference) then
    return false;
  end if;
  insert into public.vtt_creator_room_exclusions (character_id, room_id) values (sheet.id, p_room) on conflict do nothing;
  perform public.vtt_remove_room_sheet(board, sheet.reference);
  return true;
end;
$$;

-- Called by the board RPC after it authenticates the owner and locks the room.
create or replace function public.vtt_apply_room_sheet(board public.vtt_rooms, action text, data jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  sheet_id text := data ->> 'sheetId';
  token_id text := data ->> 'id';
  token jsonb;
  next_tokens jsonb := board.tokens;
  requested_user jsonb;
  assigned uuid[] := '{}';
  token_player uuid;
  sheets_changed boolean := false;
  live_sheet public.character_sheets%rowtype;
  owner_member uuid;
begin
  if not exists (select 1 from public.vtt_members where room_id = board.id and user_id = board.owner_id) then
    raise exception 'Join this room before managing character sheets.' using errcode = '42501';
  end if;
  if octet_length(data::text) > 16000 then raise exception 'Invalid character sheet update.'; end if;
  if data -> 'characterRevision' is distinct from to_jsonb(board.character_revision) then
    raise exception 'Room character sheets changed. Try again with the current list.';
  end if;
  if (action <> 'sheet_link' or data -> 'sheetId' is distinct from 'null'::jsonb) and (
    jsonb_typeof(data -> 'sheetId') is distinct from 'string' or sheet_id !~ '^[a-z0-9][a-z0-9-]{0,47}/[a-z0-9][a-z0-9-]{0,47}$'
  ) then raise exception 'Invalid character sheet reference.'; end if;

  if action = 'sheet_import' then
    if exists (select 1 from public.vtt_room_sheets where room_id = board.id and id = sheet_id) then return to_jsonb(board); end if;
    select * into live_sheet from public.character_sheets where reference = sheet_id for update;
    if not found then raise exception 'This character is unavailable to this room.' using errcode = '42501'; end if;
    if live_sheet.creator_sheet then
      if not public.vtt_creator_can_import(live_sheet, board.id, board.owner_id) then
        raise exception 'This character is unavailable to this room.' using errcode = '42501';
      end if;
      perform public.vtt_check_creator_import(live_sheet, data -> 'sheetRevision');
      select user_id into owner_member from public.vtt_members where room_id = board.id and user_id = live_sheet.created_by;
      if found then assigned := array[owner_member]; end if;
    elsif not public.vtt_character_seed_access(board.id, board.owner_id, live_sheet) then
      raise exception 'The DM does not have permission to share this working character with a new room.';
    end if;
    return public.vtt_insert_room_sheet(board, sheet_id, assigned);
  elsif action = 'sheet_remove' then
    return public.vtt_remove_room_sheet(board, sheet_id);
  else
    if sheet_id is not null and not exists (select 1 from public.vtt_room_sheets where room_id = board.id and id = sheet_id) then
      raise exception 'Import that character sheet into this room first.';
    end if;
    if action = 'sheet_assign' then
      select * into live_sheet from public.character_sheets where reference = sheet_id;
      if live_sheet.creator_sheet and not live_sheet.allow_dm_assignment then
        raise exception 'The character owner has disabled DM assignments.' using errcode = '42501';
      end if;
      if jsonb_typeof(data -> 'assignedUserIds') is distinct from 'array' then raise exception 'Choose room members for this sheet.'; end if;
      if jsonb_array_length(data -> 'assignedUserIds') > 200 then raise exception 'Choose up to 200 room members per sheet.'; end if;
      for requested_user in select value from jsonb_array_elements(data -> 'assignedUserIds') loop
        if jsonb_typeof(requested_user) is distinct from 'string' or
          requested_user #>> '{}' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
          raise exception 'Choose valid room members for this sheet.';
        end if;
        assigned := array_append(assigned, (requested_user #>> '{}')::uuid);
      end loop;
      if exists (select 1 from unnest(assigned) as users(user_id) where not exists (
        select 1 from public.vtt_members m where m.room_id = board.id and m.user_id = users.user_id
      )) then raise exception 'A selected player is no longer in this room.'; end if;
      if live_sheet.creator_sheet then
        select user_id into owner_member from public.vtt_members where room_id = board.id and user_id = live_sheet.created_by;
        if found then assigned := assigned || owner_member; end if;
      end if;
      select coalesce(array_agg(distinct user_id order by user_id), '{}') into assigned from unnest(assigned) as users(user_id);
      if cardinality(assigned) > 200 then raise exception 'Choose up to 200 room members per sheet.'; end if;
      update public.vtt_room_sheets set assigned_users = assigned
        where room_id = board.id and id = sheet_id and assigned_users is distinct from assigned;
      sheets_changed := found;
    elsif action = 'sheet_link' then
      token := board.tokens -> token_id;
      if token is null then raise exception 'Token not found.'; end if;
      if data -> 'previousSheetId' is distinct from coalesce(token -> 'characterSheetId', 'null'::jsonb) then
        raise exception 'This token’s linked sheet changed. Try again.';
      end if;
      if data ? 'assignToTokenPlayer' and jsonb_typeof(data -> 'assignToTokenPlayer') is distinct from 'boolean' then
        raise exception 'Invalid character sheet assignment option.';
      end if;
      if data -> 'assignToTokenPlayer' = 'true'::jsonb then
        select * into live_sheet from public.character_sheets where reference = sheet_id;
        if live_sheet.creator_sheet and not live_sheet.allow_dm_assignment then
          raise exception 'The character owner has disabled DM assignments.' using errcode = '42501';
        end if;
        if data -> 'expectedAssignedUserId' is distinct from token -> 'assignedUserId' then
          raise exception 'The token’s assigned player changed. Check the current assignment and try again.';
        end if;
        token_player := (token ->> 'assignedUserId')::uuid;
        if sheet_id is null or token_player is null or not exists (
          select 1 from public.vtt_members where room_id = board.id and user_id = token_player
        ) then raise exception 'Choose a sheet and assign the token to a room member first.'; end if;
        update public.vtt_room_sheets set assigned_users = array(
          select user_id from unnest(assigned_users || token_player) as users(user_id) order by user_id
        ) where room_id = board.id and id = sheet_id and token_player <> all(assigned_users) and cardinality(assigned_users) < 200;
        sheets_changed := found;
        if not sheets_changed and not exists (select 1 from public.vtt_room_sheets
          where room_id = board.id and id = sheet_id and token_player = any(assigned_users)) then
          raise exception 'Choose up to 200 room members per sheet.';
        end if;
      end if;
      next_tokens := jsonb_set(board.tokens, array[token_id], case when sheet_id is null then token - 'characterSheetId'
        else token || jsonb_build_object('characterSheetId', sheet_id) end);
    end if;
  end if;

  if sheets_changed or next_tokens is distinct from board.tokens then
    update public.vtt_rooms set revision = revision + 1, character_revision = character_revision + sheets_changed::integer,
      tokens = next_tokens, last_activity_at = clock_timestamp() where id = board.id returning * into board;
  end if;
  return to_jsonb(board);
end;
$$;

create or replace function public.vtt_roll_dice(p_count integer, p_sides integer)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  face integer;
  faces integer[] := '{}';
  total integer := 0;
begin
  for die in 1..p_count loop
    face := 1 + floor(random() * p_sides)::integer;
    faces := array_append(faces, face);
    total := total + face;
  end loop;
  return jsonb_build_object('count', p_count, 'sides', p_sides, 'faces', faces, 'total', total);
end;
$$;

-- Prune participants while keeping the current token or the next surviving token in the old order.
create or replace function public.vtt_prune_initiative(tracker jsonb, tokens jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  with entries as (
    select entry, ord, entry ->> 'tokenId' as id
    from jsonb_array_elements(tracker -> 'entries') with ordinality as item(entry, ord)
  ), current_entry as (
    select ord from entries where id = tracker ->> 'currentTokenId'
  ), remaining as (
    select * from entries where tokens ? id
  ), result as (
    select coalesce(jsonb_agg(entry order by ord), '[]') as entries,
      (select id from remaining order by ord < coalesce((select ord from current_entry), 0), ord limit 1) as successor
    from remaining
  )
  select case when result.entries = tracker -> 'entries' then tracker
    else tracker || jsonb_build_object('entries', result.entries,
      'active', (tracker ->> 'active')::boolean and result.successor is not null,
      'currentTokenId', case when (tracker ->> 'active')::boolean then result.successor end) end
  from result;
$$;

create or replace function public.vtt_prune_token_initiative()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tokens ?& array(
    select entry ->> 'tokenId' from jsonb_array_elements(new.initiative -> 'entries') as item(entry)
  ) then return new; end if;
  new.initiative := public.vtt_prune_initiative(new.initiative, new.tokens);
  new.initiative := jsonb_set(new.initiative, '{revision}', to_jsonb((old.initiative ->> 'revision')::bigint + 1));
  return new;
end;
$$;

drop trigger if exists vtt_prune_token_initiative on public.vtt_rooms;
create trigger vtt_prune_token_initiative before update of tokens on public.vtt_rooms
  for each row when (old.tokens is distinct from new.tokens and old.initiative -> 'entries' <> '[]'::jsonb)
  execute function public.vtt_prune_token_initiative();

create or replace function public.vtt_initiative_modifier(document jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare
  explicit_value jsonb := document #> '{combat,initiativeModifier}';
  dexterity jsonb := document #> '{abilities,dexterity}';
  modifier numeric;
begin
  if jsonb_typeof(explicit_value) = 'number' then
    modifier := explicit_value::text::numeric;
    if modifier = trunc(modifier) and modifier between -1000 and 1000 then return modifier::integer; end if;
  end if;
  if jsonb_typeof(dexterity) = 'number' then
    modifier := floor((dexterity::text::numeric - 10) / 2);
    if modifier between -1000 and 1000 then return modifier::integer; end if;
  end if;
  return 0;
end;
$$;

-- vtt_change has already checked membership and locked this room.
create or replace function public.vtt_apply_initiative(board public.vtt_rooms, data jsonb, actor uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  tracker jsonb := board.initiative;
  entries jsonb := tracker -> 'entries';
  active boolean := (tracker ->> 'active')::boolean;
  round_no bigint := (tracker ->> 'round')::bigint;
  current_id text := tracker ->> 'currentTokenId';
  op text := data ->> 'op';
  id text := data ->> 'tokenId';
  token jsonb := board.tokens -> id;
  reference_id text := data ->> 'reference';
  sheet jsonb;
  sheet_is_creator boolean;
  sheet_revision bigint;
  target integer;
  next_index integer;
  entry_count integer := jsonb_array_length(entries);
  score integer;
  modifier integer;
  rolled jsonb;
  token_name text;
  chronicles_state jsonb;
  announce boolean;
  changed_at timestamptz := clock_timestamp();
  prune_due boolean := board.chat_pruned_at is null or board.chat_pruned_at <= changed_at - interval '10 minutes';
begin
  if jsonb_typeof(data) is distinct from 'object' or op is null or not op = any(array[
    'set', 'roll_manual', 'roll_sheet', 'remove', 'up', 'down', 'sort', 'start', 'end', 'next', 'previous', 'reset', 'clear', 'visibility'
  ]) then raise exception 'Invalid initiative action.'; end if;
  if board.owner_id <> actor and (op <> 'roll_sheet' or token ->> 'assignedUserId' is distinct from actor::text) then
    raise exception 'Only the DM can manage the tracker. Players can roll for their assigned tokens.' using errcode = '42501';
  end if;
  if data -> 'revision' is distinct from tracker -> 'revision' then
    raise exception 'The turn tracker changed. Review it and try again.' using errcode = 'PT409';
  end if;
  if op in ('set', 'roll_manual', 'roll_sheet', 'remove', 'up', 'down') and token is null then
    raise exception 'Choose a token in this room.';
  end if;
  if op in ('set', 'roll_manual', 'roll_sheet', 'up', 'down') then
    select ord - 1 into target from jsonb_array_elements(entries) with ordinality as item(entry, ord)
    where entry ->> 'tokenId' = id;
  end if;

  if op in ('set', 'roll_manual', 'roll_sheet') then
    if op = 'set' then
      score := public.vtt_integer(data, 'value', -1020, 1020);
    else
      if op = 'roll_sheet' then
        if reference_id is null or token ->> 'characterSheetId' is distinct from reference_id then
          raise exception 'The token is no longer linked to this character sheet.';
        end if;
        perform public.vtt_character_room_access(board.id, actor, reference_id, false);
        select raw_json, creator_sheet, revision into sheet, sheet_is_creator, sheet_revision
        from public.character_sheets where reference = reference_id for share;
        if not found then raise exception 'Initialize the working character sheet first.'; end if;
        if (sheet_is_creator or data ? 'sheetRevision') and data -> 'sheetRevision' is distinct from to_jsonb(sheet_revision) then
          raise exception 'The character changed. Wait for the sheet to update and roll again.' using errcode = 'PT409';
        end if;
        modifier := case when sheet_is_creator then public.vtt_character_projection(sheet)
          else public.vtt_initiative_modifier(sheet) end;
      else
        modifier := public.vtt_integer(data, 'value', -1000, 1000);
      end if;
      rolled := public.vtt_roll_dice(1, 20);
      score := (rolled ->> 'total')::integer + modifier;
      rolled := rolled || jsonb_build_object('kind', 'initiative', 'total', score, 'modifier', modifier);
      token_name := coalesce(nullif(token ->> 'label', ''), 'Token');
      -- Clients can have different sight. Only announce unassigned rolls when the DM exposes their entries.
      announce := token ->> 'assignedUserId' is not null or not (tracker ->> 'hideUnseenNpcs')::boolean;
    end if;
    if target is null then
      entries := entries || jsonb_build_array(jsonb_build_object('tokenId', id, 'initiative', score));
    else
      entries := jsonb_set(entries, array[target::text, 'initiative'], to_jsonb(score));
    end if;
  elsif op = 'remove' then
    tracker := public.vtt_prune_initiative(tracker, board.tokens - id);
    entries := tracker -> 'entries';
    active := (tracker ->> 'active')::boolean;
    current_id := tracker ->> 'currentTokenId';
  elsif op in ('up', 'down') then
    next_index := target + case op when 'up' then -1 else 1 end;
    if next_index between 0 and entry_count - 1 then
      entries := jsonb_set(jsonb_set(entries, array[next_index::text], entries -> target),
        array[target::text], entries -> next_index);
    end if;
  elsif op = 'start' then
    if entry_count = 0 then raise exception 'Add a token before starting combat.'; end if;
    if not active then
      active := true;
      round_no := 1;
      current_id := entries -> 0 ->> 'tokenId';
      if data ->> 'chroniclesStartImage' is not null and (
        data ->> 'chroniclesStartImage' not like (board.id::text || '/%')
        or not exists (
          select 1 from public.vtt_media_objects media
          where media.path = data ->> 'chroniclesStartImage' and media.owner_id = actor::text
        )
      ) then
        raise exception 'The battle image must be an uploaded image owned by this room''s DM.' using errcode = '22023';
      end if;
      insert into public.vtt_chronicles (room_id) values (board.id) on conflict (room_id) do nothing;
      select state into chronicles_state from public.vtt_chronicles where room_id = board.id for update;
      chronicles_state := chronicles_state || jsonb_build_object(
        'tracking', true,
        'battleId', gen_random_uuid(),
        'campaign', left(btrim(coalesce(data ->> 'chroniclesCampaign', chronicles_state ->> 'campaign', '')), 100),
        'battle', left(btrim(coalesce(data ->> 'chroniclesBattle', chronicles_state ->> 'battle', '')), 100),
        'startImage', nullif(data ->> 'chroniclesStartImage', ''),
        'endImage', null
      );
      update public.vtt_chronicles set state = chronicles_state where room_id = board.id;
    end if;
  elsif op in ('next', 'previous') and active then
    select ord - 1 into target from jsonb_array_elements(entries) with ordinality as item(entry, ord)
    where entry ->> 'tokenId' = current_id;
    if op = 'next' then
      next_index := (target + 1) % entry_count;
      if next_index = 0 then round_no := round_no + 1; end if;
    elsif target > 0 then
      next_index := target - 1;
    elsif round_no > 1 then
      next_index := entry_count - 1;
      round_no := round_no - 1;
    else
      next_index := target;
    end if;
    current_id := entries -> next_index ->> 'tokenId';
  elsif op in ('end', 'clear') then
    active := false;
    current_id := null;
    if op = 'end' then
      if data ->> 'chroniclesEndImage' is not null and (
        data ->> 'chroniclesEndImage' not like (board.id::text || '/%')
        or not exists (
          select 1 from public.vtt_media_objects media
          where media.path = data ->> 'chroniclesEndImage' and media.owner_id = actor::text
        )
      ) then
        raise exception 'The battle image must be an uploaded image owned by this room''s DM.' using errcode = '22023';
      end if;
      insert into public.vtt_chronicles (room_id) values (board.id) on conflict (room_id) do nothing;
      select state into chronicles_state from public.vtt_chronicles where room_id = board.id for update;
      chronicles_state := chronicles_state || jsonb_build_object(
        'tracking', false, 'endImage', nullif(data ->> 'chroniclesEndImage', '')
      );
      update public.vtt_chronicles set state = chronicles_state where room_id = board.id;
    end if;
    if op = 'clear' then entries := '[]'; round_no := 1; end if;
  elsif op = 'reset' then
    round_no := 1;
  elsif op = 'visibility' then
    if jsonb_typeof(data -> 'hideUnseenNpcs') is distinct from 'boolean' then
      raise exception 'Choose whether to hide unseen NPCs.';
    end if;
    tracker := jsonb_set(tracker, '{hideUnseenNpcs}', data -> 'hideUnseenNpcs');
  end if;

  if op = 'sort' or (op in ('set', 'roll_manual', 'roll_sheet') and
    (board.initiative -> 'entries' -> target ->> 'initiative')::integer is distinct from score) then
    select coalesce(jsonb_agg(entry order by (entry ->> 'initiative')::integer desc, ord), '[]') into entries
    from jsonb_array_elements(entries) with ordinality as item(entry, ord);
  end if;
  tracker := tracker || jsonb_build_object('entries', entries, 'active', active, 'round', round_no, 'currentTokenId', current_id);
  if tracker = board.initiative and rolled is null then return to_jsonb(board); end if;
  tracker := jsonb_set(tracker, '{revision}', to_jsonb((tracker ->> 'revision')::bigint + 1));
  if announce then
    insert into public.vtt_chat_messages (room_id, request_id, display_name, body, roll, created_at)
    values (board.id, gen_random_uuid(), left(public.vtt_player_identity(actor) ->> 'name', 24),
      token_name || ' rolls initiative', rolled, changed_at);
    if prune_due then perform public.vtt_prune_chat(board.id); end if;
  end if;
  update public.vtt_rooms as rooms set revision = rooms.revision + 1, initiative = tracker, last_activity_at = changed_at,
    chat_pruned_at = case when announce and prune_due then changed_at else rooms.chat_pruned_at end
  where rooms.id = board.id returning * into board;
  if announce and rolled is not null then
    perform public.vtt_record_chronicles_event(board.id, actor, token_name, 'Initiative', '1d20', rolled);
  end if;
  return to_jsonb(board) || case when rolled is null then '{}'::jsonb
    else jsonb_build_object('initiativeRoll', rolled || jsonb_build_object('label', token_name)) end;
end;
$$;

create or replace function public.vtt_change(p_room uuid, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  room public.vtt_rooms%rowtype;
  saved_map public.vtt_maps%rowtype;
  bounds record;
  placement jsonb;
  placement_index integer;
  placement_limit integer;
  board_limit constant integer := 64000;
  placement_scale jsonb := '{}';
  scale_percent numeric;
  feet_per_cell numeric;
  vision_range numeric;
  assigned_user uuid;
  width_px integer;
  height_px integer;
  grid_size integer;
  origin_x integer;
  origin_y integer;
  col integer;
  row_no integer;
  id_key text := p_data ->> 'id';
  asset_path text := p_data ->> 'path';
  token jsonb;
  previous_token jsonb;
  collision_visibility public.vtt_visibility%rowtype;
  collision_enabled boolean;
  collision_override boolean;
  off_map_cells integer;
  map_bounds integer[];
  move_bounds integer[];
  start_center numeric[];
  end_center numeric[];
  exploration_result text;
  previous_grid jsonb;
  previous_map jsonb;
  previous_attachments jsonb;
  old_size integer;
  old_x integer;
  old_y integer;
  layout_changed boolean;
  grid_geometry_changed boolean := false;
  calibration_changed boolean := false;
  movement_bounds_changed boolean := false;
  token_changed boolean := false;
begin
  if caller is null or not exists (
    select 1 from public.vtt_members where room_id = p_room and user_id = caller
  ) then
    raise exception 'Join the room before making changes.';
  end if;
  if p_action in ('map', 'attach_map', 'move_attachment', 'detach_map', 'scale_base_map', 'portrait') then
    perform public.vtt_lock_media();
  end if;
  select * into strict room from public.vtt_rooms where id = p_room for update;

  if p_action = 'initiative' then return public.vtt_apply_initiative(room, p_data, caller); end if;
  if p_action is distinct from 'move' and room.owner_id <> caller then
    raise exception 'Only the DM can edit the board.';
  end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Invalid board update.'; end if;
  if p_action in ('sheet_import', 'sheet_remove', 'sheet_assign', 'sheet_link') then
    return public.vtt_apply_room_sheet(room, p_action, p_data);
  end if;
  if p_action = 'remove_token' then
    if id_key is null or not (room.tokens ? id_key) then raise exception 'Token not found.'; end if;
    update public.vtt_rooms set tokens = tokens - id_key, revision = revision + 1, last_activity_at = clock_timestamp()
    where id = p_room returning * into room;
    return to_jsonb(room);
  end if;
  if p_action is null or p_action not in ('move', 'add', 'portrait', 'resize', 'token_vision', 'grid', 'grid_style', 'off_map',
    'map', 'attach_map', 'move_attachment', 'detach_map', 'scale_base_map') then
    raise exception 'Unknown board action.';
  end if;
  if p_action in ('attach_map', 'move_attachment', 'detach_map') and (
    jsonb_typeof(p_data -> 'id') is distinct from 'string'
    or id_key !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  ) then raise exception 'Invalid attachment ID.'; end if;
  if p_action in ('move', 'add', 'grid', 'map', 'attach_map', 'move_attachment', 'detach_map', 'scale_base_map', 'off_map')
    and (p_data -> 'geometryVersion') is distinct from to_jsonb(room.geometry_version) then
    raise exception 'The map or grid changed. Try again on the current board.';
  end if;

  previous_grid := room.grid;
  previous_map := room.map;
  previous_attachments := room.attachments;
  if p_action not in ('map', 'off_map') and room.map is null and room.attachments = '[]'::jsonb then
    raise exception 'Upload a map first.';
  end if;
  if p_action = 'attach_map' or (p_action = 'map' and room.map is null) then
    placement_limit := public.vtt_map_placement_limit();
    if jsonb_array_length(room.attachments) + (room.map is not null)::integer >= placement_limit then
      raise exception 'This room allows up to % map placements. Detach a map before adding another.', placement_limit;
    end if;
  end if;
  if p_action = 'scale_base_map' or (p_action in ('attach_map', 'move_attachment') and p_data ? 'scale') then
    if jsonb_typeof(p_data -> 'scale') is distinct from 'number' then
      raise exception 'Enter a map scale from 1%% to 1,000%%.';
    end if;
    scale_percent := (p_data ->> 'scale')::numeric;
    if scale_percent not between 1 and 1000 or round(scale_percent, 2) <> scale_percent then
      raise exception 'Enter a map scale from 1%% to 1,000%% with up to two decimal places.';
    end if;
    placement_scale := jsonb_build_object('scale', scale_percent);
  end if;
  case p_action
    when 'map', 'attach_map' then
      if jsonb_typeof(p_data -> 'path') is distinct from 'string' then raise exception 'Invalid map file.'; end if;
      select * into saved_map from public.vtt_maps where path = asset_path and owner_id = caller;
      if found then
        if not exists (select 1 from storage.objects
          where bucket_id = 'vtt-media' and name = asset_path and owner_id = caller::text)
          or exists (select 1 from public.vtt_media_deletions where path = asset_path) then
          raise exception 'This saved map is unavailable.';
        end if;
      else
        if not public.vtt_asset_exists(p_room, asset_path) then raise exception 'Invalid map file.'; end if;
        insert into public.vtt_maps (path, owner_id, name, width, height)
        values (asset_path, caller, coalesce(nullif(left(btrim(p_data ->> 'name'), 120), ''), 'Saved map'),
          public.vtt_integer(p_data, 'width', 1, 16000), public.vtt_integer(p_data, 'height', 1, 16000))
        returning * into saved_map;
      end if;
      placement := jsonb_build_object('path', saved_map.path, 'name', saved_map.name,
        'width', saved_map.width, 'height', saved_map.height);
      if p_action = 'map' then
        if room.map - 'scale' is distinct from placement or coalesce((room.map ->> 'scale')::numeric, 100) <> 100 then
          room.map := placement;
        end if;
      else
        if room.attachments @> jsonb_build_array(jsonb_build_object('id', id_key)) then
          raise exception 'This map placement already exists.';
        end if;
        room.attachments := room.attachments || jsonb_build_array(placement || placement_scale || jsonb_build_object(
          'id', id_key, 'x', public.vtt_integer(p_data, 'x', -board_limit, board_limit),
          'y', public.vtt_integer(p_data, 'y', -board_limit, board_limit)));
      end if;
    when 'move_attachment', 'detach_map' then
      select value, (ordinality - 1)::integer into placement, placement_index
      from jsonb_array_elements(room.attachments) with ordinality
      where value ->> 'id' = id_key;
      if not found then raise exception 'Map attachment not found.'; end if;
      if p_action = 'move_attachment' then
        if scale_percent = coalesce((placement ->> 'scale')::numeric, 100) then placement_scale := '{}'; end if;
        room.attachments := jsonb_set(room.attachments, array[placement_index::text],
          placement || placement_scale || jsonb_build_object('x', public.vtt_integer(p_data, 'x', -board_limit, board_limit),
            'y', public.vtt_integer(p_data, 'y', -board_limit, board_limit)));
      else
        room.attachments := room.attachments - placement_index;
      end if;
    when 'scale_base_map' then
      if room.map is null then raise exception 'Upload a base map first.'; end if;
      if scale_percent <> coalesce((room.map ->> 'scale')::numeric, 100) then
        room.map := room.map || placement_scale;
      end if;
    when 'grid' then
      room.grid := room.grid || jsonb_build_object('size', public.vtt_integer(p_data, 'size', 1, 16000),
        'x', public.vtt_integer(p_data, 'x', -16000, 16000),
        'y', public.vtt_integer(p_data, 'y', -16000, 16000));
      old_size := (previous_grid ->> 'size')::integer;
      grid_size := (room.grid ->> 'size')::integer;
      old_x := public.vtt_origin(old_size, (previous_grid ->> 'x')::integer);
      old_y := public.vtt_origin(old_size, (previous_grid ->> 'y')::integer);
      grid_geometry_changed := row(grid_size, public.vtt_origin(grid_size, (room.grid ->> 'x')::integer),
        public.vtt_origin(grid_size, (room.grid ->> 'y')::integer)) is distinct from row(old_size, old_x, old_y);
      if p_data ? 'feetPerCell' then
        if jsonb_typeof(p_data -> 'feetPerCell') is distinct from 'number' then
          raise exception 'Enter a measurement scale from 0.01 to 10,000 feet per cell.';
        end if;
        feet_per_cell := (p_data ->> 'feetPerCell')::numeric;
        if feet_per_cell not between 0.01 and 10000 or round(feet_per_cell, 2) <> feet_per_cell then
          raise exception 'Enter 0.01 to 10,000 feet per cell with up to two decimal places.';
        end if;
        calibration_changed := feet_per_cell <> coalesce((previous_grid ->> 'feetPerCell')::numeric, 5);
        if calibration_changed then
          room.grid := room.grid || jsonb_build_object('feetPerCell', feet_per_cell);
        end if;
      end if;
    when 'off_map' then
      if jsonb_typeof(p_data -> 'enabled') is distinct from 'boolean' then
        raise exception 'Choose whether to allow off-map movement.';
      end if;
      off_map_cells := public.vtt_integer(p_data, 'cells', 1, 500);
      movement_bounds_changed := (p_data -> 'enabled') is distinct from coalesce(previous_grid -> 'offMapEnabled', 'false'::jsonb)
        or off_map_cells <> coalesce((previous_grid ->> 'offMapCells')::integer, 100);
      if movement_bounds_changed then
        room.grid := room.grid || jsonb_build_object('offMapEnabled', p_data -> 'enabled', 'offMapCells', off_map_cells);
      end if;
    when 'grid_style' then
      if coalesce(p_data ->> 'color', '') !~ '^#[0-9a-fA-F]{6}$' then
        raise exception 'Choose a valid grid color.';
      end if;
      if lower(p_data ->> 'color') <> coalesce(previous_grid ->> 'color', '#171124') then
        room.grid := room.grid || jsonb_build_object('color', lower(p_data ->> 'color'));
      end if;
      if public.vtt_integer(p_data, 'opacity', 0, 100) <> coalesce((previous_grid ->> 'opacity')::integer, 100) then
        room.grid := room.grid || jsonb_build_object('opacity', (p_data ->> 'opacity')::integer);
      end if;
    else null;
  end case;

  layout_changed := room.map is distinct from previous_map or room.attachments <> previous_attachments;
  if layout_changed or grid_geometry_changed or p_action in ('add', 'move') then
    select * into bounds from public.vtt_board_bounds(room.map, room.attachments);
    width_px := bounds.right_px - bounds.left_px;
    height_px := bounds.bottom_px - bounds.top_px;
    map_bounds := array[bounds.left_px, bounds.top_px, bounds.right_px, bounds.bottom_px];
    if width_px > board_limit or height_px > board_limit then
      raise exception 'The combined board can be up to 64,000 pixels wide and tall.';
    end if;
    grid_size := (room.grid ->> 'size')::integer;
    origin_x := public.vtt_origin(grid_size, (room.grid ->> 'x')::integer) - bounds.left_px;
    origin_y := public.vtt_origin(grid_size, (room.grid ->> 'y')::integer) - bounds.top_px;
  end if;

  if grid_geometry_changed then
    for id_key, token in select key, value from jsonb_each(room.tokens) loop
      start_center := public.vtt_token_center(token, previous_grid, map_bounds);
      if start_center[1] not between bounds.left_px and bounds.right_px or start_center[2] not between bounds.top_px and bounds.bottom_px then
        col := floor((start_center[1] - bounds.left_px - origin_x) / grid_size)::integer;
        row_no := floor((start_center[2] - bounds.top_px - origin_y) / grid_size)::integer;
        token := token || jsonb_build_object('anchor', jsonb_build_object('x', start_center[1], 'y', start_center[2]));
      else
        col := public.vtt_cell(width_px, grid_size, origin_x, start_center[1] - bounds.left_px);
        row_no := public.vtt_cell(height_px, grid_size, origin_y, start_center[2] - bounds.top_px);
        token := token - 'anchor';
      end if;
      room.tokens := jsonb_set(room.tokens, array[id_key], token || jsonb_build_object('column', col, 'row', row_no));
    end loop;
  elsif layout_changed then
    room.tokens := public.vtt_fit_tokens(room.tokens, room.grid, room.map, room.attachments, previous_map, previous_attachments);
  end if;
  if layout_changed or grid_geometry_changed or calibration_changed or movement_bounds_changed then
    room.geometry_version := room.geometry_version + 1;
  end if;

  if p_action in ('add', 'move', 'portrait', 'resize', 'token_vision') then
    if id_key is null or id_key !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      raise exception 'Invalid token ID.';
    end if;
    previous_token := room.tokens -> id_key;
    token := previous_token;
    if p_action = 'add' then
      if token is not null or (select count(*) from jsonb_object_keys(room.tokens)) >= 200 then
        raise exception 'Cannot add this token.';
      end if;
      if jsonb_typeof(p_data -> 'label') is distinct from 'string'
        or char_length(p_data ->> 'label') not between 1 and 8
        or coalesce(p_data ->> 'color', '') !~ '^#[0-9a-f]{6}$' then
        raise exception 'Invalid token label or color.';
      end if;
      token := jsonb_build_object('label', p_data ->> 'label', 'color', p_data ->> 'color', 'imagePath', null,
        'memoryEpoch', room.revision + 1);
    elsif token is null then
      raise exception 'Token not found.';
    end if;

    if p_action = 'portrait' then
      if p_data ? 'path' and jsonb_typeof(p_data -> 'path') not in ('null', 'string') then
        raise exception 'Invalid token image.';
      end if;
      if asset_path is not null and (
        asset_path !~ '\.(png|jpg|webp)$' or not public.vtt_asset_exists(p_room, asset_path)
      ) then
        raise exception 'Invalid token image.';
      end if;
      if asset_path is distinct from token ->> 'imagePath' then
        token := token || jsonb_build_object('imagePath', asset_path);
      end if;
    elsif p_action = 'resize' then
      if public.vtt_integer(p_data, 'size', 25, 300) <> coalesce((token ->> 'size')::integer, 100) then
        token := token || jsonb_build_object('size', (p_data ->> 'size')::integer);
      end if;
    elsif p_action = 'token_vision' then
      if jsonb_typeof(p_data -> 'enabled') is distinct from 'boolean'
        or jsonb_typeof(p_data -> 'rangeFt') is distinct from 'number' then
        raise exception 'Choose whether to enable vision and enter a range in feet.';
      end if;
      vision_range := (p_data ->> 'rangeFt')::numeric;
      if vision_range not between 0 and 10000 or round(vision_range, 2) <> vision_range then
        raise exception 'Enter a vision range of 0 to 10,000 feet with up to two decimal places.';
      end if;
      if p_data -> 'assignedUserId' is distinct from 'null'::jsonb then
        if jsonb_typeof(p_data -> 'assignedUserId') is distinct from 'string'
          or (p_data ->> 'assignedUserId') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
          raise exception 'Choose a member of this room.';
        end if;
        assigned_user := (p_data ->> 'assignedUserId')::uuid;
        if not exists (select 1 from public.vtt_members where room_id = p_room and user_id = assigned_user) then
          raise exception 'That player is no longer a member of this room.';
        end if;
      end if;
      if coalesce(token -> 'vision', '{"enabled":false,"rangeFt":60}') <>
        jsonb_build_object('enabled', p_data -> 'enabled', 'rangeFt', vision_range)
        or (token ->> 'assignedUserId') is distinct from assigned_user::text then
        token := token || jsonb_build_object(
          'vision', jsonb_build_object('enabled', p_data -> 'enabled', 'rangeFt', vision_range),
          'assignedUserId', assigned_user
        );
      end if;
    else
      move_bounds := map_bounds;
      if p_action = 'move' then
        move_bounds := public.vtt_movement_bounds(map_bounds, room.grid);
        start_center := public.vtt_token_center(token, room.grid, map_bounds);
        select * into collision_visibility from public.vtt_visibility where room_id = p_room;
        collision_enabled := collision_visibility.settings -> 'solidWallCollision' is not distinct from 'true'::jsonb;
        if (collision_enabled or p_data ? 'collisionRevision')
          and p_data -> 'collisionRevision' is distinct from to_jsonb(room.collision_revision) then
          raise exception 'Wall collision changed. Start the move again.';
        end if;
        if (collision_enabled or move_bounds <> map_bounds or p_data ? 'moveRevision'
          or start_center[1] not between move_bounds[1] and move_bounds[3]
          or start_center[2] not between move_bounds[2] and move_bounds[4]) and
          (p_data -> 'moveRevision') is distinct from coalesce(token -> 'moveRevision', '0'::jsonb) then
          raise exception 'This token was moved by another room member. Try again.';
        end if;
        if p_data ? 'collisionOverride' and jsonb_typeof(p_data -> 'collisionOverride') is distinct from 'boolean' then
          raise exception 'Invalid wall collision override.';
        end if;
        collision_override := p_data -> 'collisionOverride' is not distinct from 'true'::jsonb;
        if collision_override and room.owner_id <> caller then raise exception 'Only the DM can override wall collision.'; end if;
      end if;
      if p_action = 'add' then
        col := public.vtt_integer(p_data, 'column', public.vtt_cell(width_px, grid_size, origin_x, 0),
          public.vtt_cell(width_px, grid_size, origin_x, width_px));
        row_no := public.vtt_integer(p_data, 'row', public.vtt_cell(height_px, grid_size, origin_y, 0),
          public.vtt_cell(height_px, grid_size, origin_y, height_px));
      else
        col := public.vtt_integer(p_data, 'column',
          floor((-128000 - bounds.left_px - origin_x)::numeric / grid_size)::integer,
          ceil((128000 - bounds.left_px - origin_x)::numeric / grid_size)::integer - 1);
        row_no := public.vtt_integer(p_data, 'row',
          floor((-128000 - bounds.top_px - origin_y)::numeric / grid_size)::integer,
          ceil((128000 - bounds.top_px - origin_y)::numeric / grid_size)::integer - 1);
      end if;
      token := (token - 'anchor') || jsonb_build_object('column', col, 'row', row_no);
      if p_action = 'move' then
        end_center := public.vtt_token_center(token, room.grid, map_bounds);
        if end_center[1] not between least(move_bounds[1], start_center[1]) and greatest(move_bounds[3], start_center[1])
          or end_center[2] not between least(move_bounds[2], start_center[2]) and greatest(move_bounds[4], start_center[2]) then
          raise exception 'The destination is outside the permitted movement bounds.';
        end if;
        if collision_enabled and not collision_override then
          perform public.vtt_validate_move_path(p_data -> 'path', collision_visibility.barriers,
            start_center::double precision[], end_center::double precision[], move_bounds,
            (grid_size * 0.78 * coalesce((token ->> 'size')::integer, 100) / 200)::double precision);
        end if;
      end if;
    end if;
    token_changed := token is distinct from previous_token;
    if token_changed then
      if p_action = 'move' then
        -- Bind previews to the last committed position, including moves back to the same cell.
        token := token || jsonb_build_object('moveRevision', room.revision + 1);
        if p_data ? 'exploration' and p_data ? 'moveRevision' then
          exploration_result := public.vtt_remember_move(room, id_key::uuid, previous_token, token, p_data -> 'exploration');
          if exploration_result = 'saved' then
            token := token || jsonb_build_object('memoryRevision', room.revision + 1);
          end if;
        end if;
      end if;
      room.tokens := jsonb_set(room.tokens, array[id_key], token);
    end if;
  end if;

  if not layout_changed and room.grid = previous_grid and not token_changed then
    return to_jsonb(room);
  end if;

  update public.vtt_rooms set revision = revision + 1, geometry_version = room.geometry_version,
    map = room.map, attachments = room.attachments, grid = room.grid, tokens = room.tokens, last_activity_at = clock_timestamp()
  where id = p_room returning * into room;
  return to_jsonb(room) || case when exploration_result = 'limit' then '{"explorationStatus":"limit"}'::jsonb else '{}'::jsonb end;
end;
$$;

-- Fog consists of half-open 8px tile bands and sorted, disjoint x spans.
create or replace function public.vtt_validate_fog(data jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  band jsonb;
  number_value jsonb;
  start_y integer;
  end_y integer;
  previous_y integer := -16000;
  previous_x integer;
  start_x integer;
  position_index integer;
  coordinate integer;
  span_count integer := 0;
begin
  if jsonb_typeof(data) is distinct from 'array' or octet_length(data::text) > 225000 then
    raise exception 'The fog mask is invalid or too detailed.';
  end if;
  if jsonb_array_length(data) > 8192 then raise exception 'The fog mask has too many bands.'; end if;
  for band in select value from jsonb_array_elements(data) loop
    if jsonb_typeof(band) is distinct from 'array' then raise exception 'Invalid fog band.'; end if;
    if jsonb_array_length(band) <> 3 or jsonb_typeof(band -> 2) is distinct from 'array' then
      raise exception 'Invalid fog band.';
    end if;
    start_y := public.vtt_integer(jsonb_build_object('y', band -> 0), 'y', previous_y, 16000);
    end_y := public.vtt_integer(jsonb_build_object('y', band -> 1), 'y', start_y + 1, 16000);
    previous_y := end_y;
    position_index := jsonb_array_length(band -> 2);
    if position_index = 0 or position_index % 2 <> 0 then raise exception 'Invalid fog spans.'; end if;
    span_count := span_count + position_index / 2;
    if span_count > 12000 then raise exception 'The fog mask has too many spans.'; end if;
    previous_x := -16001;
    position_index := 0;
    for number_value in select value from jsonb_array_elements(band -> 2) loop
      coordinate := public.vtt_integer(jsonb_build_object('x', number_value), 'x', -16000, 16000);
      if position_index % 2 = 0 then
        if coordinate <= previous_x then raise exception 'Fog spans must be sorted and disjoint.'; end if;
        start_x := coordinate;
      else
        if coordinate <= start_x then raise exception 'Fog spans must have positive width.'; end if;
        previous_x := coordinate;
      end if;
      position_index := position_index + 1;
    end loop;
  end loop;
end;
$$;

-- Sweep the band boundaries and merge or intersect only the active spans.
create or replace function public.vtt_combine_exploration(p_a jsonb, p_b jsonb, p_clip boolean)
returns jsonb language sql immutable set search_path = '' as $$
  with bands as materialized (
    select side, i, (band ->> 0)::integer as lo, (band ->> 1)::integer as hi,
      (select range_agg(int4range((band -> 2 ->> j)::integer, (band -> 2 ->> (j + 1))::integer))
       from generate_series(0, jsonb_array_length(band -> 2) - 2, 2) j) as spans
    from (values (0, p_a), (1, p_b)) data(side, mask)
    cross join lateral jsonb_array_elements(mask) with ordinality e(band, i)
  ), edges as (
    select y, max(a) as a, max(b) as b
    from (
      select lo as y, case when side = 0 then i end as a, case when side = 1 then i end as b from bands
      union all
      select hi, null, null from bands
    ) boundaries
    group by y
  ), strips as (
    select y as lo, lead(y) over (order by y) as hi,
      max(a) over (order by y) as a, max(b) over (order by y) as b
    from edges
  ), combined as (
    select s.lo, s.hi,
      case when p_clip then coalesce(a.spans, '{}'::int4multirange) * coalesce(b.spans, '{}'::int4multirange)
      else coalesce(a.spans, '{}'::int4multirange) + coalesce(b.spans, '{}'::int4multirange) end as spans
    from strips s
    left join bands a on a.side = 0 and a.i = s.a and s.lo < a.hi
    left join bands b on b.side = 1 and b.i = s.b and s.lo < b.hi
    where s.hi is not null
  ), runs as (
    select *, lag(hi) over (order by lo) = lo and lag(spans) over (order by lo) = spans as joined
    from combined where not isempty(spans)
  ), groups as (
    select *, count(*) filter (where joined is not true) over (order by lo) as band_group
    from runs
  ), merged as (
    select min(lo) as lo, max(hi) as hi, spans from groups group by band_group, spans
  )
  select coalesce(jsonb_agg(jsonb_build_array(lo, hi, (
    select jsonb_agg(value order by lower(span), edge)
    from unnest(spans) span cross join lateral (values (lower(span), 0), (upper(span), 1)) e(value, edge)
  )) order by lo), '[]') from merged;
$$;

create or replace function public.vtt_exploration_fits(data jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_array_length(data) <= 1024 and octet_length(data::text) <= 64000
    and coalesce((select sum(jsonb_array_length(band -> 2) / 2) from jsonb_array_elements(data) band), 0) <= 4096;
$$;

-- Called by vtt_change after it validates a move and locks the room.
create or replace function public.vtt_remember_move(
  p_board public.vtt_rooms, p_token uuid, p_before jsonb, p_after jsonb, p_patch jsonb
) returns text language plpgsql set search_path = '' as $$
declare
  visibility public.vtt_visibility%rowtype;
  memory public.vtt_token_exploration%rowtype;
  epoch bigint := coalesce((p_before ->> 'memoryEpoch')::bigint, 0);
  added jsonb;
  previous jsonb;
  merged jsonb;
  allowed jsonb := '[]';
  bounds record;
  token jsonb;
  center numeric[];
  grid_size integer := (p_board.grid ->> 'size')::integer;
  radius numeric;
  x numeric;
  y numeric;
  x1 integer;
  x2 integer;
  y1 integer;
  y2 integer;
begin
  if p_before -> 'vision' -> 'enabled' is distinct from 'true'::jsonb
    or coalesce((p_before -> 'vision' ->> 'rangeFt')::numeric, 0) <= 0 then return null; end if;
  if jsonb_typeof(p_patch) is distinct from 'object' or p_patch - 'epoch' - 'visibilityRevision' - 'bands' <> '{}'::jsonb
    or jsonb_typeof(p_patch -> 'epoch') is distinct from 'number'
    or jsonb_typeof(p_patch -> 'visibilityRevision') is distinct from 'number' then
    raise exception 'Invalid exploration update.';
  end if;
  if p_patch -> 'epoch' is distinct from to_jsonb(epoch)
    or p_patch -> 'visibilityRevision' is distinct from to_jsonb(p_board.visibility_revision) then return null; end if;
  select * into visibility from public.vtt_visibility where room_id = p_board.id;
  if visibility.settings -> 'explorationEnabled' is distinct from 'true'::jsonb
    or visibility.settings -> 'dynamicLightingEnabled' is distinct from 'true'::jsonb then return null; end if;
  added := p_patch -> 'bands';
  if jsonb_typeof(added) is distinct from 'array' then raise exception 'Invalid exploration mask.'; end if;
  if octet_length(added::text) > 64000 or jsonb_array_length(added) > 1024 then return 'limit'; end if;
  perform public.vtt_validate_fog(added);
  if not public.vtt_exploration_fits(added) then return 'limit'; end if;
  if added = '[]'::jsonb then return null; end if;

  select * into bounds from public.vtt_board_bounds(p_board.map, p_board.attachments);
  radius := (p_before -> 'vision' ->> 'rangeFt')::numeric * grid_size / coalesce((p_board.grid ->> 'feetPerCell')::numeric, 5);
  foreach token in array array[p_before, p_after] loop
    center := public.vtt_token_center(token, p_board.grid, array[bounds.left_px, bounds.top_px, bounds.right_px, bounds.bottom_px]);
    x := center[1];
    y := center[2];
    x1 := ceil(greatest(bounds.left_px, x - radius) / 8 - 0.5);
    x2 := ceil(least(bounds.right_px, x + radius) / 8 - 0.5);
    y1 := ceil(greatest(bounds.top_px, y - radius) / 8 - 0.5);
    y2 := ceil(least(bounds.bottom_px, y + radius) / 8 - 0.5);
    if x1 < x2 and y1 < y2 then
      allowed := public.vtt_combine_exploration(allowed, jsonb_build_array(jsonb_build_array(y1, y2, jsonb_build_array(x1, x2))), false);
    end if;
  end loop;
  added := public.vtt_combine_exploration(added, allowed, true);
  if visibility.settings -> 'fogEnabled' = 'true'::jsonb then
    added := public.vtt_combine_exploration(added, visibility.fog, true);
  end if;
  if added = '[]'::jsonb then return null; end if;

  select * into memory from public.vtt_token_exploration where room_id = p_board.id and token_id = p_token;
  if memory.memory_epoch is not null and memory.memory_epoch <> epoch then return null; end if;
  previous := coalesce(memory.explored, '[]');
  merged := public.vtt_combine_exploration(previous, added, false);
  if merged = previous then return null; end if;
  if not public.vtt_exploration_fits(merged) then return 'limit'; end if;
  insert into public.vtt_token_exploration (room_id, token_id, revision, memory_epoch, explored, updated_at)
    values (p_board.id, p_token, p_board.revision + 1, epoch, merged, clock_timestamp())
    on conflict (room_id, token_id) do update set revision = excluded.revision,
      explored = excluded.explored, updated_at = excluded.updated_at;
  return 'saved';
end;
$$;

create or replace function public.vtt_prune_token_exploration()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not (new.tokens ?& array(select jsonb_object_keys(old.tokens))) then
    delete from public.vtt_token_exploration where room_id = new.id and not (new.tokens ? token_id::text);
  end if;
  return null;
end;
$$;

drop trigger if exists vtt_prune_token_exploration on public.vtt_rooms;
create trigger vtt_prune_token_exploration after update of tokens on public.vtt_rooms
  for each row when (old.tokens is distinct from new.tokens) execute function public.vtt_prune_token_exploration();

create or replace function public.vtt_clear_exploration(p_room uuid, p_token uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  room public.vtt_rooms%rowtype;
  target_ids uuid[];
  keys text[];
  next_epoch bigint;
  cleared integer;
begin
  select r.* into room from public.vtt_rooms r
  where r.id = p_room and exists (
    select 1 from public.vtt_members m where m.room_id = r.id and m.user_id = caller
  ) for update of r;
  if not found then raise exception 'Join the room to clear exploration memory.'; end if;
  if p_token is not null then
    if room.owner_id <> caller then raise exception 'Only the DM can clear a selected token.'; end if;
    if not (room.tokens ? p_token::text) then raise exception 'Token not found.'; end if;
    keys := array[p_token::text];
  else
    keys := array(select key from jsonb_each(room.tokens) where value ->> 'assignedUserId' = caller::text);
  end if;
  if cardinality(keys) = 0 then
    return jsonb_build_object('room', to_jsonb(room), 'tokens', 0, 'cleared', 0);
  end if;
  target_ids := keys::uuid[];
  next_epoch := room.revision + 1;
  select count(*) into cleared from public.vtt_token_exploration
    where room_id = p_room and token_id = any(target_ids) and explored <> '[]'::jsonb;
  update public.vtt_token_exploration set explored = '[]', revision = next_epoch,
    memory_epoch = next_epoch, updated_at = clock_timestamp()
    where room_id = p_room and token_id = any(target_ids);
  update public.vtt_rooms set revision = next_epoch, last_activity_at = clock_timestamp(), tokens = (
    select jsonb_object_agg(key, case when key = any(keys)
      then (value - 'memoryRevision') || jsonb_build_object('memoryEpoch', next_epoch) else value end)
    from jsonb_each(room.tokens)
  ) where id = p_room returning * into room;
  return jsonb_build_object('room', to_jsonb(room), 'tokens', cardinality(keys), 'cleared', cleared);
end;
$$;

create or replace function public.vtt_validate_board_point(point jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  axis text;
  coordinate numeric;
begin
  if jsonb_typeof(point) is distinct from 'object' or point - 'x' - 'y' <> '{}'::jsonb then
    raise exception 'Invalid battlefield point.';
  end if;
  foreach axis in array array['x', 'y'] loop
    if jsonb_typeof(point -> axis) is distinct from 'number' then raise exception 'Invalid battlefield coordinate.'; end if;
    coordinate := (point ->> axis)::numeric;
    if coordinate not between -128000 and 128000 or round(coordinate, 2) <> coordinate then
      raise exception 'Battlefield coordinates must be within range and use up to two decimal places.';
    end if;
  end loop;
end;
$$;

create or replace function public.vtt_validate_barriers(data jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  wall jsonb;
  wall_id text;
  ids text[] := '{}';
begin
  if jsonb_typeof(data) is distinct from 'array' or octet_length(data::text) > 32000 then
    raise exception 'Invalid barrier geometry.';
  end if;
  if jsonb_array_length(data) > 128 then raise exception 'A room can have up to 128 barrier segments.'; end if;
  for wall in select value from jsonb_array_elements(data) loop
    wall_id := wall ->> 'id';
    if jsonb_typeof(wall) is distinct from 'object'
      or wall - 'id' - 'start' - 'end' - 'direction' - 'type' - 'enabled' <> '{}'::jsonb
      or jsonb_typeof(wall -> 'id') is distinct from 'string'
      or wall_id !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or wall_id = any(ids)
      or (wall -> 'start') is not distinct from (wall -> 'end') then
      raise exception 'Invalid barrier segment.';
    end if;
    if wall ? 'direction' and (jsonb_typeof(wall -> 'direction') is distinct from 'string'
      or wall ->> 'direction' not in ('both', 'left', 'right')) then
      raise exception 'Invalid barrier direction.';
    end if;
    if wall ? 'type' and (jsonb_typeof(wall -> 'type') is distinct from 'string'
      or wall ->> 'type' not in ('solid', 'concealment')) then
      raise exception 'Invalid barrier type.';
    end if;
    if wall ? 'enabled' and jsonb_typeof(wall -> 'enabled') is distinct from 'boolean' then
      raise exception 'Invalid barrier enabled state.';
    end if;
    ids := array_append(ids, wall_id);
    perform public.vtt_validate_board_point(wall -> 'start');
    perform public.vtt_validate_board_point(wall -> 'end');
  end loop;
end;
$$;

create or replace function public.vtt_validate_regions(data jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  region jsonb;
  point jsonb;
  previous jsonb;
  points jsonb;
  region_id text;
  ids text[] := '{}';
  vertices integer;
  total_vertices integer := 0;
  double_area numeric;
begin
  if jsonb_typeof(data) is distinct from 'array' or octet_length(data::text) > 96000 then
    raise exception 'Invalid ambient region geometry.';
  end if;
  if jsonb_array_length(data) > 32 then raise exception 'A room can have up to 32 ambient regions.'; end if;
  for region in select value from jsonb_array_elements(data) loop
    region_id := region ->> 'id';
    points := region -> 'points';
    if jsonb_typeof(region) is distinct from 'object'
      or region - 'id' - 'name' - 'enabled' - 'opacity' - 'priority' - 'points' <> '{}'::jsonb
      or jsonb_typeof(region -> 'id') is distinct from 'string'
      or region_id !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or region_id = any(ids)
      or jsonb_typeof(region -> 'enabled') is distinct from 'boolean'
      or jsonb_typeof(points) is distinct from 'array'
      or (region ? 'name' and (jsonb_typeof(region -> 'name') is distinct from 'string' or char_length(region ->> 'name') > 64)) then
      raise exception 'Invalid ambient region.';
    end if;
    perform public.vtt_integer(region, 'opacity', 0, 100);
    perform public.vtt_integer(region, 'priority', -100, 100);
    vertices := jsonb_array_length(points);
    total_vertices := total_vertices + vertices;
    if vertices not between 3 and 128 or total_vertices > 2048 then
      raise exception 'Ambient regions allow 3 to 128 vertices per region and 2,048 total.';
    end if;
    ids := array_append(ids, region_id);
    previous := points -> (vertices - 1);
    perform public.vtt_validate_board_point(previous);
    double_area := 0;
    for point in select value from jsonb_array_elements(points) loop
      perform public.vtt_validate_board_point(point);
      if previous = point then raise exception 'Region edges need distinct endpoints.'; end if;
      double_area := double_area + (previous ->> 'x')::numeric * (point ->> 'y')::numeric
        - (previous ->> 'y')::numeric * (point ->> 'x')::numeric;
      previous := point;
    end loop;
    if double_area = 0 then raise exception 'An ambient region must enclose an area.'; end if;
  end loop;
end;
$$;

create or replace function public.vtt_change_visibility(
  p_room uuid, p_action text, p_data jsonb, p_geometry_version bigint, p_visibility_revision bigint
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  room public.vtt_rooms%rowtype;
  current_visibility public.vtt_visibility%rowtype;
  default_settings constant jsonb :=
    '{"fogEnabled":false,"dynamicLightingEnabled":false,"sharedVision":false,"unseenTerrainOpacity":100,"explorationEnabled":false,"exploredTerrainOpacity":55,"solidWallCollision":false}';
  old_settings jsonb;
  new_settings jsonb;
  new_fog jsonb;
  new_barriers jsonb;
  new_regions jsonb;
  undo_fog jsonb;
  undo_barriers jsonb;
  undo_regions jsonb;
  collision_changed boolean;
begin
  select r.* into room from public.vtt_rooms r
  where r.id = p_room and r.owner_id = caller and exists (
    select 1 from public.vtt_members m where m.room_id = r.id and m.user_id = caller
  ) for update of r;
  if not found then raise exception 'Only the DM can edit visibility.'; end if;
  if p_visibility_revision is distinct from room.visibility_revision then
    raise exception 'Visibility changed. Try again with the current settings.';
  end if;
  if p_action in ('fog', 'barriers', 'regions') and p_geometry_version is distinct from room.geometry_version then
    raise exception 'The map or grid changed. Try again on the current board.';
  end if;

  select * into current_visibility from public.vtt_visibility where room_id = p_room;
  old_settings := default_settings || coalesce(current_visibility.settings, '{}');
  new_settings := old_settings;
  new_fog := coalesce(current_visibility.fog, '[]');
  new_barriers := coalesce(current_visibility.barriers, '[]');
  new_regions := coalesce(current_visibility.regions, '[]');
  undo_fog := current_visibility.previous_fog;
  undo_barriers := current_visibility.previous_barriers;
  undo_regions := current_visibility.previous_regions;
  case p_action
    when 'settings' then
      if jsonb_typeof(p_data) is distinct from 'object'
        or jsonb_typeof(p_data -> 'fogEnabled') is distinct from 'boolean'
        or jsonb_typeof(p_data -> 'dynamicLightingEnabled') is distinct from 'boolean'
        or jsonb_typeof(p_data -> 'sharedVision') is distinct from 'boolean'
        or p_data - 'fogEnabled' - 'dynamicLightingEnabled' - 'sharedVision' - 'unseenTerrainOpacity'
          - 'explorationEnabled' - 'exploredTerrainOpacity' - 'solidWallCollision' <> '{}'::jsonb then
        raise exception 'Invalid visibility settings.';
      end if;
      if p_data ? 'unseenTerrainOpacity' then
        perform public.vtt_integer(p_data, 'unseenTerrainOpacity', 0, 100);
      end if;
      if p_data ? 'explorationEnabled' and jsonb_typeof(p_data -> 'explorationEnabled') is distinct from 'boolean' then
        raise exception 'Invalid exploration setting.';
      end if;
      if p_data ? 'solidWallCollision' and jsonb_typeof(p_data -> 'solidWallCollision') is distinct from 'boolean' then
        raise exception 'Invalid wall collision setting.';
      end if;
      if p_data ? 'exploredTerrainOpacity' then
        perform public.vtt_integer(p_data, 'exploredTerrainOpacity', 0, 100);
      end if;
      new_settings := new_settings || p_data;
    when 'fog' then
      perform public.vtt_validate_fog(p_data);
      if p_data <> new_fog then
        undo_fog := new_fog;
        new_fog := p_data;
      end if;
    when 'barriers' then
      perform public.vtt_validate_barriers(p_data);
      if p_data <> new_barriers then
        undo_barriers := new_barriers;
        new_barriers := p_data;
      end if;
    when 'regions' then
      perform public.vtt_validate_regions(p_data);
      if p_data <> new_regions then
        undo_regions := new_regions;
        new_regions := p_data;
      end if;
    when 'undo_fog' then
      if undo_fog is not null then
        new_fog := undo_fog;
        undo_fog := null;
      end if;
    when 'undo_barriers' then
      if undo_barriers is not null then
        new_barriers := undo_barriers;
        undo_barriers := null;
      end if;
    when 'undo_regions' then
      if undo_regions is not null then
        new_regions := undo_regions;
        undo_regions := null;
      end if;
    else raise exception 'Unknown visibility action.';
  end case;

  if new_settings <> old_settings
    or new_fog <> coalesce(current_visibility.fog, '[]') or new_barriers <> coalesce(current_visibility.barriers, '[]')
    or new_regions <> coalesce(current_visibility.regions, '[]') or undo_regions is distinct from current_visibility.previous_regions
    or undo_fog is distinct from current_visibility.previous_fog or undo_barriers is distinct from current_visibility.previous_barriers then
    collision_changed := (new_settings -> 'solidWallCollision') is distinct from (old_settings -> 'solidWallCollision');
    if not collision_changed and new_settings -> 'solidWallCollision' = 'true'::jsonb
      and new_barriers <> coalesce(current_visibility.barriers, '[]') then
      collision_changed := public.vtt_collision_walls(new_barriers) <>
        public.vtt_collision_walls(coalesce(current_visibility.barriers, '[]'));
    end if;
    insert into public.vtt_visibility (room_id, revision, settings, fog, barriers, regions, previous_fog, previous_barriers, previous_regions)
      values (p_room, room.visibility_revision + 1, new_settings, new_fog, new_barriers, new_regions, undo_fog, undo_barriers, undo_regions)
      on conflict (room_id) do update set
        revision = excluded.revision, settings = excluded.settings, fog = excluded.fog, barriers = excluded.barriers,
        regions = excluded.regions, previous_fog = excluded.previous_fog,
        previous_barriers = excluded.previous_barriers, previous_regions = excluded.previous_regions;
    update public.vtt_rooms set revision = revision + 1, visibility_revision = visibility_revision + 1,
      collision_revision = case when collision_changed then visibility_revision + 1 else collision_revision end,
      last_activity_at = clock_timestamp()
    where id = p_room returning * into room;
  end if;
  return jsonb_build_object('room', to_jsonb(room), 'visibility', jsonb_build_object(
    'room_id', p_room, 'revision', room.visibility_revision, 'settings', new_settings, 'fog', new_fog,
    'barriers', new_barriers, 'regions', new_regions, 'can_undo_fog', undo_fog is not null,
    'can_undo_barriers', undo_barriers is not null, 'can_undo_regions', undo_regions is not null
  ));
end;
$$;

create or replace function public.vtt_clean_player_name(p_name text)
returns text language sql immutable set search_path = '' as $$
  -- Match the browser's trim whitespace and reject C0 and C1 controls before trimming.
  select case when p_name ~ U&'[\0001-\001F\007F-\009F]' then null
    else nullif(btrim(p_name, U&'\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'), '')
    end;
$$;

create or replace function public.vtt_discord_name(data jsonb)
returns text language sql immutable set search_path = '' as $$
  select left(candidate.name, 64)
  from (values
    (1, data ->> 'username'),
    (2, data ->> 'preferred_username'),
    (3, data ->> 'user_name'),
    -- Supabase's Discord provider uses name for the tagged username and full_name for the bare username.
    (4, substring(data ->> 'name' from '^(.+)#(?:0|[0-9]{4})$')),
    (5, data ->> 'full_name'),
    (6, data ->> 'global_name'),
    (7, data #>> '{custom_claims,global_name}'),
    (8, data ->> 'display_name'),
    (9, data ->> 'name')
  ) fields(priority, value)
  cross join lateral (select public.vtt_clean_player_name(fields.value) as name) candidate
  where candidate.name is not null
    and lower(candidate.name) is distinct from lower(data ->> 'email')
    and candidate.name !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  order by fields.priority
  limit 1;
$$;

create or replace function public.vtt_player_identity(p_user uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', u.id,
    'name', case when discord.linked then coalesce(discord.name, fallback.guest_id)
      else coalesce(p.display_name, fallback.guest_id) end,
    'kind', case when discord.linked then 'discord' when u.is_anonymous then 'guest' else 'account' end,
    'guestId', fallback.guest_id
  )
  from auth.users u
  left join public.vtt_player_names p on p.user_id = u.id
  left join lateral (
    select true as linked, public.vtt_discord_name(i.identity_data) as name
    from auth.identities i where i.user_id = u.id and i.provider = 'discord'
    order by i.identity_data ->> 'provider_id'
    limit 1
  ) discord on true
  cross join lateral (select 'Guest ' || left(u.id::text, 8) as guest_id) fallback
  where u.id = p_user;
$$;

create or replace function public.vtt_get_player_identity()
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.vtt_player_identity(auth.uid());
$$;

create or replace function public.vtt_set_player_name(p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  player jsonb := public.vtt_player_identity(caller);
  name text := public.vtt_clean_player_name(p_name);
begin
  if (player ->> 'kind') is distinct from 'guest' then
    raise exception 'Only guests can edit their VTT display name.';
  end if;
  if name is null or char_length(name) > 24 then
    raise exception 'Enter 1 to 24 characters without control characters.';
  end if;
  if player ->> 'name' = name then return player; end if;

  insert into public.vtt_player_names as p (user_id, display_name) values (caller, name)
  on conflict (user_id) do update set display_name = excluded.display_name
    where p.display_name is distinct from excluded.display_name;
  return public.vtt_player_identity(caller);
end;
$$;

create or replace function public.vtt_member_roster(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  roster jsonb;
begin
  if not exists (
    select 1 from public.vtt_rooms r join public.vtt_members m on m.room_id = r.id
    where r.id = p_room and r.owner_id = caller and m.user_id = caller
  ) then raise exception 'Only the DM can open the room roster.'; end if;
  select coalesce(jsonb_agg(public.vtt_player_identity(m.user_id) - 'guestId' order by m.user_id), '[]') into roster
  from public.vtt_members m
  where m.room_id = p_room;
  return roster;
end;
$$;

create or replace function public.vtt_clear_member_assignments()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  room_tokens jsonb;
  sheets_changed boolean;
begin
  select tokens into room_tokens from public.vtt_rooms where id = old.room_id for update;
  if not found then return old; end if;
  update public.vtt_room_sheets set assigned_users = array_remove(assigned_users, old.user_id)
    where room_id = old.room_id and old.user_id = any(assigned_users);
  sheets_changed := found;
  if sheets_changed or exists (select 1 from jsonb_each(room_tokens) t where t.value ->> 'assignedUserId' = old.user_id::text) then
    update public.vtt_rooms set revision = revision + 1, character_revision = character_revision + sheets_changed::integer,
      tokens = (select coalesce(jsonb_object_agg(t.key, case when t.value ->> 'assignedUserId' = old.user_id::text
        then t.value - 'assignedUserId' else t.value end), '{}') from jsonb_each(room_tokens) t)
    where id = old.room_id;
  end if;
  return old;
end;
$$;

drop trigger if exists vtt_clear_member_assignments on public.vtt_members;
create trigger vtt_clear_member_assignments after delete on public.vtt_members
  for each row execute function public.vtt_clear_member_assignments();

create or replace function public.vtt_prune_chat(p_room uuid default null)
returns bigint language plpgsql set search_path = '' as $$
declare removed bigint;
begin
  -- Keep the latest 50 and any extra messages still in the request retry window.
  delete from public.vtt_chat_messages message using (
    select r.id, recent.id as keep_from
    from public.vtt_rooms r cross join lateral (
      select id from public.vtt_chat_messages where room_id = r.id order by id desc offset 49 limit 1
    ) recent
    where p_room is null or r.id = p_room
  ) threshold
  where message.room_id = threshold.id and message.id < threshold.keep_from
    and message.created_at < now() - interval '15 minutes';
  get diagnostics removed = row_count;
  delete from public.vtt_chat_receipts
  where expires_at <= now() and (p_room is null or room_id = p_room);
  return removed;
end;
$$;

create or replace function public.vtt_roll_dice_term(p_count integer, p_sides integer, p_mods text)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  faces integer[] := '{}';
  dropped boolean[] := '{}';
  exploded boolean[] := '{}';
  kept_faces integer[] := '{}';
  matching_indexes integer[] := '{}';
  ordered_indexes integer[] := '{}';
  retained_indexes integer[] := '{}';
  suffix_match text[];
  suffix_scanned text := '';
  modifier text;
  kind text;
  comparison text;
  threshold integer;
  replacement_match text[];
  replacement integer;
  requested integer;
  keep_count integer;
  drop_count integer;
  keep_high boolean;
  face integer;
  die integer;
  i integer;
  j integer;
  len integer;
begin
  for die in 1..p_count loop
    face := 1 + floor(random() * p_sides)::integer;
    faces := array_append(faces, face);
    dropped := array_append(dropped, false);
    exploded := array_append(exploded, false);
  end loop;

  for suffix_match in
    select regexp_matches(coalesce(p_mods, ''), '(d[hl][0-9]*|k[hl][0-9]*|!!|!|r[0-9]{1,4}[<>][0-9]{1,4}|(ro|rr|ra)[<>][0-9]+)', 'gi')
  loop
    modifier := lower(suffix_match[1]);
    suffix_scanned := suffix_scanned || suffix_match[1];

    if left(modifier, 2) in ('kh', 'kl') then
      requested := coalesce(nullif(substr(modifier, 3), '')::integer, 1);
      keep_high := left(modifier, 2) = 'kh';
      retained_indexes := '{}';
      for i in 1..cardinality(faces) loop
        if not dropped[i] then retained_indexes := array_append(retained_indexes, i); end if;
      end loop;
      if keep_high then
        select array_agg(item.face_index order by faces[item.face_index] desc, item.face_index) into ordered_indexes
          from unnest(retained_indexes) as item(face_index);
      else
        select array_agg(item.face_index order by faces[item.face_index] asc, item.face_index) into ordered_indexes
          from unnest(retained_indexes) as item(face_index);
      end if;
      ordered_indexes := coalesce(ordered_indexes, '{}');
      for i in 1..cardinality(retained_indexes) loop dropped[retained_indexes[i]] := true; end loop;
      keep_count := least(cardinality(retained_indexes), greatest(1, requested));
      for i in 1..keep_count loop dropped[ordered_indexes[i]] := false; end loop;
    elsif left(modifier, 2) in ('dh', 'dl') then
      requested := coalesce(nullif(substr(modifier, 3), '')::integer, 1);
      retained_indexes := '{}';
      for i in 1..cardinality(faces) loop
        if not dropped[i] then retained_indexes := array_append(retained_indexes, i); end if;
      end loop;
      if left(modifier, 2) = 'dh' then
        select array_agg(item.face_index order by faces[item.face_index] desc, item.face_index) into ordered_indexes
          from unnest(retained_indexes) as item(face_index);
      else
        select array_agg(item.face_index order by faces[item.face_index] asc, item.face_index) into ordered_indexes
          from unnest(retained_indexes) as item(face_index);
      end if;
      ordered_indexes := coalesce(ordered_indexes, '{}');
      drop_count := least(cardinality(retained_indexes), greatest(0, requested));
      for i in 1..drop_count loop dropped[ordered_indexes[i]] := true; end loop;
    elsif modifier = '!' then
      loop
        matching_indexes := '{}';
        len := cardinality(faces);
        for i in 1..len loop
          if not dropped[i] and not exploded[i] and faces[i] = p_sides then
            matching_indexes := array_append(matching_indexes, i);
          end if;
        end loop;
        exit when cardinality(matching_indexes) = 0;
        for j in 1..cardinality(matching_indexes) loop
          i := matching_indexes[j];
          exploded[i] := true;
          face := 1 + floor(random() * p_sides)::integer;
          faces := array_append(faces, face);
          dropped := array_append(dropped, false);
          exploded := array_append(exploded, false);
        end loop;
      end loop;
    elsif modifier = '!!' then
      len := cardinality(faces);
      for i in 1..len loop
        if not dropped[i] and not exploded[i] and faces[i] = p_sides then
          exploded[i] := true;
          face := 1 + floor(random() * p_sides)::integer;
          faces := array_append(faces, face);
          dropped := array_append(dropped, false);
          exploded := array_append(exploded, false);
        end if;
      end loop;
    else
      replacement_match := regexp_match(modifier, '^r([0-9]{1,4})([<>])([0-9]{1,4})$');
      if replacement_match is not null then
        replacement := replacement_match[1]::integer;
        comparison := replacement_match[2];
        threshold := replacement_match[3]::integer;
        for i in 1..cardinality(faces) loop
          if not dropped[i] and (
            (comparison = '<' and faces[i] < threshold) or (comparison = '>' and faces[i] > threshold)
          ) then faces[i] := replacement; end if;
        end loop;
      else
        kind := left(modifier, 2);
        comparison := substr(modifier, 3, 1);
        threshold := substr(modifier, 4)::integer;
        if kind = 'ro' then
          for i in 1..cardinality(faces) loop
            if not dropped[i] and (
              (comparison = '<' and faces[i] < threshold) or (comparison = '>' and faces[i] > threshold)
            ) then
              dropped[i] := true;
              face := 1 + floor(random() * p_sides)::integer;
              faces := array_append(faces, face);
              dropped := array_append(dropped, false);
              exploded := array_append(exploded, false);
              exit;
            end if;
          end loop;
        elsif kind = 'rr' then
          matching_indexes := '{}';
          len := cardinality(faces);
          for i in 1..len loop
            if not dropped[i] and (
              (comparison = '<' and faces[i] < threshold) or (comparison = '>' and faces[i] > threshold)
            ) then matching_indexes := array_append(matching_indexes, i); end if;
          end loop;
          for j in 1..cardinality(matching_indexes) loop
            i := matching_indexes[j];
            dropped[i] := true;
            face := 1 + floor(random() * p_sides)::integer;
            faces := array_append(faces, face);
            dropped := array_append(dropped, false);
            exploded := array_append(exploded, false);
          end loop;
        elsif kind = 'ra' then
          loop
            matching_indexes := '{}';
            len := cardinality(faces);
            for i in 1..len loop
              if not dropped[i] and (
                (comparison = '<' and faces[i] < threshold) or (comparison = '>' and faces[i] > threshold)
              ) then matching_indexes := array_append(matching_indexes, i); end if;
            end loop;
            exit when cardinality(matching_indexes) = 0;
            for j in 1..cardinality(matching_indexes) loop
              i := matching_indexes[j];
              dropped[i] := true;
              face := 1 + floor(random() * p_sides)::integer;
              faces := array_append(faces, face);
              dropped := array_append(dropped, false);
              exploded := array_append(exploded, false);
            end loop;
          end loop;
        end if;
      end if;
    end if;
  end loop;

  if lower(suffix_scanned) <> lower(coalesce(p_mods, '')) then
    raise exception 'Unsupported dice modifier.' using errcode = '22023';
  end if;

  for i in 1..cardinality(faces) loop
    if not dropped[i] then kept_faces := array_append(kept_faces, faces[i]); end if;
  end loop;
  return jsonb_build_object('faces', to_jsonb(faces), 'keptFaces', to_jsonb(kept_faces));
end;
$$;

create or replace function public.vtt_roll_formula(p_formula text)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  formula text := regexp_replace(coalesce(p_formula, ''), '[[:space:]]', '', 'g');
  part text[];
  body text;
  consumed text := '';
  sign integer;
  dice_match text[];
  dice_count integer;
  sides integer;
  dice_mods text;
  keep_kind text;
  keep_match text[];
  drop_match text[];
  keep_count integer;
  drop_count integer;
  dice_faces integer[];
  kept_faces integer[];
  roll_result jsonb;
  term_total integer;
  roll_total bigint := 0;
  total_dice integer := 0;
  term_count integer := 0;
  first_sides integer;
  uniform_sides boolean := true;
  hide_details boolean := false;
  terms jsonb := '[]'::jsonb;
  all_faces integer[] := '{}';
  suffix_pattern text := '(d[hl][0-9]{0,3}|k[hl][0-9]{0,3}|!!|!|r[0-9]{1,4}[<>][0-9]{1,4}|(ro|rr|ra)[<>][0-9]{1,4})*';
  dice_term_pattern text := '[0-9]{0,3}d[0-9]{1,4}' || suffix_pattern;
  full_term_pattern text := '(' || dice_term_pattern || '|[0-9]{1,7})';
  scan_pattern text;
begin
  hide_details := formula ~ '\[\[([^]]+)\]\]';
  formula := regexp_replace(formula, '\[\[([^]]+)\]\]', '\1', 'g');
  if char_length(formula) not between 1 and 200 then
    raise exception 'Character rolls can contain 1 to 200 characters.' using errcode = '22023';
  end if;
  scan_pattern := '([+-]?)' || full_term_pattern;
  for part in select regexp_matches(formula, scan_pattern, 'gi') loop
    term_count := term_count + 1;
    if term_count > 12 then raise exception 'Character rolls can contain up to 12 terms.' using errcode = '22023'; end if;
    consumed := consumed || part[1] || part[2];
    sign := case when part[1] = '-' then -1 else 1 end;
    body := part[2];
    if body ~* 'd' then
      dice_match := regexp_match(body, '^([0-9]{0,3})d([0-9]{1,4})(.*)$', 'i');
      dice_count := coalesce(nullif(dice_match[1], '')::integer, 1);
      sides := dice_match[2]::integer;
      dice_mods := coalesce(dice_match[3], '');
      keep_match := regexp_match(dice_mods, 'k[hl]([0-9]+)', 'i');
      if keep_match is not null then
        keep_count := keep_match[1]::integer;
        if keep_count not between 1 and dice_count then
          raise exception 'Roll 1 to 100 dice with 2 to 1,000 sides.' using errcode = '22023';
        end if;
      end if;
      drop_match := regexp_match(dice_mods, 'd[hl]([0-9]*)', 'i');
      if drop_match is not null then
        drop_count := coalesce(nullif(drop_match[1], '')::integer, 1);
        if drop_count < 1 then
          raise exception 'Drop count must be at least one.' using errcode = '22023';
        end if;
      end if;
      if dice_count not between 1 and 100 or sides not between 2 and 1000 then
        raise exception 'Roll 1 to 100 dice with 2 to 1,000 sides.' using errcode = '22023';
      end if;
      if dice_mods ~* 'kh' then keep_kind := 'h';
      elsif dice_mods ~* 'kl' then keep_kind := 'l';
      else keep_kind := null;
      end if;

      roll_result := public.vtt_roll_dice_term(dice_count, sides, dice_mods);
      select array_agg(value::integer) into dice_faces
        from jsonb_array_elements_text(roll_result -> 'faces') as rolled(value);
      select array_agg(value::integer) into kept_faces
        from jsonb_array_elements_text(roll_result -> 'keptFaces') as rolled(value);
      kept_faces := coalesce(kept_faces, '{}');
      dice_faces := coalesce(dice_faces, '{}');
      select coalesce(sum(value), 0)::integer into term_total from unnest(kept_faces) as kept(value);
      roll_total := roll_total + sign * term_total;
      total_dice := total_dice + cardinality(dice_faces);
      all_faces := all_faces || dice_faces;
      if first_sides is null then first_sides := sides;
      elsif first_sides <> sides then uniform_sides := false;
      end if;
      terms := terms || jsonb_build_array(jsonb_build_object(
        'sign', sign, 'count', dice_count, 'sides', sides, 'faces', dice_faces,
        'keptFaces', kept_faces, 'keep', keep_kind, 'total', term_total
      ));
    else
      term_total := body::integer;
      roll_total := roll_total + sign * term_total;
      terms := terms || jsonb_build_array(jsonb_build_object('sign', sign, 'modifier', term_total));
    end if;
  end loop;

  if lower(consumed) <> lower(formula) or char_length(consumed) <> char_length(formula) then
    raise exception 'Invalid character roll.' using errcode = '22023';
  end if;
  if total_dice = 0 then raise exception 'A character roll must include at least one die.' using errcode = '22023'; end if;
  return jsonb_build_object(
    'formula', formula, 'total', roll_total, 'terms', terms, 'count', total_dice,
    'sides', case when uniform_sides then first_sides end,
    'faces', case when uniform_sides then to_jsonb(all_faces) else '[]'::jsonb end,
    'hideDetails', hide_details
  );
end;
$$;

create or replace function public.vtt_chronicles_snapshot(p_room uuid, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  board public.vtt_rooms%rowtype;
  state jsonb;
  visible boolean;
  event_list jsonb := '[]'::jsonb;
begin
  select * into board from public.vtt_rooms where id = p_room;
  if not found or not exists (select 1 from public.vtt_members where room_id = p_room and user_id = p_user) then
    raise exception 'Join the room to access Chronicles.' using errcode = '42501';
  end if;
  select chronicles.state into state from public.vtt_chronicles chronicles where room_id = p_room;
  state := coalesce(state, '{"tracking":false,"campaign":"","battle":"","accessUserIds":[],"startImage":null,"endImage":null}'::jsonb);
  visible := board.owner_id = p_user or coalesce(state -> 'accessUserIds' ? p_user::text, false);
  if visible then
    select coalesce(jsonb_agg((to_jsonb(chronicle_event) - 'actor_id') order by chronicle_event.created_at, chronicle_event.id), '[]'::jsonb)
      into event_list from public.vtt_chronicles_events chronicle_event
      where chronicle_event.room_id = p_room
        and (state ->> 'battleId' is null or chronicle_event.battle_id = (state ->> 'battleId')::uuid);
  end if;
  return jsonb_build_object(
    'visible', visible,
    'tracking', case when visible then coalesce(state -> 'tracking', 'false'::jsonb) else 'false'::jsonb end,
    'campaign', case when visible then coalesce(state -> 'campaign', '""'::jsonb) else '""'::jsonb end,
    'battle', case when visible then coalesce(state -> 'battle', '""'::jsonb) else '""'::jsonb end,
    'startImage', case when visible then state -> 'startImage' else 'null'::jsonb end,
    'endImage', case when visible then state -> 'endImage' else 'null'::jsonb end,
    'events', event_list,
    'accessUserIds', case when board.owner_id = p_user then coalesce(state -> 'accessUserIds', '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

create or replace function public.vtt_record_chronicles_event(
  p_room uuid, p_actor uuid, p_character text, p_label text, p_formula text, p_roll jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  state jsonb;
  room_state public.vtt_rooms%rowtype;
  character_name text := nullif(btrim(coalesce(p_character, '')), '');
  actor_name text;
  battle_id uuid;
  saved_event public.vtt_chronicles_events%rowtype;
  safe_roll jsonb := p_roll;
begin
  select * into room_state from public.vtt_rooms where id = p_room;
  if not found then return null; end if;
  select chronicles.state into state from public.vtt_chronicles chronicles where room_id = p_room;
  if coalesce((state ->> 'tracking')::boolean, false) is not true then return null; end if;
  battle_id := nullif(state ->> 'battleId', '')::uuid;
  if character_name is null then
    select token.value ->> 'label' into character_name
    from jsonb_each(room_state.tokens) token
    where token.value ->> 'assignedUserId' = p_actor::text
    order by token.key limit 1;
  end if;
  actor_name := left(public.vtt_player_identity(p_actor) ->> 'name', 80);
  if p_roll ->> 'hideDetails' = 'true' then
    safe_roll := p_roll - array['formula', 'terms', 'faces', 'count', 'sides'];
  end if;
  insert into public.vtt_chronicles_events
    (room_id, battle_id, actor_id, actor_name, character, round, label, formula, total, roll,
      roll_context, effect_context, amount)
  values (
    p_room, battle_id, p_actor, coalesce(actor_name, 'Player'),
    left(character_name, 100),
    greatest(1, least(10000, coalesce((room_state.initiative ->> 'round')::integer, 1))),
    left(coalesce(nullif(btrim(p_label), ''), 'Roll'), 100),
    case when p_roll ->> 'hideDetails' = 'true' then null else nullif(left(coalesce(p_formula, ''), 200), '') end,
    p_roll -> 'total', safe_roll,
    case
      when coalesce(p_label, '') ~* 'DC[[:space:]]+[0-9]+.*saving throw' then 'spell'
      when coalesce(p_label, '') ~* 'saving throw' then 'misc'
      else null
    end,
    case
      when coalesce(p_label, '') ~* 'damage([[:space:]]+[0-9]+)?$' then 'damage'
      when coalesce(p_label, '') ~* 'heal(ing)?$' then 'healing'
      else null
    end,
    case
      when coalesce(p_label, '') ~* 'damage([[:space:]]+[0-9]+)?$'
        or coalesce(p_label, '') ~* 'heal(ing)?$'
      then greatest(0, (p_roll ->> 'total')::numeric)
      else null
    end
  )
  returning * into saved_event;
  return to_jsonb(saved_event);
end;
$$;

create or replace function public.vtt_chronicles_read(p_room uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Sign in to access Chronicles.' using errcode = '42501'; end if;
  return public.vtt_chronicles_snapshot(p_room, caller);
end;
$$;

create or replace function public.vtt_chronicles_change(p_room uuid, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  board public.vtt_rooms%rowtype;
  chronicles public.vtt_chronicles%rowtype;
  next_state jsonb;
  ids jsonb;
  event_id uuid;
  round_value integer;
  amount_value numeric;
  category text;
  character_name text;
  image_path text;
begin
  if caller is null or jsonb_typeof(p_data) is distinct from 'object' then
    raise exception 'Invalid Chronicles request.' using errcode = '22023';
  end if;
  select * into board from public.vtt_rooms where id = p_room for update;
  if not found or not exists (select 1 from public.vtt_members where room_id = p_room and user_id = caller) then
    raise exception 'Join the room to access Chronicles.' using errcode = '42501';
  end if;
  insert into public.vtt_chronicles (room_id) values (p_room) on conflict (room_id) do nothing;
  select * into chronicles from public.vtt_chronicles where room_id = p_room for update;
  next_state := chronicles.state;

  if p_action = 'edit' then
    if board.owner_id <> caller and not coalesce(next_state -> 'accessUserIds' ? caller::text, false) then
      raise exception 'The DM has not granted you access to edit Chronicles.' using errcode = '42501';
    end if;
    if coalesce(p_data ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Choose a valid Chronicles event.' using errcode = '22023';
    end if;
    event_id := (p_data ->> 'id')::uuid;
    if p_data ? 'round' then
      if coalesce(p_data ->> 'round', '') !~ '^[0-9]{1,5}$' then raise exception 'Round must be a whole number from 1 to 10,000.' using errcode = '22023'; end if;
      round_value := (p_data ->> 'round')::integer;
      if round_value not between 1 and 10000 then raise exception 'Round must be a whole number from 1 to 10,000.' using errcode = '22023'; end if;
    end if;
    if p_data ? 'character' then
      character_name := nullif(btrim(p_data ->> 'character'), '');
      if char_length(coalesce(character_name, '')) > 100 then raise exception 'Character names must be 100 characters or fewer.' using errcode = '22023'; end if;
    end if;
    foreach category in array array['rollContext', 'effectContext'] loop
      if p_data ? category and nullif(p_data ->> category, '') is not null then
        if category = 'rollContext' and p_data ->> category not in ('attack', 'spell', 'misc', 'none') then
          raise exception 'Choose a supported roll context.' using errcode = '22023';
        elsif category = 'effectContext' and p_data ->> category not in ('damage', 'healing', 'misc', 'none') then
          raise exception 'Choose a supported effect context.' using errcode = '22023';
        end if;
      end if;
    end loop;
    if p_data ? 'amount' and jsonb_typeof(p_data -> 'amount') <> 'null' then
      if jsonb_typeof(p_data -> 'amount') <> 'number' then raise exception 'Damage or healing must be a finite number.' using errcode = '22023'; end if;
      amount_value := (p_data ->> 'amount')::numeric;
      if amount_value < 0 or amount_value > 1000000000 then raise exception 'Damage or healing must be between 0 and 1,000,000,000.' using errcode = '22023'; end if;
    end if;
    update public.vtt_chronicles_events chronicle_event set
      round = case when p_data ? 'round' then round_value else chronicle_event.round end,
      character = case when p_data ? 'character' then character_name else chronicle_event.character end,
      roll_context = case when p_data ? 'rollContext' then nullif(p_data ->> 'rollContext', '') else chronicle_event.roll_context end,
      effect_context = case when p_data ? 'effectContext' then nullif(p_data ->> 'effectContext', '') else chronicle_event.effect_context end,
      amount = case when p_data ? 'amount' then amount_value else chronicle_event.amount end
    where chronicle_event.id = event_id and chronicle_event.room_id = p_room;
    if not found then raise exception 'This Chronicles event no longer exists.' using errcode = 'P0002'; end if;
  elsif p_action = 'metadata' then
    if board.owner_id <> caller then raise exception 'Only the DM can edit Chronicles settings.' using errcode = '42501'; end if;
    if char_length(btrim(coalesce(p_data ->> 'campaign', ''))) not between 1 and 100
      or char_length(btrim(coalesce(p_data ->> 'battle', ''))) not between 1 and 100 then
      raise exception 'Campaign and battle names must each be 1 to 100 characters.' using errcode = '22023';
    end if;
    next_state := next_state || jsonb_build_object('campaign', btrim(p_data ->> 'campaign'), 'battle', btrim(p_data ->> 'battle'));
  elsif p_action = 'access' then
    if board.owner_id <> caller then raise exception 'Only the DM can change Chronicles access.' using errcode = '42501'; end if;
    ids := p_data -> 'userIds';
    if jsonb_typeof(ids) is distinct from 'array' then
      raise exception 'Choose room members to grant access.' using errcode = '22023';
    end if;
    if jsonb_array_length(ids) > 100 then raise exception 'Choose up to 100 room members.' using errcode = '22023'; end if;
    if exists (
      select 1 from jsonb_array_elements_text(ids) chosen(user_id)
      where chosen.user_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or not exists (select 1 from public.vtt_members member where member.room_id = p_room and member.user_id::text = chosen.user_id)
    ) then raise exception 'Chronicles access can only be granted to current room members.' using errcode = '22023'; end if;
    next_state := jsonb_set(next_state, '{accessUserIds}', coalesce((
      select jsonb_agg(chosen.user_id order by chosen.user_id)
      from jsonb_array_elements_text(ids) chosen(user_id)
      where chosen.user_id <> board.owner_id::text
    ), '[]'::jsonb));
  elsif p_action = 'tracking' then
    if board.owner_id <> caller then raise exception 'Only the DM can control Chronicles tracking.' using errcode = '42501'; end if;
    if jsonb_typeof(p_data -> 'enabled') is distinct from 'boolean' then raise exception 'Choose whether Chronicles tracking is on.' using errcode = '22023'; end if;
    next_state := next_state || jsonb_build_object('tracking', p_data -> 'enabled');
    if p_data ? 'campaign' then next_state := next_state || jsonb_build_object('campaign', left(btrim(p_data ->> 'campaign'), 100)); end if;
    if p_data ? 'battle' then next_state := next_state || jsonb_build_object('battle', left(btrim(p_data ->> 'battle'), 100)); end if;
    if p_data ->> 'enabled' = 'true' then
      if char_length(btrim(coalesce(p_data ->> 'campaign', next_state ->> 'campaign', ''))) = 0
        or char_length(btrim(coalesce(p_data ->> 'battle', next_state ->> 'battle', ''))) = 0 then
        raise exception 'Enter campaign and battle names before tracking.' using errcode = '22023';
      end if;
      image_path := nullif(p_data ->> 'startImage', '');
      if image_path is not null and (
        image_path not like (p_room::text || '/%')
        or not exists (
          select 1 from public.vtt_media_objects media
          where media.path = image_path and media.owner_id = caller::text
        )
      ) then
        raise exception 'The battle image must be an uploaded image owned by this room''s DM.' using errcode = '22023';
      end if;
      next_state := jsonb_set(next_state, '{startImage}', coalesce(to_jsonb(image_path), 'null'::jsonb));
      next_state := jsonb_set(next_state, '{endImage}', 'null'::jsonb);
    end if;
  else
    raise exception 'Unsupported Chronicles action.' using errcode = '22023';
  end if;
  update public.vtt_chronicles as c set state = next_state where c.room_id = p_room;
  return public.vtt_chronicles_snapshot(p_room, caller);
end;
$$;

create or replace function public.vtt_post_chat(p_room uuid, p_request uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  entry public.vtt_chat_messages%rowtype;
  activity_at timestamptz;
  pruned_at timestamptz;
  prune_due boolean;
  name text;
  message text := regexp_replace(p_body, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  dice text[];
  result jsonb;
begin
  if caller is null or not exists (
    select 1 from public.vtt_members where room_id = p_room and user_id = caller
  ) then
    raise exception 'Join the room to use chat.';
  end if;
  if p_request is null then raise exception 'Missing message ID.'; end if;
  select last_activity_at, chat_pruned_at into activity_at, pruned_at
    from public.vtt_rooms where id = p_room for no key update;
  if not found then raise exception 'This room is no longer available.'; end if;
  select * into entry from public.vtt_chat_messages where room_id = p_room and request_id = p_request;
  if found then return to_jsonb(entry); end if;
  if exists (select 1 from public.vtt_chat_receipts
    where room_id = p_room and request_id = p_request and expires_at > now()) then
    return jsonb_build_object('cleared', true);
  end if;
  if message is null or char_length(message) not between 1 and 300 then
    raise exception 'Enter a message of 1 to 300 characters.';
  end if;

  if message ~* '^/roll([[:space:]]|$)' then
    dice := regexp_match(message, '^/roll[[:space:]]+(.+)$', 'i');
    if dice is null then raise exception 'Enter /roll followed by a dice formula.' using errcode = '22023'; end if;
    result := public.vtt_roll_formula(dice[1]) || jsonb_build_object('kind', 'scripted');
  end if;

  name := left(public.vtt_player_identity(caller) ->> 'name', 24);
  insert into public.vtt_chat_messages (room_id, request_id, display_name, body, roll, created_at)
  values (p_room, p_request, name, message, result, clock_timestamp())
  returning * into entry;
  if result is not null then
    perform public.vtt_record_chronicles_event(p_room, caller, null, 'Room roll', dice[1], result);
  end if;
  prune_due := pruned_at is null or pruned_at <= entry.created_at - interval '10 minutes';
  if prune_due then perform public.vtt_prune_chat(p_room); end if;
  if prune_due or activity_at is null or activity_at <= entry.created_at - interval '1 minute' then
    update public.vtt_rooms set last_activity_at = entry.created_at,
      chat_pruned_at = case when prune_due then entry.created_at else pruned_at end
    where id = p_room;
  end if;
  return to_jsonb(entry);
end;
$$;

create or replace function public.vtt_post_character_roll(
  p_room uuid, p_request uuid, p_formula text, p_label text, p_character_name text,
  p_roll_context text, p_effect_context text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  entry public.vtt_chat_messages%rowtype;
  actor_name text;
  activity_at timestamptz;
  pruned_at timestamptz;
  prune_due boolean;
  event_record jsonb;
  formula text := regexp_replace(coalesce(p_formula, ''), '[[:space:]]', '', 'g');
  roll_data jsonb;
  character_name text := btrim(coalesce(p_character_name, ''));
  label text := btrim(coalesce(p_label, ''));
begin
  if caller is null or not exists (
    select 1 from public.vtt_members where room_id = p_room and user_id = caller
  ) then raise exception 'Join the room to use chat.'; end if;
  if p_request is null then raise exception 'Missing message ID.'; end if;

  select last_activity_at, chat_pruned_at into activity_at, pruned_at
    from public.vtt_rooms where id = p_room for no key update;
  if not found then raise exception 'This room is no longer available.'; end if;
  select * into entry from public.vtt_chat_messages where room_id = p_room and request_id = p_request;
  if found then return to_jsonb(entry); end if;
  if exists (select 1 from public.vtt_chat_receipts
    where room_id = p_room and request_id = p_request and expires_at > now()) then
    return jsonb_build_object('cleared', true);
  end if;
  if char_length(formula) not between 1 and 200
    or char_length(label) not between 1 and 100
    or char_length(character_name) not between 1 and 160 then
    raise exception 'Invalid character roll.' using errcode = '22023';
  end if;
  if p_roll_context is not null and p_roll_context not in ('attack', 'spell', 'misc', 'none') then
    raise exception 'Invalid character roll context.' using errcode = '22023';
  end if;
  if p_effect_context is not null and p_effect_context not in ('damage', 'healing', 'misc', 'none') then
    raise exception 'Invalid character effect context.' using errcode = '22023';
  end if;
  actor_name := left(public.vtt_player_identity(caller) ->> 'name', 24);
  roll_data := public.vtt_roll_formula(formula) ||
    jsonb_build_object('kind', 'character', 'character', character_name, 'label', label);
  insert into public.vtt_chat_messages (room_id, request_id, display_name, body, roll, created_at)
  values (p_room, p_request, actor_name, label, roll_data, clock_timestamp())
  returning * into entry;
  event_record := public.vtt_record_chronicles_event(p_room, caller, character_name, label, formula, roll_data);
  if event_record is not null then
    update public.vtt_chronicles_events chronicle_event set
      roll_context = coalesce(p_roll_context, chronicle_event.roll_context),
      effect_context = coalesce(p_effect_context, chronicle_event.effect_context),
      amount = case when p_effect_context in ('damage', 'healing')
        then greatest(0, (roll_data ->> 'total')::numeric) else chronicle_event.amount end
    where chronicle_event.id = (event_record ->> 'id')::uuid;
  end if;
  prune_due := pruned_at is null or pruned_at <= entry.created_at - interval '10 minutes';
  if prune_due then perform public.vtt_prune_chat(p_room); end if;
  if prune_due or activity_at is null or activity_at <= entry.created_at - interval '1 minute' then
    update public.vtt_rooms set last_activity_at = entry.created_at,
      chat_pruned_at = case when prune_due then entry.created_at else pruned_at end
    where id = p_room;
  end if;
  return to_jsonb(entry);
end;
$$;

create or replace function public.vtt_post_character_roll(
  p_room uuid, p_request uuid, p_formula text, p_label text, p_character_name text
)
returns jsonb language sql security definer set search_path = '' as $$
  select public.vtt_post_character_roll(p_room, p_request, p_formula, p_label, p_character_name, null, null);
$$;

-- Preserve cached clients during the frontend update. All authors come from the authenticated session.
create or replace function public.vtt_post_chat(p_room uuid, p_request uuid, p_name text, p_body text)
returns jsonb language sql set search_path = '' as $$
  select public.vtt_post_chat(p_room, p_request, p_body);
$$;

create or replace function public.vtt_clear_chat(p_room uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  room public.vtt_rooms%rowtype;
  cleared_through bigint;
begin
  select * into room from public.vtt_rooms where id = p_room and owner_id = caller for no key update;
  if not found then raise exception 'Only the DM can clear this room’s chat.'; end if;
  select max(id) into cleared_through from public.vtt_chat_messages where room_id = p_room;
  if cleared_through is null then return to_jsonb(room); end if;

  with cleared as (
    delete from public.vtt_chat_messages where room_id = p_room returning request_id, created_at
  )
  insert into public.vtt_chat_receipts (room_id, request_id, expires_at)
  select p_room, request_id, created_at + interval '15 minutes'
  from cleared where created_at > now() - interval '15 minutes'
  on conflict (room_id, request_id) do nothing;

  update public.vtt_rooms set chat_cleared_through = greatest(chat_cleared_through, cleared_through),
    revision = revision + 1, last_activity_at = clock_timestamp()
  where id = p_room returning * into room;
  return to_jsonb(room);
end;
$$;

create or replace function public.vtt_management()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  rooms jsonb;
  maps jsonb;
  usage jsonb;
begin
  if caller is null then raise exception 'Sign in to manage shared resources.'; end if;

  with single_room_files as (
    select min(ref.room_id::text)::uuid as room_id, max(o.bytes) as bytes
    from public.vtt_media_references ref join public.vtt_media_objects o on o.path = ref.path
    where o.owner_id = caller::text
    group by o.id having bool_and(ref.room_id is not null) and count(distinct ref.room_id) = 1
  ), reclaimable as (
    select room_id, count(*) as files, sum(bytes) as bytes from single_room_files group by room_id
  )
  select coalesce(jsonb_agg(to_jsonb(summary) order by last_activity_at desc nulls last, id), '[]')
  into rooms from (
    select r.id, r.created_at, coalesce(r.map ->> 'name', r.attachments -> 0 ->> 'name') as map_name,
      greatest(r.last_activity_at, (select created_at from public.vtt_chat_messages
        where room_id = r.id order by id desc limit 1)) as last_activity_at,
      (select count(*) from public.vtt_members where room_id = r.id) as members,
      (select count(*) from jsonb_object_keys(r.tokens)) as tokens,
      coalesce(clean.files, 0) as reclaimable_files, coalesce(clean.bytes, 0) as reclaimable_bytes
    from public.vtt_rooms r left join reclaimable clean on clean.room_id = r.id
    where r.owner_id = caller
  ) summary;

  select coalesce(jsonb_agg(to_jsonb(summary) order by created_at desc, path), '[]')
  into maps from (
    select m.path, m.name, coalesce(o.created_at, m.created_at) as created_at, o.bytes, o.mime_type,
      exists (select 1 from public.vtt_media_references where path = m.path and room_id is not null) as in_use
    from public.vtt_maps m left join public.vtt_media_objects o on o.path = m.path and o.owner_id = caller::text
    where m.owner_id = caller
  ) summary;

  with owned as materialized (select * from public.vtt_media_objects where owner_id = caller::text),
  refs as (
    select ref.path, bool_or(ref.kind = 'portrait') as portrait
    from public.vtt_media_references ref join owned o on o.path = ref.path group by ref.path
  ), stats as (
    select count(*) as files, coalesce(sum(o.bytes), 0) as bytes,
      coalesce(sum(o.bytes) filter (where mime_type like 'image/%'), 0) as image_bytes,
      coalesce(sum(o.bytes) filter (where mime_type like 'video/%'), 0) as video_bytes,
      coalesce(sum(o.bytes) filter (where refs.portrait), 0) as portrait_bytes,
      coalesce(sum(o.bytes) filter (where refs.path is null), 0) as unused_bytes,
      count(*) filter (where refs.path is null and o.created_at <= now() - interval '24 hours') as eligible_files,
      coalesce(sum(o.bytes) filter (where refs.path is null and o.created_at <= now() - interval '24 hours'), 0) as eligible_bytes,
      count(d.object_id) as pending_files
    from owned o left join refs on refs.path = o.path
    left join public.vtt_media_deletions d on d.path = o.path and d.object_id = o.id
  )
  select to_jsonb(stats) into usage from stats;

  return jsonb_build_object('rooms', rooms, 'maps', maps, 'storage', usage);
end;
$$;

-- Internal only. Call in a transaction holding the media lock, after removing any intended references.
create or replace function public.vtt_reserve_media(p_owner uuid, p_paths text[], p_cutoff timestamptz)
returns text[] language plpgsql set search_path = '' as $$
declare paths text[];
begin
  if not public.vtt_media_is_unversioned() then
    raise exception 'This bucket retains file versions. Use administrator Storage tools to remove versions.';
  end if;
  with reserved as (
    insert into public.vtt_media_deletions (path, owner_id, object_id)
    select o.path, p_owner, o.id from public.vtt_media_objects o
    where o.owner_id = p_owner::text and (p_paths is null or o.path = any(p_paths))
      and (p_cutoff is null or o.created_at <= p_cutoff)
      and not exists (select 1 from public.vtt_media_references ref where ref.path = o.path)
    on conflict (path) do update set object_id = excluded.object_id
      where vtt_media_deletions.owner_id = excluded.owner_id
    returning path
  )
  select coalesce(array_agg(path order by path), array[]::text[]) into paths from reserved;
  return paths;
end;
$$;

create or replace function public.vtt_remove_room(p_room uuid, p_remove_media boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  candidates text[] := '{}';
begin
  if caller is null or p_room is null then raise exception 'Choose a room you own.'; end if;
  perform public.vtt_lock_media();
  perform 1 from public.vtt_rooms where id = p_room and owner_id = caller for update;
  if not found then raise exception 'This room is unavailable or you do not own it.'; end if;
  if p_remove_media then
    select coalesce(array_agg(distinct path), '{}') into candidates
    from public.vtt_media_references where room_id = p_room;
  end if;
  delete from public.vtt_rooms where id = p_room and owner_id = caller;
  if p_remove_media then
    candidates := public.vtt_reserve_media(caller, candidates, null);
  end if;
  return jsonb_build_object('rooms_deleted', 1, 'paths', candidates);
end;
$$;

create or replace function public.vtt_delete_room(p_room uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select public.vtt_remove_room(p_room, false);
$$;

create or replace function public.vtt_delete_room_with_media(p_room uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select public.vtt_remove_room(p_room, true);
$$;

create or replace function public.vtt_delete_owned_rooms()
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  removed bigint;
begin
  if caller is null then raise exception 'Sign in to manage rooms.'; end if;
  perform public.vtt_lock_media();
  delete from public.vtt_rooms where owner_id = caller;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

-- Internal only. Remove references to authorized assets while holding the media lock.
create or replace function public.vtt_detach_media(p_paths text[])
returns bigint language plpgsql set search_path = '' as $$
declare
  room public.vtt_rooms%rowtype;
  next_map jsonb;
  next_attachments jsonb;
  next_tokens jsonb;
  layout_changed boolean;
  rooms_updated bigint := 0;
begin
  for room in
    select r.* from public.vtt_rooms r
    where r.id in (select room_id from public.vtt_media_references where path = any(p_paths))
    for update
  loop
    next_map := case when room.map ->> 'path' = any(p_paths) then null else room.map end;
    select coalesce(jsonb_agg(value order by ordinality), '[]') into next_attachments
    from jsonb_array_elements(room.attachments) with ordinality
    where not (value ->> 'path' = any(p_paths));
    layout_changed := next_map is distinct from room.map or next_attachments <> room.attachments;
    select coalesce(jsonb_object_agg(key, case
      when value ->> 'imagePath' = any(p_paths) then value || jsonb_build_object('imagePath', null)
      else value end), '{}') into next_tokens from jsonb_each(room.tokens);
    if layout_changed then
      next_tokens := public.vtt_fit_tokens(next_tokens, room.grid, next_map, next_attachments, room.map, room.attachments);
    end if;
    update public.vtt_rooms set map = next_map, attachments = next_attachments, tokens = next_tokens,
      geometry_version = room.geometry_version + (layout_changed::integer),
      revision = room.revision + 1, last_activity_at = clock_timestamp()
    where id = room.id;
    rooms_updated := rooms_updated + 1;
  end loop;
  return rooms_updated;
end;
$$;

-- NULL selects the entire owned library. Only the explicit full clear may detach active maps.
create or replace function public.vtt_delete_saved_maps(p_paths text[], p_include_active boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  removed text[];
  skipped bigint;
  rooms_updated bigint := 0;
begin
  if caller is null then raise exception 'Sign in to manage saved maps.'; end if;
  if p_include_active is null or (p_include_active and p_paths is not null) then
    raise exception 'Active maps can only be removed through a full library clear.';
  end if;
  perform public.vtt_lock_media();
  with selected as (
    select m.path, exists (select 1 from public.vtt_media_references
      where path = m.path and room_id is not null) as in_use,
      p_include_active and not exists (select 1 from public.vtt_media_objects o
        where o.path = m.path and o.owner_id is distinct from caller::text) as may_detach
    from public.vtt_maps m where m.owner_id = caller and (p_paths is null or m.path = any(p_paths))
  ), dropped as (
    delete from public.vtt_maps m using selected s
    where m.path = s.path and (not s.in_use or s.may_detach) returning m.path
  )
  select coalesce((select array_agg(path) from dropped), '{}'),
    (select count(*) from selected where in_use and not may_detach) into removed, skipped;
  if p_include_active then rooms_updated := public.vtt_detach_media(removed); end if;
  return jsonb_build_object('maps_deleted', cardinality(removed), 'in_use', skipped, 'rooms_updated', rooms_updated,
    'paths', public.vtt_reserve_media(caller, removed, null));
end;
$$;

create or replace function public.vtt_prepare_media_cleanup(p_mode text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  candidates text[];
  maps_deleted bigint;
  rooms_updated bigint;
begin
  if caller is null then raise exception 'Sign in to manage shared media.'; end if;
  if p_mode is null or p_mode not in ('unused', 'all') then raise exception 'Invalid cleanup mode.'; end if;
  perform public.vtt_lock_media();
  if p_mode = 'unused' then
    return jsonb_build_object('paths', public.vtt_reserve_media(caller, null, now() - interval '24 hours'));
  end if;

  -- Use Storage ownership. Also detach missing files identified by the caller's saved map metadata.
  select array(
    select o.path from public.vtt_media_objects o where o.owner_id = caller::text
      and not exists (select 1 from public.vtt_maps m where m.path = o.path and m.owner_id <> caller)
    union
    select m.path from public.vtt_maps m where m.owner_id = caller
      and not exists (select 1 from public.vtt_media_objects o where o.path = m.path)
  ) into candidates;

  delete from public.vtt_maps where owner_id = caller;
  get diagnostics maps_deleted = row_count;
  rooms_updated := public.vtt_detach_media(candidates);

  return jsonb_build_object('maps_deleted', maps_deleted, 'rooms_updated', rooms_updated,
    'paths', public.vtt_reserve_media(caller, candidates, null));
end;
$$;

create or replace function public.vtt_pending_media()
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  pending text[];
begin
  if caller is null then raise exception 'Sign in to retry media removal.'; end if;
  perform public.vtt_lock_media();
  delete from public.vtt_media_deletions d where d.owner_id = caller and not exists (
    select 1 from public.vtt_media_objects o where o.id = d.object_id and o.path = d.path and o.owner_id = caller::text
  );
  select coalesce(array_agg(path order by path), '{}') into pending
  from public.vtt_media_deletions where owner_id = caller;
  return pending;
end;
$$;

-- The previous multi-map release had a shorter private overload.
drop function if exists public.vtt_fit_tokens(jsonb, jsonb, jsonb, jsonb);

revoke all on function public.vtt_board_bounds(jsonb, jsonb), public.vtt_fit_tokens(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb),
  public.vtt_global_center(integer, integer, integer, integer, integer), public.vtt_token_center(jsonb, jsonb, integer[]),
  public.vtt_movement_bounds(integer[], jsonb),
  public.vtt_integer(jsonb, text, integer, integer),
  public.vtt_origin(integer, integer), public.vtt_cell(integer, integer, integer, numeric),
  public.vtt_center(integer, integer, integer, integer), public.vtt_asset_exists(uuid, text),
  public.vtt_prune_chat(uuid), public.vtt_lock_media(), public.vtt_reserve_media(uuid, text[], timestamptz),
  public.vtt_remove_room(uuid, boolean), public.vtt_detach_media(text[]), public.vtt_media_is_unversioned()
  from public, anon, authenticated;
revoke all on function public.vtt_validate_fog(jsonb), public.vtt_validate_barriers(jsonb),
  public.vtt_collision_walls(jsonb),
  public.vtt_collision_segment_clear(double precision[], double precision[], double precision[], double precision),
  public.vtt_validate_move_path(jsonb, jsonb, double precision[], double precision[], integer[], double precision),
  public.vtt_combine_exploration(jsonb, jsonb, boolean), public.vtt_exploration_fits(jsonb),
  public.vtt_remember_move(public.vtt_rooms, uuid, jsonb, jsonb, jsonb), public.vtt_prune_token_exploration(),
  public.vtt_validate_board_point(jsonb), public.vtt_validate_regions(jsonb),
  public.vtt_clear_member_assignments(), public.vtt_change_visibility(uuid, text, jsonb, bigint, bigint),
  public.vtt_member_roster(uuid) from public, anon, authenticated;
revoke all on function public.vtt_chronicles_snapshot(uuid, uuid),
  public.vtt_record_chronicles_event(uuid, uuid, text, text, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.vtt_chronicles_read(uuid),
  public.vtt_chronicles_change(uuid, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.vtt_chronicles_read(uuid),
  public.vtt_chronicles_change(uuid, text, jsonb) to authenticated;
grant execute on function public.vtt_change_visibility(uuid, text, jsonb, bigint, bigint),
  public.vtt_member_roster(uuid) to authenticated;
revoke all on function public.vtt_clear_exploration(uuid, uuid) from public, anon, authenticated;
grant execute on function public.vtt_clear_exploration(uuid, uuid) to authenticated;
revoke all on function public.vtt_apply_room_sheet(public.vtt_rooms, text, jsonb),
  public.vtt_apply_initiative(public.vtt_rooms, jsonb, uuid), public.vtt_roll_dice(integer, integer),
  public.vtt_roll_dice_term(integer, integer, text),
  public.vtt_prune_initiative(jsonb, jsonb), public.vtt_prune_token_initiative(), public.vtt_initiative_modifier(jsonb),
  public.vtt_creator_can_import(public.character_sheets, uuid, uuid),
  public.vtt_creator_library_entry(public.character_sheets, uuid, uuid, boolean),
  public.vtt_insert_room_sheet(public.vtt_rooms, text, uuid[]), public.vtt_remove_room_sheet(public.vtt_rooms, text),
  public.vtt_check_creator_import(public.character_sheets, jsonb),
  public.vtt_read_room_sheets(uuid), public.vtt_list_shareable_sheets(uuid), public.vtt_list_my_room_sheets(uuid),
  public.vtt_share_creator_in_room(uuid, text, bigint, bigint) from public, anon, authenticated;
grant execute on function public.vtt_read_room_sheets(uuid), public.vtt_list_shareable_sheets(uuid),
  public.vtt_list_my_room_sheets(uuid), public.vtt_share_creator_in_room(uuid, text, bigint, bigint) to authenticated;

revoke all on function public.vtt_clean_player_name(text), public.vtt_discord_name(jsonb),
  public.vtt_player_identity(uuid), public.vtt_can_read_player_name(uuid),
  public.vtt_get_player_identity(), public.vtt_set_player_name(text) from public, anon, authenticated;
grant execute on function public.vtt_can_read_player_name(uuid),
  public.vtt_get_player_identity(), public.vtt_set_player_name(text) to authenticated;

revoke all on function public.vtt_creator_sheet_reference(text, uuid),
  public.vtt_creator_sheet_list(), public.vtt_creator_sheet_read(text), public.vtt_creator_sheet_save(jsonb, bigint),
  public.vtt_creator_sheet_delete(text), public.vtt_creator_sharing(text),
  public.vtt_set_creator_sharing(text, text, boolean), public.vtt_revoke_creator_room(text, uuid)
  from public, anon, authenticated;
grant execute on function public.vtt_creator_sheet_list(),
  public.vtt_creator_sheet_read(text), public.vtt_creator_sheet_save(jsonb, bigint),
  public.vtt_creator_sheet_delete(text), public.vtt_creator_sharing(text),
  public.vtt_set_creator_sharing(text, text, boolean), public.vtt_revoke_creator_room(text, uuid) to authenticated;

revoke all on function public.vtt_create_room(), public.vtt_get_invite(uuid),
  public.vtt_roll_formula(text),
  public.vtt_join_room(uuid, uuid), public.vtt_change(uuid, text, jsonb),
  public.vtt_post_chat(uuid, uuid, text), public.vtt_post_chat(uuid, uuid, text, text),
  public.vtt_post_character_roll(uuid, uuid, text, text, text),
  public.vtt_post_character_roll(uuid, uuid, text, text, text, text, text),
  public.vtt_clear_chat(uuid), public.vtt_management(),
  public.vtt_delete_room(uuid), public.vtt_delete_room_with_media(uuid), public.vtt_delete_owned_rooms(),
  public.vtt_delete_saved_maps(text[], boolean), public.vtt_prepare_media_cleanup(text), public.vtt_pending_media(),
  public.vtt_can_upload_media(text), public.vtt_can_delete_media(text, uuid), public.vtt_map_placement_limit()
  from public, anon, authenticated;
grant execute on function public.vtt_create_room(), public.vtt_get_invite(uuid),
  public.vtt_join_room(uuid, uuid), public.vtt_change(uuid, text, jsonb),
  public.vtt_post_chat(uuid, uuid, text), public.vtt_post_chat(uuid, uuid, text, text),
  public.vtt_post_character_roll(uuid, uuid, text, text, text),
  public.vtt_post_character_roll(uuid, uuid, text, text, text, text, text),
  public.vtt_clear_chat(uuid), public.vtt_management(),
  public.vtt_delete_room(uuid), public.vtt_delete_room_with_media(uuid), public.vtt_delete_owned_rooms(),
  public.vtt_delete_saved_maps(text[], boolean), public.vtt_prepare_media_cleanup(text), public.vtt_pending_media(),
  public.vtt_can_upload_media(text), public.vtt_can_delete_media(text, uuid), public.vtt_map_placement_limit() to authenticated;

-- Legacy vault schema; current creator clients save to character_sheets instead.
create table if not exists public.vtt_character_vault (
  owner_id uuid not null references auth.users(id) on delete cascade,
  sheet_id text not null check (char_length(sheet_id) between 1 and 120),
  character_name text not null check (char_length(btrim(character_name)) between 1 and 160),
  document jsonb not null check (
    jsonb_typeof(document) = 'object' and octet_length(document::text) <= 131072
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, sheet_id)
);
revoke all on public.vtt_character_vault from public, anon, authenticated;

create or replace function public.vtt_sheet_vault_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in with Discord to use your account character vault.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', sheet_id, 'name', character_name, 'character', document,
      'createdAt', created_at, 'updatedAt', updated_at
    ) order by updated_at desc, sheet_id), '[]'::jsonb)
    from public.vtt_character_vault where owner_id = actor
  );
end;
$$;

create or replace function public.vtt_sheet_vault_save(p_sheet_id text, p_name text, p_document jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  saved public.vtt_character_vault%rowtype;
begin
  if actor is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in with Discord to use your account character vault.' using errcode = '42501';
  end if;
  if p_sheet_id is null or char_length(p_sheet_id) not between 1 and 120
    or p_name is null or char_length(btrim(p_name)) not between 1 and 160
    or p_document is null or jsonb_typeof(p_document) is distinct from 'object'
    or octet_length(p_document::text) > 131072
    or p_document -> 'schemaVersion' is distinct from '1'::jsonb
    or p_document -> 'id' is distinct from to_jsonb(p_sheet_id)
    or jsonb_typeof(p_document -> 'name') is distinct from 'string' then
    raise exception 'Invalid or oversized character sheet.' using errcode = '22023';
  end if;

  insert into public.vtt_character_vault (owner_id, sheet_id, character_name, document)
  values (actor, p_sheet_id, btrim(p_name), p_document)
  on conflict (owner_id, sheet_id) do update set
    character_name = excluded.character_name,
    document = excluded.document,
    updated_at = clock_timestamp()
  returning * into saved;

  return jsonb_build_object(
    'id', saved.sheet_id, 'name', saved.character_name, 'character', saved.document,
    'createdAt', saved.created_at, 'updatedAt', saved.updated_at
  );
end;
$$;

create or replace function public.vtt_sheet_vault_delete(p_sheet_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in with Discord to use your account character vault.' using errcode = '42501';
  end if;
  delete from public.vtt_character_vault where owner_id = actor and sheet_id = p_sheet_id;
  return found;
end;
$$;

revoke all on function public.vtt_sheet_vault_list(),
  public.vtt_sheet_vault_save(text, text, jsonb), public.vtt_sheet_vault_delete(text)
  from public, anon, authenticated;
grant execute on function public.vtt_sheet_vault_list(),
  public.vtt_sheet_vault_save(text, text, jsonb), public.vtt_sheet_vault_delete(text)
  to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'vtt_rooms'
  ) then
    alter publication supabase_realtime add table public.vtt_rooms;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'vtt_chat_messages'
  ) then
    alter publication supabase_realtime add table public.vtt_chat_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'vtt_player_names'
  ) then
    alter publication supabase_realtime add table public.vtt_player_names;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'character_sheets'
  ) then
    alter publication supabase_realtime add table public.character_sheets;
  end if;
end;
$$;

commit;
