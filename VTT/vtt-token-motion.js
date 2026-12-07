// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const broadcastInterval = 50;
  const interpolationTime = 75;
  const keepAlive = 1500;
  const previewLifetime = 4000;
  const maxRetired = 512;
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  const geometry = window.VttMovementCollision;
  const battlefield = window.VttBattlefieldGrid;
  const samePoint = (a, b) => a?.x === b?.x && a?.y === b?.y;
  const round = value => Math.round(value * 100) / 100;

  function create({ getToken, radius, paint }) {
    const sender = crypto.randomUUID();
    const local = new Map();
    const remote = new Map();
    const retired = new Set();
    let area;
    let version;
    let collision;
    let send;
    let frame = 0;
    let expiryTimer = 0;

    function publish(drag, phase, position) {
      if (!send || drag.override) return false;
      const { x, y } = position;
      return send({
        tokenId: drag.id, dragId: drag.dragId, sender, sequence: ++drag.sequence,
        geometryVersion: drag.version, moveRevision: drag.moveRevision, phase, x, y,
        ...(drag.collisionRevision ? { collisionRevision: drag.collisionRevision } : {}),
        ...(phase !== "cancel" && drag.path ? { path: drag.path.slice() } : {}),
      });
    }

    function share(drag) {
      const point = drag.path ? drag.point : { x: round(drag.point.x), y: round(drag.point.y) };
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

    function clearLocal(id, sendCancel = true) {
      const preview = local.get(id);
      if (!preview) return;
      local.delete(id);
      if (preview.timer) window.clearInterval(preview.timer);
      if (sendCancel && preview.lastSent) publish(preview, "cancel", preview.lastSent);
      paint(id, null, false);
    }

    function begin(id, point, override) {
      const token = getToken(id);
      removeRemote(id, false);
      local.set(id, {
        id, point, override, dragId: crypto.randomUUID(), version, collisionRevision: collision.revision,
        moveRevision: token.moveRevision, sequence: 0, timer: 0,
      });
      paint(id, point, true);
    }

    function drag(id, point, path) {
      const preview = local.get(id);
      if (!preview || samePoint(point, preview.point)) return;
      preview.point = point;
      preview.path = path;
      paint(id, point, true);
      if (!preview.override && !preview.timer) preview.timer = window.setInterval(() => share(preview), broadcastInterval);
    }

    function drop(id, point, path) {
      const preview = local.get(id);
      if (!preview) return;
      if (preview.timer) window.clearInterval(preview.timer);
      preview.timer = 0;
      preview.point = point;
      preview.path = path;
      paint(id, point, false);
      const position = path ? point : { x: round(point.x), y: round(point.y) };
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
      if (!area || !collision || !payload || typeof payload !== "object") return;
      const { tokenId, dragId, sender: source, sequence, geometryVersion, moveRevision, phase, x, y,
        collisionRevision = 0, path } = payload;
      const fields = 9 + Number(Object.hasOwn(payload, "collisionRevision")) + Number(Object.hasOwn(payload, "path"));
      if (Object.keys(payload).length !== fields || collisionRevision !== collision.revision) return;
      if (source === sender || typeof source !== "string" || !uuid.test(source) ||
        typeof dragId !== "string" || !uuid.test(dragId) || typeof tokenId !== "string" || !uuid.test(tokenId) ||
        geometryVersion !== version || !Number.isSafeInteger(sequence) || sequence < 1 ||
        !Number.isSafeInteger(moveRevision) || moveRevision < 0 ||
        !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > battlefield.coordinateLimit || Math.abs(y) > battlefield.coordinateLimit ||
        (phase !== "move" && phase !== "drop" && phase !== "cancel")) return;
      const token = getToken(tokenId);
      if (!token || token.moveRevision !== moveRevision || local.has(tokenId)) return;
      if (!battlefield.canTravel(token.center, { x, y }, area)) return;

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
      }

      let point = preview && (preview.key === key || !collision.enabled) ? preview.point : token.center;
      const target = samePoint(preview?.target, payload) ? preview.target : { x, y };
      if (preview?.key === key && !battlefield.canTravel(preview.target, target, area)) return;
      const retarget = preview?.target !== target || preview?.key !== key;
      let snapped = false;
      if (retarget && collision.enabled) {
        const tokenRadius = radius(token);
        if (!geometry.canTravel(point, target, collision.walls, tokenRadius)) {
          // A throttled preview can skip a corner. Only snap if the supplied route is reachable.
          if (!geometry.validPath(path, token.center, target, collision.walls, tokenRadius, battlefield.include(area, token.center)) ||
            path.slice(1).some((point, i) => !battlefield.canTravel(path[i], point, area))) return;
          point = target;
          snapped = true;
        }
      }
      if (preview && preview.key !== key) retire(preview.key);
      const record = { key, sequence, phase, point, target, expires: now + previewLifetime,
        from: retarget ? point : preview.from, start: retarget ? now : preview.start };
      remote.set(tokenId, record);
      if (!samePoint(point, target) && !frame) frame = requestAnimationFrame(animate);
      if (snapped || (phase === "drop" && samePoint(point, target))) paint(tokenId, point, phase === "move");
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
        area = version = send = collision = undefined;
      },
      setBoard(next, geometryVersion) {
        if (version !== geometryVersion || next !== area) reset();
        area = next;
        version = geometryVersion;
      },
      setCollision(next) {
        if (next === collision) return;
        reset();
        collision = next;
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
