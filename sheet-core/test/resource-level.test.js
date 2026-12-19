// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeMaxByLevel,
  maxFromLevelTable,
  classLevelForResource,
  characterLevelForResource,
  resourceMaxForCharacter,
} from '../src/index.js';

test('normalizeMaxByLevel accepts object and pair/row arrays and sorts them', () => {
  assert.deepEqual(normalizeMaxByLevel({ 5: 3, 1: 2 }), [
    { level: 1, max: 2 },
    { level: 5, max: 3 },
  ]);
  assert.deepEqual(normalizeMaxByLevel([[5, 3], [1, 2]]), [
    { level: 1, max: 2 },
    { level: 5, max: 3 },
  ]);
  assert.deepEqual(normalizeMaxByLevel([{ level: 5, max: 3 }, { level: 1, max: 2 }]), [
    { level: 1, max: 2 },
    { level: 5, max: 3 },
  ]);
  assert.deepEqual(normalizeMaxByLevel([[5, 3], [1, 2], [5, 4]]), [
    { level: 1, max: 2 },
    { level: 5, max: 4 },
  ]);
});

test('normalizeMaxByLevel rejects missing, malformed, or out-of-range entries', () => {
  assert.equal(normalizeMaxByLevel(null), null);
  assert.equal(normalizeMaxByLevel({}), null);
  assert.equal(normalizeMaxByLevel([]), null);
  assert.equal(normalizeMaxByLevel(true), null);
  assert.equal(normalizeMaxByLevel([{ level: 0, max: 2 }]), null);
  assert.equal(normalizeMaxByLevel([{ level: 21, max: 2 }]), null);
  assert.equal(normalizeMaxByLevel([{ level: 1.5, max: 2 }]), null);
  assert.equal(normalizeMaxByLevel([{ level: 1, max: -1 }]), null);
  assert.deepEqual(normalizeMaxByLevel([{ level: 1, max: '2' }]), [{ level: 1, max: 2 }]);
  assert.equal(normalizeMaxByLevel([{ level: 1, max: 'two' }]), null);
  assert.equal(normalizeMaxByLevel([{ level: 'x', max: 2 }]), null);
  assert.equal(normalizeMaxByLevel([['x', 2]]), null);
});

test('maxFromLevelTable applies the highest threshold at or below the level', () => {
  const table = [{ level: 2, max: 1 }, { level: 6, max: 2 }, { level: 18, max: 3 }];
  assert.equal(maxFromLevelTable(table, 1), 1);
  assert.equal(maxFromLevelTable(table, 2), 1);
  assert.equal(maxFromLevelTable(table, 5), 1);
  assert.equal(maxFromLevelTable(table, 6), 2);
  assert.equal(maxFromLevelTable(table, 18), 3);
  assert.equal(maxFromLevelTable(table, 30), 3);
  assert.equal(maxFromLevelTable({ 2: 1, 6: 2, 18: 3 }, 18), 3);
  assert.equal(maxFromLevelTable([], 5), null);
  assert.equal(maxFromLevelTable(null, 5), null);
});

test('classLevelForResource resolves the owning class by name and source or falls back to feature level', () => {
  const character = {
    classes: [
      { ref: { type: 'class', name: 'Fighter', source: 'XPHB' }, level: 4 },
      { ref: { type: 'class', name: 'Cleric', source: 'PHB' }, level: 6 },
      { ref: { type: 'class', name: 'Cleric', source: 'XPHB' }, level: 2 },
    ],
  };
  assert.equal(classLevelForResource(character, { className: 'Cleric', classSource: 'PHB' }), 6);
  assert.equal(classLevelForResource(character, { className: 'cleric', classSource: 'xphb' }), 2);
  assert.equal(classLevelForResource(character, { className: 'Cleric' }), 6);
  assert.equal(classLevelForResource(character, { className: 'Cleric', fallbackLevel: 3 }), 6);
  assert.equal(classLevelForResource(character, { className: 'Bard', fallbackLevel: 3 }), 3);
  assert.equal(classLevelForResource(character, { className: 'Bard' }), null);
  assert.equal(classLevelForResource({}, { fallbackLevel: 9 }), 9);
  assert.equal(classLevelForResource({}, { fallbackLevel: 'x' }), null);
});

test('characterLevelForResource sums class levels with a level-1 fallback', () => {
  assert.equal(characterLevelForResource({
    classes: [
      { ref: { type: 'class', name: 'Fighter', source: 'PHB' }, level: 3 },
      { ref: { type: 'class', name: 'Cleric', source: 'PHB' }, level: 2 },
    ],
  }), 5);
  assert.equal(characterLevelForResource({ classes: [] }), 1);
});

test('resourceMaxForCharacter resolves manual, proficiency, class-level, and character-level maxima', () => {
  const character = {
    classes: [
      { ref: { type: 'class', name: 'Barbarian', source: 'PHB' }, level: 6 },
      { ref: { type: 'class', name: 'Cleric', source: 'PHB' }, level: 2 },
    ],
  };
  const table = [{ level: 1, max: 2 }, { level: 3, max: 3 }, { level: 6, max: 4 }];
  assert.equal(resourceMaxForCharacter(character, { max: 5 }, 3), 5);
  assert.equal(resourceMaxForCharacter(character, { max: 99, maxSource: 'proficiencyBonus' }, 3), 3);
  assert.equal(resourceMaxForCharacter(character, { max: 99, maxSource: 'proficiencyBonus' }, NaN), 99);
  assert.equal(resourceMaxForCharacter(character, {
    maxSource: 'classLevel', maxByLevel: table, className: 'Barbarian', classSource: 'PHB',
  }, 3), 4);
  assert.equal(resourceMaxForCharacter(character, {
    maxSource: 'classLevel', maxByLevel: table, className: 'Missing', fallbackLevel: 3,
  }, 3), 3);
  assert.equal(resourceMaxForCharacter(character, { maxSource: 'classLevel', className: 'Barbarian' }, 3), 6);
  assert.equal(resourceMaxForCharacter(character, {
    maxSource: 'characterLevel', maxByLevel: table,
  }, 3), 4);
  assert.equal(resourceMaxForCharacter(character, { maxSource: 'characterLevel' }, 3), 8);
  assert.equal(resourceMaxForCharacter(character, { maxSource: 'classLevel', maxByLevel: [] }, 3), null);
});
