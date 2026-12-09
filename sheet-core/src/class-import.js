// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Class/subclass import expansion. The compendium class table and subclass tabs emit
// class/subclass references; the sheet asks for a level, then stores the class and every
// feature from levels 1..N as separate Features & Traits entries.
import { addEntryToCharacter, featureNotes } from './add.js';
import { featureKeyOf, parseClassFeatureRef, parseSubclassFeatureRef } from './content-ref.js';

export const CLASS_IMPORT_MIN_LEVEL = 1;
export const CLASS_IMPORT_MAX_LEVEL = 20;

/** Return a valid 1..20 integer, or null when the input is not usable. */
export function parseClassImportLevel(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < CLASS_IMPORT_MIN_LEVEL || n > CLASS_IMPORT_MAX_LEVEL) return null;
  return n;
}

export function normalizeClassImportLevel(value, fallback = CLASS_IMPORT_MIN_LEVEL) {
  const parsed = parseClassImportLevel(value);
  return parsed == null ? fallback : parsed;
}

const MAX_NESTED_FEATURE_DEPTH = 4;

function flattenRefs(refs) {
  if (!Array.isArray(refs)) return [];
  return refs.flatMap((item) => (Array.isArray(item) ? flattenRefs(item) : [item]));
}

function subclassGrantedBy(classEntity, subclassEntity) {
  const className = (classEntity && classEntity.name) || (subclassEntity && subclassEntity.className) || '';
  const subclassName = (subclassEntity && subclassEntity.name) || '';
  if (className && subclassName) return `${className} (${subclassName})`;
  return className || subclassName;
}

/**
 * Collect class and subclass feature references up to `level`.
 * Returns descriptors in level order; class features sort before subclass features at the same level.
 */
export function collectFeatureRefs(classEntity, subclassEntity, level) {
  const maxLevel = normalizeClassImportLevel(level);
  const out = [];
  const seen = new Set();

  const add = (kind, ref, parsed, grantedBy, order) => {
    if (!parsed || !parsed.name || parsed.level == null || parsed.level > maxLevel) return;
    const key = featureKeyOf(parsed, kind);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ kind, ref, parsed, grantedBy, order });
  };

  for (const ref of flattenRefs(classEntity && classEntity.classFeatures)) {
    add('classfeature', ref, parseClassFeatureRef(ref, classEntity), (classEntity && classEntity.name) || '', 0);
  }

  if (subclassEntity) {
    const grantedBy = subclassGrantedBy(classEntity, subclassEntity);
    for (const ref of flattenRefs(subclassEntity.subclassFeatures)) {
      add('subclassfeature', ref, parseSubclassFeatureRef(ref, subclassEntity, classEntity), grantedBy, 1);
    }
  }

  return out.sort((a, b) => (a.parsed.level - b.parsed.level) || (a.order - b.order));
}

/**
 * Find class/subclass feature references nested inside a resolved feature's text.
 * 5etools class files store many subclass features behind `refSubclassFeature`
 * placeholders (for example the level-3 "Champion" container references
 * "Improved Critical"). Those referenced features must become their own
 * Features & Traits entries, otherwise the imported subclass has no actual
 * feature names.
 */
export function collectNestedFeatureRefs(entity, {
  classEntity = null,
  subclassEntity = null,
  fallbackLevel = null,
  maxLevel = CLASS_IMPORT_MAX_LEVEL,
} = {}) {
  const out = [];
  const seen = new Set();
  const grantedClass = (classEntity && classEntity.name) || '';
  const grantedSubclass = subclassGrantedBy(classEntity, subclassEntity);

  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > MAX_NESTED_FEATURE_DEPTH) return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child, depth);
      return;
    }

    if (node.type === 'refClassFeature' || node.type === 'refSubclassFeature') {
      const isSubclass = node.type === 'refSubclassFeature';
      // Without a subclass context there is no owning subclass to attach the feature to.
      if (isSubclass && !subclassEntity) return;
      const raw = isSubclass ? node.subclassFeature : node.classFeature;
      const parsed = isSubclass
        ? parseSubclassFeatureRef(raw, subclassEntity, classEntity)
        : parseClassFeatureRef(raw, classEntity);
      if (!parsed || !parsed.name) return;
      if (parsed.level == null) parsed.level = fallbackLevel;
      if (parsed.level == null || parsed.level > maxLevel) return;
      const kind = isSubclass ? 'subclassfeature' : 'classfeature';
      const key = featureKeyOf(parsed, kind);
      if (seen.has(key)) return;
      seen.add(key);
      out.push({
        kind,
        ref: raw,
        parsed,
        grantedBy: isSubclass ? grantedSubclass : grantedClass,
        order: out.length,
      });
      return;
    }

    for (const value of Object.values(node)) walk(value, depth + 1);
  };

  const entries = entity && (entity.entries != null ? entity.entries : entity.entry);
  walk(entries, 0);
  return out;
}

function unresolvedFeatureRef(kind, parsed) {
  return {
    type: kind,
    name: parsed.name || '',
    source: parsed.source || '',
    mode: 'reference',
    key: featureKeyOf(parsed, kind),
    appended: [],
  };
}

/**
 * Add a class (and optional subclass) plus its features through `level`.
 * `resolveFeature(kind, parsedRef, rawRef)` should return the full class/subclass feature entity.
 * Unresolved features are still added as named references so no entry is silently dropped.
 */
export async function addClassImport(character, {
  classEntity,
  subclassEntity = null,
  level = CLASS_IMPORT_MIN_LEVEL,
  resolveFeature = null,
} = {}) {
  if (!classEntity) return null;
  const maxLevel = normalizeClassImportLevel(level);

  const classResult = addEntryToCharacter(character, 'class', classEntity, { level: maxLevel });
  let c = classResult.character;

  if (subclassEntity) {
    const subclassResult = addEntryToCharacter(c, 'subclass', subclassEntity, {
      className: subclassEntity.className || classEntity.name,
      classSource: subclassEntity.classSource || classEntity.source,
      level: maxLevel,
    });
    c = subclassResult.character;
  }

  let featuresAdded = 0;
  const seenFeatures = new Set();

  const resolveDescriptor = async (item) => {
    if (typeof resolveFeature !== 'function') return null;
    try {
      return await resolveFeature(item.kind, item.parsed, item.ref);
    } catch {
      return null;
    }
  };

  const addFeature = async (item, depth = 0) => {
    const key = featureKeyOf(item.parsed, item.kind);
    if (seenFeatures.has(key)) return;
    seenFeatures.add(key);

    const entity = await resolveDescriptor(item);
    const notes = entity ? featureNotes(entity) : '';
    const nested = entity && depth < MAX_NESTED_FEATURE_DEPTH
      ? collectNestedFeatureRefs(entity, {
        classEntity,
        subclassEntity,
        fallbackLevel: item.parsed.level,
        maxLevel,
      })
      : [];

    // Some 5etools subclass features are pure containers: a display name plus refs to
    // the features that actually carry the text. Importing the empty container would
    // leave a blank card, so only its referenced features are stored.
    const isTextlessContainer = !!entity && !notes.trim() && nested.length > 0;
    if (!isTextlessContainer) {
      const entry = entity || unresolvedFeatureRef(item.kind, item.parsed);
      const result = addEntryToCharacter(c, item.kind, entry, {
        grantedBy: item.grantedBy,
        level: item.parsed.level,
        notes,
      });
      c = result.character;
      if (!result.duplicate) featuresAdded++;
    }

    for (const child of nested) {
      await addFeature(child, depth + 1);
    }
  };

  for (const item of collectFeatureRefs(classEntity, subclassEntity, maxLevel)) {
    await addFeature(item);
  }

  return {
    character: c,
    added: true,
    duplicate: classResult.duplicate,
    target: subclassEntity ? 'classes.subclass' : 'classes',
    featuresAdded,
  };
}
