// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const roomUrl = new URL(location.href);
  const roomId = roomUrl.searchParams.get("room");
  if (roomId === null) return;

  const mapInput = document.getElementById("map-file");
  const boardTools = document.getElementById("board-tools");
  const mapMenu = document.getElementById("map-menu");
  const tokenMenu = document.getElementById("token-menu");
  const gridSettings = document.getElementById("grid-settings");
  const sizeInput = document.getElementById("cell-size");
  const xInput = document.getElementById("offset-x");
  const yInput = document.getElementById("offset-y");
  const feetInput = document.getElementById("grid-feet");
  const scaleNote = document.getElementById("grid-scale-note");
  const applyGridButton = document.getElementById("apply-grid");
  const appearance = document.getElementById("grid-appearance");
  const appearanceForm = document.getElementById("grid-appearance-form");
  const colorInput = document.getElementById("grid-color");
  const opacityInput = document.getElementById("grid-opacity");
  const opacityValue = document.getElementById("grid-opacity-value");
  const appearanceStatus = document.getElementById("grid-appearance-status");
  const appearanceApply = document.getElementById("apply-grid-appearance");
  const appearanceCancel = document.getElementById("cancel-grid-appearance");
  const tokenForm = document.getElementById("token-form");
  const labelInput = document.getElementById("token-label");
  const addButton = document.getElementById("add-token");
  const imageSettings = document.getElementById("token-image-settings");
  const imageLabel = document.getElementById("token-image-label");
  const tokenImageInput = document.getElementById("token-image-file");
  const removeImageButton = document.getElementById("remove-token-image");
  const tokenSizeInput = document.getElementById("token-size");
  const mapWorkspace = document.getElementById("map-workspace");
  const mapControls = document.getElementById("map-controls");
  const fullscreenButton = document.getElementById("map-fullscreen");
  const board = document.getElementById("board");
  const mapPlayback = document.getElementById("map-playback");
  const mediaRetry = document.getElementById("map-media-retry");
  const mapStatus = document.getElementById("map-status");
  const mediaStatus = document.getElementById("map-media-status");
  const tokenLayer = document.getElementById("tokens");
  const status = document.getElementById("status");
  const emptyBoard = document.getElementById("empty-board");
  const boardHelp = document.getElementById("board-help");
  const copyInviteButton = document.getElementById("copy-invite");
  const inviteLink = document.getElementById("invite-link");
  const roomStatus = document.getElementById("room-status");

  const colors = ["#c4b5fd", "#7dd3fc", "#86efac", "#fda4af", "#fcd34d"];
  const directions = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };

  const tokens = new Map();
  const sharedTokens = new Map();
  const roomInvite = new URLSearchParams(roomUrl.hash.slice(1)).get("invite");
  const dmBoardHelp = boardHelp.textContent;
  const sync = window.VttSync;
  const mapLibrary = window.VttMapLibrary;
  const management = window.VttManagement;
  const mapLayout = window.VttMapLayout;
  const mapMedia = mapLayout.createRenderer(mapPlayback, mediaRetry, mediaStatus);
  const attachments = window.VttAttachments.create(sendChange, mapLibrary.refresh, () => visibility.exitEditing());
  let room = null;
  let roomState = null;
  let selectedToken = null;
  let maps = [];
  let area = null;
  let mapRequest = 0;
  let grid = { size: sizeInput.valueAsNumber, x: 0, y: 0 };
  let gridAxes;
  let renderedGrid;
  let gridStyle = { color: colorInput.value, opacity: opacityInput.valueAsNumber };
  const defaultGridStyle = { ...gridStyle };
  let roomRequest = 0;
  let drag = null;
  let fullscreenPending = false;
  const inertMapSiblings = [];
  const defaultFeetPerCell = feetInput.valueAsNumber;
  const measurements = window.VttMeasurements.create({
    pointerPosition,
    snapPoint: measurementPoint,
    cancelTokenDrag: cancelDrag,
  });
  const visibility = window.VttVisibility.create({
    pointerPosition, applyRoomState, sendChange,
    setEditing(active) {
      if (active) cancelDrag();
      measurements.setBlocked(active);
    },
  });

  function canEditBoard() {
    return Boolean(room?.isOwner);
  }

  function showError(error) {
    status.textContent = error?.message || "Could not complete that board update.";
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  // Cell indices stay anchored at the base map as the visible bounds expand.
  function axis(length, size, offset, start) {
    const remainder = offset % size;
    const origin = (remainder < 0 ? remainder + size : remainder) - start;
    return {
      length,
      size,
      origin,
      first: Math.floor(-origin / size),
      last: Math.ceil((length - origin) / size) - 1,
    };
  }

  function axes() {
    return gridAxes ??= [
      axis(area.width, grid.size, grid.x, area.left),
      axis(area.height, grid.size, grid.y, area.top),
    ];
  }

  function cellAt(point, line) {
    return clamp(Math.floor((point - line.origin) / line.size), line.first, line.last);
  }

  function cellBounds(index, line) {
    const start = line.origin + index * line.size;
    return [Math.max(start, 0), Math.min(start + line.size, line.length)];
  }

  function tokenPosition(token, [columns, rows]) {
    const [left, right] = cellBounds(token.column, columns);
    const [top, bottom] = cellBounds(token.row, rows);
    return {
      x: token.anchor ? token.anchor.x - area.left : (left + right) / 2,
      y: token.anchor ? token.anchor.y - area.top : (top + bottom) / 2,
      diameter: Math.min(right - left, bottom - top) * 0.78,
    };
  }

  function placeToken(element, x, y) {
    element.style.setProperty("--token-x", String(x / area.width * 100));
    element.style.top = `${y / area.height * 100}%`;
  }

  function renderToken(element, token, lines = axes()) {
    const { x, y, diameter } = tokenPosition(token, lines);
    placeToken(element, x, y);
    const base = `min(${diameter / area.width * 100}%, 3.5rem)`;
    const edgeLimit = Math.min(x, area.width - x, y, area.height - y) * 200 / area.width;
    element.style.width = `min(calc(${base} * ${(token.size ?? 100) / 100}), ${edgeLimit}%)`;
    const column = token.column - lines[0].first + 1;
    const row = token.row - lines[1].first + 1;
    element.setAttribute("aria-label", `${token.label}, column ${column}, row ${row}`);
  }

  function renderGrid(measuredWidth) {
    if (!area) return;
    const width = measuredWidth ?? board.getBoundingClientRect().width;
    const lines = axes();
    if (!width || (renderedGrid?.lines === lines && renderedGrid.width === width)) return;
    const scale = width / area.width;
    const [columns, rows] = lines;
    const step = grid.size * scale;
    board.classList.toggle("is-grid-dense", step < 2);
    board.style.setProperty("--grid-step", `${step}px`);
    board.style.setProperty("--grid-line", `${Math.min(1, step / 5)}px`);
    board.style.setProperty("--grid-x", `${(columns.origin % grid.size) * scale}px`);
    board.style.setProperty("--grid-y", `${(rows.origin % grid.size) * scale}px`);
    renderedGrid = { lines, width };
  }

  function cancelDrag() {
    if (!drag) return;
    const { element, pointerId, frame } = drag;
    drag = null;
    if (frame) cancelAnimationFrame(frame);
    element.classList.remove("is-dragging");
    if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
    renderToken(element, tokens.get(element));
  }

  async function decodeImage(file) {
    const url = URL.createObjectURL(file);
    const candidate = new Image();
    candidate.src = url;
    try {
      await candidate.decode();
      return candidate;
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }

  function updateFullscreenControl() {
    const expanded = document.fullscreenElement === mapWorkspace ||
      mapWorkspace.classList.contains("is-expanded-map");
    fullscreenButton.textContent = expanded ? "Exit fullscreen" : "Fullscreen map";
    cancelDrag();
  }

  function setExpandedMap(expanded) {
    mapWorkspace.classList.toggle("is-expanded-map", expanded);
    document.body.classList.toggle("has-expanded-map", expanded);
    if (expanded) {
      // Keep keyboard focus in the expanded map when using the page-sized fallback.
      const surroundingSections = [
        ...mapWorkspace.parentElement.children,
        ...mapWorkspace.closest("main").children,
      ];
      for (const section of surroundingSections) {
        if (section.contains(mapWorkspace) || section.inert) continue;
        section.inert = true;
        inertMapSiblings.push(section);
      }
    } else {
      for (const section of inertMapSiblings) section.inert = false;
      inertMapSiblings.length = 0;
    }
    updateFullscreenControl();
    fullscreenButton.focus({ preventScroll: true });
  }

  fullscreenButton.addEventListener("click", async () => {
    if (!area || fullscreenPending) return;
    if (mapWorkspace.classList.contains("is-expanded-map")) {
      setExpandedMap(false);
      return;
    }

    const leavingFullscreen = document.fullscreenElement === mapWorkspace;
    fullscreenPending = true;
    try {
      if (leavingFullscreen) {
        await document.exitFullscreen();
      } else if (document.fullscreenEnabled && typeof mapWorkspace.requestFullscreen === "function") {
        await mapWorkspace.requestFullscreen();
      } else {
        setExpandedMap(true);
      }
    } catch {
      if (leavingFullscreen) status.textContent = "Could not exit fullscreen. Use your browser's fullscreen controls.";
      else setExpandedMap(true);
    } finally {
      fullscreenPending = false;
      if (!area) leaveMapFullscreen();
    }
  });

  mapWorkspace.addEventListener("fullscreenchange", updateFullscreenControl);
  mapWorkspace.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && mapWorkspace.classList.contains("is-expanded-map")) {
      event.preventDefault();
      setExpandedMap(false);
    }
  });

  function leaveMapFullscreen() {
    if (mapWorkspace.classList.contains("is-expanded-map")) setExpandedMap(false);
    if (document.fullscreenElement === mapWorkspace) document.exitFullscreen().catch(() => {});
  }

  function clearBoard(message) {
    cancelDrag();
    measurements.setGrid(null);
    leaveMapFullscreen();
    if (appearance.open) appearance.close();
    mapRequest++;
    maps = [];
    area = null;
    gridAxes = null;
    mapLibrary.setActive(undefined);
    mapMedia.clear();
    attachments.update(null, maps, 0);
    for (const [element, token] of tokens) {
      token.imageRequest++;
      token.imagePath = null;
      setPortrait(element, token, null);
    }
    tokenLayer.replaceChildren();
    tokens.clear();
    sharedTokens.clear();
    selectedToken = null;
    visibility.selectToken(null);
    imageLabel.textContent = "Select a token";
    tokenSizeInput.value = 100;
    tokenMenu.hidden = true;
    tokenMenu.open = false;
    imageSettings.disabled = true;
    gridSettings.disabled = true;
    labelInput.disabled = true;
    addButton.disabled = true;
    mapControls.hidden = true;
    board.hidden = true;
    boardHelp.hidden = true;
    emptyBoard.textContent = message;
    emptyBoard.hidden = false;
    mapStatus.textContent = "";
    status.textContent = "";
  }

  function showMap() {
    board.style.setProperty("--map-width", `${area.width}px`);
    board.style.setProperty("--map-ratio", String(area.width / area.height));
    mapControls.hidden = false;
    emptyBoard.hidden = true;
    board.hidden = false;
    boardHelp.hidden = false;
    gridSettings.disabled = !canEditBoard();
    labelInput.disabled = !canEditBoard();
    addButton.disabled = !canEditBoard();
    renderGrid();
  }

  async function useSavedMap(entry) {
    if (!canEditBoard() || entry.path === roomState?.map?.path) return;
    visibility.exitEditing();
    const request = ++mapRequest;

    mapStatus.textContent = `Loading ${entry.name} into the room…`;
    try {
      await sendChange("map", { path: entry.path, geometryVersion: Number(roomState.geometry_version) });
      if (request === mapRequest) mapStatus.textContent = "";
    } catch (error) {
      if (request === mapRequest) {
        mapStatus.textContent = `Could not use this saved map. ${error.message || "Try again."}`;
      }
    }
  }

  mapInput.addEventListener("change", async () => {
    const file = mapInput.files[0];
    if (!file || !canEditBoard()) return;
    const request = ++mapRequest;
    mapMenu.open = false;
    const activeRoom = room;
    const geometryVersion = Number(roomState.geometry_version);
    mapInput.value = "";
    mapStatus.textContent = "Opening map file…";
    let candidate;
    try {
      candidate = await mapLayout.inspectFile(file);
      URL.revokeObjectURL(candidate.url);
      if (request !== mapRequest) return;
      if (!roomState.map && maps.length) {
        const limit = await activeRoom.mapPlacementLimit();
        if (request !== mapRequest) return;
        if (maps.length >= limit) throw new Error(`Detach a map before adding a base map. The room allows ${limit} placements.`);
      }
      if (geometryVersion !== Number(roomState.geometry_version)) {
        throw new Error("The board changed. Choose the map again.");
      }
      const size = (file.size / 1_000_000).toFixed(1);
      mapStatus.textContent = `Uploading ${file.name} (${size} MB) to the room…`;
      const path = await activeRoom.upload(candidate.file, { map: true });
      if (request !== mapRequest) return;
      mapStatus.textContent = "Saving the shared map…";
      const { width, height, name } = candidate;
      await sendChange("map", { path, name, width, height, geometryVersion });
      if (request === mapRequest) mapStatus.textContent = "";
      if (room === activeRoom) mapLibrary.refresh();
    } catch (error) {
      if (request !== mapRequest) return;
      const message = error?.message || "Unknown upload error.";
      if (candidate?.isVideo && /^Invalid map (?:image|file)\.?$/i.test(message)) {
        mapStatus.textContent = "The video uploaded, but Supabase could not save it to the room. Run the latest VTT/supabase.sql and try again.";
      } else {
        mapStatus.textContent = `Could not share the map. ${message}`;
      }
    }
  });

  function readGrid() {
    return { size: sizeInput.valueAsNumber, x: xInput.valueAsNumber, y: yInput.valueAsNumber };
  }

  function renderGridStyle(style) {
    board.style.setProperty("--grid-ink", `${style.color}cf`);
    board.style.setProperty("--grid-opacity", String(style.opacity / 100));
  }

  function readGridStyle() {
    return { color: colorInput.value, opacity: opacityInput.valueAsNumber };
  }

  document.getElementById("open-grid-appearance").addEventListener("click", () => {
    if (!area || !canEditBoard()) return;
    colorInput.value = gridStyle.color;
    opacityInput.value = gridStyle.opacity;
    opacityValue.value = `${gridStyle.opacity}%`;
    appearanceStatus.textContent = "";
    appearance.showModal();
  });

  appearanceForm.addEventListener("input", () => {
    const draft = readGridStyle();
    opacityValue.value = `${draft.opacity}%`;
    renderGridStyle(draft);
  });

  appearanceCancel.addEventListener("click", () => appearance.close());
  appearance.addEventListener("close", () => renderGridStyle(gridStyle));
  appearance.addEventListener("cancel", (event) => {
    if (appearanceApply.disabled) event.preventDefault();
  });

  appearanceForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!area || !canEditBoard() || appearanceApply.disabled) return;
    const draft = readGridStyle();
    const controls = [appearanceApply, appearanceCancel, colorInput, opacityInput];
    controls.forEach(control => { control.disabled = true; });
    appearanceStatus.textContent = "";
    try {
      if (draft.color !== gridStyle.color || draft.opacity !== gridStyle.opacity) {
        await sendChange("grid_style", draft);
      }
      appearance.close();
    } catch (error) {
      appearanceStatus.textContent = error.message === "Unknown board action."
        ? "Run the latest VTT/supabase.sql to enable shared grid appearance."
        : error.message || "Could not save grid appearance.";
    } finally {
      controls.forEach(control => { control.disabled = false; });
    }
  });

  applyGridButton.addEventListener("click", async () => {
    if (!room?.isOwner || !area) return;
    const next = readGrid();
    const feetPerCell = feetInput.valueAsNumber;
    applyGridButton.disabled = true;
    try {
      if (!Object.values(next).every(Number.isSafeInteger) ||
          next.size < 1 || next.size > 16000 || Math.abs(next.x) > 16000 || Math.abs(next.y) > 16000) {
        throw new Error("Use a grid size from 1 to 16,000 and offsets from −16,000 to 16,000.");
      }
      if (!feetInput.validity.valid) {
        throw new Error("Enter 0.01 to 10,000 feet per cell with up to two decimal places.");
      }
      if (next.size === grid.size && next.x === grid.x && next.y === grid.y &&
          feetPerCell === (roomState.grid.feetPerCell ?? defaultFeetPerCell)) return;
      const saved = await sendChange("grid", { ...next, feetPerCell, geometryVersion: Number(roomState.geometry_version) });
      if (feetPerCell !== defaultFeetPerCell && saved.grid.feetPerCell === undefined) {
        throw new Error("Run the latest VTT/supabase.sql to change the measurement scale.");
      }
    } catch (error) {
      showError(error);
    } finally {
      applyGridButton.disabled = false;
    }
  });

  function makeToken(token, color) {
    const element = document.createElement("button");
    element.type = "button";
    element.className = "vtt-token";
    element.setAttribute("aria-pressed", "false");
    const caption = document.createElement("span");
    caption.className = "vtt-token-label";
    caption.textContent = token.label;
    element.append(caption);
    element.title = token.label;
    element.style.setProperty("--token-color", color);
    tokens.set(element, token);
    tokenLayer.append(element);
    return element;
  }

  tokenForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!area || drag || !canEditBoard()) return;
    const [columns, rows] = axes();
    const width = columns.last - columns.first + 1;
    const count = width * (rows.last - rows.first + 1);
    const occupied = new Set(Array.from(tokens.values(), ({ column, row }) =>
      (row - rows.first) * width + column - columns.first
    ));
    if (occupied.size === count) {
      status.textContent = "Every grid cell has a token.";
      return;
    }

    const centerColumn = cellAt(area.width / 2, columns) - columns.first;
    const centerRow = cellAt(area.height / 2, rows) - rows.first;
    let slot = centerRow * width + centerColumn;
    while (occupied.has(slot)) slot = (slot + 1) % count;

    const number = tokens.size + 1;
    const label = labelInput.value.trim() || String(number);
    const id = crypto.randomUUID();
    const column = columns.first + slot % width;
    const row = rows.first + Math.floor(slot / width);
    const color = colors[(number - 1) % colors.length];
    addButton.disabled = true;
    try {
      await sendChange("add", { id, label, color, column, row, geometryVersion: Number(roomState.geometry_version) });
      const element = sharedTokens.get(id);
      if (!element) return;
      selectToken(element);
      labelInput.value = "";
      status.textContent = `Added token ${label}.`;
    } catch (error) {
      showError(error);
    } finally {
      addButton.disabled = !area || !canEditBoard();
    }
  });

  function selectToken(element) {
    if (selectedToken === element) return;
    if (document.activeElement === tokenSizeInput) tokenSizeInput.blur();
    selectedToken?.setAttribute("aria-pressed", "false");
    selectedToken = element;
    element.setAttribute("aria-pressed", "true");
    const token = tokens.get(element);
    imageSettings.disabled = !canEditBoard();
    tokenMenu.hidden = !canEditBoard();
    imageLabel.textContent = `Image for ${token.label}`;
    removeImageButton.disabled = !(token.image || token.imagePath);
    setTokenSizeInput(token);
    if (canEditBoard()) visibility.selectToken(token.id);
  }

  function setTokenSizeInput(token) {
    tokenSizeInput.value = token.size ?? 100;
    tokenSizeInput.disabled = Boolean(token.resizing);
  }

  tokenSizeInput.addEventListener("change", async () => {
    const element = selectedToken;
    const token = tokens.get(element);
    if (!token || !canEditBoard() || token.resizing) return;
    const size = tokenSizeInput.valueAsNumber;
    if (!Number.isInteger(size) || !tokenSizeInput.validity.valid) {
      status.textContent = "Enter a token size from 25% to 300%.";
      setTokenSizeInput(token);
      return;
    }
    status.textContent = "";
    if ((token.size ?? 100) === size) return;

    token.resizing = true;
    tokenSizeInput.disabled = true;
    try {
      await sendChange("resize", { id: token.id, size });
    } catch (error) {
      if (error.message === "Unknown board action.") {
        status.textContent = "Run the latest VTT/supabase.sql to resize tokens in shared rooms.";
      } else {
        showError(error);
      }
    } finally {
      token.resizing = false;
      if (selectedToken === element) setTokenSizeInput(token);
    }
  });

  tokenLayer.addEventListener("focusin", (event) => {
    if (tokens.has(event.target)) selectToken(event.target);
  });

  tokenImageInput.addEventListener("change", async () => {
    const file = tokenImageInput.files[0];
    const element = selectedToken;
    if (!file || !element || !canEditBoard()) return;
    tokenImageInput.value = "";
    const token = tokens.get(element);
    const request = ++token.imageRequest;
    let candidate;
    try {
      candidate = await decodeImage(file);
    } catch {
      if (request === token.imageRequest) {
        status.textContent = "Could not open that token image. Choose a PNG, JPEG, or WebP file.";
      }
      return;
    }

    URL.revokeObjectURL(candidate.src);
    if (request !== token.imageRequest) return;
    try {
      const path = await room.upload(file);
      if (request !== token.imageRequest) return;
      await sendChange("portrait", { id: token.id, path });
      if (request === token.imageRequest) status.textContent = `Image attached to ${token.label}.`;
    } catch (error) {
      if (request === token.imageRequest) showError(error);
    }
  });

  function setPortrait(element, token, candidate) {
    if (token.image) {
      token.image.remove();
      URL.revokeObjectURL(token.image.src);
    }
    token.image = candidate;
    if (candidate) {
      candidate.className = "vtt-token-image";
      candidate.alt = "";
      candidate.draggable = false;
      element.prepend(candidate);
    }
    if (selectedToken === element) removeImageButton.disabled = !(token.image || token.imagePath);
  }

  removeImageButton.addEventListener("click", async () => {
    const element = selectedToken;
    const token = tokens.get(element);
    if (!canEditBoard() || !(token?.image || token?.imagePath)) return;
    token.imageRequest += 1;
    try {
      await sendChange("portrait", { id: token.id, path: null });
      if (element === selectedToken) tokenImageInput.focus();
      status.textContent = `Image removed from ${token.label}.`;
    } catch (error) {
      showError(error);
    }
  });

  async function moveToken(element, column, row) {
    const token = tokens.get(element);
    if (token.moving || (!token.anchor && token.column === column && token.row === row)) return;
    token.moving = true;
    renderToken(element, { ...token, column, row, anchor: null });
    try {
      await sendChange("move", { id: token.id, column, row, geometryVersion: Number(roomState.geometry_version) });
    } catch (error) {
      showError(error);
      return;
    } finally {
      token.moving = false;
      if (tokens.has(element)) renderToken(element, token);
    }
    status.textContent = element.getAttribute("aria-label");
  }

  tokenLayer.addEventListener("keydown", (event) => {
    const token = tokens.get(event.target);
    if (!token || drag || measurements.active || visibility.editing || !Object.hasOwn(directions, event.key)) return;
    event.preventDefault();
    const [dx, dy] = directions[event.key];
    const [columns, rows] = axes();
    moveToken(event.target, clamp(token.column + dx, columns.first, columns.last),
      clamp(token.row + dy, rows.first, rows.last));
  });

  function pointerPosition(event) {
    const bounds = board.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * area.width / bounds.width,
      y: (event.clientY - bounds.top) * area.height / bounds.height,
    };
  }

  function measurementPoint(point, snap) {
    const x = clamp(point.x, 0, area.width);
    const y = clamp(point.y, 0, area.height);
    if (snap === "free") return { x, y };
    const [columns, rows] = axes();
    const [left, right] = cellBounds(cellAt(x, columns), columns);
    const [top, bottom] = cellBounds(cellAt(y, rows), rows);
    if (snap === "center") return { x: (left + right) / 2, y: (top + bottom) / 2 };
    const edgeX = x - left <= right - x ? left : right;
    const edgeY = y - top <= bottom - y ? top : bottom;
    return Math.abs(x - edgeX) <= Math.abs(y - edgeY) ? { x: edgeX, y } : { x, y: edgeY };
  }

  tokenLayer.addEventListener("pointerdown", (event) => {
    const element = event.target;
    const token = tokens.get(element);
    if (!token || token.moving || drag || measurements.active || visibility.editing || event.button !== 0) return;
    selectToken(element);
    const pointer = pointerPosition(event);
    const center = tokenPosition(token, axes());
    drag = {
      element,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: center.x - pointer.x,
      offsetY: center.y - pointer.y,
    };
    element.setPointerCapture(event.pointerId);
    element.classList.add("is-dragging");
  });

  window.addEventListener("pointermove", (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    if (!event.buttons) {
      cancelDrag();
      return;
    }
    drag.clientX = event.clientX;
    drag.clientY = event.clientY;
    if (drag.frame) return;
    drag.frame = requestAnimationFrame(() => {
      drag.frame = 0;
      const { x, y } = pointerPosition(drag);
      placeToken(drag.element, clamp(x + drag.offsetX, 0, area.width), clamp(y + drag.offsetY, 0, area.height));
    });
  });

  window.addEventListener("pointerup", (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    const { x, y } = pointerPosition(event);
    const [columns, rows] = axes();
    const { element, offsetX, offsetY, startX, startY } = drag;
    cancelDrag();
    if (Math.hypot(event.clientX - startX, event.clientY - startY) < 3) return;
    moveToken(element, cellAt(x + offsetX, columns), cellAt(y + offsetY, rows));
  });

  window.addEventListener("pointercancel", (event) => {
    if (event.pointerId === drag?.pointerId) cancelDrag();
  });
  window.addEventListener("blur", cancelDrag);

  function setGridInputs() {
    sizeInput.value = grid.size;
    xInput.value = grid.x;
    yInput.value = grid.y;
  }

  async function loadSharedPortrait(element, token, path) {
    let url;
    try {
      url = await room.asset(path);
      const portrait = new Image();
      portrait.src = url;
      await portrait.decode();
      if (path === token.imagePath) {
        setPortrait(element, token, portrait);
        return;
      }
    } catch {
      if (path === token.imagePath) status.textContent = `Could not load the portrait for ${token.label}.`;
    }
    if (url) URL.revokeObjectURL(url);
  }

  function applyRoomState(next) {
    const previous = roomState;
    if (previous && Number(next.revision) <= Number(previous.revision)) return;
    const version = Number(next.geometry_version);
    const geometryChanged = !previous || version !== Number(previous.geometry_version);
    const layoutChanged = geometryChanged && (!previous || JSON.stringify(next.map) !== JSON.stringify(previous.map) ||
      JSON.stringify(next.attachments ?? []) !== JSON.stringify(previous.attachments ?? []));
    const gridChanged = !previous || next.grid.size !== previous.grid.size ||
      next.grid.x !== previous.grid.x || next.grid.y !== previous.grid.y;
    const feetPerCell = next.grid.feetPerCell ?? defaultFeetPerCell;
    const scaleChanged = !previous || feetPerCell !== (previous.grid.feetPerCell ?? defaultFeetPerCell);
    if (geometryChanged) cancelDrag();
    roomState = next;
    if (scaleChanged) {
      feetInput.value = feetPerCell;
      scaleNote.textContent = `${feetPerCell} ft/cell`;
    }
    window.VttChat.clearThrough(next.chat_cleared_through ?? 0);
    const color = next.grid.color ?? defaultGridStyle.color;
    const opacity = next.grid.opacity ?? defaultGridStyle.opacity;
    if (color !== gridStyle.color || opacity !== gridStyle.opacity) {
      gridStyle = { color, opacity };
      if (!appearance.open) renderGridStyle(gridStyle);
    }
    if (gridChanged) {
      grid = next.grid;
      gridAxes = null;
      setGridInputs();
    }
    const visibilityTokens = [];
    const visibilityScene = {
      area, grid: { ...grid, feetPerCell }, geometryVersion: version,
      visibilityRevision: Number(next.visibility_revision ?? 0), tokens: visibilityTokens,
    };
    if (layoutChanged) {
      maps = mapLayout.placements(next);
      const nextArea = mapLayout.bounds(maps);
      if (!nextArea) {
        if (area) {
          clearBoard(room.isOwner ? "Open Maps to upload a base map." : "Waiting for the DM to choose a map.");
          if (room.isOwner) mapLibrary.refresh();
        }
        visibility.update({ ...visibilityScene, area: null });
        return;
      }

      area = nextArea;
      gridAxes = null;
      mapMedia.update(room, maps, area);
      mapLibrary.setActive(next.map?.path);
      showMap();
    } else if (gridChanged) {
      renderGrid();
    }
    if (!area) {
      visibility.update(visibilityScene);
      return;
    }
    if (geometryChanged) attachments.update(room, maps, version);
    if (geometryChanged || scaleChanged) {
      measurements.setGrid({ version, width: area.width, height: area.height, cellSize: grid.size, feetPerCell });
    }

    const lines = axes();
    for (const [id, latest] of Object.entries(next.tokens)) {
      let element = sharedTokens.get(id);
      if (!element) {
        element = makeToken({ id, label: latest.label, image: null, imagePath: null, imageRequest: 0 }, latest.color);
        sharedTokens.set(id, element);
      }
      const token = tokens.get(element);
      const positionChanged = token.column !== latest.column || token.row !== latest.row ||
        token.anchor?.x !== latest.anchor?.x || token.anchor?.y !== latest.anchor?.y;
      const size = latest.size ?? 100;
      const sizeChanged = (token.size ?? 100) !== size;
      token.column = latest.column;
      token.row = latest.row;
      token.anchor = latest.anchor;
      token.size = size;
      if (sizeChanged && selectedToken === element) setTokenSizeInput(token);
      if (token.imagePath !== latest.imagePath) {
        token.imagePath = latest.imagePath;
        setPortrait(element, token, null);
        if (token.imagePath) loadSharedPortrait(element, token, token.imagePath);
      }
      if (drag?.element !== element && (layoutChanged || gridChanged || ((positionChanged || sizeChanged) && !token.moving))) {
        renderToken(element, token, lines);
      }
      if (positionChanged || layoutChanged || gridChanged || !token.visibilityCenter) {
        const { x, y } = tokenPosition(token, lines);
        token.visibilityCenter = { x: x + area.left, y: y + area.top };
      }
      visibilityTokens.push({
        id, element, ...token.visibilityCenter, vision: latest.vision ?? visibility.defaultVision,
        assignedUserId: latest.assignedUserId ?? null,
      });
    }
    visibility.update({ ...visibilityScene, area });
  }

  async function sendChange(action, data) {
    const activeRoom = room;
    function applyIfOpen(state) {
      if (room === activeRoom) applyRoomState(state);
    }
    try {
      const state = await activeRoom.change(action, data);
      applyIfOpen(state);
      return state;
    } catch (error) {
      // A rejected or interrupted write may have followed another client's update.
      if (room === activeRoom) await activeRoom.read().then(applyIfOpen).catch(() => {});
      throw error;
    }
  }

  function closeSharedRoom(message) {
    roomRequest++;
    room?.close();
    room = null;
    roomState = null;
    boardTools.hidden = true;
    mapMenu.open = false;
    mapInput.disabled = true;
    applyGridButton.hidden = true;
    copyInviteButton.hidden = true;
    inviteLink.hidden = true;
    inviteLink.value = "";
    measurements.close();
    visibility.close();
    clearBoard(message);
    mapLibrary.close();
    window.VttChat.close();
    management.setCurrentRoom(null, null);
  }

  function roomUnavailable() {
    if (!room) return;
    roomStatus.textContent = "This shared room is no longer available.";
    closeSharedRoom("This room and its player invite are no longer available.");
  }

  function roomsDeleted(id) {
    if (room && (id === roomId || (id === null && room.isOwner))) roomUnavailable();
  }

  management.initialize(sync.roomLink, roomsDeleted, () => {
    if (room?.isOwner) mapLibrary.refresh();
  });

  copyInviteButton.addEventListener("click", async () => {
    const activeRoom = room;
    try {
      const code = await activeRoom.invite();
      if (room !== activeRoom) return;
      inviteLink.value = sync.roomLink(roomId, code);
      try {
        await navigator.clipboard.writeText(inviteLink.value);
        if (room === activeRoom) status.textContent = "Player invite copied.";
      } catch {
        if (room !== activeRoom) return;
        inviteLink.hidden = false;
        inviteLink.focus();
        inviteLink.select();
      }
    } catch (error) {
      if (room === activeRoom) showError(error);
    }
  });

  async function startRoom(expectedId) {
    const request = ++roomRequest;
    roomStatus.textContent = "Joining shared room…";
    emptyBoard.textContent = "Loading shared board…";
    try {
      const opened = await sync.open(roomId, roomInvite, expectedId);
      if (request !== roomRequest) {
        opened.close();
        return;
      }
      room = opened;
      boardTools.hidden = !room.isOwner;
      if (roomInvite && roomUrl.hash) {
        roomUrl.hash = "";
        history.replaceState(null, "", roomUrl);
      }
      mapInput.disabled = !room.isOwner;
      if (room.isOwner) mapLibrary.open(room.mapLibrary, useSavedMap);
      applyGridButton.hidden = !room.isOwner;
      copyInviteButton.hidden = !room.isOwner;
      if (!room.isOwner) emptyBoard.textContent = "Waiting for the DM to upload a map.";
      else emptyBoard.textContent = "Open Maps to upload a base map.";
      boardHelp.textContent = room.isOwner ? dmBoardHelp : "Drag a token or focus one and use the arrow keys.";
      const role = room.isOwner ? "DM" : "Player";
      visibility.open(room);
      applyRoomState(room.initial);
      measurements.open(room.watchMeasurements);
      roomStatus.textContent = `${role} · Connecting`;
      room.watch(applyRoomState, (connectionStatus) => {
        roomStatus.textContent = `${role} · ${connectionStatus}`;
      }, roomUnavailable, visibility.refresh, visibility.rosterChanged);
      window.VttChat.open(room.chat);
      if (room.isOwner) {
        management.setCurrentRoom(roomId, async () => {
          const activeRoom = room;
          const next = await activeRoom.clearChat();
          if (room === activeRoom) applyRoomState(next);
        });
      }
    } catch (error) {
      if (request !== roomRequest) return;
      roomStatus.textContent = "Could not join with this account. Check the player invite or sign in to the DM account.";
      emptyBoard.textContent = error.message || "Shared board unavailable.";
    }
  }

  sync.auth.watch((user, previous) => {
    // The initial room open already handles a restored session or a newly created guest.
    if (previous === undefined || user?.id === previous?.id || (!previous && user?.is_anonymous)) return;
    closeSharedRoom(user ? "Loading shared board…" : "Sign in through Account to return to this room.");
    if (user) startRoom(user.id);
    else roomStatus.textContent = "Signed out of the shared room.";
    management.accountChanged(user);
  });

  new ResizeObserver(([{ contentRect }]) => {
    renderGrid(contentRect.width);
    measurements.resize(contentRect.width, contentRect.height);
    visibility.resize(contentRect.width, contentRect.height);
  }).observe(board);
  startRoom();
})();
