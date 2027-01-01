// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Character document schema (schemaVersion 1).
// Player inputs are stored; derived values are computed and NOT authoritative.
// Compendium content is referenced, never embedded (except explicit snapshots/homebrew).
// No presentation-specific data lives here.

export const SCHEMA_VERSION = 1;
export const RULESET_DEFAULT = '2024'; // single-edition baseline; 2014 deprecated-readable
export const EDITION_BASELINE_DEFAULT = 'N1HB'; // N1HB classes are default classes
export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const SHEET_SETTINGS_DEFAULT = {
  coreDie: '1d20',
  rollQuery: 'normal',
  autoDamageRoll: false,
  shortLongRest: true,
  criticalRange: 20,
  criticalRange: 20,
  proficiencyBonus: null,
  initiative: { modifier: 0, rollMode: 'normal', addDex: true },
  abilityModifiers: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
  globalModifiers: {
    savingThrow: 0, skill: 0, attack: 0, damage: 0, armorClass: 0,
    magicAttack: 0, spellSaveDc: 0, deathSave: 0,
  },
  showGlobalModifiers: {
    savingThrow: true, skill: true, attack: true, damage: true, armorClass: true,
    magicAttack: true, spellSaveDc: true, deathSave: true,
  },
  hitDice: { trackPerClass: true, fallbackFaces: 10 },
};

// Proficiency bonus table (5e): level 1->+2 ... 20->+6. 2024 unchanged.
export const PROFICIENCY_BONUS_BY_LEVEL = [
  2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6,
];

export const GLOBAL_MODIFIER_KEYS = ['savingThrow', 'skill', 'attack', 'damage', 'magicAttack', 'spellSaveDc', 'deathSave']; // armorClass intentionally remains numeric

export function normalizeGlobalModifierList(value) {
  if (value == null || value === '') return [];
  const values = Array.isArray(value) ? value : [value];
  return values.map((entry, index) => {
    if (entry && typeof entry === 'object') {
      return {
        id: String(entry.id || `modifier-${index + 1}`),
        name: String(entry.name || ''),
        value: entry.value ?? entry.bonus ?? '',
        enabled: entry.enabled !== false,
      };
    }
    return { id: `modifier-${index + 1}`, name: '', value: entry ?? '', enabled: true };
  });
}

export const SKILLS = [
  { id: 'acrobatics', name: 'Acrobatics', ability: 'dex' },
  { id: 'animalHandling', name: 'Animal Handling', ability: 'wis' },
  { id: 'arcana', name: 'Arcana', ability: 'int' },
  { id: 'athletics', name: 'Athletics', ability: 'str' },
  { id: 'deception', name: 'Deception', ability: 'cha' },
  { id: 'history', name: 'History', ability: 'int' },
  { id: 'insight', name: 'Insight', ability: 'wis' },
  { id: 'intimidation', name: 'Intimidation', ability: 'cha' },
  { id: 'investigation', name: 'Investigation', ability: 'int' },
  { id: 'medicine', name: 'Medicine', ability: 'wis' },
  { id: 'nature', name: 'Nature', ability: 'int' },
  { id: 'perception', name: 'Perception', ability: 'wis' },
  { id: 'performance', name: 'Performance', ability: 'cha' },
  { id: 'persuasion', name: 'Persuasion', ability: 'cha' },
  { id: 'religion', name: 'Religion', ability: 'int' },
  { id: 'sleightOfHand', name: 'Sleight of Hand', ability: 'dex' },
  { id: 'stealth', name: 'Stealth', ability: 'dex' },
  { id: 'survival', name: 'Survival', ability: 'wis' },
];

export const SENSES = [
  { key: 'darkvision', name: 'Darkvision' },
  { key: 'blindsight', name: 'Blindsight' },
  { key: 'tremorsense', name: 'Tremorsense' },
  { key: 'truesight', name: 'Truesight' },
  { key: 'aethersense', name: 'Aethersense' },
];

export function defaultSenses() {
  return Object.fromEntries(SENSES.map(({ key }) => [key, { state: 'white', value: null }]));
}

export const SKILL_NAME_TO_ID = Object.fromEntries(
  SKILLS.flatMap((s) => [[s.name.toLowerCase(), s.id], [s.id.toLowerCase(), s.id]]),
);

export function abilityMod(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return 0;
  return Math.floor((n - 10) / 2);
}

function newId() {
  // no crypto dependency; stable enough for local docs
  return 'ch_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

/** Create an empty character document. */
export function createCharacter(overrides = {}) {
  const base = {
    schemaVersion: SCHEMA_VERSION,
    id: newId(),
    name: '',
    ruleset: RULESET_DEFAULT,
    editionBaseline: EDITION_BASELINE_DEFAULT,
    contentSources: ['XPHB', 'N1HB'], // 2024 baseline + N1 homebrew
    identity: {
      playerName: '', alignment: '', age: '', height: '', weight: '',
      eyes: '', skin: '', hair: '', size: null,
      appearance: '', backstory: '', backstoryPages: [], campaignNotes: '', campaignNotesPages: [],
      personalityTraits: '', ideals: '', bonds: '', flaws: '',
      alliesOrganizations: '', additionalFeaturesTraits: '', treasure: '', notes: '',
      species: null, // ContentRef + choices + appended
      background: null,
      symbol: '',
    },
    classes: [], // [{ ref, subclass, level, appended, spellcastingChoice, casterOverride, notes }]
    abilities: {
      scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, // base scores entered
      custom: [], // user-defined attributes: [{ id, name, score }]
      scoreSources: [], // provenance of applied adjustments
      appendedBonuses: [], // player-defined modifications
    },
    proficiencies: {
      skills: [], saves: [], saveExpertise: [], armor: [], weapons: [], tools: [], languages: [], expertise: [], appended: [],
      customSkills: [], // user-defined skills: [{ id, name, ability, proficient, expertise, notes }]
      customSaves: [], // user-defined saving throws: [{ id, name, ability, proficient, expertise, notes }]
      skillAbilityOverrides: {}, // per-skill governing-ability override: { skillId: 'str'|... }
      reliableTalent: {}, // per-skill Reliable Talent option: { skillKey: 'reliable' | 'default' }
      skillBonuses: {}, // per-skill custom bonus (number or dice expression): { skillKey: string }
      saveBonuses: {}, // per-saving-throw custom bonus (number or dice expression): { saveKey: string }
      halflingLuck: false, // reroll natural 1s on d20 rolls (Halfling Luck)
      jackOfAllTrades: false, guidance: false, skillBonus: 0, saveBonus: 0,
    },
    features: [], // [{ ref|null, snapshot|null, grantedBy, level, name, appended, notes }]
    feats: [],
    inventory: [], // [{ ref|null, snapshot|null, name, quantity, equipped, attuned, containerId, appended, notes }]
    currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    spells: {
      spellcastingClass: null, spellcastingAbility: null, spellsKnownTotal: null,
      known: [], prepared: [], alwaysPrepared: [], // spell refs (+ appended + snapshot)
      slots: {}, // { "1": { total, used }, ... } player-tracked; engine can compute totals
      additionalSlots: {}, // per-level extra slots added on top of class-derived slots
      enableAdditionalSpellLevels: false, // reveals controls for adding spell levels beyond 1-9
      additionalSpellLevels: [], // extra spell levels (10-99) added to the additional slots table
      notes: '',
    },
    hp: { maxOverride: null, bonusMax: 0, current: null, temp: 0, showConditionLabels: false, hitDiceSpent: {} },
    movement: { speed: null, climb: null, swim: null, fly: null, burrow: null, doubleSpeed: false, bonusSpeed: 0 },
    senses: defaultSenses(), // per-sense tri-state checkbox + range in feet: { darkvision: { state, value }, ... }
    deathSaves: { successes: 0, failures: 0 },
    resources: [], // trackables; [{ id, name, current, max, notes, resetOn: 'none' | 'short' | 'long' | 'dawn' }]
    attacks: [], // player-defined attacks; [{ name, bonus, damage, notes }]
    settings: structuredSettingsDefault(),
    derivedOverrides: {}, // user overrides always win; flagged, never block
    warningOverrides: [], // [{ flagId, ignored: true }] ignorable conflicts
    flags: [], // OUTPUT-only cache; not authoritative input
    provenance: {}, // OUTPUT-only cache
    inspiration: false,
    xp: 0,
    createdAt: null, updatedAt: null, appVersion: 'sheet-core@0.1.0',
  };
  return migrate({ ...base, ...overrides });
}

/** Forward-migrate a stored document. Never throws on unknown fields. */
export function migrate(doc) {
  if (!doc || typeof doc !== 'object') return createCharacter();
  const out = { ...doc };
  out.schemaVersion = SCHEMA_VERSION;
  // backfill required containers without discarding user data
  out.identity = { ...createCharacterSafeIdentity(), ...(doc.identity || {}) };
  const normalizeBioPages = (pages, fallback) => {
    const list = Array.isArray(pages) ? pages.map((page) => String(page ?? '')) : [];
    return list.length ? list : [String(fallback ?? '')];
  };
  out.identity.backstoryPages = normalizeBioPages(out.identity.backstoryPages, out.identity.backstory);
  out.identity.campaignNotesPages = normalizeBioPages(out.identity.campaignNotesPages, out.identity.campaignNotes);
  const rawAbilities = doc.abilities && typeof doc.abilities === 'object' ? doc.abilities : {};
  out.abilities = {
    scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...(rawAbilities.scores || {}) },
    custom: Array.isArray(rawAbilities.custom) ? rawAbilities.custom : [],
    scoreSources: rawAbilities.scoreSources || [],
    appendedBonuses: rawAbilities.appendedBonuses || [],
  };
  const usedAbilityIds = new Set(ABILITIES);
  out.abilities.custom = out.abilities.custom
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry, index) => {
      let id = String(entry.id ?? '').trim().replace(/[^A-Za-z0-9_-]/g, '_');
      if (!id || usedAbilityIds.has(id)) {
        let n = index + 1;
        while (usedAbilityIds.has(`attr-${n}`)) n += 1;
        id = `attr-${n}`;
      }
      usedAbilityIds.add(id);
      const score = entry.score == null || entry.score === '' ? 10 : Number(entry.score);
      return {
        id,
        name: String(entry.name || ''),
        score: Number.isFinite(score) ? score : 10,
      };
    });
  out.proficiencies = {
    skills: [], saves: [], armor: [], weapons: [], tools: [], languages: [], expertise: [], appended: [],
    customSkills: [], customSaves: [], skillAbilityOverrides: {}, reliableTalent: {}, skillBonuses: {}, saveBonuses: {}, halflingLuck: false, saveBonus: 0,
    ...(doc.proficiencies || {}),
  };
  if (!Array.isArray(out.proficiencies.customSkills)) out.proficiencies.customSkills = [];
  if (!Array.isArray(out.proficiencies.customSaves)) out.proficiencies.customSaves = [];
  if (out.proficiencies.skillAbilityOverrides == null || typeof out.proficiencies.skillAbilityOverrides !== 'object') out.proficiencies.skillAbilityOverrides = {};
  if (out.proficiencies.reliableTalent == null || typeof out.proficiencies.reliableTalent !== 'object' || Array.isArray(out.proficiencies.reliableTalent)) out.proficiencies.reliableTalent = {};
  if (out.proficiencies.skillBonuses == null || typeof out.proficiencies.skillBonuses !== 'object' || Array.isArray(out.proficiencies.skillBonuses)) out.proficiencies.skillBonuses = {};
  if (out.proficiencies.saveBonuses == null || typeof out.proficiencies.saveBonuses !== 'object' || Array.isArray(out.proficiencies.saveBonuses)) out.proficiencies.saveBonuses = {};
  out.classes = Array.isArray(doc.classes) ? doc.classes : [];
  out.features = Array.isArray(doc.features) ? doc.features : [];
  out.feats = Array.isArray(doc.feats) ? doc.feats : [];
  out.inventory = Array.isArray(doc.inventory) ? doc.inventory : [];
  out.spells = {
    known: [], prepared: [], alwaysPrepared: [], slots: {}, additionalSlots: {},
    enableAdditionalSpellLevels: false, additionalSpellLevels: [],
    ...(doc.spells || {}),
  };
  if (!Array.isArray(out.spells.additionalSpellLevels)) out.spells.additionalSpellLevels = [];
  out.hp = { maxOverride: null, bonusMax: 0, current: null, temp: 0, showConditionLabels: false, hitDiceSpent: {}, ...(doc.hp || {}) };
  out.movement = { speed: null, climb: null, swim: null, fly: null, burrow: null, doubleSpeed: false, bonusSpeed: 0, ...(doc.movement || {}) };
  const rawSenses = doc.senses && typeof doc.senses === 'object' && !Array.isArray(doc.senses) ? doc.senses : {};
  out.senses = { ...defaultSenses(), ...rawSenses };
  for (const { key } of SENSES) {
    const entry = out.senses[key];
    const state = entry && ['white', 'green', 'blue'].includes(entry.state) ? entry.state : 'white';
    const rawValue = entry && entry.value != null && entry.value !== '' ? Number(entry.value) : null;
    out.senses[key] = { state, value: rawValue != null && Number.isFinite(rawValue) && rawValue >= 0 ? rawValue : null };
  }
  out.deathSaves = { successes: 0, failures: 0, ...(doc.deathSaves || {}) };
  out.currency = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0, ...(doc.currency || {}) };
  out.resources = Array.isArray(doc.resources) ? doc.resources : [];
  out.attacks = Array.isArray(doc.attacks) ? doc.attacks : [];
  out.settings = mergeSheetSettings(doc.settings);
  out.derivedOverrides = doc.derivedOverrides || {};
  out.warningOverrides = Array.isArray(doc.warningOverrides) ? doc.warningOverrides : [];
  out.ruleset = doc.ruleset || RULESET_DEFAULT;
  out.editionBaseline = doc.editionBaseline || EDITION_BASELINE_DEFAULT;
  out.contentSources = Array.isArray(doc.contentSources) ? doc.contentSources : ['XPHB', 'N1HB'];
  return out;
}

function structuredSettingsDefault() {
  return {
    ...SHEET_SETTINGS_DEFAULT,
    initiative: { ...SHEET_SETTINGS_DEFAULT.initiative },
    abilityModifiers: { ...SHEET_SETTINGS_DEFAULT.abilityModifiers },
    globalModifiers: { ...SHEET_SETTINGS_DEFAULT.globalModifiers },
    showGlobalModifiers: { ...SHEET_SETTINGS_DEFAULT.showGlobalModifiers },
    hitDice: { ...SHEET_SETTINGS_DEFAULT.hitDice },
  };
}

function mergeSheetSettings(settings = {}) {
  const defaults = structuredSettingsDefault();
  const globalModifiers = { ...defaults.globalModifiers, ...(settings.globalModifiers || {}) };
  for (const key of GLOBAL_MODIFIER_KEYS) globalModifiers[key] = normalizeGlobalModifierList(globalModifiers[key]);
  return {
    ...defaults,
    ...settings,
    initiative: { ...defaults.initiative, ...(settings.initiative || {}) },
    abilityModifiers: { ...defaults.abilityModifiers, ...(settings.abilityModifiers || {}) },
    globalModifiers,
    showGlobalModifiers: { ...defaults.showGlobalModifiers, ...(settings.showGlobalModifiers || {}) },
    hitDice: { ...defaults.hitDice, ...(settings.hitDice || {}) },
  };
}

function createCharacterSafeIdentity() {
  return {
    playerName: '', alignment: '', age: '', height: '', weight: '', eyes: '', skin: '', hair: '', size: null,
    appearance: '', backstory: '', backstoryPages: [], campaignNotes: '', campaignNotesPages: [],
    personalityTraits: '', ideals: '', bonds: '', flaws: '',
    alliesOrganizations: '', additionalFeaturesTraits: '', treasure: '', notes: '', species: null, background: null, symbol: '',
  };
}

/** Minimal structural validation. Returns array of issues; never throws. */
export function validate(doc) {
  const issues = [];
  if (!doc || typeof doc !== 'object') return [{ code: 'not-object', message: 'document is not an object' }];
  if (!doc.id) issues.push({ code: 'missing-id', message: 'missing id' });
  for (const a of ABILITIES) {
    const s = doc.abilities && doc.abilities.scores ? doc.abilities.scores[a] : undefined;
    if (typeof s !== 'number' || s < 1 || s > 30) issues.push({ code: 'ability-range', message: `${a} score out of range`, value: s });
  }
  if (!Array.isArray(doc.classes) || doc.classes.length === 0) issues.push({ code: 'no-class', message: 'no class levels' });
  return issues;
}
