<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Shared VTT

Use the VTT lobby to create a shared room, paste a player invite, or reopen a room under **My rooms**. Maps, tokens, and chat are available inside shared rooms. Guests can host and join rooms. Sign in or link Discord to open the rooms you own from another device.

## In Supabase

1. Create a **New project** in your Supabase organization and wait for it to finish provisioning.
2. Open **Authentication → Sign In / Providers**. Enable **Allow anonymous sign-ins** and leave **Allow new users to sign up** enabled so the DM and guests can get browser sessions. [Supabase Auth settings](https://supabase.com/docs/guides/auth/general-configuration)
3. Open **SQL Editor → New query**. Paste the entire contents of [supabase.sql](supabase.sql) and click **Run**. The script creates the room tables, room permissions, private `vtt-media` bucket, and Realtime publication entry. It can be run again if the same project needs setup reapplied.
4. Open the project's **Connect** dialog. Copy the **Project URL** and **Publishable key**. You can also find the key under **Settings → API Keys**. Use the key that starts with `sb_publishable_`. Keep the secret and `service_role` keys out of browser code. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

## In the repository

Fill in [supabase-config.js](supabase-config.js) with the two values from your project.

```js
window.VTT_SUPABASE = {
  url: "https://YOUR-PROJECT-REF.supabase.co",
  publishableKey: "sb_publishable_YOUR_KEY",
};
```

The [character creator](../sheet-prototype/index.html) uses this same account configuration. Signed-in users and anonymous guests can save sheets to their vault. Owners can keep a sheet private, share it with a specific room or their DMs, or list it publicly. DMs use the **Characters** library to find eligible sheets and can grant room access to other players when the creator allows it. The room and creator edit the same revisioned document. Apply the latest [supabase.sql](supabase.sql) before publishing the frontend. [Character sharing and migration](character-sheet-integration.md)

For a local test, run this from the repository root and open [the VTT](http://127.0.0.1:8000/VTT/).

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

1. Click **Create shared room** to open your room. Open **Maps** and choose a base map file. Set the grid, click **Apply**, and add two tokens.
2. Click **Copy player invite**. Open it directly or paste it into **Join a game** on the lobby in a private window or a different browser profile. A normal tab in the same profile uses the same sign-in.
3. Check that the player sees the map and can move tokens, while only the DM can edit the map, grid, and portraits. Move different tokens from both windows, then refresh to check that both moves were saved.
4. When the configured site is deployed, create your play room on the hosted HTTPS URL and copy the invite from there. Players need that hosted URL to join from their own devices.

Guests can move any token. Anyone you share the invite with can join while the room exists. Use **Back to rooms** to return to the lobby. **My rooms** shows rooms owned by your current account, with the most recently active first. DM access follows the Supabase user ID that created the room.

Realtime keeps shared rooms current. The board checks the revision before fetching a snapshot. Chat checks for missed messages every 30 seconds while connected and every 10 seconds during a Realtime interruption. Background tabs pause polling and catch up when visible again.

## Discord sign-in

1. In **Supabase → Authentication → Sign In / Providers**, check that **Discord** and **Allow manual linking** are enabled. Copy the callback URL from the Discord provider settings into **Discord Developer Portal → OAuth2 → Redirects**. It usually ends in `/auth/v1/callback`. Store the Discord client secret in the Supabase provider settings. [Supabase Discord setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-discord)
2. In **Supabase → Authentication → URL Configuration → Redirect URLs**, add the exact home and VTT directory URLs, including the trailing slashes. For example, add `https://YOUR-NAME.github.io/YOUR-REPO/` and `https://YOUR-NAME.github.io/YOUR-REPO/VTT/`. For the local server, use `http://127.0.0.1:8000/` and `http://127.0.0.1:8000/VTT/`. Use the same hostname in the browser and the allowlist. Both pages use their directory URL when opened through `index.html`. [Redirect URL setup](https://supabase.com/docs/guides/auth/redirect-urls)
3. In the browser that owns your shared resources, choose **Link Discord account** on the lobby or in **Account**, and approve in Discord. Your existing user ID carries your rooms, maps, media ownership, and memberships. [Supabase identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking)
4. From another browser or device, choose **Sign in with Discord** and approve with the same Discord account. Your rooms appear under **My rooms**. Reopen a room to use your **Map library**. Invite links also work for guests.

The archive home page and VTT share the same session. Complete Discord authorization in the tab that started it. PKCE returns you to the page you started from, including any VTT room invite. If Discord is already linked to another account, sign into it from a separate profile or link a different Discord account to the current profile. [PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow)

For a smoke test, choose **Continue as guest** on the home page, save a display name, and verify it appears in the VTT. Create a shared room with an uploaded map, then link Discord from the home page. Check that the room still opens with DM controls. From a separate browser profile, sign in from the home page with the same Discord account and check the room and its map library. Try cancelling authorization and opening a guest invite as well.

### Display names

Run the updated [supabase.sql](supabase.sql) in **SQL Editor** before publishing the frontend. Guests can save a display name beside **Guest account** with **Save** or Enter. The original Guest ID stays in Account and on the chip's tooltip. The saved name follows the same Supabase account across rooms.

New chat messages and dice rolls use the account name at posting time. Earlier messages keep their original author. To reuse a browser-only nickname from the old chat field, save it once in the new field.

Linked accounts use the Discord username from Supabase's provider identity. The VTT keeps the saved guest name with its original account and uses the Discord name while linked. Discord names stay read-only, and chat limits the displayed author to 24 characters. [Supabase Discord provider mapping](https://github.com/supabase/auth/blob/master/internal/api/provider/discord.go)

Open token assignment and player preview controls refresh after a guest name change through the room's existing Realtime channel. Duplicate names include part of the account ID. Assignments reference the same UUID before and after a name change or Discord link.

## Board controls

Choose **Fullscreen map** above a loaded map to expand the board on your device. The grid, tokens, and video controls stay usable. Choose **Exit fullscreen** or press **Escape** to return to the room. Browsers that restrict native fullscreen use a map view that fills the page.

Use **Style** beside the grid controls to preview a color and opacity. **Apply** saves the changes, and a shared room shows the DM's applied appearance to all players. Run the latest [supabase.sql](supabase.sql) to enable shared grid appearance.

Use **Pin chat** to dock chat beside the board on wide screens. The pin preference stays in your browser, and chat floats at the bottom right on narrow screens.

Token labels appear below their artwork. Select a token, open **Edit token**, and set **Size (%)** from 25% to 300%. Shared-room resizing is a DM control. Run the latest [supabase.sql](supabase.sql) to enable it.

### Zoom and pan

The camera fits the combined battlefield at **0%** and reaches six times the fitted size at **500%**. The slider and zoom buttons zoom around the center of the viewport. Double left-click zooms in, double right-click zooms out, and Ctrl + wheel zooms in either direction around the pointer. Focus the battlefield to use **+**, **−**, or **0** to fit.

Right-drag, middle-drag, or hold Space and drag to pan. **Pan** also enables left-button or touch dragging. Select it again to return to the active gameplay tool. You can pan between polygon vertices. Finish a captured stroke or token drag before changing the view. If a resize interrupts a captured gesture, its local draft is cancelled and any peer preview expires normally.

Zoom and focus are saved in this browser per room and account. Fullscreen and layout changes preserve the current focus where the board bounds allow it. **Fit board** returns to the complete battlefield.

Only the visible viewport is rendered into the lighting and editing canvases. Zoom and pan reproject cached line-of-sight polygons, fog, and ruler geometry. Previously loaded video placements keep their media URLs and pause when clipped out of view. Camera controls use local state and browser storage.

### Token movement

Drag a token to move it freely across the battlefield. It snaps to a grid cell as soon as you release it. Arrow keys move a focused token immediately, and repeated keys can queue the latest destination while a move is being saved. Press Escape during a drag to return to the saved position.

Other players see temporary movement through the existing private room Broadcast channel. The client sends a changed position at most every 50 ms, uses a 1.5-second keep-alive when held still, and sends a final preview on release. Remote clients interpolate over 75 ms and discard abandoned previews after 4 seconds. The payload carries the token, drag, and sender IDs, sequence, board geometry version, last committed token move revision, phase, and global x/y coordinates.

Lighting follows the displayed center and recalculates line of sight against nearby walls. Unchanged vision sources reuse their cached polygons. During expensive draws, the mask can update at about 30 FPS while token transforms still follow animation frames. Manual fog continues clipping the resulting view.

Run the updated [supabase.sql](supabase.sql) in **SQL Editor** before publishing the frontend. The existing movement RPC saves a changed destination in one write and stamps its token with the room revision. That stamp identifies obsolete previews and stale moves. Cancelled and unchanged drags use zero writes, and the private channel uses the existing room membership policies. [Supabase Realtime Broadcast](https://supabase.com/docs/guides/realtime/broadcast)

#### Solid wall movement collision

The DM can enable **Solid wall movement collision** under **Visibility**. The setting defaults to off, including in existing rooms. Enabled solid barriers block movement from both sides regardless of their vision direction. Concealment and disabled barriers allow movement.

The collision radius is `grid cell size × 0.78 × token size percentage ÷ 200` in global battlefield pixels. It uses a full logical cell. Anchor positions, clipped edge-cell centers, and the existing battlefield bounds still determine where the token center can go. Camera zoom, map placement scale, and portrait artwork do not affect the radius.

Dragging sweeps the token's circle along its movement segment, including against wall endpoints. It stops at the first wall and can slide along up to four contacts per update. On release, snapping tries the preferred cell, nearby reachable cells, and then earlier cells along the drag. If none works, the token returns to its saved position. Arrow keys reject blocked steps before sending a move. A token already overlapping a wall can move outward to reduce the overlap.

**Override wall collision** in the map toolbar lets the DM reposition a token through walls without changing the room setting or any vision barrier. The button shows when the override is active. Other members see overridden moves when they commit. The override resets when the room or collision configuration changes.

The browser and movement RPC validate temporary paths of up to 128 points. A long drag that reaches the limit can resume if the next segment simplifies the route. Remote previews interpolate along clear segments and jump to a validated preview when a broadcast skips a corner. Collision revision changes invalidate active moves when the setting changes or the blocking geometry changes while enabled. The room still broadcasts on the existing channel, and only the snapped destination is saved.

Run `node --test VTT/tests/movement-collision.test.cjs` from the repository root to check the collision geometry.

#### Off-map movement

Under **Maps**, the DM can enable **Allow off-map movement** and apply a limit of 1 to 500 cells beyond each edge. The default is 100 cells and the feature starts off. The server also caps coordinates at ±128,000 battlefield pixels. Reducing the limit or turning it off leaves tokens in place. A token beyond the new limit can move back without increasing its distance beyond either axis of the permitted area.

Off-map tokens keep their ordinary global row, column, and applicable anchor. The physical battlefield is the combined rectangle around the map placements. Gaps between placements remain usable. When a map moves over a token, its rendering updates at the same world position. Layout changes can leave a token beyond the permitted bounds, where the same return rule applies.

In the map view, select an edge indicator to use the arrow keys or choose **Focus token** to open the extended grid at the token's actual location. The **Off-map tokens** list gives access to tokens when indicators are crowded. **Show off-map grid** and **Fit board** affect your camera only. The normal fit uses the physical map bounds.

The ruler uses an off-map token's actual coordinates at either endpoint. A displacement of six cells east and eight cells south at five feet per cell measures **50 ft**, including between two edge indicators. Clipped measurements retain the full distance label and use the existing room Broadcast.

Off-map vision uses the token's actual location. Terrain exploration remains clipped to the physical battlefield, and existing wall collision applies along the entire movement path. Players can see and navigate their own assigned off-map tokens even when fog or lighting would hide them. Other tokens remain subject to creature visibility and manual fog. The navigation exception grants no additional terrain or creature visibility.

Apply the updated [supabase.sql](supabase.sql) before publishing the frontend. The room stores the movement setting in its grid configuration and reuses the existing geometry and move revisions, movement RPC, and Realtime channels.

### Character sheet integration

Link a shared character through **Edit token** and double-click the token to open its sheet. The room editor supports selected health, name, ability, and initiative fields. Creator-owned sheets share a Supabase working copy with the standalone creator. Repository sync is available for explicitly mapped sheets. [Character sheet integration guide](character-sheet-integration.md)

## Turn tracker

Apply the updated [supabase.sql](supabase.sql) to enable **Turn tracker** in the battlefield toolbar. DMs can choose any room token and use **Set initiative** with a total or **Roll d20** with a modifier. Each token has one entry. New or changed scores sort highest first while preserving the order of ties. Use the row controls to reorder entries and **Sort initiative** to restore descending order. The active token keeps its turn when the order changes. Advancing past the last entry increments the round, and going back across the first entry reverses that increment. **End combat** keeps the entries. **Clear tracker** removes them after confirmation. Deleting a battlefield token also removes its entry.

**Hide unseen NPCs from turn tracker** is on by default. Player views use current creature visibility, including off-map sight, so explored terrain alone never reveals an entry. Assigned tokens remain listed for party coordination. Hidden tokens take their turns as usual, and their turns show a neutral waiting message. Rolls for unassigned tokens stay out of public chat while this setting is on because players can have different views. As with battlefield concealment, the full room state reaches the browser and filtering is a presentation rule.

Click a visible row to focus its token. The tracker shares the room’s existing Realtime updates. Opening it and changes to local visibility require no database writes.

### Chronicles battle tracking

Run the latest [supabase.sql](supabase.sql) before publishing the updated VTT. The DM can enter campaign and battle names and turn on **Track Chronicles** in the initiative tracker. Starting combat enables tracking automatically and captures the currently visible map viewport, including its fog mask. Ending combat captures an end image when events were logged and opens the DM’s upload dialog.

The collapsible **Chronicles log** sits at the bottom left. The DM can grant room members view and edit access; anyone granted access can edit an entry’s round, character, roll context, effect context, and damage/healing amount. Unclassified rolls remain in the log but are excluded from the generated battle statistics until someone classifies them. Room `/roll` commands are assigned to the caller’s first assigned token where possible. Character-sheet damage rolls and HP reductions/healing changes are recorded automatically.

After combat, the DM can upload the Chronicles-compatible JSON to the site or download it for later. The upload uses the existing `/.netlify/functions/uploadBattle` endpoint and requires the site’s existing GitHub environment configuration. The VTT stores event history and image references in private Supabase tables; apply the SQL before deploying this frontend.

### Measurements

After loading a map, choose **Measure** above the board. Select **Line**, **Circle**, **Square**, or **Cone**, then drag on the map. **Cell center** and **Cell edge** snap the start and end to the grid. **Free draw** uses the pointer position. The label reports straight-line distance, circle radius, square side length, or cone length. The cone's far edge is as wide as its length.

The DM sets **ft/cell** in the grid controls and clicks **Apply**. Existing rooms start at 5 ft per cell unless a scale has been saved. The setting applies to the whole room and supports up to two decimal places.

DMs and players see measurements as they are drawn, including in fullscreen. A finished drawing stays visible for 12 seconds. **Clear mine** removes your drawing immediately. Toggle **Measure** to return to moving tokens.

Run the latest [supabase.sql](supabase.sql) in the project's SQL Editor before publishing the frontend. The grid stores the scale, and a private Realtime Broadcast channel lets room members share temporary drawings. When Realtime is interrupted, the tool can still measure on your screen. [Supabase Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)

### Fog, lighting, and player vision

In an existing Supabase project, run the full updated [supabase.sql](supabase.sql) in **SQL Editor** before publishing the frontend. The migration adds ambient regions and per-token exploration storage. Older visibility records use 100% unseen terrain darkness and have exploration disabled. Existing barriers default to enabled, solid, and bidirectional.

- Open **Visibility** as DM to turn on **Fog of war**, **Dynamic lighting**, or **Shared vision** independently. Fog initially hides the entire board. Turning off a restriction preserves its settings and geometry.
- Under **Edit on board → Fog**, choose **Reveal** or **Hide**, and draw with the brush, a rectangle, or a polygon. Drag to use the brush or rectangle. Click vertices and choose **Finish shape** or press Enter for a polygon. **Reveal all** reveals the current board bounds, and **Hide all** resets the fog mask. **Undo** restores the previous committed fog edit.
- Select a token and open **Edit token** to set its range in feet, enable vision, and assign it to a room member. Choose **Unassigned** and save to remove the assignment. The roster shows each guest's saved name or Guest ID, and linked players' Discord usernames. Reconnecting with the same account restores its assignments. Room members can still move any token they can interact with.
- Individual lighting combines all vision-enabled tokens assigned to the signed-in player. Shared vision combines every applicable token, including unassigned tokens. A player with no current vision can see terrain at its ambient brightness. Creatures require current sight and manual fog clearance. Hidden tokens, their labels, focus, and hit targets are concealed.
- Use **Ambient illumination** or **Unseen terrain darkness** to preview the brightness of terrain outside current sight. **Apply darkness** saves the effective percentages. Daylight, Overcast, Dusk, Night, and Dungeon set darkness to 0%, 25%, 50%, 85%, and 100%. Manual fog fully covers un-revealed terrain at every setting.
- Under **Edit on board → Barriers**, drag a line or rectangle, or click the vertices of connected lines or a polygon and finish the shape. Turn off **Snap to grid** for free placement. Walls block vision in both directions.
- Drag **Freehand line** to trace a wall or **Freehand loop** to trace a closed boundary. The editor previews the simplified segments and saves the stroke on release. **Detail** controls the approximation in board pixels and **Smoothing** can soften small bends. For **Smooth curve**, click control points, optionally check **Close curve**, and choose **Finish shape** or press Enter.
- Organic tools default to **Snap to existing endpoints** with grid snapping off. Existing endpoints take priority when both options are enabled. Grid snapping applies to freehand start and end positions and to curve control points. The segment counter shows draft size and room capacity. If a stroke exceeds capacity, lower its detail and finish the draft, or press Escape to discard it.
- In **Select / move endpoint**, click a wall and drag either handle. **Keep joined endpoints** moves incident walls together. Turn it off to move just the selected endpoint. **Select connected walls** selects all walls linked through shared endpoints, including separate strokes that meet there. **Delete selected** removes the highlighted walls in one edit. Undo restores the wall set from before the last committed edit.
- Choose **Solid wall** to block terrain and creatures or **Concealment** to block creatures. Disable a barrier to retain its geometry without obstruction. For one-way barriers, left and right follow the stroke from start to end. On a horizontal stroke drawn to the right, **Left of the stroke** blocks vision from above. Arrows point from the blocking side toward the wall. **Reverse direction** swaps blocking sides for the selected segment or connected group.
- Use **DM preview → Player vision** with a player selected to reproduce their current room settings, including shared vision if enabled. **Shared vision** and **Selected token vision** can preview sight while lighting is off. **Full board** restores the DM view. Fog editing uses translucent darkness so the map stays visible. Escape cancels an unfinished shape, and **Exit editing** returns to regular board interaction.

#### Ambient regions and exploration

- Under **Edit on board → Ambient regions**, draw a rectangle or finish a polygon. Choose an existing region to redraw its outline or use **Apply settings** to change its name, opacity, priority, or enabled state. Higher priority wins in an overlap. Later-created regions win ties and the picker lists the highest precedence first. The room supports 32 regions, 128 vertices per region, and 2,048 vertices total.
- Enable **Exploration memory** with dynamic lighting. **Explored terrain darkness** defaults to 55%. Outside current sight, explored tiles use the brighter of the applicable ambient setting and the explored setting. Manual fog always wins. Individual players use their assigned tokens' memories. Shared vision uses the memories of all applicable vision-enabled tokens.
- An accepted move can remember the terrain visible from its authoritative departure and destination. The moving client supplies a compressed update with the move. The server checks the move revision, visibility revision, token epoch, board and vision extents, and manual fog before merging. Intermediate drag and Broadcast positions provide live sight only.
- The DM can clear the selected token's memory in **Edit token**. Players can clear all tokens currently assigned to them using **Clear my exploration memory**. Clearing changes the token epoch so pending updates from before the reset are discarded. Current sight is available immediately and subsequent accepted moves can build new memory.
- Exploration uses the same 8 px tile encoding as fog in separate per-token records. The limit is 1,024 bands, 4,096 spans, and 64,000 JSON bytes per record. Additions that exceed these limits leave existing exploration intact and show a status message. Disabling memory preserves the records. Moving, scaling, or replacing maps keeps existing exploration in global coordinates.

Fog and walls use the global battlefield coordinates and stay fixed as the camera pans or zooms, or as map attachments expand the board. Moving or scaling a map under them leaves them in place. Use the wall endpoint handles and fog tools to adjust them after relocating a map.

#### Line of sight and limits

Vision originates at the token's grid or anchored center. The radius in board pixels is its range in feet divided by **ft/cell**, multiplied by the grid cell size. With 50 px cells at 5 ft per cell, 60 ft reaches 600 board pixels. The renderer checks nearby walls, casts rays around endpoints and through wall intersections, and stops each ray at its nearest hit or its maximum range. A token centered directly on a wall contributes zero sight until it moves off the wall.

The room accepts 128 wall segments, with two endpoints per segment at up to two decimal places. Freehand samples follow a screen-space movement threshold and have a 2,048-point limit per stroke. Ramer–Douglas–Peucker simplification uses a fraction of the grid size in board pixels. Optional smoothing applies a weighted average before simplification and preserves sharp turns. Smooth curves use bounded adaptive subdivision of Catmull–Rom spans. Every tool saves ordinary straight segments.

Fog stores revealed 8 px tiles as merged horizontal spans and vertical bands, so repeated painting preserves a bounded current mask. A room can store up to 8,192 bands, 12,000 spans, and 225 KB of server-side fog JSON per mask. The editor targets 180 KB of compact fog JSON to allow for PostgreSQL's JSON formatting. The server caps barrier JSON at 32 KB. Global coordinates are bounded to ±128,000 px. Fog strokes use up to 2,048 samples, and polygons and curves use up to 128 control points. Each tool keeps one previous mask or wall set for Undo.

The mask and editing canvases each use up to 2,097,152 backing pixels and 4,096 pixels per side, even on a 64,000 px board. Extreme zoom can make the mask edges coarser. Browsers reuse token sight when its position, range, grid calibration, and relevant walls are unchanged.

#### Sync and visibility access

Each completed fog, wall, or ambient region edit makes one visibility RPC. An accepted move that discovers terrain updates at most one exploration record in the existing movement transaction. Movement within stored terrain has zero exploration writes. Room updates carry small token revision and epoch markers, and browsers fetch only authorized exploration records with changed markers. Camera changes, drawing previews, and rendering create zero database writes. The DM roster loads on demand.

Fog and lighting conceal gameplay visually. Authenticated room members still receive the map files, token positions, and current fog, wall, and region geometry, which they can inspect through browser tools. Exploration reads are restricted by room membership, assignment, and shared-vision eligibility. The server bounds client-calculated exploration submitted with accepted moves. Line of sight itself is calculated in the browser.

## Animated maps

The map picker accepts GIF, MP4, and WebM alongside still images. GIFs follow their file's loop settings. MP4 and WebM maps loop silently, and each viewer can pause or resume their own playback. Shared videos stream from private storage using a time-limited URL.

Run the latest [supabase.sql](supabase.sql) in the SQL Editor to enable shared MP4 and WebM uploads up to 50 MB. It updates the existing storage bucket and preserves your rooms. If Supabase still rejects a file as too large, check the global file size limit under **Storage Settings**. Shared image uploads have a 10 MB limit. [Supabase Storage file limits](https://supabase.com/docs/guides/storage/uploads/file-limits)

## Map library

Upload a map inside a shared room. To reuse it, click its preview or drag it from the **Map library** onto the board. The DM can use saved maps across rooms under the same Supabase account. Players see the selected map.

Run the latest [supabase.sql](supabase.sql) in the SQL Editor to enable the shared library. It imports the currently selected map from each existing room. Older files that were replaced before the library was added have no saved map metadata.

### Attach maps to a room

With a map loaded, open **Maps → Attach map** and select a saved map or upload a new one. **Above**, **Below**, **Left**, and **Right** place it against the outer edge of the current board. **Custom** lets you set horizontal and vertical offsets in image pixels. Positive values move right and down from the base map's top-left corner. The preview follows your offsets. Confirm to share the placement with players and save any new upload in your map library.

Set **Scale (%)** while attaching a map, or use **Maps → Scale base map** and **Maps → Attached maps → Edit** to adjust a map already on the board. The default is 100%. Scaling preserves proportions and keeps each map's top-left corner anchored when editing custom placement. The shared grid uses the same feet per cell across all maps.

**Attached maps** also lets you detach a placement. Detaching keeps the saved asset in your library and moves tokens outside the resulting board to the closest cell within it. New attachments cover older maps in areas where they overlap. The board can be up to 64,000 pixels wide and tall.

Rooms default to 10 map placements, including the base map. Each placement of a saved map counts separately. The attachment picker shows the room's usage. Rooms above a lowered limit can still be played and edited. New placements require an open slot.

Changing a position or scale previews the new layout locally. Saving shares the final placement. Room calibration applies to the entire board and clears active measurements when it changes. Replacing the base with another map starts that placement at 100%.

GIF, MP4, and WebM maps can play alongside each other. The playback button pauses or resumes the room's map videos on your device. Video loading starts when a placement comes into view, and playback pauses when it leaves view or the browser tab is hidden. **Retry media** retries a failed load.

Apply the latest [supabase.sql](supabase.sql) in the SQL Editor before publishing this frontend. Existing rooms load with an empty attachment list. Active attachments are included in the room's media references and protected by Storage cleanup.

To change the placement limit, run this in the SQL Editor with the number you want. The change applies to new placements across the project.

```sql
update public.vtt_settings set max_map_placements = 12 where singleton;
```

## Shared room and storage management

For an existing project, run the full updated [supabase.sql](supabase.sql) in **SQL Editor** before publishing the updated `VTT/` frontend. It adds room dates, cleanup functions, and Storage policies while preserving existing data. Older room creation dates show as **Unknown**, and existing chat rows receive the migration timestamp for retry eligibility. The management panel uses the existing Supabase URL, publishable key, and current user session. [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)

- **Delete Room Only** deletes the board, memberships, invite, and chat. **Delete Room and Unused Media** also removes files that lose their last reference when that room is deleted. Both keep saved maps. **Delete all my rooms** keeps saved maps and bucket files.
- **Saved maps** supports individual, selected, and library-wide deletion. Any room reference, including an attached map or token portrait, protects a file from individual or selected deletion. **Clear shared map library** removes the affected board placements and matching portraits before removing saved maps. A room can load new maps with its existing tokens and grid. **Clear All My Shared Media** also covers other portraits and unused uploads.
- **Clean Unused Media** checks saved maps, selected maps, and token portraits across rooms. Unreferenced files become eligible after 24 hours. **Retry pending removals** handles files that remain queued after a cancellation, dropped connection, or partial Storage failure.
- **Clear room chat** is available to the DM inside that room. Connected clients clear messages and dice rolls through the server’s clear marker. A player who misses the update catches up on the next room revision check.

Room and media management are based on the signed-in identity. Every file removal uses the private `vtt-media` bucket’s Storage API. The database reserves exact owned objects, blocks new references to their paths, and checks for existing references again when Storage authorizes removal. Physical removal uses the default unversioned bucket. A bucket with versioning enabled or suspended needs administrator review so stored versions are handled explicitly. Review files without a recorded Storage owner in an administrator session. [Storage ownership](https://supabase.com/docs/guides/storage/security/ownership) · [Object versioning](https://supabase.com/docs/guides/storage/buckets/object-versioning)

Storage estimates use object metadata. Images include portrait images. The portrait total counts files currently attached to tokens.

## Maintenance schedule

Open [maintenance.sql](maintenance.sql) in the SQL Editor to run administrator reports. Destructive statements are commented out. For daily automatic chat pruning, enable **Supabase Cron** in the dashboard and run the commented `cron.schedule` statement. Posts also trigger a room-scoped prune at most once every 10 minutes. Cleanup keeps the newest 50 messages per room and allows older messages a 15-minute retry window. A manual chat clear deletes the messages immediately and keeps only recent request IDs until the retry window expires. [Supabase Cron setup](https://supabase.com/docs/guides/cron/install)

| Cadence | Task |
| --- | --- |
| Daily | Run the unreferenced-media and missing-reference reports. Cron handles chat pruning if configured. |
| Weekly | Review table and bucket usage. In the owner’s VTT session, use **Clean Unused Media** and **Retry pending removals** to free eligible storage. |
| Manual | Delete inactive rooms and unused saved maps through the panel. Review anonymous accounts as an administrator, especially those with valuable rooms or media. |

An optional weekly job can use the same removal flow under an owner’s authenticated session. Call `vtt_prepare_media_cleanup` with `p_mode: "unused"`, pass its returned paths to [`storage.from("vtt-media").remove()`](https://supabase.com/docs/reference/javascript/storage-from-remove) in batches, then call `vtt_pending_media` and log any unresolved paths. Store and refresh the owner’s session on the backend, and keep job credentials out of the browser bundle.

Use **Authentication → Users** for manual account deletion after reviewing the anonymous-account report. Deleting the account also removes the rooms and saved map records it owns. Resolve ownership of its Storage objects first through the Storage API. [Supabase user management](https://supabase.com/docs/guides/auth/managing-user-data#deleting-users)

For a smoke test, use disposable rooms in a Supabase test project. Reuse a map across two rooms, delete the original room with media cleanup, and check that the other room still loads the map. Clear chat with a second browser connected, then clear shared media and load a new map into the resulting empty board. Check **Storage → vtt-media** to verify any removed files and use the Storage logs to investigate unconfirmed removals.

## Room chat and dice

Apply the full latest [supabase.sql](supabase.sql) in the SQL Editor to enable chat and scripted dice in new and existing rooms. Open **Room chat** in the bottom-right corner to send a message using your account display name. The chat shows the latest 50 messages for room members.

Send a command such as `/roll 2d6` or `/roll 2d20kh1+4`. Room chat and embedded character sheets use the same dice formula parser. Supabase gives everyone in the room the same total and individual rolls unless a total-only wrapper hides the details.

### Character-sheet dice

Rolls from an embedded character sheet use the sheet’s formula. In addition to `+`, `-`, `khX`, `klX`, `dhX`, `dlX`, `!!`, and `[[...]]`, sheet dice support:

Choose **Normal**, **Advantage**, or **Disadvantage** under the character sheet’s **Settings → Dice & Rolls**. Sheet rolls are posted to room chat using the selected mode; initiative keeps its separate style setting.

- `khX` / `klX`: keep the highest or lowest `X` results. `kh` / `kl` keep one. `khX` is written `kh3`, not `khx`.
- `dhX` / `dlX`: drop the highest or lowest `X` results; without a count, drop one.
- `!`: explode maximum results recursively, adding every generated result, e.g. `1d6!`.
- `!!`: explode each maximum in the initial dice once, without recursively exploding the added dice.
- `[[...]]`: show only the total, hiding the formula and dice breakdown (not a private roll).
- `ro<x`, `ro>x`: reroll the first result less than or greater than `x`, once.
- `rr<x`, `rr>x`: reroll every matching result in the initial result, once.
- `ra<x`, `ra>x`: reroll every matching result recursively, including matching rerolls.
- `rN<Y`, `rN>Y`: replace each result less than or greater than `Y` with `N`, e.g. `r3<3` replaces 1s and 2s with 3.

Modifiers can be combined in order on a dice term. Scripted rolls allow up to 12 terms; each dice term allows 1 to 100 dice, 2 to 1,000 sides, `kh`/`kl` counts from 1 to the dice count, and formula length up to 200.

Run the full updated [supabase.sql](supabase.sql) after upgrading the frontend so the database accepts the expanded formulas and live roll-mode setting.

New rolls show a short 3D dice throw, with up to six dice on screen. The chat lists every result. Use **Roll sound** in the chat to mute the clatter. Browsers enable sound after an interaction with the page, and the animation follows your system's reduced-motion preference.
