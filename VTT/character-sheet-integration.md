<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# VTT character sheet integration

The VTT opens the [actual character creator](../sheet-prototype/index.html) in a floating window. A room association grants access to the existing Supabase document. The creator and the room work against the same row and revision.

## Deploy the database and frontend

In an approved Supabase test project, apply the complete [VTT schema](supabase.sql) in the SQL Editor before publishing the frontend together with its new scripts. The migration keeps existing creator documents, repository-backed documents, and room links. It replaces the old unversioned creator save RPC with `vtt_creator_sheet_save(p_document, p_revision)`. Already-open creator tabs need to reload after the rollout. Keep `character_sheets` in the `supabase_realtime` publication. Configure the archive's Supabase settings and allowed creator return URL for Discord if using it. [VTT setup](README.md#in-supabase)

## Share a creator character

1. Open the Character Creator with the same account that owns the VTT room. Set a name and campaign, and use **Save to vault**. Add a token to a board with a map.
2. In the room, open **Characters**. Choose one of your saved characters by campaign and click **Add to room**.
3. Select the sheet under **Room access**, choose members, and save assignments. In **Edit token**, select **Linked character sheet**, optionally grant access to the token's assigned player, and save the link.
4. Open the sheet from **Characters** or double-click its visible linked token. An eligible tracker row can also open the sheet. A double-click on empty battlefield space still operates the camera.
5. To revoke room access and clear its token links, use **Remove from room**. The creator copy is still available in the owner's vault. Remove its active room associations before deleting it from the vault.

Room association uses the existing character `reference`. The row's `id` is a UUID used for Realtime. The saved `raw_json.id` is the immutable creator ID, which can contain underscores. Creator references use `creator-<owner UUID without hyphens>/s-<hash of document ID>`. Character and campaign names are display labels. Creator-owned rows use `creator_sheet = true`; new rows leave `file_path` empty. Earlier creator rows may still have an internal path from the previous schema. GitHub mapping is configured separately through the repository catalog.

The DM can list and share characters they own. The original owner keeps vault access, while a DM or assigned member must have permission in the requested room to access it there. Unassigned members receive no sheet document. SQL checks the actor, reference, assignment, and revision. Room removal revokes that room's access immediately on the server. Creator deletion takes the same row lock as sharing and checks for existing associations.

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

Each message has namespace `nat1-character-sheet`, `version: 1`, `type`, and composite `characterId`. Payload messages add `data`. Both sides check origin, sender and reference. Snapshot handling does not post edits back to the parent.

## Initiative

On sharing, the VTT computes the modifier with [sheet-core](../sheet-core/src/derive.js) and stores it as `combat.initiativeModifier` with the expected character revision. Creator saves and live edits refresh it with the document changes in a single write. The projection includes effective Dexterity, appended scores and ability bonuses, initiative settings, and overrides, including zero or negative results. It uses the same integer conversion as the creator's dice rolls. The room accepts totals from −1000 to +1000 for this modifier.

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

Open the room in separate DM, assigned-player, and unassigned-player sessions. Add an owned fixture sheet and check that its row UUID remains the same. Link a token, grant its assigned player sheet access, and open the actual renderer from the token. Change HP as each authorized viewer, then reload and verify the latest value. Open the same character in the standalone creator, exercise stale-revision conflict handling, and verify that the two interfaces converge. Roll initiative using an override or other nonzero modifier. Confirm unassigned access is denied and removing the room association leaves the owner row intact.
