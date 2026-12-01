(() => {
  "use strict";

  const broadcastInterval = 50;
  const interpolationTime = 75;
  const keepAlive = 1500;
  const previewLifetime = 4000;
  const maxRetired = 512;
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  const samePoint = (a, b) => a?.x === b?.x && a?.y === b?.y;
  const round = value => Math.round(value * 100) / 100;

  function create({ getToken, paint }) {
    const sender = crypto.randomUUID();
    const local = new Map();
    const remote = new Map();
    const retired = new Set();
    let area;
    let version;
    let send;
    let frame = 0;
    let expiryTimer = 0;

    function publish(drag, phase, position) {
      if (!send) return false;
      const { x, y } = position;
      return send({
        tokenId: drag.id, dragId: drag.dragId, sender, sequence: ++drag.sequence,
        geometryVersion: drag.version, moveRevision: drag.moveRevision, phase, x, y,
      });
    }

    function share(drag) {
      const point = { x: round(drag.point.x), y: round(drag.point.y) };
      const now = performance.now();
      if (samePoint(point, drag.lastSent) && now - drag.sentAt < keepAlive) return;
      if (publish(drag, "move", point)) {
        drag.lastSent = point;
        drag.sentAt = now;
      }
    }

    function retire(key) {
      retired.add(key);
      if (retired.size > maxRetired) retired.delete(retired.values().next().value);
    }

    function removeRemote(id, draw = true) {
      const preview = remote.get(id);
      if (!preview) return;
      remote.delete(id);
      retire(preview.key);
      if (draw && !local.has(id)) paint(id, null, false);
    }

    function clearLocal(id, committed = false) {
      const preview = local.get(id);
      if (!preview) return;
      local.delete(id);
      if (preview.timer) window.clearInterval(preview.timer);
      if (!committed && preview.lastSent) publish(preview, "cancel", preview.lastSent);
      paint(id, null, false);
    }

    function begin(id) {
      const token = getToken(id);
      const point = remote.get(id)?.point ?? token.center;
      removeRemote(id, false);
      local.set(id, {
        id, point, dragId: crypto.randomUUID(), version,
        moveRevision: token.moveRevision, sequence: 0, timer: 0,
      });
      paint(id, point, true);
    }

    function drag(id, point) {
      const preview = local.get(id);
      if (!preview || samePoint(point, preview.point)) return;
      preview.point = point;
      paint(id, point, true);
      if (!preview.timer) preview.timer = window.setInterval(() => share(preview), broadcastInterval);
    }

    function drop(id, point) {
      const preview = local.get(id);
      if (!preview) return;
      if (preview.timer) window.clearInterval(preview.timer);
      preview.timer = 0;
      preview.point = point;
      paint(id, point, false);
      const position = { x: round(point.x), y: round(point.y) };
      if (publish(preview, "drop", position)) preview.lastSent = position;
    }

    function show(id, point) {
      removeRemote(id, false);
      local.set(id, { point });
      paint(id, point, false);
    }

    function scheduleExpiry() {
      if (expiryTimer) window.clearTimeout(expiryTimer);
      let earliest = Infinity;
      for (const preview of remote.values()) earliest = Math.min(earliest, preview.expires);
      expiryTimer = earliest === Infinity ? 0 : window.setTimeout(() => {
        const now = performance.now();
        for (const [id, preview] of remote) {
          if (preview.expires <= now) removeRemote(id);
        }
        scheduleExpiry();
      }, Math.max(1, earliest - performance.now()));
    }

    function animate(now) {
      frame = 0;
      for (const [id, preview] of remote) {
        if (preview.expires <= now) {
          removeRemote(id);
          continue;
        }
        if (samePoint(preview.point, preview.target)) continue;
        const amount = Math.min(1, Math.max(0, (now - preview.start) / interpolationTime));
        preview.point = amount === 1 ? preview.target : {
          x: preview.from.x + (preview.target.x - preview.from.x) * amount,
          y: preview.from.y + (preview.target.y - preview.from.y) * amount,
        };
        paint(id, preview.point, amount < 1 || preview.phase === "move");
        if (amount < 1 && !frame) frame = requestAnimationFrame(animate);
      }
    }

    function receive(payload) {
      if (!area || !payload || typeof payload !== "object" || Object.keys(payload).length !== 9) return;
      const { tokenId, dragId, sender: source, sequence, geometryVersion, moveRevision, phase, x, y } = payload;
      if (source === sender || typeof source !== "string" || !uuid.test(source) ||
        typeof dragId !== "string" || !uuid.test(dragId) || typeof tokenId !== "string" || !uuid.test(tokenId) ||
        geometryVersion !== version || !Number.isSafeInteger(sequence) || sequence < 1 ||
        !Number.isSafeInteger(moveRevision) || moveRevision < 0 ||
        !Number.isFinite(x) || !Number.isFinite(y) || x < area.left || x > area.right || y < area.top || y > area.bottom ||
        (phase !== "move" && phase !== "drop" && phase !== "cancel")) return;
      const token = getToken(tokenId);
      if (!token || token.moveRevision !== moveRevision || local.has(tokenId)) return;

      const key = source + ":" + dragId;
      if (retired.has(key)) return;
      let preview = remote.get(tokenId);
      const now = performance.now();
      if (preview?.expires <= now) {
        removeRemote(tokenId);
        preview = undefined;
        if (retired.has(key)) return;
      }
      if (preview?.key === key && (sequence <= preview.sequence || (preview.phase === "drop" && phase === "move"))) return;
      if (phase === "cancel") {
        if (preview?.key === key) removeRemote(tokenId);
        else retire(key);
        scheduleExpiry();
        return;
      }
      if (preview && preview.key !== key) {
        // Pick one interaction deterministically when two members drag the same token.
        if (preview.key < key) return;
        retire(preview.key);
      }

      const point = preview?.point ?? token.center;
      const target = samePoint(preview?.target, payload) ? preview.target : { x, y };
      const retarget = preview?.target !== target || preview?.key !== key;
      const record = { key, sequence, phase, point, target, expires: now + previewLifetime,
        from: retarget ? point : preview.from, start: retarget ? now : preview.start };
      remote.set(tokenId, record);
      if (!samePoint(point, target) && !frame) frame = requestAnimationFrame(animate);
      if (phase === "drop" && samePoint(point, target)) paint(tokenId, point, false);
      scheduleExpiry();
    }

    function reset() {
      for (const id of local.keys()) clearLocal(id);
      for (const id of remote.keys()) removeRemote(id);
      if (frame) cancelAnimationFrame(frame);
      if (expiryTimer) window.clearTimeout(expiryTimer);
      frame = expiryTimer = 0;
      retired.clear();
    }

    return {
      open(watch) { send = watch(receive); },
      close() {
        reset();
        area = version = send = undefined;
      },
      setBoard(next, geometryVersion) {
        if (version !== geometryVersion || next !== area) reset();
        area = next;
        version = geometryVersion;
      },
      position(id) { return local.get(id)?.point ?? remote.get(id)?.point; },
      begin, drag, drop, show, clearLocal,
      reconcile(id) {
        if (!remote.has(id)) return;
        removeRemote(id);
        scheduleExpiry();
      },
    };
  }

  window.VttTokenMotion = { create };
})();
