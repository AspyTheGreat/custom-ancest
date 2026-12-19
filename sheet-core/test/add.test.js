// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCharacter, addEntryToCharacter, customAncestryToRace, derive, hasMartialWeaponProficiency, refFromEntry, addTargetFor, INELIGIBLE } from '../src/index.js';

const feat = { name: 'Alert', source: 'XPHB' };
const item = { name: 'Longsword', source: 'XPHB' };
const spell = { name: 'Fireball', source: 'XPHB', level: 3 };
const feature = { name: 'Action Surge', source: 'N1HB', className: 'Fighter' };

test('adds a reference, not a copy of compendium content', () => {
  const c = createCharacter();
  const r = addEntryToCharacter(c, 'feat', feat);
  const added = r.character.feats[0];
  assert.equal(added.ref.type, 'feat');
  assert.equal(added.ref.name, 'Alert');
  assert.equal(added.ref.source, 'XPHB');
  assert.equal(added.ref.mode, 'reference');
  assert.ok(!('entries' in added.ref));         // no compendium text duplicated
  assert.ok(!JSON.stringify(added).includes('Requires')); 
});

test('does not mutate input character or compendium entry', () => {
  const c = createCharacter();
  const before = JSON.stringify(c); const ebefore = JSON.stringify(feat);
  addEntryToCharacter(c, 'feat', feat);
  assert.equal(JSON.stringify(c), before);
  assert.equal(JSON.stringify(feat), ebefore);
});

test('kind -> target mapping', () => {
  assert.equal(addTargetFor('spell').target, 'spells.known');
  assert.equal(addTargetFor('item').target, 'inventory');
  assert.equal(addTargetFor('classfeature').target, 'features');
  assert.equal(addTargetFor('subclassfeature').target, 'features');
  assert.equal(addTargetFor('optionalfeature').target, 'features');
  assert.equal(addTargetFor('feat').target, 'feats');
  assert.equal(addTargetFor('class').target, 'classes');
  assert.equal(addTargetFor('background').target, 'identity.background');
  assert.equal(addTargetFor('race').target, 'identity.species');
});

test('spell added to spells.known', () => {
  const r = addEntryToCharacter(createCharacter(), 'spell', spell);
  assert.equal(r.character.spells.known.length, 1);
  assert.equal(r.character.spells.known[0].ref.name, 'Fireball');
});

test('class feature added to features', () => {
  const r = addEntryToCharacter(createCharacter(), 'classfeature', feature);
  assert.equal(r.character.features[0].ref.name, 'Action Surge');
  assert.equal(r.character.features[0].ref.type, 'classfeature');
});

test('item added to inventory with quantity/equipped/attuned', () => {
  const r = addEntryToCharacter(createCharacter(), 'item', item);
  assert.equal(r.character.inventory[0].name, 'Longsword');
  assert.equal(r.character.inventory[0].quantity, 1);
  assert.equal(r.character.inventory[0].equipped, false);
});

test('item charge pools create resources; dice and partial recharges stay manual', () => {
  const wand = {
    name: 'Wand of Magic Missiles',
    source: 'DMG',
    charges: 7,
    recharge: 'dawn',
    rechargeAmount: '{@dice 1d6 + 1}',
  };
  const character = addEntryToCharacter(createCharacter(), 'item', wand).character;
  assert.deepEqual(
    character.resources.map(({ name, max, current, resetOn, notes }) => ({ name, max, current, resetOn, notes })),
    [{
      name: 'Wand of Magic Missiles',
      max: 7,
      current: 7,
      resetOn: 'none',
      notes: 'recharge: 1d6 + 1 at dawn (manual)',
    }],
  );

  const ring = {
    name: 'Ring of Three Wishes',
    source: 'DMG',
    charges: 3,
    recharge: 'dawn',
    rechargeAmount: 3,
  };
  const withRing = addEntryToCharacter(character, 'item', ring).character;
  assert.deepEqual(
    withRing.resources.map(({ name, max, resetOn }) => ({ name, max, resetOn })),
    [
      { name: 'Wand of Magic Missiles', max: 7, resetOn: 'none' },
      { name: 'Ring of Three Wishes', max: 3, resetOn: 'dawn' },
    ],
  );
});

test('explicit item resource tags override native charge fields', () => {
  const itemWithTag = {
    name: 'Homebrew Charge Item',
    source: 'HB',
    charges: 9,
    recharge: 'dawn',
    rechargeAmount: 9,
    resource: { max: 4, resetOn: 'short', notes: 'custom item note' },
  };
  const resources = addEntryToCharacter(createCharacter(), 'item', itemWithTag).character.resources;
  assert.deepEqual(
    resources.map(({ name, max, current, resetOn, notes }) => ({ name, max, current, resetOn, notes })),
    [{ name: 'Homebrew Charge Item', max: 4, current: 4, resetOn: 'short', notes: 'custom item note' }],
  );

  const suppressed = addEntryToCharacter(createCharacter(), 'item', {
    name: 'Suppressed Item',
    source: 'HB',
    charges: 5,
    recharge: 'dawn',
    resource: false,
  }).character.resources;
  assert.deepEqual(suppressed, []);
});

test('real item data tags import as charge resources with conservative reset timing', () => {
  const items = JSON.parse(readFileSync(new URL('../../compendium/data/items.json', import.meta.url), 'utf8')).item;
  const find = (name, source) => {
    const item = items.find((entry) => entry.name === name && entry.source === source);
    assert.ok(item, `missing item fixture ${name} ${source}`);
    return item;
  };
  const expectations = [
    ['Wand of Magic Missiles', 'DMG', { max: 7, current: 7, resetOn: 'none', notes: 'recharge: 1d6 + 1 at dawn (manual)' }],
    ['Azuredge', 'WDH', { max: 3, current: 3, resetOn: 'dawn', notes: 'reset: dawn' }],
    ['Ring of Treachery', 'CoA', { max: 3, current: 3, resetOn: 'long', notes: 'reset: long rest' }],
    ['Circlet of Barbed Vision (Dormant)', 'TalDoreiCampaignSettingReborn', { max: 1, current: 1, resetOn: 'short', notes: 'reset: short rest' }],
    ['Balance Card', 'BMT', { max: 1, current: 1, resetOn: 'dawn', notes: 'reset: dawn' }],
    ['Gloves of Embers', 'tct', { max: 3, current: 3, resetOn: 'none', notes: 'recharge: 1d4 - 1 at dawn (manual)' }],
    ['Bag of Tricks, Gray', 'DMG', { max: 3, current: 3, resetOn: 'dawn', notes: 'reset: dawn' }],
  ];
  for (const [name, source, expected] of expectations) {
    const resources = addEntryToCharacter(createCharacter(), 'item', find(name, source)).character.resources;
    assert.deepEqual(
      resources.map(({ name: resourceName, max, current, resetOn, notes }) => ({ name: resourceName, max, current, resetOn, notes })),
      [{ name, ...expected }],
      `${name} [${source}]`,
    );
  }
});

test('importing a martial weapon creates a proficient attack with its weapon data', () => {
  const character = createCharacter();
  character.proficiencies.weapons = ['Martial'];
  const weapon = {
    name: 'Flame Tongue',
    source: 'DMG',
    weaponCategory: 'martial',
    type: 'M',
    property: ['F'],
    range: 'Melee (5 ft.)',
    dmg1: '1d8',
    dmgType: 'S',
    bonusWeapon: '+1',
    bonusWeaponDamage: '+2',
  };
  const attack = addEntryToCharacter(character, 'item', weapon).character.attacks[0];

  assert.equal(attack.name, 'Flame Tongue');
  assert.equal(attack.attribute, 'str');
  assert.equal(attack.proficient, true);
  assert.equal(attack.range, 'Melee (5 ft.)');
  assert.deepEqual(attack.additionalBonuses, [{ enabled: true, value: '+1' }]);
  assert.deepEqual(attack.damages, [{
    roll: '1d8',
    type: 'slashing',
    attribute: 'str',
    additionalModifier: '+2',
    criticalDamage: '',
  }]);

  const simpleWeapon = addEntryToCharacter(character, 'item', {
    name: 'Dagger',
    source: 'XPHB',
    weaponCategory: 'simple',
    type: 'M',
    dmg1: '1d4',
    dmgType: 'P',
  }).character.attacks[0];
  assert.equal(simpleWeapon.proficient, true);
});

test('importing an attacking spell creates a spell attack with parsed damage', () => {
  const spell = {
    name: 'Scorching Ray',
    source: 'XPHB',
    level: 2,
    spellAttack: ['R'],
    range: { distance: { amount: 120, type: 'feet' } },
    damageInflict: ['fire'],
    entries: ['Make a ranged spell attack. {@damage 2d6} fire damage.'],
  };
  const attack = addEntryToCharacter(createCharacter(), 'spell', spell).character.attacks[0];

  assert.equal(attack.attackRollEnabled, true);
  assert.equal(attack.attackSource, 'spell');
  assert.equal(attack.attribute, 'spell');
  assert.equal(attack.proficient, true);
  assert.equal(attack.range, '120 feet');
  assert.deepEqual(attack.damages.map(({ roll, type }) => ({ roll, type })), [{ roll: '2d6', type: 'fire' }]);
});

test('importing a save-only spell creates a DC script without an attack roll', () => {
  const spell = {
    name: 'Fireball',
    source: 'XPHB',
    level: 3,
    savingThrow: ['dexterity'],
    damageInflict: ['fire'],
    entries: ['Each creature makes a save. {@damage 8d6} fire damage.'],
  };
  const attack = addEntryToCharacter(createCharacter(), 'spell', spell).character.attacks[0];

  assert.equal(attack.attackRollEnabled, false);
  assert.equal(attack.savingThrow, true);
  assert.equal(attack.saveAttribute, 'dex');
  assert.equal(attack.attribute, 'spell');
  assert.deepEqual(attack.damages.map(({ roll, type }) => ({ roll, type })), [{ roll: '8d6', type: 'fire' }]);
});

test('nonweapons and spells without attack or saving throw data do not create attacks', () => {
  const character = createCharacter();
  const withItem = addEntryToCharacter(character, 'item', { name: 'Rope', source: 'XPHB' }).character;
  const withSpell = addEntryToCharacter(withItem, 'spell', { name: 'Comprehend Languages', source: 'XPHB' }).character;

  assert.deepEqual(withSpell.attacks, []);
});

test('martial weapon proficiency detection is case-insensitive', () => {
  const character = createCharacter();
  character.proficiencies.weapons = ['Martial Weapons'];

  assert.equal(hasMartialWeaponProficiency(character), true);
  assert.equal(hasMartialWeaponProficiency(createCharacter()), false);
});

test('ineligible-anyway stores addedWhileIneligible flag; still adds', () => {
  const r = addEntryToCharacter(createCharacter(), 'feat', feat, { eligibility: { status: INELIGIBLE, reasons: ['requires level 5'] } });
  assert.equal(r.added, true);
  assert.equal(r.flagged, true);
  assert.equal(r.character.feats[0].addedWhileIneligible, true);
  assert.equal(r.character.feats[0].eligibility.status, 'ineligible');
});

test('eligible/unknown not flagged ineligible', () => {
  const r = addEntryToCharacter(createCharacter(), 'feat', feat, { eligibility: { status: 'unknown', reasons: [] } });
  assert.equal(r.flagged, false);
  assert.equal(r.character.feats[0].addedWhileIneligible, false);
});

test('duplicate feature/feat/spell detected; item allows multiples', () => {
  let c = createCharacter();
  c = addEntryToCharacter(c, 'feat', feat).character;
  assert.equal(addEntryToCharacter(c, 'feat', feat).duplicate, true);
  let c2 = createCharacter();
  c2 = addEntryToCharacter(c2, 'item', item).character;
  const r = addEntryToCharacter(c2, 'item', item);
  assert.equal(r.character.inventory.length, 2); // items stack
});

test('snapshot homebrew mode (cl.5) stores embedded copy', () => {
  const hb = { name: 'Stormblade', source: 'HB', entries: ['x'] };
  const r = addEntryToCharacter(createCharacter(), 'classfeature', hb, { snapshot: true });
  const added = r.character.features[0];
  assert.equal(added.ref.mode, 'snapshot');
  assert.ok(added.snapshot && added.snapshot.name === 'Stormblade');
});

test('importing Jack of All Trades auto-enables the option; other features do not', () => {
  const jack = { name: 'Jack of All Trades', source: 'XPHB', className: 'Bard', classSource: 'XPHB', level: 2, entries: ['Add half your Proficiency Bonus.'] };
  const enabled = addEntryToCharacter(createCharacter(), 'classfeature', jack).character;
  assert.equal(enabled.proficiencies.jackOfAllTrades, true);
  const other = { name: 'Bardic Inspiration', source: 'XPHB', className: 'Bard', classSource: 'XPHB', level: 1, entries: ['x'] };
  const unchanged = addEntryToCharacter(createCharacter(), 'classfeature', other).character;
  assert.equal(unchanged.proficiencies.jackOfAllTrades, false);
});

test('importing a Halfling or custom ancestry with Halfling Luck auto-enables it; other ancestries do not', () => {
  const halfling = { name: 'Halfling', source: 'XPHB', entries: [{ name: 'Luck', entries: ['When you roll a 1 on the d20 of a D20 Test, you can reroll the die.'] }] };
  const fromHalfling = addEntryToCharacter(createCharacter(), 'race', halfling).character;
  assert.equal(fromHalfling.proficiencies.halflingLuck, true);
  const custom = customAncestryToRace({ raceName: 'Lucky Folk', traits: [{ name: 'Halfling Luck', desc: 'Reroll natural 1s.' }] });
  const fromCustom = addEntryToCharacter(createCharacter(), 'race', custom).character;
  assert.equal(fromCustom.proficiencies.halflingLuck, true);
  const elf = { name: 'Elf', source: 'XPHB', entries: [{ name: 'Darkvision', entries: ['You have Darkvision.'] }] };
  const fromElf = addEntryToCharacter(createCharacter(), 'race', elf).character;
  assert.equal(fromElf.proficiencies.halflingLuck, false);
});

test('explicit resource tags on race features drive imported counters and override text heuristics', () => {
  const species = {
    name: 'Testfolk',
    source: 'TEST',
    entries: [
      {
        type: 'entries',
        name: 'Tagged Feature',
        resource: { max: 2, resetOn: 'short', notes: 'custom note' },
        entries: ['No limited-use wording here.'],
      },
      {
        type: 'entries',
        name: 'Override Feature',
        resource: { max: 3, resetOn: 'dawn' },
        entries: ['Once per long rest you can use this feature.'],
      },
      {
        type: 'entries',
        name: 'Proficiency Feature',
        resource: { maxSource: 'proficiencyBonus', resetOn: 'long' },
        entries: ['Tagged only.'],
      },
      {
        type: 'entries',
        name: 'Suppressed Feature',
        resource: false,
        entries: ['Once per long rest you can use this feature.'],
      },
      {
        type: 'entries',
        name: 'Untagged Feature',
        entries: ['Once per long rest you can use this feature.'],
      },
    ],
  };
  const c = createCharacter();
  c.classes = [{ ref: { type: 'class', name: 'Fighter', source: 'N1HB' }, level: 5, appended: [] }];
  const resources = addEntryToCharacter(c, 'race', species).character.resources;
  assert.deepEqual(
    resources.map(({ name, max, current, resetOn, maxSource, notes }) => ({ name, max, current, resetOn, maxSource, notes })),
    [
      { name: 'Tagged Feature', max: 2, current: 2, resetOn: 'short', maxSource: null, notes: 'custom note' },
      { name: 'Override Feature', max: 3, current: 3, resetOn: 'dawn', maxSource: null, notes: 'reset: dawn' },
      { name: 'Proficiency Feature', max: 3, current: 3, resetOn: 'long', maxSource: 'proficiencyBonus', notes: 'reset: long rest; max = proficiency bonus' },
      { name: 'Untagged Feature', max: 1, current: 1, resetOn: 'long', maxSource: null, notes: 'reset: long rest' },
    ],
  );
});

test('custom ancestry traits preserve resource tags into the sheet', () => {
  const race = customAncestryToRace({
    raceName: 'Tagged Folk',
    traits: [
      {
        name: 'Tagged Trait',
        desc: 'No limited-use wording here.',
        resource: { name: 'Tagged Resource', maxSource: 'proficiencyBonus', resetOn: 'short' },
      },
      { name: 'Plain Trait', desc: 'No resource here.' },
    ],
  });
  assert.deepEqual(race.traits[0].resource, { name: 'Tagged Resource', maxSource: 'proficiencyBonus', resetOn: 'short' });
  assert.equal('resource' in race.traits[1], false);

  const resources = addEntryToCharacter(createCharacter(), 'race', race).character.resources;
  assert.deepEqual(
    resources.map(({ name, max, current, resetOn, maxSource, notes }) => ({ name, max, current, resetOn, maxSource, notes })),
    [{
      name: 'Tagged Resource', max: 2, current: 2, resetOn: 'short', maxSource: 'proficiencyBonus',
      notes: 'reset: short rest; max = proficiency bonus',
    }],
  );
});

test('proficiency resource tag derives max from the character proficiency bonus', () => {
  const race = customAncestryToRace({
    raceName: 'Healing Folk',
    traits: [{
      name: 'Aasimar:healing hands',
      desc: 'As an action, you can touch a creature and roll a number of d4s equal to your proficiency bonus.',
      resource: { proficiency: true, resetOn: 'long' },
    }],
  });
  const character = createCharacter();
  character.classes = [{ ref: { type: 'class', name: 'Fighter', source: 'N1HB' }, level: 5, appended: [] }];
  const resources = addEntryToCharacter(character, 'race', race).character.resources;
  assert.deepEqual(
    resources.map(({ name, max, current, resetOn, maxSource, notes }) => ({ name, max, current, resetOn, maxSource, notes })),
    [{
      name: 'Aasimar:healing hands', max: 3, current: 3, resetOn: 'long', maxSource: 'proficiencyBonus',
      notes: 'reset: long rest; max = proficiency bonus',
    }],
  );
});

test('level-table resource tags store scaling metadata and derive max from class level', () => {
  const feature = {
    name: 'Rage',
    source: 'TEST',
    className: 'TestBarbarian',
    classSource: 'TEST',
    level: 1,
    entries: ['No limited-use wording here.'],
    resource: { maxByLevel: [[1, 2], [3, 3], [6, 4]], resetOn: 'long' },
  };
  const c = createCharacter();
  c.classes = [{ ref: { type: 'class', name: 'TestBarbarian', source: 'TEST' }, level: 1, appended: [] }];
  const character = addEntryToCharacter(c, 'classfeature', feature).character;

  assert.deepEqual(character.resources, [{
    id: 'feat_rage_0',
    name: 'Rage',
    current: 2,
    max: 2,
    notes: 'reset: long rest; max = TestBarbarian class level table',
    maxSource: 'classLevel',
    resetOn: 'long',
    maxByLevel: [{ level: 1, max: 2 }, { level: 3, max: 3 }, { level: 6, max: 4 }],
    className: 'TestBarbarian',
    classSource: 'TEST',
    fallbackLevel: 1,
  }]);
  assert.equal(derive(character).resources[0].max, 2);

  character.classes[0].level = 3;
  assert.equal(derive(character).resources[0].max, 3);
  character.classes[0].level = 6;
  assert.equal(derive(character).resources[0].max, 4);
});

test('character-level resource tags derive max from total class levels', () => {
  const feature = {
    name: 'Combined Pool',
    source: 'TEST',
    entries: ['No limited-use wording here.'],
    resource: { maxByLevel: { 1: 1, 4: 2, 8: 3 }, maxSource: 'characterLevel', resetOn: 'short' },
  };
  const c = createCharacter();
  c.classes = [
    { ref: { type: 'class', name: 'Fighter', source: 'TEST' }, level: 2, appended: [] },
    { ref: { type: 'class', name: 'Cleric', source: 'TEST' }, level: 1, appended: [] },
  ];
  const character = addEntryToCharacter(c, 'classfeature', feature).character;
  assert.equal(character.resources[0].maxSource, 'characterLevel');
  assert.deepEqual(character.resources[0].maxByLevel, [
    { level: 1, max: 1 }, { level: 4, max: 2 }, { level: 8, max: 3 },
  ]);
  assert.equal(derive(character).resources[0].max, 1);

  character.classes[1].level = 3;
  assert.equal(derive(character).resources[0].max, 2);
});

test('classLevel maxSource without a level table uses the owning class level', () => {
  const feature = {
    name: 'Ki',
    source: 'TEST',
    className: 'TestMonk',
    classSource: 'TEST',
    level: 2,
    entries: ['No limited-use wording here.'],
    resource: { maxSource: 'classLevel', resetOn: 'short' },
  };
  const c = createCharacter();
  c.classes = [{ ref: { type: 'class', name: 'TestMonk', source: 'TEST' }, level: 2, appended: [] }];
  const character = addEntryToCharacter(c, 'classfeature', feature).character;
  assert.equal(character.resources[0].max, 2);
  assert.equal(character.resources[0].notes, 'reset: short rest; max = TestMonk class level');
  character.classes[0].level = 7;
  assert.equal(derive(character).resources[0].max, 7);
});

test('invalid level-table resource tags are ignored', () => {
  for (const resource of [
    { maxByLevel: [], resetOn: 'long' },
    { maxByLevel: { 0: 2 }, resetOn: 'long' },
    { maxByLevel: { 1: -1 }, resetOn: 'long' },
  ]) {
    const feature = { name: 'Broken', source: 'TEST', entries: ['No limited-use wording here.'], resource };
    const resources = addEntryToCharacter(createCharacter(), 'classfeature', feature).character.resources;
    assert.deepEqual(resources, [], JSON.stringify(resource));
  }
});

test('explicit resource tags on feature entities create resources without text matching', () => {
  const feature = {
    name: 'Tagged Feature',
    source: 'TEST',
    entries: ['No limited-use wording here.'],
    resource: { max: 2, resetOn: 'long' },
  };
  const resources = addEntryToCharacter(createCharacter(), 'classfeature', feature).character.resources;
  assert.deepEqual(
    resources.map(({ name, max, current, resetOn, maxSource, notes }) => ({ name, max, current, resetOn, maxSource, notes })),
    [{ name: 'Tagged Feature', max: 2, current: 2, resetOn: 'long', maxSource: null, notes: 'reset: long rest' }],
  );
});

test('refFromEntry produces name|source key', () => {
  const r = refFromEntry(item, 'item');
  assert.equal(r.key, 'longsword|xphb');
});
