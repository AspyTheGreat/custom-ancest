// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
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
