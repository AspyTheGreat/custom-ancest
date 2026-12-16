<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# GP

**GP is an experimental fork of the main VTT. It is separate from `VTT/`, uses GP-specific browser globals including `GP_SUPABASE`, `GpSync`, `GpDiscord`, `GpManagement`, `GpMapLibrary`, `GpChat`, and `GpDiceEffects`, `gp-*` namespaces, `gp_*` Supabase tables/functions, and `gp-media`. Requests targeting the main VTT do not apply to GP unless GP is explicitly named.**

Use the GP lobby to create a shared room, paste a player invite, or reopen a room under **My rooms**. Maps, tokens, and chat are available inside shared rooms. Guests can host and join rooms. Sign in or link Discord to open the rooms you own from another device.

## In Supabase

1. Create a **New project** in your Supabase organization and wait for it to finish provisioning.
2. Open **Authentication → Sign In / Providers**. Enable **Allow anonymous sign-ins** and leave **Allow new users to sign up** enabled so the DM and guests can get browser sessions. [Supabase Auth settings](https://supabase.com/docs/guides/auth/general-configuration)
3. Open **SQL Editor → New query**. Paste the entire contents of [supabase.sql](supabase.sql) and click **Run**. The script creates the room tables, room permissions, private `gp-media` bucket, and Realtime publication entry. It can be run again if the same project needs setup reapplied.
4. Open the project's **Connect** dialog. Copy the **Project URL** and **Publishable key**. You can also find the key under **Settings → API Keys**. Use the key that starts with `sb_publishable_`. Keep the secret and `service_role` keys out of browser code. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

## In the repository

Fill in [supabase-config.js](supabase-config.js) with the two values from your project.

```js
window.GP_SUPABASE = {
  url: "https://YOUR-PROJECT-REF.supabase.co",
  publishableKey: "sb_publishable_YOUR_KEY",
};
```

For a local test, run this from the repository root and open [the GP](http://localhost:8000/GP/).

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

If creating a room reports that `public.gp_create_room()` is missing from the schema cache, the GP SQL setup has not been applied to the Supabase project in [supabase-config.js](supabase-config.js). Run the latest complete [supabase.sql](supabase.sql) in that project's SQL Editor. The main VTT's `vtt_*` functions do not replace GP's `gp_*` functions.

1. Click **Create shared room** to open your room. Upload a map. Set the grid, click **Apply grid**, and add two tokens.
2. Click **Copy player invite**. Open it directly or paste it into **Join a game** on the lobby in a private window or a different browser profile. A normal tab in the same profile uses the same sign-in.
3. Check that the player sees the map and can move tokens, while only the DM can edit the map, grid, and portraits. Move different tokens from both windows, then refresh to check that both moves were saved.
4. When the configured site is deployed, create your play room on the hosted HTTPS URL and copy the invite from there. Players need that hosted URL to join from their own devices.

Guests can move any token. Anyone you share the invite with can join while the room exists. Use **Back to rooms** to return to the lobby. **My rooms** shows rooms owned by your current account, with the most recently active first. DM access follows the Supabase user ID that created the room.

Realtime keeps shared rooms current. The board checks the revision before fetching a snapshot. Chat checks for missed messages every 30 seconds while connected and every 10 seconds during a Realtime interruption. Background tabs pause polling and catch up when visible again.

## Discord sign-in

1. In **Supabase → Authentication → Sign In / Providers**, check that **Discord** and **Allow manual linking** are enabled. Copy the callback URL from the Discord provider settings into **Discord Developer Portal → OAuth2 → Redirects**. It usually ends in `/auth/v1/callback`. Store the Discord client secret in the Supabase provider settings. [Supabase Discord setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-discord)
2. In **Supabase → Authentication → URL Configuration → Redirect URLs**, add the exact GP directory URL including its trailing slash, for example `https://YOUR-NAME.github.io/YOUR-REPO/GP/`. Add `http://127.0.0.1:8000/GP/` if using the local server above. The app also uses the directory URL when opened through `GP/index.html`. [Redirect URL setup](https://supabase.com/docs/guides/auth/redirect-urls)
3. In the browser that owns your shared resources, choose **Link Discord account** on the lobby or in **Account**, and approve in Discord. Your existing user ID carries your rooms, maps, media ownership, and memberships. [Supabase identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking)
4. From another browser or device, choose **Sign in with Discord** and approve with the same Discord account. Your rooms appear under **My rooms**. Reopen a room to use your **Map library**. Invite links also work for guests.

The browser restores your session when you revisit the same site. Complete Discord authorization in the tab that started it. The GP uses PKCE to return you to the intended room, including its invite. If Discord is already linked to a different GP account, sign into it from a separate profile or link a different Discord account to the current profile. [PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow)

For a smoke test, link Discord while viewing a guest-owned room with an uploaded map. Check that the same room opens with DM controls, then verify its library from another profile using Discord sign-in. Try cancelling authorization and opening a guest invite as well.

## Board controls

Choose **Fullscreen map** above a loaded map to expand the board on your device. The grid, tokens, and video controls stay usable. Choose **Exit fullscreen** or press **Escape** to return to the room. Browsers that restrict native fullscreen use a map view that fills the page.

Use **Appearance** beside the grid controls to preview a color and opacity. **Apply** saves the changes, and a shared room shows the DM's applied appearance to all players. Run the latest [supabase.sql](supabase.sql) to enable shared grid appearance.

Use **Pin chat** to dock chat beside the board on wide screens. The pin preference stays in your browser, and chat floats at the bottom right on narrow screens.

Token labels appear below their artwork. Select a token and set **Size (%)** from 25% to 300%. Shared-room resizing is a DM control. Run the latest [supabase.sql](supabase.sql) to enable it.

Selecting a token shows its actions: **Slash**, **Shoot**, **Kill**, **Override**, **Defend**, **Heal**, **Reload**, and **Deselect**. Left-clicking **Deselect**, left-clicking empty board, or pressing Escape clears token selection and any pending action. Choose **Shoot** or **Kill**, then select another token; **Critical** under **Override** changes Shoot to forced-critical mode. An acute triangle travels to the target with a smoke trail at a constant speed regardless of distance. Clicking another token while an action is pending does not change which token is selected; Shoot, Critical, Kill, Ricochet, and CRITOCHET use it as their target. Until manually deselected, Shoot, Critical, and Kill remain selected after clicking a target. While awaiting a target, a slightly transparent laser sight extends from the shot origin to the pointer and snaps to the centre of a hovered target token; its end fades into transparency. Holding **Alt** prevents snapping. The other actions are listed without additional effects except **Kill**, **Heal**, **Reload**, and the weapons below.

**Shoot** rolls its displayed outcomes. A hit floats **HIT!** in yellow and shakes; a miss floats **MISS!** in gray without shake; a critical hit floats **CRIT!** in red with Critical screen shake; **RICOCHET!** floats in green with Critical screen shake; **CRITOCHET!!!** floats in rapidly changing rainbow with greater screen shake and a longer fade.

When **RICOCHET!** or **CRITOCHET!!!** procs, GP automatically tries a target that isn't the original shooter when one is available; another shot starts from the first target. **CRITOCHET!!!** makes that attempt critical with all critical-hit effects. If no automatic target is found, a valid target can still be chosen. Shoot remains selected until Deselect or Escape.

**Weapons** appears when Shoot is selected. **Semi-auto** is the default: 8 ammo, **1d8** damage. Other choices are **Full-auto** (32 ammo, **1d4**), **Grenade** (4 ammo, **2d8**; replaces a separate Grenade action), **Laser burst** (70 ammo, **1d10**; each projectile costs 10), **Continuous beam** (200 ammo; separate continuously-hitting beam), **Climbing laser** (200 ammo; clone of Continuous beam whose per-tick damage rises), **Shotgun** (9 ammo, **1d8**), and **Sniper-rifle** (10 ammo, **1d12**). Weapon choices and ammo are per token. Remaining ammo appears beside the selected token. **Full-auto** repeatedly fires while the mouse is held over the target. **Reload** restores current weapon ammo to capacity. **Sniper-rifle** uses a thicker, non-tapering, more-opaque but still transparent laser pointer. Grenade damage dice apply to affected tokens; its other effects are described below. Choosing Grenade does not require a separate top-level Grenade action.

**Laser burst** replaces projectile travel with a red-and-white beam flashing for five frames; on a critical hit it is blue-and-white. The target emits a large dissipating smoke puff, darkens and lightens like a Grenade hit, and smoke is larger on a critical. The target still receives **1d10** damage, doubled dice on a critical.

Laser weapons cannot ricochet. Their ricochet and critochet chances are added to regular hit chance.

**Continuous beam** automatically hits for as long as the mouse is held over the target. The beam stays the same width while its glow intensifies progressively. The target produces smoke. Ammo drains rapidly; **1 ammo = 1 damage**, with no dice rolling. Fading numbers rise and fall along gravity curves, with random sideways drift, before fading. Releasing the mouse, moving off target, exhausting ammo, or ending Shoot removes the beam.

**Climbing laser** works like **Continuous beam**, except damage per tick starts at **1** and increases by **1 per 20 ammo spent** during the current hold. Each tick spends 1 ammo.

**Sniper-rifle** has a larger, faster projectile and 30% amplified recoil shake. Instead of ricochet, **PIERCE!** travels through the target and makes a hit attempt on the next target in the projectile path. Instead of **CRITOCHET!!!**, **PENETRATE!!!** guarantees a pierce on the next target in the projectile path. Its sniper-specific chance replaces ricochet. Instead of ricochet + **CRITOCHET!!!** for sniper, use **PIERCE!** + **PENETRATE!!!**.

For dice-based hits, roll the weapon's damage dice; a critical hit rolls twice. Every die briefly shows rolling numbers before landing on its actual result; once rolling finishes, the numbers pop up and fall along gravity curves, then fade. The target's health is reduced by the total. Fading hit/miss/critical/ricochet/pierce text appears next to the type of hit. Damage rolls occur outside the token without a surrounding box.

**Override** opens **Normal**, **Critical**, **Miss**, **Ricochet / PIERCE!**, and **CRITOCHET!!! / PENETRATE!!!**. **Critical** makes every bullet projectile a crit; **Miss** forces misses; **Ricochet** forces ricochet; **CRITOCHET!!!** forces crit ricochet. Sniper relabels ricochet as **PIERCE!** and **CRITOCHET!!!** as **PENETRATE!!!**. Ricochet overrides are disabled for laser weapons. **Normal** restores ordinary outcomes. Critical damage rolls are doubled.

**Kill** uses **Shoot**'s targeting, accuracy, projectile, and other outcomes. On an ordinary **hit**, a large red X appears for a few frames, accelerates sharply, then shrinks into place on the target token and remains to mark it dead instead of floating **HIT!**. **Heal** removes that X. Other outcomes retain their **Shoot** effects.

Grenade launches a round brown projectile at half bullet speed. While aiming, a red-tinted circle with an opaque red border shows an area of effect 10 feet in radius. Its centre snaps to the selected square unless **Alt** is held. GP grids assume 5 feet per square. Tokens whose squares have more than half their area inside the circle glow yellow. Any square on the map can be targeted; **Alt** targets the raw point instead of snapping. The projectile follows a parabolic path curved northwards, with arc height 20% of the source-to-target distance, then explodes with an effect as wide as the area-of-effect circle. Affected tokens darken briefly and recover. A token at the explosion centre darkens more deeply for longer and shows red **2X!!** fading text.

Every token has local health, defaulting to 100 out of 100. Hover a token to show its health bar. Damage reduces health; when health reaches 0 the kill X animation takes place. **Heal** restores the target to full health and removes the X.

While **Shoot** awaits a target, hovering another token shows a thick accuracy roundel at the target’s top right. Black is a miss, yellow is an ordinary hit, red is a critical hit, green is **RICOCHET!**, and rainbow is **CRITOCHET!!!**. Laser weapons show no ricochet sectors. Distance uses D&D **5-5-5** measuring on a **5-foot square** grid: orthogonal and diagonal steps cost the same. In grid cells, `distance = max(abs(column difference), abs(row difference))`; `distanceFeet = distance * 5`.

```text
totalHit     = clamp(100 - distance / 2, 0, 100)
critical     = totalHit * 0.1
ricochet     = totalHit * 0.1
critRicochet = totalHit * 0.01
hit          = totalHit - critical - ricochet - critRicochet
miss         = 100 - totalHit

For lasers: ricochet = critRicochet = 0; hit = totalHit - critical.
```

## Animated maps

The map picker accepts GIF, MP4, and WebM alongside still images. GIFs follow their file's loop settings. MP4 and WebM maps loop silently, and each viewer can pause or resume their own playback. Shared videos stream from private storage using a time-limited URL.

Run the latest [supabase.sql](supabase.sql) in the SQL Editor to enable shared MP4 and WebM uploads up to 50 MB. It updates the existing storage bucket and preserves your rooms. If Supabase still rejects a file as too large, check the global file size limit under **Storage Settings**. Shared image uploads have a 10 MB limit. [Supabase Storage file limits](https://supabase.com/docs/guides/storage/uploads/file-limits)

## Map library

Upload a map inside a shared room. To reuse it, click its preview or drag it from the **Map library** onto the board. The DM can use saved maps across rooms under the same Supabase account. Players see the selected map.

Run the latest [supabase.sql](supabase.sql) in the SQL Editor to enable the shared library. It imports the currently selected map from each existing room. Older files that were replaced before the library was added have no saved map metadata.

## Shared room and storage management

For an existing project, run the full updated [supabase.sql](supabase.sql) in **SQL Editor** before publishing the updated `GP/` frontend. It adds room dates, cleanup functions, and Storage policies while preserving existing data. Older room creation dates show as **Unknown**, and existing chat rows receive the migration timestamp for retry eligibility. The management panel uses the existing Supabase URL, publishable key, and current user session. [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)

- **Delete Room Only** deletes the board, memberships, invite, and chat. **Delete Room and Unused Media** also removes files that lose their last reference when that room is deleted. Both keep saved maps. **Delete all my rooms** keeps saved maps and bucket files.
- **Saved maps** supports individual, selected, and library-wide deletion. Any room reference, including a token portrait, protects a file from individual or selected deletion. **Clear shared map library** explicitly detaches the affected maps and matching portraits before removing saved maps. A room whose map was removed can load a new one with its existing tokens and grid. **Clear All My Shared Media** also covers other portraits and unused uploads.
- **Clean Unused Media** checks saved maps, selected maps, and token portraits across rooms. Unreferenced files become eligible after 24 hours. **Retry pending removals** handles files that remain queued after a cancellation, dropped connection, or partial Storage failure.
- **Clear room chat** is available to the DM inside that room. Connected clients clear messages and dice rolls through the server’s clear marker. A player who misses the update catches up on the next room revision check.

Room and media management are based on the signed-in identity. Every file removal uses the private `gp-media` bucket’s Storage API. The database reserves exact owned objects, blocks new references to their paths, and checks for existing references again when Storage authorizes removal. Physical removal uses the default unversioned bucket. A bucket with versioning enabled or suspended needs administrator review so stored versions are handled explicitly. Review files without a recorded Storage owner in an administrator session. [Storage ownership](https://supabase.com/docs/guides/storage/security/ownership) · [Object versioning](https://supabase.com/docs/guides/storage/buckets/object-versioning)

Storage estimates use object metadata. Images include portrait images. The portrait total counts files currently attached to tokens.

## Maintenance schedule

Open [maintenance.sql](maintenance.sql) in the SQL Editor to run administrator reports. Destructive statements are commented out. For daily automatic chat pruning, enable **Supabase Cron** in the dashboard and run the commented `cron.schedule` statement. Posts also trigger a room-scoped prune at most once every 10 minutes. Cleanup keeps the newest 50 messages per room and allows older messages a 15-minute retry window. A manual chat clear deletes the messages immediately and keeps only recent request IDs until the retry window expires. [Supabase Cron setup](https://supabase.com/docs/guides/cron/install)

| Cadence | Task |
| --- | --- |
| Daily | Run the unreferenced-media and missing-reference reports. Cron handles chat pruning if configured. |
| Weekly | Review table and bucket usage. In the owner’s GP session, use **Clean Unused Media** and **Retry pending removals** to free eligible storage. |
| Manual | Delete inactive rooms and unused saved maps through the panel. Review anonymous accounts as an administrator, especially those with valuable rooms or media. |

An optional weekly job can use the same removal flow under an owner’s authenticated session. Call `gp_prepare_media_cleanup` with `p_mode: "unused"`, pass its returned paths to [`storage.from("gp-media").remove()`](https://supabase.com/docs/reference/javascript/storage-from-remove) in batches, then call `gp_pending_media` and log any unresolved paths. Store and refresh the owner’s session on the backend, and keep job credentials out of the browser bundle.

Use **Authentication → Users** for manual account deletion after reviewing the anonymous-account report. Deleting the account also removes the rooms and saved map records it owns. Resolve ownership of its Storage objects first through the Storage API. [Supabase user management](https://supabase.com/docs/guides/auth/managing-user-data#deleting-users)

For a smoke test, use disposable rooms in a Supabase test project. Reuse a map across two rooms, delete the original room with media cleanup, and check that the other room still loads the map. Clear chat with a second browser connected, then clear shared media and load a new map into the resulting empty board. Check **Storage → gp-media** to verify any removed files and use the Storage logs to investigate unconfirmed removals.

## Room chat and dice

Apply the latest [supabase.sql](supabase.sql) in the SQL Editor to enable chat in new and existing rooms. After the site is updated, open **Room chat** in the bottom-right corner and enter a display name. The chat shows the latest 50 messages for room members.

Send a command such as `/roll 2d6` or `/roll 20d40` to roll dice. Each command supports 1 to 100 dice with 2 to 1,000 sides. Supabase gives everyone in the room the same total and individual rolls.

New rolls show a short 3D dice throw, with up to six dice on screen. The chat lists every result. Use **Roll sound** in the chat to mute the clatter. Browsers enable sound after an interaction with the page, and the animation follows your system's reduced-motion preference.
