// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const sheets = window.Nat1CharacterSheets;
  const margin = 8;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function create(host, onChange, connect, requestInitiative) {
    const windows = new Map();
    let preferences = new Map();
    let storageKey;
    let zIndex = 0;

    function save() {
      if (!storageKey) return;
      try {
        localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(preferences)));
      } catch {
        // Layout still works when local storage is unavailable.
      }
    }

    function bounds(record) {
      const width = Math.max(1, host.clientWidth - margin * 2);
      const height = Math.max(1, host.clientHeight - margin * 2);
      if (record.expanded) return { x: margin, y: margin, width, height };
      const w = clamp(record.width, Math.min(width, 320), width);
      const h = clamp(record.height, Math.min(height, 280), height);
      return { x: clamp(record.x, margin, margin + width - w), y: clamp(record.y, margin, margin + height - h), width: w, height: h };
    }

    function place(item) {
      const { x, y, width, height } = bounds(item.state);
      Object.assign(item.panel.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
    }

    function front(item) {
      item.panel.style.zIndex = String(++zIndex);
    }

    function close(id, forget = false) {
      const item = windows.get(id);
      if (item) {
        item.live.close();
        item.panel.remove();
        windows.delete(id);
        item.state.open = false;
        item.state.minimized = false;
      }
      if (forget) preferences.delete(id);
    }

    function handlePointer(handle, item, resize) {
      let operation;
      handle.addEventListener("pointerdown", event => {
        if (event.button !== 0 || !event.isPrimary || item.state.expanded) return;
        event.preventDefault();
        front(item);
        handle.focus({ preventScroll: true });
        handle.setPointerCapture(event.pointerId);
        const rect = bounds(item.state);
        operation = { rect, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
      });
      function adjust(rect, dx, dy) {
        const change = resize ? {
          width: clamp(rect.width + dx, Math.min(320, rect.width), host.clientWidth - margin - rect.x),
          height: clamp(rect.height + dy, Math.min(280, rect.height), host.clientHeight - margin - rect.y),
        } : { x: rect.x + dx, y: rect.y + dy };
        Object.assign(item.state, bounds({ ...rect, ...change }));
        place(item);
      }
      handle.addEventListener("pointermove", event => {
        if (event.pointerId !== operation?.pointerId) return;
        adjust(operation.rect, event.clientX - operation.x, event.clientY - operation.y);
      });
      handle.addEventListener("lostpointercapture", () => {
        if (operation) save();
        operation = undefined;
      });
      handle.addEventListener("keydown", event => {
        if (item.state.expanded || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        adjust(bounds(item.state), event.key === "ArrowLeft" ? -16 : event.key === "ArrowRight" ? 16 : 0,
          event.key === "ArrowUp" ? -16 : event.key === "ArrowDown" ? 16 : 0);
        save();
      });
    }

    function button(label, title, handler) {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "tile";
      element.textContent = label;
      element.title = title;
      element.addEventListener("click", handler);
      return element;
    }

    function mount(entry, state) {
      const panel = document.createElement("section");
      const bar = document.createElement("header");
      const frame = document.createElement("iframe");
      const status = document.createElement("p");
      const send = (type, data) => frame.contentWindow?.postMessage({
        namespace: sheets.namespace, version: sheets.version, type, characterId: entry.id, data,
      }, location.origin);
      const item = { entry, state, panel, frame, status, send };
      item.live = connect(entry, send);
      panel.className = "vtt-sheet-window";
      panel.dataset.sheetId = entry.id;
      panel.setAttribute("aria-label", entry.name);
      const handle = button(entry.name, "Drag or use the arrow keys to move this window", () => front(item));
      handle.classList.add("vtt-sheet-handle");
      item.handle = handle;
      handlePointer(handle, item, false);
      const minimize = button("Minimize", "Minimize character sheet", () => {
        state.minimized = panel.hidden = true;
        save();
        onChange(entry.id);
      });
      const expand = button(state.expanded ? "Restore size" : "Expand", "Toggle expanded character sheet", () => {
        state.expanded = !state.expanded;
        expand.textContent = state.expanded ? "Restore size" : "Expand";
        resize.hidden = state.expanded;
        place(item);
        save();
      });
      const dismiss = button("Close", "Close character sheet", () => {
        if (item.live.dirty() && !window.confirm("Close this sheet with unsaved edits?")) return;
        close(entry.id);
        save();
        onChange(entry.id);
      });
      bar.append(handle, minimize, expand, dismiss);
      status.textContent = "Loading character sheet…";
      status.setAttribute("role", "status");
      frame.title = `${entry.name} character sheet`;
      frame.loading = "lazy";
      frame.src = sheets.rendererUrl(entry, true, true).href;
      const resize = button("↘", "Resize with a pointer or the arrow keys", () => {});
      resize.setAttribute("aria-label", "Resize character sheet");
      resize.classList.add("vtt-sheet-resize");
      resize.hidden = state.expanded;
      handlePointer(resize, item, true);
      panel.hidden = state.minimized;
      panel.append(bar, status, frame, resize);
      panel.addEventListener("pointerdown", () => front(item));
      panel.addEventListener("focusin", () => { front(item); item.live.focus(); });
      windows.set(entry.id, item);
      host.append(panel);
      front(item);
      place(item);
      return item;
    }

    function open(entry, tokenId) {
      let item = windows.get(entry.id);
      if (!item) {
        const stagger = (windows.size % 8) * 22;
        const width = 560;
        const state = preferences.get(entry.id) ?? { x: (host.clientWidth - width) / 2 + stagger, y: 56 + stagger,
          width, height: 560, expanded: false };
        preferences.set(entry.id, state);
        state.open = true;
        state.minimized = false;
        item = mount(entry, state);
      }
      if (item.state.tokenId !== tokenId) {
        item.state.tokenId = tokenId;
        if (!item.rolling) item.send("initiative-roll-status", {});
      }
      item.state.minimized = item.panel.hidden = false;
      front(item);
      item.live.focus();
      item.handle.focus({ preventScroll: true });
      save();
      onChange();
    }

    function openRoom(roomId, userId) {
      storageKey = `nat1-vtt-sheets:${roomId}:${userId}`;
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey));
        for (const [id, state] of Object.entries(saved ?? {}).slice(0, 64)) {
          if (![state?.x, state?.y, state?.width, state?.height].every(Number.isFinite)) continue;
          preferences.set(id, { x: state.x, y: state.y, width: state.width, height: state.height,
            open: state.open === true, minimized: state.minimized === true, expanded: state.expanded === true,
            tokenId: typeof state.tokenId === "string" ? state.tokenId : null });
        }
      } catch {
        // Ignore stale or malformed layout data.
      }
    }

    function setAllowed(entries) {
      for (const id of preferences.keys()) if (!entries.has(id)) close(id, true);
      for (const [id, state] of preferences) if (state.open && !windows.has(id)) mount(entries.get(id), state);
      for (const item of windows.values()) {
        item.panel.hidden = item.state.minimized;
        item.live.resume();
      }
      save();
    }

    async function roll(item, choice) {
      if (item.rolling || item.panel.hidden) return;
      item.rolling = true;
      let result;
      try {
        result = await requestInitiative(item.entry.id, item.state.tokenId, choice, item.live.initiativeRevision);
      } catch (error) {
        result = { message: error.message || "Could not roll initiative." };
      } finally {
        item.rolling = false;
      }
      if (windows.get(item.entry.id) === item) item.send("initiative-roll-status", result);
    }

    window.addEventListener("message", event => {
      const message = event.data;
      if (event.origin !== location.origin || !message || typeof message !== "object" || Array.isArray(message) ||
        message.namespace !== sheets.namespace || message.version !== sheets.version || typeof message.characterId !== "string") return;
      const item = windows.get(message.characterId);
      if (!item || event.source !== item.frame.contentWindow) return;
      if (["ready", "load-error", "character-retry", "character-discard", "initiative-roll-request"].includes(message.type) &&
        Object.keys(message).length === 4) {
        if (message.type === "ready") { item.status.hidden = true; item.live.ready(); }
        if (message.type === "load-error") { item.status.hidden = false; item.status.textContent = "Character sheet unavailable."; }
        if (message.type === "character-retry") item.live.retry();
        if (message.type === "character-discard") item.live.discard();
        if (message.type === "initiative-roll-request") roll(item);
      } else if (Object.keys(message).length === 5 && Object.hasOwn(message, "data")) {
        if (message.type === "character-update") item.live.edit(message.data);
        if (message.type === "character-sync" && ["check", "import", "export"].includes(message.data)) item.live.synchronize(message.data);
        if (message.type === "initiative-roll-request" && typeof message.data === "string" && message.data.length <= 36) roll(item, message.data);
      }
    });
    window.addEventListener("blur", () => requestAnimationFrame(() => {
      for (const item of windows.values()) if (document.activeElement === item.frame && !item.panel.hidden) {
        front(item);
        item.live.focus();
      }
    }));
    new ResizeObserver(() => { for (const item of windows.values()) place(item); }).observe(host);

    return { openRoom, open, setAllowed,
      suspend() { for (const item of windows.values()) { item.panel.hidden = true; item.live.suspend(); } },
      closeRoom() {
        save();
        for (const item of windows.values()) item.live.close();
        windows.clear();
        host.replaceChildren();
        preferences = new Map();
        storageKey = undefined;
        zIndex = 0;
      },
      state(id) { return windows.has(id) ? (windows.get(id).state.minimized ? "Minimized" : "Open") : "Closed"; },
    };
  }

  window.VttSheetWindows = { create };
})();
