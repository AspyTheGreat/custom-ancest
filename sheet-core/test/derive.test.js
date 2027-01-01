// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCharacter, derive, proficiencyBonus, FULL_CASTER_SLOTS, numericModifierTotal, diceModifierExpressions, allModifierExpressions, appendFormulaExpression, extractClassSlotProgression, normalizeSlotProgression } from '../src/index.js';

function actualClass(file, source) {
  const list = JSON.parse(readFileSync(new URL(`../../compendium/data/class/${file}`, import.meta.url), 'utf8')).class || [];
  const entity = list.find((entry) => entry.source === source);
  assert.ok(entity, `missing class fixture ${file} ${source}`);
  return entity;
}

function slotTotals(derived) {
  return derived.spellcasting.slots.slice(1).map((slot) => slot.total);
}

function characterWithResolvedClasses(entries) {
  const c = createCharacter();
  c.classes = entries.map((entry) => ({
    ref: { type: 'class', name: entry.entity.name, source: entry.entity.source },
    level: entry.level,
    casterOverride: entry.casterOverride ?? null,
  }));
  const d = derive(c, { classes: entries });
  return { c, d };
}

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

test('per-skill custom bonuses add numeric values and keep dice expressions out of the modifier', () => {
  const c = level3Fighter();
  c.proficiencies.skillBonuses = { acrobatics: '2', athletics: ' 1d4 ', stealth: '1d4 + 1' };
  const d = derive(c);
  const acrobatics = d.skills.find((s) => s.id === 'acrobatics');
  const athletics = d.skills.find((s) => s.id === 'athletics');
  const stealth = d.skills.find((s) => s.id === 'stealth');
  assert.equal(acrobatics.mod, d.mods.dex + 2);
  assert.equal(athletics.mod, d.mods.str);
  assert.equal(stealth.mod, d.mods.dex);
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

test('custom attributes feed standard skills and custom saving throws', () => {
  const c = level3Fighter();
  c.abilities.custom = [{ id: 'luck', name: 'Luck', score: 18 }];
  c.settings.abilityModifiers.luck = 1;
  c.proficiencies.saves = ['str'];
  c.proficiencies.skills = ['Athletics'];
  c.proficiencies.skillAbilityOverrides = { athletics: 'luck' };
  c.proficiencies.saveBonuses = { str: '2', 'custom-fear': '3', 'custom-hex': '1d4' };
  c.proficiencies.customSaves = [
    { id: 'fear', name: 'Fear', ability: 'luck', proficient: true },
    { id: 'hex', name: 'Hex', ability: 'luck', expertise: true },
  ];
  const d = derive(c);
  assert.deepEqual(d.customAbilities, [{ id: 'luck', name: 'Luck', score: 18, mod: 5 }]);
  assert.equal(d.scores.luck, 18);
  assert.equal(d.mods.luck, 5);
  assert.equal(d.savingThrows.str.mod, d.mods.str + d.proficiencyBonus + 2);
  const athletics = d.skills.find((skill) => skill.id === 'athletics');
  assert.equal(athletics.ability, 'luck');
  assert.equal(athletics.mod, 5 + d.proficiencyBonus);
  assert.equal(d.customSavingThrows.length, 2);
  assert.equal(d.customSavingThrows[0].key, 'custom-fear');
  assert.equal(d.customSavingThrows[0].mod, 5 + d.proficiencyBonus + 3);
  assert.equal(d.customSavingThrows[1].expertise, true);
  assert.equal(d.customSavingThrows[1].proficient, true);
  assert.equal(d.customSavingThrows[1].mod, 5 + 2 * d.proficiencyBonus);
  assert.deepEqual(d.proficiencies.customSaves, c.proficiencies.customSaves);
});

test('attribute saving throws sort above manually added custom saving throws', () => {
  const c = level3Fighter();
  c.abilities.custom = [
    { id: 'luck', name: 'Luck', score: 10 },
    { id: 'fate', name: 'Fate', score: 10 },
  ];
  c.proficiencies.customSaves = [
    { id: 'fear', name: 'Fear', ability: 'str', source: 'custom' },
    { id: 'manual-luck', name: 'Manual Luck', ability: 'luck', source: 'custom' },
    { id: 'fate', name: 'Fate', ability: 'fate', source: 'attribute' },
    { id: 'legacy-luck', name: 'Legacy Luck', ability: 'luck' },
    { id: 'luck', name: 'Luck', ability: 'luck', source: 'attribute' },
  ];
  const originalOrder = c.proficiencies.customSaves.map((save) => save.id);
  const d = derive(c);
  assert.deepEqual(d.customSavingThrows.map((save) => save.id), ['fate', 'legacy-luck', 'luck', 'fear', 'manual-luck']);
  assert.deepEqual(d.customSavingThrows.map((save) => save.sourceIndex), [2, 3, 4, 0, 1]);
  assert.deepEqual(d.proficiencies.customSaves.map((save) => save.id), originalOrder);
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
    { name: 'Dawn resource', resetOn: 'dawn' },
    { name: 'Invalid reset resource', resetOn: 'weekly' },
  ];

  assert.deepEqual(derive(c).resources.map((resource) => resource.resetOn), ['short', 'long', 'dawn', 'none']);
});

test('resource max uses derived proficiency bonus when maxSource is proficiencyBonus', () => {
  const c = level3Fighter();
  c.resources = [
    { name: 'Uses proficiency', current: 1, max: 99, maxSource: 'proficiencyBonus', resetOn: 'short' },
    { name: 'Manual max', current: 1, max: 5, maxSource: null, resetOn: 'long' },
  ];

  let d = derive(c);
  assert.equal(d.proficiencyBonus, 2);
  assert.equal(d.resources[0].max, 2);
  assert.equal(d.resources[0].maxSource, 'proficiencyBonus');
  assert.equal(d.resources[1].max, 5);

  c.classes[0].level = 9;
  d = derive(c);
  assert.equal(d.proficiencyBonus, 4);
  assert.equal(d.resources[0].max, 4);
});

test('level-scaled resources recalculate max from class and character levels', () => {
  const c = level3Fighter();
  c.classes = [
    { ref: { type: 'class', name: 'Barbarian', source: 'N1HB' }, level: 1, appended: [] },
    { ref: { type: 'class', name: 'Cleric', source: 'PHB' }, level: 2, appended: [] },
  ];
  c.resources = [
    {
      name: 'Rage',
      current: 1,
      max: 99,
      maxSource: 'classLevel',
      maxByLevel: [{ level: 1, max: 2 }, { level: 6, max: 4 }, { level: 17, max: 6 }],
      className: 'Barbarian',
      classSource: 'N1HB',
      resetOn: 'long',
    },
    {
      name: 'Shared',
      max: 99,
      maxSource: 'characterLevel',
      maxByLevel: [{ level: 1, max: 1 }, { level: 4, max: 2 }],
      resetOn: 'short',
    },
    {
      name: 'Focus',
      max: 99,
      maxSource: 'classLevel',
      className: 'Cleric',
      classSource: 'PHB',
      resetOn: 'short',
    },
    {
      name: 'Manual',
      max: 7,
      resetOn: 'long',
    },
  ];

  let d = derive(c);
  assert.deepEqual(d.resources.map((resource) => resource.max), [2, 1, 2, 7]);
  assert.deepEqual(d.resources.map((resource) => resource.maxSource), ['classLevel', 'characterLevel', 'classLevel', null]);
  assert.equal(c.resources[0].max, 99);

  c.classes[0].level = 6;
  c.classes[1].level = 4;
  d = derive(c);
  assert.deepEqual(d.resources.map((resource) => resource.max), [4, 2, 4, 7]);

  c.classes[0].level = 20;
  d = derive(c);
  assert.equal(d.resources[0].max, 6);
});

test('level-scaled resource falls back to its feature level when the owning class is absent', () => {
  const c = level3Fighter();
  c.classes = [];
  c.resources = [{
    name: 'Rage',
    maxSource: 'classLevel',
    maxByLevel: [{ level: 1, max: 2 }, { level: 6, max: 4 }],
    className: 'Barbarian',
    classSource: 'N1HB',
    fallbackLevel: 6,
    resetOn: 'long',
  }];
  assert.equal(derive(c).resources[0].max, 4);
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

test('additional spell levels extend derived slots and keep tracked counts separate', () => {
  const c = createCharacter();
  c.classes = [{ ref: { type: 'class', name: 'Wizard', source: 'XPHB' }, level: 1 }];
  c.spells.enableAdditionalSpellLevels = true;
  c.spells.additionalSpellLevels = [12, 10, 10, 5];
  c.spells.additionalSlots = { 1: 1, 10: 2, 12: 1 };
  c.spells.slots = { 10: { used: 1 } };
  const d = derive(c, { classes: [{ entity: { name: 'Wizard', spellcastingAbility: 'int', casterProgression: 'full' }, level: 1 }] });
  assert.deepEqual(d.spellcasting.slots.map((slot) => slot.level), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12]);
  const first = d.spellcasting.slots.find((slot) => slot.level === 1);
  assert.equal(first.classTotal, 2);
  assert.equal(first.additional, 1);
  assert.equal(first.totalTracked, 3);
  const tenth = d.spellcasting.slots.find((slot) => slot.level === 10);
  assert.equal(tenth.total, 0);
  assert.equal(tenth.classTotal, 0);
  assert.equal(tenth.additional, 2);
  assert.equal(tenth.totalTracked, 2);
  assert.equal(tenth.used, 1);
  const twelfth = d.spellcasting.slots.find((slot) => slot.level === 12);
  assert.equal(twelfth.totalTracked, 1);
  assert.equal(twelfth.used, 0);
});

test('caster progression overrides scale class level and use the full-caster slot table', () => {
  const cases = [
    { level: 3, override: 'third', casterLevel: 1, slots: [2] },
    { level: 4, override: 'third', casterLevel: 2, slots: [3] },
    { level: 3, override: 'quarter', casterLevel: 1, slots: [2] },
    { level: 1, override: 'half', casterLevel: 1, slots: [2] },
    { level: 5, override: 'half', casterLevel: 3, slots: [4, 2] },
    { level: 5, override: 'two-thirds', casterLevel: 4, slots: [4, 3] },
    { level: 4, override: 'three-fourths', casterLevel: 3, slots: [4, 2] },
    { level: 5, override: 'full', casterLevel: 5, slots: [4, 3, 2] },
  ];
  for (const { level, override, casterLevel, slots } of cases) {
    const c = createCharacter();
    c.classes = [{ ref: { type: 'class', name: 'Fighter', source: 'N1HB' }, level, casterOverride: override }];
    const d = derive(c, {
      classes: [{ entity: { name: 'Fighter', spellcastingAbility: null, casterProgression: null }, level, casterOverride: override }],
    });
    assert.equal(d.spellcasting.castingLevel, casterLevel, `${override} level ${level} casting level`);
    assert.deepEqual(d.spellcasting.slots.slice(1, slots.length + 1).map((slot) => slot.total), slots);
    assert.equal(d.spellcasting.hasSpellcasting, true);
  }
});

test('caster override replaces the class progression when combined with another caster', () => {
  const c = createCharacter();
  c.classes = [
    { ref: { type: 'class', name: 'Wizard', source: 'XPHB' }, level: 5 },
    { ref: { type: 'class', name: 'Fighter', source: 'N1HB' }, level: 4, casterOverride: 'third' },
  ];
  const d = derive(c, {
    classes: [
      { entity: { name: 'Wizard', spellcastingAbility: 'int', casterProgression: 'full' }, level: 5 },
      { entity: { name: 'Fighter', spellcastingAbility: null, casterProgression: null }, level: 4, casterOverride: 'third' },
    ],
  });
  // Wizard 5 + fighter (ceil(4 * 0.33) = 2) = caster level 7.
  assert.equal(d.spellcasting.castingLevel, 7);
  assert.deepEqual(d.spellcasting.slots.slice(1, 5).map((slot) => slot.total), [4, 3, 3, 1]);
});

test('caster override replaces an imported class table for a single class', () => {
  const wizard = actualClass('class-wizard.json', 'XPHB');
  const wizard5Half = characterWithResolvedClasses([{ entity: wizard, level: 5, casterOverride: 'half' }]).d;
  // Half-caster override replaces Wizard's full-caster table: ceil(5 / 2) = 3.
  assert.equal(wizard5Half.spellcasting.castingLevel, 3);
  assert.deepEqual(slotTotals(wizard5Half), [4, 2, 0, 0, 0, 0, 0, 0, 0]);
});

test('pact caster override uses the N1HB Warlock slot table', () => {
  const n1hbWarlock = actualClass('class-n1hb-warlock.json', 'N1HB');
  const table = normalizeSlotProgression(extractClassSlotProgression(n1hbWarlock));
  assert.ok(table, 'N1HB Warlock slot progression extracted');
  for (let level = 1; level <= 20; level++) {
    const c = createCharacter();
    c.classes = [{ ref: { type: 'class', name: 'Fighter', source: 'N1HB' }, level, casterOverride: 'pact' }];
    const d = derive(c, {
      classes: [{ entity: { name: 'Fighter', spellcastingAbility: null, casterProgression: null }, level, casterOverride: 'pact' }],
    });
    const expected = Array.from({ length: 9 }, (_, index) => table[level - 1][index] || 0);
    assert.equal(d.spellcasting.castingLevel, level, `pact level ${level} casting level`);
    assert.deepEqual(slotTotals(d), expected, `pact level ${level} slots`);
  }
});

test('pact caster override combines with shared casting like imported pact magic', () => {
  const wizard = actualClass('class-wizard.json', 'XPHB');
  const fighter = actualClass('class-n1hb-fighter.json', 'N1HB');
  const mixed = characterWithResolvedClasses([
    { entity: wizard, level: 5 },
    { entity: fighter, level: 7, casterOverride: 'pact' },
  ]).d;
  // Wizard 5 gives 4/3/2; N1HB Warlock 7 adds three 4th-level pact slots.
  assert.equal(mixed.spellcasting.castingLevel, 12);
  assert.deepEqual(slotTotals(mixed), [4, 3, 2, 3, 0, 0, 0, 0, 0]);
});

test('non-casting classes derive no spell slots unless an override is selected', () => {
  for (const [file, source] of [['class-fighter.json', 'PHB'], ['class-barbarian.json', 'PHB']]) {
    const entity = actualClass(file, source);
    const { d } = characterWithResolvedClasses([{ entity, level: 5 }]);
    assert.deepEqual(slotTotals(d), [0, 0, 0, 0, 0, 0, 0, 0, 0], `${entity.name} has no slots`);
    assert.equal(d.spellcasting.castingLevel, 0);
    assert.equal(d.spellcasting.hasSpellcasting, false);
  }
});

test('a resolved non-caster with known spells does not receive inferred full-caster slots', () => {
  const fighter = actualClass('class-fighter.json', 'PHB');
  const c = createCharacter();
  c.classes = [{ ref: { type: 'class', name: 'Fighter', source: 'PHB' }, level: 3 }];
  c.spells.known = [{ name: 'Light', source: 'XPHB', level: 0 }];
  const d = derive(c, { classes: [{ entity: fighter, level: 3 }] });
  assert.deepEqual(slotTotals(d), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test('imported full and half caster classes use their actual slot tables', () => {
  const wizard = actualClass('class-wizard.json', 'XPHB');
  const wizard5 = characterWithResolvedClasses([{ entity: wizard, level: 5 }]).d;
  assert.deepEqual(slotTotals(wizard5), [4, 3, 2, 0, 0, 0, 0, 0, 0]);
  assert.equal(wizard5.spellcasting.castingLevel, 5);

  const paladin = actualClass('class-paladin.json', 'PHB');
  const paladin5 = characterWithResolvedClasses([{ entity: paladin, level: 5 }]).d;
  assert.deepEqual(slotTotals(paladin5), [4, 2, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(paladin5.spellcasting.castingLevel, 3);

  const ranger = actualClass('class-ranger.json', 'PHB');
  const ranger5 = characterWithResolvedClasses([{ entity: ranger, level: 5 }]).d;
  assert.deepEqual(slotTotals(ranger5), [4, 2, 0, 0, 0, 0, 0, 0, 0]);
});

test('imported 2024 half casters and artificers use their level-1 slot tables', () => {
  for (const [file, source, level, expected] of [
    ['class-paladin.json', 'XPHB', 1, [2, 0, 0, 0, 0, 0, 0, 0, 0]],
    ['class-ranger.json', 'XPHB', 1, [2, 0, 0, 0, 0, 0, 0, 0, 0]],
    ['class-artificer.json', 'TCE', 1, [2, 0, 0, 0, 0, 0, 0, 0, 0]],
    ['class-artificer.json', 'TCE', 5, [4, 2, 0, 0, 0, 0, 0, 0, 0]],
  ]) {
    const entity = actualClass(file, source);
    const { d } = characterWithResolvedClasses([{ entity, level }]);
    assert.deepEqual(slotTotals(d), expected, `${entity.name} ${entity.source} level ${level}`);
  }
});

test('imported pact magic uses the warlock table and combines with shared casting', () => {
  const warlock = actualClass('class-warlock.json', 'XPHB');
  const warlock5 = characterWithResolvedClasses([{ entity: warlock, level: 5 }]).d;
  assert.deepEqual(slotTotals(warlock5), [0, 0, 2, 0, 0, 0, 0, 0, 0]);

  const wizard = actualClass('class-wizard.json', 'XPHB');
  const mixed = characterWithResolvedClasses([
    { entity: wizard, level: 5 },
    { entity: warlock, level: 2 },
  ]).d;
  // Wizard 5 gives 4/3/2; warlock 2 adds two pact slots at 1st level.
  assert.deepEqual(slotTotals(mixed), [6, 3, 2, 0, 0, 0, 0, 0, 0]);
});

test('custom imported class tables override generic progression categories', () => {
  const flickwrist = actualClass('class-n1hb-flickwrist.json', 'N1HB');
  const { d } = characterWithResolvedClasses([{ entity: flickwrist, level: 1 }]);
  assert.deepEqual(slotTotals(d), [2, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(d.spellcasting.castingLevel, 1);

  const custom = {
    name: 'Custom Caster', source: 'HB', casterProgression: null, spellcastingAbility: 'cha',
    classTableGroups: [{
      title: 'Spell Slots per Spell Level',
      colLabels: ['1st', '2nd'],
      rows: [['-', '-'], ['1', '-'], ['2', '-'], ['2', '1']],
    }],
  };
  assert.deepEqual(extractClassSlotProgression(custom), [[], [1], [2], [2, 1]]);
  assert.deepEqual(normalizeSlotProgression(extractClassSlotProgression(custom)), [[], [1], [2], [2, 1]]);
  const custom3 = characterWithResolvedClasses([{ entity: custom, level: 3 }]).d;
  assert.deepEqual(slotTotals(custom3), [2, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test('multiclass half casters contribute rounded-down levels to the shared table', () => {
  const paladin = actualClass('class-paladin.json', 'PHB');
  const wizard = actualClass('class-wizard.json', 'XPHB');
  const paladin6Wizard1 = characterWithResolvedClasses([
    { entity: paladin, level: 6 },
    { entity: wizard, level: 1 },
  ]).d;
  // Paladin 6 contributes 3, wizard 1 contributes 1 => caster level 4 => 4/3.
  assert.equal(paladin6Wizard1.spellcasting.castingLevel, 4);
  assert.deepEqual(slotTotals(paladin6Wizard1), [4, 3, 0, 0, 0, 0, 0, 0, 0]);

  const artificer = actualClass('class-artificer.json', 'TCE');
  const artificer3Wizard1 = characterWithResolvedClasses([
    { entity: artificer, level: 3 },
    { entity: wizard, level: 1 },
  ]).d;
  // Artificer 3 contributes ceil(3/2) = 2, wizard 1 contributes 1 => caster level 3.
  assert.equal(artificer3Wizard1.spellcasting.castingLevel, 3);
  assert.deepEqual(slotTotals(artificer3Wizard1), [4, 2, 0, 0, 0, 0, 0, 0, 0]);
});
