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
    let suspended = false;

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
      const z = String(++zIndex);
      item.panel.style.zIndex = z;
      if (item.chip) item.chip.style.zIndex = z;
    }

    function close(id, forget = false) {
      const item = windows.get(id);
      if (item) {
        item.live.close();
        item.panel.remove();
        item.chip?.remove();
        windows.delete(id);
        item.state.open = false;
        item.state.minimized = false;
      }
      if (forget) preferences.delete(id);
    }

    function characterName(item) {
      try {
        const value = item.frame.contentDocument?.querySelector('[data-path="name"]')?.value?.trim();
        if (value) return value;
      } catch {
        // Same-origin access can be unavailable before the frame loads.
      }
      return item.entry.name || "Character";
    }

    function updateChip(item) {
      const name = characterName(item);
      item.chip.textContent = name;
      item.chip.setAttribute("aria-label", `Restore ${name} character sheet`);
    }

    function placeChip(item) {
      const chip = item.chip;
      const width = chip.offsetWidth;
      const height = chip.offsetHeight;
      const maxX = Math.max(margin, host.clientWidth - margin - width);
      const maxY = Math.max(margin, host.clientHeight - margin - height);
      if (!Number.isFinite(item.state.chipX)) item.state.chipX = Number.isFinite(item.state.x) ? item.state.x : margin;
      if (!Number.isFinite(item.state.chipY)) item.state.chipY = Number.isFinite(item.state.y) ? item.state.y : margin;
      item.state.chipX = clamp(item.state.chipX, margin, maxX);
      item.state.chipY = clamp(item.state.chipY, margin, maxY);
      chip.style.left = `${item.state.chipX}px`;
      chip.style.top = `${item.state.chipY}px`;
    }

    function syncItemVisibility(item) {
      const showPanel = !suspended && !item.state.minimized;
      item.panel.hidden = !showPanel;
      const showChip = !suspended && item.state.minimized;
      item.chip.hidden = !showChip;
      if (showChip) {
        updateChip(item);
        placeChip(item);
      }
    }

    function setMinimized(item, minimized) {
      item.state.minimized = minimized;
      syncItemVisibility(item);
      front(item);
    }

    function show(item) {
      item.state.minimized = false;
      syncItemVisibility(item);
      front(item);
      item.live.focus();
      item.handle.focus({ preventScroll: true });
      save();
      onChange();
    }

    function bindChip(item) {
      const chip = item.chip;
      let operation;
      let moved = false;
      chip.addEventListener("pointerdown", event => {
        if (event.button !== 0 || !event.isPrimary || suspended || !item.state.minimized) return;
        moved = false;
        event.preventDefault();
        front(item);
        chip.focus({ preventScroll: true });
        chip.setPointerCapture(event.pointerId);
        placeChip(item);
        operation = { pointerId: event.pointerId, x: event.clientX, y: event.clientY,
          left: item.state.chipX, top: item.state.chipY };
      });
      chip.addEventListener("pointermove", event => {
        if (event.pointerId !== operation?.pointerId) return;
        const dx = event.clientX - operation.x;
        const dy = event.clientY - operation.y;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
        if (!moved) return;
        item.state.chipX = operation.left + dx;
        item.state.chipY = operation.top + dy;
        placeChip(item);
      });
      chip.addEventListener("lostpointercapture", () => {
        if (operation) save();
        operation = undefined;
      });
      chip.addEventListener("click", event => {
        if (moved) {
          moved = false;
          event.preventDefault();
          return;
        }
        show(item);
      });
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
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "vtt-sheet-chip";
      chip.title = "Drag to move; click to restore the character sheet";
      chip.hidden = true;
      const item = { entry, state, panel, frame, status, send, chip };
      item.live = connect(entry, send);
      panel.className = "vtt-sheet-window";
      panel.dataset.sheetId = entry.id;
      panel.setAttribute("aria-label", entry.name);
      const handle = button(entry.name, "Drag or double-click to minimize this window; use the arrow keys to move", () => front(item));
      handle.classList.add("vtt-sheet-handle");
      item.handle = handle;
      handlePointer(handle, item, false);
      handle.addEventListener("dblclick", event => {
        if (event.target !== handle) return;
        event.preventDefault();
        setMinimized(item, true);
        save();
        onChange(entry.id);
      });
      const minimize = button("Minimize", "Minimize character sheet", () => {
        setMinimized(item, true);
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
      panel.append(bar, status, frame, resize);
      panel.addEventListener("pointerdown", () => front(item));
      panel.addEventListener("focusin", () => { front(item); item.live.focus(); });
      bindChip(item);
      chip.addEventListener("focusin", () => front(item));
      windows.set(entry.id, item);
      host.append(chip, panel);
      front(item);
      place(item);
      syncItemVisibility(item);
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
      show(item);
    }

    function openRoom(roomId, userId) {
      suspended = false;
      storageKey = `nat1-vtt-sheets:${roomId}:${userId}`;
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey));
        for (const [id, state] of Object.entries(saved ?? {}).slice(0, 64)) {
          if (![state?.x, state?.y, state?.width, state?.height].every(Number.isFinite)) continue;
          preferences.set(id, { x: state.x, y: state.y, width: state.width, height: state.height,
            open: state.open === true, minimized: state.minimized === true, expanded: state.expanded === true,
            chipX: Number.isFinite(state.chipX) ? state.chipX : undefined,
            chipY: Number.isFinite(state.chipY) ? state.chipY : undefined,
            tokenId: typeof state.tokenId === "string" ? state.tokenId : null });
        }
      } catch {
        // Ignore stale or malformed layout data.
      }
    }

    function setAllowed(entries) {
      suspended = false;
      for (const id of preferences.keys()) if (!entries.has(id)) close(id, true);
      for (const [id, state] of preferences) if (state.open && !windows.has(id)) mount(entries.get(id), state);
      for (const item of windows.values()) {
        syncItemVisibility(item);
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
        if (message.type === "ready") { item.status.hidden = true; item.live.ready(); if (item.state.minimized) updateChip(item); }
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
    new ResizeObserver(() => {
      for (const item of windows.values()) {
        place(item);
        if (item.state.minimized) placeChip(item);
      }
    }).observe(host);

    return { openRoom, open, setAllowed,
      suspend() {
        suspended = true;
        for (const item of windows.values()) {
          item.panel.hidden = true;
          item.chip.hidden = true;
          item.live.suspend();
        }
      },
      closeRoom() {
        save();
        for (const item of windows.values()) item.live.close();
        windows.clear();
        suspended = false;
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
