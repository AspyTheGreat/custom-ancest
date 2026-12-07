// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const button = document.getElementById("attach-map");
  if (!button) return;

  const baseButton = document.getElementById("scale-base-map");
  const layout = window.VttMapLayout;
  const { videoContentType } = window.VttMapLibrary;
  const get = name => document.getElementById(`attachment-${name}`);

  function create(change, refreshLibrary, beforeOpen) {
    const panel = document.getElementById("attached-maps");
    const list = document.getElementById("attached-map-list");
    const attachedCount = document.getElementById("attached-map-count");
    const listStatus = document.getElementById("attached-map-status");
    const [dialog, form, title, controls, sources, saved, file, side, placement, offsets, diagram, legend, status, cancel, save] =
      ["dialog", "form", "title", "controls", "sources", "saved", "file", "side", "placement", "offsets",
        "diagram", "preview-label", "status", "cancel", "save"].map(get);
    const scaleInput = get("scale");
    const direction = get("direction");
    const count = get("count");
    const axes = ["x", "y"].map(axis => ({ axis, input: get(axis), slider: get(`${axis}-range`) }));
    let room;
    let maps = [];
    let version = 0;
    let draft;
    let detaching;

    function renderList() {
      const attached = room?.isOwner ? maps.filter(map => map.id !== layout.baseId) : [];
      panel.hidden = !attached.length;
      attachedCount.textContent = `Attached maps (${attached.length})`;
      list.replaceChildren(...attached.map(map => {
        const item = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = map.name;
        label.title = `X ${map.x}px, Y ${map.y}px · ${map.scale ?? 100}%`;
        const move = document.createElement("button");
        move.type = "button";
        move.className = "tile";
        move.textContent = "Edit";
        move.setAttribute("aria-label", `Edit placement and scale for ${map.name}`);
        move.addEventListener("click", () => open(map));
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "tile";
        remove.textContent = "Detach";
        remove.setAttribute("aria-label", `Detach ${map.name}`);
        remove.addEventListener("click", () => detach(map));
        move.disabled = remove.disabled = Boolean(detaching);
        item.append(label, move, remove);
        return item;
      }));
    }

    function update(nextRoom, nextMaps, nextVersion) {
      const changedRoom = room !== nextRoom;
      const changedMaps = maps !== nextMaps;
      const changedVersion = version !== nextVersion;
      room = nextRoom;
      maps = nextMaps;
      version = nextVersion;
      button.hidden = !room?.isOwner || !maps.length;
      baseButton.hidden = !room?.isOwner || !maps.some(map => map.id === layout.baseId);
      if (changedRoom) {
        detaching = null;
        listStatus.textContent = "";
      }
      if (changedRoom || changedMaps) renderList();
      if (!draft) return;
      if (changedRoom || !maps.length) {
        close();
        return;
      }
      showCapacity(draft);
      if (!draft.editing && draft.limit > maps.length) loadLibrary(draft);
      renderPreview();
      if (changedVersion && !draft.busy) status.textContent = "The board changed. Review the placement before saving.";
    }

    function showCapacity(placing) {
      if (placing.editing) return;
      file.disabled = !(placing.limit > maps.length);
      saved.disabled = file.disabled || !placing.library?.length;
      const attachments = maps.filter(map => map.id !== layout.baseId).length;
      const used = `${attachments} attached · ${maps.length}`;
      count.textContent = placing.limit
        ? `${used} of ${placing.limit} map placements used.${file.disabled ? " Detach a map to add another." : ""}`
        : `${used} map placements used.`;
    }

    function previewBox(map, candidate = false) {
      const box = document.createElement("div");
      box.className = candidate ? "vtt-placement-tile is-candidate" : "vtt-placement-tile";
      const label = document.createElement("span");
      label.textContent = map.name;
      if (candidate && map.preview) box.append(map.preview);
      box.append(label);
      return box;
    }

    function renderPreview() {
      const map = draft.map;
      placement.hidden = !map;
      scaleInput.disabled = !map;
      const custom = Boolean(map && !draft.base && side.value === "custom");
      offsets.hidden = !custom;
      for (const { input } of axes) input.disabled = !custom;
      draft.offset = null;
      save.disabled = true;
      if (!map) return;

      const scale = scaleInput.valueAsNumber;
      if (scale < 1 || scale > 1000 || Math.round(scale * 100) / 100 !== scale) {
        diagram.hidden = true;
        legend.textContent = "Enter a scale from 1% to 1,000% with up to two decimal places.";
        return;
      }
      const scaled = { ...map, scale };
      const size = layout.size(scaled);
      const others = maps.filter(entry => entry.id !== draft.id);
      const otherArea = layout.bounds(others);
      const area = otherArea ?? layout.bounds(maps);
      const point = draft.base ? { x: 0, y: 0 }
        : custom ? Object.fromEntries(axes.map(({ axis, input }) => [axis, input.valueAsNumber]))
          : layout.preset(side.value, area, scaled);
      for (const { axis, input, slider } of axes) {
        const [start, end, length] = axis === "x" ? [area.left, area.right, size.width] : [area.top, area.bottom, size.height];
        const min = otherArea ? Math.max(-layout.maxSpan, end - layout.maxSpan) : -layout.maxSpan;
        const max = otherArea ? Math.min(layout.maxSpan, start + layout.maxSpan - length) : layout.maxSpan;
        const value = point[axis];
        input.min = min;
        input.max = max;
        if (!custom) input.value = value;
        const sliderValue = Number.isSafeInteger(value) ? value : start;
        slider.min = Math.max(min, Math.min(sliderValue, start - length * 2));
        slider.max = Math.min(max, Math.max(sliderValue, end + length));
        slider.value = sliderValue;
      }
      const existing = maps.find(entry => entry.id === draft.id && entry.path === map.path);
      const present = !draft.editing || Boolean(existing);
      if (!Object.values(point).every(value => Number.isSafeInteger(value) && Math.abs(value) <= layout.maxSpan)) {
        diagram.hidden = true;
        legend.textContent = "Enter whole-pixel offsets within the limits shown by the sliders.";
        return;
      }
      const next = { ...scaled, ...point };
      const merged = layout.bounds([...others, next]);
      const fits = merged.width <= layout.maxSpan && merged.height <= layout.maxSpan;
      diagram.hidden = !fits || !present;
      if (!fits || !present) {
        legend.textContent = present ? "The combined board can be up to 64,000 pixels wide and tall."
          : "This map is no longer on the board.";
        return;
      }
      if (draft.previewVersion !== version || draft.previewMap !== map || draft.previewMedia !== map.preview) {
        // Put an edited map at its existing layer order in the preview.
        const ordered = draft.editing ? maps : [...others, { id: draft.id }];
        draft.boxes = ordered.map(entry => entry.id === draft.id
          ? [null, previewBox(map, true)] : [entry, previewBox(entry)]);
        diagram.replaceChildren(...draft.boxes.map(([, box]) => box));
        draft.previewVersion = version;
        draft.previewMap = map;
        draft.previewMedia = map.preview;
      }
      diagram.style.setProperty("--placement-ratio", String(merged.width / merged.height));
      for (const [entry, box] of draft.boxes) layout.position(box, entry ?? next, merged);
      legend.textContent = draft.base ? `${map.name} · ${size.width} × ${size.height}px`
        : `${map.name} · ${scale}% · X ${point.x}px, Y ${point.y}px`;
      if (draft.editing && existing.x === point.x && existing.y === point.y && (existing.scale ?? 100) === scale) return;
      if (!draft.editing && !(draft.limit > maps.length)) return;
      draft.offset = { ...point, scale };
      save.disabled = draft.busy;
    }

    function releaseMap(map) {
      if (!map) return;
      map.preview?.removeAttribute("src");
      if (map.preview?.tagName === "VIDEO") map.preview.load();
      if (map.url) URL.revokeObjectURL(map.url);
    }

    function previewMedia(map, url) {
      const video = map.isVideo || Boolean(map.path && videoContentType(map.path));
      const media = document.createElement(video ? "video" : "img");
      if (video) {
        media.muted = media.playsInline = true;
        media.preload = "metadata";
      } else {
        media.alt = "";
      }
      media.src = url;
      return media;
    }

    async function setMap(placing, map) {
      releaseMap(placing.map);
      placing.map = map;
      scaleInput.value = map?.scale ?? 100;
      if (map?.url) map.preview = previewMedia(map, map.url);
      renderPreview();
      if (!map?.path || map.url) return;
      try {
        const url = await placing.room.mapLibrary.preview(map);
        if (draft !== placing || placing.map !== map) return;
        map.preview = previewMedia(map, url);
        renderPreview();
      } catch {
        if (draft === placing && placing.map === map && !placing.busy) {
          status.textContent = "Could not load the map thumbnail. You can still place it.";
        }
      }
    }

    async function open(map) {
      if (draft || detaching || !room?.isOwner || !maps.length) return;
      const base = map?.id === layout.baseId;
      const placing = {
        room, id: map?.id ?? crypto.randomUUID(), base, editing: Boolean(map), geometryVersion: version, selection: 0, busy: false,
      };
      draft = placing;
      title.textContent = base ? "Scale base map" : map ? "Edit attached map" : "Attach map";
      save.textContent = base ? "Save scale" : map ? "Save placement" : "Attach map";
      sources.hidden = Boolean(map);
      direction.hidden = base;
      status.textContent = "";
      file.value = "";
      saved.replaceChildren(new Option("Choose a saved map", ""));
      side.value = map ? "custom" : "right";
      for (const { axis, input } of axes) input.value = map?.[axis] ?? 0;
      controls.disabled = cancel.disabled = false;
      beforeOpen();
      dialog.showModal();
      if (map) {
        setMap(placing, { ...map });
        return;
      }
      renderPreview();
      showCapacity(placing);
      status.textContent = "Checking the room’s placement limit…";
      try {
        const limit = await placing.room.mapPlacementLimit();
        if (draft !== placing) return;
        if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Invalid room placement limit.");
        placing.limit = limit;
        status.textContent = "";
        showCapacity(placing);
        if (limit > maps.length) loadLibrary(placing);
      } catch (error) {
        if (draft !== placing) return;
        status.textContent = error.code === "PGRST202"
          ? "Run the latest VTT/supabase.sql to check the room’s map limit."
          : "Could not check the room’s map limit. Reopen this dialog to retry.";
      }
    }

    async function loadLibrary(placing) {
      if (placing.library || placing.libraryLoading) return;
      placing.libraryLoading = true;
      try {
        placing.library = await placing.room.mapLibrary.list();
        if (draft !== placing) return;
        if (!placing.library.length) saved.options[0].textContent = "No saved maps";
        saved.append(...placing.library.map(entry => new Option(entry.name, entry.path)));
        showCapacity(placing);
      } catch {
        if (draft === placing && !placing.map && !placing.selection) {
          status.textContent = "Could not load saved maps. You can still upload a map.";
        }
      } finally {
        placing.libraryLoading = false;
      }
    }

    function close() {
      const placing = draft;
      draft = null;
      releaseMap(placing?.map);
      diagram.replaceChildren();
      if (dialog.open) dialog.close();
    }

    async function detach(map) {
      if (detaching || !room?.isOwner) return;
      const activeRoom = room;
      detaching = map.id;
      listStatus.textContent = `Detaching ${map.name}…`;
      renderList();
      try {
        await change("detach_map", { id: map.id, geometryVersion: version });
        if (room === activeRoom) {
          listStatus.textContent = `Detached ${map.name}.`;
        }
      } catch (error) {
        if (room === activeRoom) listStatus.textContent = error.message || "Could not detach the map.";
      } finally {
        if (room === activeRoom) {
          detaching = null;
          renderList();
        }
      }
    }

    button.addEventListener("click", () => open());
    baseButton.addEventListener("click", () => {
      const base = maps.find(map => map.id === layout.baseId);
      if (base) open(base);
    });
    cancel.addEventListener("click", close);
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      if (!draft?.busy) close();
    });
    side.addEventListener("change", renderPreview);
    scaleInput.addEventListener("input", renderPreview);
    for (const { input, slider } of axes) {
      slider.addEventListener("input", () => {
        input.value = slider.value;
        renderPreview();
      });
      input.addEventListener("input", renderPreview);
    }

    saved.addEventListener("change", () => {
      if (!draft || draft.busy) return;
      draft.selection++;
      file.value = "";
      status.textContent = "";
      const map = draft.library?.find(entry => entry.path === saved.value);
      setMap(draft, map ? { ...map } : null);
    });
    file.addEventListener("change", async () => {
      const placing = draft;
      const picked = file.files[0];
      if (!placing || placing.busy || file.disabled || !picked) return;
      const selection = ++placing.selection;
      file.value = "";
      saved.value = "";
      setMap(placing, null);
      status.textContent = "Opening map file…";
      try {
        const map = await layout.inspectFile(picked);
        if (draft !== placing || selection !== placing.selection) {
          URL.revokeObjectURL(map.url);
          return;
        }
        status.textContent = "";
        setMap(placing, map);
      } catch (error) {
        if (draft === placing && selection === placing.selection) status.textContent = error.message;
      }
    });

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const placing = draft;
      if (!placing?.offset || placing.busy) return;
      const { map, offset, id, base, editing } = placing;
      const geometryVersion = placing.geometryVersion;
      if (geometryVersion !== version) {
        placing.geometryVersion = version;
        status.textContent = "The board changed. Review the updated preview and save again.";
        return;
      }
      controls.disabled = cancel.disabled = save.disabled = placing.busy = true;
      try {
        if (!map.path) {
          status.textContent = `Uploading ${map.name}…`;
          map.path = await placing.room.upload(map.file, { map: true });
          if (draft !== placing) return;
        }
        if (geometryVersion !== version) throw new Error("The board changed. Review the placement and save again.");
        status.textContent = "Saving placement…";
        const action = base ? "scale_base_map" : editing ? "move_attachment" : "attach_map";
        await change(action, {
          id, ...offset, geometryVersion, path: map.path, name: map.name, width: map.width, height: map.height,
        });
        if (draft === placing) {
          if (map.file) refreshLibrary();
          close();
        }
      } catch (error) {
        if (draft !== placing) return;
        const committed = maps.some(entry => entry.id === id &&
          entry.path === map.path && entry.x === offset.x && entry.y === offset.y && (entry.scale ?? 100) === offset.scale);
        if (committed) {
          if (map.file) refreshLibrary();
          close();
          return;
        }
        placing.geometryVersion = version;
        status.textContent = error.message === "Unknown board action."
          ? "Run the latest VTT/supabase.sql to enable map attachments." : error.message || "Could not save the placement.";
      } finally {
        if (draft === placing) {
          controls.disabled = cancel.disabled = placing.busy = false;
          renderPreview();
        }
      }
    });

    return { update };
  }

  window.VttAttachments = { create };
})();
