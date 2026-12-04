// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Persistence port. sheet-core never touches localStorage/filesystem itself.
import { migrate, createCharacter } from './schema.js';

export function serialize(character) { return JSON.stringify(character, null, 2); }
export function deserialize(text) {
  try { return migrate(JSON.parse(text)); } catch { return null; }
}
export function exportBlob(character) { return new Blob([serialize(character)], { type: 'application/json' }); }

/** In-memory storage adapter (works everywhere, incl. VTT). */
export function createMemoryStorage() {
  const map = new Map();
  return {
    async load(key) { return map.has(key) ? map.get(key) : null; },
    async save(key, value) { map.set(key, value); },
    async remove(key) { map.delete(key); },
  };
}

/** Website adapter over window.localStorage. Keeps existing nat1.* keys where sensible. */
export function createLocalStorageAdapter(storage, key = 'nat1.sheet.v1') {
  const ls = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  return {
    async load(k = key) {
      try { const raw = ls && ls.getItem(k); return raw ? deserialize(raw) : null; } catch { return null; }
    },
    async save(value, k = key) {
      try { ls && ls.setItem(k, serialize(typeof value === 'string' ? deserialize(value) : value)); } catch { /* quota */ }
    },
    async remove(k = key) { try { ls && ls.removeItem(k); } catch { /* ignore */ } },
  };
}

export function emptyCharacter() { return createCharacter(); }
