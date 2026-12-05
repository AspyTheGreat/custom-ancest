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
  try { const iframe = document.getElementById('nat1-portable-iframe'); if (iframe && iframe.contentWindow) iframe.contentWindow.postMessage({ type: 'nat1:sheet-save' }, '*'); } catch (e) {}
  try { window.dispatchEvent(new CustomEvent('nat1:sheet-save', { detail: { savedAt: new Date().toISOString() } })); } catch (e) {}
}

export function cancelSheet() {
  // red X: turn tag off; erase data unless logged in
  eraseCharacterDataUnlessLoggedIn();
  try { window.dispatchEvent(new CustomEvent('nat1:sheet-cancel')); } catch (e) {}
  hideDock();
  removePortable();
}

function hideDock() { const d = document.getElementById('nat1-portable-dock'); if (d) d.hidden = true; setTab(false); }
function setTab(on) { const t = document.getElementById('nat1-portable-tab'); if (t) { t.setAttribute('aria-expanded', on ? 'true' : 'false'); t.textContent = on ? '▶' : '◀'; } }

const FLOPPY = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 3h14l4 4v14H3V3zm2 2v14h14V9.83L14.17 5H5zm3 0h6v4H8V5zm0 8h8v6H8v-6z"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/></svg>';

/** Inject the portable shell on the current page. No-op unless tag active (or force). */
export function initPortableSheet(opts = {}) {
  if (typeof document === 'undefined') return null;
  const force = !!opts.force;
  if (!force && !isTagActive()) return null;
  if (document.getElementById('nat1-portable-tab')) return document.getElementById('nat1-portable-tab');
  if (!isTagActive()) setTag(true);

  // sheet url: sheet-prototype sibling of compendium (or provided)
  const sheetUrl = opts.sheetUrl || (isInsideCompendium() ? '../sheet-prototype/index.html' : './index.html');
  const src = sheetUrl + (sheetUrl.includes('?') ? '&' : '?') + 'embed=1';

  // styles
  if (!document.getElementById('nat1-portable-css')) {
    const l = document.createElement('link'); l.id = 'nat1-portable-css'; l.rel = 'stylesheet';
    l.href = opts.cssUrl || (isInsideCompendium() ? '../sheet-prototype/portable.css' : './portable.css');
    document.head.appendChild(l);
  }

  const tab = document.createElement('button');
  tab.id = 'nat1-portable-tab'; tab.type = 'button'; tab.className = 'nat1-portable-tab';
  tab.title = 'Show/hide character sheet'; tab.setAttribute('aria-expanded', 'false'); tab.textContent = '◀';

  const dock = document.createElement('div');
  dock.id = 'nat1-portable-dock'; dock.className = 'nat1-portable-dock'; dock.hidden = true;
  dock.innerHTML = `<iframe id="nat1-portable-iframe" class="nat1-portable-iframe" title="Character sheet" src="${src}"></iframe>`;

  const save = document.createElement('button');
  save.id = 'nat1-portable-save'; save.type = 'button'; save.className = 'nat1-portable-btn nat1-portable-save';
  save.title = 'Save character'; save.innerHTML = FLOPPY; save.addEventListener('click', saveSheet);

  const cancel = document.createElement('button');
  cancel.id = 'nat1-portable-cancel'; cancel.type = 'button'; cancel.className = 'nat1-portable-btn nat1-portable-cancel';
  cancel.title = 'Cancel character creation'; cancel.innerHTML = CROSS; cancel.addEventListener('click', cancelSheet);

  tab.addEventListener('click', () => { const open = dock.hidden; dock.hidden = !open; setTab(open); });

  document.body.appendChild(tab); document.body.appendChild(dock); document.body.appendChild(save); document.body.appendChild(cancel);
  setupLeaveWarning();
  return tab;
}

export function removePortable() {
  ['nat1-portable-tab', 'nat1-portable-dock', 'nat1-portable-save', 'nat1-portable-cancel', 'nat1-portable-css'].forEach((id) => { const e = document.getElementById(id); if (e) e.remove(); });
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
        _allowInternalNavigation = true;
        window.setTimeout(() => { _allowInternalNavigation = false; }, 0);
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
