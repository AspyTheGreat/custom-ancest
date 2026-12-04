// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCharacter, derive, proficiencyBonus, FULL_CASTER_SLOTS } from '../src/index.js';

const n1Fighter = { name: 'Fighter', source: 'N1HB', hd: { number: 1, faces: 10 }, proficiency: ['str', 'con'], spellcastingAbility: null, startingProficiencies: { skills: [{ choose: { from: ['athletics'], count: 1 } }] } };

function level3Fighter() {
  const c = createCharacter();
  c.name = 'Test';
  c.classes = [{ ref: { type: 'class', name: 'Fighter', source: 'N1HB' }, level: 3, appended: [] }];
  c.abilities.scores = { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 };
  return c;
}

test('proficiency bonus by level', () => {
  assert.equal(proficiencyBonus({ classes: [{ level: 1 }] }), 2);
  assert.equal(proficiencyBonus({ classes: [{ level: 4 }] }), 2);
  assert.equal(proficiencyBonus({ classes: [{ level: 5 }] }), 3);
  assert.equal(proficiencyBonus({ classes: [{ level: 17 }] }), 6);
});

test('ability mods + saving throws from class proficiency', () => {
  const c = level3Fighter();
  const d = derive(c, { classes: [{ ref: c.classes[0].ref, entity: n1Fighter, level: 3 }] });
  assert.equal(d.mods.str, 3);
  assert.equal(d.mods.con, 2);
  assert.equal(d.savingThrows.str.proficient, true);
  assert.equal(d.savingThrows.str.mod, 3 + d.proficiencyBonus);
  assert.equal(d.savingThrows.dex.proficient, false);
  assert.equal(d.savingThrows.dex.mod, d.mods.dex);
});

test('skills reflect proficiency + expertise', () => {
  const c = level3Fighter();
  c.proficiencies.skills = ['Athletics'];
  c.proficiencies.expertise = ['Athletics'];
  const d = derive(c, { classes: [] });
  const ath = d.skills.find((s) => s.id === 'athletics');
  assert.equal(ath.proficient, true);
  assert.equal(ath.expertise, true);
  assert.equal(ath.mod, d.mods.str + 2 * d.proficiencyBonus);
  assert.equal(d.passivePerception, 10 + d.skills.find((s) => s.id === 'perception').mod);
});

test('AC unarmored 10+dex; derivedOverrides win and are flagged', () => {
  const c = level3Fighter();
  let d = derive(c, {});
  assert.equal(d.ac.value, 10 + d.mods.dex);
  c.derivedOverrides = { ac: 18 };
  d = derive(c, {});
  assert.equal(d.ac.value, 18);
  assert.ok(d.allFlags.some((f) => f.id === 'override:ac'));
});

test('HP derived from hit dice + CON; maxOverride wins', () => {
  const c = level3Fighter();
  const d = derive(c, { classes: [{ entity: n1Fighter, level: 3, ref: c.classes[0].ref }] });
  // Fighter d10, con +2, level3: L1 10+2 + 2*(5+2)=28
  assert.equal(d.hp.max, 28);
  c.hp.maxOverride = 50;
  assert.equal(derive(c, { classes: [{ entity: n1Fighter, level: 3 }] }).hp.max, 50);
});

test('unresolved class is flagged, never blocks', () => {
  const c = level3Fighter();
  const d = derive(c, { classes: [{ ref: c.classes[0].ref, level: 3 }] }); // no entity
  assert.ok(d.flags.some((f) => f.id === 'unresolved-class'));
  assert.ok(d.hp.max === null || typeof d.hp.max === 'number'); // never throws / blocks
});

test('warningOverrides can ignore a flag id', () => {
  const c = level3Fighter();
  c.warningOverrides = [{ flagId: 'override:ac', ignored: true }];
  c.derivedOverrides = { ac: 18 };
  const d = derive(c, {});
  assert.ok(!d.flags.some((f) => f.id === 'override:ac'));
  assert.ok(d.allFlags.some((f) => f.id === 'override:ac')); // still recorded in allFlags
});

test('full caster slot table level 5', () => {
  assert.deepEqual(FULL_CASTER_SLOTS[5], [4, 3, 2]);
});
