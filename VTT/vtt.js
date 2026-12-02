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
  const collisionOverrideButton = document.getElementById("wall-collision-override");
  const board = document.getElementById("board");
  const viewport = document.getElementById("board-viewport");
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
  const collisionGeometry = window.VttMovementCollision;
  const mapLibrary = window.VttMapLibrary;
  const management = window.VttManagement;
  const mapLayout = window.VttMapLayout;
  const mapMedia = mapLayout.createRenderer(mapPlayback, mediaRetry, mediaStatus);
  const attachments = window.VttAttachments.create(sendChange, mapLibrary.refresh, () => {
    cancelDrag();
    visibility.exitEditing();
  });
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
  let collision;
  let collisionOverride = false;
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
    onCollisionConfig: updateCollisionConfig,
    worldUnits: pixels => pixels / camera.view.scale,
    onConcealed(element) {
      if (document.activeElement === element) viewport.focus({ preventScroll: true });
      if (drag?.element === element) cancelDrag();
      if (!canEditBoard() && selectedToken === element) {
        if (status.textContent === element.getAttribute("aria-label")) status.textContent = "";
        clearTokenSelection();
      }
    },
    setEditing(active) {
      if (active) cancelDrag();
      measurements.setBlocked(active);
    },
  });
  const movement = window.VttTokenMotion.create({
    getToken: id => tokens.get(sharedTokens.get(id)),
    radius: movementRadius,
    paint(id, point, continuous) {
      const element = sharedTokens.get(id);
      const token = tokens.get(element);
      if (area && token?.center) positionToken(element, token, point);
      visibility.moveToken(id, point, continuous);
    },
  });
  const camera = window.VttCamera.create({
    viewport, world: board,
    canNavigate: () => !drag && !measurements.captured && !visibility.captured,
    canDoubleZoom: () => !measurements.active && !visibility.editing,
    onResize: cancelViewportStroke,
    paint(view) {
      renderGrid(view);
      visibility.project(view);
      measurements.project(view);
    },
  });

  function canEditBoard() {
    return Boolean(room?.isOwner);
  }

  function movementRadius(token) {
    return collisionGeometry.radius(grid.size, token.size);
  }

  function renderCollisionOverride() {
    collisionOverrideButton.hidden = !canEditBoard() || !collision?.enabled;
    collisionOverrideButton.setAttribute("aria-pressed", String(collisionOverride));
    collisionOverrideButton.textContent = collisionOverride ? "Wall collision override active" : "Override wall collision";
  }

  function updateCollisionConfig() {
    if (!roomState) return;
    const revision = Number(roomState.collision_revision ?? 0);
    if (collision?.revision === revision) return;
    if (collision) {
      if (drag) {
        cancelDrag();
        status.textContent = "Wall collision changed. Start the move again.";
      }
      for (const token of tokens.values()) clearPendingMove(token);
      collisionOverride = false;
    }
    const config = visibility.collisionConfig(revision, Number(roomState.visibility_revision ?? 0));
    const enabled = config?.settings.solidWallCollision === true;
    collision = config && { revision, enabled, walls: enabled ? collisionGeometry.prepare(config.barriers) : [] };
    movement.setCollision(collision);
    renderCollisionOverride();
  }

  collisionOverrideButton.addEventListener("click", () => {
    if (!canEditBoard() || !collision?.enabled) return;
    cancelDrag();
    collisionOverride = !collisionOverride;
    for (const token of tokens.values()) {
      if (!token.moving?.queued) continue;
      token.moving.queued = null;
      movement.show(token.id, token.moving.point);
    }
    renderCollisionOverride();
  });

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

  function positionToken(element, token, point) {
    const { x, y } = point ?? token.center;
    element.style.setProperty("--token-x", String((x - area.left) / area.width * 100));
    const dx = (x - token.center.x) / area.width * 100;
    const dy = (y - token.center.y) / area.width * 100;
    element.style.transform = point ? `translate(calc(-50% + ${dx}cqw), calc(-50% + ${dy}cqw))` : "";
    element.classList.toggle("is-moving", Boolean(point));
  }

  function renderToken(element, token, lines = axes()) {
    const { x, y, diameter } = tokenPosition(token, lines);
    token.center = { x: x + area.left, y: y + area.top };
    element.style.setProperty("--token-base-x", String(x / area.width * 100));
    element.style.top = `${y / area.height * 100}%`;
    positionToken(element, token, movement.position(token.id));
    const width = diameter * (token.size ?? 100) / area.width;
    const edgeLimit = Math.min(x, area.width - x, y, area.height - y) * 200 / area.width;
    element.style.width = `min(${width}%, ${edgeLimit}%)`;
    const column = token.column - lines[0].first + 1;
    const row = token.row - lines[1].first + 1;
    element.setAttribute("aria-label", `${token.label}, column ${column}, row ${row}`);
  }

  function renderGrid(view = camera.view) {
    if (!area || view?.area !== area) return;
    const lines = axes();
    const { fit, magnification } = view;
    if (renderedGrid?.lines === lines && renderedGrid.fit === fit && renderedGrid.magnification === magnification) return;
    const [columns, rows] = lines;
    const step = grid.size * fit;
    board.classList.toggle("is-grid-dense", step * magnification < 2);
    board.style.setProperty("--grid-step", `${step}px`);
    board.style.setProperty("--grid-line", `${Math.min(1 / magnification, step / 5)}px`);
    board.style.setProperty("--grid-x", `${(columns.origin % grid.size) * fit}px`);
    board.style.setProperty("--grid-y", `${(rows.origin % grid.size) * fit}px`);
    renderedGrid = { lines, fit, magnification };
  }

  function releaseDrag() {
    if (!drag) return;
    const active = drag;
    drag = null;
    if (active.frame) cancelAnimationFrame(active.frame);
    active.element.classList.remove("is-dragging");
    if (board.hasPointerCapture(active.pointerId)) board.releasePointerCapture(active.pointerId);
    return active;
  }

  function cancelDrag() {
    const active = releaseDrag();
    if (active) movement.clearLocal(active.id);
  }

  function cancelViewportStroke() {
    const active = releaseDrag();
    if (active) movement.clearLocal(active.id, false);
    measurements.cancelStroke();
    visibility.cancelStroke();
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
    cancelViewportStroke();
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
    for (const token of tokens.values()) clearPendingMove(token);
    movement.setBoard(null);
    measurements.setGrid(null);
    leaveMapFullscreen();
    if (appearance.open) appearance.close();
    mapRequest++;
    maps = [];
    area = null;
    camera.setBoard(null);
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
    clearTokenSelection();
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
    mapControls.hidden = false;
    emptyBoard.hidden = true;
    board.hidden = false;
    boardHelp.hidden = false;
    gridSettings.disabled = !canEditBoard();
    labelInput.disabled = !canEditBoard();
    addButton.disabled = !canEditBoard();
    camera.setBoard(area);
  }

  async function useSavedMap(entry) {
    if (!canEditBoard() || entry.path === roomState?.map?.path) return;
    cancelDrag();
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
    if (selectedToken === element || element.inert || board.inert) return;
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

  function clearTokenSelection() {
    selectedToken?.setAttribute("aria-pressed", "false");
    selectedToken = null;
    visibility.selectToken(null);
    imageLabel.textContent = "Select a token";
    tokenSizeInput.value = 100;
    tokenMenu.hidden = true;
    tokenMenu.open = false;
    imageSettings.disabled = true;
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

  function clearPendingMove(token, committed = false) {
    if (!token.moving) return;
    window.clearTimeout(token.moving.timeout);
    token.moving = null;
    movement.clearLocal(token.id, !committed);
  }

  function finishMove(element, pending) {
    const token = tokens.get(element);
    if (token?.moving !== pending) return;
    clearPendingMove(token, true);
    if (pending.queued) moveToken(element, pending.queued.column, pending.queued.row, pending.queued);
    else status.textContent = element.getAttribute("aria-label");
  }

  function cellCenter(column, row) {
    const { x, y } = tokenPosition({ column, row }, axes());
    return { x: x + area.left, y: y + area.top };
  }

  function reportBlockedMove(token) {
    status.textContent = canEditBoard() && collisionGeometry.overlaps(token.center, collision.walls, movementRadius(token))
      ? "This token overlaps a solid wall. Move it outward or use Override wall collision to reposition it."
      : "A solid wall blocks this move.";
  }

  async function moveToken(element, column, row, { pointerDrag, path, override = collisionOverride } = {}) {
    const token = tokens.get(element);
    if (!token || !canMoveToken(element) || token.moving?.pointer) return;
    const from = token.moving?.queued ?? token.moving ?? token;
    if (!from.anchor && from.column === column && from.row === row) {
      if (pointerDrag) movement.clearLocal(token.id);
      return;
    }

    const point = cellCenter(column, row);
    if (collision.enabled && !override) {
      const radius = movementRadius(token);
      if (!path) {
        const start = from.point ?? token.center;
        if (!collisionGeometry.canTravel(start, point, collision.walls, radius)) {
          reportBlockedMove(token);
          return;
        }
        path = from.path && token.moving?.queued === from ? from.path : [start];
        if (!collisionGeometry.append(path, point, collision.walls, radius)) return;
      }
      if (!token.moving && !collisionGeometry.validPath(path, token.center, point, collision.walls, radius, area)) {
        if (pointerDrag) movement.clearLocal(token.id);
        reportBlockedMove(token);
        return;
      }
    }
    if (token.moving) {
      token.moving.queued = { column, row, point, path, override };
      movement.show(token.id, point);
      return;
    }

    const pending = { column, row, point, pointer: Boolean(pointerDrag) };
    token.moving = pending;
    if (pointerDrag) movement.drop(token.id, point, path);
    else movement.show(token.id, point);
    pending.timeout = window.setTimeout(() => {
      if (token.moving !== pending) return;
      clearPendingMove(token);
      status.textContent = "The move timed out. Waiting for room sync.";
    }, 8000);
    try {
      const exploration = visibility.explorationPatch(token.id, point, pointerDrag?.memoryEpoch ?? token.memoryEpoch);
      const result = await sendChange("move", {
        id: token.id, column, row,
        geometryVersion: pointerDrag?.version ?? Number(roomState.geometry_version),
        moveRevision: token.moveRevision,
        collisionRevision: collision.revision,
        ...(override ? { collisionOverride: true } : {}),
        ...(path ? { path } : {}),
        ...(exploration ? { exploration } : {}),
      }, error => {
        if (token.moving !== pending) return;
        clearPendingMove(token);
        showError(error);
      });
      if (tokens.get(element) === token) visibility.moveResult(result);
    } catch {
      return;
    }
    finishMove(element, pending);
  }

  function canMoveToken(element) {
    return room && area && collision && !measurements.active && !visibility.editing &&
      !board.classList.contains("is-visibility-loading") && !element.classList.contains("is-visibility-hidden");
  }

  tokenLayer.addEventListener("keydown", (event) => {
    const token = tokens.get(event.target);
    if (!token || drag || !canMoveToken(event.target) || !Object.hasOwn(directions, event.key)) return;
    event.preventDefault();
    const from = token.moving?.queued ?? token.moving ?? token;
    const [dx, dy] = directions[event.key];
    const [columns, rows] = axes();
    moveToken(event.target, clamp(from.column + dx, columns.first, columns.last),
      clamp(from.row + dy, rows.first, rows.last));
  });

  function pointerPosition(event) {
    return camera.screenToWorld(event) ?? { x: NaN, y: NaN };
  }

  function measurementPoint(point, snap) {
    const x = clamp(point.x - area.left, 0, area.width);
    const y = clamp(point.y - area.top, 0, area.height);
    if (snap === "free") return { x: x + area.left, y: y + area.top };
    const [columns, rows] = axes();
    const [left, right] = cellBounds(cellAt(x, columns), columns);
    const [top, bottom] = cellBounds(cellAt(y, rows), rows);
    if (snap === "center") return { x: (left + right) / 2 + area.left, y: (top + bottom) / 2 + area.top };
    const edgeX = x - left <= right - x ? left : right;
    const edgeY = y - top <= bottom - y ? top : bottom;
    return Math.abs(x - edgeX) <= Math.abs(y - edgeY)
      ? { x: edgeX + area.left, y: y + area.top } : { x: x + area.left, y: edgeY + area.top };
  }

  tokenLayer.addEventListener("pointerdown", (event) => {
    const element = event.target;
    const token = tokens.get(element);
    if (!token || token.moving || drag || !canMoveToken(element) || event.button !== 0 || event.isPrimary === false) return;
    const pointer = pointerPosition(event);
    if (!Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) return;
    const center = collision.enabled ? token.center : movement.position(token.id) ?? token.center;
    const override = collisionOverride;
    event.preventDefault();
    board.setPointerCapture(event.pointerId);
    selectToken(element);
    element.focus({ preventScroll: true });
    drag = {
      element, id: token.id, version: Number(roomState.geometry_version),
      point: center, override,
      path: collision.enabled && !override ? [center] : undefined,
      radius: movementRadius(token),
      memoryEpoch: token.memoryEpoch,
      pointerId: event.pointerId,
      startX: event.clientX, clientX: event.clientX,
      startY: event.clientY, clientY: event.clientY,
      offsetX: center.x - pointer.x,
      offsetY: center.y - pointer.y,
    };
    movement.begin(token.id, center, override);
    element.classList.add("is-dragging");
  });

  function dragPosition(active, event = active) {
    const { x, y } = pointerPosition(event);
    return {
      x: clamp(x + active.offsetX, area.left, area.right),
      y: clamp(y + active.offsetY, area.top, area.bottom),
    };
  }

  function resolveDrag(active, desired) {
    if (!active.path) return active.point = desired;
    for (const point of collisionGeometry.slide(active.point, desired, collision.walls, active.radius, area)) {
      if (!collisionGeometry.append(active.path, point, collision.walls, active.radius)) break;
      active.point = point;
    }
    return active.point;
  }

  function snappedDrag(active) {
    const [columns, rows] = axes();
    const cell = point => ({ column: cellAt(point.x - area.left, columns), row: cellAt(point.y - area.top, rows) });
    const preferred = cell(active.point);
    if (!active.path) return preferred;
    if (active.path.length === 1) return;

    function candidate({ column, row }, path) {
      const point = cellCenter(column, row);
      if (!collisionGeometry.canTravel(path.at(-1), point, collision.walls, active.radius)) return;
      const route = path.slice();
      if (collisionGeometry.append(route, point, collision.walls, active.radius)) return { column, row, path: route };
    }

    const snap = candidate(preferred, active.path);
    if (snap) return snap;
    const nearby = [];
    for (let row = Math.max(rows.first, preferred.row - 1); row <= Math.min(rows.last, preferred.row + 1); row++) {
      for (let column = Math.max(columns.first, preferred.column - 1); column <= Math.min(columns.last, preferred.column + 1); column++) {
        const point = cellCenter(column, row);
        nearby.push({ column, row, distance: Math.hypot(point.x - active.point.x, point.y - active.point.y) });
      }
    }
    nearby.sort((a, b) => a.distance - b.distance);
    for (const cell of nearby) {
      const snap = candidate(cell, active.path);
      if (snap) return snap;
    }
    for (let length = active.path.length - 1; length > 1; length--) {
      const path = active.path.slice(0, length);
      const snap = candidate(cell(path.at(-1)), path);
      if (snap) return snap;
    }
  }

  function scheduleDrag() {
    if (!drag || drag.frame) return;
    const active = drag;
    active.frame = requestAnimationFrame(() => {
      if (drag !== active) return;
      active.frame = 0;
      const point = dragPosition(active);
      if (Number.isFinite(point.x) && Number.isFinite(point.y)) {
        movement.drag(active.id, resolveDrag(active, point), active.path);
      }
    });
  }

  window.addEventListener("pointermove", (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    if (event.pointerType === "mouse" && !(event.buttons & 1)) {
      cancelDrag();
      return;
    }
    drag.clientX = event.clientX;
    drag.clientY = event.clientY;
    drag.moved ||= Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) >= 3;
    scheduleDrag();
  });

  window.addEventListener("pointerup", (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    const active = releaseDrag();
    const point = dragPosition(active, event);
    if (!canMoveToken(active.element) || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      (!active.moved && Math.hypot(event.clientX - active.startX, event.clientY - active.startY) < 3)) {
      movement.clearLocal(active.id);
      return;
    }
    resolveDrag(active, point);
    const snap = snappedDrag(active);
    if (!snap) {
      movement.clearLocal(active.id);
      reportBlockedMove(tokens.get(active.element));
      return;
    }
    moveToken(active.element, snap.column, snap.row, { pointerDrag: active, path: snap.path, override: active.override });
  });

  window.addEventListener("pointercancel", (event) => {
    if (event.pointerId === drag?.pointerId) cancelDrag();
  });
  board.addEventListener("lostpointercapture", event => {
    if (event.pointerId === drag?.pointerId && !board.hasPointerCapture(event.pointerId)) cancelDrag();
  });
  window.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !drag) return;
    event.preventDefault();
    event.stopPropagation();
    cancelDrag();
  }, true);
  window.addEventListener("blur", cancelDrag);
  window.addEventListener("pagehide", cancelDrag);
  window.addEventListener("scroll", scheduleDrag, { capture: true, passive: true });
  document.addEventListener("dragstart", cancelDrag);
  document.addEventListener("visibilitychange", () => { if (document.hidden) cancelDrag(); });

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
    if (geometryChanged) {
      cancelDrag();
      for (const token of tokens.values()) clearPendingMove(token);
    }
    roomState = next;
    updateCollisionConfig();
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
        camera.setBoard(null);
        movement.setBoard(null, version);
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
    movement.setBoard(area, version);
    if (!area) {
      visibility.update(visibilityScene);
      return;
    }
    if (geometryChanged) attachments.update(room, maps, version);
    if (geometryChanged || scaleChanged) {
      measurements.setGrid({ ...area, version, cellSize: grid.size, feetPerCell });
    }

    const lines = axes();
    for (const [id, element] of sharedTokens) {
      if (Object.hasOwn(next.tokens, id)) continue;
      if (drag?.element === element) cancelDrag();
      const token = tokens.get(element);
      clearPendingMove(token);
      movement.reconcile(id);
      token.imageRequest++;
      token.imagePath = null;
      setPortrait(element, token, null);
      if (selectedToken === element) clearTokenSelection();
      element.remove();
      sharedTokens.delete(id);
      tokens.delete(element);
    }
    const completedMoves = [];
    for (const [id, latest] of Object.entries(next.tokens)) {
      let element = sharedTokens.get(id);
      if (!element) {
        element = makeToken({ id, label: latest.label, image: null, imagePath: null, imageRequest: 0, moveRevision: 0 }, latest.color);
        sharedTokens.set(id, element);
      }
      const token = tokens.get(element);
      const positionChanged = token.column !== latest.column || token.row !== latest.row ||
        token.anchor?.x !== latest.anchor?.x || token.anchor?.y !== latest.anchor?.y;
      const moveRevision = Number(latest.moveRevision ?? 0);
      const moved = positionChanged || token.moveRevision !== moveRevision;
      const size = latest.size ?? 100;
      const sizeChanged = (token.size ?? 100) !== size;
      token.column = latest.column;
      token.row = latest.row;
      token.anchor = latest.anchor;
      token.size = size;
      token.moveRevision = moveRevision;
      token.memoryEpoch = Number(latest.memoryEpoch ?? 0);
      if (moved) {
        if (drag?.element === element) cancelDrag();
        movement.reconcile(id);
        const pending = token.moving;
        if (pending) {
          if (!token.anchor && token.column === pending.column && token.row === pending.row) {
            completedMoves.push([element, pending]);
          } else {
            clearPendingMove(token);
          }
        }
      }
      if (sizeChanged) {
        if (collision?.enabled) {
          if (drag?.element === element) cancelDrag();
          clearPendingMove(token);
          movement.reconcile(id);
        }
        if (selectedToken === element) setTokenSizeInput(token);
      }
      if (token.imagePath !== latest.imagePath) {
        token.imagePath = latest.imagePath;
        setPortrait(element, token, null);
        if (token.imagePath) loadSharedPortrait(element, token, token.imagePath);
      }
      if (layoutChanged || gridChanged || positionChanged || sizeChanged || !token.center) {
        renderToken(element, token, lines);
      }
      visibilityTokens.push({
        id, element, ...token.center, vision: latest.vision ?? visibility.defaultVision,
        assignedUserId: latest.assignedUserId ?? null,
        memoryEpoch: token.memoryEpoch, memoryRevision: Number(latest.memoryRevision ?? 0),
      });
    }
    visibility.update({ ...visibilityScene, area });
    for (const [element, pending] of completedMoves) finishMove(element, pending);
  }

  async function sendChange(action, data, onRejected) {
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
      if (room === activeRoom) {
        onRejected?.(error);
        await activeRoom.read().then(applyIfOpen).catch(() => {});
      }
      throw error;
    }
  }

  function closeSharedRoom(message) {
    roomRequest++;
    cancelDrag();
    movement.close();
    camera.close();
    room?.close();
    room = null;
    roomState = null;
    collision = undefined;
    collisionOverride = false;
    renderCollisionOverride();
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
      camera.open(roomId, room.userId);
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
      movement.open(room.watchTokenMovement);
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
    camera.resize(contentRect.width, contentRect.height);
  }).observe(viewport);
  startRoom();
})();
