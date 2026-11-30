# Shared VTT setup

The VTT runs as a local board until you configure Supabase. A shared room starts empty, and opening it in a new tab keeps any local board open in the original tab.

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

For a local test, run this from the repository root and open [the VTT](http://localhost:8000/VTT/).

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

1. Click **Create shared room**, then **Open DM room**. Upload a map. Set the grid, click **Apply grid**, and add two tokens.
2. Click **Copy player invite**. Open that link in a private window or a different browser profile. A normal tab in the same profile uses the same sign-in.
3. Check that the player sees the map and can move tokens, while only the DM can edit the map, grid, and portraits. Move different tokens from both windows, then refresh to check that both moves were saved.
4. When the configured site is deployed, create your play room on the hosted HTTPS URL and copy the invite from there. Players need that hosted URL to join from their own devices.

Guests can move any token. Anyone you share the invite with can join while the room exists. Open **Manage rooms and storage** to reopen a room you created. DM access follows the Supabase user ID that created the room.

Realtime keeps shared rooms current. The board checks the revision before fetching a snapshot. Chat checks for missed messages every 30 seconds while connected and every 10 seconds during a Realtime interruption. Background tabs pause polling and catch up when visible again.

## Save an account and sign in on another device

1. In **Authentication → Sign In / Providers**, enable **Email**, **Confirm Email**, and **Allow manual linking**. Keep **Allow anonymous sign-ins** enabled for guest invites. [Supabase Auth settings](https://supabase.com/docs/guides/auth/general-configuration)
2. In **Authentication → Email Templates**, include the six-digit code in both **Change email address** and **Magic Link**. Enter the code in the VTT on the tab where you requested it. This template body works for both emails. [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

   ```html
   <p>Your VTT code is <strong>{{ .Token }}</strong>.</p>
   ```

3. Test delivery with a Supabase project-team email address. Configure **Custom SMTP** in Supabase Auth before sending codes to other players. [Supabase SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp)
4. In the browser profile that owns your rooms or maps, open **Guest account → Save with email**. Enter a new email for that account and verify the code. The VTT keeps its Supabase user ID, including existing ownership and membership. **Account → Create with email** is available when starting from a signed-out browser.
5. On another device or in a different profile, open **Account → Sign in with email**. Enter the same email and its new code. **My rooms and maps** opens your shared library and your DM room links. Open one of those rooms to reuse the shared maps on the board.

The browser restores its guest or saved session on return to the same site. To save a guest account with existing data, start from the browser that still has its session. If the email is already used by a saved account, use a different email to save the guest account or sign into the saved account in a separate profile. Local board maps are kept in IndexedDB in the browser that imported them.

## Discord sign-in

1. In **Supabase → Authentication → Sign In / Providers**, check that **Discord** and **Allow manual linking** are enabled. Copy the callback URL from the Discord provider settings into **Discord Developer Portal → OAuth2 → Redirects**. It usually ends in `/auth/v1/callback`. Store the Discord client secret in the Supabase provider settings. [Supabase Discord setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-discord)
2. In **Supabase → Authentication → URL Configuration → Redirect URLs**, add the exact VTT directory URL including its trailing slash, for example `https://YOUR-NAME.github.io/YOUR-REPO/VTT/`. Add `http://127.0.0.1:8000/VTT/` if using the local server above. The app also uses the directory URL when opened through `VTT/index.html`. [Redirect URL setup](https://supabase.com/docs/guides/auth/redirect-urls)
3. In the browser that owns your shared resources, choose **Guest account → Link Discord account** and approve in Discord. Your existing user ID carries your rooms, maps, media ownership, and memberships. You can also link Discord to a saved email account from **Account**. [Supabase identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking)
4. From another browser or device, choose **Account → Sign in with Discord** and approve with the same Discord account. Use **My rooms and maps** to reopen your resources. An invited player can still open a room as a guest.

Complete Discord authorization in the tab that started it. The VTT uses PKCE and keeps the intended room and its invite in that tab during the redirect. If Discord is already linked to a different VTT account, sign into it from a separate profile or link a different Discord account to the current profile. [PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow)

For a smoke test, link Discord while viewing a guest-owned room with an uploaded map. Check that the same room opens with DM controls, then verify its library from another profile using Discord sign-in. Try cancelling authorization and opening a guest invite as well.

## Board controls

Choose **Fullscreen map** above a loaded map to expand the board on your device. The grid, tokens, and video controls stay usable. Choose **Exit fullscreen** or press **Escape** to return to the room. Browsers that restrict native fullscreen use a map view that fills the page.

Use **Appearance** beside the grid controls to preview a color and opacity. **Apply** saves the changes, and a shared room shows the DM's applied appearance to all players. Run the latest [supabase.sql](supabase.sql) to enable shared grid appearance.

Use **Pin chat** to dock chat beside the board on wide screens. The pin preference stays in your browser, and chat floats at the bottom right on narrow screens.

Token labels appear below their artwork. Select a token and set **Size (%)** from 25% to 300%. Shared-room resizing is a DM control. Run the latest [supabase.sql](supabase.sql) to enable it.

## Animated maps

The map picker accepts GIF, MP4, and WebM alongside still images. GIFs follow their file's loop settings. MP4 and WebM maps loop silently, and each viewer can pause or resume their own playback. Shared videos stream from private storage using a time-limited URL.

Run the latest [supabase.sql](supabase.sql) in the SQL Editor to enable shared MP4 and WebM uploads up to 50 MB. It updates the existing storage bucket and preserves your rooms. If Supabase still rejects a file as too large, check the global file size limit under **Storage Settings**. Shared image uploads have a 10 MB limit. [Supabase Storage file limits](https://supabase.com/docs/guides/storage/uploads/file-limits)

## Map library

Upload a map once, then click its preview or drag it from the **Map library** onto the board. The DM can reuse saved maps across rooms under the same Supabase session. Players see the selected map. Local boards save their library in the current browser.

Run the latest [supabase.sql](supabase.sql) in the SQL Editor to enable the shared library. It imports the currently selected map from each existing room. Older files that were replaced before the library was added have no saved map metadata.

## Shared room and storage management

For an existing project, run the full updated [supabase.sql](supabase.sql) in **SQL Editor** before publishing the updated `VTT/` frontend. It adds room dates, cleanup functions, and Storage policies while preserving existing data. Older room creation dates show as **Unknown**, and existing chat rows receive the migration timestamp for retry eligibility. The management panel uses the existing Supabase URL, publishable key, and current user session. [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)

- **Delete Room Only** deletes the board, memberships, invite, and chat. **Delete Room and Unused Media** also removes files that lose their last reference when that room is deleted. Both keep saved maps. **Delete all my rooms** keeps saved maps and bucket files.
- **Saved maps** supports individual, selected, and library-wide deletion. Any room reference, including a token portrait, protects a file from individual or selected deletion. **Clear shared map library** explicitly detaches the affected maps and matching portraits before removing saved maps. A room whose map was removed can load a new one with its existing tokens and grid. **Clear All My Shared Media** also covers other portraits and unused uploads.
- **Clean Unused Media** checks saved maps, selected maps, and token portraits across rooms. Unreferenced files become eligible after 24 hours. **Retry pending removals** handles files that remain queued after a cancellation, dropped connection, or partial Storage failure.
- **Clear room chat** is available to the DM inside that room. Connected clients clear messages and dice rolls through the server’s clear marker. A player who misses the update catches up on the next room revision check.

Room and media management are based on the signed-in identity. Every file removal uses the private `vtt-media` bucket’s Storage API. The database reserves exact owned objects, blocks new references to their paths, and checks for existing references again when Storage authorizes removal. Physical removal uses the default unversioned bucket. A bucket with versioning enabled or suspended needs administrator review so stored versions are handled explicitly. Review files without a recorded Storage owner in an administrator session. [Storage ownership](https://supabase.com/docs/guides/storage/security/ownership) · [Object versioning](https://supabase.com/docs/guides/storage/buckets/object-versioning)

Storage estimates use object metadata. Images include portrait images. The portrait total counts files currently attached to tokens. Shared cleanup leaves the IndexedDB map library and browser preferences intact.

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

Apply the latest [supabase.sql](supabase.sql) in the SQL Editor to enable chat in new and existing rooms. After the site is updated, open **Room chat** in the bottom-right corner and enter a display name. The chat shows the latest 50 messages for room members.

Send a command such as `/roll 2d6` or `/roll 20d40` to roll dice. Each command supports 1 to 100 dice with 2 to 1,000 sides. Supabase gives everyone in the room the same total and individual rolls.

New rolls show a short 3D dice throw, with up to six dice on screen. The chat lists every result. Use **Roll sound** in the chat to mute the clatter. Browsers enable sound after an interaction with the page, and the animation follows your system's reduced-motion preference.
