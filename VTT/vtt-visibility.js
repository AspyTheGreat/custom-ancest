// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const geometry = window.VttVisibilityGeometry;
  const camera = window.VttCamera;
  const memory = window.VttExploration;
  const get = id => document.getElementById(id);
  const defaultSettings = {
    fogEnabled: false, dynamicLightingEnabled: false, sharedVision: false, unseenTerrainOpacity: 100,
    explorationEnabled: false, exploredTerrainOpacity: 55, solidWallCollision: false,
  };
  const defaults = {
    revision: 0, settings: defaultSettings,
    fog: [], barriers: [], regions: [], can_undo_fog: false, can_undo_barriers: false, can_undo_regions: false,
  };
  const defaultVision = { enabled: false, rangeFt: 60 };
  const syncInterrupted = "Visibility sync interrupted. The room will retry automatically.";
  const maxCanvasPixels = 2097152;
  const lightingFrameBudget = 8;
  const complexLightingInterval = 1000 / 30;
  const movementFrameInterval = 1000 / 60;

  function create({ pointerPosition, worldUnits, setEditing, applyRoomState, sendChange, onCollisionConfig,
    onTokenVisibility, onConcealed = () => {}, onViewChange = () => {} }) {
    const board = get("board");
    const mask = get("visibility-mask");
    const editorCanvas = get("visibility-editor");
    const menu = get("visibility-menu");
    const settings = get("visibility-settings");
    const toggles = {
      fogEnabled: get("fog-enabled"),
      dynamicLightingEnabled: get("lighting-enabled"),
      sharedVision: get("shared-vision"),
      explorationEnabled: get("exploration-enabled"),
      solidWallCollision: get("wall-collision-enabled"),
    };
    const terrainInput = get("unseen-terrain-darkness");
    const ambientPreset = get("ambient-preset");
    const terrainValue = get("unseen-terrain-value");
    const applyTerrain = get("apply-terrain-darkness");
    const exploredInput = get("explored-terrain-darkness");
    const exploredValue = get("explored-terrain-value");
    const explorationStatus = get("exploration-status");
    const clearMine = get("clear-my-exploration");
    const clearTokenMemory = get("clear-token-exploration");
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
    let terrainDraft;
    let exploredDraft;
    let clearingMemory = false;
    let selectedToken;
    let tokenBaseline;
    let tokenSaving;
    let rosterRead;
    let rosterDirty = false;
    let rosterError;
    let roster;
    let loading;
    let saving;
    let projection;
    let frame;
    let maskDirty = false;
    let motionOnly = false;
    let nextMotionPaint = 0;
    let editorDirty = false;
    let paintedMask;
    let fogPath;
    let combinedSight;
    let visionPath;
    let preparedWalls;
    let wallKey = "";
    let ambient = [];
    let regionKey = "[]";
    const exploration = memory.create({
      invalidate: () => invalidate(true),
      report: message => { explorationStatus.textContent = message; },
    });

    const editor = window.VttVisibilityEditor.create({
      canvas: editorCanvas,
      state: () => ({ scene, config, ambient, ready: ready(), owner: room?.isOwner, pending: Boolean(saving) }),
      pointAt: pointerPosition,
      worldUnits,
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
      if (board.inert !== active) {
        board.inert = active;
        onTokenVisibility(board, active);
      }
      if (active) mask.hidden = false;
    }

    function restriction() {
      const { fogEnabled, dynamicLightingEnabled, sharedVision, unseenTerrainOpacity, exploredTerrainOpacity } = config.settings;
      const terrain = room.isOwner ? terrainDraft ?? unseenTerrainOpacity : unseenTerrainOpacity;
      const explored = room.isOwner ? exploredDraft ?? exploredTerrainOpacity : exploredTerrainOpacity;
      if (room.isOwner) {
        if (editor.mode) return { fog: editor.mode === "fog", alpha: 0.46 };
        if (preview.value === "dm") return terrainDraft === undefined && exploredDraft === undefined ? {} :
          { lighting: true, scope: "shared", opacity: terrain, explored };
        const actualPlayer = preview.value === "player";
        return { fog: fogEnabled, lighting: actualPlayer ? dynamicLightingEnabled : true, creatures: true,
          scope: actualPlayer && previewPlayer.value && sharedVision ? "shared" : preview.value,
          player: previewPlayer.value, token: selectedToken, alpha: 1, opacity: terrain, explored };
      }
      return { fog: fogEnabled, lighting: dynamicLightingEnabled, creatures: true,
        scope: sharedVision ? "shared" : "player", player: room.userId, alpha: 1, opacity: terrain, explored };
    }

    function release(canvas) {
      canvas.hidden = true;
      if (canvas.width !== 1) canvas.width = 1;
      if (canvas.height !== 1) canvas.height = 1;
    }

    function revealPath() {
      return fogPath ??= geometry.bandPath(config.fog, new Path2D());
    }

    function tokenSight(token, position = visualPositions.get(token.id) ?? token) {
      const { grid, area, geometryVersion } = scene;
      const extended = scene.extendedSight;
      const key = [position.x, position.y, token.vision.rangeFt, grid.size, grid.feetPerCell, geometryVersion, extended].join(":");
      const cached = visionCache.get(token.id);
      preparedWalls ??= geometry.prepareWalls(config.barriers);
      if (cached?.key === key && cached.walls === preparedWalls) return cached;
      const limit = window.VttBattlefieldGrid.coordinateLimit;
      const radius = geometry.visionRadius(position, token.vision.rangeFt, grid,
        extended ? { left: -limit, top: -limit, right: limit, bottom: limit } : area);
      const nearby = geometry.nearbyWalls(position, radius, preparedWalls.walls);
      const terrain = nearby.filter(({ wall }) => wall.type === "solid");
      const creatureKey = nearby.map(({ wall }) => wall.key).join("|");
      const terrainKey = terrain.length === nearby.length ? creatureKey : terrain.map(({ wall }) => wall.key).join("|");
      function shape(walls, relevant) {
        if (cached?.key === key) {
          if (cached.terrainKey === relevant) return cached.terrain;
          if (cached.creatureKey === relevant) return cached.creature;
        }
        return geometry.lineOfSight({ x: position.x, y: position.y }, radius, walls, preparedWalls.crossings);
      }
      const creature = shape(nearby, creatureKey);
      const result = { key, walls: preparedWalls, creatureKey, terrainKey, creature,
        terrain: terrainKey === creatureKey ? creature : shape(terrain, terrainKey) };
      visionCache.set(token.id, result);
      return result;
    }

    function hasVision(token) {
      return token.vision.enabled && token.vision.rangeFt > 0;
    }

    function contributes(token, view) {
      return hasVision(token) && (view.scope === "shared" || (view.scope === "token" && token.id === view.token) ||
        (view.scope === "player" && view.player && token.assignedUserId === view.player));
    }

    function syncExploration() {
      if (!ready() || !room) return;
      const { explorationEnabled, sharedVision, dynamicLightingEnabled } = config.settings;
      const active = explorationEnabled && (room.isOwner || dynamicLightingEnabled);
      exploration.update(room, active ? scene.tokens.filter(token => room.isOwner ||
        token.assignedUserId === room.userId || (sharedVision && hasVision(token))) : []);
    }

    function rememberedTerrain(rules) {
      if (!config.settings.explorationEnabled) return;
      return exploration.path(scene.tokens.filter(token => rules.scope === "player"
        ? rules.player && token.assignedUserId === rules.player : contributes(token, rules)));
    }

    function explorationPatch(id, destination, epoch) {
      if (!room?.exploration || !scene?.area || !ready() || !config.settings.explorationEnabled ||
        !config.settings.dynamicLightingEnabled) return;
      const token = scene.tokens.find(item => item.id === id);
      if (!token || !hasVision(token) || token.memoryEpoch !== epoch) return;
      try {
        const from = geometry.sightBands(tokenSight(token, token).terrain, scene.area);
        const to = geometry.sightBands(tokenSight(token, destination).terrain, scene.area);
        let bands = geometry.mergeFog(from, to, true);
        if (config.settings.fogEnabled) bands = geometry.intersectFog(bands, config.fog);
        bands = geometry.mergeFog(bands, exploration.bands(id), false);
        if (!bands.length) return;
        if (memory.fits(bands)) return { epoch, visibilityRevision: scene.visibilityRevision, bands };
      } catch {
        // An unusually detailed view can reach the same bounded geometry budget as fog.
      }
      explorationStatus.textContent = memory.limitMessage;
    }

    function collectSight(view) {
      const terrainSight = [];
      const creatureSight = [];
      if (view.lighting) {
        for (const token of scene.tokens) {
          if (!contributes(token, view)) continue;
          const sight = tokenSight(token);
          if (sight.terrain) terrainSight.push(sight.terrain);
          if (sight.creature) creatureSight.push(sight.creature);
        }
      }
      return { terrainSight, creatureSight };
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

    function updateTokenVisibility(token, rules, snapshot, confirmed = false) {
      const position = visualPositions.get(token.id) ?? token;
      let hidden = false;
      const assignedOffMap = !room?.isOwner && token.assignedUserId === room?.userId &&
        !camera.contains(scene.area, position);
      if (rules?.creatures && !assignedOffMap) {
        if (rules.fog && !geometry.isRevealed(config.fog, position)) {
          hidden = true;
        } else if (rules.lighting) {
          hidden = !snapshot?.creatureSight.some(shape => geometry.inSight(shape, position));
          // A moving source can outrun its last painted polygon before the next lighting frame.
          if (hidden && !confirmed && snapshot && visualPositions.has(token.id) && contributes(token, rules)) {
            hidden = !tokenSight(token).creature;
          }
        }
      }
      const { element } = token;
      if (element.inert !== hidden) {
        element.inert = hidden;
        element.classList.toggle("is-visibility-hidden", hidden);
        if (hidden) element.setAttribute("aria-hidden", "true");
        else element.removeAttribute("aria-hidden");
        onTokenVisibility(element, hidden);
      }
      if (confirmed && hidden) onConcealed(element);
    }

    function updateTokens(snapshot) {
      paintedMask = snapshot;
      for (const token of scene?.tokens ?? []) updateTokenVisibility(token, snapshot?.rules, snapshot, true);
    }

    function moveToken(id, position, continuous) {
      const previous = visualPositions.get(id);
      if (position) visualPositions.set(id, position);
      else visualPositions.delete(id);
      const token = scene?.tokens.find(item => item.id === id);
      if (!room || !scene?.area || !token || !ready()) return;
      const view = restriction();
      // Check interpolated creature positions against the latest rendered sight.
      updateTokenVisibility(token, view, currentSight(view));
      if (view.lighting && contributes(token, view) &&
        (!continuous || position?.x !== previous?.x || position?.y !== previous?.y)) {
        invalidate(true, false, continuous);
      }
    }

    function currentSight(view) {
      const snapshot = paintedMask;
      if (snapshot?.revision === scene.visibilityRevision && snapshot.geometryVersion === scene.geometryVersion &&
        snapshot.rules.scope === view.scope && snapshot.rules.player === view.player && snapshot.rules.token === view.token) {
        return snapshot;
      }
    }

    function fillDarkness(ctx, rect, opacity) {
      if (!opacity) return;
      ctx.fillStyle = "#000";
      ctx.globalAlpha = opacity / 100;
      ctx.fillRect(...rect);
      ctx.globalAlpha = 1;
    }

    function drawAmbient(ctx, snapshot, rect) {
      const { left, top, right, bottom } = projection.visible;
      const memoryPath = rememberedTerrain(snapshot.rules);
      const explored = snapshot.rules.explored;
      function fillLayer(opacity) {
        fillDarkness(ctx, rect, opacity);
        if (!memoryPath || explored >= opacity) return;
        ctx.save();
        ctx.clip(memoryPath);
        ctx.clearRect(...rect);
        fillDarkness(ctx, rect, explored);
        ctx.restore();
      }
      fillLayer(snapshot.rules.opacity);
      for (const region of snapshot.ambient) {
        const bounds = region.bounds;
        if (!region.enabled || bounds.right <= left || bounds.left >= right ||
          bounds.bottom <= top || bounds.top >= bottom) continue;
        ctx.save();
        ctx.clip(region.path, "evenodd");
        ctx.clearRect(...rect);
        fillLayer(region.opacity);
        ctx.restore();
      }
    }

    function drawMask(snapshot) {
      const { rules, reveal, light } = snapshot;
      if (!rules.fog && !rules.lighting) {
        gate(false);
        release(mask);
        return true;
      }
      const ctx = camera.canvasContext(mask, projection, maxCanvasPixels);
      if (!ctx) {
        gate(!room.isOwner);
        return false;
      }
      const { left, top, right, bottom } = projection.visible;
      if (right <= left || bottom <= top) {
        gate(false);
        mask.hidden = false;
        return true;
      }
      const rect = [left, top, right - left, bottom - top];
      ctx.save();
      if (reveal) {
        ctx.fillStyle = rules.alpha === 1 ? "#000" : "rgba(0, 0, 0, 0.46)";
        ctx.fillRect(...rect);
        ctx.clip(reveal);
        ctx.clearRect(...rect);
      }
      if (light) {
        drawAmbient(ctx, snapshot, rect);
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = "#000";
        ctx.fill(light);
      }
      ctx.restore();
      gate(false);
      mask.hidden = false;
      return true;
    }

    function renderMask() {
      if (!room || !scene?.area) {
        updateTokens();
        gate(false);
        release(mask);
        return;
      }
      if (projection?.area !== scene.area || (!ready() && !room.isOwner)) {
        gate(!room.isOwner);
        return;
      }
      const rules = restriction();
      if (!rules.lighting) combinedSight = visionPath = undefined;
      const { terrainSight, creatureSight } = collectSight(rules);
      const snapshot = {
        rules, creatureSight, ambient,
        geometryVersion: scene.geometryVersion, revision: config.revision, area: scene.area,
        reveal: rules.fog ? revealPath() : undefined,
        light: rules.lighting ? unionPath(terrainSight) : undefined,
      };
      if (drawMask(snapshot)) updateTokens(snapshot);
    }

    function project(next) {
      projection = next;
      if (!room || !scene?.area) return;
      // Paint the last valid world-space mask in the same frame as the world transform.
      if ((ready() || room.isOwner) && next?.area === scene.area && paintedMask?.area === scene.area &&
        paintedMask.geometryVersion === scene.geometryVersion && paintedMask.revision === scene.visibilityRevision) {
        drawMask(paintedMask);
      } else {
        const rules = restriction();
        if (!room.isOwner && (!ready() || rules.fog || rules.lighting)) gate(true);
        invalidate(true);
      }
      if (editor.mode) {
        editorDirty = false;
        renderEditor();
      }
    }

    function renderEditor() {
      if (!editor.mode || !scene?.area) {
        release(editorCanvas);
        return;
      }
      if (projection?.area !== scene.area) return;
      const ctx = camera.canvasContext(editorCanvas, projection, maxCanvasPixels);
      if (!ctx) return;
      ctx.save();
      const { left, top, right, bottom } = projection.visible;
      ctx.beginPath();
      ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();
      editor.render(ctx, 1 / projection.scale);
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
      syncTerrainControls();
      preview.disabled = !current || !scene?.area;
      previewField.hidden = preview.value !== "player";
      editor.sync();
    }

    function syncTerrainControls() {
      const saved = config.settings.unseenTerrainOpacity;
      if (terrainDraft === saved) terrainDraft = undefined;
      const opacity = terrainDraft ?? saved;
      const preset = String(opacity);
      ambientPreset.value = Array.from(ambientPreset.options).some(option => option.value === preset) ? preset : "custom";
      terrainInput.value = opacity;
      terrainValue.textContent = opacity + "%";
      terrainInput.setAttribute("aria-valuetext", terrainValue.textContent);
      const savedExplored = config.settings.exploredTerrainOpacity;
      if (exploredDraft === savedExplored) exploredDraft = undefined;
      exploredInput.value = exploredDraft ?? savedExplored;
      exploredValue.textContent = exploredInput.value + "%";
      exploredInput.setAttribute("aria-valuetext", exploredValue.textContent);
      applyTerrain.disabled = settings.disabled || (terrainDraft === undefined && exploredDraft === undefined);
    }

    function previewTerrain(opacity, explored = false) {
      if (settings.disabled || !Number.isInteger(opacity) || opacity < 0 || opacity > 100) return;
      if (explored) exploredDraft = opacity;
      else terrainDraft = opacity;
      syncTerrainControls();
      invalidate(true);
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
      const nextRegions = state.regions ?? [];
      const nextRegionKey = JSON.stringify(nextRegions);
      const regions = nextRegionKey === regionKey ? config.regions : nextRegions;
      if (nextRegionKey !== regionKey) {
        regionKey = nextRegionKey;
        ambient = window.VttAmbientRegions.compile(regions, ambient);
      }
      config = { ...state, settings: { ...defaultSettings, ...state.settings }, regions, revision };
      onCollisionConfig();
      status.textContent = "";
      loadStatus.textContent = "";
      syncControls();
      syncExploration();
      invalidate(true, Boolean(editor.mode));
    }

    function refresh() {
      if (!room || !scene) return;
      if (ready()) { exploration.refresh(); return; }
      if (loading) return;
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
      clearTokenMemory.disabled = !enabled || !room?.exploration?.clear || clearingMemory;
      for (const field of [tokenEnabled, tokenRange, tokenPlayer, tokenSave]) field.disabled = !enabled || Boolean(tokenSaving);
      if (!enabled) return;
      const key = [token.id, token.vision.enabled, token.vision.rangeFt, token.assignedUserId].join(":");
      if (key === tokenBaseline) return;
      tokenBaseline = key;
      tokenEnabled.checked = token.vision.enabled;
      tokenRange.value = token.vision.rangeFt;
      setOptions(tokenPlayer, "Unassigned", token.assignedUserId);
    }

    function assignedCount() {
      return scene?.tokens.filter(token => token.assignedUserId === room?.userId).length ?? 0;
    }

    function syncClearMine() {
      const count = assignedCount();
      clearMine.hidden = !room?.exploration?.clear || room.isOwner || count === 0;
      clearMine.disabled = clearingMemory;
      clearMine.title = count ? "Clear exploration for " + count + (count === 1 ? " assigned token" : " assigned tokens") : "";
    }

    async function clearExploration(id = null) {
      if (!room?.exploration?.clear || clearingMemory) return;
      const count = id ? 1 : assignedCount();
      if (!count || (id && (!room.isOwner || !scene?.tokens.some(token => token.id === id)))) return;
      const question = id ? "Clear exploration memory for this token?" :
        "Clear exploration memory for all " + count + (count === 1 ? " token" : " tokens") + " assigned to you in this room?";
      const shared = !id && config.settings.sharedVision ? " Terrain remembered by other tokens may remain visible." : "";
      if (!window.confirm(question + shared)) return;
      const active = room;
      const feedback = () => id && id === selectedToken ? tokenStatus : explorationStatus;
      clearingMemory = true;
      syncToken();
      syncClearMine();
      feedback().textContent = "Clearing exploration…";
      try {
        const result = await active.exploration.clear(id);
        if (room !== active) return;
        applyRoomState(result.room);
        feedback().textContent = result.cleared ? "Cleared exploration for " + result.cleared +
          (result.cleared === 1 ? " token." : " tokens.") : "No saved exploration to clear.";
      } catch (error) {
        if (room === active) feedback().textContent = error.message || "Could not clear exploration.";
      } finally {
        if (room === active) {
          clearingMemory = false;
          syncToken();
          syncClearMine();
        }
      }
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
      if (room && !room.isOwner && next.area) {
        const rules = restriction();
        if (!ready() || (geometryChanged && (rules.fog || rules.lighting))) gate(true);
      }
      if (revisionChanged || geometryChanged) syncControls();
      syncExploration();
      syncToken();
      syncClearMine();
      if (!before || !sameTokens(before.tokens, next.tokens)) {
        const enabled = new Set(next.tokens.filter(token => token.vision.enabled).map(token => token.id));
        for (const id of visionCache.keys()) {
          if (!enabled.has(id)) visionCache.delete(id);
        }
        const view = room ? restriction() : {};
        if (view.creatures) {
          const snapshot = currentSight(view);
          for (const token of next.tokens) updateTokenVisibility(token, view, snapshot);
        }
        if (!ready() || view.fog || view.lighting) invalidate(true);
      }
      if (revisionChanged || geometryChanged || gridChanged) invalidate(true, Boolean(editor.mode));
      refresh();
    }

    function close() {
      room = undefined;
      scene = undefined;
      config = defaults;
      terrainDraft = exploredDraft = undefined;
      clearingMemory = false;
      exploration.close();
      explorationStatus.textContent = "";
      projection = undefined;
      fogPath = preparedWalls = combinedSight = visionPath = undefined;
      wallKey = "";
      ambient = [];
      regionKey = "[]";
      roster = rosterRead = rosterError = loading = saving = undefined;
      rosterDirty = false;
      tokenSaving = tokenBaseline = selectedToken = undefined;
      visionCache.clear();
      visualPositions.clear();
      paintedMask = undefined;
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
      syncClearMine();
    }

    for (const [key, toggle] of Object.entries(toggles)) {
      toggle.addEventListener("change", () => {
        if (!ready()) return;
        change("settings", { ...config.settings, [key]: toggle.checked }, scene);
      });
    }
    terrainInput.addEventListener("input", () => previewTerrain(terrainInput.valueAsNumber));
    ambientPreset.addEventListener("change", () => previewTerrain(Number(ambientPreset.value)));
    exploredInput.addEventListener("input", () => previewTerrain(exploredInput.valueAsNumber, true));
    clearMine.addEventListener("click", () => clearExploration());
    clearTokenMemory.addEventListener("click", () => { if (selectedToken) clearExploration(selectedToken); });
    applyTerrain.addEventListener("click", () => {
      if (terrainDraft === undefined && exploredDraft === undefined) return;
      change("settings", { ...config.settings,
        unseenTerrainOpacity: terrainDraft ?? config.settings.unseenTerrainOpacity,
        exploredTerrainOpacity: exploredDraft ?? config.settings.exploredTerrainOpacity,
      }, scene);
    });
    preview.addEventListener("change", () => {
      if (preview.value !== "dm" && editor.mode) editor.close();
      if (preview.value !== "dm" && scene?.area) gate(true);
      syncControls();
      if (preview.value === "player") loadRoster();
      invalidate(true);
      onViewChange();
    });
    previewPlayer.addEventListener("change", () => {
      if (scene?.area && preview.value === "player") gate(true);
      invalidate(true);
    });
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
      close, update, refresh, selectToken, rosterChanged, moveToken, project,
      explorationPatch,
      collisionConfig(collisionRevision, visibilityRevision) {
        if (collisionRevision === 0) return defaults;
        if (config.revision >= collisionRevision && config.revision <= visibilityRevision) return config;
      },
      moveResult(result) { if (result.explorationStatus === "limit") explorationStatus.textContent = memory.limitMessage; },
      cancelStroke: editor.cancelStroke,
      exitEditing() { if (editor.mode) editor.close(); },
      get editing() { return Boolean(editor.mode); },
      get unrestricted() { return room?.isOwner && preview.value === "dm"; },
      get captured() { return editor.captured; },
      defaultVision,
    };
  }

  window.VttVisibility = { create };
})();
