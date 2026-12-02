# NAT1 character sheet experiment

Serve the repository through the existing static host or run `python -m http.server 8000` from the root. The homepage’s **Character Sheet (Test)** tile opens Aldric. **All character sheets** opens the standalone library, which includes a fighter, a wizard, and a second campaign for testing.

## Catalog and character data

`manifest.json` uses `schemaVersion: 1`. Each campaign has an immutable `id`, a display `name`, and `characters`. A character entry has an `id` unique within its campaign, a display `name`, and a relative `.json` `path` under `character-sheets/`. IDs use 1–48 lowercase letters, digits, or hyphens and start with a letter or digit. The persistent room reference is `campaign-id/character-id`. Display names can repeat or change.

Each demonstration document uses `schemaVersion: 1`, the catalog’s character `id`, a `name`, and an optional `system`. The demo reads `identity` for species, class, subclass, background, and level, `abilities` for scores, and `combat` for hit points, armor class, speed in feet, and proficiency bonus. `skills` and `savingThrows` map labels to numeric modifiers. `actions`, `features`, `spells`, and `inventory` can contain display strings or named entries with descriptions. Actions also support `attack`, `damage`, and `damageType`. `spellSlots` maps level labels to counts, and `notes` is plain text. The renderer computes ability modifiers and displays available fields. The example is read-only and its fields belong to this renderer.

The library and VTT read only the catalog when browsing. Character JSON loads when a sheet opens. Static documents are public on the website. Use demonstration data suitable for public hosting. Room assignments control access to the VTT’s dock and token links.

## Renderer and iframe contract

The standalone URL is `renderer/index.html?campaign=iron-harbor&character=aldric`. Add `embedded=1` to use the compact presentation with internal scrolling. The renderer resolves both IDs through the manifest before fetching any document.

An embedded renderer sends the following message to the exact same origin after it displays the sheet. It sends `load-error` instead of `ready` if the document is unavailable.

```js
window.parent.postMessage({
  namespace: "nat1-character-sheet",
  version: 1,
  type: "ready",
  characterId: "iron-harbor/aldric",
}, location.origin);
```

The VTT checks the origin, the registered iframe’s `contentWindow`, the version and type, and the matching composite reference. Messages control the window’s load status. Room membership and assignments come from Supabase. Extend the contract by documenting new message types and validating them before use.

## Replacing the demo renderer

1. Keep the version 1 catalog and preserve imported campaign and character IDs. Update names and approved relative document paths as needed.
2. Replace the page under `renderer/`, or update the fixed same-origin URL in `catalog.js` and on the homepage when moving the renderer. Accept the same `campaign`, `character`, and `embedded` query parameters.
3. Resolve IDs through the catalog, implement the embedded presentation, and send `ready` or `load-error` using the contract above. The independent renderer owns its data schema, rendering, and internal layout.
4. Check standalone and embedded views, verify that existing room links still resolve, and try a missing reference. An imported ID removed from the catalog appears unavailable until the DM removes that reference or the entry returns.

## VTT workflow

Apply the updated [VTT SQL](../VTT/supabase.sql) through the existing Supabase migration process. Open **Characters** in a room to import from the catalog, assign imported sheets to one or more members, or open the sheets you can access. In **Edit token**, save a **Linked character sheet**. The optional assignment checkbox grants sheet access to the token’s currently assigned player in that same operation. Removing a sheet from the room removes its token links and grants.

Double-click a visible linked token to open its sheet. Floating windows remember their positions, sizes, and minimized state per room and account in browser storage. Minimizing an open sheet keeps its iframe and scroll state. The demo displays attack and damage expressions as reference text.
