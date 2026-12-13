// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// ContentRef model. Compendium schemas are unchanged; we reference, never mutate.
// Identity in this compendium is name + source (5etools). N1HB sources supported.

export function ref(type, name, source, extra = {}) {
  return { type, name, source, mode: 'reference', ...extra };
}

/** Canonical key matching compendium convention "name|source" (lowercased source-insensitive handled by caller). */
export function keyOf(entityOrRef) {
  const name = (entityOrRef.name || '').toLowerCase();
  const source = (entityOrRef.source || '').toLowerCase();
  return `${name}|${source}`;
}

/** 5etools feature key helpers (string forms used inside class files). */
export function classFeatureKey(name, className, classSource, level, subclassShortName, subclassSource) {
  return [name, className, classSource || '', level, subclassShortName || '', subclassSource || '']
    .filter((_, i) => i <= (subclassShortName ? 5 : 3)).join('|');
}

function normalizeKeyPart(value) {
  return String(value ?? '').toLowerCase();
}

/** Identity key for a class or subclass feature, including its owning class and level. */
export function featureKeyOf(entity, kind = 'classfeature') {
  const e = entity || {};
  if (kind === 'subclassfeature') {
    const source = e.source || e.subclassSource || '';
    return [e.name, e.className, e.classSource, e.subclassShortName, e.subclassSource, e.level, source]
      .map(normalizeKeyPart).join('|');
  }
  const source = e.source || e.classSource || '';
  return [e.name, e.className, e.classSource, e.level, source]
    .map(normalizeKeyPart).join('|');
}

/**
 * Parse a 5etools class-feature reference (`Name|Class|ClassSource|Level[|Source]`).
 * 5etools omits `PHB` in packed keys, so a missing class source means PHB rather
 * than the source of the class currently being imported.
 */
export function parseClassFeatureRef(ref, classEntity = null) {
  if (ref && typeof ref === 'object' && ref.name && ref.className && ref.level != null) {
    return {
      name: ref.name,
      className: ref.className,
      classSource: ref.classSource || 'PHB',
      level: Number(ref.level) || null,
      source: ref.source || ref.classSource || 'PHB',
    };
  }
  const raw = typeof ref === 'string' ? ref : (ref && (ref.classFeature || ref.ref || ref.uid));
  if (typeof raw !== 'string' || !raw.includes('|')) return null;
  const parts = raw.split('|');
  if (parts.length < 4) return null;
  const classSource = parts[2] || 'PHB';
  return {
    name: parts[0] || '',
    className: parts[1] || (classEntity && classEntity.name) || '',
    classSource,
    level: Number(parts[3]) || null,
    source: parts[4] || classSource,
  };
}

/**
 * Parse a 5etools subclass-feature reference
 * (`Name|Class|ClassSource|SubclassShortName|SubclassSource|Level[|Source]`).
 * Missing class/subclass sources default to PHB, matching 5etools packed keys.
 */
export function parseSubclassFeatureRef(ref, subclassEntity = null, classEntity = null) {
  if (ref && typeof ref === 'object' && ref.name && ref.subclassShortName && ref.level != null) {
    return {
      name: ref.name,
      className: ref.className || (subclassEntity && subclassEntity.className) || '',
      classSource: ref.classSource || 'PHB',
      subclassShortName: ref.subclassShortName,
      subclassSource: ref.subclassSource || 'PHB',
      level: Number(ref.level) || null,
      source: ref.source || ref.subclassSource || 'PHB',
    };
  }
  const raw = typeof ref === 'string' ? ref : (ref && (ref.subclassFeature || ref.ref || ref.uid));
  if (typeof raw !== 'string' || !raw.includes('|')) return null;
  const parts = raw.split('|');
  if (parts.length < 6) return null;
  const classSource = parts[2] || 'PHB';
  const subclassSource = parts[4] || 'PHB';
  return {
    name: parts[0] || '',
    className: parts[1] || (subclassEntity && subclassEntity.className) || (classEntity && classEntity.name) || '',
    classSource,
    subclassShortName: parts[3] || (subclassEntity && (subclassEntity.shortName || subclassEntity.name)) || '',
    subclassSource,
    level: Number(parts[5]) || null,
    source: parts[6] || subclassSource,
  };
}

/** Snapshot homebrew: full embedded copy, no compendium lookup. */
export function snapshot(type, entity) {
  return { type, mode: 'snapshot', snapshot: entity, name: entity.name, source: entity.source || null };
}

/**
 * Merge appended data (cl.4/cl.5). Never mutates resolved base.
 * Returns a shallow-merged view; `entries` are appended, not replaced.
 */
export function applyAppended(base, appended) {
  if (!base) return base;
  if (!Array.isArray(appended) || appended.length === 0) return base;
  const out = { ...base };
  const extraEntries = [];
  for (const a of appended) {
    if (!a || typeof a !== 'object') continue;
    if (Array.isArray(a.entries)) extraEntries.push(...a.entries);
    if (a.name && !out.name) out.name = a.name;
    // appended fields override base scalars unless explicitly structural
    for (const [k, v] of Object.entries(a)) {
      if (k === 'entries' || k === 'appended') continue;
      out[k] = v;
    }
  }
  if (extraEntries.length) out.entries = [...(base.entries || []), ...extraEntries];
  return out;
}
