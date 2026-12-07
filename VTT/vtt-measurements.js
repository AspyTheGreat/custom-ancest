// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const canvas = document.getElementById("measure-overlay");
  if (!canvas) return;
  const camera = window.VttCamera;

  const shapeLabels = { line: "Distance", circle: "Radius", square: "Side", cone: "Length" };
  const distanceFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const lifetime = 12_000;
  const sendInterval = 125;
  const keepAlive = 4_000;
  const maxPeers = 64;
  const maxCanvasPixels = 4_194_304;
  const senderPattern = /^[0-9a-f]{32}$/;

  function lengthOf({ shape, start, end }) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    return shape === "square" ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.hypot(dx, dy);
  }

  function labelFor(drawing, grid) {
    const feet = lengthOf(drawing) / grid.cellSize * grid.feetPerCell;
    const offMap = !camera.contains(grid, drawing.start) || !camera.contains(grid, drawing.end);
    return `${shapeLabels[drawing.shape]} ${distanceFormat.format(feet)} ft${offMap ? " (off map)" : ""}`;
  }

  function paintDrawing(ctx, drawing, grid, view, clip, color) {
    const { shape, start, end } = drawing;
    const { scale } = view;
    const { x, y } = camera.worldToViewport(view, start);
    const projectedEnd = camera.worldToViewport(view, end);
    let { x: endX, y: endY } = projectedEnd;
    const length = lengthOf(drawing);

    ctx.fillStyle = color;
    if (length) {
      ctx.beginPath();
      if (shape === "circle") {
        ctx.ellipse(x, y, length * scale, length * scale, 0, 0, 2 * Math.PI);
      } else if (shape === "square") {
        endX = x + (end.x < start.x ? -1 : 1) * length * scale;
        endY = y + (end.y < start.y ? -1 : 1) * length * scale;
        ctx.rect(x, y, endX - x, endY - y);
      } else {
        ctx.moveTo(x, y);
        if (shape === "cone") {
          // The end of the cone is as wide as its centerline is long.
          const sideX = (end.y - start.y) * scale / 2;
          const sideY = (end.x - start.x) * scale / 2;
          ctx.lineTo(endX - sideX, endY + sideY);
          ctx.lineTo(endX + sideX, endY - sideY);
          ctx.closePath();
        } else {
          ctx.lineTo(endX, endY);
        }
      }
      if (shape !== "line") {
        ctx.globalAlpha = 0.2;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#171124d9";
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = color;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(x, y, 3, 0, 2 * Math.PI);
    ctx.fill();
    const { x: labelAnchorX, y: labelAnchorY } = projectedEnd;
    const offMap = !camera.contains(grid, start) || !camera.contains(grid, end);
    if (!length || (!offMap && (labelAnchorX < clip.left || labelAnchorX > clip.right ||
      labelAnchorY < clip.top || labelAnchorY > clip.bottom))) return;

    const label = labelFor(drawing, grid);
    const boxHeight = 22;
    const boxWidth = Math.min(ctx.measureText(label).width + 12, clip.right - clip.left);
    const labelX = Math.max(clip.left, Math.min(labelAnchorX + 8, clip.right - boxWidth));
    const labelY = Math.max(clip.top, Math.min(labelAnchorY - boxHeight - 6, clip.bottom - boxHeight));
    ctx.fillStyle = "#171124ed";
    ctx.fillRect(labelX, labelY, boxWidth, boxHeight);
    ctx.fillStyle = color;
    ctx.fillText(label, labelX + 6, labelY + boxHeight / 2, Math.max(1, boxWidth - 12));
  }

  function offsetDrawing(drawing, x, y) {
    return { shape: drawing.shape, start: { x: drawing.start.x + x, y: drawing.start.y + y },
      end: { x: drawing.end.x + x, y: drawing.end.y + y } };
  }

  function create({ pointerPosition, snapPoint, tokenPoint, cancelTokenDrag }) {
    const board = canvas.parentElement;
    const ctx = canvas.getContext("2d");
    const toggle = document.getElementById("measure-toggle");
    const options = document.getElementById("measure-options");
    const shapeSelect = document.getElementById("measure-shape");
    const snapSelect = document.getElementById("measure-snap");
    const clear = document.getElementById("measure-clear");
    const result = document.getElementById("measure-result");
    const status = document.getElementById("measure-status");
    const peers = new Map();
    const sender = Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, "0")).join("");
    let grid = null;
    let active = false;
    let blocked = false;
    let drag = null;
    let local = null;
    let send = null;
    let sequence = 0;
    let view;
    let frame = 0;
    let expireTimer = 0;

    function requestPaint() {
      if (!frame) frame = requestAnimationFrame(paint);
    }

    function paint() {
      frame = 0;
      const now = performance.now();
      if (local && local.expiresAt <= now) local = null;
      let nextExpiry = local?.expiresAt ?? Infinity;
      const visible = [];
      for (const [id, peer] of peers) {
        if (peer.expiresAt <= now) {
          peers.delete(id);
          continue;
        }
        nextExpiry = Math.min(nextExpiry, peer.expiresAt);
        if (peer.drawing) visible.push(peer);
      }
      if (local) visible.push(local);
      window.clearTimeout(expireTimer);
      if (nextExpiry < Infinity) expireTimer = window.setTimeout(requestPaint, nextExpiry - now);
      const label = local && !drag ? labelFor(local.drawing, grid) : "";
      if (result.value !== label) result.value = label;
      clear.disabled = !local;
      canvas.hidden = !active && !visible.length;
      if (canvas.hidden) {
        if (canvas.width !== 1) canvas.width = 1;
        if (canvas.height !== 1) canvas.height = 1;
        return;
      }
      if (!ctx || !camera.canvasContext(canvas, view, maxCanvasPixels, false)) return;
      const region = view.navigation;
      const start = camera.worldToViewport(view, { x: region.left, y: region.top });
      const end = camera.worldToViewport(view, { x: region.right, y: region.bottom });
      const clip = { left: Math.max(0, start.x), top: Math.max(0, start.y),
        right: Math.min(view.width, end.x), bottom: Math.min(view.height, end.y) };
      if (clip.right <= clip.left || clip.bottom <= clip.top) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(clip.left, clip.top, clip.right - clip.left, clip.bottom - clip.top);
      ctx.clip();
      ctx.font = "600 13px Arial, sans-serif";
      ctx.textBaseline = "middle";
      for (const { drawing, color } of visible) paintDrawing(ctx, drawing, grid, view, clip, color);
      ctx.restore();
    }

    function broadcast(drawing) {
      // Keep the room's existing board-relative message format for older clients.
      const payload = drawing ? offsetDrawing(drawing, -grid.left, -grid.top) : null;
      return send?.({ sender, sequence: ++sequence, geometryVersion: grid.version, drawing: payload }) ?? false;
    }

    function receive(payload) {
      if (!grid || !ctx || !payload || payload.geometryVersion !== grid.version ||
          typeof payload.sender !== "string" || !senderPattern.test(payload.sender) || payload.sender === sender ||
          !Number.isSafeInteger(payload.sequence) || payload.sequence < 1) return;
      const { sender: id, sequence: incoming, drawing } = payload;
      const previous = peers.get(id);
      if (previous && incoming <= previous.sequence) return;
      if (drawing !== null) {
        const limit = window.VttBattlefieldGrid.coordinateLimit;
        const fits = point => Number.isFinite(point?.x) && Number.isFinite(point?.y) &&
          Math.abs(point.x + grid.left) <= limit && Math.abs(point.y + grid.top) <= limit;
        if (!drawing || typeof drawing.shape !== "string" || !Object.hasOwn(shapeLabels, drawing.shape) ||
            !fits(drawing.start) || !fits(drawing.end) || !lengthOf(drawing)) return;
      }
      if (!previous && peers.size >= maxPeers) peers.delete(peers.keys().next().value);
      const hue = parseInt(id.slice(0, 8), 16) % 360;
      const worldDrawing = drawing ? offsetDrawing(drawing, grid.left, grid.top) : null;
      peers.set(id, { drawing: worldDrawing, sequence: incoming, expiresAt: performance.now() + lifetime, color: `hsl(${hue} 85% 75%)` });
      requestPaint();
    }

    function releaseDrag() {
      if (!drag) return;
      const { pointerId, timer } = drag;
      drag = null;
      window.clearInterval(timer);
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    }

    function clearOwn(notify = true) {
      releaseDrag();
      if (!local) return;
      local = null;
      if (notify) broadcast(null);
      requestPaint();
    }

    function setActive(next) {
      if (next === active) return;
      active = next;
      if (active) cancelTokenDrag();
      else if (drag) clearOwn();
      board.classList.toggle("is-measuring", active);
      toggle.setAttribute("aria-pressed", String(active));
      options.hidden = !active;
      requestPaint();
    }

    function updateEnd(event) {
      const end = tokenPoint(event) ?? snapPoint(pointerPosition(event), drag.snap);
      if (end.x === local.drawing.end.x && end.y === local.drawing.end.y) return;
      local.drawing = { ...local.drawing, end };
      requestPaint();
    }

    function shareDrag() {
      const drawing = lengthOf(local.drawing) ? local.drawing : null;
      const now = performance.now();
      if (!drawing && !drag.lastDrawing) return;
      if (drag.lastDrawing === drawing && now - drag.lastSent < keepAlive) return;
      if (broadcast(drawing)) {
        drag.lastDrawing = drawing;
        drag.lastSent = now;
      }
    }

    toggle.addEventListener("click", () => { if (!toggle.disabled) setActive(!active); });
    clear.addEventListener("click", () => clearOwn());
    canvas.addEventListener("pointerdown", event => {
      if (!active || drag || !event.isPrimary || event.button !== 0) return;
      const token = tokenPoint(event);
      const point = token ?? pointerPosition(event);
      if (!token && !camera.contains(view?.navigation, point)) return;
      event.preventDefault();
      clearOwn();
      const snap = snapSelect.value;
      const start = token ?? snapPoint(point, snap);
      local = {
        drawing: { shape: shapeSelect.value, start, end: start },
        expiresAt: Infinity,
        color: "#f9da94",
      };
      canvas.setPointerCapture(event.pointerId);
      drag = { pointerId: event.pointerId, snap, timer: window.setInterval(shareDrag, sendInterval) };
      requestPaint();
    });
    canvas.addEventListener("pointermove", event => {
      if (event.pointerId === drag?.pointerId) updateEnd(event);
    });
    canvas.addEventListener("pointerup", event => {
      if (event.pointerId !== drag?.pointerId) return;
      updateEnd(event);
      releaseDrag();
      if (!lengthOf(local.drawing)) {
        clearOwn();
        return;
      }
      local.expiresAt = performance.now() + lifetime;
      broadcast(local.drawing);
      requestPaint();
    });
    for (const name of ["pointercancel", "lostpointercapture"]) {
      canvas.addEventListener(name, event => { if (event.pointerId === drag?.pointerId) clearOwn(); });
    }
    window.addEventListener("blur", () => { if (drag) clearOwn(); });

    function setGrid(next) {
      if (next?.version !== grid?.version) {
        releaseDrag();
        local = null;
        peers.clear();
      }
      grid = next;
      toggle.disabled = !ctx || !grid || blocked;
      if (!grid) setActive(false);
      requestPaint();
    }

    return {
      open(watch) {
        if (ctx) send = watch(receive, message => { status.textContent = message; });
      },
      close() {
        send = null;
        status.textContent = "";
        setGrid(null);
      },
      setGrid,
      get active() { return active; },
      get captured() { return Boolean(drag); },
      cancelStroke() { if (drag) clearOwn(false); },
      setBlocked(next) {
        if (blocked === next) return;
        blocked = next;
        if (blocked) setActive(false);
        toggle.disabled = !ctx || !grid || blocked;
      },
      project(next) {
        view = next;
        if (active || local || peers.size) {
          if (frame) cancelAnimationFrame(frame);
          paint();
        }
      },
    };
  }

  window.VttMeasurements = { create };
})();
