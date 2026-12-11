// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCharacter, addEntryToCharacter, hasMartialWeaponProficiency, refFromEntry, addTargetFor, INELIGIBLE } from '../src/index.js';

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

test('refFromEntry produces name|source key', () => {
  const r = refFromEntry(item, 'item');
  assert.equal(r.key, 'longsword|xphb');
});
