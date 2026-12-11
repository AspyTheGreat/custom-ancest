// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Derivation engine. Pure. Conservative: applies only unambiguous data;
// anything uncertain is FLAGGED, never blocking. User derivedOverrides win.
// Full rules-validation engine is a later phase (cl.6).
import { ABILITIES, SKILLS, SKILL_NAME_TO_ID, PROFICIENCY_BONUS_BY_LEVEL, abilityMod, migrate, normalizeGlobalModifierList } from './schema.js';

// Standard full-caster spell slot table (level -> slots per spell level 1..9). 2024 unchanged.
export const FULL_CASTER_SLOTS = [
  [], [2], [3], [4,2], [4,3], [4,3,2], [4,3,3], [4,3,3,1], [4,3,3,2], [4,3,3,3,1],
  [4,3,3,3,2], [4,3,3,3,2,1], [4,3,3,3,2,1], [4,3,3,3,2,1,1], [4,3,3,3,2,1,1],
  [4,3,3,3,2,1,1,1], [4,3,3,3,2,1,1,1], [4,3,3,3,2,1,1,1,1], [4,3,3,3,3,1,1,1,1],
  [4,3,3,3,3,2,1,1,1], [4,3,3,3,3,2,2,1,1],
];

const CASTER_PROGRESSION_FRACTION = {
  full: 1, artificer: 1, // artificer ~ half rounded up handled separately
  half: 0.5, '1/2': 0.5, pact: null, third: 1 / 3, '1/3': 1 / 3, none: 0, null: 0, undefined: 0,
};

export function totalLevel(character) {
  return (character.classes || []).reduce((n, c) => n + (Number(c.level) || 0), 0) || 1;
}

export function proficiencyBonus(character) {
  const rawCustom = character.settings && character.settings.proficiencyBonus;
  const custom = Number(rawCustom);
  if (rawCustom != null && rawCustom !== '' && Number.isFinite(custom) && custom >= 0) return custom;
  const lvl = Math.min(20, Math.max(1, totalLevel(character)));
  return PROFICIENCY_BONUS_BY_LEVEL[lvl - 1] ?? 2;
}

/** Effective ability scores = base + appended bonuses (+ resolved species/background appended bonuses handled upstream). */
export function effectiveScores(character) {
  const scores = { ...defaultScores(), ...((character.abilities && character.abilities.scores) || {}) };
  const bonuses = (character.abilities && character.abilities.appendedBonuses) || [];
  for (const b of bonuses) {
    if (b && b.ability && typeof b.value === 'number' && scores[b.ability] != null) scores[b.ability] += b.value;
  }
  return scores;
}

function defaultScores() { return { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }; }

export function numericModifierTotal(value) {
  return normalizeGlobalModifierList(value).reduce((sum, modifier) => {
    if (modifier.enabled === false) return sum;
    const raw = String(modifier.value ?? '').trim();
    const n = Number(raw);
    return Number.isFinite(n) ? sum + n : sum;
  }, 0);
}

export function diceModifierExpressions(value) {
  return normalizeGlobalModifierList(value)
    .filter((modifier) => modifier.enabled !== false)
    .map((modifier) => String(modifier.value ?? '').trim())
    .filter((expression) => expression && !Number.isFinite(Number(expression)));
}

export function allModifierExpressions(value) {
  return normalizeGlobalModifierList(value)
    .filter((modifier) => modifier.enabled !== false)
    .map((modifier) => String(modifier.value ?? '').trim())
    .filter(Boolean);
}

export function appendFormulaExpression(formula, expression) {
  const extra = String(expression || '').trim();
  if (!extra) return formula;
  const prefix = extra.startsWith('+') || extra.startsWith('-') ? '' : '+';
  return `${formula}${prefix}${extra}`;
}

export function abilityMods(scores) {
  const out = {};
  for (const a of ABILITIES) out[a] = abilityMod(scores[a]);
  return out;
}

function flag(id, message, extra = {}) { return { id, severity: extra.severity || 'warning', message, ...extra }; }

export function applyDerivedOverride(out, key, overrides, flags) {
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, key) && overrides[key] != null) {
    flags.push(flag(`override:${key}`, `${key} manually overridden`, { severity: 'info' }));
    return overrides[key];
  }
  return out;
}

/**
 * Derive a display view from a character + resolved compendium info.
 * `resolved` = { species, background, classes: [{entity, subclass, level}], features, ... } optional.
 */
export function derive(character, resolved = {}) {
  const flags = [];
  const overrides = character.derivedOverrides || {};
  const scores = effectiveScores(character);
  const mods = abilityMods(scores);
  const settings = character.settings || {};
  const abilityModifiers = settings.abilityModifiers || {};
  for (const ability of ABILITIES) {
    const bonus = Number(abilityModifiers[ability]);
    if (Number.isFinite(bonus)) mods[ability] += bonus;
  }
  const globalModifiers = settings.globalModifiers || {};
  const prof = proficiencyBonus(character);
  const level = totalLevel(character);

  // --- saving throws: proficiency from class.proficiency + character + appended
  const saveProf = new Set((character.proficiencies && character.proficiencies.saves || []).map((s) => s.toLowerCase()));
  const saveExpertise = new Set((character.proficiencies && character.proficiencies.saveExpertise || []).map((s) => s.toLowerCase()));
  for (const c of resolved.classes || []) {
    const ent = c.entity || c.class || null;
    if (ent && Array.isArray(ent.proficiency)) ent.proficiency.forEach((p) => saveProf.add(String(p).toLowerCase()));
    else if (c.ref && !ent) flags.push(flag('unresolved-class', `class ${c.ref.name || ''} unresolved; derived stats may be incomplete`));
  }
  const saveBonusRaw = Number(character.proficiencies && character.proficiencies.saveBonus);
  const saveBonus = (Number.isFinite(saveBonusRaw) ? saveBonusRaw : 0) + numericModifierTotal(globalModifiers.savingThrow);
  const savingThrows = {};
  for (const a of ABILITIES) {
    const expertise = saveExpertise.has(a);
    const proficient = saveProf.has(a) || expertise;
    savingThrows[a] = { mod: mods[a] + (expertise ? 2 * prof : (proficient ? prof : 0)) + saveBonus, proficient, expertise };
  }

  // --- skills
  const skillProf = new Set();
  const expertise = new Set();
  for (const s of (character.proficiencies && character.proficiencies.skills) || []) skillProf.add(normSkill(s));
  for (const s of (character.proficiencies && character.proficiencies.expertise) || []) expertise.add(normSkill(s));
  const jackOfAllTrades = !!(character.proficiencies && character.proficiencies.jackOfAllTrades);
  const skillBonusRaw = Number(character.proficiencies && character.proficiencies.skillBonus);
  const skillBonus = Number.isFinite(skillBonusRaw) ? skillBonusRaw : 0;
  // class starting proficiencies + background/species appended are conservatively included when explicitly listed
  for (const c of resolved.classes || []) {
    const ent = c.entity || null;
    const sp = ent && ent.startingProficiencies && ent.startingProficiencies.skills;
    // only fixed grants, not {choose} (choice handled by creator); avoids assuming choices
    if (Array.isArray(sp)) for (const g of sp) {
      if (g && typeof g === 'object' && !g.choose) for (const k of Object.keys(g)) if (g[k] === true) skillProf.add(normSkill(k));
    }
  }
  const abilityOverrides = (character.proficiencies && character.proficiencies.skillAbilityOverrides) || {};
  const skills = SKILLS.map((s) => {
    const exp = expertise.has(s.id);
    const proficient = skillProf.has(s.id) || exp;
    const originalAbility = s.ability; // default governing ability (rendered bold in dropdown)
    const ability = (abilityOverrides[s.id] && ABILITIES.includes(abilityOverrides[s.id])) ? abilityOverrides[s.id] : s.ability;
    const jackBonus = jackOfAllTrades && !proficient ? Math.floor(prof / 2) : 0;
    const bonus = mods[ability] + (proficient ? prof : 0) + (exp ? prof : 0) + jackBonus + skillBonus + numericModifierTotal(globalModifiers.skill);
    return { ...s, ability, originalAbility, proficient, expertise: exp, mod: bonus };
  });

  // --- combat
  // Requirement: AC defaults to 10 + Dex modifier unless edited directly; equipped armor is not auto-applied.
  const acDefault = 10 + mods.dex + (Number(globalModifiers.armorClass) || 0);
  const ac = applyDerivedOverride(acDefault, 'ac', overrides, flags);
  const initiativeSettings = settings.initiative || {};
  const initiativeBase = (initiativeSettings.addDex === false ? 0 : mods.dex)
    + (Number(initiativeSettings.modifier) || 0);
  const initiative = applyDerivedOverride(initiativeBase, 'initiative', overrides, flags);
  const speed = applyDerivedOverride(deriveSpeed(character, resolved), 'speed', overrides, flags);
  const hp = deriveHP(character, mods, resolved, flags);
  const passivePerception = 10 + (skills.find((s) => s.id === 'perception')?.mod ?? mods.wis);

  // compute acInfo shape for backward-compat (source no longer armor-derived)
  const acInfo = { ac: acDefault, base: acDefault, shield: 0, source: 'unarmored' };

  // --- proficiencies summary
  const proficiencies = {
    armor: collect(character, 'armor'), weapons: collect(character, 'weapons'), tools: collect(character, 'tools'),
    languages: collect(character, 'languages'), appended: (character.proficiencies && character.proficiencies.appended) || [],
    customSkills: (character.proficiencies && character.proficiencies.customSkills) || [],
  };

  // --- spellcasting
  const spellcasting = deriveSpellcasting(character, mods, prof, resolved, overrides, flags);

  // --- inventory
  const inventory = (character.inventory || []).map((i) => ({ ...i, quantity: Number(i.quantity) || 1 }));

  // ignorable conflicts (cl.6): user can mark flag id ignored
  const ignored = new Set((character.warningOverrides || []).filter((w) => w && w.ignored).map((w) => w.flagId));
  const visibleFlags = flags.filter((f) => !ignored.has(f.id));

  // --- other resources (up to 6 rendered slots)
  const resources = normalizeResources(character.resources);

  return {
    schemaVersion: character.schemaVersion,
    level, proficiencyBonus: prof,
    scores, mods, savingThrows, skills, passivePerception, resources,
    ac: { value: ac, ...acInfo }, initiative, speed,
    hp, inventory, proficiencies, spellcasting,
    inspiration: !!character.inspiration,
    deathSaves: character.deathSaves || { successes: 0, failures: 0 },
    currency: character.currency || {},
    features: character.features || [], feats: character.feats || [],
    identity: character.identity || {}, name: character.name || '',
    flags: visibleFlags, allFlags: flags, ignoredFlagIds: [...ignored],
    ruleset: character.ruleset, editionBaseline: character.editionBaseline,
  };
}

function normSkill(s) { return SKILL_NAME_TO_ID[String(s).toLowerCase()] || String(s); }
function nonNegativeInteger(value) { const n = Number(value); return Number.isInteger(n) && n > 0 ? n : 0; }

/** Materialize the same integer modifier used by sheet rolls for the VTT transaction. */
export function projectInitiative(character, { required = true } = {}) {
  const modifier = Math.trunc(Number(derive(migrate(character)).initiative));
  if (!Number.isSafeInteger(modifier) || modifier < -1000 || modifier > 1000) {
    if (required) throw new Error('The calculated initiative modifier must be between −1000 and 1000.');
    if (!Object.hasOwn(character.combat ?? {}, 'initiativeModifier')) return character;
    const { initiativeModifier, ...combat } = character.combat;
    return { ...character, combat };
  }
  return { ...character, combat: { ...character.combat, initiativeModifier: modifier } };
}

function normalizeResources(resources) {
  const arr = Array.isArray(resources) ? resources : [];
  // at least 2 default slots; render as many as the user has added (no hard cap; add one by one)
  const count = Math.max(2, arr.length);
  const out = [];
  for (let i = 0; i < count; i++) {
    const r = arr[i] || {};
    const resetOn = r.resetOn === 'short' || r.resetOn === 'long' ? r.resetOn : 'none';
    out.push({ id: r.id || `res${i + 1}`, name: r.name || '', current: r.current ?? '', max: r.max ?? '', notes: r.notes || '', maxSource: r.maxSource ?? null, resetOn });
  }
  return out;
}
function collect(character, key) { return (character.proficiencies && character.proficiencies[key]) || []; }

function deriveSpeed(character, resolved) {
  const species = resolved.species || null;
  if (species && species.speed != null) {
    if (typeof species.speed === 'number') return species.speed;
    if (typeof species.speed === 'object' && species.speed.walk != null) return species.speed.walk;
  }
  return 30; // default; flagged elsewhere if species unresolved
}

function deriveHP(character, mods, resolved, flags) {
  const classes = resolved.classes && resolved.classes.length ? resolved.classes : character.classes || [];
  let maxComputed = null;
  if (classes.length) {
    let total = 0;
    let ok = true;
    let first = true;
    for (const c of classes) {
      const ent = c.entity || null;
      const savedFaces = Number(c.hitDiceFaces);
      const faces = Number.isInteger(savedFaces) && savedFaces >= 2
        ? savedFaces
        : (ent && ent.hd && ent.hd.faces ? ent.hd.faces : null);
      const lv = Number(c.level) || 0;
      if (!faces || !lv) { ok = false; break; }
      // first level max die; subsequent average; + CON each level
      total += (first ? faces : Math.floor(faces / 2) + 1) + mods.con;
      total += (lv - (first ? 1 : 0)) * (Math.floor(faces / 2) + 1 + mods.con);
      first = false;
    }
    if (ok) maxComputed = Math.max(1, total);
    else flags.push(flag('hp-incomplete', 'hit dice incomplete for some classes; HP max not fully derived'));
  }
  const hp = character.hp || {};
  const override = hp.maxOverride == null ? null : Number(hp.maxOverride);
  const maxBase = Number.isFinite(override) ? override : maxComputed;
  const bonusRaw = Number(hp.bonusMax);
  const bonusMax = Number.isFinite(bonusRaw) ? Math.max(0, bonusRaw) : 0;
  const max = maxBase == null ? (bonusMax ? bonusMax : null) : maxBase + bonusMax;
  const current = hp.current != null ? hp.current : max;
  const temp = hp.temp || 0;
  return { max, maxBase, bonusMax, current, temp, computed: maxComputed, hitDiceTotal: classes.reduce((n, c) => n + (Number(c.level) || 0), 0) };
}

function deriveSpellcasting(character, mods, prof, resolved, overrides, flags) {
  const spellClasses = (resolved.classes || []).filter((c) => (c.entity || {}).spellcastingAbility);
  let spellcastingAbility = (character.spells && character.spells.spellcastingAbility) || null;
  if (!spellcastingAbility && spellClasses.length) spellcastingAbility = spellClasses[0].entity.spellcastingAbility;
  const abilityModVal = spellcastingAbility ? (mods[spellcastingAbility] ?? 0) : 0;

  // spellcasting level for slot computation (full-caster simple case)
  let castingLevel = 0;
  if (spellClasses.length) {
    castingLevel = spellClasses.reduce((n, c) => n + (Number(c.level) || 0), 0);
  } else if (character.spells && character.spells.known && character.spells.known.length) {
    castingLevel = totalLevel(character);
    flags.push(flag('spellcasting-inferred', 'spellcasting class not resolved; slots estimated'));
  }
  let slots = computeSlots(castingLevel, spellClasses);
  // merge player-tracked used counts + per-level additional slots
  const tracked = (character.spells && character.spells.slots) || {};
  const additionalSlots = (character.spells && character.spells.additionalSlots) || {};
  slots = slots.map((s, i) => {
    const key = String(i); const t = tracked[key] || tracked[s.level] || {};
    const used = Number(t.used) || 0;
    if (s.level === 0) return { ...s, used, totalTracked: t.total != null ? t.total : s.total };
    const classTotal = t.total != null ? nonNegativeInteger(t.total) : nonNegativeInteger(s.total);
    const additional = nonNegativeInteger(additionalSlots[s.level]);
    return { ...s, used, classTotal, additional, totalTracked: classTotal + additional };
  });

  const globalModifiers = character.settings && character.settings.globalModifiers || {};
  let spellSaveDC = 8 + prof + abilityModVal + numericModifierTotal(globalModifiers.spellSaveDc);
  let spellAttackBonus = prof + abilityModVal + numericModifierTotal(globalModifiers.magicAttack);
  spellSaveDC = applyDerivedOverride(spellSaveDC, 'spellSaveDc', overrides, flags);
  spellAttackBonus = applyDerivedOverride(spellAttackBonus, 'spellAttack', overrides, flags);

  return {
    hasSpellcasting: !!spellcastingAbility || (character.spells && character.spells.known.length > 0),
    spellcastingClass: (character.spells && character.spells.spellcastingClass) || (spellClasses[0] && spellClasses[0].entity.name) || null,
    spellcastingAbility, spellSaveDC, spellAttackBonus, castingLevel, slots,
    known: (character.spells && character.spells.known) || [],
    prepared: (character.spells && character.spells.prepared) || [],
    alwaysPrepared: (character.spells && character.spells.alwaysPrepared) || [],
  };
}

function computeSlots(castingLevel, spellClasses) {
  // prototype: full-caster table; non-caster => empty; pact => warlock slots flagged simple
  const lvl = Math.min(20, Math.max(0, castingLevel));
  const isPactOnly = spellClasses.length && spellClasses.every((c) => (c.entity.casterProgression === 'pact'));
  if (isPactOnly) {
    const pactLevel = lvl;
    const slotLevel = pactLevel >= 17 ? 5 : pactLevel >= 11 ? 4 : pactLevel >= 5 ? 3 : pactLevel >= 2 ? 2 : 1;
    const count = pactLevel >= 17 ? 4 : pactLevel >= 11 ? 3 : pactLevel >= 2 ? 2 : pactLevel >= 1 ? 1 : 0;
    return [0,1,2,3,4,5,6,7,8,9].map((l) => ({ level: l, total: l === slotLevel ? count : 0, used: 0 }));
  }
  const row = FULL_CASTER_SLOTS[lvl] || [];
  return [0,1,2,3,4,5,6,7,8,9].map((l) => ({ level: l, total: l === 0 ? null : (row[l - 1] || 0), used: 0 }));
}
