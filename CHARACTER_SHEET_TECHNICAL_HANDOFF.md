<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# NAT1 Character Sheet Technical Handoff

## 1. Executive summary

This handoff describes `vttes` at `2c6c8cd` on December 8, 2026, including the character changes from `fb1cac8` (N1hb, PR #54). The Compendium character creator runs a browser editor over a version 1 JSON document. `sheet-core` supplies reusable document, compendium, and calculation functions. `sheet-prototype` owns the edit handlers, view, dice interactions, and persistence coordination. It can save private creator sheets to Supabase using the shared NAT1 account, including an anonymous guest account. It always keeps an active browser-local copy.

VTT room-linked sheets use a separate persistence and authorization workflow. The parent modules, JSON synchronization function, RPCs, and initiative support are present. The VTT entry point omits the character scripts, the shipped catalog is empty, and the current creator implements no VTT live handshake. The shared `character_sheets` table holds two row types with different identities and save semantics. Reusing the table does not connect the creator to room sharing. [Creator initialization and save paths](sheet-prototype/prototype.js#L236) · [VTT entry point](VTT/index.html#L18) · [Catalog](VTT/character-catalog.json) · [Database model](VTT/supabase.sql#L55)

The main development constraints are inconsistent creator autosaving, a calculation engine only partly fed by the renderer, and a live edit protocol limited to existing scalars. A durable integration needs a clear owner-to-room document lifecycle, one derivation path for values the VTT consumes, and revision-safe operations for list edits and compound gameplay actions. Section 24 gives a staged development order. [Creator edit handlers](sheet-prototype/prototype.js#L1543) · [Derivation](sheet-core/src/derive.js#L66) · [VTT edit contract](VTT/vtt-character-document.js#L29)

## 2. Current development status

| Status | Capability at this snapshot |
| --- | --- |
| Implemented and verified | Existing Node tests cover model creation and migration, representative calculations, compendium providers and content insertion, eligibility, HTML helpers, local vault, catalog resolution, mocked repository sync, and VTT geometry and upload guards. Additional local Node probes covered specific boundaries in sections 7, 16, and 18. |
| Implemented but not runtime verified | Standalone editor, compact creator iframe, browser edit and roll controls, creator Supabase vault and account flows, local file import and export, and VTT manual turn tracker. Code paths are present. Browser and hosted-service verification is described in section 22. |
| Partially implemented | Creator autosaving excludes direct input changes and hit-die rolls. The Spells page displays per-level slot totals and remaining counts, while slot spending and recovery remain manual. Class/species lookups do not feed the creator's main derivation calls. Portable dock Save and forwarded drop depend on a ready message absent from the child. The rules engine implements selected mechanics and manual adjustments. |
| Retained but inactive | Catalog-backed VTT room imports, authorized live character windows, revision-aware scalar editing, public catalog character reads, and sheet-based initiative. The shipping catalog has zero entries and no renderer. The former standalone public renderer and demos were removed. |
| Not implemented | A creator library-to-room workflow, generic gameplay operations API, full edition rules engines, live renderer adapter, equipment-driven AC, automated spellcasting, condition engine, and integrated token stats. |
| Unknown or unverifiable | Which SQL revisions are applied to any hosted Supabase instance, Netlify Function configuration in a deployed environment, and real multi-client behavior after reactivation. |

**Git history.** `4b1a04e` introduced both `sheet-core/` and `sheet-prototype/` on December 4 in the available history. `a7c7f81` is the introduction visible in the current mainline's path history. Licensing-only commits touched these directories afterward. `a015a92` (December 6, PR #52) added the compendium drag, portable frame, and spell-source work. `fb1cac8` (December 8) expanded creator UI and rules/settings, added the generated class hit-die index and local vault tests, and wired creator-specific Supabase saving. `2c6c8cd` adds the older VTT feature inventory. That inventory describes the VTT at `472fd7d`, before the creator vault changes in `fb1cac8`.

The VTT track predates the current creator. `0d3c4f6` and `0e6d152` (December 2) added the old room sheet renderer, catalog/public reads, and Supabase–GitHub sync. `05acd9f` set the branch handling. `985343f` (December 3) added the tracker and sheet initiative. `f7bd4df` (December 7) removed the old renderer, library, and sample documents while retaining the parent integration. An earlier Discord-only `vtt_character_vault` remains in SQL. The current creator calls `vtt_creator_sheet_*` instead. [VTT historical snapshot](VTT/feature-inventory.md) · [Integration guide](VTT/character-sheet-integration.md) · [Legacy SQL vault](VTT/supabase.sql#L2680)

## 3. Repository and module inventory

| Path | Responsibility and public interface |
| --- | --- |
| [sheet-core/package.json](sheet-core/package.json) and [src/index.js](sheet-core/src/index.js) | Private, dependency-free ESM package `@nat1/sheet-core` 0.1.0. The barrel re-exports sheet-core's source modules. The browser imports it by relative path. |
| [schema.js](sheet-core/src/schema.js) | `SCHEMA_VERSION`, default rules and settings, ability/skill/proficiency metadata, `abilityMod`, `createCharacter`, `migrate`, advisory `validate`. |
| [derive.js](sheet-core/src/derive.js) | `totalLevel`, `proficiencyBonus`, `effectiveScores`, `abilityMods`, `applyDerivedOverride`, `derive`, and slot derivation. Pure calculation from a document plus optional resolved context. |
| [class-progression.js](sheet-core/src/class-progression.js) | Spell-slot table extraction from 5etools `classTableGroups`, progression normalization, full-caster and pact rows, and multiclass contribution helpers. |
| [compendium.js](sheet-core/src/compendium.js) and [content-ref.js](sheet-core/src/content-ref.js) | `KINDS`, `SPELL_LEVELS`, `createMemoryProvider`, `createFetchProvider`, `resolveContentRef`, `ref`, `keyOf`, `classFeatureKey`, `snapshot`, `applyAppended`. Data loading, stable content identity, and presentation-oriented reference overlay. |
| [eligibility.js](sheet-core/src/eligibility.js) | Eligibility status constants and structured field names, `buildEligibilityContext`, `registerRule`, `rulesForEntry`, `hasEligibilityInfo`, `checkEligibility`. Advisory and pluggable. |
| `add.js` | `ADD_TARGETS`, `addTargetFor`, `refFromEntry`, `addEntryToCharacter`, `featuresFromRace`, `resourcesFromRace`, `resourcesFromItem`, `customAncestryToRace`. Content insertion and limited ancestry preprocessing. |
| [render.js](sheet-core/src/render.js) | `escapeHtml`, `renderInline`, `renderEntry`, `renderEntries`. Small escaped HTML string renderer for 5eTools-style text and entry trees. |
| [persistence.js](sheet-core/src/persistence.js) | `serialize`, `deserialize`, `exportBlob`, `emptyCharacter`, memory storage, browser working-copy and named-vault adapters. The adapters differ in method signatures. They are factories rather than an application store. |
| [generator](sheet-core/tools/generate-class-hit-dice.js), [hit dice](compendium/data/class/class-hit-dice.json), and [class options](compendium/data/class/class-options.json) | Node script generates the compact name, source, and hit-die-face index plus class options (including caster metadata and normalized slot progressions) from checked-in class data. Runtime falls back to full class files if needed. Generation is a maintenance command, not a browser build step. |
| [sheet-prototype/index.html](sheet-prototype/index.html) and [prototype.js](sheet-prototype/prototype.js) | Direct creator entry. HTML owns the account/vault UI and `#proto-root`. The ES module owns the active document, tabs, HTML templates, edits, dice, local and cloud persistence, and browser dialogs. |
| [sheet styles](sheet-prototype/styles.css) and [reference artifact](sheet-prototype/reference_sheet_artifact.json) | Standalone, compact, responsive and print styles. The JSON artifact describes a three-page reference form and mapping hints. No runtime loads it as a character document. |
| [portable.js](sheet-prototype/portable.js) and [portable.css](sheet-prototype/portable.css) | Compendium dock injection, compact iframe, resize/move/minimize controls, and attempted Save/drop forwarding. It shares the creator's browser storage. |
| [compendium-dnd.js](sheet-prototype/compendium-dnd.js), [Compendium landing page](compendium/index.html#L41), [navigation.js](compendium/js/navigation.js#L933), and [custom ancestry](compendium/custom_ancest.html#L2281) | Direct creator link, portable-frame injection, entity drag metadata, roll bridge, and source for custom-ancestry exports. |
| [Shared account client](Shared/account.js), [account UI](Shared/account-ui.js), and [Discord flow](Shared/account-discord.js) | Browser session reuse, PKCE Discord sign-in/linking, account controls, owner-scoped creator RPC calls. Uses VTT Supabase configuration and a lazy-loaded Supabase JS v2 browser client. |
| [VTT catalog](VTT/vtt-character-catalog.js), [document helpers](VTT/vtt-character-document.js), [character dock](VTT/vtt-characters.js), [sheet windows](VTT/vtt-sheet-windows.js), [live client](VTT/vtt-live-characters.js) | Retained browser host for room access, same-origin iframe, queued scalar edits, save and sync statuses, and initiative requests. |
| [VTT board](VTT/vtt.js), [room client](VTT/vtt-sync.js), [tracker](VTT/vtt-turn-tracker.js), [SQL](VTT/supabase.sql), and [characterSync](netlify/functions/characterSync.js) | Active board and manual tracker, retained room sheet transport and authorization, persistent data, and the separate server-side GitHub adapter. |

No build or bundler is required for the sheet. Serve the repository root through HTTP so module imports and JSON fetches resolve. The browser runtime uses ES modules, browser storage, Blob/File APIs, dialogs, events, and Fetch. Supabase and Discord configuration apply to account features. Netlify/Node and its server configuration apply to repository sync only. The Node test runner ships with Node and requires no project dependencies. `cd sheet-core` then `npm run gen:class-hit-dice` updates the generated asset when intentionally maintaining it. [Package scripts](sheet-core/package.json) · [Creator markup](sheet-prototype/index.html) · [VTT setup](VTT/README.md#in-the-repository)

## 4. Architecture and data-flow diagrams

`sheet-core` can be independently imported into a static page, a browser integration, or Node. It consumes plain JSON and an optional resolved entity context. Its pure calculation and content helpers have zero DOM dependency. Storage and Fetch adapters depend on host APIs or an injected host. The core has no store, subscriber, transaction coordinator, or mounted UI. Reusing the renderer requires refactoring its closure-bound state and side effects. The portable Compendium mode reuses the whole page via iframe. [Core public API](sheet-core/src/index.js) · [Provider injection](sheet-core/src/compendium.js#L53) · [Creator initialization](sheet-prototype/prototype.js#L349)

```mermaid
flowchart LR
    C["Compendium JSON and drag source"] --> P["Fetch provider and drop adapter"]
    P --> A["Core content insertion"]
    A --> S["Creator in-memory JSON"]
    U["User inputs and actions"] --> H["Prototype event handlers"]
    H --> S
    S --> D["Core derive plus prototype calculations"]
    D --> R["HTML templates for active tab"]
    R --> U
    L["Browser working copy"] --> S
    S --> L
    S --> F["JSON export"]
    S --> V["Save to vault or scheduled creator save"]
    V --> T["Owner-scoped creator RPCs or local fallback vault"]
```

```mermaid
flowchart LR
    G["Approved GitHub JSON"] <-->|"Seed or explicit sync"| N["Netlify characterSync"]
    N <-->|"Privileged sync RPC with verified actor"| B["Room-linked Supabase working document"]
    B <-->|"Access-checked read and revision-checked save"| P["VTT floating sheet host"]
    B -->|"Realtime update"| P
    P <-->|"Version 1 postMessage protocol"| I["Required same-origin live renderer"]
    I --> D["Reusable sheet-core derivation"]
    B -->|"Stored initiative projection"| T["VTT server roll and tracker"]
```

The second diagram is the retained contract. The `sheet-prototype` page currently uses the first diagram in both standalone and compact mode. Creator saves and GitHub sync share a physical table with independent ownership and revision semantics, described in sections 10 and 17. [Live client](VTT/vtt-live-characters.js) · [Supabase persistence](VTT/supabase.sql#L64)

## 5. Complete character schema

The core JavaScript factory is the schema definition. There is no formal JSON Schema or strict nested validator. The defaulted fields below are the complete core root shape. The optional extensions table records additional fields actually read or written by the creator and VTT. JSON objects, arrays, numbers, strings, booleans, and null appear in documents. Derived results are returned by `derive` and are separate from the document. [Factory and migration](sheet-core/src/schema.js#L73) · [Derived view](sheet-core/src/derive.js#L157)

| Root field | Stored shape and default |
| --- | --- |
| `schemaVersion`, `id`, `name` | Version `1`, generated `ch_<base36 time>_<random>` string, blank name. The ID persists during JSON round-trips and is the creator vault upsert key. Renaming keeps the ID. |
| `ruleset`, `editionBaseline`, `contentSources` | `"2024"`, `"N1HB"`, `["XPHB","N1HB"]`. Metadata with no loader restriction or edition switch in `derive`. |
| `identity` | Blank string defaults for `playerName`, `alignment`, `age`, `height`, `weight`, `eyes`, `skin`, `hair`, `appearance`, `backstory`, `campaignNotes`, `personalityTraits`, `ideals`, `bonds`, `flaws`, `alliesOrganizations`, `additionalFeaturesTraits`, `treasure`, `notes`, `symbol`. `backstoryPages` and `campaignNotesPages` hold independent page arrays for the Bio page's character backstory and campaign notes windows; migration seeds either array from its summary string when missing, empty, or malformed. `size`, `species`, `background` start null. Species/background normally hold content references. Background text editing can leave a partial object containing only its name. |
| `classes[]` | Empty. Insertions produce `{ref, subclass, level, appended, notes}`; `ref` and `subclass` can be null. New class level defaults to 1. Class imports also store optional `casterProgression` and trimmed `slotProgression` rows when the class entity provides them; the creator adds `casterOverride`, `hitDiceFaces`, and `customClass`. No stored total level. |
| `abilities` | `scores` uses `str/dex/con/int/wis/cha`, each 10. `custom` lists user-defined attributes `{id,name,score}`; their scores and modifiers (including optional `settings.abilityModifiers[id]`) are derived into `d.customAbilities` and can govern skills and custom saves. `scoreSources` and `appendedBonuses` default to empty arrays. Derivation consumes numeric `{ability, value}` score bonuses. Provenance is descriptive. |
| `proficiencies` | Empty `skills`, `saves`, `saveExpertise`, `armor`, `weapons`, `tools`, `languages`, `expertise`, `appended`, and `customSkills` arrays. Built-in skills accept names or IDs. Custom skills use `{id,name,ability,proficient,expertise,notes}` where populated. `skillAbilityOverrides` maps skill IDs to ability keys. `reliableTalent` maps skill keys (built-in IDs or `custom-<id>`) to `'reliable'` or `'default'`; `'reliable'` makes that skill's roll formula replace d20 results below 10 with 10 (`r10<10`). `skillBonuses` maps the same skill keys to custom bonus text: plain numbers are added to the derived modifier and dice expressions are appended to the roll formula. `customSaves` uses `{id,name,ability,source?,proficient,expertise,notes}` for user-defined saving throws; `source:"attribute"` marks the automatic save created for a custom attribute and `source:"custom"` marks a manually added save. Attribute saving throws sort above manually added custom saving throws in `d.customSavingThrows` and Settings, while the stored array keeps its original order and each derived save exposes `sourceIndex` for edits and proficiency toggles. `saveBonuses` maps standard ability keys or `custom-<id>` keys to bonus text, where numeric portions add to the derived save modifier and dice expressions append to the save roll formula (also exposed via `d.customSavingThrows`). `halflingLuck` defaults false and adds a one-time reroll of natural 1s (`ro<2`) after the leading die of d20 roll formulas. `jackOfAllTrades` and `guidance` default false; `skillBonus` and `saveBonus` default 0. |
| `features[]`, `feats[]` | Empty. Added record shape includes `ref`, `snapshot`, `grantedBy`, nullable `level`, `name`, `source`, `appended`, `notes`, `eligibility`, and `addedWhileIneligible`. Feature rows can also store `hidden`. Feats have their own collection with no dedicated current UI list. |
| `inventory[]`, `currency` | Empty inventory. A row can include content-record fields plus `quantity`, `equipped`, `attuned`, and `containerId`, which start at 1, false, false, and null for a blank item. `cp/sp/ep/gp/pp` are integer-like numeric inputs defaulting to 0. Equipment and container fields are data only in the current editor. |
| `spells` | Nullable `spellcastingClass`, `spellcastingAbility`, `spellsKnownTotal`; empty `known`, `prepared`, `alwaysPrepared`; `slots` and `additionalSlots` objects; `enableAdditionalSpellLevels:false`, empty `additionalSpellLevels` array; blank `notes`. Entries can be content records with level and a display snapshot. Prototype adds `trackingState` on some records and optional per-spell `spellClass` (`name|source` key for a class in `classes`) plus `spellcastingAbility` (lowercase ability or null); spell snapshots may also carry optional text overrides `castingTime`, `rangeText`, `durationText`, `description`, and boolean `concentration`. Slots use decimal string keys and entries `{total, used}`; `additionalSpellLevels` lists optional extra levels 10-99 shown by the Additional Spell Slots table. |
| `hp`, `deathSaves` | `hp = {maxOverride:null, bonusMax:0, current:null, temp:0, showConditionLabels:false, hitDiceSpent:{}}`. Hit dice use a class name and source joined by a pipe, or the shared key `__all`. `deathSaves = {successes:0, failures:0}`. Prototype adds three-color arrays and syncs the counts. |
| `movement` | `speed`, `climb`, `swim`, `fly`, `burrow` default null. `doubleSpeed:false`, `bonusSpeed:0`. Speed is interpreted by both the core and prototype as described in section 7. |
| `senses` | Object with keys `darkvision`, `blindsight`, `tremorsense`, `truesight`, and `aethersense`. Each entry is `{state, value}` where `state` is the tri-state circle value `'white'`, `'green'`, or `'blue'` (default `'white'`) and `value` is the range in feet (nonnegative whole number or null). Migration backfills missing entries. |
| `resources[]` | Empty. Rows can store `id,name,current,max,notes,resetOn` and optionally `maxSource` (`proficiencyBonus`, `classLevel`, or `characterLevel`). Reset values `none`, `short`, `long`, and `dawn`. When `maxSource` is `'proficiencyBonus'`, the displayed/max value follows the character's proficiency bonus. When `maxSource` is `'classLevel'` or `'characterLevel'`, rows may carry `maxByLevel` (`[{level,max}]` thresholds, last threshold at or below the level wins), `className`/`classSource` (classLevel only), and `fallbackLevel`; `derive()` recalculates the maximum as the owning class (or sum of class levels for characterLevel) changes, and without `maxByLevel` the level itself is the maximum. The max field is disabled while any of these derived sources applies. Unticking the `use proficiency` checkbox clears `maxSource`, restoring manual editing. Partial short-rest recovery is not modeled: features that regain only one use (or half their uses) on a short rest and all uses on a long rest are tagged `resetOn: "long"` with the short-rest recovery recorded in `notes`, so resting does not overstate uses. Empty boxes can create partial entries. Display defaults to at least two slots, including placeholders. |
| `attacks[]` | Empty. Rows use `{name,bonus,damage,notes}`. Damage is text, optionally starting with a dice expression. No target, range, weapon link, or action economy tracking. |
| `settings` | `coreDie:"1d20"`, `rollQuery:"query"`, `autoDamageRoll:false`, `shortLongRest:true`, `criticalRange:20`, `proficiencyBonus:null`. `initiative:{modifier:0,rollMode:"normal",addDex:true}`. Six `abilityModifiers` zeroes. Zero for all `globalModifiers` keys in the example. Five `showGlobalModifiers` flags default true. `hitDice:{trackPerClass:true,fallbackFaces:10}`. |
| `derivedOverrides`, `warningOverrides` | Empty object and array. Core reads `ac`, `initiative`, `speed`, `spellSaveDc`, and `spellAttack` overrides by exact name. Ignore records are `{flagId,ignored:true}`. |
| `flags`, `provenance`, `inspiration`, `xp` | Default empty array, empty object, false, and 0. Flags/provenance are non-authoritative caches. Experience is stored with no progression action. |
| `createdAt`, `updatedAt`, `appVersion` | Null, null, and `"sheet-core@0.1.0"`. Prototype updates `updatedAt` on most changes. Vault records separately track timestamps. |

**Additional supported shapes and identifiers**

- A `ContentRef` contains `type`, `name`, `source` and `mode` (`reference` or `snapshot`). It can include a lowercase key, a snapshot, and appended fields. Mode and type select resolution. `classFeatureKey` can build packed class-feature keys; class/subclass feature refs use `featureKeyOf` (name, class, class source, subclass, level, source) so repeated names remain distinct. Generic providers and simple drags still use name and source. Content identity differs from a unique editable row ID. Features, attacks, inventory, spells, and class records often have no independent `id`. [Reference helpers](sheet-core/src/content-ref.js) · [Add records](sheet-core/src/add.js#L329)
- The creator adds `campaign` as a trimmed display string, required for saving through creator RPCs. It also stores `inspirations[]` as `{id,name,checked,note}` with reserved `bardic` and `heroic`; derives `inspiration` from any checked row; and stores `deathSaves.successSlots` and `failureSlots` with three `white/red/black` values each. Both red and black count toward the totals. [Creator defaults](sheet-prototype/prototype.js#L411) · [Inspiration and death saves](sheet-prototype/prototype.js#L1872)
- `proficiencies.lists` adds categorised `{id,name,state}` records, with `ability` for tools; `listsSeeded` prevents reseeding legacy arrays. Categories are weapons, languages, armor, tools, vehicles, and other. The tri-state view uses white, green, and blue. Those edits are independent of the older proficiency arrays consumed by some core APIs. [Proficiency list normalization](sheet-prototype/prototype.js#L2000)
- A room-oriented initiative projection `combat.initiativeModifier` is accepted by the VTT backend. It is an integration extension, absent from factory and creator output. The core migration preserves unknown root keys, but the creator supplies no writer for it. [VTT projection](VTT/supabase.sql#L1133)
- Conditions, structured resistances/immunities, exhaustion, concentration, carrying-capacity inputs, status timers, and generic effects have no first-class gameplay model. Ancestry snapshots or feature notes may contain related information, and HP threshold labels are presentation only. Senses have first-class `senses` data with six fixed tri-state entries and feet values; they have no derived gameplay effect. Equipment flags, `spells.alwaysPrepared`, `spellsKnownTotal`, some identity details, and custom-skill records have partial UI support. [Schema](sheet-core/src/schema.js#L82) · [Ancestry conversion](sheet-core/src/add.js#L209) · [Creator Stats](sheet-prototype/prototype.js#L991) · [Creator Spells](sheet-prototype/prototype.js#L1276)

**Validation and normalization.** `createCharacter` shallowly combines defaults with supplied overrides and calls `migrate`. Migration forces version 1, backfills several containers, replaces selected malformed collections with empty arrays, and preserves unfamiliar root fields. It is not a version-by-version conversion or comprehensive nested type check. In particular, it reconstructs `abilities` from its recognized fields, so unknown children of `abilities` can be lost. `validate` reports a missing ID, a score outside 1–30 or of the wrong type, and an absent/empty class list. It does not enforce integer scores, string IDs, class levels, schema version, or name; the current import does not call it. `deserialize` wraps JSON parsing and migration and returns null on exceptions. The UI applies additional limited normalization. Standalone import has no coded size/depth ceiling. Browser quota, creator SQL, and room validation are separate boundaries. [Schema validation](sheet-core/src/schema.js#L130) · [Deserialize](sheet-core/src/persistence.js#L7) · [Import guard](sheet-prototype/prototype.js#L2283) · [Database limits](VTT/supabase.sql#L126)

## 6. Representative character JSON

This complete example starts with `createCharacter`, uses the creator's sample-style Fighter data, and populates one supported item, attack, and resource. It has a creator-style ID and a campaign. It round-trips through the core serializer and has zero advisory `validate` issues. It derives AC 11, initiative +1, and 28 maximum HP under the creator's current `derive(character)` call. The equipped Chain Mail is stored data. A catalog-backed room copy needs its own slug ID. [Sample builder](sheet-prototype/prototype.js#L376) · [Factory](sheet-core/src/schema.js#L73) · [Serialization](sheet-core/src/persistence.js#L7)

```json
{
  "schemaVersion": 1,
  "id": "ch_example_01",
  "name": "Sample Fighter",
  "ruleset": "2024",
  "editionBaseline": "N1HB",
  "contentSources": [
    "XPHB",
    "N1HB"
  ],
  "identity": {
    "playerName": "Prototype",
    "alignment": "Neutral Good",
    "age": "",
    "height": "",
    "weight": "",
    "eyes": "",
    "skin": "",
    "hair": "",
    "size": null,
    "appearance": "",
    "backstory": "",
    "backstoryPages": [""],
    "campaignNotes": "",
    "campaignNotesPages": [""],
    "personalityTraits": "",
    "ideals": "",
    "bonds": "",
    "flaws": "",
    "alliesOrganizations": "",
    "additionalFeaturesTraits": "",
    "treasure": "",
    "notes": "",
    "species": {
      "type": "race",
      "name": "Human",
      "source": "XPHB",
      "mode": "reference",
      "appended": []
    },
    "background": {
      "type": "background",
      "name": "Acolyte",
      "source": "XPHB",
      "mode": "reference",
      "appended": []
    },
    "symbol": ""
  },
  "classes": [
    {
      "ref": {
        "type": "class",
        "name": "Fighter",
        "source": "N1HB",
        "mode": "reference",
        "appended": []
      },
      "subclass": null,
      "level": 3,
      "appended": [],
      "notes": ""
    }
  ],
  "abilities": {
    "scores": {
      "str": 16,
      "dex": 12,
      "con": 14,
      "int": 10,
      "wis": 10,
      "cha": 8
    },
    "scoreSources": [],
    "appendedBonuses": []
  },
  "proficiencies": {
    "skills": [
      "Athletics",
      "Perception"
    ],
    "saves": [
      "str",
      "con"
    ],
    "armor": [
      "light",
      "medium",
      "heavy",
      "shield"
    ],
    "weapons": [
      "simple",
      "martial"
    ],
    "tools": [],
    "languages": [],
    "expertise": [],
    "appended": [],
    "customSkills": [],
    "skillAbilityOverrides": {},
    "reliableTalent": {},
    "skillBonuses": {},
    "halflingLuck": false,
    "saveBonus": 0,
    "saveExpertise": [],
    "jackOfAllTrades": false,
    "guidance": false,
    "skillBonus": 0
  },
  "features": [],
  "feats": [],
  "inventory": [
    {
      "ref": null,
      "snapshot": null,
      "name": "Chain Mail",
      "quantity": 1,
      "equipped": true,
      "attuned": false,
      "containerId": null,
      "grantedBy": "",
      "source": "",
      "appended": [],
      "notes": ""
    }
  ],
  "currency": {
    "cp": 0,
    "sp": 0,
    "ep": 0,
    "gp": 15,
    "pp": 0
  },
  "spells": {
    "known": [],
    "prepared": [],
    "alwaysPrepared": [],
    "slots": {},
    "spellcastingClass": null,
    "spellcastingAbility": null,
    "spellsKnownTotal": null,
    "notes": ""
  },
  "hp": {
    "maxOverride": 28,
    "bonusMax": 0,
    "current": 28,
    "temp": 0,
    "showConditionLabels": false,
    "hitDiceSpent": {}
  },
  "movement": {
    "speed": null,
    "climb": null,
    "swim": null,
    "fly": null,
    "burrow": null,
    "doubleSpeed": false,
    "bonusSpeed": 0
  },
  "senses": {
    "darkvision": { "state": "white", "value": null },
    "blindsight": { "state": "white", "value": null },
    "tremorsense": { "state": "white", "value": null },
    "truesight": { "state": "white", "value": null },
    "aethersense": { "state": "white", "value": null }
  },
  "deathSaves": {
    "successes": 0,
    "failures": 0
  },
  "resources": [
    {
      "id": "res_example",
      "name": "Second Wind",
      "current": 1,
      "max": 2,
      "notes": "",
      "resetOn": "short"
    }
  ],
  "attacks": [
    {
      "name": "Longsword",
      "bonus": 5,
      "damage": "1d8 + 3 slashing",
      "notes": ""
    }
  ],
  "settings": {
    "coreDie": "1d20",
    "rollQuery": "query",
    "autoDamageRoll": false,
    "shortLongRest": true,
    "criticalRange": 20,
    "proficiencyBonus": null,
    "initiative": {
      "modifier": 0,
      "rollMode": "normal",
      "addDex": true
    },
    "abilityModifiers": {
      "str": 0,
      "dex": 0,
      "con": 0,
      "int": 0,
      "wis": 0,
      "cha": 0
    },
    "globalModifiers": {
      "savingThrow": 0,
      "skill": 0,
      "attack": 0,
      "damage": 0,
      "armorClass": 0,
      "magicAttack": 0,
      "spellSaveDc": 0,
      "deathSave": 0
    },
    "showGlobalModifiers": {
      "savingThrow": true,
      "skill": true,
      "attack": true,
      "damage": true,
      "armorClass": true
    },
    "hitDice": {
      "trackPerClass": true,
      "fallbackFaces": 10
    }
  },
  "derivedOverrides": {},
  "warningOverrides": [],
  "flags": [],
  "provenance": {},
  "inspiration": false,
  "xp": 0,
  "createdAt": null,
  "updatedAt": null,
  "appVersion": "sheet-core@0.1.0",
  "campaign": "Example Campaign"
}
```

## 7. Calculation engine

`derive(character, resolved = {})` returns a fresh calculated view. A caller can supply resolved class entities and species. The creator's `render`, `capCurrentHp`, and dice handlers call `derive(character)` without that context. `readClassHitDice` separately loads dice faces for the hit-dice controls. Recalculations occur on rerender and in handlers that need a current value. General calculation outputs stay out of the saved document. [Core calculation](sheet-core/src/derive.js#L66) · [Creator hit-die loader](sheet-prototype/prototype.js#L452) · [Renderer](sheet-prototype/prototype.js#L861)

| Statistic | Rule, input, and override |
| --- | --- |
| Effective abilities | `effectiveScores` adds all numeric `abilities.appendedBonuses[].value` for each ability to the base score. `abilityMod` uses `floor((score - 10) / 2)`, with 0 for nonfinite input. `derive` adds a finite `settings.abilityModifiers[ability]` to the modifier. The score field displays the effective score and writes the base, so editing an already-adjusted displayed score can reapply its appended bonus. [Core](sheet-core/src/derive.js#L35) · [Stats](sheet-prototype/prototype.js#L991) |
| Level and proficiency | `totalLevel` sums numeric class levels, falling back to 1. Standard proficiency is +2, +3, +4, +5, or +6 over levels 1–4, 5–8, 9–12, 13–16, and 17–20; the lookup clamps at 20. A finite nonnegative `settings.proficiencyBonus` overrides the table. The Settings input enforces 0–20 on change. [Core](sheet-core/src/derive.js#L22) · [Settings handler](sheet-prototype/prototype.js#L1543) |
| Saving throws | Effective ability modifier plus proficiency once for a proficient save, twice for expertise, plus local `saveBonus` and global `savingThrow`. Proficiency is a set of explicit saves and supplied classes' `entity.proficiency`. The creator uses stored saves. [Core](sheet-core/src/derive.js#L85) |
| Skills and passive Perception | Standard ability or valid per-skill override, plus proficiency/extra proficiency for expertise, else half proficiency rounded down for untrained Jack of All Trades. Adds skill and global skill bonuses plus the numeric portion of the skill's custom `skillBonuses` entry; dice expressions in that entry are appended to the roll formula instead. Resolved classes can grant fixed starting skills; choice entries are skipped. Passive Perception is 10 + Perception. `customSkillMod` duplicates related arithmetic in the renderer. Skills with `proficiencies.reliableTalent` set to `'reliable'` use a d20 reroll-below-10 suffix (`r10<10`) in their roll formulas, including under advantage/disadvantage and with global skill modifiers appended. When `proficiencies.halflingLuck` is enabled, d20 check, save, initiative, death-save, spell-attack, and attack formulas include `ro<2` (reroll a natural 1 once) immediately after the leading die term, before `r10<10` and appended modifiers. Tool rows use their ability modifier and zero, one, or two proficiency bonuses with their own list state. [Core](sheet-core/src/derive.js#L103) · [Custom skills](sheet-prototype/prototype.js#L1236) · [Tool rows](sheet-prototype/prototype.js#L2054) |
| AC and initiative | AC is `10 + mods.dex + globalModifiers.armorClass`. Use `ac.value` for the override-aware result; `ac.ac` and `ac.base` retain the unarmored value. Initiative is `mods.dex` unless `settings.initiative.addDex` is false, plus `settings.initiative.modifier`. A non-null `derivedOverrides.ac` or `initiative` replaces the corresponding result. Gear is inert for AC. [Core](sheet-core/src/derive.js#L124) |
| Max, current, and temp HP | `deriveHP` uses resolved hit dice to give a maximum first die, then fixed `floor(faces/2)+1`, plus CON per level, with computed minimum 1. Finite `hp.maxOverride` supplies the base and nonnegative `bonusMax` is additive. Unknown dice yield an incomplete flag and possibly no max. Current falls back to max when null; temp is separate. **Verified multiclass defect:** the loop adds an average increment twice for each class after the first. Level 1 d10 plus level 1 d6 at CON +2 gives 24 where one increment per level gives 18. The creator mainly uses manual max because it passes no resolved classes. [Core](sheet-core/src/derive.js#L202) · [Creator clamp](sheet-prototype/prototype.js#L492) |
| Attack and damage | `attackEntry` combines manually stored `attacks[].bonus` with global attack modifier. The roll helper truncates its modifier. `rollDamage` extracts the leading dice expression from damage text and adds the global damage modifier. Weapon, ability, proficiency, critical damage, and ammo mechanics have no automatic calculation. [Attack row](sheet-prototype/prototype.js#L2230) · [Damage](sheet-prototype/prototype.js#L645) |
| Spell attack and save DC | Manual spellcasting ability first, else the first resolved caster's ability. Attack = proficiency + ability mod + `magicAttack`; DC = 8 + proficiency + ability mod + `spellSaveDc`. A missing ability contributes 0. `derivedOverrides.spellAttack` and `spellSaveDc` replace totals. [Core](sheet-core/src/derive.js#L233) |
| Spell slots | Single non-pact casters use their imported class slot table (from the class entry or resolved entity), with 5etools progression metadata as fallback; classes without casting progression derive no slots unless a caster override is selected. The class settings dropdown offers Default (uses the class's own slot table), quarter-caster, third-caster, half-caster, two-thirds caster, three-fourths caster, full caster, and pact caster; fractional overrides use `ceil(level * fraction)` on the full-caster table, full uses the class level directly, and pact uses the N1HB Warlock table. Multiple shared casters sum rounded class-level contributions and look up the full-caster table: half casters round down, artificers and 2024 progression classes round as their metadata specifies, and fractional explicit overrides use their rounded-up fractions. Pact Magic, including a pact-caster override, is added into the same per-level totals when mixed (separate slot recovery is not modeled). Unresolved classes with known spells still estimate at total level with a flag; resolved non-casters do not. Class levels clamp at 20. Class-derived rows cover spell levels 0-9; when **Enable additional spell levels** is checked, added levels 10-99 extend the derived slot list and Additional Spell Slots table. The Additional Spell Slots table shows only LEVEL and ADDITIONAL columns; stored `spells.slots[level].total/used` still change displayed counts on the spells page. [Core](sheet-core/src/derive.js#L336) [Slot markup](sheet-prototype/prototype.js#L1791) |
| Movement speeds | Core walk is the supplied species' numeric speed or `speed.walk`, else 30, replaced by `derivedOverrides.speed` if present. In `movementValues`, the prototype uses a manual walk override or that result, adds `bonusSpeed`, then doubles all modes when enabled. Default climb/swim is half the undoubled adjusted walk rounded down to a 5 ft step; fly/burrow default 0. Input handling reverses the displayed multiplier and walk bonus before storage. [Core](sheet-core/src/derive.js#L193) · [Prototype](sheet-prototype/prototype.js#L807) · [Input conversion](sheet-prototype/prototype.js#L1566) |
| Carrying capacity and resource maxima | Carrying capacity, weight totals, encumbrance and containers have no calculation. Resources have manual maxima unless `maxSource` is `'proficiencyBonus'` (follows the proficiency bonus), `'classLevel'` (follows the owning class level or its embedded `maxByLevel` table), or `'characterLevel'` (follows total class levels or its table); derived sources disable the max field and recalculate in `derive()`. Ancestry/feature import may initialize a maximum from a text match, proficiency bonus, or embedded level table. [Resource view](sheet-core/src/derive.js#L179) · [Level helpers](sheet-core/src/resource-level.js) · [Ancestry insertion](sheet-core/src/add.js#L98) |

## 8. Modifier and effect architecture

Mechanics are implemented per statistic. For example, base Dexterity 14 plus one appended +2 score bonus gives a +3 modifier. An ability-modifier setting of +1 brings it to +4, and a flat initiative modifier of +2 brings initiative to +6 if Dexterity is enabled. An explicit initiative override of 0 then replaces the total. Proficiency and expertise are set-based and duplicate grants do not stack. The AC, initiative, speed, spell attack, and spell DC overrides produce informational flags. `warningOverrides` can hide the flags without affecting results. `showGlobalModifiers` toggles field visibility only. [Modifiers](sheet-core/src/derive.js#L35) · [Overrides](sheet-core/src/derive.js#L54) · [Settings](sheet-prototype/prototype.js#L1435)

`movement.doubleSpeed` and half proficiency are specific multipliers. HP has its own nonnegative bonus and current cap. There is no general effect record, modifier ordering rule, minimum/maximum operator, condition evaluator, expiration timer, or equipment/class/spell activation lifecycle. `ContentRef.appended` shallowly overlays entity fields in order and appends `entries`. It does not apply gameplay effects. Users enable individual toggles or change numeric fields manually. Guidance remains a stored schema flag but has no UI control or roll effect. [Entity overlay](sheet-core/src/content-ref.js#L33) · [Skill settings](sheet-prototype/prototype.js#L1052) · [HP and movement](sheet-prototype/prototype.js#L807)

`rollModeFor` uses forced advantage/disadvantage, then general mode or an in-browser prompt. Initiative's explicit `normal` setting still follows general settings since only the other two modes are forced. `formulaForMode` doubles the configured dice count and keeps the original count of highest or lowest results. A restricted additive dice grammar handles local rolls. There is no generic custom formula language for modifying character state. [Roll mode and parser](sheet-prototype/prototype.js#L545)

## 9. State management and mutation APIs

`prototype.js` keeps one in-memory `character`. It owns page number, expanded/editing sets, health panel, proficiencies tab, last roll results, transient HP amount, and undo state. `init` loads the working copy, applies defaults or generates a sample, creates the provider, renders, and asynchronously loads the hit-die cache. `render` normalizes inspiration and death saves, calls `derive`, replaces `#proto-root`, and rebinds listeners. The Stats proficiency renderer seeds display list fields in memory as well. Tabs and selected settings can survive a rerender; there is no generic store or change subscription. `nat1:roll`, `nat1:rest`, and `nat1:browse` are specific action events. The account watch callback handles identity, not document changes. [State and startup](sheet-prototype/prototype.js#L25) · [Render](sheet-prototype/prototype.js#L861) · [List normalization](sheet-prototype/prototype.js#L2000)

**Dexterity edit.** `page1` emits a number input for `abilities.scores.dex` with HTML bounds 1–30. On change, `bindInputs` reads the value and converts it to a number or null. It has explicit checks for core die and particular settings, but no generic bounds check or call to `validate`. `setPath` writes the base ability. The handler calls `capCurrentHp`, stamps `updatedAt`, awaits local storage save and calls `render`. Recalculation updates affected ability, saving throw, skill, AC, initiative, and spell values. This code triggers no model notification or cloud schedule. A later `persist` or **Save to vault** may include the edit. [Binding](sheet-prototype/prototype.js#L1543) · [Path mutation](sheet-prototype/prototype.js#L1970)

**Current HP edit.** Direct `hp.current` and `hp.temp` edits use the same browser save path. Current over a known max is capped and blank displays the derived max. By contrast, an HP action invokes `applyHpAction` from a dedicated button, computes the new current, records the preceding value up to five entries, then calls `persist` and `render`. Undo applies the last current value and reclamps. Undo is local to HP adjustments and there is no redo. Direct damage rolls leave HP intact. [Health markup](sheet-prototype/prototype.js#L1178) · [HP actions](sheet-prototype/prototype.js#L1810) · [Save wrapper](sheet-prototype/prototype.js#L1798)

**Equipment edit.** There is no in-app Equip/Unequip interaction to trace. `itemEntry` binds item name, source, and notes. Add and delete modify the inventory array. Imported `equipped`, `attuned` and `quantity` remain in the canonical document, and the item drop routine initializes them. `derive` can normalize quantity in its returned inventory, but `itemsList` prefers the stored list. Changing the equipped flag outside the editor leaves AC and attack calculations the same. [Items](sheet-prototype/prototype.js#L2149) · [Add item path](sheet-core/src/add.js#L76) · [Stats derivation](sheet-core/src/derive.js#L124)

`addEntryToCharacter` is a reusable API returning a JSON-cloned character with content additions. The drop adapter calls it via injected get/set, persist, and render hooks. Ordinary fields and gameplay operations are private handlers. The prototype file import replaces and normalizes the working copy, keeps the incoming ID, resets HP undo, caps HP, refreshes dice data, saves, and renders. **Reset sample** creates a fresh sample ID, clears Campaign and the old working key, resets HP undo, then saves the sample. Neither action deletes other vault records. [Drop hooks](sheet-prototype/compendium-dnd.js#L105) · [Reset](sheet-prototype/prototype.js#L962) · [Import/export](sheet-prototype/prototype.js#L2279)

## 10. Persistence architecture

| Layer | Ownership, identity and save behavior |
| --- | --- |
| Active local copy | `nat1.sheet-core.prototype` is a browser-local key. Each page loads it into its own working object, saves with whole-document replacement, and restores the last successful write on refresh. Startup falls back to a sample after a failed load. Closing normally leaves the key intact. `createLocalStorageAdapter` catches load/remove/quota errors; a failed local save can be invisible. |
| Local named vault | `nat1.sheet-vault.v1` stores named snapshots only when Supabase is unconfigured. The UI requires a name and campaign. Adapter upserts by doc ID, preserves creation time, sorts by update, and surfaces corrupt storage or write errors. The creator has no IndexedDB storage. `createMemoryStorage` is an independent library adapter. |
| Creator cloud vault | Configured deployments use shared account RPCs to list, save, and delete owner rows in `character_sheets`. Account resolution can start an anonymous session. **Save to vault** persists immediately; loading an entry replaces the working copy and calls `persist` again. Account switching updates the account state and vault listing. It does not swap the active draft. |
| Creator autosave | `persist` writes locally then schedules cloud save. Named, campaign-linked standalone sheets use a 1,200 ms debounce, capture a JSON snapshot, serialize saves within a page, and queue later changes after success. A failed save gets an error status and can retry on another write. The hidden-page listener attempts to flush dirty state. Generic `data-path` edits and hit-die rolls save locally without entering this scheduler. |
| Files and lifecycle | Export creates a JSON download from the complete active document. Import accepts an object containing a schema, identity or abilities marker and calls `deserialize` and creator defaults. Invalid JSON or unreadable file shows an alert. Deeper shape issues can survive. There is no New Blank, Duplicate, or campaign manager UI. Reset generates a new sample identity; importing the same ID upserts the same vault entry. Deleting a saved copy leaves any active draft able to recreate it in a later save. |
| VTT and GitHub | Revisioned Supabase room document is live authority in the retained workflow. GitHub is a seed and explicit snapshot exchange. Neither the user-owned creator cloud row nor its browser copy participates in that workflow today. |

The same account in another browser can load its named cloud copies from **Open vault**. It starts with that browser's own active local storage. Browser drafts are scoped to origin/profile and shared between tabs and the portable iframe, even across account switches within a profile. There is no creator `storage` listener, cross-tab document lock, revision compare-and-swap, or remote subscription. Two instances can save divergent complete copies, with later saves overwriting the earlier values. The local working copy and creator cloud can diverge because the save paths differ. [Working-copy and vault adapters](sheet-core/src/persistence.js#L24) · [Vault and scheduler](sheet-prototype/prototype.js#L221) · [Account RPC calls](Shared/account.js#L171) · [Creator upsert](VTT/supabase.sql#L126)

The portable dock's Cancel and leave link behavior uses a legacy login check rather than `Nat1Account`. A user with a valid Supabase session can still take the local erase path for the active and legacy keys. Named vault storage and account rows are separate. [Portable lifecycle](sheet-prototype/portable.js#L14)

## 11. Renderer functionality

HTML renders the account header and dialogs, and loads the creator ESM entry. The module generates the active tab as template HTML, uses `data-path` controls and dedicated action attributes, and attaches handlers after each full root replacement. Derived values are presented as text or backed by a manual override input. The rebuild preserves selected tab and some edit/expand sets in memory, but has no generic input focus/selection or scroll restoration. Native dialogs and alerts provide account, vault, files, confirmation and error interactions. [Entry point](sheet-prototype/index.html) · [Render and actions](sheet-prototype/prototype.js#L861)

| Section | Controls and coverage |
| --- | --- |
| Creator header | Campaign, Save to vault, Open vault, Account, display-name control, and status displays. Vault lists name, campaign, timestamp, Load, Delete, Close. |
| Stats header and abilities | Name, player, alignment, background text. Race and class/level are read-only displays. Six number score fields, six ability checks and saving throws, standard skill rolls, governing ability and tri-state prof/expertise, and the visible global skill modifier. Below the skills box are dedicated Passive Perception (10 + Perception modifier) and Senses boxes; Senses lists Darkvision, Blindsight, Tremorsense, Truesight, and Aethersense, each with the same tri-state circle control and a feet value textbox. Guidance is no longer shown as a control; Jack of All Trades moved to Settings. Custom skills can edit name/ability/state, roll, or delete; custom attributes append to the abilities column with editable score and roll, and custom saving throws appear in the saving-throws box as read-only rows matching the standard saving throws (tri-state proficiency circle, name roll, modifier roll). Custom save name, ability, bonus, and removal are edited only in Settings. Custom attributes, custom skills, and custom saving throws are added from Settings. |
| Inspiration, proficiencies, and combat | Bardic note/check, Heroic check, add/rename/remove custom inspiration. Other proficiencies tabs for weapons, languages, armor, tools, vehicles and other, with add, rename, tri-state, tool ability and displayed mod. AC/initiative manual modifiers, initiative roll, movement alternatives and modifiers. Passive Perception is displayed in a dedicated window under the skills box, with Senses below it. |
| Health and rests | Health threshold progress bar, configurable labels, max/bonus/current/temp HP, Heal/Harm/Resist/Undo, hit dice, editable death-save circles, a separate death-save roll and toggleable short/long rest buttons. The roll leaves the death-save circles untouched. |
| Attacks, equipment, and resources | Add/edit/delete attack, roll check/damage, optional auto damage; denominations; item cards with add, collapse, edit name/source/notes and delete. Equipment effects and quantities are unbound. Resource current/max/name, settings, notes, `use proficiency` toggle, add/delete, reset cadence. Feature cards add/edit/delete, hide and reveal hidden; advisory flags can be ignored. Feats are stored separately and have no rendered list. |
| Background | Name, age, height, weight, hair, skin, appearance, allies/organizations, additional traits, treasure, personality, ideals, bonds and flaws. The bottom row has side-by-side Character Backstory and Campaign Notes windows, each with its own textarea, page index, Previous/Next controls, and Add Page control; edits persist to `backstory`/`backstoryPages` and `campaignNotes`/`campaignNotesPages` independently. Eyes, size and symbol have model fields without controls here. |
| Spells | Class and ability dropdowns (the class dropdown lists the character's current classes; the ability dropdown lists STR/DEX/CON/INT/WIS/CHA, plus a blank option), calculated spell attack/DC. Known/prepared entries are grouped into three vertical spell-level columns (Cantrip through 3rd, 4th through 7th, 8th and 9th, with extra levels appended to the last): each level header shows the level, slots total, and an editable current-slots field (slots remaining; read-only in live views, and edits store `used = total - remaining`). Current slots can be raised above the derived total (the stored `used` then goes negative and the display shows the overcount); the stepper arrows clamp only at 0. Editable current-slots fields include up/down stepper arrows that adjust the value by one without typing, and when focused (after clicking the field) the mouse wheel increments or decrements by one. Spell-list typography renders at reduced size for density. Each spell header has an info button (stylized "i") that expands a read-only info view showing casting time, range, components, duration, school, and description; while expanded, a settings gear icon appears that toggles the editable spell settings form (and a delete button). The settings form exposes class selector (Default or any class present on the character), spellcasting ability, casting time as a single text box (stored as optional snapshot `castingTime`, falling back to formatted `time`), range as a single text box (optional snapshot `rangeText`, falling back to formatted `range`), V/S/M components and material text, school (Other and Custom are not offered as options), duration as a single text box (optional snapshot `durationText`, falling back to formatted `duration` without the concentration prefix), a Concentration toggle (optional snapshot boolean `concentration`, falling back to structured duration concentration; the info display prefixes "Concentration, " when enabled), and description as a textarea (optional snapshot `description`, falling back to `entries`). Changing the spell class sets that spell's `spellcastingAbility` to the selected class's spellcasting ability (or clears it for Default/non-casters); the ability can also be edited directly. Entries also cycle tracking color and delete. Clicking a spell's name posts its cleaned description plus the save DC (when `savingThrow` is present) and damage roll/type (when `{@damage}`/`{@scaledamage}` entries are present) to VTT room chat in live mode, otherwise to the Compendium dice roller (with a local toast fallback when standalone). Live room chat splits longer spell posts into chunks of at most 300 characters to fit `vtt_post_chat`. The chevron still expands the info view and the info button still toggles details. Always-prepared, moving known to prepared, spell rolls/casting and slot spending/recovery are absent from this UI. |
| Settings | Core die and general roll query, auto damage, crit range, proficiency override, rest enablement, eight global modifiers and five visibility toggles, six ability modifiers, initiative modifier/mode/Dex toggle, hit dice per class and fallback, the class caster-progression dropdown, the compact Additional Spell Slots table (LEVEL and ADDITIONAL only) with enable/add/remove controls for extra spell levels 10-99, an ATTRIBUTES list for adding/removing custom attributes with name, score, and modifier, a SKILLS list with a custom bonus text box (number or dice expression) to the left of each skill's Default/Reliable Talent dropdown for every standard and custom skill, an add-custom-skill control, and the Jack of All Trades and Halfling Luck toggles, a SAVING THROWS list to the right of SKILLS with a custom bonus text box for every standard and custom saving throw, editable name and ability fields plus a remove button for each custom saving throw, and an add-custom-save control (no Reliable Talent/Jack of All Trades options), JSON import/export, custom ancestry import, Reset sample, notes, and informational Roll20 limitations. Importing Jack of All Trades auto-enables that option, and importing a Halfling or custom ancestry carrying Halfling Luck auto-enables Halfling Luck. |
| Browse and portable frame | Browse sets the creator tag and navigates to Compendium with local state saved. The dock lazy-mounts the creator, has move/eight-edge resize, minimize, Save and Cancel. Save and forwarded chrome drops wait for a child readiness signal that this prototype does not emit. Native drops in the iframe are a separate path. |

CSS collapses standard multi-column grids at 900 px and the spell header at 760 px. `embed=1` hides the generated standalone toolbar, applies compact multi-column styles, retains the static account header, and disables scheduled creator cloud saves. It still uses the same local working copy, and the manual Save to vault remains wired. Apart from file import/vault Load, the page has no external document-injection controller. [Stats](sheet-prototype/prototype.js#L991) · [Background and spells](sheet-prototype/prototype.js#L1247) · [Settings](sheet-prototype/prototype.js#L1435) · [Styles](sheet-prototype/styles.css#L365) · [Portable iframe](sheet-prototype/portable.js#L223)

## 12. Compendium integration

`createFetchProvider` uses static 5eTools-shaped JSON: class and spell indexes plus source files, and grouped race/background/feat/item/feature files. `getClassHitDiceFaces` tries the generated summary first. `findEntity` prefers entries without `_copy`, matches name/source without case, then falls back by name. Class imports use `getClassBundle`/`getSubclassBundle` and keyed `getClassFeature`/`getSubclassFeature` lookups; a minimal `_copy` merge supplies inherited class/subclass fields. An explicit unmatched source is a hard miss for the memory provider. Fetch promises are coalesced per path; exceptions clear cache while a non-OK HTTP response can cache null. `contentSources` is not a provider filter. [Provider](sheet-core/src/compendium.js#L9)

The Compendium's native search/list/hover UI supplies drag metadata. `navigation.js` emits a `ve-Import` JSON object with page/source/hash; the adapter decodes underscore-separated hash segments or accepts a kind/name/source form, resolves a full entity, tries item/base-item and race/subrace variants, and retains a bare ref on miss. Class rows and subclass tabs supply class/subclass identity, and their drops prompt for an import level before applying the add. `initCompendiumDrop` replaces the working document using the returned add result. The creator has Browse and drag-and-drop but no internal search picker. The portable frame relies on the creator tag in local storage. [Nav bridge](compendium/js/navigation.js#L933) · [Drop ingestion](sheet-prototype/compendium-dnd.js#L17)

| Content | Support and gaps |
| --- | --- |
| Classes and subclasses | Class and subclass drops resolve full bundles. Either drop prompts for an import level (1–20, defaulting to the existing class level) and adds the class, optional subclass, and every class/subclass feature through that level as separate Features & Traits entries. Nested `refClassFeature`/`refSubclassFeature` content is resolved recursively. Re-import raises class level and deduplicates features by class-feature key. A subclass attaches to a named class if the caller passes `opts.className`, otherwise to the last class or a new row with null base class. There is no automatic advancement after import. |
| Species and backgrounds | Species/subraces become refs. Named traits and ability-score descriptions become feature text and limited-use traits may create counters. An explicit `resource` tag on a named trait or feature entity (`{ name?, max?, maxSource?, maxByLevel?, proficiency?, resetOn?, notes? }`; `maxByLevel` accepts an object or array of `{level,max}`/`[level,max]` thresholds) takes precedence over text heuristics and can request a derived maximum (`proficiency: true` or `max: "proficiency"` for proficiency bonus, `maxByLevel` or `maxSource: "classLevel"` for owning class level, `maxSource: "characterLevel"` for total class levels); `resource: false` suppresses heuristics. Custom ancestry traits preserve the same tag from the page's `data-resource` attribute through export and sheet import. Backgrounds become refs and visible names. The creator does not automatically apply ability grants, traits as mechanical effects, proficiencies, senses, or source movement. Replacing a species leaves earlier feature rows/counters in place. |
| Spells | Resolves checked-in spell sources, adds to known, retains the ref and generally clones a spell snapshot with fields and text. Edits to snapshots are local and source updates do not auto-refresh them. |
| Feats and other features | Feats go to `feats`, optional/class/subclass features go to `features`. A feat can be in the document with no visible card. Generic reference-backed features may show blank notes in the prototype rather than resolving long source text. |
| Items | Item/baseitem records support refs and repeated adds. Items with numeric `charges` or a structured `recharge` field create resource counters from their `resource` tag (or native charge fields when untagged); dice-based and partial recharges keep the default `resetOn: "none"` with the recharge recorded in `notes`. They lack equipment effects, item mechanics and automatic attack generation. The loader knows itemgroup; no dedicated item-group destination is wired. |
| Homebrew, monsters and other 5eTools | Checked-in N1HB is normal data. Core callers can embed snapshots. **Import custom ancestry** converts NAT1 export shape and expands traits and resources. It does not request snapshot mode, so the full custom entity is not stored alongside the ref. Monster data has no dedicated provider/drop support and the core does not implement general 5eTools inheritance/homebrew loading. |

Refs primarily store identity, optional appends, and snapshots. `resolveContentRef` exposes errors and unresolved status when called; the prototype does not run it across all fields. The dropper silently keeps metadata when it cannot resolve. Reference lookups can see changed source data, but materialized notes and snapshots remain as imported. `checkEligibility` evaluates structured `eligibility`, `nat1Eligibility` and `nat1EligibilityRules` for level, class/subclass, abilities and proficiencies. It reports eligible, ineligible or unknown, has a rule registry, and skips 5eTools `prerequisite` and prose. The current drop adapter does not call it. An API caller can pass a result to `addEntryToCharacter` so an ineligible addition is stored with an audit flag. [Resolver](sheet-core/src/compendium.js#L164) · [Record creation](sheet-core/src/add.js#L52) · [Ancestry](sheet-core/src/add.js#L188) · [Eligibility](sheet-core/src/eligibility.js#L64)

## 13. Supported rules and homebrew capabilities

| Rules area | What the code actually supports |
| --- | --- |
| 5e 2024 and 2014 | 2024 is the default rules metadata, XPHB/N1HB the default source metadata. The static provider can read legacy and other sources. There is one calculator, with no edition switch or comprehensive rules enforcement. |
| Multiclass and progression | Multiple class records and level sums work. The core can consume resolved fixed grants. The creator lacks a level/advancement editor, automatic ASIs, feat or subclass gates, multiclass grants and correct mixed caster math. HP arithmetic needs correction for multiple resolved classes. |
| Beyond level 20 | A local probe showed level 25 displays/derives as 25 with standard proficiency +6 and the same levels 0–9 slot view. No epic progression tables. Importing a large level is distinct from supported epic advancement. |
| Custom species, classes, subclasses and feats | Checked-in homebrew and core snapshots work. The creator imports NAT1 ancestry JSON and can add manual feature notes. There is no general custom class/subclass/feat authoring workflow or automatic application of homebrew mechanics. |
| Homebrew and high-level spells | Checked-in or imported spell records render, including numeric levels above 9 under their own labels (for example 10th). The Additional Spell Slots setting can add manual slot rows for levels 10-99 and those levels appear in the spell-level grid; class-derived slot math still covers only levels present in class data. There is no extended casting or progression engine. |
| Ability/proficiency limits and resources | Core score advisory range and HTML bounds are 1-30, with loose import and computation. Programmatic PB override accepts any nonnegative finite value; UI limits 0-20. Resource maximums may use manual values, the derived proficiency bonus (`use proficiency`), or class/character-level tables embedded in feature data. Item charge pools use fixed maxima with `resetOn` mapped from a full deterministic recharge (`dawn`/short/long) or default `none` when the recharge is dice-based/partial; those recharge rules are kept in notes rather than overstating a full reset. Arbitrary resource counters and rest timing work; formulas, charges linked to actions and dynamic recharge rules are absent. Short rests only perform full resets, so partial short-rest recovery is represented conservatively as a long-rest reset plus a note. |

[Schema defaults](sheet-core/src/schema.js#L8) · [Rules and limits](sheet-core/src/derive.js#L22) · [Grouping](sheet-prototype/prototype.js#L1309) · [Rest cadence](sheet-prototype/prototype.js#L1745)

## 14. Existing gameplay operations

Except for pure derivation and the content add APIs, gameplay mutations are private UI handlers. No generic game action dispatcher, operation return contract, persistence transaction module, or published API for the mounted editor exists.

| Operation | Effect and persistence | Needs for live integration |
| --- | --- | --- |
| Direct current/temp HP | Scalar input. Blank current displays max; direct current is capped if above known max. Temp remains separate. Generic path saves locally. | Existing scalar path can carry one initialized value. Related changes need a compound operation. |
| Heal/Harm/Resist/Undo | Heal adds to cap; Harm subtracts and can go below 0. Resist subtracts half rounded down with minimum 1 for positive amounts through 1. Input accepts any finite amount including negatives. Affects current HP only, with five local undo values and `persist`. | Damage consuming temp HP or changing status needs one validated transaction. |
| Hit-die heal | `rollHitDie` checks availability per class or against `__all`, rolls class die + CON, heals nonnegative total with cap and increments spent. A roll bridge without result cannot apply it. Saves locally without cloud schedule. No guard serializes two clicks while awaiting a roll. | Atomic HP and die spend against latest state and a deduplicated roll result. |
| Rests and resources | Short rest resets `short` current values to effective max (derived proficiency bonus, class/character-level table, or numeric max). Long resets short/long and recovers up to half total hit dice rounded down, at least one if class levels exist, capped by spent, in class order or shared pool. Dawn resets `dawn` resources. Partial short-rest recovery is not modeled (mixed-recovery resources are tagged `long` with notes). Settings text says half spent, while code uses half total. No rest HP, slot, or status recovery. Rest event fires even with no changes. Resource counters, caps and coins are directly editable; no Spend/Recover API. | Rests and compound resource operations need multiple revision-checked mutations in one save. |
| Equipment and quantities | Add/delete/metadata edits for item cards. Existing equipped/attuned/quantity props are importable data. No equip or quantity operation in creator, and no derived gear effects. | A clear inventory identity and equip transaction. |
| Slot spend, recovery, conditions | Slot totals/remaining and spell markers display; the current-slots field in each spell-level header edits `spells.slots[level].used` (type a value, use the up/down stepper arrows, or scroll the mouse wheel while the field is focused; values are whole numbers of 0 or more with no upper cap), and the additional-slot input is bound in the Additional Spell Slots table (which no longer shows TOTAL or EXPENDED columns). No spell cast, automatic slot spending, recovery, condition add/remove, exhaustion, or concentration operation. | Define stored state and mutation rules before connecting actions to VTT. |
| Checks, saves, death save, attacks, damage and initiative | Click handlers call local dice or the Compendium roller. They do not mutate character stats. Several labels cache a last roll tooltip. Death saves are independently tracked. Auto-damage is a separate click listener and has no hit or successful-check dependency. Attack critical threshold changes a toast only. | A VTT adapter needs server roll/chat calls and optional atomic mutations. |
| List and compound edits | Add/delete of attacks, features, items, spells, resources; field edits, proficiency state updates, and ancestry imports. Some actions edit several companion fields. | Structural edits need stable IDs and insertion/deletion intent; compound operations need transaction semantics. |

`rollLocalFormula` parses signed integers and dice terms with optional `kh` / `kl`, `dh` / `dl`, recursive `!`, one-pass `!!`, `ro` / `rr` / `ra`, replacement, and total-only `[[...]]` wrappers; it caps dice count per term at 100 and uses Web Crypto with Math.random fallback. Drop/keep counts default to one. The local sheet subset includes those modifiers plus `+`, `-`, `NdM`, and signed integers. The damage prefix parser retains the required leading dice expression and includes these sheet modifiers. The configurable core die is 1–50 dice with 2–1,000 faces. `[[...]]` hides formula and dice details in sheet, Compendium, and VTT roll output; the result remains visible and the roll is not private. `sendToCompendiumDiceRoller` can call same-origin `Renderer.dice.pRoll2`, post `nat1:roll` to the parent, or use VTT `vtt_post_character_roll`. Full compendium grammar remains in `render-dice.js`. VTT character rolls implement `khX`, `klX`, `dhX`, `dlX`, `!`, `!!`, `ro`, `rr`, `ra`, replacement, total-only wrappers, `+`, `-`, up to 12 terms, server-side. This roll path is separate from simple VTT `/roll` dice/initiative RPC. [Dice and hit-die handlers](sheet-prototype/prototype.js#L515) · [Damage-formula parser](sheet-prototype/prototype.js#L2273) · [Server dice](VTT/supabase.sql#L1440) · [Rest and HP handlers](sheet-prototype/prototype.js#L1745)

## 15. VTT integration status

**Current status: retained but inactive.** `VTT/index.html` loads the tracker and board and includes hidden Characters, sheet-link, and sheet-host markup. It omits the catalog, document, live, window, and character-dock scripts. `vtt.js` uses optional `window.VttCharacters?.create`. The current catalog is `{"schemaVersion":1,"campaigns":[]}`, with no renderer. There is no shipped `VTT/character-data/` library. The creator's account vault is active in source and uses new creator RPCs. It does not populate this catalog, grant access in a room, or create a live VTT renderer. Manual initiative remains active at the VTT entry point. [VTT scripts and controls](VTT/index.html#L18) · [Board initialization](VTT/vtt.js#L113) · [Catalog](VTT/character-catalog.json)

- **Catalog and rooms.** The manifest gives version, a same-origin renderer HTML path relative to site root, and campaigns `{id,name,characters}` with character entries `{id,name,path,public?}`. IDs are lowercase letter/digit/hyphen slugs of 1–48 characters, beginning with letter/digit. A persistent reference is `campaign-id/character-id`. A repository path is relative to `VTT/character-data/` and has a directory plus a JSON filename. Names can change or repeat. `read` loads and validates the manifest; `character` resolves public entries through the allowlisted function. [Catalog implementation](VTT/vtt-character-catalog.js#L21)
- **Import, share, link.** The DM's dock loads catalog and room roster, seeds the working document, then sends `sheet_import`. Rooms support up to 64 sheets. DM sets up to 200 member UUID assignments per sheet, optionally granting the token's current player access while linking. Removing a room sheet clears its room grants and token references. It leaves the shared document. SQL verifies caller membership and DM ownership, room `character_revision`, current token link, and assigned user where relevant. `vtt_read_room_sheets` gives the DM the assignment lists; other members see only allowed refs. [Dock write path](VTT/vtt-characters.js#L274) · [Room list and mutations](VTT/supabase.sql#L959)
- **Windows and token entry.** `openSheet` opens only a current room-allowed, known catalog entry. There is one window per reference in an open room. Pointer/keyboard move and resize, expand, minimize, close, and layout persistence use `nat1-vtt-sheets:<roomId>:<userId>`. Minimizing (button or header double-click) leaves a small transparent, draggable name chip that restores the window when clicked; its position is persisted with the window layout. Visible token double-click or tracker-row double-click can open a linked sheet when the character module exists. With it absent, the token double-click handler returns without consuming the event. The existing camera interaction can proceed. Minimize keeps the iframe/subscription, close releases it, and permission changes can suspend or remove windows. [Board gesture](VTT/vtt.js#L1130) · [Dock](VTT/vtt-characters.js#L78) · [Window host](VTT/vtt-sheet-windows.js#L103)
- **Live loading and saves.** On renderer readiness the VTT tries `vtt_read_live_character` and seeds by Netlify if necessary. A globally unique working copy can be reused in multiple authorized rooms. The parent subscribes to Realtime UPDATEs for the actual database row UUID and re-reads on reconnect. Save uses a complete replacement document with expected revision. The parent overlays pending scalar changes, rebases non-conflicting fields, reports conflicts, and can retry or discard. DMs and granted members in the room can edit through the RPC; membership alone is insufficient. [Browser live coordinator](VTT/vtt-live-characters.js#L72) · [Room transport](VTT/vtt-sync.js#L311) · [RLS and RPCs](VTT/supabase.sql#L198)
- **Repository sync and public read.** `characterSync` can initialize from approved GitHub JSON and explicitly check/import/export. There is no automatic Git commit on a gameplay save. Import/export require a scoped manager account and DM ownership. A public entry can be read by composite reference without a room session. No public sheet is configured in the shipped catalog. [Function handler](netlify/functions/characterSync.js#L270)
- **Initiative.** When a live sheet sends a request, the dock chooses the linked token or offers eligible candidates, then `vtt-turn-tracker` sends `roll_sheet`. The RPC validates access and uses stored sheet data. Unassigned-token rolls can be withheld from room chat when unseen NPCs are hidden. Entry points for both the linked roll and sheet opening remain inactive in the shipped creator/VTT combination. [Dock selection](VTT/vtt-characters.js#L85) · [Tracker](VTT/vtt-turn-tracker.js#L198) · [Server initiative](VTT/supabase.sql#L1153)

## 16. Renderer protocol compatibility

The VTT iframe URL passes `campaign=<slug>&character=<slug>&embedded=1&live=1`. It expects a same-origin frame. Messages use `{namespace:"nat1-character-sheet", version:1, type, characterId:"campaign-id/character-id"}`, adding `data` for payload messages. The parent checks exact origin, frame `contentWindow`, namespace/version, matching reference, and expected envelope key count before dispatch. A future child must also verify its parent and reference before accepting snapshots. [URL builder](VTT/vtt-character-catalog.js#L63) · [Parent receiver](VTT/vtt-sheet-windows.js#L223)

| Direction | Type and payload |
| --- | --- |
| Renderer → VTT | `ready` after listener mount, or `load-error`; no data. `ready` resets the per-frame edit sequence, can replay the cached snapshot, and begins load and sync check. |
| VTT → renderer | `character-data` with complete `character`, `campaign` display label, numeric database `revision`, and last accepted incoming `editSequence`. The payload may include an optimistic parent overlay. The sequence acknowledges an edit receipt, not a committed DB save. |
| Renderer → VTT | `character-update` data `{path,before,value,revision,sequence,text,items}`. `path` is an array of object keys and numeric array indices. `before`/ `value` are scalar/null. `text` is the debounce flag and `items` supplies indexed entry identities. Increasing `sequence` and a revision at or below the current parent record are required. |
| VTT → renderer | `character-save-status` data `{state,message,retry,discard}`. States include saved, saving, error and conflict. |
| Renderer → VTT | `character-retry` or `character-discard`, no data. Retry can rebase old values to current values for a same-field conflict. A moved-entry conflict requires discarding and editing the correct entry anew. |
| Renderer → VTT | `character-sync` data is the string `check`, `import`, or `export`. The parent checks a manager's ability and refuses explicit import/export while edits are dirty. A focus check has a one-minute cooldown. |
| VTT → renderer | `character-sync-status` data `{state,busy,canManage,editing,checkedAt,message,reconcile}`. States include in-sync, database-changed, github-changed, both-changed, unavailable. Equal content with stale metadata may need reconciliation. |
| Renderer → VTT | `initiative-roll-request` with no data or a token ID string selected from choices. Parent guards hidden/in-flight windows and stale token selection. |
| VTT → renderer | `initiative-roll-status` data with a result/error message, candidate `choices:[{tokenId,name}]`, or an empty reset. |
| Renderer → VTT | `chat-message-request` data `{requestId,message}` for a spell-info post to room chat. `message` is trimmed and limited to 300 characters; the sender must be an open sheet frame matching `characterId`. |
| VTT → renderer | `chat-message-result` data `{requestId,ok:true}` or `{requestId,error}`. Errors also surface as a sheet toast and in the room chat status line. |

[Window protocol](VTT/vtt-sheet-windows.js#L103) · [Live coordinator and statuses](VTT/vtt-live-characters.js#L42) · [Initiative choices](VTT/vtt-characters.js#L85)

| Requirement | Current creator/core support | Current VTT support | Status and missing work |
| --- | --- | --- | --- |
| Embedded layout and route | Creator reads `embed=1`; page always initializes from local storage/sample. | Catalog uses `embedded=1` plus character and campaign slugs. | Partial layout support. Add a compatible route parser and an explicit live initialization path in the creator or a dedicated adapter. [Creator](sheet-prototype/prototype.js#L25) · [VTT](VTT/vtt-character-catalog.js#L63) |
| Live readiness | Creator receives an unrelated `nat1:sheet-save` command and compendium drop messages. No live ready or load-error. Portable host separately expects `nat1:sheet-ready`. | Parent listener accepts VTT namespace and version. | Missing child handshake and renderer selection. [Creator](sheet-prototype/prototype.js#L2350) · [Portable readiness](sheet-prototype/portable.js#L202) · [VTT](VTT/vtt-sheet-windows.js#L223) |
| Snapshot injection | Pure core can `migrate` and `derive` a supplied object. Creator file/vault load works through private handlers. | Parent sends full `character-data` after `ready`. | Missing child snapshot handler and local/cloud side-effect isolation in live mode. [Core](sheet-core/src/schema.js#L130) · [Parent](VTT/vtt-live-characters.js#L61) |
| Edit capture and revisions | Creator changes mutable object directly via dotted paths and specialized handlers. Creator cloud has unversioned upsert. | Parent edits existing scalars with item identities, revision and sequence. | Missing typed operation capture and child acknowledgement model. Structural changes also need a protocol extension. [Creator](sheet-prototype/prototype.js#L1543) · [VTT](VTT/vtt-live-characters.js#L180) |
| Save status and conflicts | Creator status shows own cloud save, not VTT statuses. | Parent reports pending, saved, conflicts, retry and discard. | Add a listener and status controls bound to actual live state. [Creator](sheet-prototype/prototype.js#L271) · [VTT](VTT/vtt-live-characters.js#L42) |
| Git status and snapshots | Creator exports/imports local files and accesses its owner vault. | Host calls `characterSync` and handles check, conflict confirmation, and reconcile. | Missing child actions and status display. [Host](VTT/vtt-live-characters.js#L199) |
| Initiative | Creator has local/Compendium roll and effective core modifier. | Host and server have token choice and authoritative `roll_sheet`. | Missing initiative messages, stable link, and saved projection. [Creator](sheet-prototype/prototype.js#L1157) · [VTT](VTT/vtt-turn-tracker.js#L198) |
| Trust | Manual Save message checks parent and origin; other portable bridges use different rules. | VTT parent checks same origin, sender, namespace/version and reference. | Apply equivalent child-side validation, document validation and operation constraints before enabling it. [Creator](sheet-prototype/prototype.js#L2350) · [VTT](VTT/vtt-sheet-windows.js#L223) |

**End-to-end state injection.** The proposed workflow has the following existing pieces and gaps. (1) The room can read the DB through `readCharacter`. (2) The window host can open a catalog iframe. Both are dormant in current UI. (3) The host can push a snapshot, but the creator has no listener for it. (4) `migrate` and `derive` can work with a supplied object; `init` has no entry point that uses it. (5) The current editor changes fields and lists. (6) It never serializes those changes into the live envelope. (7) The parent and RPC can commit existing scalar changes through a full revision-checked document write. (8) The parent can accept a second client update and send it to an already-mounted frame. (9) Both could derive the same values if initialized with the same authoritative snapshot and resolved data; neither renderer currently performs this live exchange. [Window and parent](VTT/vtt-sheet-windows.js#L103) · [Live load, reconcile and save](VTT/vtt-live-characters.js#L61) · [Core](sheet-core/src/derive.js#L66)

The host can update data without replacing the iframe. The child page needs an explicit remote replacement/reconcile method that updates the in-memory document without firing local persistence or re-emitting a change. Preserve selected tab and row expansion independently. Preserving current input selection, focus, and scroll, and reconciling pessimistic vs optimistic snapshots, needs dedicated behavior because current `render` rebuilds the active DOM. Echoing `character-data` by invoking ordinary input or local save events could create repeated saves/sequence churn. A remote snapshot can also overwrite an unsubmitted input or race a pending change. The parent merges pending fields with their previous values and entry identities; the child must retain dirty text across incoming data and distinguish observed revisions from received edit acknowledgements. [Creator render](sheet-prototype/prototype.js#L861) · [Parent overlay and rebase](VTT/vtt-live-characters.js#L61)

The parent coalesces same-path edits, retaining the earliest previous value, debounces text for 500 ms, and tries to flush other edits immediately. At save, an unchanged current value or a same-value update can apply without a conflict. A different previous value or changed item identity stops the save with a specific conflict status. On a stale DB revision it restores the batch and can retry twice with the returned record before requiring a user retry. Pending unsaved changes remain in the window until it is closed or access is lost. [Parent queue, retry and conflict logic](VTT/vtt-live-characters.js#L117)

## 17. Supabase and GitHub compatibility

| Constraint | Creator storage | Repository-backed VTT storage |
| --- | --- | --- |
| Document identity | JSON version 1 and `id` 1–48 chars, lowercase letters/digits/underscore/hyphen, starting alphanumeric. `ch_…` IDs fit. `vtt_creator_sheet_reference` makes `creator-<owner UUID without dashes>/s-<MD5 of document id>`. `file_path` is an internal creator path. | Version 1 and `raw_json.id` must equal the character slug after `/`; generated `ch_…` IDs do not fit the slug grammar. Composite ref, database row UUID and JSON ID are separate identities. |
| Names | Trimmed name and campaign both required, 1–160 characters. SQL keeps display labels separately from the supplied document. | Nonempty trimmed name up to 160 under SQL. Client checks raw JS string length at most 160. Campaign lives in catalog and DB labels and is not required in raw JSON. |
| Size and depth | 131,072 bytes of `jsonb::text`. Creator RPC has no explicit 48-level check. | Room SQL caps `jsonb::text` at 131,072 bytes and depth at 48. Browser/Netlify fast checks compact UTF-8 JSON and nesting, so a borderline document can pass local size and fail DB. GitHub file metadata caps 524,288 bytes and its payload must also pass document checks. |
| Permissions | Direct owner filtering in authenticated SECURITY DEFINER list/save/delete RPCs. `created_by` comes from `auth.uid()`. Guest JWT users are eligible. Account and client status do not grant access. | Room membership plus owner or assigned user for read/save. Owner-only room association. Netlify validates the user session and scopes manual repo actions to configured DM managers. Room access and general `character_sheets` RLS are different entry paths. |
| Save and conflicts | Whole JSON last-write-wins upsert for owner plus sheet. Existing update changes labels/JSON/time and does not increment the room document revision. No GitHub SHA/hash on these rows. | `vtt_save_live_character` locks the row and compares expected revision; stale writes return conflict and current record. Changed JSON increments revision, equal JSON is a no-op. Git sync tracks independent sync revision, SHA and hash. |
| Path | Internally generated `creator/<ownerUuid>/<id>.json` is a database field. | Bundled catalog maps accepted references to an approved `VTT/character-data/<path>`. Validation rejects traversal or arbitrary submitted paths. Existing DB mappings must match the approved path. Branch comes from `GITHUB_BRANCH`, default `vttes`. |

[Database row types and creator save](VTT/supabase.sql#L64) · [Room document validation](VTT/supabase.sql#L236) · [Client validation](VTT/vtt-character-document.js#L18) · [Netlify file and action checks](netlify/functions/characterSync.js#L159)

The creator's `creator_sheet` discriminator permits null GitHub hashes. The existing room import SQL identifies an existing row and checks seed access, including creator identity, without an explicit `creator_sheet` rejection. The shipped catalog/Netlify seeding UI never selects such rows. Treat this as a boundary needing an explicit product decision and server enforcement. A creator-minted ref suffix differs from `raw_json.id`, so sharing that row directly would fail the live document identity contract, and creator overwrites would bypass live revision increments. The old `vtt_character_vault` is still defined with separate data and auth rules; the current SQL shows no copy into the new rows. [Row kind and creator refs](VTT/supabase.sql#L80) · [Room import](VTT/supabase.sql#L978) · [Old vault](VTT/supabase.sql#L2680)

**What the current edit contract can carry.** `validPath` allows one to 12 segments, disallows top-level `id` and `schemaVersion` edits and reserved prototype keys, requires numeric indices for arrays, and bounds those indices to 0–9,999. Fields must already exist as own properties and be finite numbers, booleans, strings, or null. The parent verifies per-index item identity by string ID, otherwise name, in paths entering arrays. That name fallback is ambiguous for duplicate names and becomes unstable when renamed. Many records have no ID; numeric string indices from DOM paths also need explicit conversion. Sibling scalar changes can be batched in the parent queue, but a group can flush independently and has no transaction-level semantics. [Path, scalar, and identity helpers](VTT/vtt-character-document.js#L29) · [Queue](VTT/vtt-live-characters.js#L117)

| Mutation class | Needed examples | Current support |
| --- | --- | --- |
| Existing scalar assignment | HP or Dex edit, initialized note, boolean flag | Supported by parent and revisioned save with valid previous value and path. |
| Insert/delete/reorder arrays | Features, equipment, attacks, spells, classes, inspiration, resources | UI mutates them; live scalar messages cannot represent it. Stable record identity and explicit list operations are needed. |
| Construct or replace objects | Creating a missing slot/counter, adding a species reference, ancestry import, structured conditions | Core/creator can do it; live `apply` only accepts existing scalars. |
| Atomic multiple fields | HP plus hit-die spent, rest resets, VTT initiative projection plus Dex/settings edit, linked resource spend | The SQL save can atomically commit a complete document with expected revision. The child protocol lacks a grouped mutation/validation contract. |
| Replace entire document | File import, vault load, repository import | Creator can replace independently. VTT RPC is whole-document CAS and repository import uses its own checked operation; there is no ordinary iframe replacement request. |

**Git behavior.** `readPublicCharacter` requires exactly one allowlisted public ref. `authenticate` verifies caller JWT against Supabase before privileged operations. A configured opaque server key uses the `apikey` header; the legacy service-role JWT additionally uses bearer authorization for the DB RPC. `canManage` checks DM ownership and configured exact/campaign/global manager scope. Content hash canonicalization sorts object keys and preserves array order. Import compares data/sync revisions, export writes the verified SHA and records the exact exported snapshot, and divergent overwrite confirmation binds revision, sync revision, SHA, and DB hash. Export commits end with `[skip netlify]`. An export that reaches GitHub with an unrecorded metadata update can be reconciled without another content commit if the documents match. [Function auth and DB call](netlify/functions/characterSync.js#L44) · [App-level actions](netlify/functions/characterSync.js#L270) · [SQL sync transaction](VTT/supabase.sql#L288)

## 18. Initiative integration

The core final modifier is `derive(doc).initiative`. The calculator uses effective Dex (base `abilities.scores.dex`, appended score bonuses, modifier setting), optional Dex inclusion, flat initiative settings, then the explicit derived override. Normalizing that value for a roll is the prototype's responsibility. The core does not materialize `combat.initiativeModifier`. The VTT SQL `vtt_initiative_modifier` takes a signed integer in −1000…1000 from that path and otherwise derives from legacy `abilities.dexterity`, with fallback 0. It does not consume the current base score path or any of the settings and bonuses. The repo's JS document helper mirrors the SQL semantics for testing. In a local probe, the example produced +1 in core, +0 through the VTT helper without the projection, and +1 when projected. [Core formula](sheet-core/src/derive.js#L128) · [VTT SQL](VTT/supabase.sql#L1133) · [VTT helper](VTT/vtt-character-document.js#L47)

The retained path sends an initiative request from the sheet window to the host. The host resolves a linked token, allowing an authorized DM or the token's assigned room member with access to the sheet. SQL reads the saved record, rolls d20 authoritatively, updates the tracker revision and row, and posts eligible results in chat. It does not use the client's local dice configuration, advantage mode, or pending unsaved edits. The creator's current Roll button uses the independent local/Compendium path. [Prototype](sheet-prototype/prototype.js#L1157) · [Host](VTT/vtt-characters.js#L85) · [Server](VTT/supabase.sql#L1153)

**Integration direction.** Derive the final modifier in the shared core, require an acceptable integer under the existing roll contract, and project it into `combat.initiativeModifier` on seed and in the same revision-checked save as relevant inputs. Refresh the projection after changes to Dex, appended scores, global ability settings, initiative settings, and overrides. Treat the projection as a cache of the same authority, with a defined consistency rule if server writes can bypass that adapter. Submit a room roll against a committed revision after pending relevant edits are saved. Decide separately whether to support non-d20 and advantage in VTT initiative. Reusing the core avoids another calculation formula in SQL. [Existing reactivation guidance](VTT/character-sheet-integration.md#connecting-the-compendium-character-sheet)

## 19. Available future integration points

| Future capability | Data/calculation and reusable operation today | VTT seam and missing work |
| --- | --- | --- |
| Token HP bars and DM inspecting stats | Stored current/temp and derived max, threshold calculations, AC/skills/saves are available. Editing still uses private UI handlers. | Room link and permission-aware live reads are retained. Need token view projection, assignment/DM read rules, refresh lifecycle, and disclosure rules for shared HP. |
| Token damage, heal, temp HP, unconsciousness and death | HP actions, local undo, manual death saves and health labels. No damage spillover to temp HP, unconsciousness, stabilization or death transition. | No token mutation. Need authority, atomic HP/temp/status operation, permission and event handling. |
| Token AC, movement and vision | Core AC and base walk, plus prototype alternate speed calculation. The creator stores six senses with tri-state states and feet values, but does not project them into a derived vision effect. | VTT has independent token movement and feet-based vision controls. Need a deliberate projection/override and synchronization policy for creator senses. |
| Conditions/status icons and temporary effects | No first-class condition/timer/effect schema or operation. Some source descriptions and presentation labels exist. | No linked status indicators. Define typed status effects, application/removal authority, expiration and public/private visibility. |
| Initiative | Core modifier and local roll. Retained d20 RPC and token selection as described above. | Restore live renderer, persist computed projection, and test assigned and DM rolls. |
| Attacks, damage, skills and saves | Core modifiers, manual attack rows, restricted browser roll helpers and dice protocol for Compendium. No target or hit-resolution model. | VTT has room dice and chat independently. Need token/roll request transport, authorization, presentation, target/results and optional resource/damage transaction rules. |
| Spell slots, resources and rests | Slot count model and display, partial rest/resource handlers. No spell spending, cooldown or cast API. | No VTT actions. Need bind/validate tracked counts, stable resource IDs, transactions for costs/rest and concurrency tests. |
| Spell area templates | Spell snapshots can describe range and area; renderer provides descriptive formatting. | VTT can manually measure line/circle/square/cone. No spell-to-measurement mapping. Need geometry and casting intent contract. |
| Character-to-token sync and encounter automation | Character refs and DB revisions are retained. Stats are calculated separately. DM has manual room combat/initiative tools. | No automatic per-token stat projection, rules evaluation, targeting or combat events. Start with small authorized reads and named operations before automating encounters. |

[Sheet data and stats](sheet-core/src/schema.js#L73) · [Calculator](sheet-core/src/derive.js#L66) · [Gameplay handlers](sheet-prototype/prototype.js#L1543) · [Room link and initiative](VTT/supabase.sql#L978) · [Ruler](VTT/vtt-measurements.js) · [Token vision](VTT/vtt-visibility.js)

## 20. Security observations

These are defensive findings from code inspection and existing local tests. Live deployment configuration and access controls were not exercised. No credential values were read into this report.

- **Input validation differs by boundary.** Creator JSON import checks a few root signals and normalizes defaults; it does not use advisory `validate`. Creator SQL checks owner and document metadata/size but does not validate every nested mechanic. VTT enforces identity, name, depth, and size and has its own browser assumptions. Server-side authorization still applies when the browser UI hides a control. Test malformed nested JSON and bound import sizes before passing arbitrary documents into a shared renderer. [Creator import](sheet-prototype/prototype.js#L2283) · [Core validation](sheet-core/src/schema.js#L201) · [SQL validators](VTT/supabase.sql#L126)
- **HTML construction needs review before live injection.** Core `renderInline` and `renderEntries` escape text and produce fixed markup. Prototype templates use `esc` at many sites. Some values are interpolated raw, such as the class-derived name in a hit-die button title and score/HP/slot values assumed numeric. Weak document typing means importing a document can pass strings to those sinks. This is a potential markup injection surface. Use explicit value-type checks and escaping or safe DOM properties for every untrusted value. [Core HTML helper](sheet-core/src/render.js#L8) · [Hit-die template](sheet-prototype/prototype.js#L703) · [Stats template](sheet-prototype/prototype.js#L991) · [Spell slot template](sheet-prototype/prototype.js#L1276)
- **Path mutation.** The VTT scalar helper rejects reserved prototype keys, requires own properties and distinguishes array indices from object keys. Creator `setPath` lacks those checks and currently receives paths from locally generated controls. Core `applyAppended` assigns arbitrary appended keys to a destination object. Avoid exposing either mechanism directly to external operation messages and validate keys and shapes if reusing them across the live boundary. [VTT path safety](VTT/vtt-character-document.js#L29) · [Creator setter](sheet-prototype/prototype.js#L1970) · [Content overlay](sheet-core/src/content-ref.js#L33)
- **Messaging boundaries.** VTT window messaging verifies origin, sender, namespace, version and reference. Creator's manual portable Save receiver checks exact parent and origin. Portable sender uses wildcard target for forwarded messages, its ready receiver does not enforce expected origin, and `compendium-dnd` accepts `nat1:drop` without verifying sender or origin. The Compendium dice receiver checks origin when provided but does not verify a particular child window. Tighten both ends of those independent bridges before exposing shared or sensitive state. [VTT checks](VTT/vtt-sheet-windows.js#L223) · [Creator Save](sheet-prototype/prototype.js#L2350) · [Portable forwarding](sheet-prototype/portable.js#L193) · [Drop listener](sheet-prototype/compendium-dnd.js#L139) · [Dice receiver](compendium/js/navigation.js#L1036)
- **Formulas and random.** The creator uses token parsing and known dice operations, with no eval of user formula text in this path. Core-die limits and damage/parent-roller input limits differ. Keep untrusted formula handling bounded and separate from privileged VTT execution. Local rolls are presentation results, and room initiative is a server operation. [Local formula parser](sheet-prototype/prototype.js#L729) · [Server dice](VTT/supabase.sql#L1078)
- **Browser account isolation.** Local working copy and local vault are origin-scoped, not per authenticated user. Signing in or out changes the server scope but leaves local data. `accountHasResources` currently checks rooms, saved maps, and media, not creator sheets, so replacing a guest session can affect access to vault rows even when that preflight permits the sign-in. Discord linking preserves UUID when used. Creator cloud save and list scope are enforced using `auth.uid()`. [Working-copy key](sheet-prototype/prototype.js#L46) · [Account guard](Shared/account.js#L114) · [Owner RPCs](VTT/supabase.sql#L105)
- **Room access and revisions.** SQL checks membership, assignment and owner status and locks documents for live saves. Existing full-document saves are validation of shape/identity/revision and authorization, not scalar-field enforcement. Keep any future field-level restrictions server-side. See the creator-row association and revision boundary in section 17. [Room RLS and write](VTT/supabase.sql#L198)
- **Repository and secrets.** Server selects the approved path from the bundled manifest and uses JWT verification, permission checks, file SHA and revision checks. Browser config uses a publishable key; the server-side Supabase and GitHub credentials belong to the function environment. Publishing or exporting a whole character document includes notes and other fields. Entry visibility and repository audience must match the intended disclosure. [Catalog and path constraints](VTT/vtt-character-catalog.js#L8) · [Function](netlify/functions/characterSync.js#L44) · [Deployment contract](VTT/character-sheet-integration.md#netlify-setup-and-manual-synchronization)

## 21. Performance observations

| Area | Current cost and existing optimizations |
| --- | --- |
| Rendering and derivation | A tab switch, edit, edit-mode toggle, or some roll-related actions call the same full-root render. Each pass applies derivation, regenerates active-tab templates and renews node listeners. Some actions derive again for HP or proficiency decisions. Render normalizations rebuild inspiration/proficiency records; the Stats view scans several arrays. The active-tab approach avoids rendering every tab at once. There is no general memoization or selective DOM update. Large homebrew lists and repeated focus changes have no measured benchmark. |
| Imports and storage | Content adds JSON-clone the document. Spell snapshots increase payload size. Working-copy saves stringify the entire JSON and synchronously call localStorage behind an async interface. The named vault reads and rewrites one record list. Creator cloud saves snapshot and send a full document. VTT live combines pending scalar edits and debounces text for 500 ms but also clones, validates, hashes and transmits whole documents. Its record revisions and hash guard avoid applying older data and repeated Git metadata checks are rate-limited per window. |
| Content I/O | Promise cache coalesces concurrent file requests and short-circuits hit-die lookup through a generated index. Class/spell list kinds can still scan all indexed files and reconstruct arrays for each lookup. Spell snapshots avoid repeat fetches for names/descriptions. The prototype's class hit-die queue serializes reloads, with results keyed by class array index. |
| Multiple mounted sheets | Creator frames are isolated JS instances but share storage and lack cross-instance state synchronization. VTT retains one subscribed iframe per open reference per room; minimized windows remain alive, closed/suspended ones release subscriptions. Many open frames mean independent derive, DOM, payload and subscription costs. |
| Extension costs | A new saved field should account for factory defaults, migration, import/validation, UI and storage tests. A derived stat can be added in pure core with unit tests. A new section currently involves templates and action binding inside the large prototype module. A gameplay operation should have a reusable state transition before adding another DOM-only mutation. A data source can implement provider list/get and inject Fetch; a live host needs a document controller and protocol adapter. |
| Main coupling | Core is decoupled from page state, while most edits and dice behavior live in `prototype.js`. Custom skill/tool math, movement adjustments, save/default merges, and persistence decisions currently span core and presentation. The room parent and creator are two separate state managers. Explicitly share model/operation boundaries before extracting generic abstractions. |

[Renderer and bindings](sheet-prototype/prototype.js#L861) · [Local serialization](sheet-core/src/persistence.js#L7) · [Provider cache](sheet-core/src/compendium.js#L53) · [Live edit batching](VTT/vtt-live-characters.js#L117) · [Iframe lifecycle](VTT/vtt-sheet-windows.js#L24)

## 22. Test results and coverage gaps

**Executed:** all 91 existing tests passed with Node 24.22.3 using VS Code's bundled Node runtime, since a standalone `node` command was unavailable in the terminal. This comprised 56 sheet-core and 35 VTT tests across 12 files. They use `node:test` and Node assertions. VTT tests use local fixtures, VM/browser stubs or mocked service calls as relevant. To reproduce with normal Node on Windows from the repo root:

```powershell
$sheetAndVttTests = @(rg --files sheet-core/test VTT/tests -g '*.test.js' -g '*.test.cjs')
node --test @sheetAndVttTests
```

For one row below, run `node --test <linked path>` from the repository root. For all core only, run `npm test` from `sheet-core/`.

| Test file | Covered exercises | Pass / fail |
| --- | --- | --- |
| [sheet-core/test/schema.test.js](sheet-core/test/schema.test.js) | Defaults, version/ruleset, presentation boundaries, ability conversion, migration, attacks, advisory ranges | 6 / 0 |
| [sheet-core/test/derive.test.js](sheet-core/test/derive.test.js) | PB, scores, saves, expertise, skills, Jack, AC/HP override, settings, flags, resource reset normalization, full caster slots | 13 / 0 |
| [sheet-core/test/compendium.test.js](sheet-core/test/compendium.test.js) | Reference keys, provider/source behavior, snapshot and unresolved reads, generated hit dice and fallback, in-flight sharing, appends | 9 / 0 |
| [sheet-core/test/add.test.js](sheet-core/test/add.test.js) | Routing kinds, content refs, no mutation of source doc, inventory/spells/features, duplicates, eligibility metadata, snapshots | 11 / 0 |
| [sheet-core/test/eligibility.test.js](sheet-core/test/eligibility.test.js) | Missing/structured rules, minimum level/class/ability/proficiency, unknown and custom rules, selected malformed records | 11 / 0 |
| [sheet-core/test/persistence.test.js](sheet-core/test/persistence.test.js) | Local vault upsert/delete, corrupt data and storage errors | 2 / 0 |
| [sheet-core/test/render.test.js](sheet-core/test/render.test.js) | Safe escaping, inline tags, nested entries and fallback tags | 4 / 0 |
| [VTT/tests/character-catalog.test.cjs](VTT/tests/character-catalog.test.cjs) | Manifest/public runtime reads, traversal and external renderer rejection, duplicate names and identity, retired demo policy | 6 / 0 |
| [VTT/tests/character-sync.test.cjs](VTT/tests/character-sync.test.cjs) | Public and private allowlists, auth and owner/manager checks, service key handling, canonical hashes, branch default, exported snapshot, import conflicts/reconciliation, legacy initiative helper | 14 / 0 |
| [VTT/tests/map-sharing.test.cjs](VTT/tests/map-sharing.test.cjs) | Mocked DM upload, account change and sign-out boundaries | 3 / 0 |
| [VTT/tests/battlefield-grid.test.cjs](VTT/tests/battlefield-grid.test.cjs) | Off-map geometry, recovery and projection | 6 / 0 |
| [VTT/tests/movement-collision.test.cjs](VTT/tests/movement-collision.test.cjs) | Wall crossings, slide/endpoint geometry and overlap recovery | 6 / 0 |

**Additional verified local probes.** The representative document in section 6 round-tripped byte-equivalent under the core serializer and had zero advisory validation issues. A normal Compendium spell add with full data retained a snapshot. Resolved multiclass HP produced 24 for the example in section 7. A resolved level 4 half-caster produced casting level 4 and an imported level 25 retained level with proficiency +6. The VTT JS validation rejected the example's creator ID as a catalog identity and accepted an adapted slug copy. The VTT JS initiative helper returned +0 on the native creator doc and +1 with the compatible projection. These are direct JavaScript probes. They did not execute PostgreSQL functions.

**Static inspection and unverified workflows.** An isolated headless Chrome smoke attempt terminated before running the test page. Chrome reported GPU subprocess access failures and a fatal unusable-GPU error in this environment. Creator rendering, actual input/events and focus behavior, iframe exchanges, and Supabase, Discord, Netlify and GitHub live workflows remain unverified. The browser plan used a local-only fixture and mocked account API. Existing Netlify tests use mocks and do not exercise database permissions in a hosted project. No relevant source file was inaccessible.

**Highest-value coverage gaps.** Add renderer tests for field saves, import/export and round-trip of nested records, malformed documents, portable frame ready/Save/drop, class edit and slot UI boundaries; calculation cases for mixed casters, multiclass HP, modifier stacking and epic limits; creator storage/account races and quota handling; live handshake, external updates, stale revisions, duplicate array identities and retry; server fixtures for creator ownership, room sharing/access revocation, initiative from edited documents, and atomic HP/resource/slot/rest transactions. [Current test locations](sheet-core/test/) · [VTT fixtures](VTT/tests/)

## 23. Known limitations

- **Contract ambiguity at the product boundary.** The current private vault and catalog/room workflow have independent identities, ownership, and write semantics. A shared reference across several rooms can expose changes in all authorized rooms. The intended choice between linking a creator-owned document, cloning a campaign snapshot, or explicitly promoting a document remains a product decision. [Room seed guard](VTT/supabase.sql#L227) · [Creator identifier](VTT/supabase.sql#L100)
- **Compatibility depends on version and negotiated behavior.** Schema version 1 represents permissive core/creator documents and legacy VTT examples with different stat layouts. Treat root version equality as necessary but insufficient for compatibility. A tracked scalar with a missing field cannot use the current live edit operation until initialized. [Core migration](sheet-core/src/schema.js#L130) · [VTT scalar helper](VTT/vtt-character-document.js#L29)
- **Documentation and comments lag executable paths.** The old VTT inventory describes a pre-creator-cloud snapshot. README's broad edit-autosave claim omits direct input and hit-die exceptions. Prototype comments about embedded VTT sheets describe intent, not the active Compendium mode. The slot table and rest text have behavior discrepancies in sections 7 and 14. Provider comments about reference-only records omit spell snapshots. [VTT README](VTT/README.md#L29) · [Creator changes](sheet-prototype/prototype.js#L1543) · [Add logic](sheet-core/src/add.js#L78)
- **Runtime unknowns.** Hosted migrations, session/redirect settings, feature availability on the deployed site, and production workflow reliability were outside this local investigation. The creator OAuth redirect should be verified when testing account flows, because shared callback code uses the originating page and setup primarily documents home/VTT URLs. [Callback builder](Shared/account-discord.js#L13) · [VTT redirect setup](VTT/README.md#discord-sign-in)

## 24. Recommended next development steps

1. **Decide ownership and promotion.** Specify whether creator documents can become room documents by explicit copy/promotion or by authorized account-owned sharing, and what happens across campaigns and rooms. Define how to assign IDs and representative paths, keep creator-only and room access unambiguous, and preserve existing data. Start from a single pilot fixture and threat model. [Creator and room schemas](VTT/supabase.sql#L55)
2. **Establish trustworthy edits and serialization.** Unify standalone save scheduling and introduce explicit validation, observable save state, and a single mutation surface for basic scalar changes. Tighten HTML attribute/value handling and the portable message checks. Add stable IDs where live array edits will need them, with migration/backfill rules. Character creator save scope and live persistence should be independently controllable. [Creator bindings](sheet-prototype/prototype.js#L1543) · [VTT constraints](VTT/vtt-character-document.js#L29)
3. **Integrate one real live field before widening scope.** A pilot should implement exact version 1 handshake with origin/reference checks; hydrate from authoritative `character-data`; send a change to initialized `hp.current`; show pending, saved, conflict, retry states; and preserve view state when another renderer updates. Test the DM, an assigned player, and an unauthorized player. Reuse the existing room read/write/reconnect and window modules. Restore script loading and add a real private catalog entry only once the renderer handles that path. [Current integration contract](VTT/character-sheet-integration.md) · [Parent live client](VTT/vtt-live-characters.js)
4. **Add the derived initiative projection.** Use the core's final modifier for seed and revision-checked edits, verify effective DEX, bonuses, override 0 and nonzero values, and tie the VTT roll to the intended saved document. Keep local/Compendium dice on the creator path. [Derivation](sheet-core/src/derive.js#L128) · [Room initiative](VTT/supabase.sql#L1133)
5. **Design named gameplay transactions after the pilot.** Make HP/temp/die/resource operations reusable, then add list insertion/deletion and multi-field transactions with stable IDs and expected revision. Extend coverage for duplicate inputs, retry, stale edits and permissions. Use the same authoritative transition for eventual token HP actions and rests. [Existing HP/rest UI](sheet-prototype/prototype.js#L1745) · [Revisioned save](VTT/supabase.sql#L268)
6. **Close rules and creator UX gaps as explicit features.** Feed resolved data into a shared derivation context, correct multiclass HP and casting progression with fixtures, decide which edition/homebrew rules to implement, and add slot/equip/level management with clear constraints. Measure full-render cost after representative documents are available. [Derive helpers](sheet-core/src/derive.js#L193) · [Creator renderer](sheet-prototype/prototype.js#L861)

## 25. Source file and function reference index

| Area | Primary starting points |
| --- | --- |
| Document factory and data checks | [schema.js `createCharacter`, `migrate`, `validate`](sheet-core/src/schema.js#L73) · [Persistence port](sheet-core/src/persistence.js#L7) · [Public exports](sheet-core/src/index.js) |
| Calculations | [`effectiveScores` and `derive`](sheet-core/src/derive.js#L35) · [`deriveHP`, `deriveSpellcasting`, `computeSlots`](sheet-core/src/derive.js#L202) |
| Compendium lookup and additions | [`createFetchProvider`](sheet-core/src/compendium.js#L53) · [`resolveContentRef`](sheet-core/src/compendium.js#L164) · [`addEntryToCharacter`](sheet-core/src/add.js#L52) · [`checkEligibility`](sheet-core/src/eligibility.js#L128) · [`initCompendiumDrop`](sheet-prototype/compendium-dnd.js#L105) |
| Creator startup and state | [`init` and sample builder](sheet-prototype/prototype.js#L349) · [`render`](sheet-prototype/prototype.js#L861) · [`bindInputs`](sheet-prototype/prototype.js#L1543) · [`setPath`](sheet-prototype/prototype.js#L1970) |
| Gameplay and file flows | [Roll helpers](sheet-prototype/prototype.js#L515) · [Health actions](sheet-prototype/prototype.js#L1810) · [Rest handler](sheet-prototype/prototype.js#L1745) · [Import and export](sheet-prototype/prototype.js#L2279) |
| Creator persistence | [`refreshVault`, `saveCurrentToVault`, `scheduleCreatorSheetSave`, `flushCreatorSheetSave`](sheet-prototype/prototype.js#L221) · [Account wrappers](Shared/account.js#L171) · [Creator RPCs](VTT/supabase.sql#L100) |
| Room sheet UI and protocol | [VTT script list](VTT/index.html#L18) · [Catalog parser/rendererUrl](VTT/vtt-character-catalog.js#L21) · [Dock write handler](VTT/vtt-characters.js#L274) · [Window receiver](VTT/vtt-sheet-windows.js#L223) · [Live `flush` and `edit`](VTT/vtt-live-characters.js#L126) |
| Room data and repository | [Read/save and Git RPCs](VTT/supabase.sql#L236) · [Room sheet grants and links](VTT/supabase.sql#L959) · [Netlify handler](netlify/functions/characterSync.js#L270) · [Room character subscriptions](VTT/vtt-sync.js#L311) |
| Initiative and manual tracker | [Core initiative](sheet-core/src/derive.js#L128) · [Host token selection](VTT/vtt-characters.js#L85) · [Tracker change](VTT/vtt-turn-tracker.js#L143) · [SQL modifier and tracker RPC](VTT/supabase.sql#L1133) |
