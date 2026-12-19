// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Helpers for level-scaled resource maxima (for example Rage or Channel Divinity).
// A resource tag may carry `maxByLevel`, an object/array of { level, max } thresholds
// where each threshold applies from that class/character level until the next one.
// Without a table, `maxSource: 'classLevel'` means the owning class level and
// `maxSource: 'characterLevel'` means the character's total class levels.

/**
 * Normalize a level -> maximum table into a sorted [{ level, max }] array.
 * Accepts an object ({ "1": 2, "3": 3 }), an array of { level, max } objects, or
 * an array of [level, max] pairs. Returns null when the value is missing or invalid.
 */
export function normalizeMaxByLevel(value) {
  if (value == null) return null;
  const entries = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (Array.isArray(item) && item.length >= 2) entries.push([Number(item[0]), Number(item[1])]);
      else if (item && typeof item === 'object' && item.level != null && item.max != null) {
        entries.push([Number(item.level), Number(item.max)]);
      } else return null;
    }
  } else if (typeof value === 'object') {
    for (const [level, max] of Object.entries(value)) entries.push([Number(level), Number(max)]);
  } else return null;

  if (!entries.length) return null;
  const byLevel = new Map();
  for (const [level, max] of entries) {
    if (!Number.isInteger(level) || level < 1 || level > 20) return null;
    if (typeof max !== 'number' || !Number.isFinite(max) || max < 0) return null;
    byLevel.set(level, max);
  }
  return [...byLevel.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([level, max]) => ({ level, max }));
}

/** Resolve the maximum for `level` from a normalized (or raw) level table. */
export function maxFromLevelTable(table, level) {
  const rows = Array.isArray(table) && table.every((row) => row && typeof row === 'object' && row.level != null)
    ? table
    : normalizeMaxByLevel(table);
  if (!Array.isArray(rows) || !rows.length) return null;
  const n = Number(level);
  if (!Number.isFinite(n) || n <= 0) return rows[0].max;
  let max = rows[0].max;
  for (const row of rows) {
    if (Number(row.level) <= n) max = row.max;
    else break;
  }
  return max;
}

/**
 * Determine which class level drives a level-scaled resource.
 * Uses the owning class entry when present, otherwise the feature's fallback level.
 */
export function classLevelForResource(character, resource = {}) {
  const classes = Array.isArray(character && character.classes) ? character.classes : [];
  const name = String(resource.className || '').trim().toLowerCase();
  const source = String(resource.classSource || '').trim().toLowerCase();
  if (name) {
    const named = classes.filter((entry) => {
      if (!entry || typeof entry !== 'object') return false;
      const ref = entry.ref && typeof entry.ref === 'object' ? entry.ref : entry;
      return String(ref.name || '').trim().toLowerCase() === name;
    });
    const match = (source && named.find((entry) => {
      const ref = entry.ref && typeof entry.ref === 'object' ? entry.ref : entry;
      return String(ref.source || '').trim().toLowerCase() === source;
    })) || named[0];
    if (match) {
      const level = Number(match.level);
      return Number.isFinite(level) && level > 0 ? level : null;
    }
  }
  const fallback = Number(resource.fallbackLevel);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : null;
}

/** Character level (sum of class levels) for character-level resource tables. */
export function characterLevelForResource(character) {
  const classes = Array.isArray(character && character.classes) ? character.classes : [];
  const total = classes.reduce((sum, entry) => sum + Math.max(0, Number(entry && entry.level) || 0), 0);
  return total > 0 ? total : 1;
}

/**
 * Resolve a resource maximum from its manual max, proficiency bonus, class level,
 * character level, or embedded level table.
 */
export function resourceMaxForCharacter(character, resource, proficiencyBonus) {
  const r = resource || {};
  const maxSource = r.maxSource || null;
  if (maxSource === 'proficiencyBonus') {
    return Number.isFinite(proficiencyBonus) ? proficiencyBonus : (r.max ?? null);
  }
  if (maxSource === 'classLevel' || maxSource === 'characterLevel') {
    const level = maxSource === 'characterLevel'
      ? characterLevelForResource(character)
      : classLevelForResource(character, r);
    if (r.maxByLevel != null) {
      const scaled = maxFromLevelTable(r.maxByLevel, level);
      if (scaled != null) return scaled;
    } else if (level != null) {
      return level;
    }
    return r.max ?? null;
  }
  return r.max ?? null;
}
