(() => {
  "use strict";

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
  const status = document.getElementById("status");
  const emptyBoard = document.getElementById("empty-board");
  const boardHelp = document.getElementById("board-help");
  const createRoomButton = document.getElementById("create-room");
  const openRoomLink = document.getElementById("open-room");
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
  const roomUrl = new URL(location.href);
  const roomId = roomUrl.searchParams.get("room");
  const roomInvite = new URLSearchParams(roomUrl.hash.slice(1)).get("invite");
  const dmBoardHelp = boardHelp.textContent;
  const sync = window.VttSync;
  const mapLibrary = window.VttMapLibrary;
  const management = window.VttManagement;
  let room = null;
  let roomState = null;
  let selectedToken = null;
  let map = null;
  let mapRequest = 0;
  let grid = { size: sizeInput.valueAsNumber, x: 0, y: 0 };
  let gridAxes;
  let renderedGrid;
  let gridStyle = { color: colorInput.value, opacity: opacityInput.valueAsNumber };
  const defaultGridStyle = { ...gridStyle };
  let lastCreatedRoom;
  let roomRequest = 0;
  let accountVersion = 0;
  let drag = null;
  let fullscreenPending = false;
  const inertMapSiblings = [];

  function canEditBoard() {
    return roomId === null || room?.isOwner;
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
    mapLibrary.setActive(map?.path ?? map?.id);
    if (map?.url) showMapMedia();
  }

  function leaveMapFullscreen() {
    if (mapWorkspace.classList.contains("is-expanded-map")) setExpandedMap(false);
    if (document.fullscreenElement === mapWorkspace) document.exitFullscreen().catch(() => {});
  }

  function clearBoard(message) {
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

  function showLocalMap(candidate, name) {
    cancelDrag();
    replaceMap(candidate);
    showMap();

    const [columns, rows] = axes();
    for (const [element, token] of tokens) {
      token.column = clamp(token.column, columns.first, columns.last);
      token.row = clamp(token.row, rows.first, rows.last);
      renderToken(element, token, [columns, rows]);
    }
    mapStatus.textContent = `Loaded ${name}.`;
  }

  async function useSavedMap(entry) {
    if (!canEditBoard() || (entry.path ?? entry.id) === (map?.path ?? map?.id)) return;
    const request = ++mapRequest;
    if (!room) {
      const { id, kind, width, height, file, name } = entry;
      showLocalMap({ id, kind, width, height, url: URL.createObjectURL(file) }, name);
      return;
    }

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
    if (request !== mapRequest) {
      URL.revokeObjectURL(url);
      return;
    }

    if (room) {
      const geometryVersion = Number(roomState.geometry_version);
      URL.revokeObjectURL(url);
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
          mapStatus.textContent = "The video uploaded, but Supabase could not save it to the room. Run the latest VTT/supabase.sql and try again.";
        } else {
          mapStatus.textContent = `Could not share the map. ${message}`;
        }
      }
      return;
    }

    const id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    showLocalMap({ ...candidate, id }, file.name);
    mapLibrary.rememberLocal({
      id, file, name: file.name, kind: candidate.kind, width, height, createdAt: Date.now(),
    });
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
      if (room && (draft.color !== gridStyle.color || draft.opacity !== gridStyle.opacity)) {
        await sendChange("grid_style", draft);
      } else if (!room) {
        gridStyle = draft;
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

  gridSettings.addEventListener("input", () => {
    if (roomId !== null) return;
    const next = readGrid();
    if (!map || !Object.values(next).every(Number.isSafeInteger) || next.size < 1) return;
    cancelDrag();
    const oldLines = axes();
    grid = next;
    gridAxes = null;
    const newLines = axes();
    for (const [element, token] of tokens) {
      const { x, y } = tokenPosition(token, oldLines);
      token.column = cellAt(x, newLines[0]);
      token.row = cellAt(y, newLines[1]);
      renderToken(element, token, newLines);
    }
    renderGrid();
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
    const token = {
      label,
      column: columns.first + slot % width,
      row: rows.first + Math.floor(slot / width),
      image: null,
      imageRequest: 0,
    };
    const color = colors[(number - 1) % colors.length];
    if (room) {
      const id = crypto.randomUUID();
      const { column, row } = token;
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
        addButton.disabled = !map || !canEditBoard();
      }
      return;
    }
    const element = makeToken(token, color);
    renderToken(element, token, [columns, rows]);
    selectToken(element);
    labelInput.value = "";
    status.textContent = `Added token ${label}.`;
  });

  function selectToken(element) {
    if (selectedToken === element) return;
    if (document.activeElement === tokenSizeInput) tokenSizeInput.blur();
    selectedToken?.setAttribute("aria-pressed", "false");
    selectedToken = element;
    element.setAttribute("aria-pressed", "true");
    const token = tokens.get(element);
    imageSettings.disabled = !canEditBoard();
    imageLabel.textContent = `Image for ${token.label}`;
    removeImageButton.disabled = !(token.image || token.imagePath);
    setTokenSizeInput(token);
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

    if (!room) {
      token.size = size;
      if (drag?.element !== element) renderToken(element, token);
      return;
    }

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

    if (request !== token.imageRequest) {
      URL.revokeObjectURL(candidate.src);
      return;
    }

    if (room) {
      URL.revokeObjectURL(candidate.src);
      try {
        const path = await room.upload(file);
        if (request !== token.imageRequest) return;
        await sendChange("portrait", { id: token.id, path });
        if (request === token.imageRequest) status.textContent = `Image attached to ${token.label}.`;
      } catch (error) {
        if (request === token.imageRequest) showError(error);
      }
      return;
    }

    setPortrait(element, token, candidate);
    status.textContent = `Image attached to ${token.label}.`;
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
      if (room) await sendChange("portrait", { id: token.id, path: null });
      else setPortrait(element, token, null);
      if (element === selectedToken) tokenImageInput.focus();
      status.textContent = `Image removed from ${token.label}.`;
    } catch (error) {
      showError(error);
    }
  });

  async function moveToken(element, column, row) {
    const token = tokens.get(element);
    if (token.column === column && token.row === row) return;
    if (room) {
      if (token.moving) return;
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
    } else {
      token.column = column;
      token.row = row;
      renderToken(element, token);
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

  tokenLayer.addEventListener("pointerdown", (event) => {
    const element = event.target;
    const token = tokens.get(element);
    if (!token || token.moving || drag || event.button !== 0) return;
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
    window.VttChat.clearThrough(next.chat_cleared_through ?? 0);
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

  function dmRoomUrl(id) {
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("room", id);
    return url.href;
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
    window.VttChat.close();
    management.setCurrentRoom(null, null);
  }

  function roomUnavailable() {
    if (!room) return;
    roomStatus.textContent = "This shared room is no longer available.";
    closeSharedRoom("This room and its player invite are no longer available.");
    management.refresh();
  }

  function roomsDeleted(id) {
    if (id === null || id === lastCreatedRoom) openRoomLink.hidden = true;
    if (room && (id === roomId || (id === null && room.isOwner))) roomUnavailable();
  }

  management.initialize(dmRoomUrl, roomsDeleted, () => {
    if (room?.isOwner) mapLibrary.refresh();
  });

  createRoomButton.addEventListener("click", async () => {
    const version = accountVersion;
    createRoomButton.disabled = true;
    roomStatus.textContent = "Creating room…";
    try {
      const id = await sync.create();
      if (version !== accountVersion) return;
      lastCreatedRoom = id;
      openRoomLink.href = dmRoomUrl(id);
      openRoomLink.hidden = false;
      roomStatus.textContent = "Your shared room is ready. It opens in a new tab.";
      management.refresh();
    } catch (error) {
      if (version === accountVersion) roomStatus.textContent = error.message;
    } finally {
      createRoomButton.disabled = false;
    }
  });

  copyInviteButton.addEventListener("click", async () => {
    const activeRoom = room;
    try {
      const code = await activeRoom.invite();
      if (room !== activeRoom) return;
      const url = new URL(location.href);
      url.hash = new URLSearchParams({ invite: code }).toString();
      inviteLink.value = url.href;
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
    if (roomId === null) {
      mapInput.disabled = false;
      mapLibrary.open(mapLibrary.local, useSavedMap);
      createRoomButton.hidden = !sync.configured;
      if (!sync.configured) roomStatus.textContent = "Local board. Shared rooms need Supabase setup.";
      return;
    }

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
    accountVersion++;
    lastCreatedRoom = undefined;
    openRoomLink.hidden = true;
    openRoomLink.removeAttribute("href");
    if (roomId === null) {
      roomStatus.textContent = "";
    } else {
      closeSharedRoom(user ? "Loading shared board…" : "Sign in through Account to return to this room.");
      if (user) startRoom(user.id);
      else roomStatus.textContent = "Signed out of the shared room.";
    }
    management.accountChanged(user);
  });

  new ResizeObserver(([entry]) => renderGrid(entry.contentRect.width)).observe(board);
  startRoom();
})();
