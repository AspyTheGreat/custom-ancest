begin;

create table if not exists public.vtt_rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null default 0,
  geometry_version bigint not null default 0,
  map jsonb,
  grid jsonb not null default '{"size":50,"x":0,"y":0}',
  tokens jsonb not null default '{}'
);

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

alter table public.vtt_rooms enable row level security;
alter table public.vtt_members enable row level security;
alter table public.vtt_invites enable row level security;
alter table public.vtt_chat_messages enable row level security;
alter table public.vtt_maps enable row level security;
revoke all on public.vtt_rooms, public.vtt_members, public.vtt_invites, public.vtt_chat_messages, public.vtt_maps
  from public, anon, authenticated;
grant select on public.vtt_rooms, public.vtt_members, public.vtt_chat_messages, public.vtt_maps to authenticated;

drop policy if exists vtt_read_membership on public.vtt_members;
create policy vtt_read_membership on public.vtt_members for select to authenticated
  using (user_id = (select auth.uid()));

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

drop policy if exists vtt_read_media on storage.objects;
create policy vtt_read_media on storage.objects for select to authenticated
  using (
    bucket_id = 'vtt-media' and (
      exists (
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
  with check (
    bucket_id = 'vtt-media' and exists (
      select 1 from public.vtt_rooms
      where id::text = split_part(name, '/', 1) and owner_id = (select auth.uid())
    )
  );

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
    and exists (select 1 from storage.objects where bucket_id = 'vtt-media' and name = path);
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
        if not exists (select 1 from storage.objects where bucket_id = 'vtt-media' and name = asset_path) then
          raise exception 'This saved map is missing from storage.';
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
    map = room.map, grid = room.grid, tokens = room.tokens
  where id = p_room returning * into room;
  return to_jsonb(room);
end;
$$;

create or replace function public.vtt_post_chat(p_room uuid, p_request uuid, p_name text, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  entry public.vtt_chat_messages%rowtype;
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
  select * into entry from public.vtt_chat_messages where room_id = p_room and request_id = p_request;
  if found then return to_jsonb(entry); end if;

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

  insert into public.vtt_chat_messages (room_id, request_id, display_name, body, roll)
  values (p_room, p_request, name, message, result)
  on conflict (room_id, request_id) do nothing
  returning * into entry;
  if not found then
    select * into strict entry from public.vtt_chat_messages where room_id = p_room and request_id = p_request;
  end if;
  return to_jsonb(entry);
end;
$$;

revoke all on function public.vtt_integer(jsonb, text, integer, integer),
  public.vtt_origin(integer, integer), public.vtt_cell(integer, integer, integer, numeric),
  public.vtt_center(integer, integer, integer, integer), public.vtt_asset_exists(uuid, text)
  from public, anon, authenticated;

revoke all on function public.vtt_create_room(), public.vtt_get_invite(uuid),
  public.vtt_join_room(uuid, uuid), public.vtt_change(uuid, text, jsonb),
  public.vtt_post_chat(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.vtt_create_room(), public.vtt_get_invite(uuid),
  public.vtt_join_room(uuid, uuid), public.vtt_change(uuid, text, jsonb),
  public.vtt_post_chat(uuid, uuid, text, text) to authenticated;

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
