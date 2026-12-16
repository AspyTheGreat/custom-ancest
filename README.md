<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# nat1 project

## Hosted site

https://infinitum-wiki.netlify.app/

## Archive accounts

Open **Account** on the home page to continue as a guest or sign in with Discord. Guests can set a display name and link Discord to keep the same account on other devices. The home page and VTT share the same Supabase session for a given browser profile and site origin. See the [VTT setup guide](VTT/README.md#discord-sign-in) for the Discord redirect URLs.

To use accounts from another archive page, load `VTT/supabase-config.js`, `Shared/account-discord.js`, and `Shared/account.js` in that order. `window.Nat1Account.current()` returns the current Supabase user or `null`. `watch(listener)` observes account changes and returns an unsubscribe function. `signInAsGuest()` starts or reuses a session, and `playerIdentity(user.id)` returns the display name, account kind, and Guest ID. `client()` returns the shared Supabase client.

Use the Supabase user UUID for feature records. Linking Discord preserves that UUID. Enforce access in Supabase policies with `auth.uid()` or verify the session on your backend.

## Development guide

Cloning this project

`git clone https://github.com/AspyTheGreat/custom-ancest`

Downloading submodules

`git submodule --update --init`

