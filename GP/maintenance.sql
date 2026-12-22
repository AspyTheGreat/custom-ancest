-- SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
--
-- SPDX-License-Identifier: AGPL-3.0-or-later

-- Run as a project administrator in the SQL Editor after GP/supabase.sql.
-- The enabled statements are reports. Each opt-in maintenance command is commented out.

-- Record counts for the GP application tables.
select 'gp_rooms' as table_name, count(*) as rows from public.gp_rooms
union all select 'gp_members', count(*) from public.gp_members
union all select 'gp_invites', count(*) from public.gp_invites
union all select 'gp_chat_messages', count(*) from public.gp_chat_messages
union all select 'gp_maps', count(*) from public.gp_maps
union all select 'gp_chat_receipts', count(*) from public.gp_chat_receipts
union all select 'gp_media_deletions', count(*) from public.gp_media_deletions;

-- Database space including indexes and estimated dead tuples for autovacuum review.
select relname as table_name, pg_size_pretty(pg_total_relation_size(relid)) as total_size,
  n_live_tup as estimated_live_rows, n_dead_tup as estimated_dead_rows, last_autovacuum
from pg_stat_user_tables
where schemaname = 'public' and relname like 'gp\_%' escape '\'
order by pg_total_relation_size(relid) desc;

-- Media totals and file-type breakdown. Size comes from Storage object metadata.
select count(*) as files, coalesce(sum(bytes), 0) as total_bytes from public.gp_media_objects;
select coalesce(mime_type, 'unknown') as file_type, count(*) as files, sum(bytes) as total_bytes
from public.gp_media_objects group by mime_type order by total_bytes desc;

-- Unreferenced media, including failed uploads and pending removals.
-- Eligibility uses the same 24-hour grace period as Clean Unused Media.
select o.path, o.owner_id, o.created_at, o.mime_type, o.bytes,
  o.created_at <= now() - interval '24 hours' as past_grace,
  exists (select 1 from public.gp_media_deletions d where d.object_id = o.id) as pending_removal
from public.gp_media_objects o
where not exists (select 1 from public.gp_media_references ref where ref.path = o.path)
order by o.bytes desc;

-- References with no matching Storage object. Resolve these through the app or repair the asset.
select ref.path, ref.kind, ref.room_id
from public.gp_media_references ref
where not exists (select 1 from public.gp_media_objects o where o.path = ref.path)
order by ref.path, ref.kind;

-- Inactive room review. NULL dates indicate a room whose activity has not been recorded.
with activity as (
  select r.id, r.owner_id, r.created_at, r.map ->> 'name' as map_name,
    greatest(r.last_activity_at, (select created_at from public.gp_chat_messages
      where room_id = r.id order by id desc limit 1)) as last_activity_at
  from public.gp_rooms r
)
select * from activity where last_activity_at is null or last_activity_at < now() - interval '90 days'
order by last_activity_at nulls first;

-- Anonymous accounts and owned resources for administrator review.
select u.id, u.created_at, u.last_sign_in_at,
  (select count(*) from public.gp_rooms r where r.owner_id = u.id) as owned_rooms,
  (select count(*) from public.gp_maps m where m.owner_id = u.id) as saved_maps,
  (select count(*) from public.gp_media_objects o where o.owner_id = u.id::text) as owned_files
from auth.users u where u.is_anonymous order by u.last_sign_in_at nulls first;

-- OPTIONAL PRUNING. Permanently removes chat outside the newest 50 per room once the
-- 15-minute retry window expires, and clears expired request receipts. Keeps identity IDs.
-- select public.gp_prune_chat();

-- OPTIONAL QUEUE HOUSEKEEPING. Forget reservations whose exact Storage objects are gone.
-- This updates only GP bookkeeping.
-- delete from public.gp_media_deletions d
-- where not exists (select 1 from public.gp_media_objects o
--   where o.id = d.object_id and o.path = d.path and o.owner_id = d.owner_id::text);

-- OPTIONAL DAILY CRON. Enable Supabase Cron first. This schedules the pruning above
-- at 03:20 UTC and replaces a previous job with the same name if run again.
-- select cron.schedule('gp-prune-chat-daily', '20 3 * * *', 'select public.gp_prune_chat();');

-- OPTIONAL APP RESET. Permanently removes all GP database records for all users.
-- It preserves auth accounts, the chat identity sequence, local maps, and bucket files.
-- Review affected rooms and coordinate downtime before enabling this block.
-- begin;
-- truncate table public.gp_media_deletions, public.gp_chat_receipts, public.gp_chat_messages,
--   public.gp_invites, public.gp_members, public.gp_maps, public.gp_rooms continue identity;
-- commit;

-- Use the Storage API for file removal. For normal cleanup, use the owner's GP
-- controls so file ownership, grace periods and all reference locations are checked.
