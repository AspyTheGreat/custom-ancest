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

Guests can move any token in the first version. Anyone you share the invite with can join. Use **My rooms** to reopen a room you created. DM access belongs to the anonymous Supabase session in the browser profile you used to create it. Maps and portraits stay in the private bucket, including previously used uploads.

Realtime keeps shared rooms current. The board checks the revision before fetching a snapshot. Chat checks for missed messages every 30 seconds while connected and every 10 seconds during a Realtime interruption. Background tabs pause polling and catch up when visible again.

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

## Room chat and dice

Apply the latest [supabase.sql](supabase.sql) in the SQL Editor to enable chat in new and existing rooms. After the site is updated, open **Room chat** in the bottom-right corner and enter a display name. The chat shows the latest 50 messages for room members.

Send a command such as `/roll 2d6` or `/roll 20d40` to roll dice. Each command supports 1 to 100 dice with 2 to 1,000 sides. Supabase gives everyone in the room the same total and individual rolls.

New rolls show a short 3D dice throw, with up to six dice on screen. The chat lists every result. Use **Roll sound** in the chat to mute the clatter. Browsers enable sound after an interaction with the page, and the animation follows your system's reduced-motion preference.
