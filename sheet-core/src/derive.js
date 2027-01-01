// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Derivation engine. Pure. Conservative: applies only unambiguous data;
// anything uncertain is FLAGGED, never blocking. User derivedOverrides win.
// Full rules-validation engine is a later phase (cl.6).
import { ABILITIES, SKILLS, SKILL_NAME_TO_ID, PROFICIENCY_BONUS_BY_LEVEL, abilityMod, migrate, normalizeGlobalModifierList } from './schema.js';
import { resourceMaxForCharacter } from './resource-level.js';
import {
  FULL_CASTER_SLOTS,
  isCasterOverride,
  normalizeSlotProgression,
  extractClassSlotProgression,
  progressionHasSlots,
  normalizeCasterProgressionType,
  slotRowForProgression,
  fullCasterSlotRow,
  pactSlotRow,
  casterOverrideSlotRow,
  slotRowFromCasterProgression,
  casterLevelContributionForProgression,
  casterLevelContributionForOverride,
} from './class-progression.js';

export { FULL_CASTER_SLOTS, N1HB_PACT_SLOTS, CASTER_OVERRIDE_FRACTION } from './class-progression.js';

function casterOverrideFor(classEntry) {
  const raw = classEntry && (classEntry.casterOverride ?? (classEntry.entity && classEntry.entity.casterOverride));
  return raw && isCasterOverride(raw) ? raw : null;
}

function classSlotProgression(classEntry) {
  const direct = normalizeSlotProgression(
    (classEntry && classEntry.slotProgression)
    ?? (classEntry && classEntry.entity && classEntry.entity.slotProgression),
  );
  if (direct) return direct;
  const entity = (classEntry && classEntry.entity)
    || (classEntry && classEntry.snapshot)
    || (classEntry && classEntry.ref && classEntry.ref.snapshot)
    || null;
  const extracted = extractClassSlotProgression(entity);
  return extracted ? normalizeSlotProgression(extracted) : null;
}

function classProgressionType(classEntry) {
  const raw = (classEntry && classEntry.casterProgression)
    ?? (classEntry && classEntry.entity && classEntry.entity.casterProgression)
    ?? (classEntry && classEntry.ref && classEntry.ref.snapshot && classEntry.ref.snapshot.casterProgression);
  const normalized = normalizeCasterProgressionType(raw);
  if (normalized) return normalized;
  const progression = classSlotProgression(classEntry);
  if (progression && progressionHasSlots(progression)) return 'full';
  const ability = classEntry && classEntry.entity && classEntry.entity.spellcastingAbility;
  return ability ? 'full' : null;
}

function classUsesPactMagic(classEntry) {
  const override = casterOverrideFor(classEntry);
  if (override) return override === 'pact';
  return classProgressionType(classEntry) === 'pact';
}

function classIsSlotCaster(classEntry) {
  if (casterOverrideFor(classEntry)) return true;
  const progression = classSlotProgression(classEntry);
  if (progression && progressionHasSlots(progression)) return true;
  const type = classProgressionType(classEntry);
  return !!type && type !== 'none' && type !== 'noncaster' && type !== 'non-caster';
}

function casterLevelContribution(classEntry) {
  const level = Math.max(0, Number(classEntry && classEntry.level) || 0);
  const override = casterOverrideFor(classEntry);
  if (override) return casterLevelContributionForOverride(override, level);
  const type = classProgressionType(classEntry);
  return type && type !== 'none' ? casterLevelContributionForProgression(type, level) : 0;
}

function fullCasterLevelForRow(row) {
  if (!Array.isArray(row) || row.length === 0) return null;
  const index = FULL_CASTER_SLOTS.findIndex((candidate) => (
    candidate.length === row.length && candidate.every((count, i) => count === (row[i] || 0))
  ));
  return index >= 0 ? index : null;
}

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
  const customAbilities = ((character.abilities && character.abilities.custom) || [])
    .filter((entry) => entry && entry.id != null && String(entry.id).trim() && !ABILITIES.includes(String(entry.id)))
    .map((entry) => {
      const id = String(entry.id);
      if (Object.prototype.hasOwnProperty.call(mods, id)) return null;
      const score = entry.score == null || entry.score === '' ? NaN : Number(entry.score);
      const normalizedScore = Number.isFinite(score) ? score : 10;
      const bonus = Number(abilityModifiers[id]);
      const mod = abilityMod(normalizedScore) + (Number.isFinite(bonus) ? bonus : 0);
      scores[id] = normalizedScore;
      mods[id] = mod;
      return { id, name: String(entry.name || ''), score: normalizedScore, mod };
    })
    .filter(Boolean);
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
  const saveBonuses = (character.proficiencies && character.proficiencies.saveBonuses) || {};
  const savingThrows = {};
  for (const a of ABILITIES) {
    const expertise = saveExpertise.has(a);
    const proficient = saveProf.has(a) || expertise;
    const customBonus = numericSkillBonus(saveBonuses[a]);
    savingThrows[a] = { mod: mods[a] + (expertise ? 2 * prof : (proficient ? prof : 0)) + saveBonus + customBonus, proficient, expertise };
  }
  const customAbilityIds = new Set(customAbilities.map((entry) => entry.id));
  const isAttributeSave = (cs) => !!(cs && (
    cs.source === 'attribute'
    || (cs.source == null && customAbilityIds.has(String(cs.ability ?? '')))
  ));
  const customSavingThrows = ((character.proficiencies && character.proficiencies.customSaves) || [])
    .map((cs, index) => ({ cs, index, attributeSave: isAttributeSave(cs) }))
    .sort((a, b) => {
      if (a.attributeSave !== b.attributeSave) return a.attributeSave ? -1 : 1;
      return a.index - b.index;
    })
    .map(({ cs, index }) => {
      const rawId = cs && cs.id != null && String(cs.id) ? String(cs.id) : String(index);
      const key = `custom-${rawId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
      const ability = cs && Object.prototype.hasOwnProperty.call(mods, cs.ability) ? cs.ability : 'str';
      const expertise = !!(cs && cs.expertise);
      const proficient = !!(cs && (cs.proficient || expertise));
      const customBonus = numericSkillBonus(saveBonuses[key]);
      return {
        ...cs,
        id: rawId,
        sourceIndex: index,
        key,
        name: String((cs && cs.name) || ''),
        ability,
        proficient,
        expertise,
        mod: (mods[ability] ?? 0) + (expertise ? 2 * prof : (proficient ? prof : 0)) + saveBonus + customBonus,
      };
    });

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
  const customSkillBonuses = (character.proficiencies && character.proficiencies.skillBonuses) || {};
  const skills = SKILLS.map((s) => {
    const exp = expertise.has(s.id);
    const proficient = skillProf.has(s.id) || exp;
    const originalAbility = s.ability; // default governing ability (rendered bold in dropdown)
    const ability = (abilityOverrides[s.id] && Object.prototype.hasOwnProperty.call(mods, abilityOverrides[s.id])) ? abilityOverrides[s.id] : s.ability;
    const jackBonus = jackOfAllTrades && !proficient ? Math.floor(prof / 2) : 0;
    const customBonus = numericSkillBonus(customSkillBonuses[s.id]);
    const bonus = mods[ability] + (proficient ? prof : 0) + (exp ? prof : 0) + jackBonus + skillBonus + customBonus + numericModifierTotal(globalModifiers.skill);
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
    customSaves: (character.proficiencies && character.proficiencies.customSaves) || [],
  };

  // --- spellcasting
  const spellcasting = deriveSpellcasting(character, mods, prof, resolved, overrides, flags);

  // --- inventory
  const inventory = (character.inventory || []).map((i) => ({ ...i, quantity: Number(i.quantity) || 1 }));

  // ignorable conflicts (cl.6): user can mark flag id ignored
  const ignored = new Set((character.warningOverrides || []).filter((w) => w && w.ignored).map((w) => w.flagId));
  const visibleFlags = flags.filter((f) => !ignored.has(f.id));

  // --- other resources (up to 6 rendered slots)
  const resources = normalizeResources(character, character.resources, prof);

  return {
    schemaVersion: character.schemaVersion,
    level, proficiencyBonus: prof,
    scores, mods, customAbilities, savingThrows, customSavingThrows, skills, passivePerception, resources,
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
// Per-skill custom bonus: plain numbers modify the derived modifier; dice expressions are appended to the roll.
function numericSkillBonus(value) { const n = Number(String(value ?? '').trim()); return Number.isFinite(n) ? n : 0; }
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

function normalizeResources(character, resources, prof) {
  const arr = Array.isArray(resources) ? resources : [];
  // at least 2 default slots; render as many as the user has added (no hard cap; add one by one)
  const count = Math.max(2, arr.length);
  const out = [];
  for (let i = 0; i < count; i++) {
    const r = arr[i] || {};
    const resetOn = r.resetOn === 'short' || r.resetOn === 'long' || r.resetOn === 'dawn' ? r.resetOn : 'none';
    const maxSource = r.maxSource || null;
    const resolvedMax = resourceMaxForCharacter(character, r, prof);
    const max = resolvedMax == null ? '' : resolvedMax;
    out.push({ id: r.id || `res${i + 1}`, name: r.name || '', current: r.current ?? '', max, notes: r.notes || '', maxSource, resetOn });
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
  const resolvedClasses = resolved.classes || [];
  const spellClasses = resolvedClasses.filter((c) => (c.entity || {}).spellcastingAbility);
  const slotClasses = resolvedClasses.filter(classIsSlotCaster);
  let spellcastingAbility = (character.spells && character.spells.spellcastingAbility) || null;
  if (!spellcastingAbility && spellClasses.length) spellcastingAbility = spellClasses[0].entity.spellcastingAbility;
  const abilityModVal = spellcastingAbility ? (mods[spellcastingAbility] ?? 0) : 0;

  // Effective caster level for display/context; shared-pool overrides use their caster-level contribution.
  let castingLevel = 0;
  if (slotClasses.length) {
    const pact = slotClasses.filter(classUsesPactMagic);
    const shared = slotClasses.filter((c) => !classUsesPactMagic(c));
    let sharedLevel = 0;
    if (shared.length === 1) {
      const only = shared[0];
      const matched = fullCasterLevelForRow(singleClassSlotRow(only));
      sharedLevel = matched != null ? matched : casterLevelContribution(only);
    } else if (shared.length > 1) {
      sharedLevel = shared.reduce((n, c) => n + casterLevelContribution(c), 0);
    }
    castingLevel = sharedLevel
      + pact.reduce((n, c) => n + Math.max(0, Number(c && c.level) || 0), 0);
  } else if (character.spells && character.spells.known && character.spells.known.length) {
    const resolvedIncomplete = resolvedClasses.length === 0
      || resolvedClasses.every((c) => !c.entity && !classSlotProgression(c));
    if (resolvedIncomplete) {
      castingLevel = totalLevel(character);
      flags.push(flag('spellcasting-inferred', 'spellcasting class not resolved; slots estimated'));
    }
  }
  let slots = computeSlots(slotClasses, additionalSpellLevels(character));
  // merge player-tracked used counts + per-level additional slots
  const tracked = (character.spells && character.spells.slots) || {};
  const additionalSlots = (character.spells && character.spells.additionalSlots) || {};
  slots = slots.map((s) => {
    const t = tracked[s.level] || tracked[String(s.level)] || {};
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
    hasSpellcasting: !!spellcastingAbility || slotClasses.length > 0 || (character.spells && character.spells.known.length > 0),
    spellcastingClass: (character.spells && character.spells.spellcastingClass) || (spellClasses[0] && spellClasses[0].entity.name) || null,
    spellcastingAbility, spellSaveDC, spellAttackBonus, castingLevel, slots,
    known: (character.spells && character.spells.known) || [],
    prepared: (character.spells && character.spells.prepared) || [],
    alwaysPrepared: (character.spells && character.spells.alwaysPrepared) || [],
  };
}

function addSlotRows(a, b) {
  const out = [];
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) out.push((a[i] || 0) + (b[i] || 0));
  return out;
}

function additionalSpellLevels(character) {
  const spells = (character && character.spells) || {};
  const levels = new Set();
  const configured = Array.isArray(spells.additionalSpellLevels) ? spells.additionalSpellLevels : [];
  for (const raw of configured) {
    const level = Number(raw);
    if (Number.isInteger(level) && level > 9 && level <= 99) levels.add(level);
  }
  if (spells.additionalSlots && typeof spells.additionalSlots === 'object') {
    for (const key of Object.keys(spells.additionalSlots)) {
      const level = Number(key);
      if (Number.isInteger(level) && level > 9 && level <= 99) levels.add(level);
    }
  }
  return [...levels].sort((a, b) => a - b);
}

function singleClassSlotRow(classEntry) {
  const level = Math.max(0, Number(classEntry && classEntry.level) || 0);
  if (level <= 0) return [];
  const override = casterOverrideFor(classEntry);
  if (override) return casterOverrideSlotRow(override, level);
  const progression = classSlotProgression(classEntry);
  if (progression) return slotRowForProgression(progression, level);
  return slotRowFromCasterProgression(classProgressionType(classEntry), level);
}

function computeSlots(slotClasses, extraLevels = []) {
  const shared = [];
  const pact = [];
  for (const classEntry of slotClasses) {
    if (classUsesPactMagic(classEntry)) {
      pact.push(classEntry);
      continue;
    }
    const override = casterOverrideFor(classEntry);
    const type = classProgressionType(classEntry);
    if (override || (type && type !== 'none')) shared.push(classEntry);
  }

  // A single non-pact caster uses its class table or override directly. Multiple
  // shared casters combine rounded class-level contributions on the full-caster table.
  let sharedRow = [];
  if (shared.length === 1) {
    sharedRow = singleClassSlotRow(shared[0]);
  } else if (shared.length > 1) {
    const effectiveLevel = shared.reduce((total, classEntry) => total + casterLevelContribution(classEntry), 0);
    sharedRow = fullCasterSlotRow(effectiveLevel);
  }

  // Pact Magic slots are independent of the shared Spellcasting pool; add their
  // counts into the same per-spell-level totals (separate recovery is not modeled).
  let pactRow = [];
  for (const classEntry of pact) {
    const level = Math.max(0, Number(classEntry && classEntry.level) || 0);
    let row;
    if (casterOverrideFor(classEntry) === 'pact') {
      row = casterOverrideSlotRow('pact', level);
    } else {
      const progression = classSlotProgression(classEntry);
      row = progression ? slotRowForProgression(progression, level) : pactSlotRow(level);
    }
    pactRow = addSlotRows(pactRow, row);
  }

  const row = addSlotRows(sharedRow, pactRow);
  const levels = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  for (let level = 10; level <= Math.min(row.length, 99); level++) levels.add(level);
  for (const level of extraLevels) {
    if (Number.isInteger(level) && level > 9 && level <= 99) levels.add(level);
  }
  return [...levels].sort((a, b) => a - b).map((level) => ({
    level,
    total: level === 0 ? null : (row[level - 1] || 0),
    used: 0,
  }));
}
