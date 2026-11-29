(() => {
  "use strict";

  const config = window.VTT_SUPABASE;
  const configured = Boolean(config?.url && config.publishableKey?.startsWith("sb_publishable_"));
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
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

  async function open(id, invite) {
    if (!uuid.test(id) || (invite !== null && !uuid.test(invite))) {
      throw new Error("Invalid room link.");
    }
    const { client, user } = await session();
    if (invite) value(await client.rpc("vtt_join_room", { p_room: id, p_invite: invite }));
    const storage = client.storage.from("vtt-media");

    function read() {
      return client.from("vtt_rooms").select("*").eq("id", id).single().then(value);
    }

    const initial = await read();
    return {
      initial,
      read,
      isOwner: initial.owner_id === user.id,
      async invite() {
        const code = value(await client.rpc("vtt_get_invite", { p_room: id }));
        if (!code) throw new Error("Only the DM can share the player invite.");
        return code;
      },
      async change(action, data) {
        return value(await client.rpc("vtt_change", { p_room: id, p_action: action, p_data: data }));
      },
      async upload(file, { map = false } = {}) {
        const extensions = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
        if (map) Object.assign(extensions, { "image/gif": "gif", "video/mp4": "mp4" });
        const extension = extensions[file.type];
        if (!extension || file.size > 10 * 1024 * 1024) {
          const formats = map ? "PNG, JPEG, WebP, GIF, or MP4 map" : "PNG, JPEG, or WebP file";
          throw new Error(`Choose a ${formats} up to 10 MB.`);
        }
        const path = `${id}/${crypto.randomUUID()}.${extension}`;
        value(await storage.upload(path, file, { contentType: file.type }));
        return path;
      },
      async asset(path) {
        return URL.createObjectURL(value(await storage.download(path)));
      },
      watch(onState, onStatus) {
        let reading = false;
        let live = false;
        async function refresh() {
          if (reading) return;
          reading = true;
          try {
            onState(await read());
            onStatus(live ? "Live" : "Polling");
          } catch {
            onStatus("Sync interrupted");
          } finally {
            reading = false;
          }
        }
        client.channel(`vtt-room-${id}`)
          .on("postgres_changes", {
            event: "UPDATE",
            schema: "public",
            table: "vtt_rooms",
            filter: `id=eq.${id}`,
          }, ({ new: state }) => onState(state))
          .subscribe((status) => {
            live = status === "SUBSCRIBED";
            refresh();
          });

        // Recover missed events and keep a board usable when the socket is interrupted.
        window.setInterval(refresh, 10000);
        window.addEventListener("focus", refresh);
      },
    };
  }

  window.VttSync = { configured, create, open };
})();
