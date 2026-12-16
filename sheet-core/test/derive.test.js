// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCharacter, derive, proficiencyBonus, FULL_CASTER_SLOTS, numericModifierTotal, diceModifierExpressions, allModifierExpressions, appendFormulaExpression } from '../src/index.js';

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

test('Jack of All Trades and a skill bonus affect only the intended modifiers', () => {
  const c = level3Fighter();
  c.proficiencies.skills = ['Athletics'];
  c.proficiencies.expertise = ['Athletics'];
  c.proficiencies.jackOfAllTrades = true;
  c.proficiencies.skillBonus = 1;
  const d = derive(c);
  const acrobatics = d.skills.find((s) => s.id === 'acrobatics');
  const athletics = d.skills.find((s) => s.id === 'athletics');
  assert.equal(acrobatics.mod, d.mods.dex + Math.floor(d.proficiencyBonus / 2) + 1);
  assert.equal(athletics.mod, d.mods.str + 2 * d.proficiencyBonus + 1);
});

test('saving throw expertise adds double proficiency bonus', () => {
  const c = level3Fighter();
  c.proficiencies.saveExpertise = ['dex'];
  const d = derive(c);
  assert.equal(d.savingThrows.dex.proficient, true);
  assert.equal(d.savingThrows.dex.expertise, true);
  assert.equal(d.savingThrows.dex.mod, d.mods.dex + 2 * d.proficiencyBonus);
});

test('saving throw bonus modifier applies to all saves', () => {
  const c = level3Fighter();
  c.proficiencies.saves = ['str'];
  c.proficiencies.saveBonus = 2;
  const d = derive(c);
  assert.equal(d.savingThrows.str.mod, d.mods.str + d.proficiencyBonus + 2);
  assert.equal(d.savingThrows.dex.mod, d.mods.dex + 2);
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
  c.hp.bonusMax = 10;
  const withBonus = derive(c, { classes: [{ entity: n1Fighter, level: 3 }] }).hp;
  assert.equal(withBonus.maxBase, 50);
  assert.equal(withBonus.max, 60);
});

test('class hit dice can override compendium hit dice', () => {
  const c = level3Fighter();
  c.hp.maxOverride = null;
  c.classes[0].hitDiceFaces = 12;
  const d = derive(c);
  // d12, con +2, level3: L1 12+2 + 2*(7+2)=32
  assert.equal(d.hp.max, 32);
});

test('sheet settings apply global modifiers and custom proficiency bonus', () => {
  const c = createCharacter({
    classes: [{ level: 5 }],
    settings: {
      proficiencyBonus: 4,
      abilityModifiers: { str: 1 },
      globalModifiers: { savingThrow: 2, skill: 3, armorClass: 1, magicAttack: 1, spellSaveDc: 2 },
      initiative: { modifier: 2 },
    },
    proficiencies: { saves: ['str'], skills: ['Athletics'] },
    spells: { spellcastingAbility: 'str' },
  });
  const d = derive(c);
  assert.equal(d.proficiencyBonus, 4);
  assert.equal(d.mods.str, 1);
  assert.equal(d.savingThrows.str.mod, 7);
  assert.equal(d.skills.find((skill) => skill.id === 'athletics').mod, 8);
  assert.equal(d.ac.value, 11);
  assert.equal(d.initiative, 2);
  assert.equal(d.spellcasting.spellSaveDC, 15);
  assert.equal(d.spellcasting.spellAttackBonus, 6);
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

test('resource reset timing is preserved and invalid values default to none', () => {
  const c = level3Fighter();
  c.resources = [
    { name: 'Short-rest resource', resetOn: 'short' },
    { name: 'Long-rest resource', resetOn: 'long' },
    { name: 'Invalid reset resource', resetOn: 'weekly' },
  ];

  assert.deepEqual(derive(c).resources.map((resource) => resource.resetOn), ['short', 'long', 'none']);
});

test('full caster slot table level 5', () => {
  assert.deepEqual(FULL_CASTER_SLOTS[5], [4, 3, 2]);
});

test('named modifiers accept plain integers and can be disabled individually', () => {
  const modifiers = [
    { id: 'a', name: 'Flat', value: '3', enabled: true },
    { id: 'b', name: 'Negative', value: -1, enabled: true },
    { id: 'c', name: 'Positive', value: '+1', enabled: true },
    { id: 'd', name: 'Disabled number', value: 10, enabled: false },
    { id: 'e', name: 'Disabled dice', value: '1d4', enabled: false },
  ];
  assert.equal(numericModifierTotal(modifiers), 3);
  assert.deepEqual(diceModifierExpressions(modifiers), []);
  assert.deepEqual(allModifierExpressions(modifiers), ['3', '-1', '+1']);
});

test('named modifiers sum numeric parts and retain dice expressions', () => {
  const modifiers = [
    { id: 'a', name: 'Bless', value: '1d4' },
    { id: 'b', name: 'Flat', value: 2 },
    { id: 'c', name: 'Fury', value: '1d6 + 1' },
  ];
  assert.equal(numericModifierTotal(modifiers), 2);
  assert.deepEqual(diceModifierExpressions(modifiers), ['1d4', '1d6 + 1']);
  assert.deepEqual(allModifierExpressions(modifiers), ['1d4', '2', '1d6 + 1']);
  assert.equal(appendFormulaExpression('1d20+1', '1d4'), '1d20+1+1d4');
  assert.equal(appendFormulaExpression('1d20+1', '-1d4'), '1d20+1-1d4');
});

test('additional spell slots add to class-derived totals without replacing them', () => {
  const c = createCharacter();
  c.classes = [{ ref: { type: 'class', name: 'Wizard', source: 'XPHB' }, level: 1 }];
  c.spells.additionalSlots = { 1: 1, 2: 2 };
  const d = derive(c, { classes: [{ entity: { name: 'Wizard', spellcastingAbility: 'int', casterProgression: 'full' }, level: 1 }] });
  const slots = d.spellcasting.slots;
  assert.equal(slots[1].classTotal, 2);
  assert.equal(slots[1].additional, 1);
  assert.equal(slots[1].totalTracked, 3);
  assert.equal(slots[2].classTotal, 0);
  assert.equal(slots[2].additional, 2);
  assert.equal(slots[2].totalTracked, 2);
});
