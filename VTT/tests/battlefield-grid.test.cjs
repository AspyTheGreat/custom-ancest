// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const window = {};
for (const file of ["vtt-battlefield-grid.js", "vtt-camera.js"]) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), { window });
}

const grid = window.VttBattlefieldGrid;
const map = { left: -25, top: -30, right: 325, bottom: 300, width: 350, height: 330 };
const point = (x, y) => ({ x, y });
const calibration = { size: 50, x: -10, y: 10 };
const lines = grid.axes(map, calibration);

test("extended cells use the global lattice and physical cells keep partial edges", () => {
  const [columns] = lines;
  assert.equal(columns.first, -2);
  assert.equal(columns.last, 5);
  assert.deepEqual([...grid.cellBounds(-2, columns, map.left)], [0, 15]);
  assert.deepEqual([...grid.cellBounds(-3, columns, map.left)], [-85, -35]);
  const bounds = grid.extend(map, lines, 3);
  assert.deepEqual([bounds.left, bounds.top, bounds.right, bounds.bottom], [-210, -190, 490, 460]);
  assert.equal(grid.extend(map, lines, 0), map);
});

test("maximum extension is clipped to server coordinate limits", () => {
  const large = { size: 16000, x: -17, y: 13 };
  const bounds = grid.extend(map, grid.axes(map, large), 500);
  assert.deepEqual([bounds.left, bounds.top, bounds.right, bounds.bottom], [-128000, -128000, 128000, 128000]);
});

test("recovery permits progress toward either axis without allowing a retreat", () => {
  const start = point(-60, 360);
  assert.ok(grid.canTravel(start, point(-60, 330), map));
  assert.ok(grid.canTravel(start, point(0, 350), map));
  assert.equal(grid.canTravel(start, point(-65, 340), map), false);
  assert.equal(grid.canTravel(point(-45, 340), point(-50, 330), map), false);
  assert.equal(grid.canTravel(point(0, 0), point(-30, 0), map), false);
});

test("diagonal markers retain separate cell offsets and global indices", () => {
  const offset = grid.displacement(point(-85, 435), map, lines);
  assert.deepEqual([offset.x, offset.y, offset.col, offset.row], [-1, 3, -3, 8]);
});

test("tooltip distance accounts for the actual center of a clipped map cell", () => {
  const [columns] = lines;
  assert.equal(grid.nearestMapCellCenter(17, columns), 7.5);
  assert.equal(grid.nearestMapCellCenter(37, columns), 40);
});

test("distant navigation bounds do not determine the projected map scale", () => {
  const { projection, worldToViewport, viewportToWorld } = window.VttCamera;
  const near = grid.extend(map, lines, 3);
  const far = grid.extend(map, lines, 500);
  const center = point(460, 435);
  const nearView = projection(map, 1000, 800, 500, center, near);
  const farView = projection(map, 1000, 800, 500, center, far);
  assert.equal(nearView.scale, farView.scale);
  const actual = viewportToWorld(farView, worldToViewport(farView, center));
  assert.ok(Math.hypot(actual.x - center.x, actual.y - center.y) < 0.00001);
  assert.equal(projection(map, 1000, 800, 0).fit, Math.min(1000 / map.width, 800 / map.height));
});
