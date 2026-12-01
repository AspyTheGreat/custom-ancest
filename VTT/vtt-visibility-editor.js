(() => {
  "use strict";

  const geometry = window.VttVisibilityGeometry;
  const { samePoint } = geometry;
  const maxBrushPoints = 2048;
  const maxStrokePoints = 2048;
  const endpointRadius = 12;
  const sampleSpacing = 2;
  const detailRatio = { low: 0.16, medium: 0.06, high: 0.018 };
  const smoothingWeight = { off: 0, light: 0.25, medium: 0.5 };
  const get = id => document.getElementById(id);
  const freehandTool = tool => tool === "freehand" || tool === "freehand-loop";
  const organicTool = tool => freehandTool(tool) || tool === "curve";
  const pointTool = tool => tool === "polygon" || tool === "polyline" || tool === "curve";

  function create({ canvas, state, pointAt, worldUnits, invalidate, commit, onMode, report }) {
    const menu = get("visibility-menu");
    const modeInput = get("visibility-mode");
    const fogTools = get("fog-tools");
    const wallTools = get("barrier-tools");
    const actions = get("visibility-edit-actions");
    const fogAction = get("fog-action");
    const fogTool = get("fog-tool");
    const brushField = get("fog-brush-field");
    const brushInput = get("fog-brush");
    const wallTool = get("barrier-tool");
    const snap = get("barrier-snap");
    const snapEndpoint = get("barrier-endpoint-snap");
    const snapEndpointField = get("barrier-endpoint-snap-field");
    const pathTools = get("barrier-path-tools");
    const detail = get("barrier-detail");
    const smoothingField = get("barrier-smoothing-field");
    const smoothing = get("barrier-smoothing");
    const curveClosedField = get("barrier-curve-closed-field");
    const curveClosed = get("barrier-curve-closed");
    const selectTools = get("barrier-select-tools");
    const selectConnected = get("barrier-select-connected");
    const keepJoined = get("barrier-keep-joined");
    const usage = get("barrier-usage");
    const revealAll = get("fog-reveal-all");
    const hideAll = get("fog-hide-all");
    const undoFog = get("fog-undo");
    const deleteWall = get("barrier-delete");
    const undoWalls = get("barrier-undo");
    const clearWalls = get("barrier-clear");
    const finish = get("visibility-finish");
    const exit = get("visibility-exit");
    const hint = get("visibility-hint");
    const straightSnap = { grid: true, endpoints: false };
    const organicSnap = { grid: false, endpoints: true };
    let mode = "";
    let draft;
    let selected;
    let selection = new Set();

    function currentTool() {
      return mode === "fog" ? fogTool.value : wallTool.value;
    }

    function snapPreferences() {
      return organicTool(wallTool.value) ? organicSnap : straightSnap;
    }

    function pointCount(tool) {
      return tool === "polygon" || tool === "freehand-loop" || (tool === "curve" && curveClosed.checked) ? 3 : 2;
    }

    function snapshot() {
      const { scene } = state();
      return { geometryVersion: scene.geometryVersion, visibilityRevision: scene.visibilityRevision };
    }

    function updateUsage(used, count = 0) {
      const drawn = organicTool(wallTool.value) ? "Draft " + count + " · " : "";
      const text = drawn + "Room " + used + "/" + geometry.maxWalls + " · " + (geometry.maxWalls - used) + " free";
      if (usage.textContent !== text) usage.textContent = text;
    }

    function pathPreview(edit, end) {
      const { area, grid } = state().scene;
      const points = end && !samePoint(edit.points.at(-1), end) ? [...edit.points, end] : edit.points;
      const curve = edit.tool === "curve";
      return geometry.organicSegments(points, area, {
        tolerance: Math.max(0.05, Math.min(grid.size, 200) * detailRatio[detail.value]),
        closed: edit.tool === "freehand-loop" || (curve && curveClosed.checked && (!end || points.length >= 3)),
        smoothing: smoothingWeight[smoothing.value],
        curve,
      });
    }

    function editHint(tool, overBudget) {
      if (!mode) return "";
      if (overBudget) return "This draft exceeds room capacity. Lower Detail, or press Escape to draw a shorter section.";
      if (tool === "select") return "Select a wall, then drag an endpoint. Escape cancels.";
      if (draft && freehandTool(tool) && draft.pointer === undefined) {
        return "Review the stroke, then choose Finish shape or press Enter. Escape cancels.";
      }
      if (pointTool(tool)) return "Click each " + (tool === "curve" ? "control point" : "vertex") +
        ", then choose Finish shape or press Enter. Escape cancels.";
      return "Drag on the battlefield. Escape cancels.";
    }

    function sync() {
      const { owner, config, scene, pending, ready } = state();
      const available = owner && scene?.area;
      if (!available && mode) {
        setMode("");
        return;
      }
      if (draft && (draft.version.geometryVersion !== scene.geometryVersion ||
        draft.version.visibilityRevision !== scene.visibilityRevision)) {
        cancel();
      }
      if (selected && !config.barriers.some(wall => wall.id === selected)) selected = undefined;
      selection = selectConnected.checked ? geometry.connectedWalls(config.barriers, selected)
        : new Set(selected ? [selected] : []);
      const tool = currentTool();
      const preferences = snapPreferences();
      const used = config.barriers.length;
      const isPath = draft && organicTool(draft.tool);
      if (isPath && draft.pointer === undefined) draft.preview = pathPreview(draft);
      const count = isPath ? draft.preview?.length ?? 0 : 0;
      const overBudget = used + count > geometry.maxWalls;
      modeInput.disabled = !available || !ready || pending;
      fogTools.disabled = !ready || pending;
      wallTools.disabled = !ready || pending;
      fogTools.hidden = mode !== "fog";
      wallTools.hidden = mode !== "barriers";
      actions.hidden = !mode;
      brushField.hidden = fogTool.value !== "brush";
      pathTools.hidden = !organicTool(tool);
      smoothingField.hidden = !freehandTool(tool);
      curveClosedField.hidden = tool !== "curve";
      snapEndpointField.hidden = tool === "select";
      selectTools.hidden = tool !== "select";
      snap.checked = preferences.grid;
      snapEndpoint.checked = preferences.endpoints;
      finish.disabled = !ready || pending || !draft || draft.pointer !== undefined || overBudget ||
        (isPath ? !count : draft.points.length < pointCount(draft.tool));
      undoFog.disabled = !config.can_undo_fog;
      undoWalls.disabled = !config.can_undo_barriers;
      deleteWall.disabled = !selected;
      deleteWall.textContent = selection.size > 1 ? "Delete " + selection.size + " walls" : "Delete selected";
      clearWalls.disabled = !used;
      hint.textContent = editHint(tool, overBudget);
      updateUsage(used, count);
    }

    function releasePointer(edit) {
      const { pointer } = edit;
      delete edit.pointer;
      if (pointer !== undefined && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    }

    function cancel() {
      if (!draft) return;
      const edit = draft;
      draft = undefined;
      releasePointer(edit);
      invalidate();
    }

    function setMode(next) {
      cancel();
      selected = undefined;
      mode = next;
      modeInput.value = mode;
      onMode(mode);
      sync();
      invalidate();
    }

    function changeTool() {
      cancel();
      selected = undefined;
      sync();
      invalidate();
    }

    function globalPoint(cursor, join = false) {
      const { scene: { area, grid } } = state();
      if (mode === "barriers" && join && snapEndpoint.checked) {
        let closest = worldUnits(endpointRadius);
        let endpoint;
        for (const wall of state().config.barriers) {
          for (const point of [wall.start, wall.end]) {
            const distance = Math.hypot(cursor.x - point.x, cursor.y - point.y);
            if (distance <= closest && window.VttCamera.contains(area, point)) {
              endpoint = point;
              closest = distance;
            }
          }
        }
        if (endpoint) return endpoint;
      }
      let { x, y } = cursor;
      if (mode === "barriers" && snap.checked) {
        x = grid.x + Math.round((x - grid.x) / grid.size) * grid.size;
        y = grid.y + Math.round((y - grid.y) / grid.size) * grid.size;
      }
      return geometry.wallPoint({ x, y }, area);
    }

    function brushSize() {
      if (!brushInput.checkValidity() || !Number.isInteger(brushInput.valueAsNumber) || brushInput.valueAsNumber < 8) {
        throw new Error("Enter a brush size between 8 and 4096 pixels.");
      }
      return brushInput.valueAsNumber;
    }

    function selectWall(event, cursor) {
      const walls = state().config.barriers;
      const wall = walls.find(item => item.id === selected);
      const threshold = worldUnits(endpointRadius);
      if (wall) {
        const start = Math.hypot(cursor.x - wall.start.x, cursor.y - wall.start.y);
        const end = Math.hypot(cursor.x - wall.end.x, cursor.y - wall.end.y);
        if (Math.min(start, end) <= threshold) {
          const endpoint = start <= end ? "start" : "end";
          draft = {
            version: snapshot(), tool: "select", points: [wall[endpoint]], cursor: wall[endpoint],
            pointer: event.pointerId, origin: cursor, wall, endpoint, joined: keepJoined.checked,
          };
          canvas.setPointerCapture(event.pointerId);
          return;
        }
      }

      selected = undefined;
      let closest = threshold;
      for (const item of walls) {
        const distance = geometry.segmentDistance(cursor, item.start, item.end);
        if (distance <= closest) {
          selected = item.id;
          closest = distance;
        }
      }
    }

    function start(event) {
      const { pending, ready, scene } = state();
      if (!mode || pending || !ready || event.button !== 0 || event.isPrimary === false) return;
      const cursor = pointAt(event);
      if (!window.VttCamera.contains(scene.area, cursor)) return;
      event.preventDefault();
      const tool = currentTool();
      if (draft && (draft.pointer !== undefined || freehandTool(tool))) return;
      try {
        if (tool === "select") {
          selectWall(event, cursor);
        } else if (pointTool(tool)) {
          const point = globalPoint(cursor, true);
          draft ??= { version: snapshot(), tool, points: [] };
          const previous = draft.points.at(-1);
          if (draft.points.length >= geometry.maxWalls) throw new Error("Choose Finish shape to finish this path.");
          if (!previous || !samePoint(previous, point)) draft.points.push(point);
          draft.cursor = point;
        } else {
          const point = globalPoint(cursor, true);
          draft = {
            version: snapshot(), tool, points: [point], cursor: point, pointer: event.pointerId,
            brush: tool === "brush" ? brushSize() : 0,
            spacing: freehandTool(tool) ? worldUnits(sampleSpacing) : 0,
          };
          canvas.setPointerCapture(event.pointerId);
        }
      } catch (error) {
        report(error.message);
      }
      sync();
      invalidate();
    }

    function sampleStroke(point) {
      const previous = draft.cursor;
      if (samePoint(previous, point)) return true;
      const last = draft.points.at(-1);
      const spacing = draft.spacing;
      if (Math.hypot(previous.x - last.x, previous.y - last.y) >= spacing ||
        geometry.segmentDistance(previous, last, point) >= spacing / 2) {
        // Save the previous point so the current endpoint can still snap at release.
        if (draft.points.length >= maxStrokePoints - 1) {
          cancel();
          sync();
          report("This stroke reached the sample limit. Draw a shorter section.");
          return false;
        }
        draft.points.push(previous);
      }
      draft.cursor = point;
      return true;
    }

    function updateCursor(cursor) {
      if (draft.tool === "select" && Math.hypot(cursor.x - draft.origin.x, cursor.y - draft.origin.y) < worldUnits(2)) {
        draft.cursor = draft.wall[draft.endpoint];
      } else {
        draft.cursor = globalPoint(cursor, draft.tool !== "select");
      }
    }

    function move(event) {
      if (!draft || (draft.pointer !== undefined && event.pointerId !== draft.pointer)) return;
      if (freehandTool(draft.tool)) {
        if (draft.pointer === undefined) return;
        const { area } = state().scene;
        for (const sample of event.getCoalescedEvents?.() ?? []) {
          if (!sampleStroke(geometry.wallPoint(pointAt(sample), area))) return;
        }
        if (sampleStroke(geometry.wallPoint(pointAt(event), area))) invalidate();
        return;
      }
      updateCursor(pointAt(event));
      if (draft.tool === "brush") {
        const point = draft.cursor;
        const previous = draft.points[draft.points.length - 1];
        if (Math.hypot(previous.x - point.x, previous.y - point.y) >= Math.max(4, draft.brush / 16)) {
          if (draft.points.length === maxBrushPoints - 1) {
            cancel();
            sync();
            report("This stroke has too many points. Use a shorter stroke.");
            return;
          }
          draft.points.push(point);
        }
      }
      invalidate();
    }

    function updatedWall(wall, edit) {
      if (edit?.tool !== "select" || samePoint(edit.wall[edit.endpoint], edit.cursor)) return wall;
      if (edit.joined) {
        const vertex = edit.wall[edit.endpoint];
        if (samePoint(wall.start, vertex)) return { ...wall, start: edit.cursor };
        if (samePoint(wall.end, vertex)) return { ...wall, end: edit.cursor };
      }
      return wall.id === edit.wall.id ? { ...wall, [edit.endpoint]: edit.cursor } : wall;
    }

    function commitSegments(segments, barriers, version) {
      if (barriers.length + segments.length > geometry.maxWalls) {
        throw new Error("This edit exceeds the room limit of " + geometry.maxWalls + " barrier segments.");
      }
      if (segments.length) commit("barriers", [
        ...barriers, ...segments.map(segment => ({ id: crypto.randomUUID(), ...segment })),
      ], version);
    }

    function commitDraft() {
      const edit = draft;
      const { config, scene, ready, pending } = state();
      if (!edit || !ready || pending) return;
      const organic = organicTool(edit.tool);
      if (organic && (edit.pointer !== undefined || !edit.preview?.length ||
        config.barriers.length + edit.preview.length > geometry.maxWalls)) return;
      cancel();
      sync();
      const points = edit.points;
      try {
        if (organic) {
          commitSegments(edit.preview, config.barriers, edit.version);
          return;
        }
        if (!pointTool(edit.tool) && !samePoint(points.at(-1), edit.cursor)) points.push(edit.cursor);
        if (mode === "fog") {
          if (edit.tool !== "brush" && points.length < pointCount(edit.tool)) return;
          const fog = geometry.paintFog(config.fog, scene.area, edit.tool, points, edit.brush, fogAction.value === "reveal");
          commit("fog", fog, edit.version);
          return;
        }

        if (edit.tool === "select") {
          const updated = config.barriers.map(wall => updatedWall(wall, edit));
          if (updated.some(wall => samePoint(wall.start, wall.end))) {
            throw new Error("Barrier endpoints need two different positions.");
          }
          if (updated.some((wall, i) => wall !== config.barriers[i])) commit("barriers", updated, edit.version);
          return;
        }
        if (points.length < pointCount(edit.tool)) return;
        const vertices = edit.tool === "rectangle" ? geometry.rectangle(points[0], points[1]) : points;
        if (edit.tool === "rectangle" && (points[0].x === points[1].x || points[0].y === points[1].y)) return;
        const closed = edit.tool === "polygon" || edit.tool === "rectangle";
        commitSegments(geometry.pathSegments(vertices, closed), config.barriers, edit.version);
      } catch (error) {
        report(error.message);
      }
    }

    function end(event) {
      if (!draft || draft.pointer !== event.pointerId) return;
      const cursor = pointAt(event);
      if (freehandTool(draft.tool)) {
        const rawPoint = geometry.wallPoint(cursor, state().scene.area);
        if (!sampleStroke(rawPoint)) return;
        const finalPoint = globalPoint(rawPoint, true);
        if (!samePoint(draft.points.at(-1), finalPoint)) draft.points.push(finalPoint);
        releasePointer(draft);
        sync();
        if (!draft) return;
        if (!draft.preview.length) {
          cancel();
          sync();
          report("Draw " + (wallTool.value === "freehand-loop" ? "a loop with at least three corners" : "a longer line") + ".");
          return;
        }
        invalidate();
      } else {
        updateCursor(cursor);
      }
      commitDraft();
    }

    function pointerCancel(event) {
      if (draft?.pointer !== event.pointerId) return;
      cancel();
      sync();
    }

    function apply(action, data) {
      const { ready, pending } = state();
      if (!mode || !ready || pending) return;
      cancel();
      sync();
      commit(action, data, snapshot());
    }

    function drawPath(ctx, points, closed) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      if (closed) ctx.closePath();
    }

    function drawSegments(ctx, segments) {
      ctx.beginPath();
      for (const { start, end } of segments) {
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
      }
      ctx.stroke();
    }

    function drawPoint(ctx, point, radius) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    function renderWalls(ctx, unit, barriers) {
      const highlighted = [];
      let primary;
      ctx.lineWidth = unit * 2;
      ctx.strokeStyle = "#79e5ff";
      ctx.beginPath();
      for (const wall of barriers) {
        const display = updatedWall(wall, draft);
        if (wall.id === selected) primary = display;
        if (selection.has(wall.id) || display !== wall) {
          highlighted.push(display);
        } else {
          ctx.moveTo(wall.start.x, wall.start.y);
          ctx.lineTo(wall.end.x, wall.end.y);
        }
      }
      ctx.stroke();
      if (!primary) return;
      ctx.strokeStyle = highlighted.length > 1 ? "#ffb676" : "#ffd27b";
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = unit * 3;
      drawSegments(ctx, highlighted);
      drawPoint(ctx, primary.start, unit * 5);
      drawPoint(ctx, primary.end, unit * 5);
    }

    function renderOrganic(ctx, unit, used) {
      ctx.lineWidth = unit * 2;
      ctx.strokeStyle = "#b5ffe5";
      if (draft.pointer !== undefined) {
        const end = globalPoint(draft.cursor, true);
        const preview = pathPreview(draft, end);
        updateUsage(used, preview.length);
        if (preview.length) drawSegments(ctx, preview);
        else if (draft.points.length > 1 || !samePoint(draft.points[0], end)) {
          ctx.strokeStyle = "#b5ffe580";
          drawPath(ctx, [...draft.points, end], false);
          ctx.stroke();
        }
        return;
      }
      drawSegments(ctx, draft.preview);
      if (draft.tool !== "curve") return;
      ctx.strokeStyle = "#b5ffe580";
      if (draft.cursor && draft.points.length < geometry.maxWalls && !samePoint(draft.points.at(-1), draft.cursor)) {
        drawSegments(ctx, pathPreview(draft, draft.cursor));
      }
      ctx.fillStyle = "#d6c6ff";
      for (const point of draft.points) drawPoint(ctx, point, unit * 3);
    }

    function render(ctx, unit) {
      const { barriers } = state().config;
      if (mode === "barriers") renderWalls(ctx, unit, barriers);
      if (!draft || draft.tool === "select") return;
      if (organicTool(draft.tool)) {
        renderOrganic(ctx, unit, barriers.length);
        return;
      }

      const { points, cursor, tool, brush } = draft;
      const vertices = [...points, cursor];
      const closed = tool === "rectangle" || tool === "polygon";
      ctx.lineWidth = unit * 2;
      ctx.strokeStyle = mode === "fog" && fogAction.value === "hide" ? "#ff9fb6" : "#b5ffe5";
      if (tool === "brush") {
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.lineWidth = brush;
        ctx.globalAlpha = 0.5;
        if (vertices.length === 2 && samePoint(points[0], cursor)) {
          ctx.fillStyle = ctx.strokeStyle;
          drawPoint(ctx, cursor, brush / 2);
        } else {
          drawPath(ctx, vertices, false);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else {
        drawPath(ctx, tool === "rectangle" ? geometry.rectangle(points[0], cursor) : vertices, closed);
        if (mode === "fog") {
          ctx.fillStyle = fogAction.value === "hide" ? "#ff9fb64d" : "#b5ffe54d";
          ctx.fill("evenodd");
        }
        ctx.stroke();
      }
    }

    modeInput.addEventListener("change", () => setMode(modeInput.value));
    menu.addEventListener("toggle", () => { if (!menu.open && mode) setMode(""); });
    for (const input of [fogTool, fogAction, brushInput, wallTool]) input.addEventListener("change", changeTool);
    for (const input of [detail, smoothing, curveClosed, selectConnected]) {
      input.addEventListener("change", () => { sync(); invalidate(); });
    }
    snap.addEventListener("change", () => {
      snapPreferences().grid = snap.checked;
      if (!organicTool(wallTool.value)) changeTool();
    });
    snapEndpoint.addEventListener("change", () => { snapPreferences().endpoints = snapEndpoint.checked; });
    canvas.addEventListener("pointerdown", start);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", pointerCancel);
    canvas.addEventListener("lostpointercapture", pointerCancel);
    window.addEventListener("blur", () => { cancel(); sync(); });
    window.addEventListener("keydown", event => {
      if (!mode || event.target.closest?.("dialog[open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (draft) {
          cancel();
          sync();
        } else setMode("");
      } else if (event.key === "Enter" && !finish.disabled && !event.target.closest?.("input, select, button, textarea, a, summary")) {
        event.preventDefault();
        commitDraft();
      }
    }, true);
    finish.addEventListener("click", commitDraft);
    exit.addEventListener("click", () => setMode(""));
    revealAll.addEventListener("click", () => {
      const { config, scene } = state();
      if (!scene?.area) return;
      try {
        apply("fog", geometry.mergeFog(config.fog, geometry.wholeFog(scene.area), true));
      } catch (error) {
        report(error.message);
      }
    });
    hideAll.addEventListener("click", () => {
      if (window.confirm("Hide the entire battlefield?")) apply("fog", []);
    });
    undoFog.addEventListener("click", () => apply("undo_fog", null));
    undoWalls.addEventListener("click", () => apply("undo_barriers", null));
    deleteWall.addEventListener("click", () => {
      if (selection.size) apply("barriers", state().config.barriers.filter(wall => !selection.has(wall.id)));
    });
    clearWalls.addEventListener("click", () => {
      if (window.confirm("Clear all barriers in this room?")) apply("barriers", []);
    });

    return {
      sync, render, close: () => setMode(""),
      cancelStroke() {
        if (draft?.pointer === undefined) return;
        cancel();
        sync();
      },
      get mode() { return mode; },
      get captured() { return draft?.pointer !== undefined; },
    };
  }

  window.VttVisibilityEditor = { create };
})();
