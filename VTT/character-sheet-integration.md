<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# VTT character sheet integration

The VTT opens the [actual character creator](../sheet-prototype/index.html) in a floating window. A room association grants access to the existing Supabase document. The creator and the room work against the same row and revision.

## Deploy the database and frontend

In an approved Supabase test project, apply the complete [VTT schema](supabase.sql) in the SQL Editor before publishing the frontend and its new scripts. The migration preserves creator and repository documents, room links, and previously configured sharing preferences. Existing creator rows start as Private with DM reassignment enabled. Already-open creator and VTT tabs need to reload after the rollout. Keep `character_sheets` in the `supabase_realtime` publication. Review the separate room RLS changes alongside this migration before deployment and verify room membership, document access, and Realtime delivery in the approved project. [VTT setup](README.md#in-supabase)

## Share a creator character

1. Set a name and campaign in the standalone creator and use **Save to vault**. Open **Sharing** for the active character or from the vault entry.
2. Choose a scope and save it. **Private** is the default. **My DMs**, the recommended opt-in, lets a room's DM discover and add the character while you belong to that room. **Public library** lets any authenticated DM discover and add it to their room. Once the character is added, the room opens the original character and authorized gameplay edits update the owner's saved document.
3. To share directly, choose a joined room in **Sharing**, or use **Characters → My characters → Share with this room** as a room player. The DM can open the character as soon as the room updates. Sharing keeps the owner in the initial room assignment and leaves battlefield tokens untouched.
4. A DM uses **Characters → Character library** to search by character, campaign, or owner display name and filter by their own sheets, My DMs, public library, sheets already in the room, or the repository catalog. **Add to room** establishes room access and includes the owner in the initial assignment when they are a room member. Use **Refresh** to check for newly discoverable sheets after an owner changes their global scope.
5. A DM can manage access under **Room access** and link a sheet in **Edit token**. When the owner's **Allow room DMs to assign this character to other players** setting is enabled, the DM can grant access to multiple room members or grant it to the token's assigned player while linking. Turning the setting off drops existing third-party player grants and disables both assignment paths. The DM and eligible owner keep access. Token ownership and vision are independent of sheet access.
6. Open a room sheet from **Characters**, by double-clicking a visible linked token, or from an eligible initiative tracker row.

Room association uses the existing character `reference`. The row's `id` is a UUID used for Realtime. The saved `raw_json.id` is the immutable creator ID, which can contain underscores. Creator references use `creator-<owner UUID without hyphens>/s-<hash of document ID>`. Character and campaign names are display labels. Creator-owned rows use `creator_sheet = true`; new rows leave `file_path` empty. Earlier creator rows may still have an internal path from the previous schema. GitHub mapping is configured separately through the repository catalog.

The library returns the reference, row UUID, revision, display names, source, association state, and initiative readiness. It excludes raw JSON and authentication details. Import checks scope, membership, owner revocation, both expected revisions, the document, and the saved initiative projection on the server. The DM, the owner while a member, and eligible assigned members can access the associated document through that room.

Scope changes govern future imports. Active room associations remain in effect until removed. The owner can revoke a room individually in **Sharing**, including a room they have left. Revocation removes the room association, assignments, and matching token links. The tokens, initiative entries, original character, and other rooms' access remain intact. The revoked room cannot re-import it through discovery until the owner shares it there again. A DM can remove a character from their room with **Remove from room**. Ownership stays with the creator, who must remove all room associations before deleting the original. Connected VTT clients refresh access through the existing room revision and close or suspend windows for revoked views.

Sharing uses the existing `character_sheets` row and `vtt_room_sheets` associations. The `sharing_scope` and `allow_dm_assignment` columns store the character preferences. `vtt_creator_room_exclusions` records room-specific owner revocations. Discovery uses `vtt_list_shareable_sheets` for DMs and `vtt_list_my_room_sheets` for owners in the room. The creator uses `vtt_creator_sharing`, `vtt_set_creator_sharing`, `vtt_share_creator_in_room`, and `vtt_revoke_creator_room`. The VTT reuses `vtt_change` for DM imports, assignment, token linking, and room removal. These operations use the authenticated account identity and the existing room membership records.

## Live renderer and synchronization

The room opens the same-origin creator with `campaign`, `character`, `embedded=1`, and `live=1` in the URL. Creator entries additionally receive `row`, the expected UUID. The iframe installs its listener, sends `ready`, then waits for `character-data` from its parent. It reads no standalone draft, creates no example, and writes no creator storage. The older `embed=1` route continues to use Compendium compact mode and its existing draft. [Creator renderer](../sheet-prototype/prototype.js) · [Child protocol adapter](../sheet-prototype/live.js) · [VTT window host](vtt-sheet-windows.js)

The initial live fields are current HP, temporary HP, max HP override, bonus max HP, name, six base ability scores, the Dexterity modifier setting, and initiative modifier, mode, Dexterity toggle, and manual override. Health max/current are independent scalar changes in live mode. Compound actions such as Heal/Harm/Resist, hit-die spending, rests, spell use, JSON import, and structural list changes are unavailable in the live iframe. Standard creator actions remain available in the standalone page.

The parent compares each edit's previous value and submits a complete document with the expected revision. The server restricts creator room writes to the milestone fields and the initiative projection. **Saving**, **Saved**, **Save failed**, and **Conflict** distinguish a local edit from an acknowledged write. **Keep my edits** retries against the latest value after review. **Discard pending edits** reloads the database values for the open sheet. A live room write only increments revision when JSON changes.

Each open sheet subscribes to its row UUID while authorized. Realtime delivers committed revisions to other open sheets. The standalone editor subscribes to the saved creator row when it is viewing that character. It keeps an active browser-local draft, uses the same revision for all cloud saves, and surfaces a conflict if unsaved edits or a different local draft meet a newer database snapshot. **Save my version** explicitly retries with the latest expected revision. **Use saved version** replaces the draft with the database copy. Unchanged saves leave the revision alone. Switching or closing the sheet releases its subscription. Minimizing a room sheet preserves its mounted iframe and subscription. Remote snapshots preserve the active tab and expanded state and try to preserve focused field text and scroll position. [Creator sync coordinator](../sheet-prototype/creator-cloud.js) · [Room live client](vtt-live-characters.js)

| Direction | Type | Payload |
| --- | --- | --- |
| Renderer → VTT | `ready`, `load-error` | No payload |
| VTT → renderer | `character-data` | `character`, `campaign`, `creator`, `rowId`, `documentId`, `revision`, and `editSequence` |
| Renderer → VTT | `character-update` | `path`, scalar `before` and `value`, `revision`, increasing `sequence`, `text` debounce flag, and `items` |
| VTT → renderer | `character-save-status` | `state`, `message`, `retry`, and `discard` |
| Renderer → VTT | `character-retry`, `character-discard` | No payload |
| Renderer → VTT | `character-sync` | `check`, `import`, or `export` |
| VTT → renderer | `character-sync-status` | `state`, `repository`, `busy`, `canManage`, `editing`, `checkedAt`, `message`, and `reconcile` |
| Renderer → VTT | `initiative-roll-request` | No payload, or the selected token ID |
| VTT → renderer | `initiative-roll-status` | A result or error `message`, or `choices` with eligible `tokenId` and `name` |
| Renderer → VTT | `chat-message-request` | `requestId` and a trimmed `message` of at most 300 characters, posted to room chat from a matching open sheet when a spell name is clicked |
| VTT → renderer | `chat-message-result` | `requestId` with `ok: true` or an `error` message |

Each message has namespace `nat1-character-sheet`, `version: 1`, `type`, and composite `characterId`. Payload messages add `data`. Both sides check origin, sender and reference. Snapshot handling does not post edits back to the parent.

Clicking a spell name posts its cleaned description plus save DC and damage (when present) to room chat in live mode, splitting long descriptions into consecutive messages of at most 300 characters. Outside live rooms the sheet writes the same information directly to the Compendium dice roller (or a `nat1:post` parent bridge) and falls back to a local toast when standalone.

## Initiative

Creator saves and live edits compute the modifier with [sheet-core](../sheet-core/src/derive.js) and store it as `combat.initiativeModifier` with the revisioned document. The projection includes effective Dexterity, appended scores and ability bonuses, initiative settings, and overrides, including zero or negative results. It uses the same integer conversion as the creator's dice rolls. A new room association requires a stored integer from −1000 to +1000 on the expected document revision. If an older character lacks a valid projection, its owner can open it in the standalone creator and use **Save to vault**, then refresh the library and try again.

**Roll** in a live sheet requests the authoritative VTT d20. Pending saves must finish first. Opening the sheet by token selects that token. Opening it by the dock can offer a choice when multiple eligible tokens are linked. SQL checks access, token assignment, and the expected character revision and reads the saved modifier. It updates the linked token's tracker entry. Legacy repository-backed sheets retain the earlier stored modifier and Dexterity fallback. Standalone and Compendium mode keep their existing dice behavior.

## Optional repository sync

The [repository catalog](character-catalog.json) uses schema version 1 and an approved same-origin renderer path relative to the site root. Each campaign has a slug `id`, display `name`, and `characters`; entries have an `id`, `name`, and a JSON `path` relative to `VTT/character-data/`. For an explicitly mapped character, the raw document ID must match its catalog character slug. Use `public: true` only for documents intended to be served publicly. An approved public document can be retrieved through `GET /.netlify/functions/characterSync?reference=campaign-id/character-id`.

Repository operations apply only to explicitly mapped characters. Their first room import can seed from GitHub. They retain **Check**, **Update JSON**, and **Sync from JSON**. Ordinary creator sheet gameplay does not call the function. Deploy [characterSync](../netlify/functions/characterSync.js) and configure the following server-side variables if using repository sync.

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project used by the room |
| `SUPABASE_SECRET_KEY` | Preferred server-only Supabase secret key |
| `SUPABASE_SERVICE_ROLE_KEY` | Legacy fallback when the secret key is unset |
| `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_TOKEN` | Repository and server-side Contents access for reads and exports |
| `GITHUB_BRANCH` | Optional branch override, default `vttes` |
| `VTT_CHARACTER_SYNC_MANAGERS` | JSON object mapping user UUIDs to allowed references or campaign scopes |

The function verifies Supabase identity and requires a configured DM manager for imports and exports. It checks the approved path, database revision, and GitHub SHA before overwriting. **Record synchronization** can reconcile matching content whose sync metadata is stale. Export writes the complete JSON, including notes, and uses `[skip netlify]`. Keep repository and public-read settings appropriate for the data.

## Read-only inspection of the integration record

Run the following with authorized access to the intended Supabase project. It distinguishes a row UUID from a raw document ID and returns the existing room associations. A final count can identify whether the UUID appears only as a creator account, without listing that account's other documents.

```sql
begin transaction read only;

with input(value) as (values ('fac5404e-3501-40ba-97cd-7eb718fd8313'::uuid))
select
  c.id as row_uuid,
  c.id = input.value as matches_row_uuid,
  c.raw_json ->> 'id' = input.value::text as matches_document_id,
  c.reference = input.value::text as matches_reference,
  c.raw_json ->> 'id' as document_id,
  c.character_name, c.campaign_name, c.created_by, c.reference,
  c.creator_sheet, c.raw_json -> 'schemaVersion' as schema_version,
  c.revision, octet_length(c.raw_json::text) as document_bytes,
  c.raw_json -> 'hp' as hp,
  c.raw_json #> '{abilities,scores}' as base_scores,
  c.raw_json #> '{abilities,appendedBonuses}' as appended_ability_bonuses,
  c.raw_json #> '{settings,abilityModifiers}' as ability_modifiers,
  c.raw_json #> '{settings,initiative}' as initiative_settings,
  c.raw_json #> '{derivedOverrides,initiative}' as initiative_override,
  c.raw_json #> '{combat,initiativeModifier}' as stored_initiative,
  coalesce((
    select jsonb_agg(jsonb_build_object('room_id', r.room_id, 'assigned_users', r.assigned_users) order by r.room_id)
    from public.vtt_room_sheets r where r.id = c.reference
  ), '[]'::jsonb) as room_associations
from public.character_sheets c cross join input
where c.id = input.value or c.raw_json ->> 'id' = input.value::text or c.reference = input.value::text;

select count(*) as creator_owned_row_matches
from public.character_sheets
where created_by = 'fac5404e-3501-40ba-97cd-7eb718fd8313'::uuid;

rollback;
```

With the read-only JSON from the identified row, use `validate(raw_json)` for the sheet-core advisory checks and `derive(migrate(raw_json)).initiative` for its final sheet modifier. The VTT document helper exposes `validCreatorDocument(raw_json, raw_json.id)` for creator rows and `validDocument(raw_json, reference)` for repository rows. A creator document can fail the older repository validator by design when its ID differs from the reference suffix. Keep the original ID unchanged. [Core validation](../sheet-core/src/schema.js) · [VTT validation](vtt-character-document.js)

## Verify with an isolated room

Use isolated DM, owner, third-party player, and unrelated DM sessions. Check that a private sheet is undiscoverable and its reference cannot be imported by an unrelated DM. Then test My DMs, direct private sharing, and public discovery. Confirm that discovery returns metadata only, imports preserve the owner's row UUID, and room membership and association still govern reads and writes.

Link a token, assign the character to a third player, and open the renderer from the token. Change HP in each authorized session, reload, and check the standalone creator. Roll initiative using a nonzero modifier. Disable reassignment and confirm that the third player's access ends and the token-link option cannot grant it again. Revoke one room and confirm that its open windows lose access, a stale save fails, token links disappear, and other rooms, the owner's vault, tokens, and initiative entries remain. Check this flow with actual Supabase Realtime after applying the pending room RLS changes.
