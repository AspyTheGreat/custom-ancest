<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# VTT character sheet integration

The character sheet controls return when a live renderer and real catalog entries are ready. Supabase stores any existing room links, assignments, and working copies.

## Catalog and character data

[The VTT catalog](character-catalog.json) uses `schemaVersion: 1`. Set `renderer` to the live HTML entry point relative to the site root. Each campaign has an immutable `id`, a display `name`, and `characters`. A character entry has an `id` unique within its campaign, a display `name`, and a `.json` `path` relative to `VTT/character-data/`, such as `campaign/character.json`. Set `"public": true` to allow reads through the public Netlify endpoint. IDs use 1–48 lowercase letters, digits, or hyphens and start with a letter or digit. The persistent room reference is `campaign-id/character-id`. Display names can repeat or change.

The VTT reads only the catalog when browsing. Room use opens the shared Supabase working copy when the iframe is ready. Assigned members and DMs can edit the character in any room that references it. Exporting writes the complete JSON, including notes, to the configured repository. Keep exported information suitable for the repository’s audience and any site deployment that serves those files as static assets.

## Renderer and iframe contract

The VTT adds `campaign`, `character`, `embedded=1`, and `live=1` to the configured renderer URL. The iframe waits for its parent to supply the database document. Public integrations can fetch an approved document with `GET /.netlify/functions/characterSync?reference=campaign-id/character-id`.

The live renderer sends `ready` after mounting its listener, or `load-error` when it cannot initialize.

```js
window.parent.postMessage({
  namespace: "nat1-character-sheet",
  version: 1,
  type: "ready",
  characterId: "campaign-id/character-id",
}, location.origin);
```

The envelope above is shared across version 1 messages. Types with a payload add a `data` key.

| Direction | Type | Payload |
| --- | --- | --- |
| VTT → renderer | `character-data` | Complete `character`, `campaign` display label, database `revision`, and acknowledged `editSequence` |
| VTT → renderer | `character-save-status` | `state`, `message`, `retry`, and `discard` |
| VTT → renderer | `character-sync-status` | `state`, `busy`, `canManage`, `editing`, `checkedAt`, `message`, and `reconcile` |
| VTT → renderer | `initiative-roll-status` | A result or error `message`, or `choices` with eligible `tokenId` and `name` values |
| Renderer → VTT | `character-update` | Field `path`, scalar `before` and `value`, database `revision`, increasing local `sequence`, `text` debounce flag, and `items` identifying any indexed entries |
| Renderer → VTT | `character-retry`, `character-discard` | No payload |
| Renderer → VTT | `character-sync` | `check`, `import`, or `export` |
| Renderer → VTT | `initiative-roll-request` | No payload for the initial request, or the chosen token ID as a string |

Both sides check the origin, sender window, version, and composite reference. Supabase validates membership, assignments, revisions, and document identity. Changes to distinct fields can be reapplied to the latest revision. Same-field conflicts ask the user which value to keep. If an indexed entry moved, use the database version and edit it again. Failed saves stay in the open window’s memory for retry. Realtime updates preserve the iframe and redraw only changed sections.

Set `combat.initiativeModifier` to define an explicit integer initiative modifier. The server uses it before deriving `Math.floor((dexterity - 10) / 2)` from `abilities.dexterity`. It uses +0 if neither value yields a modifier in the accepted range of −1000 to +1000. **Roll initiative** uses the saved Supabase document and the linked token that opened the sheet. When opened from the dock, the sheet can offer a token selector if more than one eligible token is linked.

## Connecting the compendium character sheet

The character creator in `sheet-prototype/` keeps an active working copy in browser storage. With Supabase configured, creator sheets are saved in `public.character_sheets`; `character_name` comes from the sheet name, `campaign_name` from the required Campaign field, and `created_by` stores the current Supabase user UUID, including an anonymous guest UUID. The private creator RPCs scope list, update, and delete operations to that owner. **Save to vault** saves the current sheet immediately; edits are also saved automatically. Browser-local vault storage is used only when Supabase is not configured. Apply the latest [Supabase SQL](supabase.sql) before enabling this integration. Creator-owned rows are separate from repository-synchronized sheets and VTT room links. The `embed=1` parameter selects compact styling. [Character creator](../sheet-prototype/index.html) · [Floating window](vtt-sheet-windows.js)

1. Add a live mode that accepts `campaign`, `character`, `embedded=1`, and `live=1`. Register the parent message listener before sending `ready`. Validate the origin, parent window, protocol version, and composite reference. Render the `character-data` snapshot as the sheet's source of truth. Keep sample creation, browser-local persistence, and local file import and reset in the standalone creator.
2. Start with an existing scalar field such as `hp.current`. Send `character-update` with the database revision, previous value, next value, and increasing edit sequence. Reconcile `character-data` messages with pending inputs, and surface save, retry, and conflict states. Initialize editable fields to scalars or `null` in the stored document and give editable indexed records stable IDs. Adding or removing entries, replacing whole arrays, and atomic multi-field actions such as rests need an extension to the parent edit protocol. The parent already saves the complete revision-checked JSON document.
3. Register a pilot character and renderer in `character-catalog.json`. Store a version 1 `sheet-core` export with a nonempty `name` up to 160 characters and an `id` equal to the catalog character slug. The creator's generated `ch_…` ID needs a catalog slug for this export. Keep the document within the database's 128 KiB JSONB size and 48-level nesting limits. Use a new reference for each new character. The sync service checks any existing working copy against its original approved repository path.
4. Preserve VTT initiative by saving the sheet's derived modifier as the integer `combat.initiativeModifier` on seed and whenever initiative changes, in the same document update. The SQL fallback reads `abilities.dexterity`, while `sheet-core` stores the base score at `abilities.scores.dex` and applies bonuses and overrides when deriving initiative. Pass roll requests and results through the existing initiative messages.
5. Load `vtt-character-catalog.js`, `vtt-character-document.js`, `vtt-live-characters.js`, `vtt-sheet-windows.js`, and `vtt-characters.js` in that order before `vtt.js` in `VTT/index.html`. Test the pilot as DM and as an assigned player. Import it in **Characters**, link it to a token, open it from the dock and by double-clicking the token, edit HP, and verify the result in a second session. Check unauthorized access, reload, save conflicts, and initiative with a nonzero override.

The existing SQL can store the `sheet-core` document and enforce the same room access and revision checks. Keeping `combat.initiativeModifier` populated also lets the existing SQL roll correctly for the new sheet.

## VTT workflow

Once enabled, open **Characters** in a room to import from the catalog, assign imported sheets to one or more members, or open the sheets you can access. In **Edit token**, save a **Linked character sheet**. The optional assignment checkbox grants sheet access to the token’s currently assigned player in that same operation. Removing a sheet from the room removes its token links and grants. [VTT SQL](supabase.sql)

Double-click a visible linked token to open its sheet. Floating windows remember their positions, sizes, and minimized state per room and account in browser storage. Minimizing an open sheet keeps its iframe, scroll state, and Realtime subscription. Closing it releases the subscription.

## Netlify setup and manual synchronization

Deploy `netlify/functions/characterSync.js` with the site. Configure these variables for the function.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | The same Supabase project URL used by the VTT |
| `SUPABASE_SECRET_KEY` | Preferred server-only Supabase secret API key (`sb_secret_…`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Legacy server-only service-role JWT, used when `SUPABASE_SECRET_KEY` is unset or blank |
| `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_TOKEN` | The existing repository configuration and a server-side token with Contents read access for sheet reads and write access for exports |
| `GITHUB_BRANCH` | Optional branch override for the Functions scope. Defaults to `vttes`, where the Deploy Preview’s sheet files are stored |
| `VTT_CHARACTER_SYNC_MANAGERS` | JSON object mapping Supabase UUIDs to allowed sheet or campaign references. For example, `{"<manager-uuid>":["campaign-id/*","other-campaign/character-id"]}` |

The function bundles the approved manifest and uses it to resolve repository paths. The first room import seeds a working copy from GitHub. Existing room references seed on first open if needed. The initializing DM and DMs who already own a linked room can reuse the existing working copy in another room. Use **Check** to verify current repository status, **Update JSON** to export the database snapshot, and **Sync from JSON** to load the GitHub version. Checks on focus share a one-minute cooldown per open sheet. Character edits make database writes only.

For room synchronization, the function verifies the requesting Supabase user with their session JWT. Administrative database requests send the new secret key in the `apikey` header. The legacy key also uses bearer authorization for those requests. Manual import and export require a listed manager who owns the room and has imported that reference. Destructive conflicts request confirmation tied to the verified database revision and GitHub SHA. The function records the exact snapshot it exported, so newer database edits remain pending. If GitHub accepts an update while the metadata write fails, use **Check** and then **Record synchronization** when the documents match. That action records the matching versions without another commit.

Synchronization and public sheet reads use the GitHub Contents API on `GITHUB_BRANCH` or `vttes` when the variable is unset or blank. Exports use the same branch as reads and their commits end with `[skip netlify]`. Open or refresh a public sheet to see the latest repository version without a new site deployment. Website source commits deploy as usual, including updates to the public catalog or renderer.
