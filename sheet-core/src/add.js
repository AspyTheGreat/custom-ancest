// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Adding compendium entries to a character during creation.
// Stores a reference (ContentRef), never copies compendium text; never modifies compendium.
// Ineligible-anyway => appropriate flag stored in character JSON; never blocks.
import { keyOf, snapshot } from './content-ref.js';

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

/** Build a ContentRef from a compendium entry. */
export function refFromEntry(entry, kind) {
  return {
    type: kind,
    name: entry.name || '',
    source: entry.source || '',
    mode: 'reference',
    key: keyOf(entry),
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
    if (!c.classes.some((x) => sameRef(x.ref, ref))) c.classes.push({ ref, subclass: null, level: opts.level ?? 1, appended: [], notes: '' });
    else duplicate = true;
  } else if (target === 'classes.subclass') {
    c.classes = c.classes || [];
    // attach subclass to matching class if provided; otherwise note separately
    const cls = opts.className ? c.classes.find((x) => (x.ref && x.ref.name || '').toLowerCase() === String(opts.className).toLowerCase()) : c.classes[c.classes.length - 1];
    if (cls) cls.subclass = ref; else c.classes.push({ ref: null, subclass: ref, level: 1, appended: [], notes: '' });
  } else if (target === 'features') {
    c.features = c.features || [];
    if (!c.features.some((x) => sameRef(x.ref, ref) || (x.name && x.name === ref.name && x.source === ref.source))) c.features.push(record);
    else duplicate = true;
  } else if (target === 'feats') {
    c.feats = c.feats || [];
    if (!c.feats.some((x) => sameRef(x.ref, ref))) c.feats.push(record); else duplicate = true;
  } else if (target === 'inventory') {
    c.inventory = c.inventory || [];
    c.inventory.push({ ...record, quantity: opts.quantity ?? 1, equipped: false, attuned: false, containerId: null });
  } else if (target === 'spells.known') {
    c.spells = c.spells || { known: [], prepared: [], alwaysPrepared: [], slots: {} };
    c.spells.known = c.spells.known || [];
    if (!c.spells.known.some((x) => sameRef(x.ref, ref) || keyOf(x) === ref.key)) c.spells.known.push(record); else duplicate = true;
  } else if (target === 'identity.species') {
    c.identity = c.identity || {}; c.identity.species = ref;
  } else if (target === 'identity.background') {
    c.identity = c.identity || {}; c.identity.background = ref;
  }

  return { character: c, added: true, duplicate, target, flagged };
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

/** Re-export for convenience. */
export { snapshot };
