// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCharacter, createLocalVaultAdapter } from '../src/index.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); },
  };
}

test('local character vault upserts by character id and removes saved entries', async () => {
  const vault = createLocalVaultAdapter(memoryStorage());
  const character = createCharacter({ name: 'Sable', campaign: 'Into the Wilds' });

  await vault.save(character);
  await vault.save({ ...character, name: 'Sable, Revised' });

  const entries = await vault.list();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].id, character.id);
  assert.equal(entries[0].campaignName, 'Into the Wilds');
  assert.equal(entries[0].character.name, 'Sable, Revised');
  assert.equal(await vault.remove(character.id), true);
  assert.deepEqual(await vault.list(), []);
  assert.equal(await vault.remove(character.id), false);
});

test('local character vault surfaces corrupt data and storage failures', async () => {
  const storage = memoryStorage();
  storage.setItem('test-vault', '{broken');
  const vault = createLocalVaultAdapter(storage, 'test-vault');
  await assert.rejects(vault.list(), /vault is unreadable/);

  const unavailable = createLocalVaultAdapter({
    getItem() { return null; },
    setItem() { throw new Error('quota exceeded'); },
  });
  await assert.rejects(unavailable.save(createCharacter()), /quota exceeded/);
});
