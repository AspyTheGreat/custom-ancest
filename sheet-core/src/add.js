// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Adding compendium entries to a character during creation.
// Stores a reference (ContentRef), never copies compendium text; never modifies compendium.
// Ineligible-anyway => appropriate flag stored in character JSON; never blocks.
import { featureKeyOf, keyOf, snapshot } from './content-ref.js';
import { renderEntries } from './render.js';
import { derive } from './derive.js';
import { extractClassSlotProgression } from './class-progression.js';
import { normalizeMaxByLevel, resourceMaxForCharacter } from './resource-level.js';

// compendium kind -> where it goes on the character + display label
export const ADD_TARGETS = {
  class: { target: 'classes', label: 'Class' },
  subclass: { target: 'classes.subclass', label: 'Subclass' },
  classfeature: { target: 'features', label: 'Class Feature' },
  subclassfeature: { target: 'features', label: 'Subclass Feature' },
  optionalfeature: { target: 'features', label: 'Optional Feature' },
  feat: { target: 'feats', label: 'Feat' },
  item: { target: 'inventory', label: 'Item' },
  baseitem: { target: 'inventory', label: 'Base Item' },
  spell: { target: 'spells.known', label: 'Spell' },
  race: { target: 'identity.species', label: 'Race/Species' },
  subrace: { target: 'identity.species', label: 'Subrace' },
  background: { target: 'identity.background', label: 'Background' },
};

export function addTargetFor(kind) { return ADD_TARGETS[kind] || { target: 'features', label: kind }; }

export function hasMartialWeaponProficiency(character) {
  return Array.isArray(character?.proficiencies?.weapons)
    && character.proficiencies.weapons.some(value => ['martial', 'martial weapon', 'martial weapons'].includes(String(value).trim().toLowerCase()));
}

/** Build a ContentRef from a compendium entry. */
export function refFromEntry(entry, kind) {
  const isFeature = kind === 'classfeature' || kind === 'subclassfeature';
  return {
    type: kind,
    name: entry.name || '',
    source: entry.source || '',
    mode: 'reference',
    // Class/subclass features can share a name (e.g. Ability Score Improvement); level and owner
    // must be part of the identity so each imported feature is stored as its own entry.
    key: isFeature && entry.className ? featureKeyOf(entry, kind) : keyOf(entry),
    appended: [],
  };
}

function sameRef(a, b) {
  return a && b && (a.key && b.key ? a.key === b.key : keyOf(a) === keyOf(b));
}

/**
 * addEntryToCharacter(character, kind, entryOrRef, opts)
 *  opts.contentRef: use a ready ContentRef
 *  opts.snapshot: store homebrew snapshot instead of reference (cl.5)
 *  opts.eligibility: eligibility result {status,...}; if status==='ineligible' => addedWhileIneligible flag
 * Returns { character, added, duplicate, target, flagged }. Never throws; never mutates input compendium; clones character.
 */
export function addEntryToCharacter(character, kind, entryOrRef, opts = {}) {
  const c = clone(character || {});
  const targetInfo = addTargetFor(kind);
  const ref = opts.contentRef || (opts.snapshot ? snapshot(kind, entryOrRef) : (entryOrRef && entryOrRef.type && entryOrRef.mode ? entryOrRef : refFromEntry(entryOrRef || {}, kind)));
  const flagged = !!(opts.eligibility && opts.eligibility.status === 'ineligible');
  const record = buildRecord(kind, ref, opts, flagged);
  const target = targetInfo.target;

  let duplicate = false;

  if (target === 'classes') {
    c.classes = c.classes || [];
    const classEntity = classEntityFrom(entryOrRef);
    const casterProgression = classEntity && typeof classEntity.casterProgression === 'string'
      ? classEntity.casterProgression
      : null;
    const slotProgression = extractClassSlotProgression(classEntity);
    const existing = c.classes.find((x) => sameRef(x.ref, ref));
    if (!existing) {
      const classEntry = { ref, subclass: null, level: opts.level ?? 1, appended: [], notes: '' };
      if (casterProgression) classEntry.casterProgression = casterProgression;
      if (slotProgression) classEntry.slotProgression = slotProgression;
      c.classes.push(classEntry);
    } else {
      duplicate = true;
      // Importing a class again should not reduce progress made on the sheet.
      if (opts.level != null) existing.level = Math.max(Number(existing.level) || 1, Number(opts.level) || 1);
      if (casterProgression && !existing.casterProgression) existing.casterProgression = casterProgression;
      if (slotProgression && !existing.slotProgression) existing.slotProgression = slotProgression;
    }
  } else if (target === 'classes.subclass') {
    c.classes = c.classes || [];
    // attach subclass to matching class if provided; otherwise note separately
    const cls = opts.className
      ? c.classes.find((x) => (
        ((x.ref && x.ref.name) || '').toLowerCase() === String(opts.className).toLowerCase()
        && (!opts.classSource || ((x.ref && x.ref.source) || '').toLowerCase() === String(opts.classSource).toLowerCase())
      )) || c.classes.find((x) => ((x.ref && x.ref.name) || '').toLowerCase() === String(opts.className).toLowerCase())
      : c.classes[c.classes.length - 1];
    if (cls) {
      duplicate = sameRef(cls.subclass, ref);
      cls.subclass = ref;
      if (opts.level != null) cls.level = Math.max(Number(cls.level) || 1, Number(opts.level) || 1);
    } else {
      c.classes.push({ ref: opts.classRef || null, subclass: ref, level: opts.level ?? 1, appended: [], notes: '' });
    }
  } else if (target === 'features') {
    c.features = c.features || [];
    const isClassFeature = kind === 'classfeature' || kind === 'subclassfeature';
    const exists = c.features.some((x) => sameRef(x.ref, ref)
      || (!isClassFeature && x.name && x.name === ref.name && x.source === ref.source));
    if (!exists) {
      c.features.push(record);
      appendResources(c, resourcesFromFeature(entryOrRef, opts.notes), 'feat');
    } else duplicate = true;
    if (isJackOfAllTrades(record.name || ref.name, entryOrRef)) {
      c.proficiencies = c.proficiencies || {};
      c.proficiencies.jackOfAllTrades = true;
    }
  } else if (target === 'feats') {
    c.feats = c.feats || [];
    if (!c.feats.some((x) => sameRef(x.ref, ref))) c.feats.push(record); else duplicate = true;
    if (isJackOfAllTrades(record.name || ref.name, entryOrRef)) {
      c.proficiencies = c.proficiencies || {};
      c.proficiencies.jackOfAllTrades = true;
    }
  } else if (target === 'inventory') {
    c.inventory = c.inventory || [];
    c.inventory.push({ ...record, quantity: opts.quantity ?? 1, equipped: false, attuned: false, containerId: null });
    appendResources(c, resourcesFromItem(entryOrRef), 'item');
    appendImportedAttack(c, kind, entryOrRef);
  } else if (target === 'spells.known') {
    c.spells = c.spells || { known: [], prepared: [], alwaysPrepared: [], slots: {} };
    c.spells.known = c.spells.known || [];
    // track spell level (for grouping) + snapshot (spell description/fields); ContentRef retained
    if (record.level == null && kind === 'spell' && entryOrRef && typeof entryOrRef === 'object' && entryOrRef.level != null) record.level = entryOrRef.level;
    const spellSnap = record.snapshot || spellSnapshot(kind, entryOrRef, ref);
    if (!c.spells.known.some((x) => sameRef(x.ref, ref) || keyOf(x) === ref.key)) {
      c.spells.known.push({ ...record, snapshot: spellSnap });
      appendImportedAttack(c, kind, entryOrRef);
    } else duplicate = true;
  } else if (target === 'identity.species') {
    c.identity = c.identity || {}; c.identity.species = ref;
    // importing a race/species (incl. custom ancestry): pull ALL of its abilities into Features & Traits
    c.features = c.features || [];
    for (const feat of featuresFromRace(entryOrRef, kind)) {
      const dup = c.features.some((x) => x.name === feat.name && (x.grantedBy || '') === (feat.grantedBy || ''));
      if (!dup) c.features.push(feat);
    }
    // limited-use race abilities -> trackable resources (current + max filled; reset info in notes)
    appendResources(c, resourcesFromRace(entryOrRef, kind), 'race');
    if (raceHasHalflingLuck(entryOrRef, kind)) {
      c.proficiencies = c.proficiencies || {};
      c.proficiencies.halflingLuck = true;
    }
  } else if (target === 'identity.background') {
    c.identity = c.identity || {}; c.identity.background = ref;
  }

  return { character: c, added: true, duplicate, target, flagged };
}

function appendImportedAttack(character, kind, entryOrRef) {
  const entity = entryOrRef && typeof entryOrRef === 'object'
    ? (entryOrRef.mode ? entryOrRef.snapshot : entryOrRef)
    : null;
  if (!entity || typeof entity !== 'object') return;

  const weapon = (kind === 'item' || kind === 'baseitem')
    && entity.weaponCategory
    && typeof entity.dmg1 === 'string'
    && /\d*d\d+/i.test(entity.dmg1);
  const spellAttack = kind === 'spell' && (
    (Array.isArray(entity.spellAttack) && entity.spellAttack.length > 0)
    || (typeof entity.spellAttack === 'string' && entity.spellAttack.length > 0)
  );
  const saveAttribute = kind === 'spell' ? spellSaveAttribute(entity.savingThrow) : null;
  if (!weapon && !spellAttack && !saveAttribute) return;

  character.attacks = Array.isArray(character.attacks) ? character.attacks : [];
  if (weapon) {
    const category = String(entity.weaponCategory).toLowerCase();
    const attribute = weaponAttribute(character, entity);
    const attackBonus = signedBonus(entity.bonusWeaponAttack ?? entity.bonusWeapon);
    const damageBonus = signedBonus(entity.bonusWeaponDamage ?? entity.bonusWeapon);
    character.attacks.push({
      name: entity.name || 'Weapon',
      attackRoll: '1d20',
      attribute,
      range: entity.range || '',
      proficient: weaponProficient(character, category, entity.name),
      critRange: 20,
      additionalBonuses: attackBonus ? [{ enabled: true, value: attackBonus }] : [],
      damages: [{
        roll: entity.dmg1,
        type: weaponDamageType(entity.dmgType),
        attribute,
        additionalModifier: damageBonus,
        criticalDamage: '',
      }],
      savingThrow: false,
      saveAttribute: 'none',
      dcAttribute: 'spell',
      saveEffect: '',
      description: '',
    });
    return;
  }

  const damageTypes = Array.isArray(entity.damageInflict) ? entity.damageInflict : [];
  const damages = spellDamageRolls(entity.entries).map((roll, index) => ({
    roll,
    type: String(damageTypes[index] || damageTypes[0] || ''),
    attribute: 'none',
    additionalModifier: '',
    criticalDamage: '',
  }));
  character.attacks.push({
    name: entity.name || 'Spell',
    attackRoll: '1d20',
    attackRollEnabled: spellAttack,
    attackSource: 'spell',
    attribute: 'spell',
    range: spellRange(entity.range),
    proficient: spellAttack,
    critRange: 20,
    additionalBonuses: [],
    damages,
    savingThrow: !!saveAttribute,
    saveAttribute: saveAttribute || 'none',
    dcAttribute: 'spell',
    saveEffect: '',
    description: '',
  });
}

function weaponProficient(character, category, name) {
  const proficiencies = Array.isArray(character.proficiencies?.weapons)
    ? character.proficiencies.weapons.map(value => String(value).trim().toLowerCase())
    : [];
  const weaponName = String(name || '').trim().toLowerCase();
  return hasMartialWeaponProficiency(character)
    || proficiencies.some(value => value === 'all' || value === 'all weapons'
    || value === category || value === `${category} weapons` || value === weaponName);
}

function weaponAttribute(character, weapon) {
  const properties = Array.isArray(weapon.property) ? weapon.property.map(value => String(value).toUpperCase()) : [];
  if (String(weapon.type).toUpperCase() === 'R') return 'dex';
  if (properties.includes('F')) {
    const modifiers = derive(character).mods;
    return (modifiers.dex || 0) > (modifiers.str || 0) ? 'dex' : 'str';
  }
  return 'str';
}

function signedBonus(value) {
  const text = String(value ?? '').trim();
  return /^[+-]?\d+$/.test(text) && Number(text) !== 0 ? text : '';
}

function weaponDamageType(code) {
  const types = {
    A: 'acid', B: 'bludgeoning', C: 'cold', F: 'fire', O: 'force',
    L: 'lightning', N: 'necrotic', P: 'piercing', I: 'poison',
    Y: 'psychic', R: 'radiant', S: 'slashing', T: 'thunder',
  };
  const value = String(code || '');
  return types[value.toUpperCase()] || value;
}

function spellSaveAttribute(values) {
  const aliases = {
    strength: 'str', dexterity: 'dex', constitution: 'con',
    intelligence: 'int', wisdom: 'wis', charisma: 'cha',
  };
  const value = Array.isArray(values) ? values[0] : values;
  const key = String(value || '').trim().toLowerCase();
  return aliases[key] || (['str', 'dex', 'con', 'int', 'wis', 'cha'].includes(key) ? key : null);
}

function spellDamageRolls(entries) {
  const rolls = [];
  function visit(value) {
    if (typeof value === 'string') {
      for (const match of value.matchAll(/\{@(?:damage|scaledamage)\s+([^}|]+)/gi)) {
        const formula = match[1].replace(/\s+/g, '');
        if (/^\d{0,3}d\d{1,4}(?:[+-]\d{1,7})*$/i.test(formula)) rolls.push(formula);
      }
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      if (value.entries != null) visit(value.entries);
      else if (value.entry != null) visit(value.entry);
    }
  }
  visit(entries);
  return rolls;
}

function spellRange(range) {
  if (typeof range === 'string') return range;
  const distance = range?.distance;
  if (!distance) return '';
  if (distance.amount != null) return `${distance.amount} ${distance.type || ''}`.trim();
  return distance.type || '';
}

function appendResources(c, resources, idPrefix = 'res') {
  if (!Array.isArray(resources) || !resources.length) return;
  c.resources = c.resources || [];
  const pb = proficiencyBonusOf(c);
  for (const res of resources) {
    const max = resourceMaxFor(c, res, pb);
    const notes = res.notes || '';
    const exists = c.resources.some((x) => (x.name || '').toLowerCase() === res.name.toLowerCase() && (x.notes || '') === notes);
    if (exists) continue;
    const stored = {
      id: `${idPrefix}_${slugify(res.name)}_${c.resources.length}`,
      name: res.name,
      current: max ?? '',
      max: max ?? '',
      notes,
      maxSource: res.maxSource || null,
      resetOn: res.resetOn || 'none',
    };
    // Level-scaled resources keep their table and owning class so derive() can
    // recalculate the maximum as the class or character level changes.
    if (res.maxSource === 'classLevel' || res.maxSource === 'characterLevel') {
      if (Array.isArray(res.maxByLevel)) stored.maxByLevel = res.maxByLevel;
      stored.className = res.className || null;
      stored.classSource = res.classSource || null;
      stored.fallbackLevel = res.fallbackLevel ?? null;
    }
    c.resources.push(stored);
  }
}

function resourceMaxFor(c, res, pb) {
  return resourceMaxForCharacter(c, res, pb);
}

function proficiencyBonusOf(c) {
  try { const pb = derive(c).proficiencyBonus; return Number.isFinite(pb) ? pb : 2; } catch { return 2; }
}
function slugify(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'x'; }

// ---- race/species -> Features & Traits expansion ----

/** 5etools `ability` array -> readable text. */
function abilityScoreText(ability) {
  if (!Array.isArray(ability) || !ability.length) return '';
  const parts = [];
  const ABL = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  for (const a of ability) {
    if (!a || typeof a !== 'object') continue;
    if (a.choose) {
      const from = (a.choose.from || ABL).join(', ');
      const amount = a.choose.amount ?? 1;
      const count = a.choose.count ?? 1;
      parts.push(`Choose ${count} ability score${count === 1 ? '' : 's'} (${from}) +${amount}`);
    }
    for (const k of ABL) {
      if (a[k] != null && typeof a[k] === 'number') parts.push(`${k.toUpperCase()} +${a[k]}`);
    }
    if (a.other && typeof a.other === 'object') {
      for (const [k, v] of Object.entries(a.other)) parts.push(`${k.toUpperCase()} +${v}`);
    }
  }
  return parts.join(', ');
}

/** Strip rendered HTML to readable plain text. */
function htmlToText(html) {
  return String(html || '')
    .replace(/<\s*br\s*\/?\s*>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|section|tr)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

/** Collect named traits from a 5etools `entries` tree (top-level named entries + nested named blocks). */
function namedTraits(entries, out = [], depth = 0) {
  if (depth > 4 || !Array.isArray(entries)) return out;
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    const hasName = !!e.name;
    const inner = e.entries || e.entry || [];
    if (hasName && (e.type === 'entries' || e.type == null || e.type === 'section' || e.type === 'inset')) {
      const text = htmlToText(renderEntriesSafe(inner));
      if (e.name) out.push({ name: String(e.name), text, resource: e.resource });
    } else if (Array.isArray(inner)) {
      namedTraits(inner, out, depth + 1);
    }
  }
  return out;
}

function renderEntriesSafe(node) {
  try { return renderEntries(node); } catch { return ''; }
}

/** Readable plain-text description for a class/subclass feature entity. */
export function featureNotes(entity) {
  if (!entity) return '';
  const entries = entity.entries != null ? entity.entries : entity.entry;
  if (typeof entries === 'string') return htmlToText(entries);
  if (!Array.isArray(entries)) return '';
  return htmlToText(renderEntriesSafe(entries));
}

function featureRecord(name, notes, grantedBy, source, kind) {
  return {
    ref: null, snapshot: null,
    grantedBy: grantedBy || '', level: null,
    name: name || '', source: source || '',
    appended: [], notes: notes || '',
    eligibility: { status: 'unknown', reasons: [] }, addedWhileIneligible: false,
  };
}

// Importing an entry that grants one of these features auto-enables the matching sheet option.
function isJackOfAllTrades(name, entryOrRef) {
  const entity = (entryOrRef && entryOrRef.snapshot) || entryOrRef || {};
  return [name, entity.name].some((value) => /^jack of all trades$/i.test(String(value || '').trim()));
}

export function raceHasHalflingLuck(entryOrRef, kind = 'race') {
  const entity = (entryOrRef && entryOrRef.snapshot) || entryOrRef || {};
  if (/\bhalfling\b/i.test(String(entity.name || ''))) return true;
  return featuresFromRace(entryOrRef, kind).some((feat) => {
    const name = String(feat.name || '');
    const text = String(feat.notes || '');
    if (/halfling luck/i.test(name) || /halfling luck/i.test(text)) return true;
    // Standard 5e trait name is just "Luck"; require it to describe rerolling a 1 on a d20.
    return /\bluck\b/i.test(name) && /natural 1|roll(?:s|ing)? (?:a |the )?1\b/i.test(text);
  });
}

/** Expand a race/species/subrace (or custom ancestry) entity into feature records. */
export function featuresFromRace(entryOrRef, kind = 'race') {
  const entity = (entryOrRef && entryOrRef.snapshot) || entryOrRef || {};
  const grantedBy = entity.name || '';
  const source = entity.source || '';
  const out = [];
  // custom ancestry traits already normalized on the entity (entity.traits) + named 5etools entries
  const customTraits = (Array.isArray(entity.traits) ? entity.traits : [])
    .map((t) => ({ name: t.name || t.label || '', text: t.text || t.desc || t.notes || '' }))
    .filter((t) => t.name || t.text);
  const abilityText = abilityScoreText(entity.ability);
  if (abilityText) out.push(featureRecord('Ability Score Increase', abilityText, grantedBy, source, kind));
  const traitList = [...customTraits, ...namedTraits(entity.entries || [])];
  for (const t of traitList) out.push(featureRecord(t.name || grantedBy, t.text, grantedBy, source, kind));
  return out;
}

/**
 * Convert a custom-ancestry page export (getRaceState() shape) into a 5etools-style race entity.
 * state keys use kebab ids (creature-type/creature-size/creature-speed/...). `traits` (name+desc)
 * captured by the custom-ancestry page become named entries; everything becomes Features & Traits.
 */
export function customAncestryToRace(state) {
  const s = state || {};
  const name = s.raceName || s.name || s.primaryRace || 'Custom Ancestry';
  const traits = [];   // normalized {name,text}; featuresFromRace pulls these into Features & Traits
  // basic-stat abilities as readable named entries when not covered elsewhere
  // (custom-ancestry options store `data-value`, so `.value` is often "Label (N)"; a nonzero point value means chosen)
  if (isNonZeroOption(s['creature-type'])) traits.push({ name: 'Creature Type', text: `Creature type option: ${s['creature-type']}` });
  if (isNonZeroOption(s['creature-natural-armor'])) traits.push({ name: 'Natural Armor', text: `Natural armor option: ${s['creature-natural-armor']}` });
  if (isNonZeroOption(s['creature-darkvision'])) traits.push({ name: 'Darkvision', text: `Darkvision option: ${s['creature-darkvision']}` });
  for (const t of (Array.isArray(s.traits) ? s.traits : [])) {
    if (!t) continue;
    const nm = t.name || t.label || '';
    const txt = t.desc || t.text || t.notes || '';
    if (!nm && !txt) continue;
    const trait = { name: nm || name, text: txt };
    // Preserve explicit resource tags from the custom-ancestry export (data-resource attributes).
    if (t.resource !== undefined) trait.resource = t.resource;
    traits.push(trait);
  }
  // creature-speed in custom ancestry is text like "20 ft. (-40)" (or a number); extract ft if present
  const speedMatch = /(\d+)\s*ft/i.exec(String(s['creature-speed'] ?? ''));
  const speedNum = speedMatch ? Number(speedMatch[1]) : Number(s['creature-speed']);
  return {
    name,
    source: s.source || 'Custom',
    size: s['creature-size'] ? [sizeFromCustom(s['creature-size'])] : undefined,
    speed: Number.isFinite(speedNum) ? { walk: speedNum } : undefined,
    ability: Array.isArray(s.ability) ? s.ability : undefined,
    entries: Array.isArray(s.entries) ? s.entries : [],   // any already-5etools entries pass through
    traits,
  };
}

function isNonZeroOption(v) {
  if (v == null) return false;
  const s = String(v).trim();
  if (s === '' || s === '0') return false;
  if (s.toLowerCase().startsWith('none')) return false;
  const m = /\((-?\d+)\)\s*$/.exec(s);      // "Label (N)" point-cost suffix
  if (m) return Number(m[1]) !== 0;
  const n = Number(s);
  return Number.isFinite(n) ? n !== 0 : true;
}

function sizeFromCustom(v) {
  const t = String(v).trim().toLowerCase();
  if (t.startsWith('small')) return 'S';
  if (t.startsWith('medium')) return 'M';
  return 'M';
}

/**
 * Find race features that grant a LIMITED NUMBER OF USES (rest/day-limited) -> trackable resources.
 * Returns [{name, max|null, maxSource|null, notes}]. Reset info (short/long rest, day...) in `notes`.
 * Not per-turn-only or at-will features.
 */
export function resourcesFromRace(entryOrRef, kind = 'race') {
  const entity = (entryOrRef && entryOrRef.snapshot) || entryOrRef || {};
  const out = [];
  for (const t of featureTraits(entity)) {
    // An explicit `resource` tag on the race feature/custom trait overrides text heuristics.
    if (t.resource != null) {
      const explicit = normalizeResourceTag(t.resource, t.name || entity.name || 'Race feature');
      if (explicit) out.push(explicit);
      continue;
    }
    const info = limitedUseInfo(`${t.name}. ${t.text}`);
    if (!info) continue;
    out.push({ name: t.name || entity.name || 'Race feature', ...info });
  }
  return out;
}

/**
 * Find a limited-use resource on a class/subclass feature (e.g. Action Surge, Rage, Second Wind).
 * Returns [] or [{ name, max|null, maxSource|null, notes, resetOn }].
 * An explicit `resource` tag on the feature entity overrides text heuristics.
 */
export function resourcesFromFeature(entryOrRef, fallbackNotes = '') {
  const entity = (entryOrRef && entryOrRef.snapshot) || entryOrRef || {};
  const name = entity.name || '';
  if (entity.resource != null) {
    const explicit = normalizeResourceTag(entity.resource, name || 'Feature', { className: entity.className });
    if (!explicit) return [];
    if (explicit.maxSource === 'classLevel') {
      explicit.className = entity.className || null;
      explicit.classSource = entity.classSource || null;
      explicit.fallbackLevel = entity.level ?? null;
    }
    return [explicit];
  }
  const text = featureNotes(entity) || fallbackNotes || '';
  if (!name && !text) return [];
  const info = limitedUseInfo(`${name}. ${text}`);
  if (!info) return [];
  return [{ name: name || 'Feature', ...info }];
}

const ITEM_RECHARGE_RESET = { dawn: 'dawn', restshort: 'short', restlong: 'long' };

/**
 * Find a charge pool on a magic item (e.g. Wand of Magic Missiles).
 * Explicit `resource` tags override the item's native `charges`/`recharge` fields.
 * Dice-based or partial recharges use resetOn: "none" (the default) because the
 * sheet can only model a full reset; notes retain the recharge wording.
 */
export function resourcesFromItem(entryOrRef) {
  const entity = (entryOrRef && entryOrRef.snapshot) || entryOrRef || {};
  const name = entity.name || 'Item';
  if (entity.resource != null) {
    const explicit = normalizeResourceTag(entity.resource, name);
    return explicit ? [explicit] : [];
  }
  const max = Number(entity.charges);
  if (!Number.isInteger(max) || max <= 0) return [];
  const recharge = itemRechargeInfo(entity, max);
  const resource = { name, max, resetOn: recharge.resetOn };
  if (recharge.notes) resource.notes = recharge.notes;
  return [resource];
}

function itemRechargeInfo(entity, max) {
  const key = String(entity.recharge || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  const amountText = entity.rechargeAmount == null ? '' : String(entity.rechargeAmount).trim();
  const amountLabel = plainRechargeAmount(amountText);
  const timing = key === 'restshort' ? 'short rest' : key === 'restlong' ? 'long rest' : key;
  const resetOn = ITEM_RECHARGE_RESET[key] || 'none';
  if (!key) return { resetOn: 'none' };

  // A random recharge cannot be expressed as a full reset; leave the default and
  // record the rule for manual tracking.
  if (/\bd\d+\b/i.test(amountLabel)) {
    return { resetOn: 'none', notes: `recharge: ${amountLabel} at ${timing} (manual)` };
  }
  const amount = Number(amountText);
  if (amountText === '') {
    // Native data omits the amount when the item regains all of its charges.
    return resetOn === 'none' ? { resetOn: 'none' } : { resetOn };
  }
  if (Number.isFinite(amount)) {
    if (amount >= max) return resetOn === 'none' ? { resetOn: 'none' } : { resetOn };
    return { resetOn: 'none', notes: `recharge: ${amount} at ${timing} (manual)` };
  }
  return { resetOn: 'none', notes: `recharge: ${amountLabel} at ${timing} (manual)` };
}

function plainRechargeAmount(value) {
  return String(value || '')
    .replace(/\{@(?:dice|damage|d20)\s+([^}]+)\}/gi, '$1')
    .replace(/\{@\w+\s+([^}]+)\}/g, '$1')
    .trim();
}

// named traits (custom `traits` + 5etools named `entries`) + ability handled separately (not a limited-use resource)
function featureTraits(entity) {
  const custom = (Array.isArray(entity.traits) ? entity.traits : [])
    .map((t) => ({
      name: t.name || t.label || '',
      text: t.text || t.desc || t.notes || '',
      resource: t.resource,
    }))
    .filter((t) => t.name || t.text);
  return [...custom, ...namedTraits(entity.entries || [])];
}

// Normalize an explicit `resource` tag on a feature/race JSON entry or custom ancestry trait.
// Canonical form: { name?, max?, maxSource?, maxByLevel?, resetOn?, notes? }. `max` can also be
// "proficiencyBonus"/"prof"/"pb"; numbers and a bare numeric/PB string are accepted too.
// `maxByLevel` is a level -> maximum table (object/array) for class/character level scaling;
// `maxSource: "classLevel" | "characterLevel"` without a table uses that level directly.
// Invalid, null, or false tags return null (false suppresses text-based extraction).
function normalizeResourceTag(tag, fallbackName = '', context = {}) {
  if (tag == null || tag === false) return null;
  let raw = tag;
  if (raw === true) raw = {};
  if (typeof raw === 'number') raw = Number.isFinite(raw) && raw >= 0 ? { max: raw } : null;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) raw = null;
    else if (/^(?:proficiency(?:bonus)?|prof(?:iciency)?\s*bonus|pb)$/i.test(text)) raw = { proficiency: true };
    else if (Number.isFinite(Number(text)) && Number(text) >= 0) raw = { max: Number(text) };
    else raw = null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const rawTable = raw.maxByLevel ?? raw.levelTable ?? raw.table;
  const maxByLevel = rawTable != null ? normalizeMaxByLevel(rawTable) : null;
  if (rawTable != null && !maxByLevel) return null;

  const pbPattern = /^(?:proficiency(?:bonus)?|prof(?:iciency)?\s*bonus|pb)$/i;
  const rawMaxSource = typeof raw.maxSource === 'string' ? raw.maxSource.trim().toLowerCase().replace(/[\s_-]+/g, '') : '';
  let maxSource = pbPattern.test(String(raw.maxSource || '').trim())
    ? 'proficiencyBonus'
    : rawMaxSource === 'classlevel' || rawMaxSource === 'class'
      ? 'classLevel'
      : rawMaxSource === 'characterlevel' || rawMaxSource === 'character' || rawMaxSource === 'level'
        ? 'characterLevel'
        : null;
  // Shorthand tag: { proficiency: true } (or a proficiency-ish string) means the
  // resource maximum equals the character's proficiency bonus.
  const proficiencyFlag = raw.proficiency === true
    || (typeof raw.proficiency === 'string' && pbPattern.test(raw.proficiency.trim()));
  if (proficiencyFlag) maxSource = 'proficiencyBonus';
  let max = null;
  if (raw.max != null && raw.max !== '') {
    if (typeof raw.max === 'string' && pbPattern.test(raw.max.trim())) maxSource = 'proficiencyBonus';
    else if (!proficiencyFlag && Number.isFinite(Number(raw.max)) && Number(raw.max) >= 0) max = Number(raw.max);
  }
  // A level table takes precedence over a fixed maximum/proficiency shorthand.
  if (maxByLevel) {
    if (maxSource !== 'characterLevel') maxSource = 'classLevel';
    max = null;
  } else if (maxSource === 'classLevel' || maxSource === 'characterLevel') {
    max = null;
  }
  if (maxSource !== 'proficiencyBonus' && maxSource !== 'classLevel' && maxSource !== 'characterLevel' && max == null) max = 1;

  const resetKey = String(raw.resetOn ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  let resetOn = 'none';
  if (resetKey === 'short' || resetKey === 'shortrest' || resetKey === 'shortorlongrest' || resetKey === 'shortorlong') resetOn = 'short';
  else if (resetKey === 'long' || resetKey === 'longrest' || resetKey === 'day' || resetKey === 'perday') resetOn = 'long';
  else if (resetKey === 'dawn' || resetKey === 'perdawn') resetOn = 'dawn';

  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : fallbackName;
  const className = context.className || (typeof raw.className === 'string' ? raw.className.trim() : '');
  const notes = typeof raw.notes === 'string' && raw.notes.trim()
    ? raw.notes.trim()
    : defaultResourceNotes(maxSource, resetOn, className, !!maxByLevel);
  return { name, max, maxSource, maxByLevel, notes, resetOn };
}

function defaultResourceNotes(maxSource, resetOn, className = '', hasLevelTable = false) {
  const notes = [];
  if (resetOn === 'short') notes.push('reset: short rest');
  else if (resetOn === 'long') notes.push('reset: long rest');
  else if (resetOn === 'dawn') notes.push('reset: dawn');
  if (maxSource === 'proficiencyBonus') notes.push('max = proficiency bonus');
  else if (maxSource === 'classLevel') notes.push(`max = ${className ? `${className} class level` : 'class level'}${hasLevelTable ? ' table' : ''}`);
  else if (maxSource === 'characterLevel') notes.push(`max = character level${hasLevelTable ? ' table' : ''}`);
  return notes.join('; ');
}

// 5etools inline tags -> readable text
function plainText(s) { return htmlToText(renderEntriesSafe(String(s ?? ''))); }

const RE_REST = /(short or long rest|short rest|long rest|short or long|dawn|per day|a day|day)/i;

function limitedUseInfo(rawText) {
  const t = plainText(rawText).toLowerCase().replace(/\s+/g, ' ');
  // must indicate a limited number of uses...
  const limited =
    /number of times equal to/.test(t) ||
    /times equal to your proficiency bonus/.test(t) ||
    /uses equal to your proficiency bonus/.test(t) ||
    /proficiency bonus times per/.test(t) ||
    /pb times per/.test(t) ||
    /(?:can't|cannot) (?:use|cast) [^.]*until you (?:finish|complete) a (?:short or long rest|long rest|short rest)/.test(t) ||
    /once you (?:use|cast) [^.]*, you must finish a (?:short or long rest|long rest|short rest)/.test(t) ||
    /once (?:per|each) (?:short or long rest|long rest|short rest|day|dawn)/.test(t) ||
    /once with this trait/.test(t) ||
    /twice per (?:short or long rest|long rest|short rest|day)/.test(t) ||
    /use (?:it|this|this feature|this trait) (?:twice|\d+ times)/.test(t) ||
    /\b\d+ times? per (?:short or long rest|long rest|short rest|day|dawn)/.test(t) ||
    /regain (?:the ability to (?:do so|use it|cast it)|(?:all |one )?(?:expended )?uses?) (?:when|after) you finish a (?:short or long rest|long rest|short rest)/.test(t) ||
    /regaining (?:all |one )?(?:expended )?uses? (?:when|after) you finish a (?:short or long rest|long rest|short rest)/.test(t);
  if (!limited) return null;
  // per-turn-only isn't a persistent resource (only counts if it ALSO has a rest/day limit or count)
  const restLimited = RE_REST.test(t) || /number of times equal to|times equal to your proficiency bonus|uses equal to your proficiency bonus|proficiency bonus times per|pb times per/.test(t);
  if (!restLimited) return null;

  let max = null; let maxSource = null;
  if (/number of times equal to your proficiency bonus/.test(t) || /times equal to your proficiency bonus/.test(t) || /uses equal to your proficiency bonus/.test(t) || /proficiency bonus times per/.test(t) || /pb times per/.test(t) || /equal to your proficiency bonus/.test(t)) {
    maxSource = 'proficiencyBonus';
  } else if (/twice per|use (?:it|this|this feature|this trait) twice/.test(t)) {
    max = 2;
  } else if (/once (?:per|each|with this trait)|(?:can't|cannot) (?:use|cast) [^.]*until you (?:finish|complete) a|once you (?:use|cast) [^.]*, you must finish a/.test(t)) {
    max = 1;
  } else {
    const m = /\b(\d+) times? per/.exec(t) || /use (?:it|this|this feature|this trait) (\d+) times/.exec(t);
    if (m) max = Number(m[1]);
  }
  // notes: reset cadence + structured resetOn
  const notes = [];
  let resetOn = 'none';
  if (/short or long rest/.test(t)) { notes.push('reset: short or long rest'); resetOn = 'short'; }
  else if (/short rest/.test(t)) { notes.push('reset: short rest'); resetOn = 'short'; }
  if (/long rest/.test(t) && !/short or long rest/.test(t)) {
    notes.push('reset: long rest');
    if (resetOn === 'none') resetOn = 'long';
  }
  if (/per day|a day|dawn/.test(t)) {
    notes.push('reset: day');
    if (resetOn === 'none') resetOn = 'long';
  }
  if (maxSource === 'proficiencyBonus') notes.push('max = proficiency bonus');
  return { max, maxSource, notes: notes.join('; '), resetOn };
}

function classEntityFrom(entryOrRef) {
  if (!entryOrRef || typeof entryOrRef !== 'object') return null;
  if (entryOrRef.mode) return entryOrRef.snapshot || null;
  return entryOrRef;
}

function buildRecord(kind, ref, opts, flagged) {
  return {
    ref,
    grantedBy: opts.grantedBy || 'manual',
    level: opts.level ?? null,
    name: ref.name || '',
    source: ref.source || '',
    appended: [],
    notes: opts.notes || '',
    snapshot: ref.mode === 'snapshot' ? ref.snapshot || null : null,
    // eligibility audit (never blocks)
    eligibility: opts.eligibility ? { status: opts.eligibility.status, reasons: opts.eligibility.reasons || [], checkedAt: null } : { status: 'unknown', reasons: [] },
    addedWhileIneligible: flagged, // stored flag in character JSON; visually distinguished; does not block
  };
}

function clone(o) { return JSON.parse(JSON.stringify(o)); }

// snapshot the full spell entity (for rendering description/fields); never mutates; null if unavailable
function spellSnapshot(kind, entryOrRef, ref) {
  if (kind !== 'spell') return null;
  if (ref && ref.mode === 'snapshot' && ref.snapshot) return clone(ref.snapshot);
  if (entryOrRef && typeof entryOrRef === 'object' && !entryOrRef.mode) { try { return clone(entryOrRef); } catch { return null; } }
  return null;
}

/** Re-export for convenience. */
export { snapshot };
