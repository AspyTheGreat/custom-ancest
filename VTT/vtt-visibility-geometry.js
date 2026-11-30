(() => {
  "use strict";

  const tile = 8;
  const maxWalls = 128;
  const epsilon = 1e-6;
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

  function cross(ax, ay, bx, by) {
    return ax * by - ay * bx;
  }

  function segmentDistance(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / length)) : 0;
    return Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy);
  }

  function prepareWalls(barriers) {
    const walls = barriers.map(wall => ({
      ...wall,
      dx: wall.end.x - wall.start.x,
      dy: wall.end.y - wall.start.y,
      key: [wall.id, wall.start.x, wall.start.y, wall.end.x, wall.end.y].join(":"),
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

  function nearbyWalls(point, radius, walls) {
    return walls.filter(wall =>
      Math.min(wall.start.x, wall.end.x) <= point.x + radius &&
      Math.max(wall.start.x, wall.end.x) >= point.x - radius &&
      Math.min(wall.start.y, wall.end.y) <= point.y + radius &&
      Math.max(wall.start.y, wall.end.y) >= point.y - radius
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
    if (!(radius > 0) || nearby[0]?.distance <= epsilon) return null;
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
    nearbyWalls, visionRadius, lineOfSight, inSight,
  };
})();
