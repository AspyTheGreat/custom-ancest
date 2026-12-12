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
  const deleteTokenButton = document.getElementById("delete-token");
  const tokenSizeInput = document.getElementById("token-size");
  const mapWorkspace = document.getElementById("map-workspace");
  const mapControls = document.getElementById("map-controls");
  const fullscreenButton = document.getElementById("map-fullscreen");
  const collisionOverrideButton = document.getElementById("wall-collision-override");
  const offMapForm = document.getElementById("off-map-settings");
  const offMapEnabled = document.getElementById("off-map-enabled");
  const offMapCells = document.getElementById("off-map-cells");
  const offMapStatus = document.getElementById("off-map-status");
  const extendedGrid = document.getElementById("off-map-grid");
  const extendedToggle = document.getElementById("off-map-grid-toggle");
  const focusTokenButton = document.getElementById("off-map-focus");
  const offMapList = document.getElementById("off-map-list");
  const offMapListItems = document.getElementById("off-map-list-items");
  const offMapIndicators = document.getElementById("off-map-indicators");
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
  const battlefield = window.VttBattlefieldGrid;
  const { cellAt, cellBounds } = battlefield;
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
  let movementArea;
  let offMapFrame;
  let offMapScale;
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
  const chronicles = window.VttChronicles.create({ captureMap });
  const characters = window.VttCharacters?.create(sendChange, {
    rollInitiative: (tokenId, reference, revision) => turnTracker.rollSheet(tokenId, reference, revision),
  });
  const turnTracker = window.VttTurnTracker.create({
    sendChange, inspectToken: inspectTrackedToken, focusToken: focusTrackedToken,
    openToken: characters && (id => inspectTrackedToken(id).visible && characters.openToken(id)),
    unrestricted: () => visibility.unrestricted,
    beforeCombatStart: () => chronicles.prepareCombatStart(),
    afterCombatStart: () => chronicles.refresh(true),
    beforeCombatEnd: () => chronicles.prepareCombatEnd(),
    afterCombatEnd: () => chronicles.afterCombatEnd(),
  });
  const measurements = window.VttMeasurements.create({
    pointerPosition,
    snapPoint: measurementPoint,
    tokenPoint: measurementTokenPoint,
    cancelTokenDrag: cancelDrag,
  });
  const visibility = window.VttVisibility.create({
    pointerPosition, applyRoomState, sendChange,
    onCollisionConfig: updateCollisionConfig,
    onViewChange: turnTracker.visibilityChanged,
    onTokenVisibility(element, hidden) {
      if (element === board) offMapIndicators.inert = hidden;
      if (hidden) {
        if (element === board) offMapList.hidden = true;
        else tokens.get(element)?.offMapListButton?.remove();
      }
      scheduleOffMapDisplay();
      turnTracker.visibilityChanged();
    },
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
    canDoubleZoom: event => !measurements.active && !visibility.editing && !tokenAtPointer(event),
    onResize: cancelViewportStroke,
    paint(view) {
      renderGrid(view);
      paintExtendedGrid(view);
      if (area && view?.area === area) {
        offMapIndicators.style.width = board.style.width;
        offMapIndicators.style.height = board.style.height;
        offMapIndicators.style.transform = board.style.transform;
        offMapIndicators.style.setProperty("--camera-unit", String(1 / view.magnification));
        if (board.classList.contains("is-grid-extended") !== view.extended) {
          board.classList.toggle("is-grid-extended", view.extended);
          for (const [element, token] of tokens) positionToken(element, token, movement.position(token.id));
        }
        if (offMapFrame || offMapScale !== view.scale) renderOffMapDisplay();
      }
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

  function axes() {
    return gridAxes ??= battlefield.axes(area, grid);
  }

  function tokenPosition(token, [columns, rows]) {
    const [left, right] = cellBounds(token.column, columns, area.left);
    const [top, bottom] = cellBounds(token.row, rows, area.top);
    return {
      x: token.anchor ? token.anchor.x - area.left : (left + right) / 2,
      y: token.anchor ? token.anchor.y - area.top : (top + bottom) / 2,
      diameter: Math.min(right - left, bottom - top) * 0.78,
    };
  }

  function positionToken(element, token, point) {
    const position = point ?? token.center;
    const { x, y } = position;
    const offMap = !battlefield.contains(area, position);
    const proxy = offMap && !camera.view?.extended;
    const wasProxy = element.classList.contains("is-off-map-proxy");
    const wasOffMap = token.offMap;
    element.classList.toggle("is-off-map-proxy", proxy);
    const layer = proxy ? offMapIndicators : tokenLayer;
    if (element.parentElement !== layer) {
      const focused = document.activeElement === element;
      layer.append(element);
      if (focused) element.focus({ preventScroll: true });
    }
    if (offMap || wasProxy || wasOffMap !== offMap) scheduleOffMapDisplay();
    token.offMap = offMap;
    if (proxy) return;
    if (wasProxy) {
      element.style.left = "";
      element.style.top = `${(token.center.y - area.top) / area.height * 100}%`;
    }
    if (!offMap && wasOffMap) {
      token.offMapListButton?.remove();
      element.setAttribute("aria-label", token.gridLabel);
    }
    if (!offMap) element.title = token.label;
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
    element.style.setProperty("--token-width", edgeLimit > 0 ? `min(${width}%, ${edgeLimit}%)` : `${width}%`);
    const column = token.column - lines[0].first + 1;
    const row = token.row - lines[1].first + 1;
    token.gridLabel = `${token.label}, column ${column}, row ${row}`;
    element.setAttribute("aria-label", token.gridLabel);
  }

  function paintExtendedGrid(view) {
    extendedGrid.hidden = !view?.extended;
    if (!view?.extended) return;
    const { navigation, scale } = view;
    const start = window.VttCamera.worldToViewport(view, { x: navigation.left, y: navigation.top });
    const end = window.VttCamera.worldToViewport(view, { x: navigation.right, y: navigation.bottom });
    const left = Math.max(0, start.x), top = Math.max(0, start.y);
    const step = grid.size * scale;
    const [columns, rows] = axes();
    extendedGrid.style.inset = `${top}px ${Math.max(0, view.width - end.x)}px ${Math.max(0, view.height - end.y)}px ${left}px`;
    extendedGrid.style.backgroundSize = `${step}px ${step}px`;
    extendedGrid.style.backgroundPosition = `${(view.x + columns.origin * scale - left) % step}px ${(view.y + rows.origin * scale - top) % step}px`;
    extendedGrid.classList.toggle("is-grid-dense", step < 2);
  }

  function scheduleOffMapDisplay() {
    if (!offMapFrame) offMapFrame = requestAnimationFrame(renderOffMapDisplay);
  }

  const distanceFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

  function renderOffMapDisplay() {
    if (offMapFrame) cancelAnimationFrame(offMapFrame);
    offMapFrame = undefined;
    const view = camera.view;
    if (!area || view?.area !== area) return;
    offMapScale = view.scale;
    const [columns, rows] = axes();
    const placed = new Map();
    const visible = new Set();
    const slotWidth = 96 / view.scale;
    const slotHeight = 26 / view.scale;
    const across = Math.max(1, Math.floor(area.width / slotWidth));
    const down = Math.max(1, Math.floor(area.height / slotHeight));
    const insetX = Math.min(area.width / 2, slotWidth / 2);
    const insetY = Math.min(area.height / 2, slotHeight / 2);
    const slotColumn = x => Math.min(across - 1, Math.floor(x / slotWidth));
    const slotRow = y => Math.min(down - 1, Math.floor(y / slotHeight));
    const slotCount = Math.min(across * down, 512);
    let nextSlot = 0;

    function overlaps(candidate) {
      const col = slotColumn(candidate.x);
      const row = slotRow(candidate.y);
      if (placed.has(row * across + col)) return true;
      for (let y = Math.max(0, row - 1); y <= Math.min(down - 1, row + 1); y++) {
        for (let x = Math.max(0, col - 1); x <= Math.min(across - 1, col + 1); x++) {
          const other = placed.get(y * across + x);
          if (other && Math.abs(other.x - candidate.x) < slotWidth * 0.96 &&
            Math.abs(other.y - candidate.y) < slotHeight * 0.85) return true;
        }
      }
      return false;
    }

    for (const [element, token] of tokens) {
      if (!token.offMap || element.inert || board.inert) continue;
      const point = movement.position(token.id) ?? token.center;
      const { x, y, col, row } = battlefield.displacement(point, area, [columns, rows]);
      const parts = [x && `${Math.abs(x)}${x < 0 ? "W" : "E"}`, y && `${Math.abs(y)}${y < 0 ? "N" : "S"}`].filter(Boolean);
      const offset = parts.length === 2 ? parts.join(" / ") : parts[0]?.replace(/([NSEW])$/, " $1") ?? "";
      const relativeX = point.x - area.left;
      const relativeY = point.y - area.top;
      const nearestX = battlefield.nearestMapCellCenter(relativeX, columns);
      const nearestY = battlefield.nearestMapCellCenter(relativeY, rows);
      const feet = Math.hypot(relativeX - nearestX, relativeY - nearestY) / grid.size * (grid.feetPerCell ?? defaultFeetPerCell);
      const description = `${token.label}, global column ${col}, row ${row}. Off map ${offset} (cells). ${distanceFormat.format(feet)} ft from the nearest map cell center.`;
      if (token.indicator.textContent !== offset) token.indicator.textContent = offset;
      if (element.title !== description) element.title = description;
      if (element.getAttribute("aria-label") !== description) element.setAttribute("aria-label", description);
      visible.add(token.id);
      if (!token.offMapListButton) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tile";
        button.addEventListener("click", () => {
          if (element.inert || board.inert || !tokens.has(element)) return;
          selectToken(element);
          focusSelectedToken();
        });
        token.offMapListButton = button;
      }
      const listButton = token.offMapListButton;
      const text = `${token.label} · ${offset}`;
      if (listButton.textContent !== text) listButton.textContent = text;
      listButton.title = description;
      if (!listButton.isConnected) offMapListItems.append(listButton);
      if (!element.classList.contains("is-off-map-proxy")) continue;
      const projected = { x: clamp(point.x - area.left, insetX, area.width - insetX),
        y: clamp(point.y - area.top, insetY, area.height - insetY) };
      let position = overlaps(projected) ? null : projected;
      if (!position) {
        // Keep crowded markers on the same edge when there is room to spread out.
        const offsets = y ? across : down;
        for (let step = 1; step <= offsets && !position; step++) {
          for (const sign of [-1, 1]) {
            const candidate = { x: clamp(projected.x + (y ? sign * step * slotWidth : 0), insetX, area.width - insetX),
              y: clamp(projected.y + (y ? 0 : sign * step * slotHeight), insetY, area.height - insetY) };
            if (!overlaps(candidate)) { position = candidate; break; }
          }
        }
        while (nextSlot < slotCount && !position) {
          const slot = nextSlot++;
          const candidate = { x: clamp((slot % across + 0.5) * slotWidth, insetX, area.width - insetX),
            y: clamp((Math.floor(slot / across) + 0.5) * slotHeight, insetY, area.height - insetY) };
          if (!overlaps(candidate)) position = candidate;
        }
      }
      if (position) placed.set(slotRow(position.y) * across + slotColumn(position.x), position);
      else position = projected;
      element.style.left = `${position.x / area.width * 100}%`;
      element.style.top = `${position.y / area.height * 100}%`;
      element.style.transform = "";
    }
    offMapList.hidden = !visible.size;
    extendedToggle.hidden = !roomState.grid.offMapEnabled && !visible.size && !view.extended;
    // Keep the toolbar layout steady between the two clicks of an off-map sheet open.
    focusTokenButton.hidden = !visible.size;
    focusTokenButton.disabled = !selectedToken || !visible.has(tokens.get(selectedToken)?.id);
  }

  function focusSelectedToken() {
    const element = selectedToken;
    const token = tokens.get(element);
    if (!token?.offMap || element.inert || board.inert) return;
    if (camera.focusAt(movement.position(token.id) ?? token.center)) element.focus({ preventScroll: true });
  }

  function inspectTrackedToken(id) {
    const element = sharedTokens.get(id);
    const visible = Boolean(area && element && !element.inert && !board.inert);
    return { visible, portrait: tokens.get(element)?.image?.src };
  }

  function focusTrackedToken(id) {
    if (!inspectTrackedToken(id).visible) return;
    const element = sharedTokens.get(id);
    const token = tokens.get(element);
    selectToken(element);
    camera.focusAt(movement.position(id) ?? token.center);
  }

  focusTokenButton.addEventListener("click", focusSelectedToken);

  offMapForm.addEventListener("submit", async event => {
    event.preventDefault();
    const submit = event.submitter ?? offMapForm.querySelector("button");
    if (!canEditBoard() || !roomState || submit.disabled || !offMapForm.reportValidity()) return;
    const activeRoom = room;
    submit.disabled = true;
    try {
      await sendChange("off_map", { enabled: offMapEnabled.checked, cells: offMapCells.valueAsNumber,
        geometryVersion: Number(roomState.geometry_version) });
      if (room !== activeRoom) return;
      const stranded = [...tokens.values()].filter(token => area && !battlefield.contains(movementArea, token.center)).length;
      offMapStatus.textContent = stranded ? `${stranded} ${stranded === 1 ? "token can" : "tokens can"} only move back toward the permitted battlefield.` : "Movement bounds saved.";
    } catch (error) {
      if (room === activeRoom) offMapStatus.textContent = error.message === "Unknown board action."
        ? "Run the updated VTT/supabase.sql to enable off-map settings." : error.message;
    } finally {
      submit.disabled = false;
    }
  });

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

  async function captureMap() {
    if (!area || board.hidden || !camera.view) return null;
    const bounds = viewport.getBoundingClientRect();
    if (!(bounds.width > 0) || !(bounds.height > 0)) return null;
    const scale = Math.min(1, 1600 / bounds.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bounds.width * scale));
    canvas.height = Math.max(1, Math.round(bounds.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot capture the battlefield image.");
    context.scale(scale, scale);
    context.fillStyle = getComputedStyle(viewport).backgroundColor || "#171124";
    context.fillRect(0, 0, bounds.width, bounds.height);

    function destination(element) {
      const rect = element.getBoundingClientRect();
      return [rect.left - bounds.left, rect.top - bounds.top, rect.width, rect.height];
    }

    for (const layer of document.querySelectorAll("#map-layers .vtt-map-media")) {
      const style = getComputedStyle(layer);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const ready = layer instanceof HTMLVideoElement ? layer.readyState >= 2 : layer.complete && layer.naturalWidth > 0;
      if (ready) context.drawImage(layer, ...destination(layer));
    }

    const view = camera.view;
    const [columns, rows] = axes();
    const step = grid.size * view.scale;
    if (step >= 2) {
      context.save();
      context.strokeStyle = gridStyle.color;
      context.globalAlpha = gridStyle.opacity / 100;
      context.lineWidth = Math.min(1 / scale, step / 5);
      context.beginPath();
      const firstColumn = Math.floor((view.visible.left - area.left - columns.origin) / grid.size);
      const lastColumn = Math.ceil((view.visible.right - area.left - columns.origin) / grid.size);
      for (let index = firstColumn; index <= lastColumn; index++) {
        const x = view.x + (columns.origin + index * grid.size) * view.scale;
        context.moveTo(x, 0);
        context.lineTo(x, bounds.height);
      }
      const firstRow = Math.floor((view.visible.top - area.top - rows.origin) / grid.size);
      const lastRow = Math.ceil((view.visible.bottom - area.top - rows.origin) / grid.size);
      for (let index = firstRow; index <= lastRow; index++) {
        const y = view.y + (rows.origin + index * grid.size) * view.scale;
        context.moveTo(0, y);
        context.lineTo(bounds.width, y);
      }
      context.stroke();
      context.restore();
    }

    for (const [element, token] of tokens) {
      if (element.parentElement !== tokenLayer || !inspectTrackedToken(token.id).visible) continue;
      const [x, y, width, height] = destination(element);
      if (token.image?.complete && token.image.naturalWidth > 0) {
        context.save();
        context.beginPath();
        context.arc(x + width / 2, y + height / 2, Math.min(width, height) / 2, 0, Math.PI * 2);
        context.clip();
        context.drawImage(token.image, x, y, width, height);
        context.restore();
      } else {
        context.fillStyle = getComputedStyle(element).getPropertyValue("--token-color") || "#8174ba";
        context.beginPath();
        context.arc(x + width / 2, y + height / 2, Math.min(width, height) / 2, 0, Math.PI * 2);
        context.fill();
      }
      context.strokeStyle = "#fff";
      context.lineWidth = 2;
      context.stroke();
      context.fillStyle = "#fff";
      context.font = "600 12px sans-serif";
      context.textAlign = "center";
      context.textBaseline = "top";
      context.fillText(token.label, x + width / 2, y + height + 2, Math.max(50, width * 2));
    }

    const mask = document.getElementById("visibility-mask");
    if (!mask.hidden && getComputedStyle(mask).display !== "none") {
      context.drawImage(mask, ...destination(mask));
    }
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) throw new Error("The browser could not encode the battlefield screenshot.");
    return new File([blob], `chronicles-${Date.now()}.jpg`, { type: "image/jpeg" });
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
    movementArea = undefined;
    if (offMapFrame) cancelAnimationFrame(offMapFrame);
    offMapFrame = undefined;
    offMapScale = undefined;
    offMapList.hidden = extendedToggle.hidden = focusTokenButton.hidden = true;
    offMapListItems.replaceChildren();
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
    offMapIndicators.replaceChildren();
    tokens.clear();
    sharedTokens.clear();
    clearTokenSelection();
    gridSettings.disabled = true;
    labelInput.disabled = true;
    addButton.disabled = true;
    mapControls.classList.add("is-mapless");
    mapControls.hidden = !room;
    board.hidden = true;
    boardHelp.hidden = true;
    emptyBoard.textContent = message;
    emptyBoard.hidden = false;
    mapStatus.textContent = "";
    status.textContent = "";
  }

  function showMap() {
    mapControls.classList.remove("is-mapless");
    mapControls.hidden = false;
    emptyBoard.hidden = true;
    board.hidden = false;
    boardHelp.hidden = false;
    gridSettings.disabled = !canEditBoard();
    labelInput.disabled = !canEditBoard();
    addButton.disabled = !canEditBoard();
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
    token.indicator = document.createElement("span");
    token.indicator.className = "vtt-token-offset";
    token.indicator.setAttribute("aria-hidden", "true");
    element.append(token.indicator);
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
    const occupied = new Set([...tokens.values()].filter(({ column, row }) =>
      column >= columns.first && column <= columns.last && row >= rows.first && row <= rows.last)
      .map(({ column, row }) => (row - rows.first) * width + column - columns.first));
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
    characters?.selectToken(token.id);
    scheduleOffMapDisplay();
  }

  function clearTokenSelection() {
    selectedToken?.setAttribute("aria-pressed", "false");
    selectedToken = null;
    scheduleOffMapDisplay();
    visibility.selectToken(null);
    characters?.selectToken(null);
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

  viewport.addEventListener("focusin", (event) => {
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
    turnTracker.visibilityChanged();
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

  deleteTokenButton.addEventListener("click", async () => {
    const activeRoom = room;
    const token = tokens.get(selectedToken);
    if (!canEditBoard() || !token || !window.confirm(`Delete ${token.label} from this room?`)) return;
    deleteTokenButton.disabled = true;
    try {
      await sendChange("remove_token", { id: token.id });
      if (room === activeRoom) status.textContent = `Deleted ${token.label}.`;
    } catch (error) {
      if (room === activeRoom) showError(error);
    } finally {
      deleteTokenButton.disabled = false;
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
    const start = from.point ?? token.center;
    if (!battlefield.canTravel(start, point, movementArea)) {
      if (pointerDrag) movement.clearLocal(token.id);
      return;
    }
    if (collision.enabled && !override) {
      const radius = movementRadius(token);
      if (!path) {
        if (!collisionGeometry.canTravel(start, point, collision.walls, radius)) {
          reportBlockedMove(token);
          return;
        }
        path = from.path && token.moving?.queued === from ? from.path : [start];
        if (!collisionGeometry.append(path, point, collision.walls, radius)) return;
      }
      if (!token.moving && (!collisionGeometry.validPath(path, token.center, point, collision.walls, radius,
        battlefield.include(movementArea, token.center)) || path.slice(1).some((next, i) => !battlefield.canTravel(path[i], next, movementArea)))) {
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

  viewport.addEventListener("keydown", (event) => {
    const token = tokens.get(event.target);
    if (!token || drag || !canMoveToken(event.target) || !Object.hasOwn(directions, event.key)) return;
    event.preventDefault();
    const from = token.moving?.queued ?? token.moving ?? token;
    const [dx, dy] = directions[event.key];
    const bounds = battlefield.include(movementArea, from.point ?? token.center);
    const [columns, rows] = battlefield.axes(bounds, grid);
    moveToken(event.target, clamp(from.column + dx, columns.first, columns.last),
      clamp(from.row + dy, rows.first, rows.last));
  });

  function pointerPosition(event) {
    return camera.screenToWorld(event) ?? { x: NaN, y: NaN };
  }

  function measurementPoint(point, snap) {
    const bounds = camera.view?.navigation ?? area;
    const x = clamp(point.x, bounds.left, bounds.right) - area.left;
    const y = clamp(point.y, bounds.top, bounds.bottom) - area.top;
    if (snap === "free") return { x: x + area.left, y: y + area.top };
    const [columns, rows] = axes();
    const [visibleColumns, visibleRows] = battlefield.axes(bounds, grid);
    const [left, right] = cellBounds(cellAt(x + area.left - bounds.left, visibleColumns), columns, area.left);
    const [top, bottom] = cellBounds(cellAt(y + area.top - bounds.top, visibleRows), rows, area.top);
    if (snap === "center") return { x: (left + right) / 2 + area.left, y: (top + bottom) / 2 + area.top };
    const edgeX = x - left <= right - x ? left : right;
    const edgeY = y - top <= bottom - y ? top : bottom;
    return Math.abs(x - edgeX) <= Math.abs(y - edgeY)
      ? { x: edgeX + area.left, y: y + area.top } : { x: x + area.left, y: edgeY + area.top };
  }

  function measurementTokenPoint(event) {
    if (!area || board.inert) return;
    for (const element of document.elementsFromPoint(event.clientX, event.clientY)) {
      const token = tokens.get(element);
      if (token?.offMap && !element.inert && !element.classList.contains("is-visibility-hidden")) {
        return movement.position(token.id) ?? token.center;
      }
    }
  }

  function tokenAtPointer(event) {
    if (board.inert) return;
    if (tokens.has(event.target) && !event.target.inert) return event.target;
    return document.elementsFromPoint(event.clientX, event.clientY).find(element => tokens.has(element) && !element.inert);
  }

  viewport.addEventListener("dblclick", event => {
    if (event.button !== 0 || drag || camera.panning || measurements.active || visibility.editing) return;
    const element = tokenAtPointer(event);
    if (!element || !canMoveToken(element) || !characters?.openToken(tokens.get(element).id)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  viewport.addEventListener("pointerdown", (event) => {
    const element = event.target;
    const token = tokens.get(element);
    if (!token || token.moving || drag || !canMoveToken(element) || event.button !== 0 || event.isPrimary === false) return;
    if (element.classList.contains("is-off-map-proxy")) {
      selectToken(element);
      element.focus({ preventScroll: true });
      return;
    }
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
    const bounds = battlefield.include(movementArea, active.point);
    return {
      x: clamp(x + active.offsetX, bounds.left, bounds.right),
      y: clamp(y + active.offsetY, bounds.top, bounds.bottom),
    };
  }

  function resolveDrag(active, desired) {
    if (!active.path) return active.point = desired;
    const bounds = battlefield.include(movementArea, active.point);
    for (const point of collisionGeometry.slide(active.point, desired, collision.walls, active.radius, bounds)) {
      if (!battlefield.canTravel(active.point, point, movementArea)) break;
      if (!collisionGeometry.append(active.path, point, collision.walls, active.radius)) break;
      active.point = point;
    }
    return active.point;
  }

  function snappedDrag(active) {
    const token = tokens.get(active.element);
    const bounds = battlefield.include(movementArea, token.center);
    const [columns, rows] = battlefield.axes(bounds, grid);
    const cell = point => ({ column: cellAt(point.x - bounds.left, columns), row: cellAt(point.y - bounds.top, rows) });
    const preferred = cell(active.point);
    if (active.path?.length === 1) return;

    function candidate({ column, row }, path) {
      const point = cellCenter(column, row);
      if (!battlefield.canTravel(path?.at(-1) ?? active.point, point, movementArea)) return;
      if (!path) return { column, row };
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
    for (let length = (active.path?.length ?? 0) - 1; length > 1; length--) {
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
      if (active.path) reportBlockedMove(tokens.get(active.element));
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
    const offMapChanged = !previous || next.grid.offMapEnabled !== previous.grid.offMapEnabled ||
      next.grid.offMapCells !== previous.grid.offMapCells;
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
    characters?.update(next);
    turnTracker.update(room, next);
    updateCollisionConfig();
    if (offMapChanged) {
      offMapEnabled.checked = next.grid.offMapEnabled === true;
      offMapCells.value = next.grid.offMapCells ?? 100;
    }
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
    grid = next.grid;
    if (gridChanged) {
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
    if (!area) {
      visibility.update(visibilityScene);
      return;
    }
    if (geometryChanged || offMapChanged || !movementArea) {
      const navigation = battlefield.extend(area, axes(), grid.offMapCells ?? 100);
      movementArea = grid.offMapEnabled ? navigation : area;
      camera.setBoard(area, navigation);
    }
    movement.setBoard(movementArea, version);
    if (geometryChanged) attachments.update(room, maps, version);
    if (geometryChanged || scaleChanged) {
      measurements.setGrid({ ...area, version, cellSize: grid.size, feetPerCell });
    }

    const lines = axes();
    for (const [id, element] of sharedTokens) {
      if (Object.hasOwn(next.tokens, id)) continue;
      if (drag?.element === element) cancelDrag();
      const token = tokens.get(element);
      token.offMapListButton?.remove();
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
    visibility.update({ ...visibilityScene, area,
      extendedSight: grid.offMapEnabled === true || visibilityTokens.some(token => !battlefield.contains(area, token)) });
    scheduleOffMapDisplay();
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
    offMapStatus.textContent = "";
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
    characters?.close();
    turnTracker.close();
    chronicles.close();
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
      mapControls.hidden = false;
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
      characters?.open(room, roomId);
      chronicles.open(room);
      applyRoomState(room.initial);
      measurements.open(room.watchMeasurements);
      movement.open(room.watchTokenMovement);
      roomStatus.textContent = `${role} · Connecting`;
      room.watch(applyRoomState, (connectionStatus) => {
        roomStatus.textContent = `${role} · ${connectionStatus}`;
      }, roomUnavailable, () => {
        visibility.refresh();
        characters?.refresh();
      }, () => {
        visibility.rosterChanged();
        characters?.rosterChanged();
      });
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
