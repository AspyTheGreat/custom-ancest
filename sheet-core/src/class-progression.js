// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Class spell-slot table extraction and normalization.
// 5etools class tables store slots either as `rowsSpellProgression` (full/half/etc.
// casters), as a regular table titled "Spell Slots per Spell Level" (homebrew/custom
// classes), or as "Spell Slots" + "Slot Level" columns (pact magic).

// Standard full-caster spell slot table (level -> slots per spell level 1..9). 2024 unchanged.
export const FULL_CASTER_SLOTS = [
  [], [2], [3], [4,2], [4,3], [4,3,2], [4,3,3], [4,3,3,1], [4,3,3,2], [4,3,3,3,1],
  [4,3,3,3,2], [4,3,3,3,2,1], [4,3,3,3,2,1], [4,3,3,3,2,1,1], [4,3,3,3,2,1,1],
  [4,3,3,3,2,1,1,1], [4,3,3,3,2,1,1,1], [4,3,3,3,2,1,1,1,1], [4,3,3,3,3,1,1,1,1],
  [4,3,3,3,3,2,1,1,1], [4,3,3,3,3,2,2,1,1],
];

// N1HB Warlock pact-magic table (level -> slots per spell level 1..5).
export const N1HB_PACT_SLOTS = [
  [], [1], [2], [0,2], [0,2], [0,0,2], [0,0,2], [0,0,0,3], [0,0,0,3], [0,0,0,0,3],
  [0,0,0,0,3], [0,0,0,0,3], [0,0,0,0,4], [0,0,0,0,4], [0,0,0,0,4], [0,0,0,0,4],
  [0,0,0,0,4], [0,0,0,0,5], [0,0,0,0,5], [0,0,0,0,5], [0,0,0,0,5],
];

export const CASTER_OVERRIDE_FRACTION = {
  quarter: 0.25,
  third: 0.33,
  half: 0.5,
  'two-thirds': 0.66,
  'three-fourths': 0.75,
};

export function isCasterOverride(value) {
  return typeof value === 'string' && (
    value === 'full' || value === 'pact' || Object.hasOwn(CASTER_OVERRIDE_FRACTION, value)
  );
}

function clampLevel(level) {
  const n = Math.trunc(Number(level) || 0);
  return Math.min(20, Math.max(0, n));
}

function nonNegativeCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

function trimSlotRow(row) {
  const cells = Array.isArray(row) ? row.map((cell) => nonNegativeCount(cell)) : [];
  while (cells.length && cells[cells.length - 1] === 0) cells.pop();
  return cells;
}

function slotCellCount(value) {
  if (typeof value === 'number') return nonNegativeCount(value);
  const text = String(value ?? '').trim();
  if (!text || text === '-' || text === '\u2013' || text === '\u2014') return 0;
  if (!/^\d+$/.test(text)) return 0;
  return Number(text);
}

function parseSlotLevelCell(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) return value;
  const text = String(value ?? '');
  const levelTag = text.match(/level\s*=\s*(\d+)/i);
  if (levelTag) return Number(levelTag[1]);
  const ordinal = text.match(/\b(\d+)(?:st|nd|rd|th)\b/i);
  if (ordinal) return Number(ordinal[1]);
  if (/^\d+$/.test(text.trim())) return Number(text.trim());
  return null;
}

function plainHeader(value) {
  return String(value ?? '')
    .replace(/\{@\w+\s+([^|}]*).*?\}/g, '$1')
    .trim()
    .toLowerCase();
}

/** Trim and validate a stored progression array (rows indexed by class level - 1). */
export function normalizeSlotProgression(value) {
  if (!Array.isArray(value) || value.length === 0) return null;
  const rows = [];
  for (const row of value) {
    if (!Array.isArray(row)) return null;
    const cells = [];
    for (const cell of row) {
      const n = Number(cell);
      if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return null;
      cells.push(n);
    }
    rows.push(trimSlotRow(cells));
  }
  return rows;
}

/** True when a progression contains at least one non-zero slot count. */
export function progressionHasSlots(progression) {
  const rows = normalizeSlotProgression(progression);
  return !!rows && rows.some((row) => row.some((count) => count > 0));
}

/** Extract the per-level spell-slot table from a 5etools-style class entity, or null. */
export function extractClassSlotProgression(entity) {
  const stored = normalizeSlotProgression(entity && entity.slotProgression);
  if (stored) return stored;
  const groups = entity && Array.isArray(entity.classTableGroups) ? entity.classTableGroups : null;
  if (!groups || !groups.length) return null;

  for (const group of groups) {
    if (!group || typeof group !== 'object') continue;
    const title = String(group.title || '');
    const labels = Array.isArray(group.colLabels) ? group.colLabels.map(plainHeader) : [];
    const slotCol = labels.indexOf('spell slots');
    const levelCol = labels.indexOf('slot level');

    if (slotCol >= 0 && levelCol >= 0 && Array.isArray(group.rows)) {
      const rows = group.rows.map((row) => {
        if (!Array.isArray(row)) return [];
        const count = slotCellCount(row[slotCol]);
        const slotLevel = parseSlotLevelCell(row[levelCol]);
        if (slotLevel == null || count === 0) return [];
        const cells = new Array(slotLevel).fill(0);
        cells[slotLevel - 1] = count;
        return trimSlotRow(cells);
      });
      return rows.length ? rows : null;
    }

    if (Array.isArray(group.rowsSpellProgression) && group.rowsSpellProgression.length) {
      return group.rowsSpellProgression.map((row) => trimSlotRow(row));
    }

    if (/spell slots per spell level/i.test(title) && Array.isArray(group.rows)) {
      return group.rows.map((row) => trimSlotRow(row));
    }
  }
  return null;
}

/** Return the slot row (level 1..N counts) for a class level from a progression table. */
export function slotRowForProgression(progression, level) {
  const rows = normalizeSlotProgression(progression);
  if (!rows || !rows.length) return [];
  const lvl = Math.max(0, Math.trunc(Number(level) || 0));
  if (lvl <= 0) return [];
  return rows[Math.min(lvl, rows.length) - 1] || [];
}

/** Full-caster slot row for an effective caster level, capped at 20. */
export function fullCasterSlotRow(level) {
  return FULL_CASTER_SLOTS[clampLevel(level)] || [];
}

export function pactSlotRow(level) {
  const lvl = clampLevel(level);
  if (lvl <= 0) return [];
  const slotLevel = lvl >= 17 ? 5 : lvl >= 11 ? 4 : lvl >= 5 ? 3 : lvl >= 2 ? 2 : 1;
  const count = lvl >= 17 ? 4 : lvl >= 11 ? 3 : lvl >= 2 ? 2 : 1;
  const cells = new Array(slotLevel).fill(0);
  cells[slotLevel - 1] = count;
  return trimSlotRow(cells);
}

/** N1HB Warlock pact-magic row for an effective caster level, capped at 20. */
export function n1hbPactSlotRow(level) {
  return N1HB_PACT_SLOTS[clampLevel(level)] || [];
}

/** Slot row for an explicit class caster-progression override. */
export function casterOverrideSlotRow(type, level) {
  const lvl = Math.max(0, Math.trunc(Number(level) || 0));
  if (lvl <= 0) return [];
  switch (type) {
    case 'quarter':
    case 'third':
    case 'half':
    case 'two-thirds':
    case 'three-fourths':
      return fullCasterSlotRow(Math.ceil(lvl * CASTER_OVERRIDE_FRACTION[type]));
    case 'full': return fullCasterSlotRow(lvl);
    case 'pact': return n1hbPactSlotRow(lvl);
    default: return [];
  }
}

/** Effective shared-caster level from an explicit override; pact slots are tracked separately. */
export function casterLevelContributionForOverride(type, level) {
  const lvl = Math.max(0, Math.trunc(Number(level) || 0));
  if (lvl <= 0) return 0;
  if (type === 'full') return lvl;
  if (type === 'pact') return 0;
  return Object.hasOwn(CASTER_OVERRIDE_FRACTION, type)
    ? Math.ceil(lvl * CASTER_OVERRIDE_FRACTION[type])
    : 0;
}

export function normalizeCasterProgressionType(value) {
  if (typeof value !== 'string') return null;
  const raw = value.trim().toLowerCase();
  if (!raw) return null;
  if (raw === 'artiicer') return 'artificer';
  if (raw === '1/2' || raw === 'half') return 'half';
  if (raw === '1/3' || raw === 'third') return 'third';
  if (raw === '1/4' || raw === 'quarter') return 'quarter';
  if (raw === 'none' || raw === 'noncaster' || raw === 'non-caster') return 'none';
  return raw;
}

/** Single-class fallback row from a 5etools `casterProgression` type when no table is available. */
export function slotRowFromCasterProgression(type, level) {
  const lvl = Math.max(0, Math.trunc(Number(level) || 0));
  if (lvl <= 0) return [];
  switch (normalizeCasterProgressionType(type)) {
    case 'full': return fullCasterSlotRow(lvl);
    case 'pact': return pactSlotRow(lvl);
    // Standard 2014 half-casters gain slots at class level 2; artificer (and the
    // N1HB half-caster tables that use the same label) round up from level 1.
    case 'half': return lvl >= 2 ? fullCasterSlotRow(Math.ceil(lvl / 2)) : [];
    case 'artificer': return fullCasterSlotRow(Math.ceil(lvl / 2));
    // Standard one-third/quarter casters use their class-level tables rounded down;
    // the explicit casterOverride checkboxes use the separate ceil(level * fraction) rule.
    case 'third': return fullCasterSlotRow(Math.floor(lvl / 3));
    case 'quarter': return fullCasterSlotRow(Math.floor(lvl / 4));
    case 'two-thirds': return fullCasterSlotRow(Math.ceil(lvl * CASTER_OVERRIDE_FRACTION['two-thirds']));
    case 'three-fourths': return fullCasterSlotRow(Math.ceil(lvl * CASTER_OVERRIDE_FRACTION['three-fourths']));
    default: return [];
  }
}

/** Effective caster-level contribution used when combining multiple casting classes. */
export function casterLevelContributionForProgression(type, level) {
  const lvl = Math.max(0, Math.trunc(Number(level) || 0));
  if (lvl <= 0) return 0;
  switch (normalizeCasterProgressionType(type)) {
    case 'full': return lvl;
    // 5e multiclassing: half casters add half their levels rounded down; artificers round up.
    case 'half': return Math.floor(lvl / 2);
    case 'artificer': return Math.ceil(lvl / 2);
    case 'third': return Math.floor(lvl / 3);
    case 'quarter': return Math.floor(lvl / 4);
    case 'two-thirds': return Math.ceil(lvl * CASTER_OVERRIDE_FRACTION['two-thirds']);
    case 'three-fourths': return Math.ceil(lvl * CASTER_OVERRIDE_FRACTION['three-fourths']);
    default: return 0;
  }
}
