// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const tolerance = 0.00001;
  const maxPoints = 128;
  const maxSlides = 4;
  const samePoint = (a, b) => a.x === b.x && a.y === b.y;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const inside = (point, area) => Number.isFinite(point?.x) && Number.isFinite(point?.y) &&
    point.x >= area.left && point.x <= area.right && point.y >= area.top && point.y <= area.bottom;

  // Use the uncapped logical diameter of a full grid cell, even at clipped cells.
  const radius = (gridSize, size = 100) => gridSize * 0.78 * size / 200;

  function prepare(barriers) {
    return barriers.filter(wall => wall.enabled !== false && (wall.type ?? "solid") === "solid")
      .map(({ start, end }) => {
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const length = Math.hypot(dx, dy);
        return {
          start, dx, dy, length,
          left: Math.min(start.x, end.x), right: Math.max(start.x, end.x),
          top: Math.min(start.y, end.y), bottom: Math.max(start.y, end.y),
        };
      }).filter(wall => wall.length > 0);
  }

  function firstContact(from, to, walls, radius) {
    if (samePoint(from, to)) return null;
    const r = radius - tolerance;
    const rSquared = r * r;
    const left = Math.min(from.x, to.x) - radius;
    const right = Math.max(from.x, to.x) + radius;
    const top = Math.min(from.y, to.y) - radius;
    const bottom = Math.max(from.y, to.y) + radius;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const speed = Math.hypot(dx, dy);
    let hit = null;
    for (const wall of walls) {
      if (left > wall.right || right < wall.left || top > wall.bottom || bottom < wall.top) continue;
      const px = from.x - wall.start.x;
      const py = from.y - wall.start.y;
      const x = (wall.dx * px + wall.dy * py) / wall.length;
      const y = (wall.dx * py - wall.dy * px) / wall.length;
      const vx = (wall.dx * dx + wall.dy * dy) / wall.length;
      const vy = (wall.dx * dy - wall.dy * dx) / wall.length;
      const offset = x - clamp(x, 0, wall.length);
      const startSquared = offset * offset + y * y;

      function contact(time, nx, ny) {
        if (time < 0 || time >= (hit?.time ?? 1)) return;
        hit = { time, nx: (wall.dx * nx - wall.dy * ny) / wall.length,
          ny: (wall.dy * nx + wall.dx * ny) / wall.length };
      }

      if (startSquared < rSquared) {
        // Squared distance to a segment is convex. An outward derivative and an
        // improved endpoint permit recovery without dipping deeper or changing sides.
        const endOffset = x + vx - clamp(x + vx, 0, wall.length);
        const endY = y + vy;
        if (offset * vx + y * vy >= -1e-9 * speed &&
          endOffset * endOffset + endY * endY > startSquared + 1e-12) continue;
        const distance = Math.sqrt(startSquared);
        contact(0, distance ? offset / distance : 0, distance ? y / distance : 0);
      } else {
        // The swept circle enters either the wall's side strip or an endpoint disk.
        if (vy !== 0) {
          const side = vy < 0 ? 1 : -1;
          const t = (side * r - y) / vy;
          const along = x + vx * t;
          if (along >= 0 && along <= wall.length) contact(t, 0, side);
        }
        for (const end of [0, wall.length]) {
          const along = -((x - end) * vx + y * vy) / speed;
          const across = ((x - end) * vy - y * vx) / speed;
          const depth = rSquared - across * across;
          if (depth <= 0) continue;
          const t = (along - Math.sqrt(depth)) / speed;
          contact(t, (x - end + vx * t) / r, (y + vy * t) / r);
        }
      }
      if (hit?.time === 0) break;
    }
    return hit;
  }

  function canTravel(from, to, walls, radius) {
    return !firstContact(from, to, walls, radius);
  }

  function overlaps(point, walls, radius) {
    return walls.some(wall => {
      const x = point.x - wall.start.x;
      const y = point.y - wall.start.y;
      const along = (x * wall.dx + y * wall.dy) / wall.length;
      const across = (y * wall.dx - x * wall.dy) / wall.length;
      return Math.hypot(along - clamp(along, 0, wall.length), across) < radius - tolerance;
    });
  }

  function slide(from, target, walls, radius, area) {
    const points = [];
    for (let i = 0; i < maxSlides && !samePoint(from, target); i++) {
      const hit = firstContact(from, target, walls, radius);
      if (!hit) {
        points.push(target);
        break;
      }
      const dx = target.x - from.x;
      const dy = target.y - from.y;
      const t = Math.max(0, hit.time - tolerance / Math.hypot(dx, dy));
      if (t > 0) {
        const point = { x: from.x + dx * t, y: from.y + dy * t };
        // A shorter move can lose the outward component needed to escape another wall.
        if (!canTravel(from, point, walls, radius)) break;
        points.push(point);
        from = point;
      }
      const inward = (1 - t) * (dx * hit.nx + dy * hit.ny);
      if (inward >= -tolerance) break;
      target = {
        x: clamp(target.x - inward * hit.nx, area.left, area.right),
        y: clamp(target.y - inward * hit.ny, area.top, area.bottom),
      };
    }
    return points;
  }

  function append(path, point, walls, radius) {
    if (samePoint(path.at(-1), point)) return true;
    if (path.length > 1 && canTravel(path.at(-2), point, walls, radius)) {
      path.pop();
      if (samePoint(path.at(-1), point)) return true;
    }
    if (path.length === maxPoints) return false;
    path.push(point);
    return true;
  }

  function validPath(path, from, to, walls, radius, area) {
    return Array.isArray(path) && path.length >= 2 && path.length <= maxPoints &&
      inside(path[0], area) && samePoint(path[0], from) &&
      path.slice(1).every((point, i) => inside(point, area) && canTravel(path[i], point, walls, radius)) &&
      samePoint(path.at(-1), to);
  }

  window.VttMovementCollision = { radius, prepare, canTravel, overlaps, slide, append, validPath };
})();
