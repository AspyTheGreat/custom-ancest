<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# NAT1 character sheet experiment

On Netlify, the homepage’s **Character Sheet (Test)** tile opens Aldric. **All character sheets** opens the standalone library, which includes a fighter, a wizard, and a second campaign for testing. For a local preview with the checked-out example JSON, run `python -m http.server 8000` from the root and open `http://localhost:8000`.

## Catalog and character data

`manifest.json` uses `schemaVersion: 1`. Each campaign has an immutable `id`, a display `name`, and `characters`. A character entry has an `id` unique within its campaign, a display `name`, and a relative `.json` `path` under `character-sheets/`. Set `"public": true` to authorize runtime reads from the standalone library and renderer. IDs use 1–48 lowercase letters, digits, or hyphens and start with a letter or digit. The persistent room reference is `campaign-id/character-id`. Display names can repeat or change.

Each demonstration document uses `schemaVersion: 1`, the catalog’s character `id`, a `name`, and an optional `system`. The demo reads `identity` for species, class, subclass, background, and level, `abilities` for scores, and `combat` for hit points, armor class, speed in feet, and proficiency bonus. `skills` and `savingThrows` map labels to numeric modifiers. `actions`, `features`, `spells`, and `inventory` can contain display strings or named entries with descriptions. Actions also support `attack`, `damage`, and `damageType`. `spellSlots` maps level labels to counts. `resources` is an array of named entries with `remaining` and `maximum` counts. Named inventory entries can have a `quantity`. Include stable `id` values for inventory and resource entries where possible. `notes` is plain text.

The library and VTT read only the catalog when browsing. The standalone renderer loads the current public sheet read-only from GitHub through the Netlify function. Room use opens the shared Supabase working copy when the iframe is ready. A character can be edited by assigned members and DMs in any room that references it. Exporting writes the complete JSON, including notes, to the configured repository. Keep exported information suitable for the repository’s audience and any site deployment that serves those files as static assets. The `public` flag controls runtime reads through the function.

## Renderer and iframe contract

The standalone URL is `renderer/index.html?campaign=iron-harbor&character=aldric`. Add `embedded=1` for the compact presentation. The VTT also adds `live=1`. In live mode the iframe waits for its parent to supply the database document. The standalone renderer resolves both IDs through the manifest and requests the sheet by reference from `GET /.netlify/functions/characterSync`. The function resolves the approved public path against its bundled manifest and returns the current repository document. A loopback static preview uses its local JSON if the function is absent.

The live renderer sends `ready` after mounting its listener. A static embed sends `ready` after rendering, or `load-error` if the document is unavailable.

```js
window.parent.postMessage({
  namespace: "nat1-character-sheet",
  version: 1,
  type: "ready",
  characterId: "iron-harbor/aldric",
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

Set `combat.initiativeModifier` to define an explicit integer initiative modifier. The renderer and server use it before deriving `Math.floor((dexterity - 10) / 2)` from `abilities.dexterity`. They use +0 if neither value yields a modifier in the accepted range of −1000 to +1000. Standalone sheets display the modifier. In a VTT room, **Roll initiative** uses the saved Supabase document and the linked token that opened the sheet. When opened from the dock, the sheet offers a token selector if more than one eligible token is linked.

## Replacing the demo renderer

1. Keep the version 1 catalog and preserve imported campaign and character IDs. Update names and approved relative document paths as needed.
2. Replace the page under `renderer/`, or update the fixed same-origin URL in `catalog.js` and on the homepage when moving the renderer. Accept the same `campaign`, `character`, `embedded`, and `live` query parameters.
3. Implement the live message contract and consume the supplied document. The independent renderer owns field presentation and editing. The current database and sync function accept version 1 documents up to 128 KiB with a stable `id` and a character `name`. Adjust validation as part of a future schema change.
4. Check standalone and embedded views, verify that existing room links still resolve, and try a missing reference. An imported ID removed from the catalog appears unavailable until the DM removes that reference or the entry returns.

## VTT workflow

Apply the updated [VTT SQL](../VTT/supabase.sql) through the existing Supabase migration process. Open **Characters** in a room to import from the catalog, assign imported sheets to one or more members, or open the sheets you can access. In **Edit token**, save a **Linked character sheet**. The optional assignment checkbox grants sheet access to the token’s currently assigned player in that same operation. Removing a sheet from the room removes its token links and grants.

Double-click a visible linked token to open its sheet. Floating windows remember their positions, sizes, and minimized state per room and account in browser storage. Minimizing an open sheet keeps its iframe, scroll state, and Realtime subscription. Closing it releases the subscription. The demo displays attack and damage expressions as reference text.

## Netlify setup and manual synchronization

Deploy `netlify/functions/characterSync.js` with the site. Configure these variables for the function.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | The same Supabase project URL used by the VTT |
| `SUPABASE_SECRET_KEY` | Preferred server-only Supabase secret API key (`sb_secret_…`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Legacy server-only service-role JWT, used when `SUPABASE_SECRET_KEY` is unset or blank |
| `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_TOKEN` | The existing repository configuration and a server-side token with Contents read access for sheet reads and write access for exports |
| `GITHUB_BRANCH` | Optional branch override for the Functions scope. Defaults to `vttes`, where the Deploy Preview’s sheet files are stored |
| `VTT_CHARACTER_SYNC_MANAGERS` | JSON object mapping Supabase UUIDs to allowed sheet or campaign references. For example, `{"<manager-uuid>":["iron-harbor/*","lantern-road/rowan"]}` |

The function bundles the approved manifest and uses it to resolve repository paths. The first room import seeds a working copy from GitHub. Existing room references seed on first open if needed. The initializing DM and DMs who already own a linked room can reuse the existing working copy in another room. Use **Check** to verify current repository status, **Update JSON** to export the database snapshot, and **Sync from JSON** to load the GitHub version. Checks on focus share a one-minute cooldown per open sheet. Character edits make database writes only.

For room synchronization, the function verifies the requesting Supabase user with their session JWT. Administrative database requests send the new secret key in the `apikey` header. The legacy key also uses bearer authorization for those requests. Manual import and export require a listed manager who owns the room and has imported that reference. Destructive conflicts request confirmation tied to the verified database revision and GitHub SHA. The function records the exact snapshot it exported, so newer database edits remain pending. If GitHub accepts an update while the metadata write fails, use **Check** and then **Record synchronization** when the documents match. That action records the matching versions without another commit.

Synchronization and public sheet reads use the GitHub Contents API on `GITHUB_BRANCH` or `vttes` when the variable is unset or blank. Exports use the same branch as reads and their commits end with `[skip netlify]`. Open or refresh a public sheet to see the latest repository version without a new site deployment. Website source commits deploy as usual, including updates to the public catalog or renderer.
