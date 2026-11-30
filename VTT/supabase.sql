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
  add column if not exists chat_cleared_through bigint not null default 0;
alter table public.vtt_rooms
  alter column created_at set default now(),
  alter column last_activity_at set default now(),
  alter column grid set default '{"size":50,"x":0,"y":0,"feetPerCell":5}';
create index if not exists vtt_rooms_owner_idx on public.vtt_rooms (owner_id);

create table if not exists public.vtt_members (
  room_id uuid not null references public.vtt_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (room_id, user_id)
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
alter table public.vtt_maps enable row level security;
alter table public.vtt_chat_receipts enable row level security;
alter table public.vtt_media_deletions enable row level security;
revoke all on public.vtt_rooms, public.vtt_members, public.vtt_invites, public.vtt_chat_messages, public.vtt_maps,
  public.vtt_chat_receipts, public.vtt_media_deletions
  from public, anon, authenticated;
grant select on public.vtt_rooms, public.vtt_members, public.vtt_chat_messages, public.vtt_maps to authenticated;

drop policy if exists vtt_read_membership on public.vtt_members;
create policy vtt_read_membership on public.vtt_members for select to authenticated
  using (user_id = (select auth.uid()));

-- Private Broadcast authorizes the topic without saving cursor updates in the board row.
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
  select token.value ->> 'imagePath', 'portrait', room.id
  from public.vtt_rooms room cross join lateral jsonb_each(room.tokens) token
  where token.value ->> 'imagePath' is not null;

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
        select 1 from public.vtt_rooms where map ->> 'path' = storage.objects.name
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

create or replace function public.vtt_change(p_room uuid, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  room public.vtt_rooms%rowtype;
  saved_map public.vtt_maps%rowtype;
  feet_per_cell numeric;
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
  previous_grid jsonb;
  old_size integer;
  old_x integer;
  old_y integer;
  geometry_changed boolean := false;
begin
  if caller is null or not exists (
    select 1 from public.vtt_members where room_id = p_room and user_id = caller
  ) then
    raise exception 'Join the room before making changes.';
  end if;
  if p_action in ('map', 'portrait') then perform public.vtt_lock_media(); end if;
  select * into strict room from public.vtt_rooms where id = p_room for update;

  if p_action is distinct from 'move' and room.owner_id <> caller then
    raise exception 'Only the DM can edit the board.';
  end if;
  if p_action in ('move', 'add', 'grid', 'map')
    and (p_data -> 'geometryVersion') is distinct from to_jsonb(room.geometry_version) then
    raise exception 'The map or grid changed. Try again on the current board.';
  end if;

  previous_grid := room.grid;
  case p_action
    when 'map' then
      select * into saved_map from public.vtt_maps where path = asset_path and owner_id = caller;
      if found then
        if not exists (select 1 from storage.objects where bucket_id = 'vtt-media' and name = asset_path)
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
      room.map := jsonb_build_object('path', saved_map.path, 'name', saved_map.name,
        'width', saved_map.width, 'height', saved_map.height);
      geometry_changed := true;
    when 'grid' then
      if room.map is null then raise exception 'Upload a map first.'; end if;
      room.grid := room.grid || jsonb_build_object('size', public.vtt_integer(p_data, 'size', 1, 16000),
        'x', public.vtt_integer(p_data, 'x', -16000, 16000),
        'y', public.vtt_integer(p_data, 'y', -16000, 16000));
      geometry_changed := room.grid <> previous_grid;
      if p_data ? 'feetPerCell' then
        if jsonb_typeof(p_data -> 'feetPerCell') is distinct from 'number' then
          raise exception 'Enter a measurement scale from 0.01 to 10,000 feet per cell.';
        end if;
        feet_per_cell := (p_data ->> 'feetPerCell')::numeric;
        if feet_per_cell not between 0.01 and 10000 or round(feet_per_cell, 2) <> feet_per_cell then
          raise exception 'Enter 0.01 to 10,000 feet per cell with up to two decimal places.';
        end if;
        room.grid := room.grid || jsonb_build_object('feetPerCell', feet_per_cell);
      end if;
    when 'grid_style' then
      if room.map is null then raise exception 'Upload a map first.'; end if;
      if coalesce(p_data ->> 'color', '') !~ '^#[0-9a-fA-F]{6}$' then
        raise exception 'Choose a valid grid color.';
      end if;
      room.grid := room.grid || jsonb_build_object('color', lower(p_data ->> 'color'),
        'opacity', public.vtt_integer(p_data, 'opacity', 0, 100));
    else
      if room.map is null then raise exception 'Upload a map first.'; end if;
  end case;

  width_px := (room.map ->> 'width')::integer;
  height_px := (room.map ->> 'height')::integer;
  grid_size := (room.grid ->> 'size')::integer;
  origin_x := public.vtt_origin(grid_size, (room.grid ->> 'x')::integer);
  origin_y := public.vtt_origin(grid_size, (room.grid ->> 'y')::integer);

  if geometry_changed then
    old_size := (previous_grid ->> 'size')::integer;
    old_x := public.vtt_origin(old_size, (previous_grid ->> 'x')::integer);
    old_y := public.vtt_origin(old_size, (previous_grid ->> 'y')::integer);
    for id_key, token in select key, value from jsonb_each(room.tokens) loop
      col := (token ->> 'column')::integer;
      row_no := (token ->> 'row')::integer;
      if p_action = 'grid' then
        col := public.vtt_cell(width_px, grid_size, origin_x, public.vtt_center(width_px, old_size, old_x, col));
        row_no := public.vtt_cell(height_px, grid_size, origin_y, public.vtt_center(height_px, old_size, old_y, row_no));
      else
        col := public.vtt_cell(width_px, grid_size, origin_x, origin_x + col * grid_size);
        row_no := public.vtt_cell(height_px, grid_size, origin_y, origin_y + row_no * grid_size);
      end if;
      room.tokens := jsonb_set(room.tokens, array[id_key], token || jsonb_build_object('column', col, 'row', row_no));
    end loop;
    room.geometry_version := room.geometry_version + 1;
  end if;

  if p_action in ('add', 'move', 'portrait', 'resize') then
    if id_key is null or id_key !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      raise exception 'Invalid token ID.';
    end if;
    token := room.tokens -> id_key;
    if p_action = 'add' then
      if token is not null or (select count(*) from jsonb_object_keys(room.tokens)) >= 200 then
        raise exception 'Cannot add this token.';
      end if;
      if jsonb_typeof(p_data -> 'label') is distinct from 'string'
        or char_length(p_data ->> 'label') not between 1 and 8
        or coalesce(p_data ->> 'color', '') !~ '^#[0-9a-f]{6}$' then
        raise exception 'Invalid token label or color.';
      end if;
      token := jsonb_build_object('label', p_data ->> 'label', 'color', p_data ->> 'color', 'imagePath', null);
    elsif token is null then
      raise exception 'Token not found.';
    end if;

    if p_action = 'portrait' then
      if asset_path is not null and (
        asset_path !~ '\.(png|jpg|webp)$' or not public.vtt_asset_exists(p_room, asset_path)
      ) then
        raise exception 'Invalid token image.';
      end if;
      token := token || jsonb_build_object('imagePath', asset_path);
    elsif p_action = 'resize' then
      token := token || jsonb_build_object('size', public.vtt_integer(p_data, 'size', 25, 300));
    else
      col := public.vtt_integer(p_data, 'column', -1, 15999);
      row_no := public.vtt_integer(p_data, 'row', -1, 15999);
      if col <> public.vtt_cell(width_px, grid_size, origin_x, origin_x + col * grid_size)
        or row_no <> public.vtt_cell(height_px, grid_size, origin_y, origin_y + row_no * grid_size) then
        raise exception 'That cell is outside the map.';
      end if;
      token := token || jsonb_build_object('column', col, 'row', row_no);
    end if;
    room.tokens := jsonb_set(room.tokens, array[id_key], token);
  elsif p_action is null or p_action not in ('map', 'grid', 'grid_style') then
    raise exception 'Unknown board action.';
  end if;

  update public.vtt_rooms set revision = revision + 1, geometry_version = room.geometry_version,
    map = room.map, grid = room.grid, tokens = room.tokens, last_activity_at = clock_timestamp()
  where id = p_room returning * into room;
  return to_jsonb(room);
end;
$$;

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

create or replace function public.vtt_post_chat(p_room uuid, p_request uuid, p_name text, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  entry public.vtt_chat_messages%rowtype;
  activity_at timestamptz;
  pruned_at timestamptz;
  prune_due boolean;
  name text := regexp_replace(p_name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  message text := regexp_replace(p_body, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  dice text[];
  dice_count integer;
  sides integer;
  face integer;
  faces integer[] := '{}';
  total integer := 0;
  result jsonb;
begin
  if caller is null or not exists (
    select 1 from public.vtt_members where room_id = p_room and user_id = caller
  ) then
    raise exception 'Join the room to use chat.';
  end if;
  if p_request is null then raise exception 'Missing message ID.'; end if;
  -- Serialize posting and clearing so a clear marker covers every deleted message.
  select last_activity_at, chat_pruned_at into activity_at, pruned_at
  from public.vtt_rooms where id = p_room for no key update;
  if not found then raise exception 'This room is no longer available.'; end if;
  select * into entry from public.vtt_chat_messages where room_id = p_room and request_id = p_request;
  if found then return to_jsonb(entry); end if;
  if exists (select 1 from public.vtt_chat_receipts
    where room_id = p_room and request_id = p_request and expires_at > now()) then
    return jsonb_build_object('cleared', true);
  end if;

  if name is null or char_length(name) not between 1 and 24 then
    raise exception 'Enter a display name of 1 to 24 characters.';
  end if;
  if message is null or char_length(message) not between 1 and 300 then
    raise exception 'Enter a message of 1 to 300 characters.';
  end if;

  if message ~* '^/roll([[:space:]]|$)' then
    dice := regexp_match(message, '^/roll[[:space:]]+([0-9]{1,3})d([0-9]{1,4})$', 'i');
    if dice is null then raise exception 'Use /roll followed by dice, for example /roll 2d6.'; end if;
    dice_count := dice[1]::integer;
    sides := dice[2]::integer;
    if dice_count not between 1 and 100 or sides not between 2 and 1000 then
      raise exception 'Roll 1 to 100 dice with 2 to 1,000 sides.';
    end if;
    for die in 1..dice_count loop
      face := 1 + floor(random() * sides)::integer;
      faces := array_append(faces, face);
      total := total + face;
    end loop;
    result := jsonb_build_object('count', dice_count, 'sides', sides, 'faces', faces, 'total', total);
  end if;

  insert into public.vtt_chat_messages (room_id, request_id, display_name, body, roll, created_at)
  values (p_room, p_request, name, message, result, clock_timestamp())
  returning * into entry;
  prune_due := pruned_at is null or pruned_at <= entry.created_at - interval '10 minutes';
  if prune_due then perform public.vtt_prune_chat(p_room); end if;
  -- Avoid broadcasting the entire board for every chat message.
  if prune_due or activity_at is null or activity_at <= entry.created_at - interval '1 minute' then
    update public.vtt_rooms set last_activity_at = entry.created_at,
      chat_pruned_at = case when prune_due then entry.created_at else pruned_at end
    where id = p_room;
  end if;
  return to_jsonb(entry);
end;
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
    select r.id, r.created_at, r.map ->> 'name' as map_name,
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
declare rooms_updated bigint;
begin
  update public.vtt_rooms r set
    map = case when r.map ->> 'path' = any(p_paths) then null else r.map end,
    geometry_version = r.geometry_version + case when r.map ->> 'path' = any(p_paths) then 1 else 0 end,
    tokens = (select coalesce(jsonb_object_agg(key, case
      when value ->> 'imagePath' = any(p_paths) then value || jsonb_build_object('imagePath', null)
      else value end), '{}') from jsonb_each(r.tokens)),
    revision = r.revision + 1, last_activity_at = clock_timestamp()
  where r.id in (select room_id from public.vtt_media_references where path = any(p_paths));
  get diagnostics rooms_updated = row_count;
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

revoke all on function public.vtt_integer(jsonb, text, integer, integer),
  public.vtt_origin(integer, integer), public.vtt_cell(integer, integer, integer, numeric),
  public.vtt_center(integer, integer, integer, integer), public.vtt_asset_exists(uuid, text),
  public.vtt_prune_chat(uuid), public.vtt_lock_media(), public.vtt_reserve_media(uuid, text[], timestamptz),
  public.vtt_remove_room(uuid, boolean), public.vtt_detach_media(text[]), public.vtt_media_is_unversioned()
  from public, anon, authenticated;

revoke all on function public.vtt_create_room(), public.vtt_get_invite(uuid),
  public.vtt_join_room(uuid, uuid), public.vtt_change(uuid, text, jsonb),
  public.vtt_post_chat(uuid, uuid, text, text), public.vtt_clear_chat(uuid), public.vtt_management(),
  public.vtt_delete_room(uuid), public.vtt_delete_room_with_media(uuid), public.vtt_delete_owned_rooms(),
  public.vtt_delete_saved_maps(text[], boolean), public.vtt_prepare_media_cleanup(text), public.vtt_pending_media(),
  public.vtt_can_upload_media(text), public.vtt_can_delete_media(text, uuid)
  from public, anon, authenticated;
grant execute on function public.vtt_create_room(), public.vtt_get_invite(uuid),
  public.vtt_join_room(uuid, uuid), public.vtt_change(uuid, text, jsonb),
  public.vtt_post_chat(uuid, uuid, text, text), public.vtt_clear_chat(uuid), public.vtt_management(),
  public.vtt_delete_room(uuid), public.vtt_delete_room_with_media(uuid), public.vtt_delete_owned_rooms(),
  public.vtt_delete_saved_maps(text[], boolean), public.vtt_prepare_media_cleanup(text), public.vtt_pending_media(),
  public.vtt_can_upload_media(text), public.vtt_can_delete_media(text, uuid) to authenticated;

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
end;
$$;

commit;
