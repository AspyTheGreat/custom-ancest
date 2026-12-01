/* eslint-disable */
// Nat1 character creation sheet — built from `dnd-character-sheets` (hal.tgz).
// hal.tgz ships NO character data; `DnDCharacter` is empty. One shared instance
// is persisted to localStorage so edits + Save + Browse + Cancel share state.
import React, { useCallback, useState } from 'react';
import ReactDOM from 'react-dom';
import {
  DnDCharacter,
  DnDCharacterStatsSheet,
  DnDCharacterProfileSheet,
  DnDCharacterSpellSheet,
} from 'dnd-character-sheets';

import 'dnd-character-sheets/dist/index.css';
import './styles.css';

export const SHEET_VERSION = 1;
export const TAG_KEY = 'nat1.characterCreator.active';          // tag: "user is in the process of creating a sheet"
export const SHEET_KEY = 'nat1.characterCreator.sheet';         // persisted DnDCharacter draft
export const FOOTER_COLLAPSED_KEY = 'nat1.characterCreator.footerSheet'; // reveal/hide sheet in footer
export const COMPENDIUM_URL = window.NAT1_COMPENDIUM_URL || null;

// hal sheets. First (Stats) default; switch to the other pages.
export const PAGES = [
  { id: 'stats', label: 'Stats', Sheet: DnDCharacterStatsSheet },
  { id: 'profile', label: 'Profile', Sheet: DnDCharacterProfileSheet },
  { id: 'spells', label: 'Spells', Sheet: DnDCharacterSpellSheet },
];

// ---------- storage ----------
function store() { try { return window.localStorage; } catch (e) { return null; } }
export function isTagActive() { try { return store() && store().getItem(TAG_KEY) === 'true'; } catch (e) { return false; } }
export function setTag(on) { try { const ls = store(); if (ls) ls.setItem(TAG_KEY, on ? 'true' : 'false'); } catch (e) {} }

export function loadSheet() {
  try {
    const raw = store() && store().getItem(SHEET_KEY);
    if (!raw) return new DnDCharacter();
    const parsed = JSON.parse(raw);
    const data = parsed && parsed.character ? parsed.character : parsed;
    return Object.assign(new DnDCharacter(), data);
  } catch (e) { return new DnDCharacter(); }
}
export function persistSheet(c) { try { const ls = store(); if (ls) ls.setItem(SHEET_KEY, JSON.stringify({ version: SHEET_VERSION, savedAt: Date.now(), character: c })); } catch (e) {} }

// ---------- navigation ----------
export function compendiumUrl() {
  if (COMPENDIUM_URL) return COMPENDIUM_URL;
  try {
    const here = window.location;
    if (here.pathname.includes('/compendium/')) return new URL('index.html', here.href).href;
    // sheet app lives at custom-ancest/sheet[/dist]; compendium is sibling at site root
    return new URL('../../compendium/index.html', here.href).href;
  } catch (e) { return '../../compendium/index.html'; }
}
export function goToCompendium() { window.location.href = compendiumUrl(); }

// ---------- Save (functionality later; stub now) ----------
export function save(character) {
  const c = character || loadSheet();
  persistSheet(c);
  const payload = { version: SHEET_VERSION, savedAt: new Date().toISOString(), sheet: c };
  try { window.dispatchEvent(new CustomEvent('nat1:sheet-save', { detail: payload })); } catch (e) {}
  return payload; // Later: submit to account.
}

// ---------- Cancel ----------
export function cancel() { persistSheet(loadSheet()); setTag(false); goToCompendium(); }

// ---------- Browse ----------
export function browse(character) { if (character) persistSheet(character); setTag(true); goToCompendium(); }

// ---------- component ----------
export function Nat1Sheet(props) {
  const [character, setCharacter] = useState(() => loadSheet());
  const [page, setPage] = useState(PAGES[0].id);
  const [status, setStatus] = useState('');

  const onCharacterChanged = useCallback((c) => {
    const next = Object.assign(new DnDCharacter(), c);
    setCharacter(next);
    persistSheet(next);
  }, []);

  const active = PAGES.find(p => p.id === page) || PAGES[0];
  const Sheet = active.Sheet;

  return React.createElement(
    React.Fragment,
    null,
    React.createElement('nav', { className: 'nat1-toolbar', role: 'tablist', 'aria-label': 'Sheet pages' },
      // Cancel — further LEFT
      React.createElement('button', { type: 'button', className: 'nat1-btn nat1-btn--cancel nat1-toolbar__left', 'data-action': 'cancel', onClick: () => cancel() }, 'Cancel'),
      // Stats / Profile / Spells
      React.createElement('div', { className: 'nat1-tabs' },
        PAGES.map(p => React.createElement('button', {
          key: p.id, type: 'button', role: 'tab', className: 'nat1-tab', 'aria-selected': page === p.id, 'data-page': p.id, onClick: () => setPage(p.id),
        }, p.label)),
      ),
      // Save + Browse — further RIGHT
      React.createElement('div', { className: 'nat1-toolbar__right' },
        React.createElement('button', { type: 'button', className: 'nat1-btn nat1-btn--save', 'data-action': 'save', onClick: () => { save(character); setStatus('Saved'); } }, 'Save'),
        React.createElement('button', { type: 'button', className: 'nat1-btn nat1-btn--browse', 'data-action': 'browse', onClick: () => browse(character) }, 'Browse'),
      ),
    ),
    React.createElement('div', { className: 'nat1-status', role: 'status', 'aria-live': 'polite' }, status),
    React.createElement('div', { className: 'nat1-sheet-wrap' },
      React.createElement(Sheet, { character, onCharacterChanged })),
  );
}

// ---------- sticky footer injector for compendium (while tag active) ----------
function footerSheetHidden() { try { const v = store() && store().getItem(FOOTER_COLLAPSED_KEY); return v === null ? true : v === 'true'; } catch (e) { return true; } }
function setFooterSheetHidden(h) { try { const ls = store(); if (ls) ls.setItem(FOOTER_COLLAPSED_KEY, h ? 'true' : 'false'); } catch (e) {} }

export function injectFooter() {
  if (typeof document === 'undefined') return null;
  if (!isTagActive()) { removeFooter(); return null; }
  if (document.getElementById('nat1-footer')) return document.getElementById('nat1-footer');

  const footer = document.createElement('footer');
  footer.id = 'nat1-footer';
  footer.className = 'nat1-footer';
  footer.innerHTML =
    '<div id="nat1-sheet-dock" class="nat1-footer__sheet" hidden></div>' +
    '<div class="nat1-footer__bar">' +
      '<span class="nat1-footer__tag" data-nat1-tag>You are in the process of creating a sheet.</span>' +
      '<button type="button" class="nat1-btn nat1-btn--cancel" data-action="cancel">Cancel</button>' +
      '<button type="button" class="nat1-btn nat1-btn--reveal" data-action="reveal" aria-expanded="false">Show sheet</button>' +
      '<button type="button" class="nat1-btn nat1-btn--save" data-action="save">Save</button>' +
    '</div>';
  (document.body || document.documentElement).appendChild(footer);

  // mount the sheet (hidden) inside the dock
  const dock = footer.querySelector('#nat1-sheet-dock');
  ReactDOM.render(React.createElement(Nat1Sheet), dock);
  applyFooterSheet(footer, footerSheetHidden());

  // target only the footer BAR (the sheet inside the dock has its own React handlers)
  footer.querySelector('.nat1-footer__bar [data-action="cancel"]').addEventListener('click', () => cancel());
  footer.querySelector('.nat1-footer__bar [data-action="save"]').addEventListener('click', () => { save(loadSheet()); });
  footer.querySelector('.nat1-footer__bar [data-action="reveal"]').addEventListener('click', () => {
    const hidden = !dock.hidden; applyFooterSheet(footer, hidden); setFooterSheetHidden(hidden);
  });
  return footer;
}

function applyFooterSheet(footer, hidden) {
  const dock = footer.querySelector('#nat1-sheet-dock');
  const btn = footer.querySelector('[data-action="reveal"]');
  if (dock) dock.hidden = hidden;
  if (btn) { btn.setAttribute('aria-expanded', hidden ? 'false' : 'true'); btn.textContent = hidden ? 'Show sheet' : 'Hide sheet'; }
}

export function removeFooter() { const f = document.getElementById('nat1-footer'); if (f) f.remove(); }

// ---------- mounting ----------
export function mountCreator(target, opts) {
  const el = typeof target === 'string' ? document.getElementById(target) : target;
  if (!el) return null;
  ReactDOM.render(React.createElement(Nat1Sheet, opts || {}), el);
  return el;
}

function autoInit() {
  if (typeof document === 'undefined') return;
  const root = document.getElementById('nat1-sheet-root');
  if (root) mountCreator(root);
  injectFooter(); // no-op unless tag active; also used on compendium
}

// site-wide injector: used by a page or by compendium navigation.js
export function nat1InjectFooter() { try { injectFooter(); } catch (e) {} }

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoInit);
  else autoInit();
}
