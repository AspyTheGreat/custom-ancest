// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryProvider, resolveContentRef, keyOf } from '../src/index.js';

const fighter = { name: 'Fighter', source: 'N1HB', hd: { number: 1, faces: 10 }, proficiency: ['str', 'con'], spellcastingAbility: null };
const provider = createMemoryProvider({ class: [fighter], spell: [{ name: 'Acid Splash', source: 'XPHB', level: 0 }] });

test('keyOf matches name|source lowercased', () => {
  assert.equal(keyOf(fighter), 'fighter|n1hb');
});

test('resolve reference returns entity', async () => {
  const r = await resolveContentRef(provider, { type: 'class', name: 'Fighter', source: 'N1HB' });
  assert.equal(r.resolved, true);
  assert.equal(r.entity.name, 'Fighter');
});

test('resolve is source-agnostic when source omitted', async () => {
  const r = await resolveContentRef(provider, { type: 'class', name: 'Fighter' });
  assert.equal(r.resolved, true);
});

test('unresolved refs are flagged, not dropped', async () => {
  const r = await resolveContentRef(provider, { type: 'class', name: 'Nope', source: 'XPHB' });
  assert.equal(r.resolved, false);
  assert.ok(r.issues.some((i) => i.code === 'unresolved'));
  assert.equal(r.ref.name, 'Nope');
});

test('snapshot mode uses embedded copy, no provider', async () => {
  const homebrew = { name: 'Stormblade', source: 'HB', hd: { faces: 8 } };
  const r = await resolveContentRef(null, { type: 'class', mode: 'snapshot', name: 'Stormblade', snapshot: homebrew });
  assert.equal(r.resolved, true);
  assert.equal(r.entity.name, 'Stormblade');
});

test('appended data merges without mutating base', async () => {
  const base = { name: 'Fighter', source: 'N1HB', entries: ['original'] };
  const localProvider = createMemoryProvider({ class: [base] });
  const r = await resolveContentRef(localProvider, { type: 'class', name: 'Fighter', source: 'N1HB', appended: [{ entries: ['extra'] }] });
  assert.deepEqual(r.entity.entries, ['original', 'extra']); // merged view
  assert.deepEqual(base.entries, ['original']); // original entity untouched
  assert.deepEqual(fighter.entries, undefined); // global compendium never mutated
});
