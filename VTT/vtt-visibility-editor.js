(() => {
  "use strict";

  const geometry = window.VttVisibilityGeometry;
  const maxBrushPoints = 2048;
  const get = id => document.getElementById(id);
  const different = (a, b) => a.x !== b.x || a.y !== b.y;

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
    const revealAll = get("fog-reveal-all");
    const hideAll = get("fog-hide-all");
    const undoFog = get("fog-undo");
    const deleteWall = get("barrier-delete");
    const undoWalls = get("barrier-undo");
    const clearWalls = get("barrier-clear");
    const finish = get("visibility-finish");
    const exit = get("visibility-exit");
    const hint = get("visibility-hint");
    let mode = "";
    let draft;
    let selected;

    function currentTool() {
      return mode === "fog" ? fogTool.value : wallTool.value;
    }

    function pointCount(tool) {
      return tool === "polygon" ? 3 : 2;
    }

    function snapshot() {
      const { scene } = state();
      return { geometryVersion: scene.geometryVersion, visibilityRevision: scene.visibilityRevision };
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
      modeInput.disabled = !available || !ready || pending;
      fogTools.disabled = !ready || pending;
      wallTools.disabled = !ready || pending;
      fogTools.hidden = mode !== "fog";
      wallTools.hidden = mode !== "barriers";
      actions.hidden = !mode;
      brushField.hidden = fogTool.value !== "brush";
      finish.disabled = !ready || pending || !draft || draft.pointer !== undefined ||
        draft.points.length < pointCount(draft.tool);
      undoFog.disabled = !config.can_undo_fog;
      undoWalls.disabled = !config.can_undo_barriers;
      deleteWall.disabled = !selected;
      clearWalls.disabled = !config.barriers.length;
      hint.textContent = mode
        ? currentTool() === "select" ? "Select a wall, then drag an endpoint. Escape cancels."
          : currentTool() === "polygon" || currentTool() === "polyline"
            ? "Click each vertex, then choose Finish shape or press Enter. Escape cancels."
            : "Drag on the battlefield. Escape cancels."
        : "";
    }

    function cancel() {
      if (!draft) return;
      const pointer = draft.pointer;
      draft = undefined;
      if (pointer !== undefined && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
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

    function globalPoint(cursor) {
      const { scene: { area, grid } } = state();
      let { x, y } = cursor;
      if (mode === "barriers" && snap.checked) {
        x = grid.x + Math.round((x - grid.x) / grid.size) * grid.size;
        y = grid.y + Math.round((y - grid.y) / grid.size) * grid.size;
      }
      return {
        x: Math.round(Math.max(area.left, Math.min(area.right, x)) * 100) / 100,
        y: Math.round(Math.max(area.top, Math.min(area.bottom, y)) * 100) / 100,
      };
    }

    function brushSize() {
      if (!brushInput.checkValidity() || !Number.isInteger(brushInput.valueAsNumber) || brushInput.valueAsNumber < 8) {
        throw new Error("Enter a brush size between 8 and 4096 pixels.");
      }
      return brushInput.valueAsNumber;
    }

    function selectWall(event, point, cursor) {
      const walls = state().config.barriers;
      const wall = walls.find(item => item.id === selected);
      const threshold = worldUnits(12);
      if (wall) {
        const start = Math.hypot(cursor.x - wall.start.x, cursor.y - wall.start.y);
        const end = Math.hypot(cursor.x - wall.end.x, cursor.y - wall.end.y);
        if (Math.min(start, end) <= threshold) {
          draft = {
            version: snapshot(), tool: "select", points: [point], cursor: point, pointer: event.pointerId,
            wall, endpoint: start <= end ? "start" : "end",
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
      const { pending, ready } = state();
      if (!mode || pending || !ready || event.button !== 0 || event.isPrimary === false) return;
      const cursor = pointAt(event);
      if (!window.VttCamera.contains(state().scene.area, cursor)) return;
      event.preventDefault();
      if (draft?.pointer !== undefined) return;
      const tool = currentTool();
      const point = globalPoint(cursor);
      try {
        if (tool === "select") {
          selectWall(event, point, cursor);
        } else if (tool === "polygon" || tool === "polyline") {
          draft ??= { version: snapshot(), tool, points: [] };
          const previous = draft.points[draft.points.length - 1];
          if (draft.points.length >= geometry.maxWalls) throw new Error("Choose Finish shape to close this shape.");
          if (!previous || different(previous, point)) draft.points.push(point);
          draft.cursor = point;
        } else {
          draft = {
            version: snapshot(), tool, points: [point], cursor: point, pointer: event.pointerId,
            brush: tool === "brush" ? brushSize() : 0,
          };
          canvas.setPointerCapture(event.pointerId);
        }
      } catch (error) {
        report(error.message);
      }
      sync();
      invalidate();
    }

    function move(event) {
      if (!draft || (draft.pointer !== undefined && event.pointerId !== draft.pointer)) return;
      const point = globalPoint(pointAt(event));
      draft.cursor = point;
      if (draft.tool === "brush") {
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

    function commitDraft() {
      const edit = draft;
      if (!edit) return;
      cancel();
      sync();
      const { config, scene } = state();
      const points = edit.points;
      if (edit.pointer !== undefined && different(points[points.length - 1], edit.cursor)) points.push(edit.cursor);
      try {
        if (mode === "fog") {
          if (edit.tool !== "brush" && points.length < pointCount(edit.tool)) return;
          const fog = geometry.paintFog(config.fog, scene.area, edit.tool, points, edit.brush, fogAction.value === "reveal");
          commit("fog", fog, edit.version);
          return;
        }

        if (edit.tool === "select") {
          const updated = { ...edit.wall, [edit.endpoint]: edit.cursor };
          if (!different(updated.start, updated.end)) throw new Error("Barrier endpoints need two different positions.");
          commit("barriers", config.barriers.map(wall => wall.id === updated.id ? updated : wall), edit.version);
          return;
        }
        if (points.length < pointCount(edit.tool)) return;
        const vertices = edit.tool === "rectangle" ? geometry.rectangle(points[0], points[1]) : points;
        if (edit.tool === "rectangle" && (points[0].x === points[1].x || points[0].y === points[1].y)) return;
        const closed = edit.tool === "polygon" || edit.tool === "rectangle";
        const segments = [];
        const count = vertices.length - (closed ? 0 : 1);
        for (let i = 0; i < count; i++) {
          const start = vertices[i];
          const end = vertices[(i + 1) % vertices.length];
          if (different(start, end)) segments.push({ id: crypto.randomUUID(), start, end });
        }
        if (config.barriers.length + segments.length > geometry.maxWalls) {
          throw new Error("This edit exceeds the room limit of 128 barrier segments.");
        }
        if (segments.length) commit("barriers", [...config.barriers, ...segments], edit.version);
      } catch (error) {
        report(error.message);
      }
    }

    function end(event) {
      if (!draft || draft.pointer !== event.pointerId) return;
      draft.cursor = globalPoint(pointAt(event));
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

    function render(ctx, unit) {
      if (mode === "barriers") {
        ctx.lineWidth = unit * 2;
        ctx.strokeStyle = "#79e5ff";
        ctx.beginPath();
        for (const wall of state().config.barriers) {
          if (wall.id === selected) continue;
          ctx.moveTo(wall.start.x, wall.start.y);
          ctx.lineTo(wall.end.x, wall.end.y);
        }
        ctx.stroke();
        const wall = state().config.barriers.find(item => item.id === selected);
        if (wall) {
          const endpoints = [draft?.endpoint === "start" ? draft.cursor : wall.start,
            draft?.endpoint === "end" ? draft.cursor : wall.end];
          ctx.strokeStyle = "#ffd27b";
          ctx.fillStyle = "#ffd27b";
          ctx.lineWidth = unit * 3;
          drawPath(ctx, endpoints, false);
          ctx.stroke();
          for (const point of endpoints) {
            ctx.beginPath();
            ctx.arc(point.x, point.y, unit * 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      if (!draft || draft.tool === "select") return;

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
        if (vertices.length === 2 && !different(points[0], cursor)) {
          ctx.beginPath();
          ctx.arc(cursor.x, cursor.y, brush / 2, 0, Math.PI * 2);
          ctx.fillStyle = ctx.strokeStyle;
          ctx.fill();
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
    for (const input of [fogTool, fogAction, brushInput, wallTool, snap]) input.addEventListener("change", changeTool);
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
    deleteWall.addEventListener("click", () => apply("barriers", state().config.barriers.filter(wall => wall.id !== selected)));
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
