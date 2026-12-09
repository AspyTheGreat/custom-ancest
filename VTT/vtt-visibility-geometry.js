// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const tile = 8;
  const maxWalls = 128;
  const epsilon = 1e-6;
  const wallSideTolerance = 0.005;
  const angleOffset = 1e-6;
  const tau = 2 * Math.PI;
  const tileIndex = value => Math.ceil(value / tile - 0.5);

  function rectangle(a, b) {
    return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
  }

  function boardTiles(area) {
    return {
      left: Math.floor(area.left / tile),
      top: Math.floor(area.top / tile),
      right: Math.ceil(area.right / tile),
      bottom: Math.ceil(area.bottom / tile),
    };
  }

  function wholeFog(area) {
    const { left, top, right, bottom } = boardTiles(area);
    return [[top, bottom, [left, right]]];
  }

  function mergeSpans(spans) {
    const pairs = [];
    for (let i = 0; i < spans.length; i += 2) pairs.push([spans[i], spans[i + 1]]);
    pairs.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [start, end] of pairs) {
      const last = merged.length - 1;
      if (last >= 0 && start <= merged[last]) merged[last] = Math.max(end, merged[last]);
      else merged.push(start, end);
    }
    return merged;
  }

  function subtractSpans(spans, cut) {
    const result = [];
    let i = 0;
    for (let j = 0; j < spans.length; j += 2) {
      let start = spans[j];
      const end = spans[j + 1];
      while (i < cut.length && cut[i + 1] <= start) i += 2;
      while (i < cut.length && cut[i] < end) {
        if (cut[i] > start) result.push(start, cut[i]);
        start = Math.max(start, cut[i + 1]);
        if (start >= end) break;
        i += 2;
      }
      if (start < end) result.push(start, end);
    }
    return result;
  }

  function addBand(bands, start, end, spans) {
    if (!spans.length) return;
    const last = bands[bands.length - 1];
    if (last && last[1] === start && last[2].length === spans.length && spans.every((x, i) => x === last[2][i])) {
      last[1] = end;
    } else {
      bands.push([start, end, spans]);
    }
  }

  function paintBands(area, tool, points, brushSize) {
    const { left, top, right, bottom } = boardTiles(area);
    const rows = new Map();
    let samples = 0;

    function addSpan(row, x1, x2) {
      const start = Math.max(tileIndex(x1), left);
      const end = Math.min(tileIndex(x2), right);
      if (start >= end) return;
      if (++samples > 500000) throw new Error("This stroke covers too much detail. Use a shorter stroke or a larger shape.");
      if (rows.has(row)) rows.get(row).push(start, end);
      else rows.set(row, [start, end]);
    }

    function scanPolygon(vertices) {
      const ys = vertices.map(point => point.y);
      const first = Math.max(tileIndex(Math.min(...ys)), top);
      const last = Math.min(tileIndex(Math.max(...ys)), bottom);
      for (let row = first; row < last; row++) {
        const y = (row + 0.5) * tile;
        const hits = [];
        let a = vertices[vertices.length - 1];
        for (const b of vertices) {
          if ((a.y > y) !== (b.y > y)) hits.push(a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y));
          a = b;
        }
        hits.sort((a, b) => a - b);
        for (let i = 0; i + 1 < hits.length; i += 2) addSpan(row, hits[i], hits[i + 1]);
      }
    }

    if (tool === "brush") {
      const radius = brushSize / 2;
      let previous;
      for (const point of points) {
        const first = Math.max(tileIndex(point.y - radius), top);
        const last = Math.min(tileIndex(point.y + radius), bottom);
        for (let row = first; row < last; row++) {
          const dy = (row + 0.5) * tile - point.y;
          const dx = Math.sqrt(Math.max(0, radius * radius - dy * dy));
          addSpan(row, point.x - dx, point.x + dx);
        }
        if (previous) {
          const dx = point.x - previous.x;
          const dy = point.y - previous.y;
          const length = Math.hypot(dx, dy);
          if (length) {
            const ox = -dy * radius / length;
            const oy = dx * radius / length;
            scanPolygon([
              { x: previous.x + ox, y: previous.y + oy }, { x: point.x + ox, y: point.y + oy },
              { x: point.x - ox, y: point.y - oy }, { x: previous.x - ox, y: previous.y - oy },
            ]);
          }
        }
        previous = point;
      }
    } else {
      scanPolygon(tool === "rectangle" ? rectangle(points[0], points[1]) : points);
    }

    const bands = [];
    for (const row of [...rows.keys()].sort((a, b) => a - b)) {
      addBand(bands, row, row + 1, mergeSpans(rows.get(row)));
    }
    return bands;
  }

  function paintFog(current, area, tool, points, brushSize, reveal) {
    return mergeFog(current, paintBands(area, tool, points, brushSize), reveal);
  }

  function mergeFog(current, patch, reveal) {
    if (!patch.length) return current;
    const edges = new Set();
    for (const bands of [current, patch]) {
      for (const [start, end] of bands) {
        edges.add(start);
        edges.add(end);
      }
    }

    const result = [];
    const ys = [...edges].sort((a, b) => a - b);
    let a = 0;
    let b = 0;
    for (let i = 0; i < ys.length - 1; i++) {
      const y = ys[i];
      while (current[a]?.[1] <= y) a++;
      while (patch[b]?.[1] <= y) b++;
      const old = current[a]?.[0] <= y ? current[a][2] : [];
      const edit = patch[b]?.[0] <= y ? patch[b][2] : [];
      const spans = edit.length ? (reveal ? mergeSpans([...old, ...edit]) : subtractSpans(old, edit)) : old;
      addBand(result, y, ys[i + 1], spans);
    }
    const spans = result.reduce((count, band) => count + band[2].length / 2, 0);
    if (result.length > 8192 || spans > 12000 || JSON.stringify(result).length > 180000) {
      throw new Error("The fog mask has reached its detail limit. Simplify it with a larger brush or use Reveal all or Hide all.");
    }
    return result;
  }

  function isRevealed(bands, point) {
    const x = Math.floor(point.x / tile);
    const y = Math.floor(point.y / tile);
    let lo = 0;
    let hi = bands.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (bands[mid][1] > y) hi = mid;
      else lo = mid + 1;
    }
    const band = bands[lo];
    if (!band || y < band[0]) return false;
    const spans = band[2];
    lo = 0;
    hi = spans.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (spans[mid] > x) hi = mid;
      else lo = mid + 1;
    }
    return lo % 2 === 1;
  }

  function intersectFog(a, b) {
    const result = [];
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
      const [aTop, aBottom, aSpans] = a[i];
      const [bTop, bBottom, bSpans] = b[j];
      const top = Math.max(aTop, bTop);
      const bottom = Math.min(aBottom, bBottom);
      if (top < bottom) {
        const spans = [];
        let x = 0;
        let y = 0;
        while (x < aSpans.length && y < bSpans.length) {
          const left = Math.max(aSpans[x], bSpans[y]);
          const right = Math.min(aSpans[x + 1], bSpans[y + 1]);
          if (left < right) spans.push(left, right);
          const endA = aSpans[x + 1];
          const endB = bSpans[y + 1];
          if (endA <= endB) x += 2;
          if (endB <= endA) y += 2;
        }
        addBand(result, top, bottom, spans);
      }
      if (aBottom <= bBottom) i++;
      if (bBottom <= aBottom) j++;
    }
    return result;
  }

  function sightBands(sight, area) {
    if (!sight) return [];
    const left = tileIndex(area.left);
    const right = tileIndex(area.right);
    const top = tileIndex(area.top);
    const bottom = tileIndex(area.bottom);
    if (left >= right || top >= bottom) return [];
    if (sight.points) return intersectFog(paintBands(area, "polygon", sight.points, 0), [[top, bottom, [left, right]]]);
    const bands = [];
    const start = Math.max(top, tileIndex(sight.y - sight.radius));
    const end = Math.min(bottom, tileIndex(sight.y + sight.radius));
    for (let row = start; row < end; row++) {
      const dy = (row + 0.5) * tile - sight.y;
      const dx = Math.sqrt(Math.max(0, sight.radius ** 2 - dy ** 2));
      const x1 = Math.max(left, tileIndex(sight.x - dx));
      const x2 = Math.min(right, tileIndex(sight.x + dx));
      if (x1 < x2) addBand(bands, row, row + 1, [x1, x2]);
    }
    return bands;
  }

  function bandPath(bands, path) {
    for (const [top, bottom, spans] of bands) {
      for (let i = 0; i < spans.length; i += 2) {
        path.rect(spans[i] * tile, top * tile, (spans[i + 1] - spans[i]) * tile, (bottom - top) * tile);
      }
    }
    return path;
  }

  function cross(ax, ay, bx, by) {
    return ax * by - ay * bx;
  }

  function segmentDistanceSquared(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / length)) : 0;
    return (point.x - start.x - t * dx) ** 2 + (point.y - start.y - t * dy) ** 2;
  }

  function segmentDistance(point, start, end) {
    return Math.sqrt(segmentDistanceSquared(point, start, end));
  }

  const samePoint = (a, b) => a.x === b.x && a.y === b.y;
  const pointKey = point => point.x + "," + point.y;

  function wallPoint(point, area) {
    return {
      x: Math.round(Math.max(area.left, Math.min(area.right, point.x)) * 100) / 100,
      y: Math.round(Math.max(area.top, Math.min(area.bottom, point.y)) * 100) / 100,
    };
  }

  function simplifyPath(points, tolerance, anchors) {
    const keep = new Uint8Array(points.length);
    const spans = [];
    for (let i = 0; i < anchors.length; i++) {
      keep[anchors[i]] = 1;
      if (i) spans.push([anchors[i - 1], anchors[i]]);
    }
    const minimum = tolerance * tolerance;
    while (spans.length) {
      const [start, end] = spans.pop();
      let farthest = -1;
      let largest = minimum;
      for (let i = start + 1; i < end; i++) {
        const distance = segmentDistanceSquared(points[i], points[start], points[end]);
        if (distance > largest) {
          largest = distance;
          farthest = i;
        }
      }
      if (farthest >= 0) {
        keep[farthest] = 1;
        spans.push([start, farthest], [farthest, end]);
      }
    }
    return points.filter((_, i) => keep[i]);
  }

  function simplifyLoop(points, tolerance, lastAnchor) {
    const first = points[0];
    const ring = samePoint(first, points.at(-1)) ? points.slice(0, -1) : points;
    if (ring.length < 3) return [];

    let opposite = 1;
    let distance = 0;
    for (let i = 1; i < ring.length; i++) {
      const offset = (ring[i].x - first.x) ** 2 + (ring[i].y - first.y) ** 2;
      if (offset > distance) {
        opposite = i;
        distance = offset;
      }
    }
    const dx = ring[opposite].x - first.x;
    const dy = ring[opposite].y - first.y;
    let corner;
    let width = epsilon * Math.sqrt(distance);
    let last = 0;
    for (let i = 1; i < ring.length; i++) {
      const point = ring[i];
      const offset = Math.abs(cross(dx, dy, point.x - first.x, point.y - first.y));
      if (offset > width) {
        corner = i;
        width = offset;
      }
      if (samePoint(point, lastAnchor)) last = i;
    }
    if (corner === undefined) return [];
    // Keep a non-collinear triangle even for loops smaller than the tolerance.
    const anchors = [...new Set([0, opposite, corner, last, ring.length])].sort((a, b) => a - b);
    return simplifyPath([...ring, first], tolerance, anchors).slice(0, -1);
  }

  function smoothPath(points, strength, tolerance, area) {
    return points.map((point, i) => {
      if (i === 0 || i === points.length - 1) return point;
      const before = points[i - 1];
      const after = points[i + 1];
      const ax = point.x - before.x;
      const ay = point.y - before.y;
      const bx = after.x - point.x;
      const by = after.y - point.y;
      if (ax * bx + ay * by <= 0.5 * Math.hypot(ax, ay) * Math.hypot(bx, by)) return point;
      const dx = (bx - ax) / 2;
      const dy = (by - ay) / 2;
      const amount = Math.min(strength, tolerance / Math.hypot(dx, dy));
      return wallPoint({ x: point.x + dx * amount, y: point.y + dy * amount }, area);
    });
  }

  function curvePath(points, closed, tolerance, area) {
    const result = [points[0]];
    const limit = tolerance * tolerance;
    const at = i => closed ? points[(i + points.length) % points.length]
      : points[Math.max(0, Math.min(points.length - 1, i))];
    const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

    function handle(before, point, after, length, direction) {
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      const weight = direction * Math.min(1 / 6, length / (3 * Math.hypot(dx, dy)));
      return wallPoint({ x: point.x + dx * weight, y: point.y + dy * weight }, area);
    }

    function flatten(start, a, b, end, depth) {
      if (depth === 5 || Math.max(segmentDistanceSquared(a, start, end), segmentDistanceSquared(b, start, end)) <= limit) {
        result.push(end);
        return;
      }
      const left = midpoint(start, a);
      const middle = midpoint(a, b);
      const right = midpoint(b, end);
      const c = midpoint(left, middle);
      const d = midpoint(middle, right);
      const join = midpoint(c, d);
      flatten(start, left, c, join, depth + 1);
      flatten(join, d, right, end, depth + 1);
    }

    for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
      const a = at(i);
      const b = at(i + 1);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      // Catmull-Rom handles with a length cap for unevenly spaced anchors.
      flatten(a, handle(at(i - 1), a, b, length, 1), handle(a, b, at(i + 2), length, -1), b, 0);
    }
    return result.map(point => wallPoint(point, area));
  }

  function pathSegments(points, closed) {
    const segments = [];
    const seen = new Set();
    for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
      const start = points[i];
      const end = points[(i + 1) % points.length];
      if (samePoint(start, end)) continue;
      const a = pointKey(start);
      const b = pointKey(end);
      const key = a < b ? a + ":" + b : b + ":" + a;
      if (seen.has(key)) continue;
      seen.add(key);
      segments.push({ start, end });
    }
    return segments;
  }

  function organicSegments(points, area, { tolerance, closed, smoothing, curve }) {
    const vertices = points.filter((point, i) => i === 0 || !samePoint(point, points[i - 1]));
    const lastAnchor = vertices.at(-1);
    if (closed && vertices.length > 1 && samePoint(vertices[0], lastAnchor)) vertices.pop();
    if (vertices.length < (closed ? 3 : 2)) return [];
    const path = curve ? curvePath(vertices, closed, tolerance / 2, area)
      : smoothing ? smoothPath(vertices, smoothing, tolerance, area) : vertices;
    const simplifyTolerance = curve ? tolerance / 2 : tolerance;
    const simplified = closed ? simplifyLoop(path, simplifyTolerance, lastAnchor)
      : simplifyPath(path, simplifyTolerance, [0, path.length - 1]);
    return pathSegments(simplified, closed);
  }

  function connectedWalls(walls, id) {
    const byPoint = new Map();
    const first = walls.find(wall => wall.id === id);
    if (!first) return new Set();
    for (const wall of walls) {
      for (const point of [wall.start, wall.end]) {
        const key = pointKey(point);
        if (!byPoint.has(key)) byPoint.set(key, []);
        byPoint.get(key).push(wall);
      }
    }
    const connected = new Set([id]);
    const queue = [first];
    for (const wall of queue) {
      for (const point of [wall.start, wall.end]) {
        const key = pointKey(point);
        for (const neighbor of byPoint.get(key) ?? []) {
          if (connected.has(neighbor.id)) continue;
          connected.add(neighbor.id);
          queue.push(neighbor);
        }
        byPoint.delete(key);
      }
    }
    return connected;
  }

  function prepareWalls(barriers) {
    const walls = barriers.filter(wall => wall.enabled !== false).map(wall => ({
      ...wall,
      dx: wall.end.x - wall.start.x,
      dy: wall.end.y - wall.start.y,
      length: Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y),
      direction: wall.direction ?? "both",
      type: wall.type ?? "solid",
      key: [wall.id, wall.start.x, wall.start.y, wall.end.x, wall.end.y, wall.direction ?? "both", wall.type ?? "solid"].join(":"),
    }));
    const crossings = [];
    for (let i = 0; i < walls.length; i++) {
      const a = walls[i];
      for (let j = i + 1; j < walls.length; j++) {
        const b = walls[j];
        const det = cross(a.dx, a.dy, b.dx, b.dy);
        if (Math.abs(det) < epsilon) continue;
        const dx = b.start.x - a.start.x;
        const dy = b.start.y - a.start.y;
        const t = cross(dx, dy, b.dx, b.dy) / det;
        const u = cross(dx, dy, a.dx, a.dy) / det;
        if (t > 0 && t < 1 && u > 0 && u < 1) {
          crossings.push({ x: a.start.x + t * a.dx, y: a.start.y + t * a.dy, a: a.id, b: b.id });
        }
      }
    }
    return { walls, crossings };
  }

  function blocksFrom(point, wall) {
    if (wall.direction === "both") return true;
    // With Y increasing downwards, a positive cross product is to the right.
    const side = cross(wall.dx, wall.dy, point.x - wall.start.x, point.y - wall.start.y);
    const tolerance = wallSideTolerance * wall.length;
    return wall.direction === "left" ? side <= tolerance : side >= -tolerance;
  }

  function nearbyWalls(point, radius, walls) {
    return walls.filter(wall =>
      Math.min(wall.start.x, wall.end.x) <= point.x + radius &&
      Math.max(wall.start.x, wall.end.x) >= point.x - radius &&
      Math.min(wall.start.y, wall.end.y) <= point.y + radius &&
      Math.max(wall.start.y, wall.end.y) >= point.y - radius &&
      blocksFrom(point, wall)
    ).map(wall => ({ wall, distance: segmentDistance(point, wall.start, wall.end) }))
      .filter(({ distance }) => distance <= radius)
      .sort((a, b) => a.distance - b.distance);
  }

  function visionRadius(point, rangeFt, grid, area) {
    const farthest = Math.hypot(Math.max(point.x - area.left, area.right - point.x),
      Math.max(point.y - area.top, area.bottom - point.y));
    return Math.min(rangeFt / grid.feetPerCell * grid.size, farthest * 1.001);
  }

  function lineOfSight(point, radius, nearby, crossings) {
    if (!(radius > 0) || (nearby[0]?.distance <= wallSideTolerance && nearby.some(({ wall, distance }) =>
      distance <= (wall.direction === "both" ? epsilon : wallSideTolerance)))) return null;
    if (!nearby.length) return { ...point, radius, points: null };
    const local = nearby.map(({ wall, distance }) => ({
      id: wall.id, x: wall.start.x - point.x, y: wall.start.y - point.y,
      dx: wall.dx, dy: wall.dy, distance,
      numerator: cross(wall.start.x - point.x, wall.start.y - point.y, wall.dx, wall.dy),
    }));
    const ids = new Set(local.map(wall => wall.id));
    const angles = new Set();
    for (let i = 0; i < 128; i++) angles.add(i * tau / 128);
    function addAngle(angle) {
      angles.add((angle + tau) % tau);
    }

    // Clip the segment to the range circle so walls crossing the perimeter contribute angles.
    for (const wall of local) {
      const length = Math.hypot(wall.dx, wall.dy);
      const ux = wall.dx / length;
      const uy = wall.dy / length;
      const projection = -(wall.x * ux + wall.y * uy);
      const perpendicular = cross(wall.x, wall.y, ux, uy);
      const half = Math.sqrt(Math.max(0, radius * radius - perpendicular * perpendicular));
      for (const t of [Math.max(0, projection - half), Math.min(length, projection + half)]) {
        const x = wall.x + t * ux;
        const y = wall.y + t * uy;
        const angle = Math.atan2(y, x);
        // Keep the perturbation below the wall's angular thickness, even for tiny segments.
        const offset = Math.min(angleOffset, Math.max(1e-12, Math.abs(perpendicular) * length / (x * x + y * y) / 8));
        addAngle(angle - offset);
        addAngle(angle);
        addAngle(angle + offset);
      }
    }
    for (const crossing of crossings) {
      if (!ids.has(crossing.a) || !ids.has(crossing.b)) continue;
      const dx = crossing.x - point.x;
      const dy = crossing.y - point.y;
      if (dx * dx + dy * dy <= radius * radius) addAngle(Math.atan2(dy, dx));
    }

    const points = [];
    let previousWall;
    let alongWall = false;
    for (const angle of [...angles].sort((a, b) => a - b)) {
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      let distance = radius;
      let blocker;
      for (const wall of local) {
        if (wall.distance > distance + epsilon) break;
        const det = cross(x, y, wall.dx, wall.dy);
        if (Math.abs(det) < 1e-12) {
          if (Math.abs(cross(wall.x, wall.y, x, y)) <= epsilon) {
            const near = Math.min(wall.x * x + wall.y * y, (wall.x + wall.dx) * x + (wall.y + wall.dy) * y);
            if (near > 0 && near < distance) {
              distance = near;
              blocker = wall;
            }
          }
          continue;
        }
        const ray = wall.numerator / det;
        const segment = cross(wall.x, wall.y, x, y) / det;
        if (ray >= 0 && ray < distance && segment >= -1e-10 && segment <= 1 + 1e-10) {
          distance = ray;
          blocker = wall;
        }
      }
      const vertex = { x: point.x + x * distance, y: point.y + y * distance, angle };
      // Consecutive hits on one segment share a straight visibility edge.
      const sameWall = Boolean(blocker && blocker === previousWall);
      if (sameWall && alongWall) points[points.length - 1] = vertex;
      else points.push(vertex);
      previousWall = blocker;
      alongWall = sameWall;
    }
    return { ...point, radius, points };
  }

  function inSight(vision, point) {
    const dx = point.x - vision.x;
    const dy = point.y - vision.y;
    if (dx * dx + dy * dy >= vision.radius * vision.radius) return false;
    if (!vision.points) return true;
    const { points } = vision;
    const angle = (Math.atan2(dy, dx) + tau) % tau;
    let lo = 0;
    let hi = points.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (points[mid].angle > angle) hi = mid;
      else lo = mid + 1;
    }
    const a = points[lo - 1] ?? points[points.length - 1];
    const b = points[lo] ?? points[0];
    return cross(b.x - a.x, b.y - a.y, point.x - a.x, point.y - a.y) >= 0;
  }

  window.VttVisibilityGeometry = {
    tile, maxWalls, rectangle, wholeFog, mergeFog, paintFog, isRevealed, segmentDistance, prepareWalls,
    nearbyWalls, visionRadius, lineOfSight, inSight, samePoint, wallPoint, pathSegments, organicSegments, connectedWalls,
    intersectFog, sightBands, bandPath,
  };
})();
