// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// CompendiumProvider: read-only resolution against existing 5etools data.
// No compendium schema changes. Sheet edits never write back.
import { keyOf, applyAppended } from './content-ref.js';

// 5etools entity kind -> { file(s), listKey }
export const KINDS = {
  class: { source: 'class-index', listKey: 'class' },
  subclass: { source: 'class-index', listKey: 'subclass' },
  classfeature: { source: 'class-index', listKey: 'classFeature' },
  subclassfeature: { source: 'class-index', listKey: 'subclassFeature' },
  race: { source: 'races.json', listKey: 'race' },
  subrace: { source: 'races.json', listKey: 'subrace' },
  background: { source: 'backgrounds.json', listKey: 'background' },
  feat: { source: 'feats.json', listKey: 'feat' },
  optionalfeature: { source: 'optionalfeatures.json', listKey: 'optionalfeature' },
  spell: { source: 'spells-index', listKey: 'spell' },
  item: { source: 'items.json', listKey: 'item' },
  baseitem: { source: 'items-base.json', listKey: 'baseitem' },
  itemgroup: { source: 'items.json', listKey: 'itemGroup' },
};

export const SPELL_LEVELS = [0,1,2,3,4,5,6,7,8,9];

/** In-memory provider (tests, VTT, preloaded data). */
export function createMemoryProvider(data = {}) {
  // data: { kind: [entities...] }
  const index = {};
  for (const [kind, list] of Object.entries(data)) {
    index[kind] = new Map((list || []).map((e) => [keyOf(e), e]));
  }
  return {
    kind: 'memory',
    async list(kind) { return [...(index[kind] || new Map()).values()]; },
    async get(type, name, source) {
      const m = index[type];
      if (!m) return null;
      if (source) return m.get(`${name.toLowerCase()}|${source.toLowerCase()}`) || null;
      // find any source if none specified
      for (const [k, v] of m) if (k.startsWith(`${name.toLowerCase()}|`)) return v;
      return null;
    },
  };
}

/**
 * Fetch provider over the static compendium directory.
 * baseUrl points at compendium root (e.g. "../compendium"). Read-only.
 * Class + spell files use per-source indexes; other kinds are single files.
 */
export function createFetchProvider(baseUrl, { fetchImpl } = {}) {
  const f = fetchImpl || (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null);
  if (!f) throw new Error('no fetch implementation available');
  const root = baseUrl.replace(/\/+$/, '');
  const cache = new Map();

  async function loadJson(rel) {
    if (cache.has(rel)) return cache.get(rel);
    const pending = (async () => {
      const res = await f(`${root}/${rel}`);
      if (!res.ok) return null;
      return res.json();
    })();
    cache.set(rel, pending);
    try {
      return await pending;
    } catch (e) {
      if (cache.get(rel) === pending) cache.delete(rel);
      throw e;
    }
  }

  async function classFiles() {
    const idx = await loadJson('data/class/index.json');
    return idx ? Object.values(idx) : [];
  }

  async function spellFiles() {
    const idx = await loadJson('data/spells/index.json');
    return idx ? Object.values(idx) : [];
  }

  async function listKind(kind) {
    const meta = KINDS[kind];
    if (!meta) return [];
    if (meta.source === 'class-index') {
      const files = await classFiles();
      const out = [];
      for (const file of files) {
        const json = await loadJson(`data/class/${file}`);
        if (json && Array.isArray(json[meta.listKey])) out.push(...json[meta.listKey]);
      }
      return out;
    }
    if (meta.source === 'spells-index') {
      const files = await spellFiles();
      const out = [];
      for (const file of files) {
        const json = await loadJson(`data/spells/${file}`);
        if (json && Array.isArray(json.spell)) out.push(...json.spell);
      }
      return out;
    }
    const json = await loadJson(`data/${meta.source}`);
    return json && Array.isArray(json[meta.listKey]) ? json[meta.listKey] : [];
  }

  function nameMatches(entity, name) {
    return (entity.name || '').toLowerCase() === String(name || '').toLowerCase();
  }

  function sourceMatches(entity, source) {
    return (entity.source || '').toLowerCase() === String(source || '').toLowerCase();
  }

  function findEntity(list, name, source, { copyFilter = true } = {}) {
    // prefer entities that carry their own data; 5etools `_copy` variants are inherited elsewhere
    const pool = copyFilter && list.some((e) => !e._copy) ? list.filter((e) => !e._copy) : list;
    if (source) {
      const withSource = pool.find((e) => nameMatches(e, name) && sourceMatches(e, source));
      if (withSource) return withSource;
    }
    return pool.find((e) => nameMatches(e, name)) || null;
  }

  function validHitDiceFaces(value) {
    const faces = Number(value);
    return Number.isInteger(faces) && faces >= 2 && faces <= 100 ? faces : null;
  }

  return {
    kind: 'fetch',
    async list(kind) { return listKind(kind); },
    async get(type, name, source) {
      const list = await listKind(type);
      return findEntity(list, name, source);
    },
    async getClassHitDiceFaces(name, source) {
      const generated = await loadJson('data/class/class-hit-dice.json');
      if (Array.isArray(generated)) {
        const pool = generated
          .map((e) => ({ ...e, source: e.source || '' }))
          .filter((e) => validHitDiceFaces(e.faces) != null);
        const hit = findEntity(pool, name, source);
        const generatedFaces = hit ? validHitDiceFaces(hit.faces) : null;
        if (generatedFaces != null) return generatedFaces;
      }

      // Backward-compatible fallback for checkouts without the generated summary or newly added classes.
      const list = await listKind('class');
      const hit = findEntity(list, name, source);
      return hit ? validHitDiceFaces(hit.hd && hit.hd.faces) : null;
    },
  };
}

/**
 * Resolve a ContentRef.
 * - mode 'snapshot': embedded copy, no provider call
 * - mode 'reference': provider lookup; appended merged; unresolved flagged, never dropped
 */
export async function resolveContentRef(provider, contentRef) {
  if (!contentRef) return { entity: null, resolved: false, appended: [], issues: [] };
  if (contentRef.mode === 'snapshot' && contentRef.snapshot) {
    return { entity: applyAppended(contentRef.snapshot, contentRef.appended), resolved: true, snapshot: true, appended: contentRef.appended || [], issues: [] };
  }
  const type = contentRef.type || contentRef.kind;
  const name = contentRef.name;
  const source = contentRef.source;
  let entity = null;
  try {
    entity = provider ? await provider.get(type, name, source) : null;
  } catch (e) {
    return { entity: null, resolved: false, appended: contentRef.appended || [], issues: [{ code: 'resolve-error', message: String(e) }], ref: contentRef };
  }
  if (!entity) {
    return { entity: null, resolved: false, appended: contentRef.appended || [], issues: [{ code: 'unresolved', message: `unresolved ${type} ${name}|${source || ''}` }], ref: contentRef };
  }
  return { entity: applyAppended(entity, contentRef.appended), resolved: true, appended: contentRef.appended || [], issues: [], ref: contentRef };
}
