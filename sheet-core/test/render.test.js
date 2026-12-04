// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderInline, renderEntries, escapeHtml } from '../src/index.js';

test('escapes untrusted text', () => {
  assert.equal(escapeHtml('<img onerror=x>'), '&lt;img onerror=x&gt;');
});

test('inline tags render readable text, no HTML injection', () => {
  assert.match(renderInline('{@damage 1d6} fire'), /1d6/);
  assert.match(renderInline('{@item Longsword|PHB}'), /Longsword/);
  assert.match(renderInline('{@spell Fireball|PHB}'), /Fireball/);
  assert.match(renderInline('<script>alert(1)</script>'), /&lt;script&gt;/);
  assert.match(renderInline('**bold**'), /<strong>bold<\/strong>/);
});

test('entries tree renders lists + named entries', () => {
  const html = renderEntries([
    'plain',
    { type: 'entries', name: 'Section', entries: ['a', 'b'] },
    { type: 'list', items: ['x', 'y'] },
  ]);
  assert.match(html, /plain/);
  assert.match(html, /Section/);
  assert.match(html, /<ul>/);
  assert.match(html, /x/);
});

test('unknown tag degrades to display text', () => {
  assert.equal(renderInline('{@unknownthing Foo|bar}'), 'Foo');
});
