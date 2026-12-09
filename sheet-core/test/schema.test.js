// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCharacter, migrate, validate, abilityMod, ABILITIES, SCHEMA_VERSION } from '../src/index.js';

test('createCharacter has schemaVersion, id, 2024 defaults, N1HB baseline', () => {
  const c = createCharacter();
  assert.equal(c.schemaVersion, SCHEMA_VERSION);
  assert.ok(c.id);
  assert.equal(c.ruleset, '2024');
  assert.equal(c.editionBaseline, 'N1HB');
  assert.deepEqual(Object.keys(c.abilities.scores).sort(), [...ABILITIES].sort());
  assert.ok(c.contentSources.includes('XPHB'));
  assert.ok(c.contentSources.includes('N1HB'));
  assert.deepEqual(c.movement, { speed: null, climb: null, swim: null, fly: null, burrow: null, doubleSpeed: false, bonusSpeed: 0 });
  assert.deepEqual(c.attacks, []);
});

test('no presentation fields in character data', () => {
  const c = createCharacter();
  const json = JSON.stringify(c);
  assert.ok(!/className.*react|style|css|render|dom/i.test(json));
});

test('abilityMod floor((n-10)/2)', () => {
  assert.equal(abilityMod(10), 0);
  assert.equal(abilityMod(11), 0);
  assert.equal(abilityMod(12), 1);
  assert.equal(abilityMod(8), -1);
  assert.equal(abilityMod(1), -5);
  assert.equal(abilityMod(30), 10);
});

test('migrate backfills containers and preserves user data', () => {
  const partial = { id: 'x', name: 'Rogue', classes: [{ level: 3 }], abilities: { scores: { str: 14 } }, movement: { speed: 30 }, unknownFutureField: 42 };
  const c = migrate(partial);
  assert.equal(c.id, 'x');
  assert.equal(c.name, 'Rogue');
  assert.equal(c.abilities.scores.str, 14);
  assert.equal(c.abilities.scores.dex, 10);
  assert.equal(c.classes.length, 1);
  assert.deepEqual(c.movement, { speed: 30, climb: null, swim: null, fly: null, burrow: null, doubleSpeed: false, bonusSpeed: 0 });
  assert.equal(c.schemaVersion, SCHEMA_VERSION);
  assert.equal(c.unknownFutureField, 42); // non-destructive
  assert.deepEqual(c.attacks, []); // backfilled
  assert.equal(c.settings.coreDie, '1d20');
  assert.equal(c.settings.rollQuery, 'normal');
  assert.equal(c.settings.hitDice.trackPerClass, true);
});

test('migrate preserves player-defined attacks', () => {
  const attacks = [{ name: 'Longsword', bonus: 5, damage: '1d8 + 3 slashing', notes: '' }];
  const c = migrate({ id: 'x', classes: [{ level: 1 }], attacks });
  assert.deepEqual(c.attacks, attacks);
});

test('validate flags out-of-range abilities without throwing', () => {
  const c = createCharacter();
  c.abilities.scores.str = 99;
  const issues = validate(c);
  assert.ok(issues.some((i) => i.code === 'ability-range'));
});
