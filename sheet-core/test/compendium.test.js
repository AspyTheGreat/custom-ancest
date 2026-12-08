// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryProvider, createFetchProvider, resolveContentRef, keyOf } from '../src/index.js';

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

test('class hit dice uses generated summary without reading every class file', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    if (String(url).endsWith('/data/class/class-hit-dice.json')) {
      return { ok: true, json: async () => [{ name: 'Fighter', source: 'N1HB', faces: 10 }] };
    }
    return { ok: false };
  };
  const p = createFetchProvider('http://compendium', { fetchImpl });
  assert.equal(await p.getClassHitDiceFaces('fighter', 'n1hb'), 10);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].endsWith('/data/class/class-hit-dice.json'));
});

test('class hit dice preserves source matching and source-agnostic fallback', async () => {
  const fetchImpl = async (url) => {
    if (String(url).endsWith('/data/class/class-hit-dice.json')) {
      return { ok: true, json: async () => [
        { name: 'Fighter', source: 'PHB', faces: 10 },
        { name: 'Fighter', source: 'N1HB', faces: 12 },
      ] };
    }
    return { ok: false };
  };
  const p = createFetchProvider('http://compendium', { fetchImpl });
  assert.equal(await p.getClassHitDiceFaces('Fighter', 'n1hb'), 12);
  assert.equal(await p.getClassHitDiceFaces('Fighter', 'XPHB'), 10);
});

test('concurrent reads share in-flight requests', async () => {
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const fetchImpl = async (url) => {
    calls++;
    await gate;
    if (String(url).endsWith('/data/class/class-hit-dice.json')) {
      return { ok: true, json: async () => [{ name: 'Fighter', source: 'N1HB', faces: 10 }] };
    }
    return { ok: false };
  };
  const p = createFetchProvider('http://compendium', { fetchImpl });
  const pending = Promise.all([
    p.getClassHitDiceFaces('Fighter', 'N1HB'),
    p.getClassHitDiceFaces('Fighter', 'N1HB'),
  ]);
  release();
  assert.deepEqual(await pending, [10, 10]);
  assert.equal(calls, 1);
});

test('appended data merges without mutating base', async () => {
  const base = { name: 'Fighter', source: 'N1HB', entries: ['original'] };
  const localProvider = createMemoryProvider({ class: [base] });
  const r = await resolveContentRef(localProvider, { type: 'class', name: 'Fighter', source: 'N1HB', appended: [{ entries: ['extra'] }] });
  assert.deepEqual(r.entity.entries, ['original', 'extra']); // merged view
  assert.deepEqual(base.entries, ['original']); // original entity untouched
  assert.deepEqual(fighter.entries, undefined); // global compendium never mutated
});
