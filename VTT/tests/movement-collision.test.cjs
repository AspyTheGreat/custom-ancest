// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../vtt-movement-collision.js'), 'utf8'), { window });
const collision = window.VttMovementCollision;
const point = (x, y) => ({ x, y });
const wall = (start, end, options) => ({ start, end, ...options });
const area = { left: -1000, right: 1000, top: -1000, bottom: 1000 };
const vertical = wall(point(0, -100), point(0, 100));
const radius = 10;

test('legacy and directional solids block fast sweeps in both directions', () => {
  const walls = collision.prepare([vertical, wall(point(100, -100), point(200, 100), { direction: 'left' })]);
  assert.equal(collision.canTravel(point(-900, 0), point(900, 0), walls, radius), false);
  assert.equal(collision.canTravel(point(900, 0), point(-900, 0), walls, radius), false);
  assert.equal(collision.canTravel(point(400, 10), point(50, 10), walls, radius), false);
  const resolved = collision.slide(point(-900, 0), point(900, 0), walls, radius, area).at(-1);
  assert.ok(Math.abs(resolved.x + radius) < 0.001);
});

test('disabled, concealment, and terrain-only segments leave movement open', () => {
  const walls = collision.prepare([
    { ...vertical, enabled: false }, { ...vertical, type: 'concealment' },
    { ...vertical, type: 'concealment', direction: 'left' }, { ...vertical, type: 'terrain' },
  ]);
  assert.equal(walls.length, 0);
});

test('slides beside walls and stops safely in a connected corner', () => {
  const walls = collision.prepare([vertical, wall(point(-100, 20), point(0, 20))]);
  const start = point(-50, -50);
  const points = collision.slide(start, point(80, 80), walls, radius, area);
  assert.ok(points.length > 1);
  assert.ok(Math.abs(points.at(-1).x + radius) < 0.001);
  assert.ok(Math.abs(points.at(-1).y - 10) < 0.001);
  assert.ok(collision.validPath([start, ...points], start, points.at(-1), walls, radius, area));
});

test('endpoint disks leave openings whose usable width depends on logical token size', () => {
  const walls = collision.prepare([wall(point(0, -80), point(0, -12)), wall(point(0, 12), point(0, 80))]);
  const start = point(-50, 0);
  const end = point(50, 0);
  assert.ok(collision.canTravel(start, end, walls, collision.radius(50, 50)));
  assert.equal(collision.canTravel(start, end, walls, collision.radius(50, 100)), false);
  assert.equal(collision.canTravel(point(-50, 16), point(50, 16), walls, radius), false);
});

test('a valid route around an endpoint survives simplification', () => {
  const walls = collision.prepare([vertical]);
  const start = point(-50, 0);
  const end = point(50, 0);
  const path = [start];
  for (const next of [point(-30, 120), point(30, 120), end]) {
    assert.ok(collision.canTravel(path.at(-1), next, walls, radius));
    assert.ok(collision.append(path, next, walls, radius));
  }
  assert.equal(collision.canTravel(start, end, walls, radius), false);
  assert.ok(collision.validPath(path, start, end, walls, radius, area));
  assert.equal(collision.validPath(path, point(-51, 0), end, walls, radius, area), false);
  assert.equal(collision.validPath([start, point(-50, 1001), end], start, end, walls, radius, area), false);
  assert.equal(collision.validPath(Array(129).fill(start), start, start, walls, radius, area), false);
});

test('overlap recovery improves distance without passing through the wall', () => {
  const walls = collision.prepare([vertical]);
  const start = point(-2, 0);
  assert.ok(collision.overlaps(start, walls, radius));
  assert.ok(collision.canTravel(start, point(-3, 20), walls, radius));
  assert.ok(collision.canTravel(start, point(-20, 0), walls, radius));
  assert.equal(collision.canTravel(start, point(20, 0), walls, radius), false);
  assert.equal(collision.canTravel(start, point(-1, 20), walls, radius), false);
  assert.ok(collision.canTravel(point(0, 0), point(20, 0), walls, radius));
});
