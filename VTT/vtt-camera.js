// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const maxZoom = 500;
  const zoomStep = 5;
  const zoomButtonStep = 25;
  const panThreshold = 5;
  const doubleClickTime = 300;
  const doubleClickRadius = 6;
  const storageDelay = 300;
  const maxCanvasSide = 4096;
  const editable = "input, select, textarea, [contenteditable]:not([contenteditable='false'])";
  const interactive = "button, a, input, select, textarea, [contenteditable]";

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const centered = (available, span, offset) => span <= available ? (available - span) / 2
    : clamp(offset, available - span, 0);

  function worldToViewport(view, point) {
    return {
      x: view.x + (point.x - view.area.left) * view.scale,
      y: view.y + (point.y - view.area.top) * view.scale,
    };
  }

  function viewportToWorld(view, point) {
    return {
      x: view.area.left + (point.x - view.x) / view.scale,
      y: view.area.top + (point.y - view.y) / view.scale,
    };
  }

  function projection(area, width, height, zoom, focus, extendedBounds) {
    if (!area || !(width > 0) || !(height > 0)) return null;
    const navigation = extendedBounds ?? area;
    const fit = Math.min(width / area.width, height / area.height) * (extendedBounds ? 0.85 : 1);
    const magnification = 1 + zoom / 100;
    const scale = fit * magnification;
    const center = focus ?? { x: area.left + area.width / 2, y: area.top + area.height / 2 };
    const x = centered(width, navigation.width * scale, width / 2 - (center.x - navigation.left) * scale) +
      (area.left - navigation.left) * scale;
    const y = centered(height, navigation.height * scale, height / 2 - (center.y - navigation.top) * scale) +
      (area.top - navigation.top) * scale;
    const view = { area, width, height, fit, magnification, scale, x, y, zoom, navigation, extended: Boolean(extendedBounds) };
    const start = viewportToWorld(view, { x: 0, y: 0 });
    const end = viewportToWorld(view, { x: width, y: height });
    view.visible = {
      left: Math.max(area.left, start.x), top: Math.max(area.top, start.y),
      right: Math.min(area.right, end.x), bottom: Math.min(area.bottom, end.y),
    };
    return view;
  }

  function contains(area, point) {
    return Boolean(area && point && point.x >= area.left && point.x <= area.right &&
      point.y >= area.top && point.y <= area.bottom);
  }

  function canvasContext(canvas, view, maxPixels, worldSpace = true) {
    if (!view) return null;
    const { width, height } = view;
    const density = Math.min(window.devicePixelRatio || 1, 2, maxCanvasSide / Math.max(width, height),
      Math.sqrt(maxPixels / (width * height)));
    const w = Math.max(1, Math.floor(width * density));
    const h = Math.max(1, Math.floor(height * density));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const sx = w / width;
    const sy = h / height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (worldSpace) {
      ctx.setTransform(sx * view.scale, 0, 0, sy * view.scale,
        sx * (view.x - view.area.left * view.scale), sy * (view.y - view.area.top * view.scale));
    } else {
      ctx.setTransform(sx, 0, 0, sy, 0, 0);
    }
    return ctx;
  }

  function create({ viewport, world, canNavigate, canDoubleZoom, onResize, paint }) {
    const get = id => document.getElementById(id);
    const zoomSlider = get("board-zoom");
    const zoomValue = get("board-zoom-value");
    const zoomIn = get("board-zoom-in");
    const zoomOut = get("board-zoom-out");
    const fitBoard = get("board-fit");
    const panButton = get("board-pan");
    const showExtended = get("off-map-grid-toggle");
    let area;
    let navigation;
    let extended = false;
    let inspected;
    let width = 0;
    let height = 0;
    let zoom = 0;
    let focus;
    let view;
    let applied;
    let frame;
    let pan;
    let space = false;
    let panMode = false;
    let lastRight;
    let lastPan = -Infinity;
    let storageKey;
    let storageTimer;

    function save() {
      window.clearTimeout(storageTimer);
      storageTimer = undefined;
      if (!view || !storageKey) return;
      try {
        localStorage.setItem(storageKey, JSON.stringify({ zoom, x: focus.x, y: focus.y, extended, inspected }));
      } catch {
        // The camera still works on this page when storage is disabled.
      }
    }

    function syncControls() {
      if (zoomSlider.valueAsNumber !== zoom) zoomSlider.value = zoom;
      const text = zoom + "%";
      if (zoomValue.textContent !== text) {
        zoomValue.textContent = text;
        zoomSlider.setAttribute("aria-valuetext", text);
      }
      zoomSlider.disabled = fitBoard.disabled = panButton.disabled = !view;
      zoomOut.disabled = !view || zoom === 0;
      zoomIn.disabled = !view || zoom === maxZoom;
      panButton.setAttribute("aria-pressed", String(panMode));
      showExtended.setAttribute("aria-pressed", String(extended));
      viewport.classList.toggle("can-pan", panMode || space);
    }

    function render() {
      frame = undefined;
      if (view) {
        if (applied?.area !== view.area || applied?.fit !== view.fit) {
          world.style.width = view.area.width * view.fit + "px";
          world.style.height = view.area.height * view.fit + "px";
        }
        world.style.transform = "translate(" + view.x + "px, " + view.y + "px) scale(" + view.magnification + ")";
        if (applied?.magnification !== view.magnification) {
          world.style.setProperty("--camera-unit", String(1 / view.magnification));
        }
      }
      applied = view;
      paint(view);
      syncControls();
    }

    function update(remember = true) {
      let extendedBounds = extended ? navigation : undefined;
      if (extendedBounds && inspected && !contains(navigation, inspected)) {
        const { include, coordinateLimit } = window.VttBattlefieldGrid;
        extendedBounds = include(extendedBounds, {
          x: clamp(inspected.x - area.width / 4, -coordinateLimit, coordinateLimit),
          y: clamp(inspected.y - area.height / 4, -coordinateLimit, coordinateLimit),
        });
        extendedBounds = include(extendedBounds, {
          x: clamp(inspected.x + area.width / 4, -coordinateLimit, coordinateLimit),
          y: clamp(inspected.y + area.height / 4, -coordinateLimit, coordinateLimit),
        });
      }
      view = projection(area, width, height, zoom, focus, extendedBounds);
      if (view) focus = viewportToWorld(view, { x: width / 2, y: height / 2 });
      if (!frame) frame = requestAnimationFrame(render);
      if (remember && view) {
        window.clearTimeout(storageTimer);
        storageTimer = window.setTimeout(save, storageDelay);
      }
    }

    function resize(nextWidth, nextHeight) {
      if (width === nextWidth && height === nextHeight) return;
      if (area) onResize();
      finishPan();
      width = nextWidth;
      height = nextHeight;
      update();
      // ResizeObserver runs before paint. Redraw the layered canvases before they stretch.
      if (frame) cancelAnimationFrame(frame);
      render();
    }

    function viewportPoint(event, project = view) {
      const rect = viewport.getBoundingClientRect();
      return { x: (event.clientX - rect.left) * project.width / rect.width,
        y: (event.clientY - rect.top) * project.height / rect.height };
    }

    function screenToWorld(event) {
      if (!applied) return null;
      return viewportToWorld(applied, viewportPoint(event, applied));
    }

    function worldToScreen(point) {
      if (!applied) return null;
      const rect = viewport.getBoundingClientRect();
      const value = worldToViewport(applied, point);
      return { x: rect.left + value.x * rect.width / applied.width, y: rect.top + value.y * rect.height / applied.height };
    }

    function setZoom(value, anchor) {
      if (!view || pan || !canNavigate() || !Number.isFinite(value)) {
        syncControls();
        return;
      }
      const next = clamp(Math.round(value / zoomStep) * zoomStep, 0, maxZoom);
      if (zoom === next) return;
      const at = anchor ?? { x: width / 2, y: height / 2 };
      const point = viewportToWorld(view, at);
      const scale = view.fit * (1 + next / 100);
      focus = { x: point.x + (width / 2 - at.x) / scale, y: point.y + (height / 2 - at.y) / scale };
      zoom = next;
      update();
    }

    function fit() {
      if (!view || pan || !canNavigate()) return;
      zoom = 0;
      focus = undefined;
      extended = false;
      inspected = undefined;
      update();
    }

    function focusAt(point) {
      if (!view || pan || !canNavigate()) return false;
      extended = true;
      inspected = focus = point;
      update();
      return true;
    }

    function finishPan() {
      if (!pan) return;
      const { pointer } = pan;
      pan = undefined;
      viewport.classList.remove("is-panning");
      if (viewport.hasPointerCapture(pointer)) viewport.releasePointerCapture(pointer);
    }

    function startPan(event) {
      if (event.button !== 2) lastRight = undefined;
      if (!view || pan || !canNavigate() || event.isPrimary === false || event.target.closest?.(editable) ||
        (event.button !== 2 && event.button !== 1 && (event.button !== 0 || (!space && !panMode)))) return;
      event.preventDefault();
      event.stopPropagation();
      viewport.focus({ preventScroll: true });
      viewport.setPointerCapture(event.pointerId);
      const rect = viewport.getBoundingClientRect();
      pan = { pointer: event.pointerId, button: event.button, startX: event.clientX, startY: event.clientY,
        scaleX: width / rect.width, scaleY: height / rect.height, x: view.x, y: view.y, moved: false };
    }

    function movePan(event) {
      if (event.pointerId !== pan?.pointer) return;
      event.stopPropagation();
      const dx = event.clientX - pan.startX;
      const dy = event.clientY - pan.startY;
      if (!pan.moved && Math.hypot(dx, dy) < panThreshold) return;
      pan.moved = true;
      lastRight = undefined;
      lastPan = performance.now();
      viewport.classList.add("is-panning");
      focus = { x: area.left + (width / 2 - pan.x - dx * pan.scaleX) / view.scale,
        y: area.top + (height / 2 - pan.y - dy * pan.scaleY) / view.scale };
      update();
    }

    function endPan(event) {
      if (event.pointerId !== pan?.pointer) return;
      movePan(event);
      const { button, moved } = pan;
      finishPan();
      if (button !== 2 || moved) return;
      const now = performance.now();
      const next = { x: event.clientX, y: event.clientY, now };
      if (lastRight && now - lastRight.now <= doubleClickTime &&
        Math.hypot(next.x - lastRight.x, next.y - lastRight.y) <= doubleClickRadius) {
        setZoom(zoom - zoomButtonStep, viewportPoint(event));
        lastRight = undefined;
      } else {
        lastRight = next;
      }
    }

    function cancelPan(event) {
      if (!pan || (event && event.pointerId !== pan.pointer)) return;
      lastRight = undefined;
      finishPan();
    }

    zoomSlider.addEventListener("input", () => setZoom(zoomSlider.valueAsNumber));
    zoomIn.addEventListener("click", () => setZoom(zoom + zoomButtonStep));
    zoomOut.addEventListener("click", () => setZoom(zoom - zoomButtonStep));
    fitBoard.addEventListener("click", fit);
    showExtended.addEventListener("click", () => {
      if (!view || pan || !canNavigate()) return;
      if (extended) fit();
      else {
        extended = true;
        update();
      }
    });
    panButton.addEventListener("click", () => {
      panMode = !panMode;
      syncControls();
    });

    viewport.addEventListener("pointerdown", startPan, true);
    viewport.addEventListener("pointermove", movePan, true);
    viewport.addEventListener("pointerup", endPan, true);
    viewport.addEventListener("pointercancel", cancelPan);
    viewport.addEventListener("lostpointercapture", cancelPan);
    viewport.addEventListener("contextmenu", event => { if (area && !event.target.closest?.(editable)) event.preventDefault(); });
    viewport.addEventListener("auxclick", event => { if (area && event.button === 1) event.preventDefault(); });
    viewport.addEventListener("dblclick", event => {
      if (!view || event.button !== 0 || panMode || space || !canDoubleZoom(event) ||
        event.target.closest?.(interactive) || performance.now() - lastPan < doubleClickTime ||
        !contains(view.navigation, screenToWorld(event))) return;
      event.preventDefault();
      setZoom(zoom + zoomButtonStep, viewportPoint(event));
    });
    viewport.addEventListener("wheel", event => {
      if (!view || !event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
      const step = clamp(Math.round(Math.abs(pixels) / 25), 1, 5) * zoomStep;
      setZoom(zoom - Math.sign(pixels) * step, viewportPoint(event));
    }, { passive: false });
    viewport.addEventListener("keydown", event => {
      if (!view || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.(editable)) return;
      if (event.code === "Space" && canNavigate()) {
        event.preventDefault();
        space = true;
        syncControls();
      } else if (["+", "=", "-", "0"].includes(event.key) && canNavigate()) {
        event.preventDefault();
        if (event.key === "0") fit();
        else setZoom(zoom + (event.key === "-" ? -zoomButtonStep : zoomButtonStep));
      } else if (event.key === "Escape" && pan) {
        event.stopPropagation();
        event.preventDefault();
        cancelPan();
      }
    });
    window.addEventListener("keyup", event => {
      if (event.code !== "Space" || !space) return;
      space = false;
      syncControls();
    });
    window.addEventListener("blur", () => {
      space = false;
      lastRight = undefined;
      cancelPan();
      syncControls();
    });
    window.addEventListener("pagehide", save);

    function setBoard(next, nextNavigation = next) {
      if (area === next && navigation === nextNavigation && next) return;
      finishPan();
      lastRight = undefined;
      area = next;
      navigation = nextNavigation;
      viewport.classList.toggle("has-board", Boolean(area));
      if (area) {
        viewport.style.setProperty("--board-ratio", String(area.width / area.height));
        const rect = viewport.getBoundingClientRect();
        width = rect.width;
        height = rect.height;
      } else {
        zoom = 0;
        focus = undefined;
        extended = false;
        inspected = undefined;
        panMode = space = false;
        window.clearTimeout(storageTimer);
      }
      update();
    }

    return {
      open(roomId, userId) {
        storageKey = "nat1-vtt-camera:" + roomId + ":" + userId;
        zoom = 0;
        focus = undefined;
        extended = false;
        inspected = undefined;
        try {
          const saved = JSON.parse(localStorage.getItem(storageKey));
          if (saved && Number.isInteger(saved.zoom) && saved.zoom >= 0 && saved.zoom <= maxZoom &&
            saved.zoom % zoomStep === 0 && Number.isFinite(saved.x) && Number.isFinite(saved.y) &&
            Math.abs(saved.x) <= 128000 && Math.abs(saved.y) <= 128000) {
            zoom = saved.zoom;
            focus = { x: saved.x, y: saved.y };
            extended = saved.extended === true;
            if (extended && saved.inspected && Number.isFinite(saved.inspected.x) && Number.isFinite(saved.inspected.y) &&
              Math.abs(saved.inspected.x) <= 128000 && Math.abs(saved.inspected.y) <= 128000) inspected = saved.inspected;
          }
        } catch {
          // Ignore unavailable or malformed preferences.
        }
      },
      close() {
        save();
        storageKey = undefined;
        setBoard(null);
      },
      setBoard, resize, fit, focusAt, setZoom, screenToWorld, worldToScreen,
      get panning() { return Boolean(pan || panMode || space); },
      get view() { return applied; },
    };
  }

  window.VttCamera = { create, projection, worldToViewport, viewportToWorld, canvasContext, contains };
})();
