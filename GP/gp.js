// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const roomUrl = new URL(location.href);
  const roomId = roomUrl.searchParams.get("room");
  if (roomId === null) return;

  const mapInput = document.getElementById("map-file");
  const gridSettings = document.getElementById("grid-settings");
  const sizeInput = document.getElementById("cell-size");
  const xInput = document.getElementById("offset-x");
  const yInput = document.getElementById("offset-y");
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
  const image = document.getElementById("map-image");
  const video = document.getElementById("map-video");
  const mapPlayback = document.getElementById("map-playback");
  const mapStatus = document.getElementById("map-status");
  const tokenLayer = document.getElementById("tokens");
  const tokenActions = document.getElementById("token-actions");
  const weaponsActions = document.getElementById("weapons-actions");
  const overrideActions = document.getElementById("override-actions");
  const status = document.getElementById("status");
  const emptyBoard = document.getElementById("empty-board");
  const boardHelp = document.getElementById("board-help");
  const copyInviteButton = document.getElementById("copy-invite");
  const inviteLink = document.getElementById("invite-link");
  const roomStatus = document.getElementById("room-status");

  const colors = ["#c4b5fd", "#7dd3fc", "#86efac", "#fda4af", "#fcd34d"];
  const projectileSpeed = 50;
  const grenadeSpeed = projectileSpeed / 2;
  const grenadeRadiusFeet = 10;
  const feetPerSquare = 5;
  const grenadeRadiusCells = grenadeRadiusFeet / feetPerSquare;
  const smokePuffsPerFrame = 8;
  const fullAutoIntervalMs = 100;
  const continuousBeamIntervalMs = 50;
  const weaponConfigs = {
    "semi-auto": { label: "Semi-auto", capacity: 8, damage: "1d8", ammoPerProjectile: 1 },
    "full-auto": { label: "Full-auto", capacity: 32, damage: "1d4", ammoPerProjectile: 1 },
    grenade: { label: "Grenade", capacity: 4, damage: "2d8", ammoPerProjectile: 1 },
    "laser-burst": { label: "Laser burst", capacity: 70, damage: "1d10", ammoPerProjectile: 10 },
    "continuous-beam": { label: "Continuous beam", capacity: 200, damagePerAmmo: 1, ammoPerProjectile: 1 },
    "climbing-laser": { label: "Climbing laser", capacity: 200, damagePerAmmo: 1, ammoPerProjectile: 1 },
    shotgun: { label: "Shotgun", capacity: 9, damage: "1d8", ammoPerProjectile: 1 },
    "sniper-rifle": { label: "Sniper-rifle", capacity: 10, damage: "1d12", ammoPerProjectile: 1 },
  };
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
  const sync = window.GpSync;
  const mapLibrary = window.GpMapLibrary;
  const management = window.GpManagement;
  let room = null;
  let roomState = null;
  let selectedToken = null;
  let activeAction = null;
  let pendingShootSource = null;
  let pendingCriticalShot = false;
  let pendingRicochet = null;
  let pendingGrenadeSource = null;
  let shotOverride = "normal";
  let overrideMenuOpen = false;
  let fullAutoTarget = null;
  let fullAutoTimer = null;
  let fullAutoPointerId = null;
  let continuousBeamSource = null;
  let continuousBeamTarget = null;
  let continuousBeamTimer = null;
  let continuousBeamStartedAt = 0;
  let continuousBeamAmmoSpent = 0;
  let continuousBeamPointerId = null;
  let altKeyPressed = false;
  let laserSight = null;
  let accuracyRoundel = null;
  let grenadePreview = null;
  let lastPointerMove = null;
  let map = null;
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

  function canEditBoard() {
    return Boolean(room?.isOwner);
  }

  function showError(error) {
    status.textContent = error?.message || "Could not complete that board update.";
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  // Grid geometry lives in image pixels, independent of the displayed size.
  function axis(length, size, offset) {
    const remainder = offset % size;
    const origin = remainder < 0 ? remainder + size : remainder;
    return {
      length,
      size,
      origin,
      first: Math.floor(-origin / size),
      last: Math.ceil((length - origin) / size) - 1,
    };
  }

  function axes() {
    return gridAxes ??= [axis(map.width, grid.size, grid.x), axis(map.height, grid.size, grid.y)];
  }

  function cellAt(point, line) {
    return clamp(Math.floor((point - line.origin) / line.size), line.first, line.last);
  }

  function cellBounds(index, line) {
    const start = line.origin + index * line.size;
    return [Math.max(start, 0), Math.min(start + line.size, line.length)];
  }

  // Numerically integrate the horizontal chord shared by a circle and square.
  function circleSquareOverlapArea(centerX, centerY, radius, left, top, right, bottom) {
    if (radius <= 0 || left >= right || top >= bottom) return 0;
    const start = Math.max(left, centerX - radius);
    const end = Math.min(right, centerX + radius);
    if (start >= end) return 0;

    const steps = 128;
    const step = (end - start) / steps;
    let total = horizontalOverlap(start) + horizontalOverlap(end);
    for (let index = 1; index < steps; index += 1) {
      total += (index % 2 === 0 ? 2 : 4) * horizontalOverlap(start + index * step);
    }
    return total * step / 3;

    function horizontalOverlap(x) {
      const horizontal = x - centerX;
      const halfChord = Math.sqrt(Math.max(0, radius * radius - horizontal * horizontal));
      const chordTop = clamp(centerY + halfChord, top, bottom);
      const chordBottom = clamp(centerY - halfChord, top, bottom);
      return Math.max(0, chordTop - chordBottom);
    }
  }

  function grenadeTrajectoryPoint(origin, destination, progress, arcHeight) {
    const t = clamp(progress, 0, 1);
    return {
      x: origin.x + (destination.x - origin.x) * t,
      // A quadratic trajectory bulged northwards at its vertex.
      y: origin.y + (destination.y - origin.y) * t - arcHeight * 4 * t * (1 - t),
    };
  }

  function tokenPosition(token, [columns, rows]) {
    const [left, right] = cellBounds(token.column, columns);
    const [top, bottom] = cellBounds(token.row, rows);
    return {
      x: (left + right) / 2,
      y: (top + bottom) / 2,
      diameter: Math.min(right - left, bottom - top) * 0.78,
    };
  }

  function placeToken(element, x, y) {
    element.style.setProperty("--token-x", String(x / map.width * 100));
    element.style.top = `${y / map.height * 100}%`;
  }

  function renderToken(element, token, lines = axes()) {
    const { x, y, diameter } = tokenPosition(token, lines);
    placeToken(element, x, y);
    const base = `min(${diameter / map.width * 100}%, 3.5rem)`;
    const edgeLimit = Math.min(x, map.width - x, y, map.height - y) * 200 / map.width;
    element.style.width = `min(calc(${base} * ${(token.size ?? 100) / 100}), ${edgeLimit}%)`;
    const column = token.column - lines[0].first + 1;
    const row = token.row - lines[1].first + 1;
    element.setAttribute("aria-label", `${token.label}, column ${column}, row ${row}`);
    renderTokenHealth(element);
    if (element === pendingShootSource) updateLaserSightFromPointer(lastPointerMove);
  }

  function renderGrid(measuredWidth) {
    if (!map) return;
    const width = measuredWidth ?? board.getBoundingClientRect().width;
    const lines = axes();
    if (!width || (renderedGrid?.lines === lines && renderedGrid.width === width)) return;
    const scale = width / map.width;
    const [columns, rows] = lines;
    const step = grid.size * scale;
    board.style.setProperty("--grid-step", `${step}px`);
    board.style.setProperty("--grid-line", `${Math.min(1, step / 5)}px`);
    board.style.setProperty("--grid-x", `${columns.origin * scale}px`);
    board.style.setProperty("--grid-y", `${rows.origin * scale}px`);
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

  async function decodeMap(file) {
    if (!file.type.startsWith("video/")) {
      const candidate = await decodeImage(file);
      return { kind: "image", url: candidate.src, width: candidate.naturalWidth, height: candidate.naturalHeight };
    }

    const url = URL.createObjectURL(file);
    const probe = document.createElement("video");
    probe.preload = "metadata";
    try {
      await new Promise((resolve, reject) => {
        probe.addEventListener("loadedmetadata", resolve, { once: true });
        probe.addEventListener("error", reject, { once: true });
        probe.src = url;
      });
      const { videoWidth: width, videoHeight: height } = probe;
      if (!width || !height) throw new Error("The file contains no video.");
      return { kind: "video", url, width, height };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    } finally {
      probe.removeAttribute("src");
      probe.load();
    }
  }

  function updateMapPlayback() {
    mapPlayback.textContent = video.paused ? "Play map video" : "Pause map video";
  }

  function playMapVideo() {
    video.play().catch(updateMapPlayback);
  }

  video.addEventListener("play", updateMapPlayback);
  video.addEventListener("pause", updateMapPlayback);
  video.addEventListener("loadeddata", () => {
    if (map?.path && !video.hidden) mapStatus.textContent = "";
  });
  video.addEventListener("error", () => {
    if (video.hidden) return;
    if (map.streaming) {
      map.streaming = false;
      loadSharedMap(map, { download: true });
      return;
    }
    mapStatus.textContent = "Could not play this map video. Try an H.264 MP4 or a VP8/VP9 WebM.";
  });
  mapPlayback.addEventListener("click", () => {
    if (video.paused) playMapVideo();
    else video.pause();
  });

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
    if (!map || fullscreenPending) return;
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
      if (!map) leaveMapFullscreen();
    }
  });

  mapWorkspace.addEventListener("fullscreenchange", updateFullscreenControl);
  mapWorkspace.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && mapWorkspace.classList.contains("is-expanded-map")) {
      event.preventDefault();
      setExpandedMap(false);
    }
  });

  function showMapMedia() {
    if (map.kind === "video") {
      video.muted = true;
      video.src = map.url;
      video.hidden = false;
      mapPlayback.hidden = false;
      updateMapPlayback();
      playMapVideo();
    } else {
      image.src = map.url;
      image.hidden = false;
    }
  }

  function replaceMap(next) {
    if (map?.kind === "video") {
      video.pause();
      video.hidden = true;
      video.removeAttribute("src");
      video.load();
      mapPlayback.hidden = true;
    } else {
      image.hidden = true;
      image.removeAttribute("src");
    }
    if (map?.url?.startsWith("blob:")) URL.revokeObjectURL(map.url);
    map = next;
    gridAxes = null;
    mapLibrary.setActive(map?.path);
    if (map?.url) showMapMedia();
  }

  function leaveMapFullscreen() {
    if (mapWorkspace.classList.contains("is-expanded-map")) setExpandedMap(false);
    if (document.fullscreenElement === mapWorkspace) document.exitFullscreen().catch(() => {});
  }

  function clearBoard(message) {
    stopFullAuto();
    stopContinuousBeam();
    cancelDrag();
    leaveMapFullscreen();
    if (appearance.open) appearance.close();
    mapRequest++;
    replaceMap(null);
    for (const [element, token] of tokens) {
      token.imageRequest++;
      token.imagePath = null;
      setPortrait(element, token, null);
    }
    tokenLayer.replaceChildren();
    tokens.clear();
    sharedTokens.clear();
    selectedToken = null;
    activeAction = null;
    pendingShootSource = null;
    pendingCriticalShot = false;
    pendingRicochet = null;
    pendingGrenadeSource = null;
    hideLaserSight();
    hideAccuracyRoundel();
    hideGrenadePreview();
    renderTokenActions();
    clearScreenShaking();
    board.querySelectorAll(
      ".gp-pellet, .gp-pellet-trail, .gp-critical-text, .gp-damage-rolls, .gp-grenade-projectile, .gp-grenade-explosion, .gp-laser-burst-beam, .gp-laser-smoke-puff, .gp-continuous-beam, .gp-continuous-damage",
    ).forEach(element => element.remove());
    imageLabel.textContent = "Select a token";
    tokenSizeInput.value = 100;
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
    board.style.setProperty("--map-width", `${map.width}px`);
    board.style.setProperty("--map-ratio", String(map.width / map.height));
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
    if (!canEditBoard() || entry.path === map?.path) return;
    const request = ++mapRequest;

    mapStatus.textContent = `Loading ${entry.name} into the room…`;
    try {
      await sendChange("map", { path: entry.path, geometryVersion: Number(roomState.geometry_version) });
    } catch (error) {
      if (request === mapRequest) {
        mapStatus.textContent = `Could not use this saved map. ${error.message || "Try again."}`;
      }
    }
  }

  mapInput.addEventListener("change", async () => {
    let file = mapInput.files[0];
    if (!file || !canEditBoard()) return;
    // The file extension covers browsers that supply a generic video MIME type.
    const type = mapLibrary.videoContentType(file.name) ?? (/\.gif$/i.test(file.name) ? "image/gif" : file.type);
    if (type && file.type !== type) file = new File([file], file.name, { type });
    const request = ++mapRequest;
    mapInput.value = "";
    mapStatus.textContent = "Opening map file…";
    let candidate;
    try {
      candidate = await decodeMap(file);
    } catch {
      if (request === mapRequest) {
        mapStatus.textContent = "Could not open that map. Choose a PNG, JPEG, WebP, GIF, MP4, or WebM file your browser can play.";
      }
      return;
    }

    const { url, width, height } = candidate;
    URL.revokeObjectURL(url);
    if (request !== mapRequest) return;
    const geometryVersion = Number(roomState.geometry_version);
    try {
      if (width > 16000 || height > 16000) {
        throw new Error("Shared maps can be up to 16,000 pixels wide and tall.");
      }
      const size = (file.size / 1_000_000).toFixed(1);
      mapStatus.textContent = `Uploading ${file.name} (${size} MB) to the room…`;
      const path = await room.upload(file, { map: true });
      if (request !== mapRequest) return;
      mapStatus.textContent = "Saving the shared map…";
      await sendChange("map", { path, name: file.name, width, height, geometryVersion });
      mapLibrary.refresh();
      management.refresh();
    } catch (error) {
      if (request !== mapRequest) return;
      const message = error?.message || "Unknown upload error.";
      if (candidate.kind === "video" && /^Invalid map (?:image|file)\.?$/i.test(message)) {
        mapStatus.textContent = "The video uploaded, but Supabase could not save it to the room. Run the latest GP/supabase.sql and try again.";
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
    if (!map || !canEditBoard()) return;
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
    if (!map || !canEditBoard() || appearanceApply.disabled) return;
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
        ? "Run the latest GP/supabase.sql to enable shared grid appearance."
        : error.message || "Could not save grid appearance.";
    } finally {
      controls.forEach(control => { control.disabled = false; });
    }
  });

  applyGridButton.addEventListener("click", async () => {
    if (!room?.isOwner || !map) return;
    const next = readGrid();
    applyGridButton.disabled = true;
    try {
      if (!Object.values(next).every(Number.isSafeInteger) ||
          next.size < 1 || next.size > 16000 || Math.abs(next.x) > 16000 || Math.abs(next.y) > 16000) {
        throw new Error("Use a grid size from 1 to 16,000 and offsets from −16,000 to 16,000.");
      }
      if (next.size === grid.size && next.x === grid.x && next.y === grid.y) return;
      await sendChange("grid", { ...next, geometryVersion: Number(roomState.geometry_version) });
    } catch (error) {
      showError(error);
    } finally {
      applyGridButton.disabled = false;
    }
  });

  function makeToken(token, color) {
    const element = document.createElement("button");
    element.type = "button";
    element.className = "gp-token";
    element.setAttribute("aria-pressed", "false");
    const caption = document.createElement("span");
    caption.className = "gp-token-label";
    caption.textContent = token.label;
    element.append(caption);
    element.title = token.label;
    element.style.setProperty("--token-color", color);
    token.weapon = normalizeWeapon(token.weapon);
    token.ammo ??= weaponCapacity(token.weapon);
    token.ammo = clamp(Math.trunc(Number(token.ammo) || 0), 0, weaponCapacity(token.weapon));
    token.health ??= 100;
    token.health = clamp(Number(token.health) || 0, 0, 100);
    token.maxHealth ??= 100;
    token.dead ??= false;
    tokens.set(element, token);
    tokenLayer.append(element);
    renderTokenHealth(element);
    return element;
  }

  tokenForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!map || drag || !canEditBoard()) return;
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

    const centerColumn = cellAt(map.width / 2, columns) - columns.first;
    const centerRow = cellAt(map.height / 2, rows) - rows.first;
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
      selectToken(element, true);
      labelInput.value = "";
      status.textContent = `Added token ${label}.`;
    } catch (error) {
      showError(error);
    } finally {
      addButton.disabled = !map || !canEditBoard();
    }
  });

  function hideLaserSight() {
    laserSight?.remove();
    laserSight = null;
  }

  function hideAccuracyRoundel() {
    accuracyRoundel?.remove();
    accuracyRoundel = null;
  }

  function isLaserWeapon(weaponKey) {
    const key = normalizeWeapon(weaponKey);
    return key === "laser-burst" || isContinuousBeamWeapon(key);
  }

  function isContinuousBeamWeapon(weaponKey) {
    const key = normalizeWeapon(weaponKey);
    return key === "continuous-beam" || key === "climbing-laser";
  }

  function measureDndDistance(sourceToken, targetToken) {
    // D&D 5-5-5: orthogonal and diagonal steps each cost one 5-foot square.
    const columns = Math.abs(targetToken.column - sourceToken.column);
    const rows = Math.abs(targetToken.row - sourceToken.row);
    return Math.max(columns, rows);
  }

  function shotAccuracy(sourceToken, targetToken) {
    const distance = measureDndDistance(sourceToken, targetToken);
    const distanceFeet = distance * feetPerSquare;
    const totalHit = clamp(100 - distance / 2, 0, 100);
    const critical = totalHit * 0.1;
    const laserShot = isLaserWeapon(sourceToken.weapon);
    const sniper = normalizeWeapon(sourceToken.weapon) === "sniper-rifle";
    const miss = 100 - totalHit;

    if (laserShot) {
      return {
        distance, distanceFeet, totalHit, hit: totalHit - critical, critical, miss,
        ricochet: 0, critRicochet: 0, pierce: 0, penetrate: 0,
      };
    }

    if (sniper) {
      const pierce = totalHit * 0.1;
      const penetrate = totalHit * 0.01;
      const hit = totalHit - critical - pierce - penetrate;
      return {
        distance, distanceFeet, totalHit, hit, critical, miss, pierce, penetrate,
        ricochet: 0, critRicochet: 0,
      };
    }

    const ricochet = totalHit * 0.1;
    const critRicochet = totalHit * 0.01;
    const hit = totalHit - critical - ricochet - critRicochet;
    return { distance, distanceFeet, totalHit, hit, critical, ricochet, critRicochet, miss, pierce: 0, penetrate: 0 };
  }

  function renderAccuracyRoundel(sourceElement, targetElement, destination) {
    const sourceToken = tokens.get(sourceElement);
    const targetToken = tokens.get(targetElement);
    if (!sourceToken || !targetToken || !map) return;
    const accuracy = shotAccuracy(sourceToken, targetToken);

    if (!accuracyRoundel) {
      accuracyRoundel = document.createElement("div");
      accuracyRoundel.className = "gp-accuracy-roundel";
      accuracyRoundel.setAttribute("role", "img");
      board.append(accuracyRoundel);
    }

    const tokenRadius = destination.diameter / 2;
    accuracyRoundel.style.left = `${(destination.x + tokenRadius) / map.width * 100}%`;
    accuracyRoundel.style.top = `${(destination.y - tokenRadius) / map.height * 100}%`;
    accuracyRoundel.dataset.distance = String(accuracy.distance);
    accuracyRoundel.dataset.distanceFeet = String(accuracy.distanceFeet);
    accuracyRoundel.dataset.totalHit = String(accuracy.totalHit);
    accuracyRoundel.dataset.hit = String(accuracy.hit);
    accuracyRoundel.dataset.miss = String(accuracy.miss);
    accuracyRoundel.dataset.critical = String(accuracy.critical);
    accuracyRoundel.dataset.ricochet = String(accuracy.ricochet);
    accuracyRoundel.dataset.critRicochet = String(accuracy.critRicochet);
    accuracyRoundel.dataset.pierce = String(accuracy.pierce ?? 0);
    accuracyRoundel.dataset.penetrate = String(accuracy.penetrate ?? 0);

    const sniper = normalizeWeapon(sourceToken.weapon) === "sniper-rifle";
    const laserShot = isLaserWeapon(sourceToken.weapon);
    const hitEnd = accuracy.miss + accuracy.hit;
    const criticalEnd = hitEnd + accuracy.critical;
    let description;
    if (sniper) {
      const pierceEnd = criticalEnd + (accuracy.pierce ?? 0);
      const penetrateEnd = pierceEnd + (accuracy.penetrate ?? 0);
      accuracyRoundel.style.background = `conic-gradient(
        #000 0 ${accuracy.miss}%,
        #fcd34d ${accuracy.miss}% ${hitEnd}%,
        #ff3b30 ${hitEnd}% ${criticalEnd}%,
        #22c55e ${criticalEnd}% ${pierceEnd}%,
        var(--rainbow-color, #fff) ${pierceEnd}% ${penetrateEnd}%,
        #a78bfa ${penetrateEnd}% 100%
      )`;
      description = `${accuracy.hit.toFixed(1)}% hit, ${accuracy.critical.toFixed(1)}% critical hit, ${(accuracy.pierce ?? 0).toFixed(1)}% pierce, ${(accuracy.penetrate ?? 0).toFixed(1)}% penetrate, ${accuracy.miss.toFixed(1)}% miss`;
    } else if (laserShot) {
      accuracyRoundel.style.background = `conic-gradient(
        #000 0 ${accuracy.miss}%,
        #fcd34d ${accuracy.miss}% ${hitEnd}%,
        #ff3b30 ${hitEnd}% ${criticalEnd}%,
        #000 ${criticalEnd}% 100%
      )`;
      description = `${accuracy.hit.toFixed(1)}% hit, ${accuracy.critical.toFixed(1)}% critical hit, ${accuracy.miss.toFixed(1)}% miss`;
    } else {
      const ricochetEnd = criticalEnd + accuracy.ricochet;
      accuracyRoundel.style.background = `conic-gradient(
        #000 0 ${accuracy.miss}%,
        #fcd34d ${accuracy.miss}% ${hitEnd}%,
        #ff3b30 ${hitEnd}% ${criticalEnd}%,
        #22c55e ${criticalEnd}% ${ricochetEnd}%,
        var(--rainbow-color, #fff) ${ricochetEnd}% 100%
      )`;
      description = `${accuracy.hit.toFixed(1)}% hit, ${accuracy.critical.toFixed(1)}% critical hit, ${accuracy.ricochet.toFixed(1)}% ricochet, ${(accuracy.critRicochet ?? 0).toFixed(1)}% critochet, ${accuracy.miss.toFixed(1)}% miss`;
    }
    accuracyRoundel.setAttribute("aria-label", description);
    accuracyRoundel.title = `Accuracy: ${description}`;
  }

  function renderLaserSight(origin, destination) {
    if (!map) return;
    if (!laserSight) {
      const namespace = "http://www.w3.org/2000/svg";
      laserSight = document.createElementNS(namespace, "svg");
      laserSight.classList.add("gp-laser-sight");
      laserSight.setAttribute("aria-hidden", "true");
      const defs = document.createElementNS(namespace, "defs");
      const gradient = document.createElementNS(namespace, "linearGradient");
      gradient.id = "gp-laser-sight-gradient";
      gradient.setAttribute("gradientUnits", "userSpaceOnUse");
      const gradientStart = document.createElementNS(namespace, "stop");
      gradientStart.setAttribute("offset", "0");
      gradientStart.setAttribute("stop-color", "#ff3b30");
      gradientStart.setAttribute("stop-opacity", "0.4");
      const gradientEnd = document.createElementNS(namespace, "stop");
      gradientEnd.setAttribute("offset", "1");
      gradientEnd.setAttribute("stop-color", "#ff3b30");
      gradientEnd.setAttribute("stop-opacity", "0");
      gradient.append(gradientStart, gradientEnd);
      defs.append(gradient);
      const sniperGradient = gradient.cloneNode(true);
      sniperGradient.id = "gp-laser-sight-gradient-sniper";
      for (const stop of sniperGradient.querySelectorAll("stop")) stop.setAttribute("stop-opacity", "0.75");
      defs.append(sniperGradient);
      const line = document.createElementNS(namespace, "line");
      line.setAttribute("vector-effect", "non-scaling-stroke");
      laserSight.append(defs, line);
      board.append(laserSight);
    }

    const line = laserSight.querySelector("line");
    const gradients = laserSight.querySelectorAll("linearGradient");
    const mapWidth = map.width;
    const mapHeight = map.height;
    const coordinates = {
      x1: `${origin.x / mapWidth * 100}%`,
      y1: `${origin.y / mapHeight * 100}%`,
      x2: `${destination.x / mapWidth * 100}%`,
      y2: `${destination.y / mapHeight * 100}%`,
    };
    laserSight.classList.toggle("is-sniper", weaponFor(pendingShootSource) === "sniper-rifle");
    for (const [attribute, value] of Object.entries(coordinates)) {
      line.setAttribute(attribute, value);
      for (const gradient of gradients) gradient.setAttribute(attribute, value);
    }
  }

  function snappingDisabled(event) {
    return Boolean(event?.altKey || altKeyPressed);
  }

  function updateLaserSightFromPointer(event = lastPointerMove) {
    if (grenadeTargetingPending()) {
      hideLaserSight();
      hideAccuracyRoundel();
      return;
    }
    if (!pendingShootSource || !map || !tokens.has(pendingShootSource)) {
      hideLaserSight();
      return;
    }

    const lines = axes();
    const origin = tokenPosition(tokens.get(pendingShootSource), lines);
    const eventTarget = event?.target instanceof Element
      ? event.target.closest(".gp-token")
      : null;
    const hasPointerPosition = event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY);
    let pointedTarget = null;
    if (hasPointerPosition && !snappingDisabled(event)) {
      const underPointer = document.elementFromPoint(event.clientX, event.clientY);
      pointedTarget = underPointer instanceof Element ? underPointer.closest(".gp-token") : null;
    }
    const hoveredTarget = snappingDisabled(event)
      ? null
      : [pointedTarget, eventTarget].find(candidate =>
        candidate && candidate !== pendingShootSource && tokens.has(candidate)
      ) ?? null;
    let destination;

    if (hoveredTarget) {
      destination = tokenPosition(tokens.get(hoveredTarget), lines);
    } else if (hasPointerPosition) {
      destination = pointerPosition(event);
    } else {
      destination = origin;
    }

    renderLaserSight(origin, destination);
    if (pendingShootSource && !pendingCriticalShot && hoveredTarget) {
      renderAccuracyRoundel(pendingShootSource, hoveredTarget, destination);
    } else {
      hideAccuracyRoundel();
    }
  }

  function grenadeRadiusPx() {
    return Math.max(1, Number(grid.size) || 1) * grenadeRadiusCells;
  }

  function clampPointToMap(point) {
    return {
      x: clamp(point.x, 0, map?.width ?? point.x),
      y: clamp(point.y, 0, map?.height ?? point.y),
    };
  }

  function snappedCellCenter(point) {
    const [columns, rows] = axes();
    const clamped = clampPointToMap(point);
    const column = cellAt(clamped.x, columns);
    const row = cellAt(clamped.y, rows);
    const [left, right] = cellBounds(column, columns);
    const [top, bottom] = cellBounds(row, rows);
    return { x: (left + right) / 2, y: (top + bottom) / 2 };
  }

  function pointForEvent(event) {
    if (event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      return clampPointToMap(pointerPosition(event));
    }
    const sourceElement = grenadeTargetingPending();
    if (sourceElement && tokens.has(sourceElement) && map) {
      return tokenPosition(tokens.get(sourceElement), axes());
    }
    return { x: (map?.width ?? 0) / 2, y: (map?.height ?? 0) / 2 };
  }

  function grenadeTargetFromEvent(event) {
    const point = pointForEvent(event);
    return snappingDisabled(event) ? clampPointToMap(point) : snappedCellCenter(point);
  }

  function findGrenadeAffectedTokens(center, radius) {
    const [columns, rows] = axes();
    const affected = [];
    for (const [element, token] of tokens) {
      const [left, right] = cellBounds(token.column, columns);
      const [top, bottom] = cellBounds(token.row, rows);
      const squareArea = (right - left) * (bottom - top);
      if (squareArea <= 0) continue;
      const overlap = circleSquareOverlapArea(center.x, center.y, radius, left, top, right, bottom);
      if (overlap > squareArea / 2) affected.push(element);
    }
    return affected;
  }

  function hideGrenadePreview() {
    grenadePreview?.remove();
    grenadePreview = null;
    for (const element of tokenLayer.querySelectorAll(".is-grenade-affected")) {
      element.classList.remove("is-grenade-affected");
    }
  }

  function grenadeTargetingPending() {
    if (pendingGrenadeSource) return pendingGrenadeSource;
    if (activeAction === "shoot" && pendingShootSource && weaponFor(pendingShootSource) === "grenade") {
      return pendingShootSource;
    }
    return null;
  }

  function renderGrenadePreview(event = lastPointerMove) {
    const sourceElement = grenadeTargetingPending();
    if (!sourceElement || !tokens.has(sourceElement) || !map) {
      hideGrenadePreview();
      return;
    }

    if (!grenadePreview) {
      grenadePreview = document.createElement("div");
      grenadePreview.className = "gp-grenade-aoe";
      grenadePreview.setAttribute("aria-hidden", "true");
      board.append(grenadePreview);
    }

    const center = grenadeTargetFromEvent(event);
    const radius = grenadeRadiusPx();
    grenadePreview.style.left = `${center.x / map.width * 100}%`;
    grenadePreview.style.top = `${center.y / map.height * 100}%`;
    grenadePreview.style.width = `${radius * 2 / map.width * 100}%`;
    grenadePreview.style.height = `${radius * 2 / map.height * 100}%`;

    const affected = new Set(findGrenadeAffectedTokens(center, radius));
    for (const [element] of tokens) element.classList.toggle("is-grenade-affected", affected.has(element));
  }

  function findPierceTargets(source, target) {
    const sourceToken = tokens.get(source);
    const targetToken = tokens.get(target);
    if (!sourceToken || !targetToken || source === target || !map) return [];
    const lines = axes();
    const origin = tokenPosition(sourceToken, lines);
    const destination = tokenPosition(targetToken, lines);
    const deltaX = destination.x - origin.x;
    const deltaY = destination.y - origin.y;
    const lengthSquared = deltaX * deltaX + deltaY * deltaY;
    if (lengthSquared === 0) return [];

    const squareSize = Math.max(1, Number(grid.size) || 1);
    const hitRadius = squareSize * 0.39;
    const candidates = [];
    for (const [element, token] of tokens) {
      if (element === source || element === target) continue;
      const center = tokenPosition(token, lines);
      // Fractional distance from source towards target; values above 1 lie beyond the first target.
      const projection = ((center.x - origin.x) * deltaX + (center.y - origin.y) * deltaY) / lengthSquared;
      if (projection <= 1) continue;
      const closestX = origin.x + deltaX * projection;
      const closestY = origin.y + deltaY * projection;
      const perpendicularDistance = Math.hypot(center.x - closestX, center.y - closestY);
      if (perpendicularDistance <= hitRadius) candidates.push({ element, projection });
    }
    return candidates.sort((a, b) => a.projection - b.projection).map(candidate => candidate.element);
  }

  function applyPierceTargetOutcome(source, target, outcome) {
    const sourceToken = tokens.get(source);
    const targetToken = tokens.get(target);
    if (!sourceToken || !targetToken || !map || source === target) return;

    const impacts = {
      hit: { text: "HIT!", kind: "hit" },
      crit: { text: "CRIT!", kind: "crit" },
      miss: { text: "MISS!", kind: "miss" },
      pierce: { text: "PIERCE!", kind: "pierce" },
      penetrate: { text: "PENETRATE!!!", kind: "penetrate" },
    };
    const impact = impacts[outcome] ?? impacts.miss;
    const destination = tokenPosition(targetToken, axes());
    showImpactText(destination, map.width, map.height, impact.text, impact.kind);
    if (outcome === "miss") return;

    const damageRoll = rollWeaponDamage(weaponFor(source), outcome === "crit");
    damageToken(target, damageRoll.total);
    showDamageRolls(destination, map.width, map.height, damageRoll.rolls, impact.text, damageRoll.faces);
  }

  function processPiercing(source, target, penetrate = false) {
    const candidates = findPierceTargets(source, target);
    const nextTarget = candidates[0];
    if (!nextTarget) return;

    if (penetrate) {
      applyPierceTargetOutcome(source, nextTarget, "pierce");
      return;
    }

    const sourceToken = tokens.get(source);
    const targetToken = tokens.get(nextTarget);
    if (!sourceToken || !targetToken) return;
    let outcome = rollShootOutcome(sourceToken, targetToken);
    if (outcome === "pierce") outcome = "hit";
    if (outcome === "penetrate") outcome = "crit";
    applyPierceTargetOutcome(source, nextTarget, outcome);
  }

  function findTokenAtCenter(destination) {
    const lines = axes();
    for (const [element, token] of tokens) {
      const center = tokenPosition(token, lines);
      if (Math.abs(center.x - destination.x) < 0.01 && Math.abs(center.y - destination.y) < 0.01) return element;
    }
    return null;
  }

  function applyGrenadeSoot(element, centered) {
    if (!element) return;
    element.classList.remove("is-grenade-soot", "is-grenade-soot-center");
    void element.offsetWidth;
    const className = centered ? "is-grenade-soot-center" : "is-grenade-soot";
    element.classList.add(className);

    function onAnimationEnd(event) {
      if (event.target !== element) return;
      element.classList.remove("is-grenade-soot", "is-grenade-soot-center");
      element.removeEventListener("animationend", onAnimationEnd);
    }
    element.addEventListener("animationend", onAnimationEnd);
  }

  function showGrenadeExplosion(destination, radius, applyWeaponDamage = false) {
    if (!map) return;
    const explosion = document.createElement("div");
    explosion.className = "gp-grenade-explosion";
    explosion.setAttribute("aria-hidden", "true");
    explosion.style.left = `${destination.x / map.width * 100}%`;
    explosion.style.top = `${destination.y / map.height * 100}%`;
    explosion.style.width = `${radius * 2 / map.width * 100}%`;
    explosion.style.height = `${radius * 2 / map.height * 100}%`;
    board.append(explosion);
    explosion.addEventListener("animationend", () => explosion.remove(), { once: true });

    const affected = new Set(findGrenadeAffectedTokens(destination, radius));
    const centerToken = findTokenAtCenter(destination);
    if (centerToken) affected.add(centerToken);
    for (const element of affected) applyGrenadeSoot(element, element === centerToken);

    if (applyWeaponDamage) {
      for (const element of affected) {
        const token = tokens.get(element);
        if (!token) continue;
        const damageRoll = rollWeaponDamage("grenade");
        const tokenCenter = tokenPosition(token, axes());
        damageToken(element, damageRoll.total);
        showDamageRolls(tokenCenter, map.width, map.height, damageRoll.rolls, "GRENADE!", damageRoll.faces);
      }
    }

    if (centerToken) {
      const token = tokens.get(centerToken);
      if (token) {
        const tokenCenter = tokenPosition(token, axes());
        showImpactText(tokenCenter, map.width, map.height, "2X!!", "grenade-double");
      }
    }
  }

  function normalizeWeapon(value) {
    return Object.hasOwn(weaponConfigs, value) ? value : "semi-auto";
  }

  function weaponConfigFor(weaponKey) {
    return weaponConfigs[normalizeWeapon(weaponKey)];
  }

  function weaponFor(element) {
    return normalizeWeapon(tokens.get(element)?.weapon);
  }

  function weaponCapacity(weaponKey) {
    return weaponConfigFor(weaponKey).capacity;
  }

  function ammoPerProjectile(weaponKey) {
    return weaponConfigFor(weaponKey).ammoPerProjectile;
  }

  function renderTokenAmmo() {
    const element = selectedToken;
    const token = element ? tokens.get(element) : null;
    if (!element || !token) return;

    let ammo = element.querySelector(".gp-token-ammo");
    if (!ammo) {
      ammo = document.createElement("span");
      ammo.className = "gp-token-ammo";
      ammo.setAttribute("aria-live", "polite");
      element.append(ammo);
    }
    const shown = activeAction === "shoot";
    const capacity = weaponCapacity(token.weapon);
    const count = clamp(Math.trunc(Number(token.ammo ?? capacity)), 0, capacity);
    ammo.hidden = !shown;
    ammo.textContent = `${count}`;
    ammo.title = `Ammo ${count} / ${capacity}`;
    ammo.setAttribute("aria-label", `Ammo count ${count}`);
  }

  function renderWeaponsActions() {
    if (!weaponsActions) return;
    const token = selectedToken ? tokens.get(selectedToken) : null;
    const shown = Boolean(token && activeAction === "shoot");
    const activeWeapon = normalizeWeapon(token?.weapon);
    weaponsActions.hidden = !shown;
    for (const button of weaponsActions.querySelectorAll("button[data-weapon]")) {
      button.setAttribute("aria-pressed", String(button.dataset.weapon === activeWeapon));
    }
  }

  function renderOverrideActions() {
    if (!overrideActions) return;
    overrideActions.hidden = !overrideMenuOpen;
    const sniper = weaponFor(selectedToken) === "sniper-rifle";
    const laserShot = isLaserWeapon(weaponFor(selectedToken));
    for (const button of overrideActions.querySelectorAll("button[data-override]")) {
      button.setAttribute("aria-pressed", String(button.dataset.override === shotOverride));
      const ricochetOverride = button.dataset.override === "ricochet" || button.dataset.override === "critochet";
      if (ricochetOverride) button.disabled = laserShot;
      if (button.dataset.override === "ricochet") button.textContent = sniper ? "PIERCE!" : "Ricochet";
      if (button.dataset.override === "critochet") button.textContent = sniper ? "PENETRATE!!!" : "CRITOCHET!!!";
    }
  }

  function reloadWeapon(element) {
    const token = tokens.get(element);
    if (!token) return;
    token.ammo = weaponCapacity(token.weapon);
    renderTokenActions();
  }

  function renderTokenActions() {
    const token = selectedToken ? tokens.get(selectedToken) : null;
    const shotPending = Boolean(token && pendingShootSource);
    const grenadePending = Boolean(token && grenadeTargetingPending());
    tokenActions.hidden = !token;
    tokenActions.setAttribute("aria-label", token ? `Actions for ${token.label}` : "Token actions");
    for (const button of tokenActions.querySelectorAll("button[data-action]")) {
      if (button.dataset.action === "deselect") continue;
      button.setAttribute("aria-pressed", String(button.dataset.action === activeAction));
    }
    const overrideButton = tokenActions.querySelector("button[data-action=\"override\"]");
    if (overrideButton) {
      overrideButton.setAttribute("aria-pressed", String(overrideMenuOpen));
      overrideButton.setAttribute("aria-expanded", String(overrideMenuOpen));
    }
    if (shotPending && !grenadePending) updateLaserSightFromPointer();
    else {
      hideLaserSight();
      hideAccuracyRoundel();
    }
    if (grenadePending) renderGrenadePreview();
    else hideGrenadePreview();
    renderTokenAmmo();
    renderWeaponsActions();
    renderOverrideActions();
  }

  function appendPelletTrail(left, top) {
    const trail = document.createElement("div");
    trail.className = "gp-pellet-trail";
    trail.setAttribute("aria-hidden", "true");
    trail.style.left = `${left}%`;
    trail.style.top = `${top}%`;
    board.append(trail);
    trail.addEventListener("animationend", () => trail.remove(), { once: true });
  }

  function appendPelletTrailSegment(fromLeft, fromTop, toLeft, toTop, puffs) {
    for (let puff = 1; puff <= puffs; puff += 1) {
      const progress = puff / puffs;
      appendPelletTrail(
        fromLeft + (toLeft - fromLeft) * progress,
        fromTop + (toTop - fromTop) * progress,
      );
    }
  }

  function rollDie(faces) {
    return 1 + Math.floor(Math.random() * faces);
  }

  function rollWeaponDamage(weaponKey, critical = false) {
    const damage = weaponConfigFor(weaponKey).damage || "1d8";
    const match = /^(\d+)d(\d+)$/i.exec(damage);
    const diceCount = match ? Number(match[1]) : 1;
    const faces = match ? Number(match[2]) : 8;
    const totalDice = diceCount * (critical ? 2 : 1);
    const rolls = Array.from({ length: totalDice }, () => rollDie(faces));
    return { rolls, total: rolls.reduce((sum, value) => sum + value, 0), faces };
  }

  const gravityNumberDurationMs = 550;
  const gravityAnimationFrames = new WeakMap();

  function gravityNumberPose(progress, { driftX = 0, rise = 20, fall = 16 } = {}) {
    const p = clamp(progress, 0, 1);
    const safeRise = Math.max(0, rise);
    const safeFall = Math.max(0, fall);
    // Equal acceleration on both sides requires this physical peak time.
    const peakFraction = safeRise + safeFall === 0
      ? 0.5
      : Math.sqrt(safeRise) / (Math.sqrt(safeRise) + Math.sqrt(safeRise + safeFall));
    let vertical;
    if (p <= peakFraction) {
      const local = peakFraction === 0 ? 1 : p / peakFraction;
      vertical = -safeRise * (1 - (1 - local) * (1 - local));
    } else {
      const local = peakFraction === 1 ? 1 : (p - peakFraction) / (1 - peakFraction);
      vertical = -safeRise + (safeRise + safeFall) * local * local;
    }

    let scale;
    if (p <= peakFraction) {
      const local = peakFraction === 0 ? 1 : p / peakFraction;
      scale = 0.8 + 0.25 * local;
    } else {
      const local = peakFraction === 1 ? 1 : (p - peakFraction) / (1 - peakFraction);
      scale = 1.05 - 0.15 * local;
    }
    const opacity = p <= peakFraction
      ? 1
      : 1 - (peakFraction === 1 ? 0 : (p - peakFraction) / (1 - peakFraction));
    return { x: driftX * p, y: vertical, scale, opacity };
  }

  function startGravityNumberAnimation(element, { centered = false, onFinish = null } = {}) {
    const previousFrame = gravityAnimationFrames.get(element);
    if (previousFrame !== undefined) cancelAnimationFrame(previousFrame);

    const motion = {
      driftX: (Math.random() - 0.5) * 64,
      rise: 18 + Math.random() * 18,
      fall: 14 + Math.random() * 14,
    };
    element.style.animation = "none";
    element.style.setProperty("--continuous-drift-x", `${motion.driftX}px`);
    element.style.setProperty("--continuous-rise", `${motion.rise}px`);
    element.style.setProperty("--continuous-fall", `${motion.fall}px`);
    let startedAt = null;

    function renderFrame(now) {
      if (!element.isConnected) {
        gravityAnimationFrames.delete(element);
        return;
      }
      if (startedAt === null) startedAt = now;
      const progress = clamp((now - startedAt) / gravityNumberDurationMs, 0, 1);
      const pose = gravityNumberPose(progress, motion);
      element.style.opacity = String(pose.opacity);
      element.style.transform = centered
        ? `translate(calc(-50% + ${pose.x}px), calc(-50% + ${pose.y}px)) scale(${pose.scale})`
        : `translate(${pose.x}px, ${pose.y}px) scale(${pose.scale})`;

      if (progress >= 1) {
        gravityAnimationFrames.delete(element);
        onFinish?.();
        return;
      }
      const frame = requestAnimationFrame(renderFrame);
      gravityAnimationFrames.set(element, frame);
    }

    const frame = requestAnimationFrame(renderFrame);
    gravityAnimationFrames.set(element, frame);
  }

  function showDamageRolls(destination, mapWidth, mapHeight, rolls, hitType, faces = 8) {
    if (!rolls.length) return;
    const container = document.createElement("div");
    container.className = "gp-damage-rolls";
    container.setAttribute("aria-hidden", "true");
    container.dataset.hitType = hitType;
    container.style.left = `${destination.x / mapWidth * 100}%`;
    container.style.top = `${destination.y / mapHeight * 100}%`;

    const dice = rolls.map(() => {
      const die = document.createElement("span");
      die.className = "gp-damage-roll";
      die.textContent = "1";
      container.append(die);
      return die;
    });
    board.append(container);

    let frame = 0;
    let completedDice = 0;
    const rollingFrames = 18;
    function renderRollingNumber() {
      if (!container.isConnected) return;
      if (frame < rollingFrames) {
        for (const die of dice) die.textContent = String(rollDie(faces));
        frame += 1;
        requestAnimationFrame(renderRollingNumber);
        return;
      }
      for (let index = 0; index < dice.length; index += 1) dice[index].textContent = String(rolls[index]);
      container.classList.add("is-landed");
      for (const die of dice) {
        startGravityNumberAnimation(die, {
          onFinish: () => {
            completedDice += 1;
            if (completedDice === dice.length) container.remove();
          },
        });
      }
    }
    renderRollingNumber();
  }

  function showImpactText(destination, mapWidth, mapHeight, text, kind) {
    const impactText = document.createElement("div");
    impactText.className = `gp-critical-text gp-impact-${kind}`;
    impactText.textContent = text;
    impactText.setAttribute("aria-hidden", "true");
    impactText.style.left = `${destination.x / mapWidth * 100}%`;
    impactText.style.top = `${destination.y / mapHeight * 100}%`;
    board.append(impactText);
    impactText.addEventListener("animationend", () => impactText.remove(), { once: true });
  }

  function renderTokenHealth(element) {
    const token = tokens.get(element);
    if (!element || !token) return;

    let healthBar = element.querySelector(".gp-token-health");
    if (!healthBar) {
      healthBar = document.createElement("div");
      healthBar.className = "gp-token-health";
      healthBar.setAttribute("role", "progressbar");
      healthBar.setAttribute("aria-label", "Health");
      healthBar.setAttribute("aria-valuemin", "0");
      healthBar.setAttribute("aria-valuemax", "100");
      const fill = document.createElement("div");
      fill.className = "gp-token-health-fill";
      healthBar.append(fill);
      element.append(healthBar);
    }

    const health = clamp(Number(token.health ?? 100), 0, 100);
    healthBar.setAttribute("aria-valuenow", String(health));
    healthBar.querySelector(".gp-token-health-fill").style.width = `${health}%`;
  }

  function markTokenDead(element) {
    if (!element || !tokens.has(element)) return;
    const token = tokens.get(element);
    if (token) {
      token.dead = true;
      token.health = 0;
    }
    element.classList.add("is-dead");
    renderTokenHealth(element);
    element.querySelector(".gp-dead-x")?.remove();

    const namespace = "http://www.w3.org/2000/svg";
    const xMark = document.createElementNS(namespace, "svg");
    xMark.classList.add("gp-dead-x");
    xMark.setAttribute("viewBox", "0 0 100 100");
    xMark.setAttribute("aria-hidden", "true");
    for (const [x1, y1, x2, y2] of [[15, 15, 85, 85], [85, 15, 15, 85]]) {
      const line = document.createElementNS(namespace, "line");
      line.setAttribute("x1", String(x1));
      line.setAttribute("y1", String(y1));
      line.setAttribute("x2", String(x2));
      line.setAttribute("y2", String(y2));
      xMark.append(line);
    }
    element.append(xMark);
  }

  function clearTokenDead(element) {
    if (!element) return;
    const token = tokens.get(element);
    if (token) {
      token.dead = false;
      token.health = token.maxHealth ?? 100;
    }
    element.classList.remove("is-dead");
    renderTokenHealth(element);
    element.querySelector(".gp-dead-x")?.remove();
  }

  function damageToken(element, amount) {
    const token = tokens.get(element);
    if (!token || !Number.isFinite(amount) || amount <= 0) return;
    const currentHealth = clamp(Number(token.health ?? token.maxHealth ?? 100), 0, token.maxHealth ?? 100);
    const nextHealth = clamp(currentHealth - amount, 0, token.maxHealth ?? 100);
    token.health = nextHealth;
    renderTokenHealth(element);
    if (nextHealth === 0 && (!token.dead || !element.querySelector(".gp-dead-x"))) markTokenDead(element);
  }

  const shakingClasses = [
    "is-shaking", "is-critical-shaking", "is-crit-ricochet-shaking",
    "is-sniper-shaking", "is-sniper-critical-shaking", "is-sniper-crit-ricochet-shaking",
  ];

  function clearScreenShaking() {
    board.classList.remove(...shakingClasses);
  }

  function shakeScreen(level = "normal", amplified = false) {
    const shakingClass = amplified
      ? level === "crit-ricochet"
        ? "is-sniper-crit-ricochet-shaking"
        : level === "critical"
          ? "is-sniper-critical-shaking"
          : "is-sniper-shaking"
      : level === "crit-ricochet"
        ? "is-crit-ricochet-shaking"
        : level === "critical"
          ? "is-critical-shaking"
          : "is-shaking";
    clearScreenShaking();
    void board.offsetWidth;
    board.classList.add(shakingClass);
  }

  board.addEventListener("animationend", (event) => {
    if (event.target === board) clearScreenShaking();
  });

  function showLargeSmokePuff(destination, critical = false) {
    if (!map) return;
    const smoke = document.createElement("div");
    smoke.className = `gp-laser-smoke-puff${critical ? " is-bigger" : ""}`;
    smoke.setAttribute("aria-hidden", "true");
    smoke.style.left = `${destination.x / map.width * 100}%`;
    smoke.style.top = `${destination.y / map.height * 100}%`;
    board.append(smoke);
    smoke.addEventListener("animationend", () => smoke.remove(), { once: true });
  }

  function animateLaserBurst(origin, destination, impact, critical = false) {
    if (!map) return;
    const namespace = "http://www.w3.org/2000/svg";
    const beam = document.createElementNS(namespace, "svg");
    beam.classList.add("gp-laser-burst-beam");
    beam.classList.toggle("is-critical", critical);
    beam.setAttribute("viewBox", "0 0 100 100");
    beam.setAttribute("preserveAspectRatio", "none");
    beam.setAttribute("aria-hidden", "true");
    const outer = document.createElementNS(namespace, "line");
    outer.classList.add("outer");
    const inner = document.createElementNS(namespace, "line");
    inner.classList.add("inner");
    beam.append(outer, inner);
    board.append(beam);

    const mapWidth = map.width;
    const mapHeight = map.height;
    const coordinates = {
      x1: `${origin.x / mapWidth * 100}%`,
      y1: `${origin.y / mapHeight * 100}%`,
      x2: `${destination.x / mapWidth * 100}%`,
      y2: `${destination.y / mapHeight * 100}%`,
    };
    for (const [attribute, value] of Object.entries(coordinates)) {
      outer.setAttribute(attribute, value);
      inner.setAttribute(attribute, value);
    }

    let frame = 0;
    function renderFrame() {
      if (!beam.isConnected) return;
      if (frame === 5) { beam.remove(); return; }
      beam.classList.toggle("is-dim", frame % 2 === 1);
      frame += 1;
      requestAnimationFrame(renderFrame);
    }
    renderFrame();

    if (!impact.suppressImpactText) showImpactText(destination, mapWidth, mapHeight, impact.text, impact.kind);
    impact.onArrive?.();
  }

  function animateShootPellet(origin, destination, impact, sniperShot = false) {
    if (!map) return;
    const pellet = document.createElement("div");
    pellet.className = `gp-pellet${sniperShot ? " is-sniper" : ""}`;
    pellet.setAttribute("aria-hidden", "true");
    const namespace = "http://www.w3.org/2000/svg";
    const shape = document.createElementNS(namespace, "svg");
    shape.classList.add("gp-pellet-shape");
    shape.setAttribute("viewBox", "0 0 24 24");
    shape.setAttribute("aria-hidden", "true");
    const triangle = document.createElementNS(namespace, "polygon");
    triangle.setAttribute("points", "12 1 22 21 2 21");
    shape.append(triangle);
    pellet.append(shape);
    board.append(pellet);

    const mapWidth = map.width;
    const mapHeight = map.height;
    const deltaX = destination.x - origin.x;
    const deltaY = destination.y - origin.y;
    const distance = Math.hypot(deltaX, deltaY);
    const speed = sniperShot ? projectileSpeed * 1.3 : projectileSpeed;
    const travelFrames = Math.max(1, Math.ceil(distance / speed));
    const renderedFrames = travelFrames + 1;
    const unitX = distance === 0 ? 0 : deltaX / distance;
    const unitY = distance === 0 ? 0 : deltaY / distance;
    const directionAngle = Math.atan2(deltaY, deltaX) * 180 / Math.PI + 90;
    pellet.style.setProperty("--projectile-angle", `${directionAngle}deg`);
    let frame = 0;
    let impactShown = false;

    function renderFrame() {
      if (!pellet.isConnected) return;
      if (frame === renderedFrames) {
        pellet.remove();
        return;
      }

      const travelled = Math.min(distance, frame * speed);
      const previousTravelled = Math.min(distance, Math.max(0, (frame - 1) * speed));
      const x = origin.x + unitX * travelled;
      const y = origin.y + unitY * travelled;
      const previousX = origin.x + unitX * previousTravelled;
      const previousY = origin.y + unitY * previousTravelled;
      const left = x / mapWidth * 100;
      const top = y / mapHeight * 100;
      pellet.style.left = `${left}%`;
      pellet.style.top = `${top}%`;
      if (frame === 0) appendPelletTrail(left, top);
      else appendPelletTrailSegment(
        previousX / mapWidth * 100,
        previousY / mapHeight * 100,
        left,
        top,
        smokePuffsPerFrame,
      );

      if (frame === travelFrames && !impactShown) {
        if (!impact.suppressImpactText) showImpactText(destination, mapWidth, mapHeight, impact.text, impact.kind);
        impact.onArrive?.();
        impactShown = true;
      }

      frame += 1;
      requestAnimationFrame(renderFrame);
    }

    requestAnimationFrame(renderFrame);
  }

  function animateGrenade(origin, destination, applyWeaponDamage = false) {
    if (!map) return;
    const projectile = document.createElement("div");
    projectile.className = "gp-grenade-projectile";
    projectile.setAttribute("aria-hidden", "true");
    board.append(projectile);

    const mapWidth = map.width;
    const mapHeight = map.height;
    const deltaX = destination.x - origin.x;
    const deltaY = destination.y - origin.y;
    const distance = Math.hypot(deltaX, deltaY);
    const travelFrames = Math.max(1, Math.ceil(distance / grenadeSpeed));
    const arcHeight = distance * 0.2;
    let frame = 0;

    function renderFrame() {
      if (!projectile.isConnected) return;
      if (frame === travelFrames) {
        projectile.remove();
        showGrenadeExplosion(destination, grenadeRadiusPx(), applyWeaponDamage);
        return;
      }

      const point = grenadeTrajectoryPoint(origin, destination, frame / travelFrames, arcHeight);
      projectile.style.left = `${point.x / mapWidth * 100}%`;
      projectile.style.top = `${point.y / mapHeight * 100}%`;
      frame += 1;
      requestAnimationFrame(renderFrame);
    }

    requestAnimationFrame(renderFrame);
  }

  function launchGrenadeFromEvent(event) {
    const source = grenadeTargetingPending();
    if (!source || !tokens.has(source) || !map) return;
    const sourceToken = tokens.get(source);
    const origin = tokenPosition(sourceToken, axes());
    const destination = grenadeTargetFromEvent(event);
    const sourceLabel = sourceToken.label || "Token";
    const ammoCost = ammoPerProjectile("grenade");
    const capacity = weaponCapacity("grenade");
    const ammo = Number(sourceToken.ammo ?? capacity);

    if (ammo < ammoCost) {
      status.textContent = `${sourceLabel}: reload Grenade; not enough ammo.`;
      renderTokenActions();
      return;
    }
    sourceToken.ammo = clamp(Math.trunc(ammo - ammoCost), 0, capacity);
    renderTokenAmmo();

    pendingGrenadeSource = null;
    pendingShootSource = null;
    pendingCriticalShot = false;
    pendingRicochet = null;
    activeAction = null;
    hideGrenadePreview();
    renderTokenActions();
    animateGrenade(origin, destination, weaponFor(source) === "grenade");
    status.textContent = `${sourceLabel} launched a grenade.`;
  }

  function rollShootOutcome(sourceToken, targetToken, forcedOutcome = null) {
    if (forcedOutcome) {
      if (isLaserWeapon(sourceToken.weapon) && (forcedOutcome === "ricochet" || forcedOutcome === "crit-ricochet")) return "hit";
      return forcedOutcome;
    }
    const accuracy = shotAccuracy(sourceToken, targetToken);
    const roll = Math.random() * 100;
    let threshold = accuracy.miss;
    if (roll < threshold) return "miss";
    threshold += accuracy.hit;
    if (roll < threshold) return "hit";
    threshold += accuracy.critical;
    if (roll < threshold) return "crit";

    if (isLaserWeapon(sourceToken.weapon)) return "hit";

    if (normalizeWeapon(sourceToken.weapon) === "sniper-rifle") {
      threshold += accuracy.pierce ?? 0;
      if (roll < threshold) return "pierce";
      return "penetrate";
    }

    threshold += accuracy.ricochet;
    if (roll < threshold) return "ricochet";
    return "crit-ricochet";
  }

  function findRicochetTarget(source, target, originalShooter = source) {
    for (const [element] of tokens) {
      if (element === source || element === target || element === originalShooter || !element.isConnected) continue;
      return element;
    }
    return null;
  }

  function performShoot(source, target, {
    criticalShot = false,
    forcedOutcome = null,
    killShot = false,
    ricochetDepth = 0,
    originalShooter = null,
  } = {}) {
    const sourceToken = tokens.get(source);
    const targetToken = tokens.get(target);
    if (!sourceToken || !targetToken || source === target || !map) return;
    const ricochetOriginalShooter = originalShooter ?? source;

    const lines = axes();
    const origin = tokenPosition(sourceToken, lines);
    const destination = tokenPosition(targetToken, lines);
    const weaponShot = activeAction === "shoot" && !killShot;
    const weaponKey = weaponFor(source);
    const sniperShot = weaponShot && weaponKey === "sniper-rifle";
    const laserShot = isLaserWeapon(weaponKey);
    const applyOverride = weaponShot && !criticalShot && shotOverride !== "normal";
    let outcome;
    if (applyOverride && shotOverride === "critical") outcome = "crit";
    else if (applyOverride && shotOverride === "miss") outcome = "miss";
    else if (applyOverride && shotOverride === "ricochet") outcome = sniperShot ? "pierce" : "ricochet";
    else if (applyOverride && shotOverride === "critochet") outcome = sniperShot ? "penetrate" : "crit-ricochet";
    else if (criticalShot) outcome = "crit";
    else if (forcedOutcome) outcome = forcedOutcome;
    else outcome = rollShootOutcome(sourceToken, targetToken, null);

    if (laserShot && (outcome === "ricochet" || outcome === "crit-ricochet")) outcome = "hit";

    const impacts = sniperShot
      ? {
        hit: { text: "HIT!", kind: "hit" },
        crit: { text: "CRIT!", kind: "crit" },
        miss: { text: "MISS!", kind: "miss" },
        pierce: { text: "PIERCE!", kind: "pierce" },
        penetrate: { text: "PENETRATE!!!", kind: "penetrate" },
      }
      : {
        hit: { text: "HIT!", kind: "hit" },
        crit: { text: "CRIT!", kind: "crit" },
        miss: { text: "MISS!", kind: "miss" },
        ricochet: { text: "RICOCHET!", kind: "ricochet" },
        "crit-ricochet": { text: "CRITOCHET!!!", kind: "crit-ricochet" },
      };
    let impact = { ...(impacts[outcome] ?? impacts.miss) };
    if (killShot && outcome === "hit") {
      impact = {
        text: "KILL!",
        kind: "kill-hit",
        onArrive: () => markTokenDead(target),
        suppressImpactText: true,
      };
    } else if (weaponShot && outcome !== "miss") {
      const criticalDamage = outcome === "crit" || outcome === "crit-ricochet";
      const damageRoll = rollWeaponDamage(weaponKey, criticalDamage);
      impact.onArrive = () => {
        damageToken(target, damageRoll.total);
        showDamageRolls(destination, map.width, map.height, damageRoll.rolls, impact.text, damageRoll.faces);
      };
    }

    if (sniperShot && (outcome === "pierce" || outcome === "penetrate")) {
      const previousOnArrive = impact.onArrive;
      impact.onArrive = () => {
        previousOnArrive?.();
        processPiercing(source, target, outcome === "penetrate");
      };
    }

    if (weaponShot && weaponKey === "laser-burst" && outcome !== "miss") {
      const previousOnArrive = impact.onArrive;
      impact.onArrive = () => {
        previousOnArrive?.();
        showLargeSmokePuff(destination, outcome === "crit" || outcome === "crit-ricochet");
        applyGrenadeSoot(target, false);
      };
    }

    const shakeLevel = outcome === "miss"
      ? null
      : outcome === "hit"
        ? "normal"
        : outcome === "crit-ricochet" || outcome === "penetrate"
          ? "crit-ricochet"
          : "critical";
    if (shakeLevel) shakeScreen(shakeLevel, sniperShot);
    else clearScreenShaking();
    if (weaponShot && weaponKey === "laser-burst") {
      animateLaserBurst(origin, destination, impact, outcome === "crit" || outcome === "crit-ricochet");
    } else animateShootPellet(origin, destination, impact, sniperShot);

    if (!criticalShot && (outcome === "ricochet" || outcome === "crit-ricochet")) {
      pendingShootSource = target;
      pendingCriticalShot = false;
      pendingRicochet = outcome;
      activeAction = killShot ? "kill" : "shoot";

      const ricochetTarget = ricochetDepth < Math.max(1, tokens.size)
        ? findRicochetTarget(source, target, ricochetOriginalShooter)
        : null;
      if (ricochetTarget) {
        shootAtTarget(ricochetTarget, {
          ricochetDepth: ricochetDepth + 1,
          originalShooter: ricochetOriginalShooter,
        });
      }
    }
    const sourceLabel = sourceToken.label || "Token";
    const targetLabel = targetToken.label || "another token";
    status.textContent = `${sourceLabel} shot ${targetLabel}: ${impact.text}`;
    renderTokenActions();
  }

  function renderContinuousBeam() {
    if (!continuousBeamSource || !continuousBeamTarget || !map) return;
    const sourceToken = tokens.get(continuousBeamSource);
    const targetToken = tokens.get(continuousBeamTarget);
    if (!sourceToken || !targetToken) return;

    let beam = board.querySelector(".gp-continuous-beam");
    if (!beam) {
      const namespace = "http://www.w3.org/2000/svg";
      beam = document.createElementNS(namespace, "svg");
      beam.classList.add("gp-continuous-beam");
      beam.setAttribute("viewBox", "0 0 100 100");
      beam.setAttribute("preserveAspectRatio", "none");
      beam.setAttribute("aria-hidden", "true");
      const outer = document.createElementNS(namespace, "line");
      outer.classList.add("outer");
      const inner = document.createElementNS(namespace, "line");
      inner.classList.add("inner");
      beam.append(outer, inner);
      board.append(beam);
    }

    const lines = axes();
    const origin = tokenPosition(sourceToken, lines);
    const destination = tokenPosition(targetToken, lines);
    const mapWidth = map.width;
    const mapHeight = map.height;
    const coordinates = {
      x1: `${origin.x / mapWidth * 100}%`,
      y1: `${origin.y / mapHeight * 100}%`,
      x2: `${destination.x / mapWidth * 100}%`,
      y2: `${destination.y / mapHeight * 100}%`,
    };
    for (const line of beam.querySelectorAll("line")) {
      for (const [attribute, value] of Object.entries(coordinates)) line.setAttribute(attribute, value);
    }

    const heldMs = Math.max(0, Date.now() - continuousBeamStartedAt);
    const glow = Math.min(30, 4 + heldMs / 250);
    const glowStrength = Math.min(100, 50 + heldMs / 50);
    beam.style.setProperty("--continuous-glow", `${glow}px`);
    beam.style.setProperty("--continuous-glow-strength", `${glowStrength}%`);
  }

  function showContinuousDamage(destination, amount = 1) {
    if (!map) return;
    const damage = document.createElement("div");
    damage.className = "gp-continuous-damage";
    damage.textContent = String(amount);
    damage.setAttribute("aria-hidden", "true");
    damage.style.left = `${destination.x / map.width * 100}%`;
    damage.style.top = `${destination.y / map.height * 100}%`;
    board.append(damage);
    startGravityNumberAnimation(damage, { centered: true, onFinish: () => damage.remove() });
  }

  function continuousBeamTargetIsUnderPointer() {
    if (!continuousBeamTarget || !lastPointerMove ||
        !Number.isFinite(lastPointerMove.clientX) || !Number.isFinite(lastPointerMove.clientY)) return true;
    const underPointer = document.elementFromPoint(lastPointerMove.clientX, lastPointerMove.clientY);
    return Boolean(underPointer instanceof Element && underPointer.closest(".gp-token") === continuousBeamTarget);
  }

  function continuousBeamTick() {
    if (!continuousBeamSource?.isConnected || !continuousBeamTarget?.isConnected ||
        activeAction !== "shoot" || !isContinuousBeamWeapon(weaponFor(continuousBeamSource))) {
      stopContinuousBeam();
      return;
    }
    if (!continuousBeamTargetIsUnderPointer()) { stopContinuousBeam(); return; }

    const sourceToken = tokens.get(continuousBeamSource);
    const targetToken = tokens.get(continuousBeamTarget);
    if (!sourceToken || !targetToken) { stopContinuousBeam(); return; }
    const weaponKey = weaponFor(continuousBeamSource);
    const capacity = weaponCapacity(weaponKey);
    if ((Number(sourceToken.ammo ?? capacity) || 0) <= 0) { stopContinuousBeam(); return; }

    sourceToken.ammo = clamp(Math.trunc(Number(sourceToken.ammo ?? 0) - 1), 0, capacity);
    renderTokenAmmo();
    // Climbing laser scales only with ammo spent during this hold.
    const damagePerTick = weaponKey === "climbing-laser"
      ? 1 + Math.floor(continuousBeamAmmoSpent / 20)
      : 1;
    damageToken(continuousBeamTarget, damagePerTick);
    continuousBeamAmmoSpent += 1;

    if (map) {
      const destination = tokenPosition(targetToken, axes());
      const left = destination.x / map.width * 100;
      const top = destination.y / map.height * 100;
      appendPelletTrail(left, top);
      showContinuousDamage(destination, damagePerTick);
    }
    renderContinuousBeam();
    if (sourceToken.ammo <= 0) stopContinuousBeam();
  }

  function stopContinuousBeam() {
    if (continuousBeamTimer !== null) clearInterval(continuousBeamTimer);
    continuousBeamTimer = null;
    continuousBeamSource = null;
    continuousBeamTarget = null;
    continuousBeamAmmoSpent = 0;
    continuousBeamPointerId = null;
    board.querySelector(".gp-continuous-beam")?.remove();
  }

  function startContinuousBeam(element, event) {
    stopContinuousBeam();
    stopFullAuto();
    continuousBeamSource = pendingShootSource ?? selectedToken;
    continuousBeamTarget = element;
    continuousBeamPointerId = event.pointerId ?? null;
    continuousBeamStartedAt = Date.now();
    lastPointerMove = event;

    if (!continuousBeamSource || !tokens.has(continuousBeamSource)) { stopContinuousBeam(); return; }
    pendingCriticalShot = false;
    pendingRicochet = null;
    renderContinuousBeam();
    continuousBeamTimer = setInterval(continuousBeamTick, continuousBeamIntervalMs);
  }

  function stopFullAuto() {
    if (fullAutoTimer !== null) clearInterval(fullAutoTimer);
    fullAutoTimer = null;
    fullAutoTarget = null;
    fullAutoPointerId = null;
  }

  function fullAutoTargetIsUnderPointer() {
    if (!fullAutoTarget || !lastPointerMove ||
        !Number.isFinite(lastPointerMove.clientX) || !Number.isFinite(lastPointerMove.clientY)) return true;
    const underPointer = document.elementFromPoint(lastPointerMove.clientX, lastPointerMove.clientY);
    return Boolean(underPointer instanceof Element && underPointer.closest(".gp-token") === fullAutoTarget);
  }

  function fireFullAutoProjectile(element) {
    if (activeAction !== "shoot" || weaponFor(selectedToken) !== "full-auto") { stopFullAuto(); return false; }
    pendingShootSource = selectedToken;
    pendingCriticalShot = false;
    pendingRicochet = null;
    return shootAtTarget(element);
  }

  function fullAutoTick() {
    if (!fullAutoTarget?.isConnected || activeAction !== "shoot" || weaponFor(selectedToken) !== "full-auto") {
      stopFullAuto();
      return;
    }
    if (!fullAutoTargetIsUnderPointer()) return;
    if (!fireFullAutoProjectile(fullAutoTarget)) stopFullAuto();
  }

  function startFullAuto(element, event) {
    stopFullAuto();
    fullAutoTarget = element;
    fullAutoPointerId = event.pointerId ?? null;
    lastPointerMove = event;
    if (!fireFullAutoProjectile(element)) { stopFullAuto(); return; }
    fullAutoTimer = setInterval(fullAutoTick, fullAutoIntervalMs);
  }

  function shootAtTarget(element, { ricochetDepth = 0, originalShooter = null } = {}) {
    const shootSource = pendingShootSource;
    if (!shootSource || shootSource === element || !tokens.has(element)) return false;
    const criticalShot = pendingCriticalShot;
    const ricochet = pendingRicochet;
    const killShot = activeAction === "kill";
    const weaponShot = activeAction === "shoot";
    const shootSourceToken = tokens.get(shootSource);
    const weaponKey = normalizeWeapon(shootSourceToken?.weapon);
    const ricochetOriginalShooter = originalShooter ?? shootSource;

    if (weaponShot) {
      const ammoCost = ammoPerProjectile(weaponKey);
      const capacity = weaponCapacity(weaponKey);
      const ammo = Number(shootSourceToken.ammo ?? capacity);
      if (ammo < ammoCost) {
        status.textContent = `${shootSourceToken.label || "Token"}: reload ${weaponConfigFor(weaponKey).label}; not enough ammo.`;
        renderTokenActions();
        return false;
      }
      shootSourceToken.ammo = clamp(Math.trunc(ammo - ammoCost), 0, capacity);
      renderTokenAmmo();
    }

    pendingShootSource = null;
    pendingCriticalShot = false;
    pendingRicochet = null;
    const shotOptions = criticalShot
      ? { criticalShot: true }
      : ricochet === "crit-ricochet" && !isLaserWeapon(weaponKey)
        ? { forcedOutcome: "crit" }
        : {};
    performShoot(shootSource, element, {
      ...shotOptions,
      killShot,
      ricochetDepth,
      originalShooter: ricochetOriginalShooter,
    });
    if (!pendingShootSource) {
      pendingShootSource = selectedToken;
      pendingCriticalShot = criticalShot;
    }
    renderTokenActions();
    return true;
  }

  function deselectToken() {
    const token = selectedToken ? tokens.get(selectedToken) : null;
    stopFullAuto();
    stopContinuousBeam();
    if (drag) cancelDrag();
    if (document.activeElement instanceof Element &&
        (document.activeElement === selectedToken || tokenActions.contains(document.activeElement))) {
      document.activeElement.blur();
    }
    selectedToken?.setAttribute("aria-pressed", "false");
    selectedToken = null;
    activeAction = null;
    pendingShootSource = null;
    pendingCriticalShot = false;
    pendingRicochet = null;
    pendingGrenadeSource = null;
    renderTokenActions();
    hideLaserSight();
    hideAccuracyRoundel();
    hideGrenadePreview();
    imageSettings.disabled = true;
    imageLabel.textContent = "Select a token";
    removeImageButton.disabled = true;
    tokenSizeInput.value = 100;
    tokenSizeInput.disabled = true;
    status.textContent = token?.label ? `${token.label} deselected.` : "Token deselected.";
  }

  function selectToken(element, force = false) {
    if (pendingShootSource && pendingShootSource !== element) {
      shootAtTarget(element);
      return;
    }
    if (selectedToken === element) {
      renderTokenActions();
      return;
    }
    if (!force && activeAction && selectedToken) {
      if (document.activeElement === element && selectedToken.isConnected) {
        selectedToken.focus({ preventScroll: true });
      }
      return;
    }
    if (document.activeElement === tokenSizeInput) tokenSizeInput.blur();
    selectedToken?.setAttribute("aria-pressed", "false");
    selectedToken = element;
    element.setAttribute("aria-pressed", "true");
    const token = tokens.get(element);
    imageSettings.disabled = !canEditBoard();
    imageLabel.textContent = `Image for ${token.label}`;
    removeImageButton.disabled = !(token.image || token.imagePath);
    setTokenSizeInput(token);
    renderTokenActions();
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
        status.textContent = "Run the latest GP/supabase.sql to resize tokens in shared rooms.";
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

  weaponsActions?.addEventListener("click", (event) => {
    const button = event.target instanceof Element
      ? event.target.closest("button[data-weapon]")
      : null;
    if (!button || !weaponsActions.contains(button) || !selectedToken) return;
    const token = tokens.get(selectedToken);
    if (!token) return;

    const weaponKey = normalizeWeapon(button.dataset.weapon);
    if (token.weapon !== weaponKey) {
      token.weapon = weaponKey;
      token.ammo = weaponCapacity(weaponKey);
      pendingRicochet = null;
    }
    if (isLaserWeapon(weaponKey) && (shotOverride === "ricochet" || shotOverride === "critochet")) {
      shotOverride = "normal";
    }
    renderTokenActions();
    status.textContent = `${token.label}: ${weaponConfigFor(weaponKey).label} selected; ${token.ammo} ammo.`;
  });

  overrideActions?.addEventListener("click", (event) => {
    const button = event.target instanceof Element
      ? event.target.closest("button[data-override]")
      : null;
    if (!button || !overrideActions.contains(button)) return;
    shotOverride = button.dataset.override || "normal";
    overrideMenuOpen = false;
    renderTokenActions();
    status.textContent = `Override: ${button.textContent.trim()} selected.`;
  });

  tokenActions.addEventListener("click", (event) => {
    const button = event.target instanceof Element
      ? event.target.closest("button[data-action]")
      : null;
    if (!button || !tokenActions.contains(button) || !selectedToken) return;
    const token = tokens.get(selectedToken);
    if (!token) return;
    const action = button.dataset.action;
    const label = button.textContent.trim();

    if (action === "deselect") {
      deselectToken();
      return;
    }

    if (action === "override") {
      overrideMenuOpen = !overrideMenuOpen;
      renderTokenActions();
      return;
    }

    if (action === "reload") {
      reloadWeapon(selectedToken);
      status.textContent = `${token.label} reloaded: ${tokens.get(selectedToken)?.ammo ?? 0} ammo.`;
      renderTokenActions();
      return;
    }

    if (action === "heal") clearTokenDead(selectedToken);

    if (action === "shoot" || action === "critical-shot" || action === "kill") {
      const critical = action === "critical-shot";
      if (activeAction !== action || !pendingShootSource) pendingShootSource = selectedToken;
      pendingCriticalShot = critical;
      pendingRicochet = null;
      pendingGrenadeSource = null;
      activeAction = action;
      if (critical) status.textContent = `${token.label}: choose another token for a critical shot.`;
      else if (action === "kill") status.textContent = `${token.label}: choose another token to kill.`;
      else status.textContent = `${token.label}: choose another token to shoot.`;
    } else if (action === "grenade") {
      activeAction = "grenade";
      pendingShootSource = null;
      pendingCriticalShot = false;
      pendingRicochet = null;
      pendingGrenadeSource = selectedToken;
      status.textContent = `${token.label}: choose a square for a grenade. Hold Alt to prevent snapping.`;
    } else {
      activeAction = action;
      pendingShootSource = null;
      pendingCriticalShot = false;
      pendingRicochet = null;
      pendingGrenadeSource = null;
      if (action === "heal") status.textContent = `${token.label} healed.`;
      else status.textContent = `${token.label}: ${label} selected.`;
    }
    renderTokenActions();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!selectedToken && !activeAction && !pendingShootSource && !pendingGrenadeSource) return;
    event.preventDefault();
    deselectToken();
  });

  function refreshTargetingForAlt(event) {
    if (event.key !== "Alt") return;
    altKeyPressed = event.type === "keydown";
    const current = lastPointerMove
      ? Object.create(lastPointerMove, { altKey: { value: altKeyPressed } })
      : { altKey: altKeyPressed };
    updateLaserSightFromPointer(current);
    if (activeAction === "grenade") renderGrenadePreview(current);
  }
  document.addEventListener("keydown", refreshTargetingForAlt);
  document.addEventListener("keyup", refreshTargetingForAlt);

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
      candidate.className = "gp-token-image";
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
    if (token.moving || (token.column === column && token.row === row)) return;
    token.moving = true;
    renderToken(element, { ...token, column, row });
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
    if (!token || drag || !Object.hasOwn(directions, event.key)) return;
    event.preventDefault();
    const [dx, dy] = directions[event.key];
    const [columns, rows] = axes();
    moveToken(event.target, clamp(token.column + dx, columns.first, columns.last),
      clamp(token.row + dy, rows.first, rows.last));
  });

  function pointerPosition(event) {
    const bounds = board.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * map.width / bounds.width,
      y: (event.clientY - bounds.top) * map.height / bounds.height,
    };
  }

  board.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || drag) return;

    if (grenadeTargetingPending()) {
      event.preventDefault();
      launchGrenadeFromEvent(event);
      return;
    }

    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(".gp-token")) return;
    if (!selectedToken && !activeAction && !pendingShootSource && !pendingGrenadeSource) return;
    event.preventDefault();
    deselectToken();
  });

  tokenLayer.addEventListener("pointerdown", (event) => {
    const element = event.target instanceof Element
      ? event.target.closest(".gp-token")
      : null;

    if (grenadeTargetingPending() && event.button === 0 && !drag) {
      event.preventDefault();
      event.stopPropagation();
      launchGrenadeFromEvent(event);
      return;
    }

    const token = tokens.get(element);
    if (!element || !token || drag || event.button !== 0) return;

    if (pendingShootSource && pendingShootSource !== element) {
      event.preventDefault();
      if (activeAction === "shoot" && weaponFor(pendingShootSource) === "full-auto") {
        startFullAuto(element, event);
      } else if (activeAction === "shoot" && isContinuousBeamWeapon(weaponFor(pendingShootSource))) {
        startContinuousBeam(element, event);
      } else shootAtTarget(element);
      return;
    }

    if (activeAction && selectedToken && element !== selectedToken) {
      event.preventDefault();
      return;
    }

    if (token.moving) return;
    selectToken(element);
    const pointer = pointerPosition(event);
    const center = tokenPosition(token, axes());
    drag = {
      element,
      pointerId: event.pointerId,
      offsetX: center.x - pointer.x,
      offsetY: center.y - pointer.y,
    };
    element.setPointerCapture(event.pointerId);
    element.classList.add("is-dragging");
  });

  window.addEventListener("pointermove", (event) => {
    lastPointerMove = event;
    altKeyPressed = event.altKey;
    updateLaserSightFromPointer(event);
    renderGrenadePreview(event);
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
      placeToken(drag.element, clamp(x + drag.offsetX, 0, map.width), clamp(y + drag.offsetY, 0, map.height));
    });
  });

  document.addEventListener("pointerup", stopFullAuto);
  document.addEventListener("pointercancel", stopFullAuto);
  window.addEventListener("blur", stopFullAuto);
  document.addEventListener("pointerup", stopContinuousBeam);
  document.addEventListener("pointercancel", stopContinuousBeam);
  window.addEventListener("blur", stopContinuousBeam);

  window.addEventListener("pointerup", (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    const { x, y } = pointerPosition(event);
    const [columns, rows] = axes();
    const { element, offsetX, offsetY } = drag;
    cancelDrag();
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

  async function loadSharedMap(currentMap, { download = false } = {}) {
    const videoMap = currentMap.kind === "video";
    mapStatus.textContent = download ? "Streaming interrupted. Downloading the shared video…"
      : videoMap ? "Loading shared video…" : "Loading shared map…";
    if (videoMap && !download) {
      const url = await room.videoUrl(currentMap.path).catch(() => null);
      if (currentMap !== map) return;
      if (url) {
        currentMap.url = url;
        currentMap.streaming = true;
        showMapMedia();
        return;
      }
      mapStatus.textContent = "Downloading shared video…";
    }
    try {
      const url = await room.asset(currentMap.path, mapLibrary.videoContentType(currentMap.path));
      if (currentMap !== map) {
        URL.revokeObjectURL(url);
        return;
      }
      currentMap.url = url;
      showMapMedia();
      if (!videoMap) mapStatus.textContent = "";
    } catch (error) {
      if (currentMap === map) {
        const detail = error?.message ? ` ${error.message}` : "";
        mapStatus.textContent = `Could not load the shared ${videoMap ? "video" : "map"}.${detail} Reload to retry.`;
      }
    }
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
    if (roomState && Number(next.revision) <= Number(roomState.revision)) return;
    const geometryChanged = !roomState || Number(next.geometry_version) !== Number(roomState.geometry_version);
    if (geometryChanged) cancelDrag();
    roomState = next;
    window.GpChat.clearThrough(next.chat_cleared_through ?? 0);
    const color = next.grid.color ?? defaultGridStyle.color;
    const opacity = next.grid.opacity ?? defaultGridStyle.opacity;
    if (color !== gridStyle.color || opacity !== gridStyle.opacity) {
      gridStyle = { color, opacity };
      if (!appearance.open) renderGridStyle(gridStyle);
    }
    if (!next.map) {
      if (map) {
        clearBoard(room.isOwner ? "Choose an image or video map to start." : "Waiting for the DM to choose a map.");
        if (room.isOwner) mapLibrary.refresh();
      }
      return;
    }

    if (geometryChanged) {
      grid = next.grid;
      gridAxes = null;
      setGridInputs();
      if (map?.path !== next.map.path) {
        const kind = mapLibrary.videoContentType(next.map.path) ? "video" : "image";
        replaceMap({ ...next.map, kind, url: null });
        loadSharedMap(map);
        showMap();
      } else {
        renderGrid();
      }
    }

    const lines = axes();
    for (const [id, latest] of Object.entries(next.tokens)) {
      let element = sharedTokens.get(id);
      if (!element) {
        element = makeToken({ id, label: latest.label, image: null, imagePath: null, imageRequest: 0 }, latest.color);
        sharedTokens.set(id, element);
      }
      const token = tokens.get(element);
      const positionChanged = token.column !== latest.column || token.row !== latest.row;
      const size = latest.size ?? 100;
      const sizeChanged = (token.size ?? 100) !== size;
      token.column = latest.column;
      token.row = latest.row;
      token.size = size;
      if (sizeChanged && selectedToken === element) setTokenSizeInput(token);
      if (token.imagePath !== latest.imagePath) {
        token.imagePath = latest.imagePath;
        setPortrait(element, token, null);
        if (token.imagePath) loadSharedPortrait(element, token, token.imagePath);
      }
      if (drag?.element !== element && (geometryChanged || ((positionChanged || sizeChanged) && !token.moving))) {
        renderToken(element, token, lines);
      }
    }
    if (activeAction === "grenade" && pendingGrenadeSource) renderGrenadePreview(lastPointerMove);
  }

  async function sendChange(action, data) {
    const activeRoom = room;
    function applyIfOpen(state) {
      if (room === activeRoom) applyRoomState(state);
    }
    try {
      applyIfOpen(await activeRoom.change(action, data));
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
    mapInput.disabled = true;
    applyGridButton.hidden = true;
    copyInviteButton.hidden = true;
    inviteLink.hidden = true;
    inviteLink.value = "";
    clearBoard(message);
    mapLibrary.close();
    window.GpChat.close();
    management.setCurrentRoom(null, null);
  }

  function roomUnavailable() {
    if (!room) return;
    roomStatus.textContent = "This shared room is no longer available.";
    closeSharedRoom("This room and its player invite are no longer available.");
    management.refresh();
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
      if (roomInvite && roomUrl.hash) {
        roomUrl.hash = "";
        history.replaceState(null, "", roomUrl);
      }
      mapInput.disabled = !room.isOwner;
      if (room.isOwner) mapLibrary.open(room.mapLibrary, useSavedMap);
      applyGridButton.hidden = !room.isOwner;
      copyInviteButton.hidden = !room.isOwner;
      if (!room.isOwner) emptyBoard.textContent = "Waiting for the DM to upload a map.";
      else emptyBoard.textContent = "Choose an image or video map to start.";
      boardHelp.textContent = room.isOwner ? dmBoardHelp : "Drag a token or focus one and use the arrow keys.";
      const role = room.isOwner ? "DM" : "Player";
      applyRoomState(room.initial);
      roomStatus.textContent = `${role} · Connecting`;
      room.watch(applyRoomState, (connectionStatus) => {
        roomStatus.textContent = `${role} · ${connectionStatus}`;
      }, roomUnavailable);
      window.GpChat.open(room.chat);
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

  new ResizeObserver(([entry]) => renderGrid(entry.contentRect.width)).observe(board);
  startRoom();
})();
