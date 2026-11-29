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

alter table public.vtt_rooms enable row level security;
alter table public.vtt_members enable row level security;
alter table public.vtt_invites enable row level security;
revoke all on public.vtt_rooms, public.vtt_members, public.vtt_invites from public, anon, authenticated;
grant select on public.vtt_rooms, public.vtt_members to authenticated;

drop policy if exists vtt_read_membership on public.vtt_members;
create policy vtt_read_membership on public.vtt_members for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists vtt_read_room on public.vtt_rooms;
create policy vtt_read_room on public.vtt_rooms for select to authenticated
  using (exists (select 1 from public.vtt_members where room_id = vtt_rooms.id and user_id = (select auth.uid())));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vtt-media', 'vtt-media', false, 50000000, array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4'])
on conflict (id) do update set
  public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists vtt_read_media on storage.objects;
create policy vtt_read_media on storage.objects for select to authenticated
  using (
    bucket_id = 'vtt-media' and exists (
      select 1 from public.vtt_members
      where room_id::text = split_part(name, '/', 1) and user_id = (select auth.uid())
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
  select coalesce(path ~ ('^' || room_id::text || '/[0-9a-f-]{36}\.(png|jpg|webp|gif|mp4)$'), false)
    and exists (select 1 from storage.objects where bucket_id = 'vtt-media' and name = path);
$$;

create or replace function public.vtt_change(p_room uuid, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  room public.vtt_rooms%rowtype;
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
      if not public.vtt_asset_exists(p_room, asset_path) then raise exception 'Invalid map file.'; end if;
      room.map := jsonb_build_object('path', asset_path,
        'width', public.vtt_integer(p_data, 'width', 1, 16000),
        'height', public.vtt_integer(p_data, 'height', 1, 16000));
      geometry_changed := true;
    when 'grid' then
      if room.map is null then raise exception 'Upload a map first.'; end if;
      room.grid := jsonb_build_object('size', public.vtt_integer(p_data, 'size', 1, 16000),
        'x', public.vtt_integer(p_data, 'x', -16000, 16000),
        'y', public.vtt_integer(p_data, 'y', -16000, 16000));
      geometry_changed := room.grid <> previous_grid;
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

  if p_action in ('add', 'move', 'portrait') then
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
  elsif p_action is null or p_action not in ('map', 'grid') then
    raise exception 'Unknown board action.';
  end if;

  update public.vtt_rooms set revision = revision + 1, geometry_version = room.geometry_version,
    map = room.map, grid = room.grid, tokens = room.tokens
  where id = p_room returning * into room;
  return to_jsonb(room);
end;
$$;

revoke all on function public.vtt_integer(jsonb, text, integer, integer),
  public.vtt_origin(integer, integer), public.vtt_cell(integer, integer, integer, numeric),
  public.vtt_center(integer, integer, integer, integer), public.vtt_asset_exists(uuid, text)
  from public, anon, authenticated;

revoke all on function public.vtt_create_room(), public.vtt_get_invite(uuid),
  public.vtt_join_room(uuid, uuid), public.vtt_change(uuid, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.vtt_create_room(), public.vtt_get_invite(uuid),
  public.vtt_join_room(uuid, uuid), public.vtt_change(uuid, text, jsonb) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'vtt_rooms'
  ) then
    alter publication supabase_realtime add table public.vtt_rooms;
  end if;
end;
$$;

commit;
