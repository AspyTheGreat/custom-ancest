// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const config = window.VTT_SUPABASE;
  const configured = Boolean(config?.url && config.publishableKey?.startsWith("sb_publishable_"));
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const pollInterval = 10000;
  const liveChatCheckInterval = 30000;
  const discord = window.VttDiscord;
  const authListeners = new Set();
  const broadcastChannelRemovals = new Map();
  let connection;
  let signingInGuest;
  let currentUser;
  let authVersion = 0;
  let roomSequence = 0;
  let discordResult;

  function value(result) {
    if (result.error) throw result.error;
    return result.data;
  }

  async function connect() {
    if (!configured) throw new Error("Shared rooms need Supabase setup.");
    if (!window.supabase?.createClient) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
        script.onload = resolve;
        script.onerror = () => {
          script.remove();
          reject(new Error("Could not load the shared room client."));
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
    client.auth.onAuthStateChange((event, session) => {
      authVersion++;
      publishUser(session?.user ?? null);
    });
    return client;
  }

  function clientInstance() {
    connection ??= connect().catch((error) => {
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
    window.setTimeout(() => {
      for (const listener of authListeners) listener(user, previous);
    }, 0);
  }

  async function readSession(client) {
    const version = authVersion;
    const { session } = value(await client.auth.getSession());
    if (version === authVersion) publishUser(session?.user ?? null);
    return session;
  }

  async function session(expectedId, openingRoom = false) {
    const client = await clientInstance();
    let active = await readSession(client);
    if (expectedId && active?.user.id !== expectedId) throw new Error("Your account changed. Try again with the current account.");
    if (!active) {
      if (openingRoom && discordResult?.ok === false) {
        throw new Error("Sign in from Account, or reopen the original player invite to join as a guest.");
      }
      signingInGuest ??= readSession(client).then(async restored => {
        if (restored) return restored;
        const { session } = value(await client.auth.signInAnonymously());
        return session;
      }).finally(() => { signingInGuest = null; });
      active = await signingInGuest;
    }
    return { client, user: active.user, accessToken: active.access_token };
  }

  const auth = {
    client: clientInstance,
    async current() {
      return (await readSession(await clientInstance()))?.user ?? null;
    },
    async playerIdentity(owner) {
      return authenticatedRpc(await session(owner), "vtt_get_player_identity");
    },
    async saveDisplayName(owner, name) {
      return authenticatedRpc(await session(owner), "vtt_set_player_name", { p_name: name });
    },
    async hasSharedResources(owner) {
      return accountHasResources(await session(owner));
    },
    async discordNotice() {
      await clientInstance();
      return discordResult;
    },
    watch(listener) {
      authListeners.add(listener);
      if (currentUser !== undefined) listener(currentUser, undefined);
    },
  };

  function roomLink(id, invite) {
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    if (id) url.searchParams.set("room", id);
    if (invite) url.hash = new URLSearchParams({ invite }).toString();
    return url.href;
  }

  function validRoomLink(id, invite = null) {
    return uuid.test(id) && (invite === null || uuid.test(invite));
  }

  async function create(owner) {
    const active = await session(owner);
    const id = await authenticatedRpc(active, "vtt_create_room");
    if ((await readSession(active.client))?.user.id !== active.user.id) {
      throw new Error("Your account changed. Check My rooms before creating another room.");
    }
    return id;
  }

  async function listOwnedRooms(owner) {
    const { client, user, accessToken } = await session(owner);
    return value(await client.from("vtt_rooms").select("id, map, last_activity_at")
      .eq("owner_id", user.id)
      .order("last_activity_at", { ascending: false, nullsFirst: false })
      .order("id")
      .setHeader("Authorization", `Bearer ${accessToken}`));
  }

  async function authenticatedRpc({ client, accessToken }, name, args) {
    // Keep each write bound to the account that initiated it if another tab signs in.
    return value(await client.rpc(name, args).setHeader("Authorization", `Bearer ${accessToken}`));
  }

  async function accountHasResources(active) {
    const { rooms, maps, storage } = await authenticatedRpc(active, "vtt_management");
    return Boolean(rooms.length || maps.length || storage.files);
  }

  async function removeMedia(paths, owner) {
    if (!paths.length) return { removed: 0, failed: [], unconfirmed: [] };
    const client = await clientInstance();
    const storage = client.storage.from("vtt-media");
    const acknowledged = new Set();
    let issue;
    for (let i = 0; i < paths.length; i += 100) {
      const batch = paths.slice(i, i + 100);
      try {
        await session(owner);
        for (const file of value(await storage.remove(batch)) ?? []) {
          acknowledged.add(file.name);
        }
      } catch (error) {
        issue ??= error.message || "Supabase Storage could not confirm removal.";
      }
    }
    let failed;
    let unconfirmed = [];
    try {
      const pending = new Set(await authenticatedRpc(await session(owner), "vtt_pending_media"));
      failed = paths.filter(path => pending.has(path));
      unconfirmed = paths.filter(path => !acknowledged.has(path) && !pending.has(path));
    } catch (error) {
      failed = paths.filter(path => !acknowledged.has(path));
      issue ??= error.message || "Could not check pending removals.";
    }
    return { removed: paths.length - failed.length - unconfirmed.length, failed, unconfirmed, issue };
  }

  async function changeMedia(owner, name, args) {
    const active = await session(owner);
    const result = await authenticatedRpc(active, name, args);
    return { ...result, media: await removeMedia(result.paths, active.user.id) };
  }

  const management = {
    async summary(owner) {
      const active = await session(owner);
      return { ...await authenticatedRpc(active, "vtt_management"), accountId: active.user.id };
    },
    deleteRoom: (id, withMedia, owner) => changeMedia(owner,
      withMedia ? "vtt_delete_room_with_media" : "vtt_delete_room", { p_room: id },
    ),
    deleteRooms: async owner => authenticatedRpc(await session(owner), "vtt_delete_owned_rooms"),
    deleteMaps: (paths, includeActive, owner) => changeMedia(owner, "vtt_delete_saved_maps", {
      p_paths: paths, p_include_active: includeActive,
    }),
    cleanMedia: (mode, owner) => changeMedia(owner, "vtt_prepare_media_cleanup", { p_mode: mode }),
    async retryMedia(owner) {
      const active = await session(owner);
      return removeMedia(await authenticatedRpc(active, "vtt_pending_media"), active.user.id);
    },
  };

  async function open(id, invite, expectedId) {
    if (!validRoomLink(id, invite)) {
      throw new Error("Invalid room link.");
    }
    const active = await session(expectedId, true);
    const { client, user } = active;
    if (invite) await authenticatedRpc(active, "vtt_join_room", { p_room: id, p_invite: invite });
    const storage = client.storage.from("vtt-media");
    const pendingDownloads = new Map();
    const signedUrls = new Map();
    const subscriptions = [];
    const sheetSubscriptions = new Set();
    const channelSuffix = `${id}-${++roomSequence}`;
    let closed = false;
    let visibilityState;
    let visibilityRead;
    const broadcastListeners = new Map();
    let sendBroadcast;

    function close() {
      if (closed) return;
      closed = true;
      pendingDownloads.clear();
      signedUrls.clear();
      visibilityState = undefined;
      broadcastListeners.clear();
      for (const stop of sheetSubscriptions) stop();
      for (const stop of subscriptions) stop();
      subscriptions.length = 0;
    }

    async function roomRpc(name, args) {
      const scoped = await session(user.id);
      if (closed) throw new Error("Open the room again before making changes.");
      return authenticatedRpc(scoped, name, { p_room: id, ...args });
    }

    function downloadAsset(path) {
      if (!pendingDownloads.has(path)) {
        const request = Promise.resolve(storage.download(path)).then(value)
          .finally(() => pendingDownloads.delete(path));
        pendingDownloads.set(path, request);
      }
      return pendingDownloads.get(path);
    }

    function requireOpenRoom() {
      if (closed || (currentUser !== undefined && currentUser?.id !== user.id)) {
        throw new Error("Open the room again to continue.");
      }
    }

    async function signedAsset(path) {
      requireOpenRoom();
      const now = Date.now();
      let entry = signedUrls.get(path);
      if (!entry || entry.expiresAt <= now) {
        const expiresIn = /\.(mp4|webm)$/i.test(path) ? 4 * 60 * 60 : 60 * 60;
        entry = {
          expiresAt: now + (expiresIn - 60) * 1000,
          request: storage.createSignedUrl(path, expiresIn).then(value).then(result => result.signedUrl),
        };
        signedUrls.set(path, entry);
      }
      try {
        const url = await entry.request;
        requireOpenRoom();
        return url;
      } catch (error) {
        if (signedUrls.get(path) === entry) signedUrls.delete(path);
        throw error;
      }
    }

    function readRoom(fields) {
      return client.from("vtt_rooms").select(fields).eq("id", id).maybeSingle().then(value);
    }

    function readChat() {
      return client.from("vtt_chat_messages").select("id, display_name, body, roll")
        .eq("room_id", id).order("id", { ascending: false }).limit(50).then(value);
    }

    const initial = await readRoom("*");
    if (!initial) throw new Error("This shared room is no longer available.");
    const isOwner = initial.owner_id === user.id;
    const boardFields = ["geometry_version", "map", "attachments", "grid", "tokens", "visibility_revision", "collision_revision",
      "character_revision", "initiative", "chat_cleared_through"]
      .filter(field => Object.hasOwn(initial, field));
    let latestRevision = Number(initial.revision);

    function observeState(state) {
      latestRevision = Math.max(latestRevision, Number(state.revision));
      return state;
    }

    async function read() {
      const state = await readRoom("*");
      if (!state) throw new Error("This shared room is no longer available.");
      return observeState(state);
    }

    function rememberVisibility(state) {
      requireOpenRoom();
      if (state && (!visibilityState || Number(state.revision) >= Number(visibilityState.revision))) {
        visibilityState = state;
      }
      return visibilityState;
    }

    async function readVisibility(revision) {
      requireOpenRoom();
      if (visibilityState && Number(visibilityState.revision) >= revision) return visibilityState;
      if (!visibilityRead) {
        visibilityRead = client.from("vtt_visibility")
          .select("room_id, revision, settings, fog, barriers, regions, can_undo_fog, can_undo_barriers, can_undo_regions")
          .eq("room_id", id).maybeSingle().then(value).then(rememberVisibility)
          .finally(() => { visibilityRead = undefined; });
      }
      const state = await visibilityRead;
      if (!state || Number(state.revision) < revision) throw new Error("Waiting for the current visibility settings.");
      return state;
    }

    function watchBroadcast(event, receive, status) {
      broadcastListeners.set(event, { receive, status });
      sendBroadcast ??= startBroadcast();
      return payload => sendBroadcast(event, payload);
    }

    function startBroadcast() {
      const topic = `vtt-measurements:${initial.id}`;
      const unavailable = "Measurement sharing is unavailable. Check Realtime and the latest VTT setup.";
      const reportMeasurement = message => broadcastListeners.get("measurement")?.status?.(message);
      let channel;
      let subscribed = false;
      let sendAttempt = 0;
      let lastReportedAttempt = 0;

      subscriptions.push(() => {
        subscribed = false;
        if (!channel) return;
        const removing = client.removeChannel(channel).catch(() => {}).finally(() => {
          if (broadcastChannelRemovals.get(topic) === removing) broadcastChannelRemovals.delete(topic);
        });
        broadcastChannelRemovals.set(topic, removing);
      });

      async function subscribe() {
        try {
          // Realtime reuses channels with the same topic, including across account changes.
          await broadcastChannelRemovals.get(topic);
          if (closed) return;
          await client.realtime.setAuth();
          if (closed) return;
          channel = client.channel(topic, { config: { private: true, broadcast: { ack: true } } });
          for (const event of ["measurement", "token-movement"]) {
            channel.on("broadcast", { event }, ({ payload }) => {
              if (subscribed && !closed) broadcastListeners.get(event)?.receive(payload);
            });
          }
          channel.subscribe(status => {
            if (closed) return;
            subscribed = status === "SUBSCRIBED";
            lastReportedAttempt = sendAttempt;
            reportMeasurement(subscribed ? "" : unavailable);
          });
        } catch {
          if (!closed) reportMeasurement(unavailable);
        }
      }

      reportMeasurement("Connecting measurement sharing…");
      subscribe();

      return (event, payload) => {
        if (closed || !subscribed) return false;
        if (!client.realtime.isConnected()) {
          if (event === "measurement") reportMeasurement(unavailable);
          return false;
        }
        const message = { type: "broadcast", event, payload };
        if (event !== "measurement") {
          channel.send(message).catch(() => {});
          return true;
        }
        const attempt = ++sendAttempt;
        function report(result) {
          if (closed || !subscribed || attempt <= lastReportedAttempt) return;
          lastReportedAttempt = attempt;
          reportMeasurement(result === "ok" ? "" : "Could not share the measurement. Check the Realtime connection.");
        }
        channel.send(message).then(report, () => report("error"));
        return true;
      };
    }

    return {
      initial,
      read,
      close,
      isOwner,
      userId: user.id,
      async readSheets() {
        const result = await roomRpc("vtt_read_room_sheets");
        requireOpenRoom();
        return result;
      },
      readCharacter: reference => roomRpc("vtt_read_live_character", { p_reference: reference }),
      saveCharacter: (reference, revision, document) => roomRpc("vtt_save_live_character", {
        p_reference: reference, p_revision: revision, p_document: document,
      }),
      watchCharacter(sheetId, receive, reconnect) {
        requireOpenRoom();
        let active = true;
        const channel = client.channel(`vtt-character-${channelSuffix}-${crypto.randomUUID()}`)
          .on("postgres_changes", { event: "UPDATE", schema: "public", table: "character_sheets", filter: `id=eq.${sheetId}` },
            ({ new: record }) => { if (active && !closed) receive(record); })
          .subscribe(status => { if (active && !closed && status === "SUBSCRIBED") reconnect(); });
        const stop = () => {
          if (!active) return;
          active = false;
          sheetSubscriptions.delete(stop);
          client.removeChannel(channel);
        };
        sheetSubscriptions.add(stop);
        return stop;
      },
      async syncCharacter(action, reference, confirmation) {
        const scoped = await session(user.id);
        requireOpenRoom();
        const res = await fetch("/.netlify/functions/characterSync", {
          method: "POST", credentials: "same-origin", redirect: "error",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${scoped.accessToken}` },
          body: JSON.stringify({ action, reference, roomId: id, confirmation }),
        });
        requireOpenRoom();
        const data = await res.json().catch(() => null);
        if (res.status === 409 && data?.repositoryHash) return data;
        if (!res.ok || !data) throw new Error(data?.message ?? "GitHub synchronization is unavailable on this site.");
        return data;
      },
      visibility: {
        read: readVisibility,
        async change(action, data, { geometryVersion, visibilityRevision }) {
          const result = await roomRpc("vtt_change_visibility", {
            p_action: action, p_data: data, p_geometry_version: geometryVersion, p_visibility_revision: visibilityRevision,
          });
          rememberVisibility(result.visibility);
          observeState(result.room);
          return result;
        },
        async roster() {
          const members = await roomRpc("vtt_member_roster");
          requireOpenRoom();
          return members;
        },
      },
      exploration: {
        async read(ids) {
          requireOpenRoom();
          const rows = value(await client.from("vtt_token_exploration").select("token_id, revision, memory_epoch, explored")
            .eq("room_id", id).in("token_id", ids));
          requireOpenRoom();
          return rows;
        },
        async clear(tokenId = null) {
          const result = await roomRpc("vtt_clear_exploration", { p_token: tokenId });
          requireOpenRoom();
          observeState(result.room);
          return result;
        },
      },
      watchMeasurements: (receive, status) => watchBroadcast("measurement", receive, status),
      watchTokenMovement: receive => watchBroadcast("token-movement", receive),
      async mapPlacementLimit() {
        const scoped = await session(user.id);
        requireOpenRoom();
        return authenticatedRpc(scoped, "vtt_map_placement_limit");
      },
      mapLibrary: {
        async list() {
          requireOpenRoom();
          const maps = value(await client.from("vtt_maps").select("path, name, width, height")
            .order("created_at", { ascending: false }).order("path"));
          requireOpenRoom();
          return maps;
        },
        preview: entry => signedAsset(entry.path),
      },
      chat: {
        async post(request, message) {
          return roomRpc("vtt_post_chat", { p_request: request, p_body: message });
        },
        watch(onMessages, onStatus) {
          let reading = false;
          let loaded = false;
          let live = false;
          let poll;
          async function refresh(animate = false) {
            if (reading || closed || document.hidden) return;
            window.clearTimeout(poll);
            reading = true;
            let succeeded = false;
            try {
              const messages = await readChat();
              if (closed) return;
              onMessages(messages, animate && loaded);
              loaded = true;
              onStatus(null);
              succeeded = true;
            } catch (error) {
              if (!closed) onStatus(error);
            } finally {
              reading = false;
              if (!closed && !document.hidden) {
                poll = window.setTimeout(() => refresh(true), live && succeeded ? liveChatCheckInterval : pollInterval);
              }
            }
          }
          const channel = client.channel(`vtt-chat-${channelSuffix}`)
            .on("postgres_changes", {
              event: "INSERT",
              schema: "public",
              table: "vtt_chat_messages",
              filter: `room_id=eq.${id}`,
            }, ({ new: message }) => {
              if (!closed) onMessages([message], true);
            })
            .subscribe((status) => {
              live = status === "SUBSCRIBED";
              refresh();
            });

          refresh();
          const wake = () => refresh();
          window.addEventListener("focus", wake);
          document.addEventListener("visibilitychange", wake);
          subscriptions.push(() => {
            window.clearTimeout(poll);
            window.removeEventListener("focus", wake);
            document.removeEventListener("visibilitychange", wake);
            client.removeChannel(channel);
          });
        },
      },
      async clearChat() {
        return observeState(await roomRpc("vtt_clear_chat"));
      },
      async invite() {
        const code = await roomRpc("vtt_get_invite");
        if (!code) throw new Error("Only the DM can share the player invite.");
        return code;
      },
      async change(action, data) {
        return observeState(await roomRpc("vtt_change", { p_action: action, p_data: data }));
      },
      async upload(file, { map = false } = {}) {
        requireOpenRoom();
        const extensions = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
        if (map) Object.assign(extensions, { "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm" });
        const extension = extensions[file.type];
        if (!extension) {
          const formats = map ? "PNG, JPEG, WebP, GIF, MP4, or WebM map" : "PNG, JPEG, or WebP file";
          throw new Error(`Choose a ${formats}.`);
        }
        const video = file.type.startsWith("video/");
        const maxBytes = video ? 50_000_000 : 10 * 1024 * 1024;
        if (file.size > maxBytes) {
          const size = (file.size / 1_000_000).toFixed(1);
          throw new Error(`This file is ${size} MB. Shared ${video ? "video maps are limited to 50" : "images are limited to 10"} MB.`);
        }
        const path = `${id}/${crypto.randomUUID()}.${extension}`;
        const { error } = await storage.upload(path, file, { contentType: file.type });
        if (error) {
          if (video && (/mime|content.?type/i.test(error.message) || error.code === "InvalidMimeType")) {
            throw new Error(`Supabase rejected ${extension.toUpperCase()} uploads for this bucket. Run the latest VTT/supabase.sql in Supabase.`);
          }
          if (video && (/too large|exceed|size limit/i.test(error.message) || Number(error.statusCode) === 413)) {
            throw new Error("Supabase rejected this video as too large. Run the latest VTT/supabase.sql and check the global file size limit in Storage Settings.");
          }
          throw error;
        }
        requireOpenRoom();
        return path;
      },
      async asset(path, contentType) {
        requireOpenRoom();
        const blob = await downloadAsset(path);
        requireOpenRoom();
        const media = contentType && blob.type !== contentType ? new Blob([blob], { type: contentType }) : blob;
        return URL.createObjectURL(media);
      },
      videoUrl: signedAsset,
      watch(onState, onStatus, onUnavailable, onRefresh = () => {}, onRosterChange = () => {}) {
        let reading = false;
        let live = false;
        let roomStatus;

        function report(status) {
          if (status === roomStatus) return;
          roomStatus = status;
          onStatus(status);
        }

        async function refresh() {
          if (reading || closed || document.hidden) return;
          reading = true;
          try {
            // Check the revision and access without downloading the map and tokens on each poll.
            let state = await readRoom("revision");
            if (closed) return;
            if (state && Number(state.revision) > latestRevision) {
              state = await readRoom("*");
              if (closed) return;
              if (state && Number(state.revision) > latestRevision) onState(observeState(state));
            }
            if (!state) {
              close();
              onUnavailable();
              return;
            }
            onRefresh();
            report(live ? "Live" : "Polling");
          } catch {
            if (!closed) report("Sync interrupted");
          } finally {
            reading = false;
          }
        }
        const channel = client.channel(`vtt-room-${channelSuffix}`)
          .on("postgres_changes", {
            event: "UPDATE",
            schema: "public",
            table: "vtt_rooms",
            filter: `id=eq.${id}`,
          }, ({ new: state }) => {
            if (closed || !(Number(state?.revision) > latestRevision)) return;
            if (boardFields.every(field => Object.hasOwn(state, field))) onState(observeState(state));
            else refresh();
          });
        if (isOwner) {
          for (const event of ["INSERT", "UPDATE"]) {
            channel.on("postgres_changes", {
              event, schema: "public", table: "vtt_player_names",
            }, () => { if (!closed) onRosterChange(); });
          }
        }
        channel.subscribe((status) => {
          if (!closed && !live && status === "SUBSCRIBED" && isOwner) onRosterChange();
          live = status === "SUBSCRIBED";
          refresh();
        });

        // Recover missed events and keep a board usable when the socket is interrupted.
        const poll = window.setInterval(refresh, pollInterval);
        const focus = () => {
          if (!closed && isOwner) onRosterChange();
          refresh();
        };
        window.addEventListener("focus", focus);
        document.addEventListener("visibilitychange", refresh);
        subscriptions.push(() => {
          window.clearInterval(poll);
          window.removeEventListener("focus", focus);
          document.removeEventListener("visibilitychange", refresh);
          client.removeChannel(channel);
        });
      },
    };
  }

  window.VttSync = { configured, auth, create, listOwnedRooms, management, open, roomLink, validRoomLink };
})();
