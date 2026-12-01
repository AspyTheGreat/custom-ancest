(() => {
  "use strict";

  const geometry = window.VttVisibilityGeometry;
  const get = id => document.getElementById(id);
  const defaults = {
    revision: 0, settings: { fogEnabled: false, dynamicLightingEnabled: false, sharedVision: false },
    fog: [], barriers: [], can_undo_fog: false, can_undo_barriers: false,
  };
  const defaultVision = { enabled: false, rangeFt: 60 };
  const syncInterrupted = "Visibility sync interrupted. The room will retry automatically.";
  const maxCanvasSide = 4096;
  const maxCanvasPixels = 2097152;
  const lightingFrameBudget = 8;
  const complexLightingInterval = 1000 / 30;
  const movementFrameInterval = 1000 / 60;

  function create({ pointerPosition, setEditing, applyRoomState, sendChange }) {
    const board = get("board");
    const mask = get("visibility-mask");
    const editorCanvas = get("visibility-editor");
    const menu = get("visibility-menu");
    const settings = get("visibility-settings");
    const toggles = {
      fogEnabled: get("fog-enabled"),
      dynamicLightingEnabled: get("lighting-enabled"),
      sharedVision: get("shared-vision"),
    };
    const preview = get("visibility-preview");
    const previewField = get("visibility-player-field");
    const previewPlayer = get("visibility-player");
    const status = get("visibility-status");
    const loadStatus = get("visibility-load-status");
    const tokenMenu = get("token-menu");
    const tokenForm = get("token-vision");
    const tokenEnabled = get("token-vision-enabled");
    const tokenRange = get("token-vision-range");
    const tokenPlayer = get("token-vision-player");
    const tokenSave = get("token-vision-save");
    const tokenStatus = get("token-vision-status");
    const visionCache = new Map();
    const visualPositions = new Map();
    let room;
    let scene;
    let config = defaults;
    let selectedToken;
    let tokenBaseline;
    let tokenSaving;
    let rosterRead;
    let rosterDirty = false;
    let rosterError;
    let roster;
    let loading;
    let saving;
    let width;
    let height;
    let frame;
    let maskDirty = false;
    let motionOnly = false;
    let nextMotionPaint = 0;
    let editorDirty = false;
    let paintedView = {};
    let paintedFog = [];
    let paintedSight = [];
    let fogPath;
    let combinedSight;
    let visionPath;
    let preparedWalls;
    let wallKey = "";

    const editor = window.VttVisibilityEditor.create({
      canvas: editorCanvas,
      state: () => ({ scene, config, ready: ready(), owner: room?.isOwner, pending: Boolean(saving) }),
      pointAt: pointerPosition,
      invalidate: () => invalidate(false, true),
      commit: change,
      onMode: mode => {
        setEditing(Boolean(mode));
        menu.classList.toggle("is-editing", Boolean(mode));
        editorCanvas.hidden = !mode;
        invalidate(true, true);
      },
      report: message => { status.textContent = message; },
    });

    function ready() {
      return Boolean(scene && config.revision === scene.visibilityRevision);
    }

    function gate(active) {
      mask.classList.toggle("is-awaiting-visibility", active);
      board.classList.toggle("is-visibility-loading", active);
      if (active) mask.hidden = false;
    }

    function restriction() {
      const { fogEnabled, dynamicLightingEnabled, sharedVision } = config.settings;
      if (room.isOwner) {
        if (editor.mode) return { fog: editor.mode === "fog", alpha: 0.46 };
        if (preview.value === "dm") return {};
        return { fog: fogEnabled, lighting: true, scope: preview.value,
          player: previewPlayer.value, token: selectedToken, alpha: 1 };
      }
      return { fog: fogEnabled, lighting: dynamicLightingEnabled,
        scope: sharedVision ? "shared" : "player", player: room.userId, alpha: 1 };
    }

    function canvasContext(canvas) {
      const { area } = scene;
      if (!width || !height) {
        const rect = board.getBoundingClientRect();
        width = rect.width;
        height = rect.height;
      }
      if (!width || !height) return null;
      const scale = Math.min(window.devicePixelRatio || 1, 2, maxCanvasSide / Math.max(width, height),
        Math.sqrt(maxCanvasPixels / width / height));
      const w = Math.max(1, Math.floor(width * scale));
      const h = Math.max(1, Math.floor(height * scale));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const sx = w / area.width;
      const sy = h / area.height;
      ctx.setTransform(sx, 0, 0, sy, -area.left * sx, -area.top * sy);
      return ctx;
    }

    function release(canvas) {
      canvas.hidden = true;
      if (canvas.width !== 1) canvas.width = 1;
      if (canvas.height !== 1) canvas.height = 1;
    }

    function revealPath() {
      if (fogPath) return fogPath;
      fogPath = new Path2D();
      const { tile } = geometry;
      for (const [top, bottom, spans] of config.fog) {
        for (let i = 0; i < spans.length; i += 2) {
          fogPath.rect(spans[i] * tile, top * tile, (spans[i + 1] - spans[i]) * tile, (bottom - top) * tile);
        }
      }
      return fogPath;
    }

    function tokenSight(token) {
      const { grid, area, geometryVersion } = scene;
      const position = visualPositions.get(token.id) ?? token;
      const key = [position.x, position.y, token.vision.rangeFt, grid.size, grid.feetPerCell, geometryVersion].join(":");
      const cached = visionCache.get(token.id);
      if (cached?.key === key && cached.walls === preparedWalls) return cached.sight;
      const radius = geometry.visionRadius(position, token.vision.rangeFt, grid, area);
      const nearby = geometry.nearbyWalls(position, radius, preparedWalls.walls);
      const relevant = nearby.map(({ wall }) => wall.key).join("|");
      const sight = cached?.key === key && cached.relevant === relevant ? cached.sight
        : geometry.lineOfSight({ x: position.x, y: position.y }, radius, nearby, preparedWalls.crossings);
      visionCache.set(token.id, { key, walls: preparedWalls, relevant, sight });
      return sight;
    }

    function contributes(token, view) {
      return token.vision.enabled && token.vision.rangeFt > 0 &&
        (view.scope === "shared" || (view.scope === "token" && token.id === view.token) ||
        (view.scope === "player" && view.player && token.assignedUserId === view.player));
    }

    function collectSight(view) {
      preparedWalls ??= geometry.prepareWalls(config.barriers);
      return scene.tokens.filter(token => contributes(token, view)).map(tokenSight).filter(Boolean);
    }

    function unionPath(sight) {
      if (combinedSight?.length === sight.length && sight.every((shape, i) => shape === combinedSight[i])) return visionPath;
      const path = new Path2D();
      for (const shape of sight) {
        if (!shape.path) {
          const outline = new Path2D();
          if (shape.points) {
            outline.moveTo(shape.points[0].x, shape.points[0].y);
            for (let i = 1; i < shape.points.length; i++) outline.lineTo(shape.points[i].x, shape.points[i].y);
          } else {
            outline.moveTo(shape.x + shape.radius, shape.y);
            outline.arc(shape.x, shape.y, shape.radius, 0, 2 * Math.PI);
          }
          outline.closePath();
          shape.path = outline;
        }
        path.addPath(shape.path);
      }
      combinedSight = sight;
      visionPath = path;
      return path;
    }

    function updateTokenVisibility(token) {
      const position = visualPositions.get(token.id) ?? token;
      const hidden = !room?.isOwner && ((paintedView.fog && !geometry.isRevealed(paintedFog, position)) ||
        (paintedView.lighting && !paintedSight.some(shape => geometry.inSight(shape, position))));
      token.element.classList.toggle("is-visibility-hidden", hidden);
    }

    function updateTokens(view = {}, sight = []) {
      paintedView = view;
      paintedFog = config.fog;
      paintedSight = sight;
      for (const token of scene?.tokens ?? []) updateTokenVisibility(token);
    }

    function moveToken(id, position, continuous) {
      const previous = visualPositions.get(id);
      if (position) visualPositions.set(id, position);
      else visualPositions.delete(id);
      const token = scene?.tokens.find(item => item.id === id);
      if (!room || !scene?.area || !token || !ready()) return;
      // Hit targets and labels use the mask currently on screen between lighting frames.
      updateTokenVisibility(token);
      const view = restriction();
      if (view.lighting && contributes(token, view) &&
        (!continuous || position?.x !== previous?.x || position?.y !== previous?.y)) {
        invalidate(true, false, continuous);
      }
    }

    function renderMask() {
      if (!room || !scene?.area) {
        updateTokens();
        gate(false);
        release(mask);
        return;
      }
      if (!ready() && !room.isOwner) {
        gate(true);
        return;
      }
      const view = restriction();
      if (!view.fog && !view.lighting) {
        combinedSight = visionPath = undefined;
        updateTokens();
        gate(false);
        release(mask);
        return;
      }

      const ctx = canvasContext(mask);
      if (!ctx) {
        gate(!room.isOwner);
        return;
      }
      const { left, top, width, height } = scene.area;
      const sight = view.lighting ? collectSight(view) : [];
      ctx.save();
      ctx.fillStyle = view.alpha === 1 ? "#000" : "rgba(0, 0, 0, 0.46)";
      ctx.fillRect(left, top, width, height);
      if (view.fog) ctx.clip(revealPath());
      if (view.lighting) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = "#000";
        ctx.fill(unionPath(sight));
      } else {
        ctx.clearRect(left, top, width, height);
      }
      ctx.restore();
      updateTokens(view, sight);
      gate(false);
      mask.hidden = false;
    }

    function renderEditor() {
      if (!editor.mode || !scene?.area) {
        release(editorCanvas);
        return;
      }
      const ctx = canvasContext(editorCanvas);
      if (!ctx) return;
      const rect = board.getBoundingClientRect();
      ctx.save();
      editor.render(ctx, Math.max(scene.area.width / rect.width, scene.area.height / rect.height));
      ctx.restore();
    }

    function invalidate(drawMask, drawEditor = false, continuous = false) {
      if (drawMask) {
        motionOnly = continuous && (!maskDirty || motionOnly);
        maskDirty = true;
      }
      editorDirty ||= drawEditor;
      if (frame || (!maskDirty && !editorDirty)) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        const now = performance.now();
        if (maskDirty && (!motionOnly || now >= nextMotionPaint)) {
          maskDirty = false;
          renderMask();
          const finished = performance.now();
          nextMotionPaint = finished - now > lightingFrameBudget
            ? Math.max(now + complexLightingInterval, finished + movementFrameInterval)
            : 0;
        }
        if (editorDirty) {
          editorDirty = false;
          renderEditor();
        }
        if (maskDirty) invalidate(false);
      });
    }

    function syncControls() {
      const current = ready();
      if (current) {
        if (status.textContent === syncInterrupted) status.textContent = "";
        loadStatus.textContent = "";
      }
      settings.disabled = !room?.isOwner || !current || Boolean(saving);
      for (const [key, toggle] of Object.entries(toggles)) toggle.checked = config.settings[key];
      preview.disabled = !current || !scene?.area;
      previewField.hidden = preview.value !== "player";
      editor.sync();
    }

    function acceptVisibility(state) {
      const revision = Number(state.revision);
      if (revision <= config.revision) return;
      const nextWallKey = JSON.stringify(state.barriers);
      if (wallKey !== nextWallKey) {
        wallKey = nextWallKey;
        preparedWalls = undefined;
      }
      if (JSON.stringify(config.fog) !== JSON.stringify(state.fog)) fogPath = undefined;
      config = { ...state, revision };
      status.textContent = "";
      loadStatus.textContent = "";
      syncControls();
      invalidate(true, Boolean(editor.mode));
    }

    function refresh() {
      if (!room || !scene || ready() || loading) return;
      const activeRoom = room;
      const revision = scene.visibilityRevision;
      const visibility = config.revision < revision ? activeRoom.visibility.read(revision) : Promise.resolve(config);
      loading = visibility.then(async state => {
        if (room !== activeRoom) return;
        acceptVisibility(state);
        // The visibility read can overtake a delayed or missed board event.
        if (config.revision > scene.visibilityRevision) {
          const next = await activeRoom.read();
          if (room !== activeRoom) return;
          applyRoomState(next);
          if (config.revision > scene.visibilityRevision) throw new Error("Waiting for the current board.");
        }
      }).catch(() => {
        if (room !== activeRoom || ready()) return;
        if (activeRoom.isOwner) status.textContent = syncInterrupted;
        else loadStatus.textContent = syncInterrupted;
      }).finally(() => {
        if (room !== activeRoom) return;
        loading = undefined;
        if (scene.visibilityRevision > revision) refresh();
      });
    }

    async function change(action, data, versions) {
      if (!room?.isOwner || !ready() || saving) return;
      const activeRoom = room;
      saving = true;
      status.textContent = "Saving visibility…";
      syncControls();
      try {
        const { room: next, visibility } = await activeRoom.visibility.change(action, data, versions);
        if (room !== activeRoom) return;
        acceptVisibility(visibility);
        applyRoomState(next);
        status.textContent = "";
      } catch (error) {
        if (room !== activeRoom) return;
        status.textContent = error.message || "Could not save visibility.";
        try {
          const next = await activeRoom.read();
          if (room === activeRoom) applyRoomState(next);
        } catch {
          // The existing board refresh handles recovery.
        }
      } finally {
        if (room === activeRoom) {
          saving = false;
          syncControls();
        }
      }
    }

    function setOptions(select, emptyLabel, value) {
      const options = [new Option(emptyLabel, "")];
      const members = roster ?? [];
      const nameCounts = new Map();
      const shortIdCounts = new Map();
      for (const { name, id } of members) {
        const key = name.normalize().toLowerCase();
        const shortKey = key + " " + id.slice(0, 8);
        nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
        shortIdCounts.set(shortKey, (shortIdCounts.get(shortKey) ?? 0) + 1);
      }
      const kinds = { guest: "Guest", discord: "Discord", account: "Account" };
      for (const member of members) {
        const key = member.name.normalize().toLowerCase();
        const shortId = member.id.slice(0, 8);
        const identifier = shortIdCounts.get(key + " " + shortId) > 1 ? member.id : shortId;
        const suffix = nameCounts.get(key) > 1 ? " · " + identifier : "";
        options.push(new Option(member.name + " (" + (kinds[member.kind] ?? "Account") + suffix + ")", member.id));
      }
      if (value && !roster?.some(member => member.id === value)) {
        options.push(new Option("Member " + value.slice(0, 8), value));
      }
      select.replaceChildren(...options);
      select.value = value || "";
    }

    function rosterChanged() {
      if (!(tokenMenu.open && selectedToken) && !(menu.open && preview.value === "player")) return;
      if (rosterRead) rosterDirty = true;
      else loadRoster();
    }

    function loadRoster() {
      if (!room?.isOwner || rosterRead) return;
      const activeRoom = room;
      rosterRead = activeRoom.visibility.roster().then(members => {
        if (room !== activeRoom || rosterDirty) return;
        roster = members;
        setOptions(tokenPlayer, "Unassigned", tokenPlayer.value);
        setOptions(previewPlayer, "Choose a player", previewPlayer.value);
        if (tokenStatus.textContent === rosterError) tokenStatus.textContent = "";
        if (status.textContent === rosterError) status.textContent = "";
        rosterError = undefined;
      }).catch(error => {
        if (room !== activeRoom) return;
        rosterError = error.message || "Could not load room members.";
        if (tokenMenu.open) tokenStatus.textContent = rosterError;
        if (menu.open && preview.value === "player") status.textContent = rosterError;
      }).finally(() => {
        if (room !== activeRoom) return;
        rosterRead = undefined;
        if (rosterDirty) {
          rosterDirty = false;
          rosterChanged();
        }
      });
    }

    function syncToken() {
      const token = scene?.tokens.find(item => item.id === selectedToken);
      const enabled = Boolean(room?.isOwner && token);
      tokenForm.hidden = !enabled;
      for (const field of [tokenEnabled, tokenRange, tokenPlayer, tokenSave]) field.disabled = !enabled || Boolean(tokenSaving);
      if (!enabled) return;
      const key = [token.id, token.vision.enabled, token.vision.rangeFt, token.assignedUserId].join(":");
      if (key === tokenBaseline) return;
      tokenBaseline = key;
      tokenEnabled.checked = token.vision.enabled;
      tokenRange.value = token.vision.rangeFt;
      setOptions(tokenPlayer, "Unassigned", token.assignedUserId);
    }

    function selectToken(id) {
      if (selectedToken === id) return;
      selectedToken = id;
      tokenStatus.textContent = "";
      syncToken();
      if (room?.isOwner && preview.value === "token") invalidate(true);
      if (id && tokenMenu.open) loadRoster();
    }

    function sameTokens(previous, next) {
      return previous.length === next.length && next.every((token, i) => {
        const before = previous[i];
        return before.id === token.id && before.element === token.element && before.x === token.x && before.y === token.y &&
          before.vision.enabled === token.vision.enabled && before.vision.rangeFt === token.vision.rangeFt &&
          before.assignedUserId === token.assignedUserId;
      });
    }

    function update(next) {
      const before = scene;
      scene = next;
      const geometryChanged = before?.geometryVersion !== next.geometryVersion || before?.area !== next.area;
      const revisionChanged = before?.visibilityRevision !== next.visibilityRevision;
      const gridChanged = before?.grid.feetPerCell !== next.grid.feetPerCell;
      if (before?.area !== next.area) width = height = undefined;
      if (!room?.isOwner && next.area && !ready()) gate(true);
      if (revisionChanged || geometryChanged) syncControls();
      syncToken();
      if (!before || !sameTokens(before.tokens, next.tokens)) {
        const enabled = new Set(next.tokens.filter(token => token.vision.enabled).map(token => token.id));
        for (const id of visionCache.keys()) {
          if (!enabled.has(id)) visionCache.delete(id);
        }
        const view = room ? restriction() : {};
        if (!ready() || view.fog || view.lighting) invalidate(true);
      }
      if (revisionChanged || geometryChanged || gridChanged) invalidate(true, Boolean(editor.mode));
      refresh();
    }

    function close() {
      room = undefined;
      scene = undefined;
      config = defaults;
      width = height = undefined;
      fogPath = preparedWalls = combinedSight = visionPath = undefined;
      wallKey = "";
      roster = rosterRead = rosterError = loading = saving = undefined;
      rosterDirty = false;
      tokenSaving = tokenBaseline = selectedToken = undefined;
      visionCache.clear();
      visualPositions.clear();
      paintedView = {};
      paintedFog = paintedSight = [];
      nextMotionPaint = 0;
      preview.value = "dm";
      setOptions(previewPlayer, "Choose a player", "");
      setOptions(tokenPlayer, "Unassigned", "");
      status.textContent = loadStatus.textContent = tokenStatus.textContent = "";
      menu.open = false;
      editor.close();
      if (frame) cancelAnimationFrame(frame);
      frame = undefined;
      maskDirty = editorDirty = false;
      gate(false);
      release(mask);
      release(editorCanvas);
      syncControls();
      syncToken();
    }

    for (const toggle of Object.values(toggles)) {
      toggle.addEventListener("change", () => {
        if (!ready()) return;
        const data = Object.fromEntries(Object.entries(toggles).map(([key, field]) => [key, field.checked]));
        change("settings", data, scene);
      });
    }
    preview.addEventListener("change", () => {
      if (preview.value !== "dm" && editor.mode) editor.close();
      syncControls();
      if (preview.value === "player") loadRoster();
      invalidate(true);
    });
    previewPlayer.addEventListener("change", () => invalidate(true));
    menu.addEventListener("toggle", () => {
      if (menu.open && preview.value === "player") loadRoster();
    });
    tokenMenu.addEventListener("toggle", () => {
      if (tokenMenu.open && selectedToken) loadRoster();
    });

    tokenForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (!room?.isOwner || !selectedToken || tokenSaving || !tokenForm.reportValidity()) return;
      const activeRoom = room;
      const id = selectedToken;
      tokenSaving = id;
      tokenStatus.textContent = "Saving vision…";
      syncToken();
      try {
        await sendChange("token_vision", {
          id, enabled: tokenEnabled.checked, rangeFt: tokenRange.valueAsNumber,
          assignedUserId: tokenPlayer.value || null,
        });
        if (room === activeRoom && selectedToken === id) tokenStatus.textContent = "Vision saved.";
      } catch (error) {
        if (room === activeRoom && selectedToken === id) tokenStatus.textContent = error.message || "Could not save vision.";
      } finally {
        if (room === activeRoom) {
          tokenSaving = undefined;
          syncToken();
        }
      }
    });

    return {
      open(activeRoom) { room = activeRoom; },
      close, update, refresh, selectToken, rosterChanged, moveToken,
      resize(nextWidth, nextHeight) {
        if (width === nextWidth && height === nextHeight) return;
        width = nextWidth;
        height = nextHeight;
        if (scene?.area) invalidate(true, Boolean(editor.mode));
      },
      exitEditing() { if (editor.mode) editor.close(); },
      get editing() { return Boolean(editor.mode); },
      defaultVision,
    };
  }

  window.VttVisibility = { create };
})();
