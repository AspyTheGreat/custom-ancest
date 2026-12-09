// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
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

/** Browser-local named character sheets, separate from the active working copy. */
export function createLocalVaultAdapter(storage, key = 'nat1.sheet-vault.v1') {
  const ls = storage || (typeof localStorage !== 'undefined' ? localStorage : null);

  function read() {
    if (!ls) throw new Error('Browser storage is unavailable.');
    const raw = ls.getItem(key);
    if (!raw) return [];

    let records;
    try {
      records = JSON.parse(raw);
    } catch {
      throw new Error('The saved character vault is unreadable. Export or remove its browser storage entry to continue.');
    }
    if (!Array.isArray(records)) throw new Error('The saved character vault has an invalid format.');

    return records.map((record) => {
      const character = record && typeof record === 'object' && !Array.isArray(record)
        ? migrate(record.character)
        : null;
      if (!character || typeof record.id !== 'string' || record.id !== character.id ||
          typeof record.name !== 'string' || !record.name.trim()) {
        throw new Error('The saved character vault contains an invalid entry.');
      }
      return {
        id: character.id,
        name: record.name,
        campaignName: typeof character.campaign === 'string' ? character.campaign : '',
        character,
        createdAt: typeof record.createdAt === 'string' ? record.createdAt : null,
        updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : null,
      };
    });
  }

  return {
    async list() {
      return read().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    },
    async save(value, name = value?.name) {
      if (!ls) throw new Error('Browser storage is unavailable.');
      if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.id !== 'string' || !value.id) {
        throw new Error('A valid character sheet is required.');
      }
      const displayName = String(name || '').trim() || 'Unnamed character';
      if ([...displayName].length > 160) throw new Error('Character names must be 160 characters or fewer.');

      const records = read();
      const now = new Date().toISOString();
      const existing = records.find((record) => record.id === value.id);
      const record = {
        id: value.id,
        name: displayName,
        campaignName: typeof value.campaign === 'string' ? value.campaign : '',
        character: migrate(value),
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      ls.setItem(key, JSON.stringify([...records.filter((item) => item.id !== value.id), record]));
      return record;
    },
    async remove(id) {
      if (!ls) throw new Error('Browser storage is unavailable.');
      const records = read();
      const next = records.filter((record) => record.id !== id);
      if (next.length === records.length) return false;
      ls.setItem(key, JSON.stringify(next));
      return true;
    },
  };
}

export function emptyCharacter() { return createCharacter(); }
