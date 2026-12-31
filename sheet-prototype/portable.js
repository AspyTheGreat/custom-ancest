// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Portable character-creation shell for sheet-prototype.
// Canonical sheet = sheet-prototype. Portable across compendium pages.
// Sticky square bottom-left slide-out tab; green Save (floppy); red Cancel (X).
// Character-creation tag; leave-compendium warning; data erased unless logged in (stub).
// No compendium schema change. Host adapter only; sheet-core remains DOM-free.

const TAG_KEY = 'nat1.characterCreator.active';
const SHEET_KEY = 'nat1.sheet-core.prototype';
const LEGACY_SHEET_KEY = 'nat1.characterCreator.sheet';
const FOOTER_KEY = 'nat1.characterCreator.footerSheet';
const PIN_KEY = 'nat1.characterCreator.pinned';
const SIDE_KEY = 'nat1.characterCreator.pinnedSide';
const WIDTH_KEY = 'nat1.characterCreator.pinnedWidth';
const MIN_SHEET_WIDTH = 280;
const MIN_PAGE_WIDTH = 280;
const KEYBOARD_RESIZE_STEP = 24;
const LEAVE_WARNING = 'You are in character-creation mode. Leaving the compendium may erase your character sheet data. Leave anyway?';

export function isLoggedIn() {
  // NOT implemented yet. Returns false so data is erased unless logged in (later).
  try { return !!(window.NAT1_LOGGED_IN || (window.localStorage && localStorage.getItem('nat1.auth.token'))); } catch (e) { return false; }
}
export function isTagActive() { try { return localStorage.getItem(TAG_KEY) === 'true'; } catch (e) { return false; } }
export function setTag(on) { try { localStorage.setItem(TAG_KEY, on ? 'true' : 'false'); } catch (e) {} }
export function isInsideCompendium() { try { return location.pathname.includes('/compendium/'); } catch (e) { return false; } }
export function isCompendiumUrl(u) { try { const x = new URL(u, location.href); return x.origin === location.origin && x.pathname.includes('/compendium/'); } catch (e) { return false; } }

export function eraseCharacterDataUnlessLoggedIn() {
  if (isLoggedIn()) return false;
  try { localStorage.removeItem(SHEET_KEY); localStorage.removeItem(LEGACY_SHEET_KEY); } catch (e) {}
  setTag(false);
  return true;
}

export function saveSheet() {
  // sheet-core sheet already persists; emit save; notify host; NOT clearing tag.
  forwardToSheet({ type: 'nat1:sheet-save' });
  try { window.dispatchEvent(new CustomEvent('nat1:sheet-save', { detail: { savedAt: new Date().toISOString() } })); } catch (e) {}
}

export function cancelSheet() {
  // red X: turn tag off; erase data unless logged in
  eraseCharacterDataUnlessLoggedIn();
  try { window.dispatchEvent(new CustomEvent('nat1:sheet-cancel')); } catch (e) {}
  hideDock();
  removePortable();
}

let minimizeTimer = null;

// Pin state: a pinned sheet fills one side of the viewport. The chosen side is
// remembered so the next creator session keeps the same layout.
let pinned = false;
let pinnedSide = 'left';
let pinnedWidth = null; // px; null means default split (half of viewport)
let prePinGeometry = null;

function readPinState() {
  try {
    pinned = localStorage.getItem(PIN_KEY) === 'true';
    const side = localStorage.getItem(SIDE_KEY);
    if (side === 'left' || side === 'right') pinnedSide = side;
    const width = parseFloat(localStorage.getItem(WIDTH_KEY));
    pinnedWidth = Number.isFinite(width) && width > 0 ? width : null;
  } catch (e) { /* storage unavailable */ }
}

function persistPinState() {
  try {
    localStorage.setItem(PIN_KEY, pinned ? 'true' : 'false');
    localStorage.setItem(SIDE_KEY, pinnedSide);
    if (pinnedWidth == null) localStorage.removeItem(WIDTH_KEY);
    else localStorage.setItem(WIDTH_KEY, String(pinnedWidth));
  } catch (e) { /* storage unavailable */ }
}

function getViewportWidth() {
  return document.documentElement.clientWidth || window.innerWidth || 0;
}

function getPinnedWidthBounds(viewportWidth) {
  const half = Math.floor(viewportWidth / 2);
  const min = Math.min(MIN_SHEET_WIDTH, half);
  const max = Math.max(min, viewportWidth - Math.min(MIN_PAGE_WIDTH, half));
  return {min, max};
}

function clampPinnedWidth(width, viewportWidth) {
  const {min, max} = getPinnedWidthBounds(viewportWidth);
  return Math.round(Math.min(Math.max(width, min), max));
}

// Compendium pages use a few different layout shells. Detect which one is present
// so the whole page can be moved into the half opposite the pinned sheet.
function detectPageLayout() {
  if (document.querySelector('.viewport-wrapper')) return 'viewport';
  if (document.querySelector('.compendium-wrap')) return 'wrap';
  if (document.getElementById('description-panel') && document.getElementById('summary-panel')) return 'custom-ancest';
  return 'flow';
}

function updatePinnedPageMetrics() {
  const body = document.body;
  const layout = detectPageLayout();
  ['viewport', 'wrap', 'custom-ancest', 'flow'].forEach((name) => {
    body.classList.toggle(`nat1-sheet-layout-${name}`, pinned && layout === name);
  });
  body.classList.remove('nat1-sheet-pinned', 'nat1-sheet-pinned-left', 'nat1-sheet-pinned-right');
  body.style.removeProperty('--nat1-sheet-width');
  if (!pinned) return;

  const viewportWidth = getViewportWidth();
  const width = clampPinnedWidth(pinnedWidth == null ? Math.round(viewportWidth / 2) : pinnedWidth, viewportWidth);
  body.classList.add('nat1-sheet-pinned');
  body.classList.add(pinnedSide === 'right' ? 'nat1-sheet-pinned-right' : 'nat1-sheet-pinned-left');
  body.style.setProperty('--nat1-sheet-width', `${width}px`);

  const divider = document.getElementById('nat1-portable-divider');
  if (divider) {
    const {min, max} = getPinnedWidthBounds(viewportWidth);
    divider.setAttribute('aria-valuemin', String(min));
    divider.setAttribute('aria-valuemax', String(max));
    divider.setAttribute('aria-valuenow', String(width));
  }
}

// Draggable separator between the pinned sheet and the compendium page.
function bindPinnedDivider(divider) {
  let drag = null;

  const applyWidth = (rawWidth) => {
    const viewportWidth = getViewportWidth();
    pinnedWidth = clampPinnedWidth(rawWidth, viewportWidth);
    updatePinnedPageMetrics();
  };

  divider.addEventListener('pointerdown', (evt) => {
    if (evt.button !== 0 || !pinned) return;
    const viewportWidth = getViewportWidth();
    const startWidth = clampPinnedWidth(pinnedWidth == null ? Math.round(viewportWidth / 2) : pinnedWidth, viewportWidth);
    drag = {pointerId: evt.pointerId, startX: evt.clientX, startWidth};
    divider.setPointerCapture(evt.pointerId);
    document.body.classList.add('nat1-sheet-resizing');
    evt.preventDefault();
  });

  divider.addEventListener('pointermove', (evt) => {
    if (!drag || evt.pointerId !== drag.pointerId) return;
    const dx = evt.clientX - drag.startX;
    // The divider sits on the inner edge of the sheet, so moving it right grows a
    // left-pinned sheet and shrinks a right-pinned one.
    applyWidth(pinnedSide === 'right' ? drag.startWidth - dx : drag.startWidth + dx);
  });

  const stopDragging = (evt) => {
    if (!drag || evt.pointerId !== drag.pointerId) return;
    drag = null;
    document.body.classList.remove('nat1-sheet-resizing');
    persistPinState();
  };

  divider.addEventListener('pointerup', stopDragging);
  divider.addEventListener('pointercancel', stopDragging);

  divider.addEventListener('keydown', (evt) => {
    if (!pinned || (evt.key !== 'ArrowLeft' && evt.key !== 'ArrowRight')) return;
    const viewportWidth = getViewportWidth();
    const current = clampPinnedWidth(pinnedWidth == null ? Math.round(viewportWidth / 2) : pinnedWidth, viewportWidth);
    const direction = evt.key === 'ArrowRight' ? 1 : -1;
    const next = pinnedSide === 'right' ? current - direction * KEYBOARD_RESIZE_STEP : current + direction * KEYBOARD_RESIZE_STEP;
    applyWidth(next);
    persistPinState();
    evt.preventDefault();
  });
}

function updatePinControls() {
  const pin = document.getElementById('nat1-portable-pin');
  if (pin) {
    pin.classList.toggle('is-active', pinned);
    pin.setAttribute('aria-pressed', pinned ? 'true' : 'false');
    pin.title = pinned ? 'Unpin character sheet' : 'Pin character sheet';
    pin.setAttribute('aria-label', pin.title);
  }
  const side = document.getElementById('nat1-portable-side');
  if (side) {
    const target = pinnedSide === 'left' ? 'right' : 'left';
    side.title = pinned ? `Move pinned sheet to the ${target}` : `Pin sheet to the ${target}`;
    side.setAttribute('aria-label', pinned ? `Move pinned character sheet to the ${target} side` : `Pin character sheet to the ${target} side`);
  }
}

function applyPinState() {
  const dock = document.getElementById('nat1-portable-dock');
  updatePinnedPageMetrics();
  if (!dock) {
    updatePinControls();
    return;
  }

  dock.classList.toggle('is-pinned', pinned);
  dock.classList.toggle('pin-left', pinned && pinnedSide === 'left');
  dock.classList.toggle('pin-right', pinned && pinnedSide === 'right');

  if (pinned) {
    if (!prePinGeometry) {
      prePinGeometry = { left: dock.style.left, top: dock.style.top, width: dock.style.width, height: dock.style.height };
    }
    dock.style.left = '';
    dock.style.top = '';
    dock.style.width = '';
    dock.style.height = '';
    clearTimeout(minimizeTimer);
    hideMini();
    dock.hidden = false;
    dock.classList.remove('is-minimized');
    loadPortableSheet();
    setTab(true);
  } else {
    if (prePinGeometry) {
      Object.assign(dock.style, prePinGeometry);
      prePinGeometry = null;
    }
    setTab(!dock.hidden && !dock.classList.contains('is-minimized'));
  }
  updatePinControls();
}

function togglePin() {
  pinned = !pinned;
  persistPinState();
  applyPinState();
}

function togglePinnedSide() {
  pinnedSide = pinnedSide === 'left' ? 'right' : 'left';
  pinned = true;
  persistPinState();
  applyPinState();
}

function hideDock() {
  clearTimeout(minimizeTimer);
  const dock = document.getElementById('nat1-portable-dock');
  if (dock) dock.classList.add('is-minimized');
  hideMini();
  setTab(false);
}
function setTab(on) { const t = document.getElementById('nat1-portable-tab'); if (t) { t.setAttribute('aria-expanded', on ? 'true' : 'false'); const right = pinned && pinnedSide === 'right'; t.textContent = right ? (on ? '◀' : '▶') : (on ? '▶' : '◀'); } }
function currentCharacterName() {
  try {
    const iframe = document.getElementById('nat1-portable-iframe');
    const value = iframe?.contentDocument?.querySelector('[data-path="name"]')?.value?.trim();
    if (value) return value;
  } catch (e) { /* same-origin access unavailable */ }
  try {
    const saved = JSON.parse(localStorage.getItem(SHEET_KEY) || 'null');
    const name = saved && typeof saved.name === 'string' ? saved.name.trim() : '';
    if (name) return name;
  } catch (e) { /* storage unavailable */ }
  return 'Character Sheet';
}
function syncMiniName() {
  const mini = document.getElementById('nat1-portable-mini');
  if (!mini) return;
  const name = currentCharacterName();
  mini.textContent = name;
  mini.setAttribute('aria-label', `Restore ${name} character sheet`);
}
function hideMini() {
  const mini = document.getElementById('nat1-portable-mini');
  if (mini) mini.hidden = true;
}
function constrainMiniToViewport(mini) {
  if (!mini || mini.hidden) return;
  const rect = mini.getBoundingClientRect();
  const maxLeft = Math.max(0, window.innerWidth - rect.width);
  const maxTop = Math.max(0, window.innerHeight - rect.height);
  mini.style.left = `${Math.min(Math.max(rect.left, 0), maxLeft)}px`;
  mini.style.top = `${Math.min(Math.max(rect.top, 0), maxTop)}px`;
}
function showMini() {
  const mini = document.getElementById('nat1-portable-mini');
  if (!mini) return;
  syncMiniName();
  mini.hidden = false;
  constrainMiniToViewport(mini);
}
function restoreDock(dock) {
  clearTimeout(minimizeTimer);
  hideMini();
  loadPortableSheet();
  setTab(true);
  dock.hidden = false;
  requestAnimationFrame(() => dock.classList.remove('is-minimized'));
}
function minimizeDock(dock) {
  const dockRect = dock.getBoundingClientRect();
  dock.classList.add('is-minimized');
  setTab(false);
  clearTimeout(minimizeTimer);
  minimizeTimer = window.setTimeout(() => {
    if (!dock.classList.contains('is-minimized')) return;
    dock.hidden = true;
    const mini = document.getElementById('nat1-portable-mini');
    if (!mini) return;
    showMini();
    if (mini.dataset.positioned !== 'true') {
      const rect = mini.getBoundingClientRect();
      mini.style.left = `${Math.min(Math.max(dockRect.left, 0), Math.max(0, window.innerWidth - rect.width))}px`;
      mini.style.top = `${Math.min(Math.max(dockRect.top, 0), Math.max(0, window.innerHeight - rect.height))}px`;
      mini.dataset.positioned = 'true';
    }
  }, 200);
}

function bindDockDrag(dock, handle) {
  let drag = null;

  const constrainToViewport = () => {
    if (dock.hidden || dock.classList.contains('is-pinned')) return;
    const rect = dock.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - rect.width);
    const maxTop = Math.max(0, window.innerHeight - rect.height);
    dock.style.left = `${Math.min(Math.max(rect.left, 0), maxLeft)}px`;
    dock.style.top = `${Math.min(Math.max(rect.top, 0), maxTop)}px`;
  };

  handle.addEventListener('pointerdown', (evt) => {
    if (evt.button !== 0 || dock.classList.contains('is-pinned')) return;
    const rect = dock.getBoundingClientRect();
    drag = {
      pointerId: evt.pointerId,
      startX: evt.clientX,
      startY: evt.clientY,
      left: rect.left,
      top: rect.top,
    };
    handle.setPointerCapture(evt.pointerId);
    evt.preventDefault();
  });

  handle.addEventListener('pointermove', (evt) => {
    if (!drag || evt.pointerId !== drag.pointerId) return;
    const rect = dock.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - rect.width);
    const maxTop = Math.max(0, window.innerHeight - rect.height);
    dock.style.left = `${Math.min(Math.max(drag.left + evt.clientX - drag.startX, 0), maxLeft)}px`;
    dock.style.top = `${Math.min(Math.max(drag.top + evt.clientY - drag.startY, 0), maxTop)}px`;
  });

  const stopDragging = (evt) => {
    if (drag?.pointerId !== evt.pointerId) return;
    drag = null;
  };

  handle.addEventListener('pointerup', stopDragging);
  handle.addEventListener('pointercancel', stopDragging);
  dock.addEventListener('pointerup', constrainToViewport);
  window.addEventListener('resize', constrainToViewport);
}

function bindMiniDrag(mini, dock) {
  let drag = null;
  let moved = false;

  mini.addEventListener('pointerdown', (evt) => {
    if (evt.button !== 0) return;
    moved = false;
    const rect = mini.getBoundingClientRect();
    drag = {
      pointerId: evt.pointerId,
      startX: evt.clientX,
      startY: evt.clientY,
      left: rect.left,
      top: rect.top,
    };
    mini.setPointerCapture(evt.pointerId);
    evt.preventDefault();
  });

  mini.addEventListener('pointermove', (evt) => {
    if (!drag || evt.pointerId !== drag.pointerId) return;
    const dx = evt.clientX - drag.startX;
    const dy = evt.clientY - drag.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
    if (!moved) return;
    const rect = mini.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - rect.width);
    const maxTop = Math.max(0, window.innerHeight - rect.height);
    mini.style.left = `${Math.min(Math.max(drag.left + dx, 0), maxLeft)}px`;
    mini.style.top = `${Math.min(Math.max(drag.top + dy, 0), maxTop)}px`;
    mini.dataset.positioned = 'true';
  });

  const stopDragging = (evt) => {
    if (drag?.pointerId !== evt.pointerId) return;
    drag = null;
    if (moved) window.setTimeout(() => { moved = false; }, 0);
  };

  mini.addEventListener('pointerup', stopDragging);
  mini.addEventListener('pointercancel', stopDragging);
  mini.addEventListener('click', (evt) => {
    if (moved) {
      evt.preventDefault();
      return;
    }
    restoreDock(dock);
  });
  window.addEventListener('resize', () => constrainMiniToViewport(mini));
}

function bindDockResize(dock) {
  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

  dock.querySelectorAll('.nat1-portable-resize-handle').forEach((handle) => {
    let resize = null;

    handle.addEventListener('pointerdown', (evt) => {
      if (evt.button !== 0 || dock.classList.contains('is-pinned')) return;
      const rect = dock.getBoundingClientRect();
      resize = {
        pointerId: evt.pointerId,
        edge: handle.dataset.edge,
        startX: evt.clientX,
        startY: evt.clientY,
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        right: rect.right,
        bottom: rect.bottom,
      };
      handle.setPointerCapture(evt.pointerId);
      evt.preventDefault();
    });

    handle.addEventListener('pointermove', (evt) => {
      if (!resize || evt.pointerId !== resize.pointerId) return;

      const style = getComputedStyle(dock);
      const minWidth = parseFloat(style.minWidth);
      const minHeight = parseFloat(style.minHeight);
      const maxWidth = parseFloat(style.maxWidth);
      const maxHeight = parseFloat(style.maxHeight);
      const dx = evt.clientX - resize.startX;
      const dy = evt.clientY - resize.startY;
      let {left, top, width, height} = resize;

      if (resize.edge.includes('e')) width = clamp(resize.width + dx, minWidth, Math.min(maxWidth, window.innerWidth - resize.left));
      if (resize.edge.includes('s')) height = clamp(resize.height + dy, minHeight, Math.min(maxHeight, window.innerHeight - resize.top));
      if (resize.edge.includes('w')) {
        width = clamp(resize.width - dx, minWidth, Math.min(maxWidth, resize.right));
        left = resize.right - width;
      }
      if (resize.edge.includes('n')) {
        height = clamp(resize.height - dy, minHeight, Math.min(maxHeight, resize.bottom));
        top = resize.bottom - height;
      }

      dock.style.left = `${left}px`;
      dock.style.top = `${top}px`;
      dock.style.width = `${width}px`;
      dock.style.height = `${height}px`;
    });

    const stopResizing = (evt) => {
      if (resize?.pointerId !== evt.pointerId) return;
      resize = null;
    };

    handle.addEventListener('pointerup', stopResizing);
    handle.addEventListener('pointercancel', stopResizing);
  });
}

const FLOPPY = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 3h14l4 4v14H3V3zm2 2v14h14V9.83L14.17 5H5zm3 0h6v4H8V5zm0 8h8v6H8v-6z"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/></svg>';
const PIN = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M14.5 2.5a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1-1.4 1.4l-.5-.5-3.3 3.3.6 3.4a1 1 0 0 1-1.7.9l-3.8-3.8-4.6 4.6a1 1 0 0 1-1.4-1.4l4.6-4.6-3.8-3.8a1 1 0 0 1 .9-1.7l3.4.6 3.3-3.3-.5-.5a1 1 0 0 1 0-1.4z"/></svg>';

let portableSheetSrc = '';
let sheetReady = false;
let pendingSheetMessages = [];
let sheetReadySetup = false;

function sheetIframe() { return document.getElementById('nat1-portable-iframe'); }

function loadPortableSheet() {
  const iframe = sheetIframe();
  if (!iframe || !portableSheetSrc) return iframe;
  const currentSrc = iframe.getAttribute('src') || '';
  if (currentSrc === '' || currentSrc === 'about:blank') {
    sheetReady = false;
    iframe.src = portableSheetSrc;
  }
  return iframe;
}

function forwardToSheet(message) {
  try {
    const iframe = loadPortableSheet();
    if (!iframe || !iframe.contentWindow) return;
    if (sheetReady) iframe.contentWindow.postMessage(message, '*');
    else pendingSheetMessages.push(message);
  } catch (e) { /* never break host */ }
}

/** Queue a message for the active embedded character sheet, loading it if needed. */
export function sendToSheet(message) {
  try {
    if (!isTagActive()) return false;
    if (!document.getElementById('nat1-portable-tab')) initPortableSheet();
    if (!portableSheetSrc) return false;
    forwardToSheet(message);
    return true;
  } catch (e) {
    return false;
  }
}

function setupSheetReady() {
  if (sheetReadySetup) return;
  sheetReadySetup = true;
  window.addEventListener('message', (evt) => {
    try {
      if (!evt || !evt.data || evt.data.type !== 'nat1:sheet-ready') return;
      const iframe = sheetIframe();
      if (!iframe || !iframe.contentWindow) return;
      if (evt.source && evt.source !== iframe.contentWindow) return;
      sheetReady = true;
      syncMiniName();
      const pending = pendingSheetMessages;
      pendingSheetMessages = [];
      for (const message of pending) iframe.contentWindow.postMessage(message, '*');
    } catch (e) { /* noop */ }
  });
}

/** Inject the portable shell on the current page. No-op unless tag active (or force). */
export function initPortableSheet(opts = {}) {
  if (typeof document === 'undefined') return null;
  const force = !!opts.force;
  if (!force && !isTagActive()) return null;
  if (document.getElementById('nat1-portable-tab')) return document.getElementById('nat1-portable-tab');
  if (!isTagActive()) setTag(true);
  readPinState();

  // sheet url: sheet-prototype sibling of compendium (or provided); loaded only when first opened
  const sheetUrl = opts.sheetUrl || (isInsideCompendium() ? '../sheet-prototype/index.html' : './index.html');
  portableSheetSrc = sheetUrl + (sheetUrl.includes('?') ? '&' : '?') + 'embed=1';
  sheetReady = false;
  pendingSheetMessages = [];

  // styles
  if (!document.getElementById('nat1-portable-css')) {
    const l = document.createElement('link'); l.id = 'nat1-portable-css'; l.rel = 'stylesheet';
    l.href = opts.cssUrl || (isInsideCompendium() ? '../sheet-prototype/portable.css' : './portable.css');
    document.head.appendChild(l);
  }

  const tab = document.createElement('button');
  tab.id = 'nat1-portable-tab'; tab.type = 'button'; tab.className = 'nat1-portable-tab';
  tab.title = 'Show/hide character sheet'; tab.setAttribute('aria-expanded', 'false'); tab.textContent = '◀';

  const mini = document.createElement('button');
  mini.id = 'nat1-portable-mini'; mini.type = 'button'; mini.className = 'nat1-portable-mini';
  mini.hidden = true; mini.textContent = 'Character Sheet';
  mini.title = 'Drag to move; click to restore the character sheet';
  mini.setAttribute('aria-label', 'Restore Character Sheet');

  const dock = document.createElement('div');
  dock.id = 'nat1-portable-dock'; dock.className = 'nat1-portable-dock'; dock.hidden = true;
  dock.classList.add('is-minimized');
  dock.innerHTML = `<div class="nat1-portable-drag-handle" title="Drag to move the character sheet">Character Sheet</div>
    <div class="nat1-portable-content"><iframe id="nat1-portable-iframe" class="nat1-portable-iframe" title="Character sheet" src="about:blank"></iframe></div>
    <div class="nat1-portable-resize-handle" data-edge="n" aria-hidden="true"></div>
    <div class="nat1-portable-resize-handle" data-edge="s" aria-hidden="true"></div>
    <div class="nat1-portable-resize-handle" data-edge="e" aria-hidden="true"></div>
    <div class="nat1-portable-resize-handle" data-edge="w" aria-hidden="true"></div>
    <div class="nat1-portable-resize-handle" data-edge="ne" aria-hidden="true"></div>
    <div class="nat1-portable-resize-handle" data-edge="nw" aria-hidden="true"></div>
    <div class="nat1-portable-resize-handle" data-edge="se" aria-hidden="true"></div>
    <div class="nat1-portable-resize-handle" data-edge="sw" aria-hidden="true"></div>`;
  const dragHandle = dock.querySelector('.nat1-portable-drag-handle');
  dragHandle.title = 'Drag to move; double-click to minimize the character sheet';
  bindDockDrag(dock, dragHandle);
  bindDockResize(dock);
  dragHandle.addEventListener('dblclick', (evt) => {
    evt.preventDefault();
    minimizeDock(dock);
  });

  const save = document.createElement('button');
  save.id = 'nat1-portable-save'; save.type = 'button'; save.className = 'nat1-portable-btn nat1-portable-save';
  save.title = 'Save character'; save.innerHTML = FLOPPY; save.addEventListener('click', saveSheet);

  const cancel = document.createElement('button');
  cancel.id = 'nat1-portable-cancel'; cancel.type = 'button'; cancel.className = 'nat1-portable-btn nat1-portable-cancel';
  cancel.title = 'Cancel character creation'; cancel.innerHTML = CROSS; cancel.addEventListener('click', cancelSheet);

  const pin = document.createElement('button');
  pin.id = 'nat1-portable-pin'; pin.type = 'button'; pin.className = 'nat1-portable-btn nat1-portable-pin';
  pin.title = 'Pin character sheet'; pin.setAttribute('aria-pressed', 'false'); pin.setAttribute('aria-label', 'Pin character sheet');
  pin.innerHTML = PIN; pin.addEventListener('click', togglePin);

  const side = document.createElement('button');
  side.id = 'nat1-portable-side'; side.type = 'button'; side.className = 'nat1-portable-btn nat1-portable-side';
  side.title = 'Move pinned sheet to the right'; side.setAttribute('aria-label', 'Move pinned character sheet to the right side');
  side.textContent = '←→'; side.addEventListener('click', togglePinnedSide);

  tab.addEventListener('click', () => {
    if (dock.classList.contains('is-minimized')) {
      restoreDock(dock);
      return;
    }
    minimizeDock(dock);
  });
  bindMiniDrag(mini, dock);

  const divider = document.createElement('div');
  divider.id = 'nat1-portable-divider'; divider.className = 'nat1-portable-divider';
  divider.setAttribute('role', 'separator');
  divider.setAttribute('aria-orientation', 'vertical');
  divider.setAttribute('aria-label', 'Resize character sheet and page');
  divider.title = 'Drag to resize the character sheet and page';
  divider.tabIndex = 0;
  bindPinnedDivider(divider);

  bindDockCompendiumDrop(dock);
  setupSheetReady();

  document.body.appendChild(tab); document.body.appendChild(dock); document.body.appendChild(save); document.body.appendChild(cancel);
  document.body.appendChild(pin); document.body.appendChild(side); document.body.appendChild(mini); document.body.appendChild(divider);
  applyPinState();
  syncMiniName();
  setupLeaveWarning();
  window.addEventListener('resize', () => { if (pinned) updatePinnedPageMetrics(); });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { if (pinned) updatePinnedPageMetrics(); }, { once: true });
  }
  window.addEventListener('load', () => { if (pinned) updatePinnedPageMetrics(); }, { once: true });
  return tab;
}

// ---- compendium drag-and-drop bridge ----
// Drops landing on the iframe are handled inside the sheet; drops landing on the dock chrome
// are forwarded into the sheet iframe, which runs sheet-prototype compendium-dnd.
function bindDockCompendiumDrop(dock) {
  dock.addEventListener('dragover', (evt) => {
    try {
      const types = [...(evt.dataTransfer?.types || [])];
      if (!types.includes('application/json') && !types.includes('text/uri-list')) return;
      evt.preventDefault();
      evt.dataTransfer.dropEffect = 'copy';
    } catch (e) { /* noop */ }
  });
  dock.addEventListener('drop', (evt) => {
    try {
      const raw = evt.dataTransfer && evt.dataTransfer.getData('application/json');
      if (!raw) return;
      const payload = JSON.parse(raw);
      evt.preventDefault();
      forwardToSheet({ type: 'nat1:drop', payload });
    } catch (e) { /* never break host */ }
  });
}

export function removePortable() {
  clearTimeout(minimizeTimer);
  ['nat1-portable-tab', 'nat1-portable-dock', 'nat1-portable-save', 'nat1-portable-cancel', 'nat1-portable-pin', 'nat1-portable-side', 'nat1-portable-mini', 'nat1-portable-divider', 'nat1-portable-css'].forEach((id) => { const e = document.getElementById(id); if (e) e.remove(); });
  document.body.classList.remove(
    'nat1-sheet-pinned', 'nat1-sheet-pinned-left', 'nat1-sheet-pinned-right', 'nat1-sheet-resizing',
    'nat1-sheet-layout-viewport', 'nat1-sheet-layout-wrap', 'nat1-sheet-layout-custom-ancest', 'nat1-sheet-layout-flow',
  );
  document.body.style.removeProperty('--nat1-sheet-width');
  prePinGeometry = null;
  pinnedWidth = null;
  portableSheetSrc = '';
  sheetReady = false;
  pendingSheetMessages = [];
}

let _leaveSetup = false;
let _allowInternalNavigation = false;
function setupLeaveWarning() {
  if (_leaveSetup) return; _leaveSetup = true;
  document.addEventListener('click', function (e) {
    try {
      if (!isTagActive() || !isInsideCompendium()) return;
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target && e.target.closest ? e.target.closest('a') : null;
      if (!a || !a.href || a.hasAttribute('download')) return;
      if (a.target && a.target !== '_self' && a.target !== '') return;
      if (isCompendiumUrl(a.href)) {
        const url = new URL(a.href, location.href);
        _allowInternalNavigation = url.pathname !== location.pathname || url.search !== location.search;
        return;
      }
      // leaving compendium
      e.preventDefault();
      if (window.confirm(LEAVE_WARNING)) {
        const href = a.href;
        eraseCharacterDataUnlessLoggedIn();
        window.location.href = href;
      }
    } catch (err) { /* never break host */ }
  }, true);
  window.addEventListener('beforeunload', function (e) {
    try {
      if (!isTagActive() || !isInsideCompendium() || _allowInternalNavigation) return;
      e.preventDefault(); e.returnValue = LEAVE_WARNING; return LEAVE_WARNING;
    } catch (err) { return undefined; }
  });
  window.addEventListener('pageshow', () => { _allowInternalNavigation = false; });
}

// auto-init on compendium pages when tag active
if (typeof window !== 'undefined') {
  const go = () => { try { initPortableSheet(); } catch (e) {} };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
}
