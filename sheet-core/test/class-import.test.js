// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addClassImport,
  addEntryToCharacter,
  collectFeatureRefs,
  collectNestedFeatureRefs,
  createCharacter,
  createMemoryProvider,
  derive,
  featureKeyOf,
  parseClassFeatureRef,
  parseClassImportLevel,
  parseSubclassFeatureRef,
  refFromEntry,
} from '../src/index.js';

const secondWind = {
  name: 'Second Wind', source: 'PHB', className: 'Fighter', classSource: 'PHB', level: 1,
  entries: ['You regain {@dice 1d10} hit points.'],
};
const actionSurge = {
  name: 'Action Surge', source: 'PHB', className: 'Fighter', classSource: 'PHB', level: 2,
  entries: ['Take one additional action.'],
};
const improvedCritical = {
  name: 'Improved Critical', source: 'WOTC', className: 'Fighter', classSource: 'PHB',
  subclassShortName: 'Champion', subclassSource: 'WOTC', level: 3,
  entries: ['Your weapon attacks score a critical hit on a roll of 19 or 20.'],
};

const fighter = {
  name: 'Fighter',
  source: 'PHB',
  classFeatures: [
    'Second Wind|Fighter||1',
    'Action Surge|Fighter||2',
    'Martial Archetype|Fighter||3',
    'Ability Score Improvement|Fighter||4',
    'Ability Score Improvement|Fighter||6',
  ],
};

const champion = {
  name: 'Champion',
  shortName: 'Champion',
  source: 'WOTC',
  className: 'Fighter',
  classSource: 'PHB',
  subclassFeatures: [
    'Improved Critical|Fighter||Champion|WOTC|3',
    'Superior Critical|Fighter||Champion|WOTC|15',
  ],
};

// Raw 5etools data nests the actual subclass feature inside a level-grant container.
const championGrant = {
  name: 'Champion',
  source: 'WOTC',
  className: 'Fighter',
  classSource: 'PHB',
  subclassShortName: 'Champion',
  subclassSource: 'WOTC',
  level: 3,
  entries: [
    'The archetypal Champion focuses on raw physical power.',
    { type: 'refSubclassFeature', subclassFeature: 'Improved Critical|Fighter||Champion|WOTC|3' },
  ],
};

const championNested = {
  ...champion,
  subclassFeatures: [
    'Champion|Fighter||Champion|WOTC|3',
    'Superior Critical|Fighter||Champion|WOTC|15',
  ],
};

function resolver(features) {
  return async (kind, parsed) => features[featureKeyOf(parsed, kind)] || null;
}

test('class import levels accept only whole numbers from 1 through 20', () => {
  assert.equal(parseClassImportLevel('5'), 5);
  assert.equal(parseClassImportLevel(20), 20);
  assert.equal(parseClassImportLevel('0'), null);
  assert.equal(parseClassImportLevel('21'), null);
  assert.equal(parseClassImportLevel('2.5'), null);
  assert.equal(parseClassImportLevel(''), null);
});

test('feature identity includes level so repeated feature names stay separate', () => {
  const level4 = { name: 'Ability Score Improvement', className: 'Fighter', classSource: 'PHB', level: 4, source: 'PHB' };
  const level6 = { ...level4, level: 6 };
  assert.notEqual(featureKeyOf(level4), featureKeyOf(level6));
  assert.equal(refFromEntry(level4, 'classfeature').key, featureKeyOf(level4));
});

test('packed refs with omitted sources fall back to PHB', () => {
  const classFeature = parseClassFeatureRef('Bonus Proficiency|Cleric||1');
  assert.equal(classFeature.classSource, 'PHB');
  assert.equal(classFeature.source, 'PHB');

  const subclassFeature = parseSubclassFeatureRef('Improved Critical|Fighter||Champion|WOTC|3');
  assert.equal(subclassFeature.classSource, 'PHB');
  assert.equal(subclassFeature.subclassSource, 'WOTC');
  assert.equal(subclassFeature.source, 'WOTC');
});

test('collectFeatureRefs keeps only features at or below the requested level', () => {
  const refs = collectFeatureRefs(fighter, champion, 5);
  assert.deepEqual(refs.map((it) => it.parsed.name), [
    'Second Wind', 'Action Surge', 'Martial Archetype', 'Improved Critical', 'Ability Score Improvement',
  ]);
  assert.deepEqual(refs.map((it) => it.parsed.level), [1, 2, 3, 3, 4]);
  assert.equal(refs.find((it) => it.parsed.name === 'Improved Critical').grantedBy, 'Fighter (Champion)');
});

test('addClassImport adds each class feature as its own Features & Traits entry', async () => {
  const result = await addClassImport(createCharacter(), {
    classEntity: fighter,
    level: 6,
    resolveFeature: resolver({
      [featureKeyOf(secondWind)]: secondWind,
      [featureKeyOf(actionSurge)]: actionSurge,
    }),
  });

  assert.equal(result.character.classes[0].level, 6);
  assert.equal(result.featuresAdded, 5);
  const asi = result.character.features.filter((it) => it.name === 'Ability Score Improvement');
  assert.equal(asi.length, 2);
  assert.deepEqual(asi.map((it) => it.level), [4, 6]);
  assert.match(result.character.features[0].notes, /1d10 hit points/);
  assert.equal(result.character.features[0].ref.type, 'classfeature');
  assert.equal(result.character.features[0].ref.key, featureKeyOf(secondWind));
});

test('addClassImport attaches a subclass and imports class plus subclass features', async () => {
  const result = await addClassImport(createCharacter(), {
    classEntity: fighter,
    subclassEntity: champion,
    level: 5,
    resolveFeature: resolver({
      [featureKeyOf(secondWind)]: secondWind,
      [featureKeyOf(actionSurge)]: actionSurge,
      [featureKeyOf(improvedCritical, 'subclassfeature')]: improvedCritical,
    }),
  });

  assert.equal(result.character.classes.length, 1);
  assert.equal(result.character.classes[0].level, 5);
  assert.equal(result.character.classes[0].subclass.name, 'Champion');
  const subclassFeature = result.character.features.find((it) => it.name === 'Improved Critical');
  assert.ok(subclassFeature);
  assert.ok(!result.character.features.some((it) => it.name === 'Superior Critical'));
  assert.equal(subclassFeature.grantedBy, 'Fighter (Champion)');
});

test('nested refSubclassFeature entries import the referenced feature separately', async () => {
  const nested = collectNestedFeatureRefs(championGrant, {
    classEntity: fighter,
    subclassEntity: championNested,
    fallbackLevel: 3,
    maxLevel: 5,
  });
  assert.deepEqual(nested.map((it) => it.parsed.name), ['Improved Critical']);
  assert.equal(nested[0].kind, 'subclassfeature');

  const resolved = {
    [featureKeyOf(championGrant, 'subclassfeature')]: championGrant,
    [featureKeyOf(improvedCritical, 'subclassfeature')]: improvedCritical,
  };
  const result = await addClassImport(createCharacter(), {
    classEntity: fighter,
    subclassEntity: championNested,
    level: 3,
    resolveFeature: resolver(resolved),
  });

  const names = result.character.features.map((it) => it.name);
  assert.ok(names.includes('Champion'));
  assert.ok(names.includes('Improved Critical'));
  assert.match(result.character.features.find((it) => it.name === 'Improved Critical').notes, /critical hit/);
});

test('nested feature refs above the requested level are skipped', () => {
  const nested = collectNestedFeatureRefs({
    ...championGrant,
    entries: [{ type: 'refSubclassFeature', subclassFeature: 'Superior Critical|Fighter||Champion|WOTC|15' }],
  }, {
    classEntity: fighter,
    subclassEntity: championNested,
    fallbackLevel: 3,
    maxLevel: 5,
  });
  assert.deepEqual(nested, []);
});

test('a textless container imports only its referenced features', async () => {
  const wrapperRef = 'Champion|Fighter||Champion|WOTC|3';
  const wrapper = {
    name: 'Champion',
    source: 'WOTC',
    className: 'Fighter',
    classSource: 'PHB',
    subclassShortName: 'Champion',
    subclassSource: 'WOTC',
    level: 3,
    entries: [
      '',
      { type: 'refSubclassFeature', subclassFeature: 'Improved Critical|Fighter||Champion|WOTC|3' },
    ],
  };
  const result = await addClassImport(createCharacter(), {
    classEntity: fighter,
    subclassEntity: championNested,
    level: 3,
    resolveFeature: resolver({
      [featureKeyOf(parseSubclassFeatureRef(wrapperRef), 'subclassfeature')]: wrapper,
      [featureKeyOf(improvedCritical, 'subclassfeature')]: improvedCritical,
    }),
  });
  const subclassFeatures = result.character.features.filter((it) => it.ref.type === 'subclassfeature');
  assert.deepEqual(subclassFeatures.map((it) => it.name), ['Improved Critical']);
});

test('re-importing a class updates its level without duplicating features', async () => {
  const first = await addClassImport(createCharacter(), {
    classEntity: fighter,
    level: 3,
    resolveFeature: resolver({ [featureKeyOf(secondWind)]: secondWind }),
  });
  const second = await addClassImport(first.character, {
    classEntity: fighter,
    level: 6,
    resolveFeature: resolver({ [featureKeyOf(secondWind)]: secondWind }),
  });

  assert.equal(second.character.classes[0].level, 6);
  assert.equal(second.character.features.filter((it) => it.name === 'Second Wind').length, 1);
  assert.equal(second.featuresAdded, 2); // levels 4 and 6 Ability Score Improvement
});

test('memory provider resolves class and subclass feature references', async () => {
  const provider = createMemoryProvider({
    classfeature: [secondWind],
    subclassfeature: [improvedCritical],
  });
  assert.equal((await provider.getClassFeature('Second Wind|Fighter||1', { classEntity: fighter })).name, 'Second Wind');
  assert.equal((await provider.getSubclassFeature('Improved Critical|Fighter||Champion|WOTC|3', { subclassEntity: champion })).name, 'Improved Critical');

  const parsedClassFeature = parseClassFeatureRef(secondWind);
  assert.equal((await provider.getClassFeature(parsedClassFeature, { classEntity: fighter })).name, 'Second Wind');
  const parsedSubclassFeature = parseSubclassFeatureRef(improvedCritical);
  assert.equal((await provider.getSubclassFeature(parsedSubclassFeature, { subclassEntity: champion })).name, 'Improved Critical');
});

test('addClassImport adds limited-use class features to character resources without duplicating', async () => {
  const c = createCharacter({ name: 'Tordek' });
  const fighter = {
    name: 'Fighter',
    source: 'XPHB',
    classFeatures: [
      'Fighting Style|Fighter|XPHB|1',
      'Second Wind|Fighter|XPHB|1',
      'Action Surge|Fighter|XPHB|2',
    ],
  };
  const features = new Map([
    ['Fighting Style|Fighter|XPHB|1', {
      name: 'Fighting Style',
      source: 'XPHB',
      level: 1,
      entries: ['You have honed your martial prowess and gain a Fighting Style feat of your choice.'],
    }],
    ['Second Wind|Fighter|XPHB|1', {
      name: 'Second Wind',
      source: 'XPHB',
      level: 1,
      entries: ['You can use this feature twice. You regain one expended use when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest.'],
    }],
    ['Action Surge|Fighter|XPHB|2', {
      name: 'Action Surge',
      source: 'XPHB',
      level: 2,
      entries: ['Once you use this feature, you can\'t use it again until you finish a Short or Long Rest.'],
    }],
  ]);

  const first = await addClassImport(c, {
    classEntity: fighter,
    level: 2,
    resolveFeature: (_kind, _parsed, rawRef) => features.get(rawRef) || null,
  });

  assert.deepEqual(
    first.character.resources.map((r) => ({ name: r.name, max: r.max, current: r.current, resetOn: r.resetOn })),
    [
      { name: 'Second Wind', max: 2, current: 2, resetOn: 'short' },
      { name: 'Action Surge', max: 1, current: 1, resetOn: 'short' },
    ],
  );

  const second = await addClassImport(first.character, {
    classEntity: fighter,
    level: 2,
    resolveFeature: (_kind, _parsed, rawRef) => features.get(rawRef) || null,
  });
  assert.equal(second.character.resources.length, 2);
});

test('addClassImport stores the imported class slot progression on the class entry', async () => {
  const paladin = {
    name: 'Paladin',
    source: 'PHB',
    casterProgression: '1/2',
    spellcastingAbility: 'cha',
    classTableGroups: [{
      title: 'Spell Slots per Spell Level',
      colLabels: ['1st', '2nd', '3rd'],
      rowsSpellProgression: [
        [0, 0, 0],
        [2, 0, 0],
        [3, 0, 0],
        [3, 0, 0],
        [4, 2, 0],
      ],
    }],
  };
  const result = await addClassImport(createCharacter(), { classEntity: paladin, level: 5 });
  const entry = result.character.classes[0];
  assert.equal(entry.casterProgression, '1/2');
  assert.deepEqual(entry.slotProgression, [[], [2], [3], [3], [4, 2]]);
});

test('addEntryToCharacter extracts limited-use resources from species traits', () => {
  const c = createCharacter({ name: 'Lyra' });
  const species = {
    name: 'Tiefling',
    source: 'XPHB',
    entries: [
      {
        type: 'entries',
        name: 'Fiendish Legacy',
        entries: [
          'You can cast the Hellish Rebuke spell once with this trait, and you regain the ability to do so when you finish a Long Rest.',
        ],
      },
      {
        type: 'entries',
        name: 'Otherworldly Presence',
        entries: [
          'Once you cast Darkness with this trait, you cannot cast it again until you finish a Short or Long Rest.',
        ],
      },
    ],
  };

  const res = addEntryToCharacter(c, 'race', species);
  assert.deepEqual(
    res.character.resources.map((r) => ({ name: r.name, max: r.max, current: r.current, resetOn: r.resetOn })),
    [
      { name: 'Fiendish Legacy', max: 1, current: 1, resetOn: 'long' },
      { name: 'Otherworldly Presence', max: 1, current: 1, resetOn: 'short' },
    ],
  );
});

const realClassCache = new Map();
function loadRealClass(file, source) {
  const key = `${file}|${source}`;
  if (realClassCache.has(key)) return realClassCache.get(key);
  const obj = JSON.parse(readFileSync(new URL(`../../compendium/data/class/${file}`, import.meta.url), 'utf8'));
  const classEntity = (obj.class || []).find((entry) => entry.source === source);
  assert.ok(classEntity, `missing class fixture ${file} ${source}`);
  const features = obj.classFeature || [];
  const resolveFeature = (_kind, parsed) => features.find((entry) => (
    entry.name === parsed.name
    && (!parsed.source || entry.source === parsed.source)
    && entry.className === parsed.className
    && (parsed.level == null || entry.level === parsed.level)
  )) || null;
  const loaded = { classEntity, resolveFeature };
  realClassCache.set(key, loaded);
  return loaded;
}

async function importRealClass(file, source, level) {
  const { classEntity, resolveFeature } = loadRealClass(file, source);
  return addClassImport(createCharacter(), { classEntity, level, resolveFeature });
}

function derivedResourceMap(character) {
  const d = derive(character);
  return Object.fromEntries(character.resources.map((resource, index) => [
    resource.name,
    { max: d.resources[index].max, current: resource.current, resetOn: resource.resetOn },
  ]));
}

test('real class imports scale embedded resource tables by class level', async () => {
  const expectations = [
    ['class-barbarian.json', 'PHB', 1, { Rage: { max: 2, current: 2, resetOn: 'long' } }],
    ['class-barbarian.json', 'PHB', 17, { Rage: { max: 6, current: 6, resetOn: 'long' } }],
    ['class-barbarian.json', 'XPHB', 6, { Rage: { max: 4, current: 4, resetOn: 'long' } }],
    ['class-n1hb-barbarian.json', 'N1HB', 20, { Rage: { max: 7, current: 7, resetOn: 'long' } }],
    ['class-cleric.json', 'PHB', 18, {
      'Channel Divinity': { max: 3, current: 3, resetOn: 'short' },
      'Channel Divinity: Harness Divine Power': { max: 3, current: 3, resetOn: 'long' },
    }],
    ['class-cleric.json', 'XPHB', 18, { 'Channel Divinity': { max: 4, current: 4, resetOn: 'long' } }],
    ['class-n1hb-cleric.json', 'N1HB', 18, {
      'Channel Divinity': { max: 4, current: 4, resetOn: 'long' },
      'Channel Divinity: Harness Divine Power': { max: 3, current: 3, resetOn: 'long' },
    }],
    ['class-paladin.json', 'PHB', 3, {
      'Channel Divinity': { max: 1, current: 1, resetOn: 'short' },
      'Channel Divinity: Harness Divine Power': { max: 1, current: 1, resetOn: 'long' },
    }],
    ['class-paladin.json', 'XPHB', 11, { 'Channel Divinity': { max: 3, current: 3, resetOn: 'long' } }],
    ['class-n1hb-paladin.json', 'N1HB', 11, {
      'Channel Divinity': { max: 3, current: 3, resetOn: 'long' },
      'Channel Divinity: Harness Divine Power': { max: 2, current: 2, resetOn: 'long' },
    }],
    ['class-fighter.json', 'PHB', 17, {
      'Action Surge': { max: 2, current: 2, resetOn: 'short' },
      'Indomitable': { max: 3, current: 3, resetOn: 'long' },
    }],
    ['class-fighter.json', 'XPHB', 17, {
      'Action Surge': { max: 2, current: 2, resetOn: 'short' },
      'Indomitable': { max: 3, current: 3, resetOn: 'long' },
      'Second Wind': { max: 4, current: 4, resetOn: 'long' },
    }],
    ['class-n1hb-fighter.json', 'N1HB', 17, {
      'Action Surge': { max: 2, current: 2, resetOn: 'short' },
      'Indomitable': { max: 3, current: 3, resetOn: 'long' },
    }],
    ['class-druid.json', 'XPHB', 17, { 'Wild Shape': { max: 4, current: 4, resetOn: 'long' } }],
    ['class-ranger.json', 'XPHB', 17, { 'Favored Enemy': { max: 6, current: 6, resetOn: 'long' } }],
    ['class-n1hb-ranger.json', 'N1HB', 20, { "Ranger's Quarry": { max: 8, current: 8, resetOn: 'long' } }],
    ['class-monk.json', 'PHB', 10, { Ki: { max: 10, current: 10, resetOn: 'short' } }],
    ['class-monk.json', 'XPHB', 10, { 'Focus Points': { max: 10, current: 10, resetOn: 'short' } }],
    ['class-n1hb-monk.json', 'N1HB', 19, { Ki: { max: 20, current: 20, resetOn: 'short' } }],
    ['class-sorcerer.json', 'PHB', 10, { 'Sorcery Points': { max: 10, current: 10, resetOn: 'long' } }],
    ['class-sorcerer.json', 'XPHB', 10, { 'Sorcery Points': { max: 10, current: 10, resetOn: 'long' } }],
    ['class-n1hb-sorcerer.json', 'N1HB', 10, { 'Sorcery Points': { max: 10, current: 10, resetOn: 'long' } }],
  ];

  for (const [file, source, level, expected] of expectations) {
    const result = await importRealClass(file, source, level);
    const actual = derivedResourceMap(result.character);
    for (const [name, resource] of Object.entries(expected)) {
      assert.deepEqual(actual[name], resource, `${file} ${source} L${level} ${name}`);
    }
    // Repeated level entries for a scaling feature collapse into one counter.
    const names = result.character.resources.map((resource) => resource.name);
    assert.equal(new Set(names).size, names.length, `${file} ${source} L${level} duplicate resource names`);
  }
});

test('re-importing a real class at a higher level updates the scaled resource max', async () => {
  const { classEntity, resolveFeature } = loadRealClass('class-barbarian.json', 'PHB');
  const first = await addClassImport(createCharacter(), { classEntity, level: 3, resolveFeature });
  assert.equal(derivedResourceMap(first.character).Rage.max, 3);

  const second = await addClassImport(first.character, { classEntity, level: 17, resolveFeature });
  const rageResources = second.character.resources.filter((resource) => resource.name === 'Rage');
  assert.equal(rageResources.length, 1);
  assert.equal(derivedResourceMap(second.character).Rage.max, 6);
});
