// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Compendium -> sheet drag-and-drop.
// Consumes the compendium's "ve-Import" drag payload ({type, page, source, hash}; see
// compendium/js/render.js handleLinkDragStart + compendium/js/utils.js ExtensionUtil.doDragStart
// + compendium/js/nat1-dnd.js). Resolves kind + name + source, then adds via sheet-core
// addEntryToCharacter (stores a ContentRef, never copies compendium text, never writes back).
// Nothing is ever dropped: unresolvable entries are stored as bare references (sheet-core flags unresolved).
import { CLASS_IMPORT_MAX_LEVEL, addClassImport, addEntryToCharacter, createFetchProvider, parseClassImportLevel } from '../sheet-core/src/index.js';

export const DRAG_TYPE_IMPORT = 've-Import';   // matches compendium VeCt.DRAG_TYPE_IMPORT
export const MESSAGE_TYPE_DROP = 'nat1:drop';  // portable iframe bridge message type
const HASH_LIST_SEP = '_';                     // matches compendium HASH_LIST_SEP
const MIME_JSON = 'application/json';

// compendium page (UrlUtil.PG_*) or hover-link data-vet-page -> sheet-core kind
export const PAGE_TO_KIND = {
  'spells.html': 'spell',
  'items.html': 'item',
  'feats.html': 'feat',
  'backgrounds.html': 'background',
  'races.html': 'race',
  'optionalfeatures.html': 'optionalfeature',
  'classes.html': 'class',
  'subclass': 'subclass',
  'classfeature': 'classfeature',
  'subclassfeature': 'subclassfeature',
};

// kinds to try, in order, when resolving the full entity (sheet-core provider kinds)
const KIND_CANDIDATES = {
  item: ['item', 'baseitem'],       // items.html lists both; split across items.json / items-base.json
  race: ['race', 'subrace'],        // races.html lists both
};

let _provider = null;
let _providerRoot = null;
function provider(root) {
  if (!_provider || _providerRoot !== root) { _provider = createFetchProvider(root); _providerRoot = root; }
  return _provider;
}

/** 5etools hash parts: split on _; each part is URL-encoded lowercase. */
export function decodeHashParts(hash) {
  return String(hash || '').split(HASH_LIST_SEP).map((p) => {
    try { return decodeURIComponent(p); } catch { return p; }
  });
}

/** kind for a compendium page value; null when the page has no sheet target. */
export function kindForPage(page) {
  return PAGE_TO_KIND[(page || '').trim()] || null;
}

/** Extract {kind, name, source} from a ve-Import payload. */
export function parseImportPayload(payload) {
  if (!payload || typeof payload !== 'object') return null;
  if (payload.type && payload.type !== DRAG_TYPE_IMPORT) return null;
  // also accept a raw {kind, name, source} shape
  const kind = kindForPage(payload.page || payload.kind || payload.type) || payload.kind || null;
  const name = payload.name || null;
  const source = payload.source || null;
  const extra = {
    className: payload.className || null,
    classSource: payload.classSource || null,
    subclassShortName: payload.subclassShortName || null,
  };
  if (!payload.hash) {
    if (kind && name) return { kind, name, source: source || '', page: payload.page || '', ...extra };
    return null;
  }
  const parts = decodeHashParts(payload.hash);
  const hashName = parts[0] || null;
  const hashSource = parts[1] || '';
  const outName = name || hashName;
  if (!kind || !outName) return null;
  return { kind, name: outName, source: source || hashSource, page: payload.page || '', ...extra };
}

/** Resolve full entity via sheet-core fetch provider; null if unresolvable. */
async function resolveEntity(root, { kind, name, source, className, classSource }, providerInstance = provider(root)) {
  const p = providerInstance;
  try {
    if (kind === 'class' && typeof p.getClassBundle === 'function') {
      const hit = await p.getClassBundle(name, source || undefined);
      if (hit) return { entity: hit, kind };
    }
    if (kind === 'subclass' && typeof p.getSubclassBundle === 'function') {
      const hit = await p.getSubclassBundle(name, source || undefined, { className: className || undefined, classSource: classSource || undefined });
      if (hit) return { entity: hit, kind };
    }
  } catch { /* fall through to the generic provider path */ }

  const candidates = KIND_CANDIDATES[kind] || [kind];
  for (const k of candidates) {
    try {
      const hit = await p.get(k, name, source || undefined) || await p.get(k, name);
      if (hit) return { entity: hit, kind: k };
    } catch { /* unresolved is flagged, never dropped */ }
  }
  return null;
}

function resolveFeatureEntity(providerInstance, kind, parsedRef, context) {
  const p = providerInstance;
  if (kind === 'classfeature' && typeof p.getClassFeature === 'function') {
    return p.getClassFeature(parsedRef, context);
  }
  if (kind === 'subclassfeature' && typeof p.getSubclassFeature === 'function') {
    return p.getSubclassFeature(parsedRef, context);
  }
  const name = (parsedRef && parsedRef.name) || '';
  const source = (parsedRef && parsedRef.source) || undefined;
  return p.get(kind, name, source) || p.get(kind, name);
}

/** Add one compendium payload to the character. Returns sheet-core result or null. */
export async function addPayloadToCharacter(character, payload, { compendiumBaseUrl, provider: providerOverride, level = 1 } = {}) {
  const parsed = parseImportPayload(payload);
  if (!parsed) return null;
  const root = compendiumBaseUrl || new URL('../compendium', location.href).href;
  const p = providerOverride || provider(root);

  let kind = parsed.kind;
  let entry = { name: parsed.name, source: parsed.source };
  const resolved = await resolveEntity(root, parsed, p);
  if (resolved) { kind = resolved.kind; entry = resolved.entity; }

  if (kind === 'class') {
    return addClassImport(character, {
      classEntity: entry,
      level,
      resolveFeature: (refKind, refParsed, rawRef) => resolveFeatureEntity(p, refKind, rawRef || refParsed, { classEntity: entry }),
    });
  }

  if (kind === 'subclass') {
    const className = parsed.className || entry.className || '';
    const classSource = parsed.classSource || entry.classSource || '';
    let classEntity = null;
    if (className) {
      const classResolved = await resolveEntity(root, { kind: 'class', name: className, source: classSource }, p);
      classEntity = classResolved && classResolved.entity;
    }
    if (!classEntity) {
      classEntity = {
        name: className || 'Class',
        source: classSource || entry.source || '',
        classFeatures: [],
      };
    }
    return addClassImport(character, {
      classEntity,
      subclassEntity: entry,
      level,
      resolveFeature: (refKind, refParsed, rawRef) => resolveFeatureEntity(p, refKind, rawRef || refParsed, { classEntity, subclassEntity: entry }),
    });
  }

  return addEntryToCharacter(character, kind, entry);
}

function readPayload(evt) {
  try {
    const raw = evt.dataTransfer && evt.dataTransfer.getData(MIME_JSON);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch { return null; }
}

function hasImportData(evt) {
  try {
    const types = [...(evt.dataTransfer?.types || [])];
    return types.includes(MIME_JSON) || types.includes('text/uri-list');
  } catch { return false; }
}

function sameNameSource(ref, name, source) {
  if (!ref || !name) return false;
  if (String(ref.name || '').toLowerCase() !== String(name).toLowerCase()) return false;
  return !source || String(ref.source || '').toLowerCase() === String(source).toLowerCase();
}

function existingClassLevel(character, parsed) {
  const classes = Array.isArray(character && character.classes) ? character.classes : [];
  if (parsed.kind === 'class') {
    const hit = classes.find((entry) => sameNameSource(entry.ref, parsed.name, parsed.source));
    return hit ? Math.max(1, Number(hit.level) || 1) : null;
  }
  if (parsed.kind === 'subclass') {
    const hit = classes.find((entry) => sameNameSource(entry.subclass, parsed.name, parsed.source)
      || (parsed.className && sameNameSource(entry.ref, parsed.className, parsed.classSource)));
    return hit ? Math.max(1, Number(hit.level) || 1) : null;
  }
  return null;
}

function askImportLevel(win, hooks, character, parsed) {
  const suggested = existingClassLevel(character, parsed) || 1;
  const label = parsed.kind === 'subclass' && parsed.className
    ? `${parsed.name} (${parsed.className})`
    : parsed.name;
  let answer;
  if (typeof hooks.promptLevel === 'function') {
    answer = hooks.promptLevel({ ...parsed, defaultLevel: suggested });
  } else if (typeof win.prompt === 'function') {
    answer = win.prompt(
      `Import ${label || 'this class'} through level (1-${CLASS_IMPORT_MAX_LEVEL}):`,
      String(suggested),
    );
  } else {
    answer = String(suggested);
  }
  if (answer == null) return null;
  const level = parseClassImportLevel(answer);
  if (level != null) return level;
  if (typeof win.alert === 'function') win.alert(`Enter a whole number from 1 to ${CLASS_IMPORT_MAX_LEVEL}.`);
  return null;
}

/**
 * Wire drop handling. Listens on `document` (works standalone + inside the portable iframe).
 * @param {HTMLElement} root element to flag with nat1-drop-active
 * @param {{getCharacter, setCharacter, persist, render, compendiumBaseUrl, provider}} hooks
 */
export function initCompendiumDrop(root, hooks) {
  const doc = root.ownerDocument || document;
  const win = doc.defaultView || window;
  const compendiumBaseUrl = hooks.compendiumBaseUrl || new URL('../compendium', win.location.href).href;
  const flagEl = root || doc.body;

  let depth = 0;
  const setActive = (on) => { if (flagEl) flagEl.classList.toggle('nat1-drop-active', on); };

  async function applyPayload(payload) {
    const before = hooks.getCharacter();
    const parsed = parseImportPayload(payload);
    let level = 1;
    if (parsed && (parsed.kind === 'class' || parsed.kind === 'subclass')) {
      const chosen = askImportLevel(win, hooks, before, parsed);
      if (chosen == null) return null;
      level = chosen;
    }
    const result = await addPayloadToCharacter(before, payload, { compendiumBaseUrl, provider: hooks.provider, level });
    if (!result || !result.added) return result || null;
    hooks.setCharacter(result.character);
    result.character.updatedAt = new Date().toISOString();
    await hooks.persist();
    hooks.render();
    return result;
  }

  doc.addEventListener('dragover', (e) => {
    if (!hasImportData(e)) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'copy'; } catch { /* noop */ }
  });
  doc.addEventListener('dragenter', (e) => { if (hasImportData(e)) { depth++; setActive(true); } });
  doc.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) setActive(false); });
  doc.addEventListener('drop', async (e) => {
    const payload = readPayload(e);
    depth = 0; setActive(false);
    if (!payload) return;
    e.preventDefault(); e.stopPropagation();
    await applyPayload(payload);
  });

  // portable-shell bridge: parent forwards drops that landed on the dock chrome
  win.addEventListener('message', async (e) => {
    if (!e || !e.data || e.data.type !== MESSAGE_TYPE_DROP) return;
    await applyPayload(e.data.payload);
  });

  return { applyPayload };
}
