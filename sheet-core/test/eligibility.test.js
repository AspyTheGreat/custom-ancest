// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkEligibility, buildEligibilityContext, createCharacter,
  registerRule, hasEligibilityInfo, ELIGIBLE, INELIGIBLE, UNKNOWN,
} from '../src/index.js';

function ctxFor(overrides = {}) {
  const c = createCharacter();
  Object.assign(c, overrides);
  return buildEligibilityContext(c);
}

test('no eligibility info => unknown (NOT auto-eligible)', () => {
  const r = checkEligibility({ name: 'Fireball', source: 'XPHB', level: 3 }, ctxFor());
  assert.equal(r.status, UNKNOWN);
  assert.equal(r.known, false);
  assert.equal(r.hasEligibilityInfo, false);
});

test('does NOT infer eligibility from entries/description text', () => {
  const r = checkEligibility({ name: 'X', source: 'PHB', entries: ['Requires level 5.', 'Prerequisite: Strength 13.'] }, ctxFor());
  assert.equal(r.status, UNKNOWN);
});

test('existing 5etools `prerequisite` is NOT auto-read as eligibility', () => {
  const r = checkEligibility({ name: 'Feat', source: 'PHB', prerequisite: [{ ability: { str: 13 } }] }, ctxFor());
  assert.equal(r.status, UNKNOWN); // not converted in v1; separate later adapter
});

test('minLevel rule evaluates against context level', () => {
  const entry = { name: 'X', source: 'PHB', eligibility: [{ type: 'minLevel', value: 5 }] };
  const low = checkEligibility(entry, ctxFor({ classes: [{ ref: { name: 'Fighter', source: 'N1HB' }, level: 3 }] }));
  const high = checkEligibility(entry, ctxFor({ classes: [{ ref: { name: 'Fighter', source: 'N1HB' }, level: 6 }] }));
  assert.equal(low.status, INELIGIBLE);
  assert.equal(high.status, ELIGIBLE);
  assert.ok(low.warning && !high.warning);
});

test('class requirement', () => {
  const entry = { name: 'X', source: 'PHB', eligibility: [{ type: 'class', className: 'Fighter' }] };
  assert.equal(checkEligibility(entry, ctxFor({ classes: [{ ref: { name: 'Fighter', source: 'N1HB' }, level: 1 }] })).status, ELIGIBLE);
  assert.equal(checkEligibility(entry, ctxFor({ classes: [{ ref: { name: 'Wizard', source: 'XPHB' }, level: 1 }] })).status, INELIGIBLE);
});

test('ability score requirement', () => {
  const entry = { name: 'X', source: 'PHB', eligibility: [{ type: 'ability', ability: 'str', value: 13 }] };
  assert.equal(checkEligibility(entry, ctxFor({ abilities: { scores: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } } })).status, ELIGIBLE);
  assert.equal(checkEligibility(entry, ctxFor({ abilities: { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } } })).status, INELIGIBLE);
});

test('proficiency requirement', () => {
  const entry = { name: 'X', source: 'PHB', eligibility: [{ type: 'proficiency', kind: 'skills', name: 'Athletics' }] };
  assert.equal(checkEligibility(entry, ctxFor({ proficiencies: { skills: ['Athletics'] } })).status, ELIGIBLE);
  assert.equal(checkEligibility(entry, ctxFor({ proficiencies: { skills: [] } })).status, INELIGIBLE);
});

test('unknown rule type => unknown, not failure', () => {
  const entry = { name: 'X', source: 'PHB', eligibility: [{ type: 'futureRule', foo: 1 }] };
  assert.equal(checkEligibility(entry, ctxFor()).status, UNKNOWN);
});

test('pluggable: registerRule adds a new rule type without rewrite', () => {
  registerRule('alignment', (rule, ctx) => ({ known: true, met: ctx.alignment === rule.value, reason: 'alignment' }));
  const entry = { name: 'X', source: 'PHB', eligibility: [{ type: 'alignment', value: 'Good' }] };
  const c = ctxFor(); c.alignment = 'Good';
  assert.equal(checkEligibility(entry, c).status, ELIGIBLE);
});

test('hasEligibilityInfo detects structured field only', () => {
  assert.equal(hasEligibilityInfo({ eligibility: [] }), false);
  assert.equal(hasEligibilityInfo({ eligibility: [{ type: 'minLevel', value: 1 }] }), true);
  assert.equal(hasEligibilityInfo({ entries: ['requires level 5'] }), false);
});

test('never throws on malformed entries', () => {
  assert.doesNotThrow(() => checkEligibility(null, {}));
  assert.doesNotThrow(() => checkEligibility({ eligibility: 'notarray' }, {}));
  assert.equal(checkEligibility({ eligibility: [{ type: 'minLevel', value: 'x' }] }, ctxFor()).status !== undefined, true);
});
