// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const coordinateLimit = 128000;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function axis(length, size, offset, start) {
    const origin = ((offset % size) + size) % size - start;
    return { length, size, origin, first: Math.floor(-origin / size), last: Math.ceil((length - origin) / size) - 1 };
  }

  function axes(area, grid) {
    return [axis(area.width, grid.size, grid.x, area.left), axis(area.height, grid.size, grid.y, area.top)];
  }

  function cellAt(point, line) {
    return clamp(Math.floor((point - line.origin) / line.size), line.first, line.last);
  }

  function cellBounds(index, line, mapStart) {
    const start = line.origin + index * line.size;
    if (index >= line.first && index <= line.last) return [Math.max(start, 0), Math.min(start + line.size, line.length)];
    return [Math.max(start, -coordinateLimit - mapStart), Math.min(start + line.size, coordinateLimit - mapStart)];
  }

  function nearestMapCellCenter(point, line) {
    const index = cellAt(point, line);
    let nearest;
    for (let cell = Math.max(index - 1, line.first); cell <= Math.min(index + 1, line.last); cell++) {
      const [left, right] = cellBounds(cell, line, 0);
      const center = (left + right) / 2;
      if (nearest === undefined || Math.abs(point - center) < Math.abs(point - nearest)) nearest = center;
    }
    return nearest;
  }

  function bounds(left, top, right, bottom) {
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function extend(area, [columns, rows], cells) {
    if (!cells) return area;
    return bounds(
      Math.max(-coordinateLimit, area.left + columns.origin + (columns.first - cells) * columns.size),
      Math.max(-coordinateLimit, area.top + rows.origin + (rows.first - cells) * rows.size),
      Math.min(coordinateLimit, area.left + columns.origin + (columns.last + cells + 1) * columns.size),
      Math.min(coordinateLimit, area.top + rows.origin + (rows.last + cells + 1) * rows.size),
    );
  }

  // A stranded token can reduce either outside coordinate without increasing the other.
  function include(area, point) {
    if (!point || contains(area, point)) return area;
    return bounds(Math.min(area.left, point.x), Math.min(area.top, point.y),
      Math.max(area.right, point.x), Math.max(area.bottom, point.y));
  }

  function contains(area, point) {
    return point.x >= area.left && point.x <= area.right && point.y >= area.top && point.y <= area.bottom;
  }

  function canTravel(from, to, area) {
    return to.x >= Math.min(area.left, from.x) && to.x <= Math.max(area.right, from.x) &&
      to.y >= Math.min(area.top, from.y) && to.y <= Math.max(area.bottom, from.y);
  }

  function displacement(point, area, [columns, rows]) {
    const col = Math.floor((point.x - area.left - columns.origin) / columns.size);
    const row = Math.floor((point.y - area.top - rows.origin) / rows.size);
    const x = point.x < area.left ? -Math.max(1, columns.first - col) : point.x > area.right ? Math.max(1, col - columns.last) : 0;
    const y = point.y < area.top ? -Math.max(1, rows.first - row) : point.y > area.bottom ? Math.max(1, row - rows.last) : 0;
    return { x, y, col, row };
  }

  window.VttBattlefieldGrid = { coordinateLimit, axes, cellAt, cellBounds, nearestMapCellCenter, extend, include, contains, canTravel, displacement };
})();
