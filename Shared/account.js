// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const config = window.VTT_SUPABASE;
  const configured = Boolean(config?.url && config.publishableKey?.startsWith("sb_publishable_"));
  const discord = window.Nat1Discord;
  const listeners = new Set();
  let connection;
  let signingInGuest;
  let currentUser;
  let authVersion = 0;
  let discordResult;

  function value(result) {
    if (result.error) throw result.error;
    return result.data;
  }

  async function connect() {
    if (!configured) throw new Error("Accounts need Supabase setup.");
    if (!window.supabase?.createClient) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
        script.onload = resolve;
        script.onerror = () => {
          script.remove();
          reject(new Error("Could not load the account service. Try again."));
        };
        document.head.append(script);
      });
    }

    const client = window.supabase.createClient(config.url, config.publishableKey, {
      auth: { flowType: "pkce", detectSessionInUrl: false, persistSession: true, autoRefreshToken: true },
    });
    discordResult = await discord.complete(client, original => accountHasResources({
      client, accessToken: original.access_token,
    }));
    client.auth.onAuthStateChange((_event, session) => {
      authVersion++;
      publishUser(session?.user ?? null);
    });
    return client;
  }

  function clientInstance() {
    connection ??= connect().catch(error => {
      connection = null;
      throw error;
    });
    return connection;
  }

  function publishUser(user) {
    const previous = currentUser;
    currentUser = user;
    const oldDiscord = discord.profile(previous);
    const currentDiscord = discord.profile(user);
    if (previous !== undefined && previous?.id === user?.id && previous?.is_anonymous === user?.is_anonymous &&
        Boolean(oldDiscord) === Boolean(currentDiscord) && oldDiscord?.updatedAt === currentDiscord?.updatedAt &&
        oldDiscord?.avatar === currentDiscord?.avatar) return;
    // Run consumers after the SDK finishes updating its stored session.
    const subscribers = [...listeners];
    window.setTimeout(() => {
      for (const listener of subscribers) {
        if (listeners.has(listener)) listener(user, previous);
      }
    }, 0);
  }

  async function readSession(client) {
    const version = authVersion;
    const { session } = value(await client.auth.getSession());
    if (version === authVersion) publishUser(session?.user ?? null);
    return session;
  }

  function signInGuest(client) {
    async function restoreOrCreate() {
      const restored = await readSession(client);
      if (restored) return restored;
      const { session } = value(await client.auth.signInAnonymously());
      if (!session) throw new Error("Could not start a guest session. Try again.");
      return session;
    }

    // The home page and VTT can start a guest session in different tabs at the same time.
    signingInGuest ??= (navigator.locks?.request(`nat1-guest:${config.url}`, restoreOrCreate) ?? restoreOrCreate())
      .finally(() => { signingInGuest = null; });
    return signingInGuest;
  }

  async function session(expectedId, { guestBlockedMessage } = {}) {
    const client = await clientInstance();
    let active = await readSession(client);
    if (expectedId && active?.user.id !== expectedId) throw new Error("Your account changed. Try again with the current account.");
    if (!active) {
      if (guestBlockedMessage) throw new Error(guestBlockedMessage);
      active = await signInGuest(client);
    }
    return { client, user: active.user, accessToken: active.access_token };
  }

  async function rpc({ client, accessToken }, name, args) {
    // Keep each request bound to the account that initiated it if another tab signs in.
    return value(await client.rpc(name, args).setHeader("Authorization", `Bearer ${accessToken}`));
  }

  async function accountHasResources(active) {
    const { rooms, maps, storage } = await rpc(active, "vtt_management");
    return Boolean(rooms.length || maps.length || storage.files);
  }

  async function current() {
    return (await readSession(await clientInstance()))?.user ?? null;
  }

  function watchCharacter(client, rowId, receive, reconnect) {
    let active = true;
    const channel = client.channel(`nat1-character-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "character_sheets", filter: `id=eq.${rowId}` },
        ({ new: record }) => { if (active) receive(record); })
      .subscribe(status => { if (active && status === "SUBSCRIBED") reconnect(); });
    return () => {
      if (!active) return;
      active = false;
      client.removeChannel(channel);
    };
  }

  async function signInWithDiscord() {
    const client = await clientInstance();
    const active = await readSession(client);
    if (active) {
      if (!active.user.is_anonymous) throw new Error("Sign out before signing in to a different account.");
      if (await accountHasResources({ client, accessToken: active.access_token })) {
        throw new Error("This guest account owns shared rooms or media. Link Discord to this account to keep access to them, or use another browser profile to sign in separately.");
      }
      if ((await readSession(client))?.user.id !== active.user.id) {
        throw new Error("This browser’s account changed. Start again from Account.");
      }
    }
    await discord.start(client, "signin", active?.user.id ?? null);
  }

  async function linkDiscord(owner) {
    const client = await clientInstance();
    const active = await readSession(client);
    if (!active) throw new Error("Continue as a guest or sign in before linking Discord.");
    if (owner && active.user.id !== owner) throw new Error("Your account changed. Start again from Account.");
    await discord.start(client, "link", active.user.id);
  }

  window.Nat1Account = {
    configured, current, client: clientInstance, session, rpc, value, signInWithDiscord, linkDiscord,
    get currentUserId() {
      // An unchecked session is undefined. A signed-out session is null.
      return currentUser === undefined ? undefined : currentUser?.id ?? null;
    },
    async signInAsGuest() {
      return (await session()).user;
    },
    async signOut() {
      const client = await clientInstance();
      const { error } = await client.auth.signOut({ scope: "local" });
      const user = await current();
      if (user && error) throw error;
      return user;
    },
    async playerIdentity(owner) {
      return rpc(await session(owner), "vtt_get_player_identity");
    },
    async saveDisplayName(owner, name) {
      return rpc(await session(owner), "vtt_set_player_name", { p_name: name });
    },
    async hasSharedResources(owner) {
      return accountHasResources(await session(owner));
    },
    async sheetVaultList(owner) {
      return rpc(await session(owner), "vtt_creator_sheet_list");
    },
    async sheetVaultRead(owner, id) {
      return rpc(await session(owner), "vtt_creator_sheet_read", { p_sheet_id: id });
    },
    async sheetVaultSave(owner, character, revision) {
      return rpc(await session(owner), "vtt_creator_sheet_save", {
        p_document: character, p_revision: revision,
      });
    },
    async sheetVaultDelete(owner, id) {
      return rpc(await session(owner), "vtt_creator_sheet_delete", { p_sheet_id: id });
    },
    async sheetSharing(owner, id) {
      return rpc(await session(owner), "vtt_creator_sharing", { p_sheet_id: id });
    },
    async setSheetSharing(owner, id, scope, allowDmAssignment) {
      return rpc(await session(owner), "vtt_set_creator_sharing", {
        p_sheet_id: id, p_scope: scope, p_allow_dm_assignment: allowDmAssignment,
      });
    },
    async shareSheetWithRoom(owner, room, reference, revision, roomRevision) {
      return rpc(await session(owner), "vtt_share_creator_in_room", {
        p_room: room, p_reference: reference, p_sheet_revision: revision, p_character_revision: roomRevision,
      });
    },
    async revokeSheetRoom(owner, id, room) {
      return rpc(await session(owner), "vtt_revoke_creator_room", { p_sheet_id: id, p_room: room });
    },
    watchCharacter,
    async discordNotice() {
      await clientInstance();
      return discordResult;
    },
    watch(listener) {
      listeners.add(listener);
      if (currentUser !== undefined) listener(currentUser, undefined);
      return () => listeners.delete(listener);
    },
  };
})();
