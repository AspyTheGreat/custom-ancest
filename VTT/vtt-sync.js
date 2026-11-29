(() => {
  "use strict";

  const config = window.VTT_SUPABASE;
  const configured = Boolean(config?.url && config.publishableKey?.startsWith("sb_publishable_"));
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const pollInterval = 10000;
  const liveChatCheckInterval = 30000;
  let connection;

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
      auth: { detectSessionInUrl: false },
    });
    const { session } = value(await client.auth.getSession());
    const user = session?.user || value(await client.auth.signInAnonymously()).user;
    return { client, user };
  }

  function session() {
    connection ??= connect().catch((error) => {
      connection = null;
      throw error;
    });
    return connection;
  }

  async function create() {
    const { client } = await session();
    return value(await client.rpc("vtt_create_room"));
  }

  async function callManagement(name, args) {
    const { client } = await session();
    return value(await client.rpc(name, args));
  }

  async function removeMedia(paths) {
    if (!paths.length) return { removed: 0, failed: [], unconfirmed: [] };
    const { client } = await session();
    const storage = client.storage.from("vtt-media");
    const acknowledged = new Set();
    let issue;
    for (let i = 0; i < paths.length; i += 100) {
      const batch = paths.slice(i, i + 100);
      try {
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
      const pending = new Set(await callManagement("vtt_pending_media"));
      failed = paths.filter(path => pending.has(path));
      unconfirmed = paths.filter(path => !acknowledged.has(path) && !pending.has(path));
    } catch (error) {
      failed = paths.filter(path => !acknowledged.has(path));
      issue ??= error.message || "Could not check pending removals.";
    }
    return { removed: paths.length - failed.length - unconfirmed.length, failed, unconfirmed, issue };
  }

  async function cleanAfter(request) {
    const result = await request;
    return { ...result, media: await removeMedia(result.paths) };
  }

  const management = {
    summary: () => callManagement("vtt_management"),
    deleteRoom: (id, withMedia) => cleanAfter(callManagement(
      withMedia ? "vtt_delete_room_with_media" : "vtt_delete_room", { p_room: id },
    )),
    deleteRooms: () => callManagement("vtt_delete_owned_rooms"),
    deleteMaps: (paths, includeActive = false) => cleanAfter(callManagement("vtt_delete_saved_maps", {
      p_paths: paths, p_include_active: includeActive,
    })),
    cleanMedia: mode => cleanAfter(callManagement("vtt_prepare_media_cleanup", { p_mode: mode })),
    retryMedia: async () => removeMedia(await callManagement("vtt_pending_media")),
  };

  async function open(id, invite) {
    if (!uuid.test(id) || (invite !== null && !uuid.test(invite))) {
      throw new Error("Invalid room link.");
    }
    const { client, user } = await session();
    if (invite) value(await client.rpc("vtt_join_room", { p_room: id, p_invite: invite }));
    const storage = client.storage.from("vtt-media");
    const pendingDownloads = new Map();
    const subscriptions = [];
    let closed = false;

    function close() {
      if (closed) return;
      closed = true;
      for (const stop of subscriptions) stop();
      subscriptions.length = 0;
    }

    function downloadAsset(path) {
      if (!pendingDownloads.has(path)) {
        const request = Promise.resolve(storage.download(path)).then(value)
          .finally(() => pendingDownloads.delete(path));
        pendingDownloads.set(path, request);
      }
      return pendingDownloads.get(path);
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

    return {
      initial,
      read,
      close,
      isOwner: initial.owner_id === user.id,
      mapLibrary: {
        async list() {
          return value(await client.from("vtt_maps").select("path, name, width, height")
            .order("created_at", { ascending: false }).order("path"));
        },
        async preview(entry) {
          return value(await storage.createSignedUrl(entry.path, 3600)).signedUrl;
        },
      },
      chat: {
        async post(request, name, message) {
          return value(await client.rpc("vtt_post_chat", {
            p_room: id, p_request: request, p_name: name, p_body: message,
          }));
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
          const channel = client.channel(`vtt-chat-${id}`)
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
        return observeState(value(await client.rpc("vtt_clear_chat", { p_room: id })));
      },
      async invite() {
        const code = value(await client.rpc("vtt_get_invite", { p_room: id }));
        if (!code) throw new Error("Only the DM can share the player invite.");
        return code;
      },
      async change(action, data) {
        return observeState(value(await client.rpc("vtt_change", { p_room: id, p_action: action, p_data: data })));
      },
      async upload(file, { map = false } = {}) {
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
        return path;
      },
      async asset(path, contentType) {
        const blob = await downloadAsset(path);
        const media = contentType && blob.type !== contentType ? new Blob([blob], { type: contentType }) : blob;
        return URL.createObjectURL(media);
      },
      async videoUrl(path) {
        return value(await storage.createSignedUrl(path, 4 * 60 * 60)).signedUrl;
      },
      watch(onState, onStatus, onUnavailable) {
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
            report(live ? "Live" : "Polling");
          } catch {
            if (!closed) report("Sync interrupted");
          } finally {
            reading = false;
          }
        }
        const channel = client.channel(`vtt-room-${id}`)
          .on("postgres_changes", {
            event: "UPDATE",
            schema: "public",
            table: "vtt_rooms",
            filter: `id=eq.${id}`,
          }, ({ new: state }) => {
            if (!closed && Number(state.revision) > latestRevision) onState(observeState(state));
          })
          .subscribe((status) => {
            live = status === "SUBSCRIBED";
            refresh();
          });

        // Recover missed events and keep a board usable when the socket is interrupted.
        const poll = window.setInterval(refresh, pollInterval);
        window.addEventListener("focus", refresh);
        document.addEventListener("visibilitychange", refresh);
        subscriptions.push(() => {
          window.clearInterval(poll);
          window.removeEventListener("focus", refresh);
          document.removeEventListener("visibilitychange", refresh);
          client.removeChannel(channel);
        });
      },
    };
  }

  window.VttSync = { configured, create, management, open };
})();
