// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Prototype shell. NOT the product. sheet-core = data; this file = presentation.
// Layout per requirements:
//  Page 1 (Stats): 3 equal vertical columns.
//   Col1 (two pieces, break ~2/3 down):
//     piece1: ability scores+mods thin column + right column [inspiration, proficiency bonus, saving throws, skills]
//     piece2: passive perception, tool proficiencies & custom skill, other proficiencies & languages
//   Col2: AC/initiative/speed row, Hit Points, attacks, equipment
//   Col3: Short/Long rest buttons, 6 other-resource boxes (2x3, editable), tall features & traits
//  Page 2 (Background): appearance/backstory + personality traits/ideals/bonds/flaws (moved here)
//  Page 3 (Spells): unchanged / separate later
//  Page 4 (Settings): additional sheet settings (placeholder; user will list contents)
// AC default 10+Dex unless edited directly. Initiative default Dex mod unless edited directly.
// Per-skill governing-ability dropdown (default = original ability, in bold).
import {
  createCharacter, derive,
  renderEntries, renderInline, serialize, SKILLS, ABILITIES,
  createLocalStorageAdapter, deserialize,
  addEntryToCharacter, customAncestryToRace,
} from '../sheet-core/src/index.js';
import { initCompendiumDrop } from './compendium-dnd.js';

const EMBED = new URLSearchParams(location.search).get('embed') === '1';

const ABILITY_LABEL = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
const PAGE_SETTINGS_KEY='__nat1_page';
const ABILITY_NAME = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };

const PAGES = [
  { n: 1, label: 'Stats' },
  { n: 2, label: 'Background' },
  { n: 3, label: 'Spells' },
  { n: 4, label: 'Settings' },
];

let character = null;
let page = 1;
let healthSettingsOpen = false;
const storage = createLocalStorageAdapter(null, 'nat1.sheet-core.prototype');
// Features & Traits per-entry UI state (collapse / edit mode); NOT persisted.
// Keyed by array index (no reorder/delete in this phase); entries stay in order.
const featureUi = { expanded: new Set(), editing: new Set(), showHidden: false };   // showHidden: reveal hidden features
// requirement 4: Items list (sheet-core inventory) mirrors Features & Traits entries
const itemUi = { expanded: new Set(), editing: new Set() };
const resourceUi = { editing: new Set() };

// ---- Hit Points adjustment (new "amount" field + Heal/Harm/Resist/Undo) ----
// Transient amount typed into the HP "amount" box; NOT persisted to the character.
let hpAdjustAmount = '';
// Undo stack of previous current-HP values; one entry per Heal/Harm/Resist change; max 5.
const HP_UNDO_MAX = 5;
let hpUndoStack = [];

function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; }
function esc(s) { return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function rich(s) { return renderInline(s); }

async function init() {
  const saved = await storage.load();
  character = applyCharacterDefaults(saved || await buildSampleCharacter());
  if (capCurrentHp(character)) await storage.save(character);
  render();
  // compendium drag-and-drop -> add spells/items/feats/background/species/features as ContentRefs
  initCompendiumDrop(document.getElementById('proto-root') || document.body, {
    getCharacter: () => character,
    setCharacter: (c) => { character = c; },
    persist,
    render,
    compendiumBaseUrl: new URL('../compendium', location.href).href,
  });
}

async function buildSampleCharacter() {
  const c = createCharacter({ name: 'Sample Fighter' });
  c.identity.playerName = 'Prototype';
  c.identity.alignment = 'Neutral Good';
  c.identity.background = { type: 'background', name: 'Acolyte', source: 'XPHB', mode: 'reference', appended: [] };
  c.identity.species = { type: 'race', name: 'Human', source: 'XPHB', mode: 'reference', appended: [] };
  c.abilities.scores = { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 };
  c.classes = [{ ref: { type: 'class', name: 'Fighter', source: 'N1HB', mode: 'reference', appended: [] }, subclass: null, level: 3, appended: [], notes: '' }];
  c.proficiencies.skills = ['Athletics', 'Perception'];
  c.proficiencies.saves = ['str', 'con'];
  c.hp = { maxOverride: 28, bonusMax: 0, current: 28, temp: 0 };
  c.proficiencies.armor = ['light', 'medium', 'heavy', 'shield'];
  c.proficiencies.weapons = ['simple', 'martial'];
  c.inventory = [{ name: 'Chain Mail', quantity: 1, equipped: true, appended: [], notes: '' }, { name: 'Longsword', quantity: 1, equipped: true, appended: [], notes: '' }];
  c.currency = { cp: 0, sp: 0, ep: 0, gp: 15, pp: 0 };
  return c;
}

// a custom-ancestry page export (getRaceState shape), not a full character sheet
function isCustomAncestryJson(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  if (raw.schemaVersion != null || raw.identity != null || raw.abilities != null) return false; // full sheet wins
  if (raw.raceName != null) return true;
  return raw.primaryRace != null && (
    raw['creature-type'] != null || raw['creature-size'] != null || raw['creature-speed'] != null ||
    raw.racialProficiencies != null || raw.racialTraits != null || raw.skillTrait != null || raw.resistances != null ||
    Array.isArray(raw.traits)
  );
}

// ensure required containers exist on restored / imported data (sheet-core migrate already backfills most)
function applyCharacterDefaults(c) {
  c.proficiencies = c.proficiencies || {};
  c.proficiencies.skills = c.proficiencies.skills || [];
  c.proficiencies.saves = c.proficiencies.saves || [];
  c.proficiencies.saveExpertise = c.proficiencies.saveExpertise || [];
  c.proficiencies.tools = c.proficiencies.tools || [];
  c.proficiencies.customSkills = c.proficiencies.customSkills || [];
  c.proficiencies.skillAbilityOverrides = c.proficiencies.skillAbilityOverrides || {};
  c.hp = c.hp || {};
  c.movement = c.movement || { speed: null, climb: null, swim: null, fly: null, burrow: null };
  c.resources = Array.isArray(c.resources) ? c.resources : [];
  c.derivedOverrides = c.derivedOverrides || {};
  return c;
}

function capCurrentHp(c) {
  if (!c.hp || c.hp.current == null) return false;
  const max = derive(c).hp.max;
  const current = Number(c.hp.current);
  if (max == null || !Number.isFinite(Number(max)) || !Number.isFinite(current) || current <= Number(max)) return false;
  c.hp.current = Number(max);
  return true;
}


function fmtMod(n) { const v = Number(n); return (Number.isFinite(v) && v >= 0 ? '+' : '') + (v || 0); }

// ---- click-to-roll (abilities + savings throws + skills) ----
// Primary: the sheet is embedded in the compendium while character creation is active, so send the
// roll straight to the compendium's dice roller. Fallback (standalone sheet / custom-ancestry page
// where no compendium roller exists): roll a d20 locally and show a transient result toast.
// The last result for each check is remembered so hovering the modifier shows the die roll and the
// modifier again (e.g. "14 + 5 = 19") without having to reopen the roller.
const ROLL_TOAST_ID = 'nat1-sheet-roll-toast';
const POSTED_ROLL = Symbol('posted-roll');
const lastRolls = new Map();
let rollToastTimer = null;

function normaliseMod(mod) {
  const v = Number(mod);
  return Number.isFinite(v) ? Math.trunc(v) : 0;
}

function checkFormula(mod) {
  const safe = normaliseMod(mod);
  return safe === 0 ? '1d20' : `1d20${safe > 0 ? '+' : ''}${safe}`;
}

function modFromCheckFormula(formula) {
  const match = /^1d20([+-]\d+)?$/i.exec(String(formula || '').trim());
  return match && match[1] ? Number(match[1]) : 0;
}

function rollTitle(label, mod) {
  const last = lastRolls.get(label);
  const safe = normaliseMod(mod);
  if (!last || normaliseMod(last.mod) !== safe) return `Roll ${label} (${checkFormula(safe)})`;
  return `${label} - Last roll: ${last.die} ${safe < 0 ? '-' : '+'} ${Math.abs(safe)} = ${last.total}. Click to roll again.`;
}

function rememberRoll(label, die, mod, total) {
  const safe = normaliseMod(mod);
  lastRolls.set(label, { die: Number(die), mod: safe, total: Number(total) });
  if (typeof document === 'undefined') return;
  // every control matching this check (e.g. skill name and skill modifier) gets the same tooltip
  document.querySelectorAll('[data-roll-key]').forEach((el) => {
    if (el.dataset.rollKey !== label) return;
    el.title = rollTitle(label, safe);
  });
}

async function rollCheck(label, mod) {
  const safe = normaliseMod(mod);
  const formula = checkFormula(safe);
  try { window.dispatchEvent(new CustomEvent('nat1:roll', { detail: { formula, label, name: character?.name || 'Character' } })); } catch (e) {}
  const pending = sendToCompendiumDiceRoller(formula, label);
  if (pending === POSTED_ROLL) return; // cross-origin bridge: the roller handles display
  if (pending) {
    const total = await pending;
    if (Number.isFinite(Number(total))) rememberRoll(label, Number(total) - safe, safe, Number(total));
    return;
  }
  const die = secureD20();
  const total = die + safe;
  rememberRoll(label, die, safe, total);
  showRollToast(`${label}: ${die}${fmtMod(safe)} = ${total}`);
}

function sendToCompendiumDiceRoller(formula, label) {
  const name = (character && character.name) || 'Character';
  try {
    const parentWin = window.parent;
    if (parentWin && parentWin !== window) {
      const dice = parentWin.Renderer && parentWin.Renderer.dice;
      if (dice && typeof dice.pRoll2 === 'function') {
        // Return the rolled total so the sheet can rebuild the die + modifier breakdown.
        return (async () => {
          try {
            if (!dice._wrpRoll && typeof dice._pInit === 'function') await Promise.resolve(dice._pInit());
            return await dice.pRoll2(formula, { isUser: true, name, label });
          } catch (e) { return undefined; }
        })();
      }
    }
  } catch (e) { /* cross-origin: fall through to the postMessage bridge */ }
  // cross-origin embed (or a host without direct access); compendium listens for this message
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'nat1:roll', formula, label, name }, '*');
      return POSTED_ROLL;
    }
  } catch (e) { /* no parent */ }
  return null;
}

function secureD20() {
  try {
    const cryptoObj = globalThis.crypto;
    if (cryptoObj && cryptoObj.getRandomValues) {
      const buf = new Uint32Array(1);
      cryptoObj.getRandomValues(buf);
      return (buf[0] % 20) + 1;
    }
  } catch (e) { /* fall through to Math.random */ }
  return Math.floor(Math.random() * 20) + 1;
}

function showRollToast(text) {
  if (typeof document === 'undefined') return;
  let toast = document.getElementById(ROLL_TOAST_ID);
  if (!toast) {
    toast = document.createElement('div');
    toast.id = ROLL_TOAST_ID;
    toast.className = 'roll-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }
  toast.textContent = text;
  if (rollToastTimer) clearTimeout(rollToastTimer);
  rollToastTimer = setTimeout(() => {
    const ele = document.getElementById(ROLL_TOAST_ID);
    if (ele) ele.remove();
    rollToastTimer = null;
  }, 3000);
}

// field helpers
function field(label, value, path, extra = '') {
  return `<label class="f"><span class="f__label">${label}</span><input class="f__input" data-path="${path}" value="${esc(value ?? '')}" ${extra}></label>`;
}
function numField(label, value, path, extra = '') {
  // merge any class="..." in `extra` with base classes; avoid duplicate class attribute
  let cls = 'f__input num'; let rest = extra;
  const m = /class="([^"]*)"/.exec(extra);
  if (m) { cls += ' ' + m[1]; rest = extra.replace(m[0], '').trim(); }
  return `<label class="f"><span class="f__label">${label}</span><input class="${cls}" type="number" data-path="${path}" value="${esc(value ?? '')}" ${rest}></label>`;
}
function check(label, checked, path, extra = '') {
  return `<label class="c ${extra}"><input type="checkbox" data-path="${path}" ${checked ? 'checked' : ''}><span>${label}</span></label>`;
}
function stateCircle(state, dataAttribute, key, label) {
  const checked = state === 'white' ? 'false' : (state === 'green' ? 'mixed' : 'true');
  return `<button type="button" class="prof-circle prof-${state}" role="checkbox" aria-checked="${checked}"
    data-${dataAttribute}="${esc(key)}" title="White → Green → Blue" aria-label="${esc(label)}: ${state}"></button>`;
}
function proficiencyState(proficient, expertise) { return expertise ? 'blue' : (proficient ? 'green' : 'white'); }
function movementValues(c, derivedSpeed) {
  const movement = c.movement || {};
  const read = (key, fallback) => {
    if (movement[key] == null || movement[key] === '') return fallback;
    const value = Number(movement[key]);
    return Number.isFinite(value) ? value : fallback;
  };
  const bonusRaw = Number(movement.bonusSpeed);
  const bonusSpeed = Number.isFinite(bonusRaw) ? bonusRaw : 0;
  const multiplier = movement.doubleSpeed ? 2 : 1;
  const speed = read('speed', derivedSpeed) + bonusSpeed;
  const halfSpeed = Math.floor(speed / 10) * 5;
  return {
    speed: speed * multiplier,
    climb: read('climb', halfSpeed) * multiplier,
    swim: read('swim', halfSpeed) * multiplier,
    fly: read('fly', 0) * multiplier,
    burrow: read('burrow', 0) * multiplier,
  };
}
function healthStatusClass(hp) {
  const max = Number(hp.max);
  if (hp.max == null || !Number.isFinite(max) || max <= 0) return '';
  const current = hp.current == null ? 0 : Number(hp.current);
  const ratio = (Number.isFinite(current) ? current : 0) / max;
  if (ratio < 0.25) return 'hp--critical';
  if (ratio <= 0.5) return 'hp--orange';
  if (ratio <= 0.75) return 'hp--yellow';
  return '';
}
function healthBarMarkup(hp) {
  const max = Number(hp.max);
  const hasMax = hp.max != null && Number.isFinite(max) && max > 0;
  const current = hp.current == null ? 0 : Number(hp.current);
  const currentValue = Number.isFinite(current) ? current : 0;
  const temp = hp.temp == null ? 0 : Number(hp.temp);
  const tempValue = Number.isFinite(temp) ? temp : 0;
  const percent = hasMax ? Math.max(0, Math.min(100, currentValue / max * 100)) : 0;
  const tempPercent = hasMax ? Math.max(0, tempValue / max * 100) : 0;
  const thresholdLabels = character.hp.showConditionLabels
    ? ['spicy', 'bloodied', 'winded']
    : ['25%', '50%', '75%'];
  const thresholds = [25, 50, 75];
  return `<div class="hp__bar" role="${hasMax ? 'progressbar' : 'img'}" aria-label="Health${hasMax ? '' : ' thresholds; maximum HP not set'}"${hasMax ? ` aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${Math.max(0, Math.min(max, currentValue))}" aria-valuetext="${currentValue} current HP, ${tempValue} temporary HP"` : ''}>
      <div class="hp__bar-fill" style="width:${percent}%"></div>
      <div class="hp__bar-temp" style="width:${tempPercent}%"></div>
      ${thresholds.map((value) => `<span class="hp__threshold" style="left:${value}%"></span>`).join('')}
    </div>
    <div class="hp__bar-labels">${thresholds.map((value, i) => `<span style="left:${value}%">${thresholdLabels[i]}</span>`).join('')}</div>`;
}
function area(label, value, path, extra = '') {
  return `<label class="f f--area"><span class="f__label">${label}</span><textarea class="f__input" data-path="${path}" ${extra}>${esc(value ?? '')}</textarea></label>`;
}

function render() {
  ensureInspirations(character);   // requirement 1: reserved bardic + heroic + user-added types
  ensureDeathSaves(character);     // requirement 3: 3-slot white/red/black tracks, sheet-core counts synced
  const d = derive(character);
  const root = document.getElementById('proto-root');
  root.innerHTML = '';
  if (!EMBED) root.appendChild(toolbar());
  const sheet = el(`<div class="sheet sheet--page${page} ${EMBED ? 'sheet--embed' : ''}"></div>`);
  if (page === 1) sheet.appendChild(page1(d));
  else if (page === 2) sheet.appendChild(page2(d));
  else if (page === 3) sheet.appendChild(page3(d));
  else sheet.appendChild(page4(d));
  root.appendChild(sheet);
  bindInputs(root);
  root.querySelectorAll('[data-page]').forEach((btn) => btn.addEventListener('click', () => { page = +btn.dataset.page; render(); }));
  // click-to-roll: ability mods + skill names/mods (rolls in the compendium dice roller)
  root.querySelectorAll('[data-roll-formula]').forEach((btn) => btn.addEventListener('click', () => {
    rollCheck(btn.dataset.rollLabel || 'Check', modFromCheckFormula(btn.dataset.rollFormula));
  }));
  root.querySelectorAll('[data-action="export"]').forEach((b) => b.addEventListener('click', exportJson));
  root.querySelectorAll('[data-action="import"]').forEach((b) => b.addEventListener('click', importJson));
  root.querySelectorAll('[data-action="import-race"]').forEach((b) => b.addEventListener('click', importCustomAncestry));
  root.querySelectorAll('[data-action="add-resource"]').forEach((b) => b.addEventListener('click', () => {
    character.resources = Array.isArray(character.resources) ? character.resources : [];
    character.resources.push({ id: `res_${Date.now().toString(36)}`, name: '', current: '', max: '', notes: '' });
    character.updatedAt = new Date().toISOString();
    persist(); render();
  }));
  // resources: settings toggle + delete, same pattern as Features & Traits
  root.querySelectorAll('[data-resource-settings]').forEach((btn) => btn.addEventListener('click', () => {
    toggleSet(resourceUi.editing, btn.dataset.resourceSettings); render();
  }));
  root.querySelectorAll('[data-resource-remove]').forEach((btn) => btn.addEventListener('click', () => {
    const i = +btn.dataset.resourceRemove;
    const list = Array.isArray(character.resources) ? character.resources : [];
    if (i < 0 || i >= list.length) return;
    list.splice(i, 1); reindexSet(resourceUi.editing, i);
    character.updatedAt = new Date().toISOString();
    persist(); render();
  }));
  // spells (page 3): collapsible + settings
  root.querySelectorAll('[data-spell-toggle]').forEach((btn) => btn.addEventListener('click', () => { toggleSet(spellUi.expanded, btn.dataset.spellToggle); render(); }));
  root.querySelectorAll('[data-spell-settings]').forEach((btn) => btn.addEventListener('click', () => { toggleSet(spellUi.editing, btn.dataset.spellSettings); render(); }));
  root.querySelectorAll('[data-spell-circle]').forEach((btn) => btn.addEventListener('click', () => {
    const [list, rawIndex] = btn.dataset.spellCircle.split('.');
    const spell = character.spells && character.spells[list] && character.spells[list][Number(rawIndex)];
    if (!spell) return;
    const state = nextProfState(spell.trackingState || 'white');
    if (state === 'white') delete spell.trackingState;
    else spell.trackingState = state;
    character.updatedAt = new Date().toISOString(); persist(); render();
  }));
  root.querySelectorAll('[data-spell-remove]').forEach((btn) => btn.addEventListener('click', () => {
    const list = btn.dataset.spellList === 'prepared' ? 'prepared' : 'known';
    const i = +btn.dataset.spellIdx;
    const arr = (character.spells && character.spells[list]) || [];
    if (i < 0 || i >= arr.length) return;
    const cur = (character.spells && character.spells[list]) || [];
    if (i < 0 || i >= cur.length) return;
    cur.splice(i, 1);
    // reindex `list.idx` keys of this list after removal
    for (const s of [spellUi.expanded, spellUi.editing]) {
      const out = new Set();
      for (const k of s) { const [l, n] = String(k).split('.'); if (l !== list) { out.add(k); continue; } const num = +n; if (num === i) continue; out.add(`${l}.${num > i ? num - 1 : num}`); }
      s.clear(); for (const k of out) s.add(k);
    }
    character.updatedAt = new Date().toISOString();
    persist(); render();
  }));
  root.querySelectorAll('[data-action="browse"]').forEach((b) => b.addEventListener('click', browseCompendium));
  root.querySelectorAll('[data-action="reset"]').forEach((b) => b.addEventListener('click', async () => { character = await buildSampleCharacter(); await storage.remove(); hpUndoStack = []; hpAdjustAmount = ''; render(); }));
}

function toolbar() {
  const t = el(`<nav class="toolbar"></nav>`);
  t.innerHTML = `
    <span class="toolbar__title">Sheet Core Prototype</span>
    <div class="toolbar__right">
      <button type="button" class="browse-btn" data-action="browse">Browse</button>
    </div>`;
  return t;
}

async function browseCompendium() {
  try { localStorage.setItem('nat1.characterCreator.active', 'true'); } catch (e) {}
  try { window.dispatchEvent(new CustomEvent('nat1:browse', { detail: { character } })); } catch (e) {}
  await persist();
  const target = new URL('../compendium/index.html', location.href).href;
  try { if (window.top && window.top !== window) { window.top.location.href = target; return; } } catch (e) {}
  location.href = target;
}

function pageNav(active) {
  return `<div class="page-nav tabs in-sheet-tabs">
    ${PAGES.map((p) => `<button type="button" data-page="${p.n}" class="tab ${p.n === active ? 'is-active' : ''}">${p.label}</button>`).join('')}
  </div>`;
}

// ================= PAGE 1 =================
function page1(d) {
  // Requirement 2: shorten ability names to first 3 letters, slightly larger but still inside box
  const abilities = ABILITIES.map((a) => {
    const label = `${ABILITY_NAME[a]} check`;
    const formula = checkFormula(d.mods[a]);
    return `
    <div class="ability">
      <button type="button" class="ability__roll rollable" data-roll-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, d.mods[a]))}" aria-label="Roll ${esc(label)} (${formula})">
        <span class="ability__name">${ABILITY_LABEL[a]}</span>
        <span class="ability__mod">${fmtMod(d.mods[a])}</span>
      </button>
      <input class="ability__score" type="number" data-path="abilities.scores.${a}" value="${d.scores[a]}" min="1" max="30">
    </div>`;
  }).join('');
  const saveOptions = `
    <label class="save-bonus"><span class="f__label">BONUS MODIFIER TO SAVING THROWS</span>
      <input type="number" data-path="proficiencies.saveBonus" value="${esc(character.proficiencies.saveBonus ?? 0)}" step="1">
    </label>`;

  const saves = ABILITIES.map((a) => {
    const label = `${ABILITY_NAME[a]} saving throw`;
    const mod = d.savingThrows[a].mod;
    const formula = checkFormula(mod);
    return `
    <div class="save">
      ${stateCircle(proficiencyState(d.savingThrows[a].proficient, d.savingThrows[a].expertise), 'save-circle', a, `${ABILITY_NAME[a]} saving throw`)}
      <button type="button" class="save__name rollable" data-roll-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, mod))}" aria-label="Roll ${esc(label)} (${formula})">${ABILITY_NAME[a]}</button>
      <button type="button" class="save__mod rollable" data-roll-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, mod))}" aria-label="Roll ${esc(label)} (${formula})">${fmtMod(mod)}</button>
    </div>`;
  }).join('');

  const skills = SKILLS.map((s) => {
    const sk = d.skills.find((x) => x.id === s.id);
    const label = `${s.name} check`;
    const formula = checkFormula(sk.mod);
    return `
    <div class="skill">
      ${stateCircle(proficiencyState(sk.proficient, sk.expertise), 'skill-circle', s.id, s.name)}
      <button type="button" class="skill__name rollable" data-roll-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, sk.mod))}" aria-label="Roll ${esc(label)} (${formula})">${s.name}</button>
      ${abilityDropdown(sk)}
      <button type="button" class="skill__mod rollable" data-roll-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, sk.mod))}" aria-label="Roll ${esc(label)} (${formula})">${fmtMod(sk.mod)}</button>
    </div>`;
  }).join('');

  const customSkills = (d.proficiencies.customSkills || []).map((cs, i) => {
    const customMod = customSkillMod(cs, d);
    const customLabel = `${cs.name || 'Custom skill'} check`;
    return `
    <div class="skill custom-skill">
      ${stateCircle(proficiencyState(!!cs.proficient, !!cs.expertise), 'custom-skill-circle', i, cs.name || 'Custom skill')}
      <input class="skill__name custom-name" type="text" data-path="proficiencies.customSkills.${i}.name" value="${esc(cs.name || '')}" placeholder="custom skill">
      <select class="ability-select" data-path="proficiencies.customSkills.${i}.ability">
        ${ABILITIES.map((a) => `<option value="${a}" ${cs.ability === a ? 'selected' : ''}>${ABILITY_LABEL[a]}</option>`).join('')}
      </select>
      <button type="button" class="skill__mod rollable" data-roll-formula="${checkFormula(customMod)}" data-roll-key="${esc(customLabel)}" data-roll-label="${esc(customLabel)}" title="${esc(rollTitle(customLabel, customMod))}" aria-label="Roll ${esc(customLabel)} (${checkFormula(customMod)})">${fmtMod(customMod)}</button>
      <button type="button" class="rm" data-remove-custom="${i}" title="remove">x</button>
    </div>`;
  }).join('');
  const skillOptions = `
    <div class="skill-options">
      ${check('Jack of All Trades', !!character.proficiencies.jackOfAllTrades, 'proficiencies.jackOfAllTrades')}
      ${check('Guidance', !!character.proficiencies.guidance, 'proficiencies.guidance')}
      <label class="skill-bonus"><span class="f__label">BONUS MODIFIER TO SKILL</span>
        <input type="number" data-path="proficiencies.skillBonus" value="${esc(character.proficiencies.skillBonus ?? 0)}" step="1">
      </label>
    </div>`;

  const realResourceCount = (character.resources || []).length;
  const resources = d.resources.map((r, i) => {
    const key = String(i);
    const editing = resourceUi.editing.has(key);
    const isReal = i < realResourceCount;   // backed by character.resources (vs padded empty slot)
    const rname = (r.name || (isReal ? '(untitled resource)' : ''));
    return `
    <div class="resource${editing ? ' is-editing' : ''}">
      <div class="resource__row">
        <input class="resource__name" type="text" data-path="resources.${i}.name" value="${esc(r.name || '')}" placeholder="other resources">
        <div class="resource__actions">
          <button type="button" class="resource__settings" data-resource-settings="${key}" aria-pressed="${editing ? 'true' : 'false'}" aria-label="Edit resource" title="Settings">⚙</button>
          ${editing && isReal ? `<button type="button" class="resource__remove" data-resource-remove="${key}" aria-label="Delete resource" title="Delete resource">${TRASH_SVG}</button>` : ''}
        </div>
      </div>
      <div class="resource__io">
        <input type="number" data-path="resources.${i}.current" value="${esc(r.current ?? '')}" placeholder="cur" class="num">
        <span>/</span>
        <input type="number" data-path="resources.${i}.max" value="${esc(r.max ?? '')}" placeholder="max" class="num">
      </div>
      ${editing ? `
        <label class="resource__reset" title="Short-rest resources also reset on a long rest">
          Reset on
          <select data-path="resources.${i}.resetOn" aria-label="Resource reset timing">
            <option value="none" ${r.resetOn === 'none' ? 'selected' : ''}>Never</option>
            <option value="short" ${r.resetOn === 'short' ? 'selected' : ''}>Short rest</option>
            <option value="long" ${r.resetOn === 'long' ? 'selected' : ''}>Long rest</option>
          </select>
        </label>
        <input class="resource__notes" type="text" data-path="resources.${i}.notes" value="${esc(r.notes || '')}" placeholder="notes" aria-label="Resource notes">
      ` : ''}
    </div>`;
  }).join('');
  const resourcesBlock = `<div class="resources2x3">${resources}</div><button type="button" class="resource-add" data-action="add-resource" title="Add another resource window">+ add resource</button>`;
  const movement = movementValues(character, d.speed);
  const movementFields = [
    ['speed', 'Speed'], ['climb', 'Climb'], ['swim', 'Swim'], ['fly', 'Fly'], ['burrow', 'Burrow'],
  ].map(([key, label]) => `
    <label class="movement-item">
      <input type="number" min="0" data-path="movement.${key}" value="${esc(movement[key])}" aria-label="${label}">
      <span class="f__label">${label}</span>
    </label>`).join('');
  const movementBonus = character.movement.bonusSpeed ?? 0;

  const healthClass = healthStatusClass(d.hp);
  const flags = d.flags.length ? `<ul class="flags">${d.flags.map((f) => `<li class="flag flag--${f.severity}"><button class="flag__ignore" data-ignore="${f.id}">ignore</button>${esc(f.message)}</li>`).join('')}</ul>` : '';

  return el(`
  <div class="page1">
    <header class="sheet-header">
      <div class="hrow name-line">
        <label class="f charname"><span class="f__label">CHARACTER NAME</span><input class="f__input" data-path="name" value="${esc(character.name)}"></label>
        <label class="f player-name"><span class="f__label">PLAYER NAME</span><input class="f__input" data-path="identity.playerName" value="${esc(character.identity.playerName || '')}"></label>
        <label class="f alignment"><span class="f__label">ALIGNMENT</span><input class="f__input" data-path="identity.alignment" value="${esc(character.identity.alignment || '')}"></label>
      </div>
      <div class="hrow">
        ${field('CLASS & LEVEL', classLevelString(), '__readonly_classlevel', 'readonly')}
        ${field('RACE', speciesName(), '__readonly_race', 'readonly')}
        ${field('BACKGROUND', backgroundName(), 'identity.background.name', '')}
      </div>
      ${pageNav(1)}
    </header>

    <div class="cols3">
      <!-- ===== COLUMN 1 (two pieces) ===== -->
      <div class="col col1">
        <div class="piece piece1">
          <div class="split">
            <div class="abilities-thin">${abilities}</div>
            <div class="col1-right box">
              <div class="insp">${inspirationsList(d)}</div>
              <div class="prof-bonus box"><span class="f__label">PROFICIENCY BONUS</span><div class="big">${fmtMod(d.proficiencyBonus)}</div></div>
              <div class="box"><div class="section-title">SAVING THROWS</div>${saves}${saveOptions}</div>
              <div class="box"><div class="section-title">SKILLS</div><div class="skills">${skills}</div>${skillOptions}</div>
            </div>
          </div>
        </div>
        <hr class="piece-break">
        <div class="piece piece2">
          <div class="box prof-section">
            <div class="section-title prof-title">Other proficiencies</div>
            ${proficienciesSection(d)}
            <div class="custom-skills">
              ${customSkills}
            </div>
          </div>
        </div>
      </div>

      <!-- ===== COLUMN 2 ===== -->
      <div class="col col2">
        <div class="box combat combat--row">
          <div class="combat__item"><span class="f__label">ARMOR CLASS</span>${numField('', d.ac.value, 'derivedOverrides.ac', `class="ac-in" placeholder="${10 + d.mods.dex}"`)}</div>
          <div class="combat__item"><span class="f__label">INITIATIVE</span>${numField('', d.initiative, 'derivedOverrides.initiative', `class="ac-in" placeholder="${d.mods.dex}"`)}</div>
          <div class="combat__item combat__item--passive"><span class="f__label">PASSIVE PERCEPTION</span><div class="combat__num">${d.passivePerception}</div></div>
        </div>
        <div class="box speeds-section">
          <div class="movement-row">${movementFields}</div>
          <div class="movement-controls">
            <label class="movement-double"><input type="checkbox" data-path="movement.doubleSpeed" ${character.movement.doubleSpeed ? 'checked' : ''}><span>Double speed</span></label>
            <label class="movement-bonus"><span>Bonus speed</span><input type="number" min="0" step="1" data-path="movement.bonusSpeed" value="${esc(movementBonus)}" aria-label="Bonus speed"></label>
          </div>
        </div>

        <div class="box hp ${healthClass}">
          <div class="hp__title-row">
            <div class="section-title">Health</div>
            <button type="button" class="hp-settings" data-health-settings aria-expanded="${healthSettingsOpen ? 'true' : 'false'}">Settings</button>
          </div>
          ${healthBarMarkup(d.hp)}
          <div class="hp__settings" ${healthSettingsOpen ? '' : 'hidden'}>
            <label>Max HP<input type="number" min="0" data-path="hp.maxOverride" value="${d.hp.maxBase ?? ''}"></label>
            <label>Bonus Max HP<input type="number" min="0" data-path="hp.bonusMax" value="${d.hp.bonusMax ?? 0}"></label>
            <label class="hp__condition-setting" title="Show health conditions at HP thresholds">
              <input type="checkbox" data-path="hp.showConditionLabels" ${character.hp.showConditionLabels ? 'checked' : ''} aria-label="Show health condition labels">
              <span aria-hidden="true">🌶️</span>
            </label>
          </div>
          <div class="hp__ct">
            <label class="hp__field"><input class="hp__big" type="number" data-path="hp.current" value="${d.hp.current ?? ''}" aria-label="Current hit points"><span class="f__label hp__under">current</span></label>
            <label class="hp__field"><input class="hp__big" type="number" data-path="hp.temp" value="${d.hp.temp ?? 0}" aria-label="Temporary hit points"><span class="f__label hp__under">temp</span></label>
            <div class="hp__adjust">
              <label class="hp__field"><input class="hp__big hp__amount" type="number" data-hp-amount value="${esc(hpAdjustAmount)}" aria-label="Modify: amount to heal, harm, or resist"><span class="f__label hp__under">modify</span></label>
              <div class="hp__actions">
                <button type="button" class="hp-btn hp-heal" data-hp-action="heal" title="Heal: add to current HP (capped at max)">Heal</button>
                <button type="button" class="hp-btn hp-harm" data-hp-action="harm" title="Harm: reduce current HP (can go below zero)">Harm</button>
                <button type="button" class="hp-btn hp-resist" data-hp-action="resist" title="Resist: reduce current HP by half the value (rounded down)">Resist</button>
                <button type="button" class="hp-btn hp-undo" data-hp-action="undo" title="Undo last change (up to 5)" ${hpUndoStack.length ? '' : 'disabled'}>Undo</button>
              </div>
            </div>
          </div>
          <div class="hp__row"><span class="f__label">HIT DICE</span><span class="hd">${d.hp.hitDiceTotal}</span><span class="f__label">Total</span></div>
          <div class="hp__row hp__row--death">${deathSavesCircles(SUN_SVG,'successSlots', d.deathSaves.successSlots || normSlots(null, d.deathSaves.successes), 'Success')}${deathSavesCircles(SKULL_SVG,'failureSlots', d.deathSaves.failureSlots || normSlots(null, d.deathSaves.failures), 'Failure')}</div>
        </div>

        <div class="box attacks"><div class="section-title">ATTACKS</div>
          <div class="wpn wpn--head"><span>NAME</span><span>ATK BONUS</span><span>DAMAGE/TYPE</span></div>
          <div class="wpn"><input placeholder="name"><input placeholder="+0"><input placeholder="1d8 slashing"></div>
          <div class="wpn"><input placeholder="name"><input placeholder="+0"><input placeholder="1d8 slashing"></div>
          <div class="wpn"><input placeholder="name"><input placeholder="+0"><input placeholder="1d8 slashing"></div>
          ${area('', '', '__attacks_extra')}
        </div>

        <div class="box"><div class="section-title">EQUIPMENT</div>
          <div class="currency">${['cp','sp','ep','gp','pp'].map((c) => `<label class="cur"><span>${c.toUpperCase()}</span><input type="number" data-path="currency.${c}" value="${d.currency[c] || 0}"></label>`).join('')}</div>
          ${itemsList(d)}
        </div>
      </div>

      <!-- ===== COLUMN 3 ===== -->
      <div class="col col3">
        <div class="rests">
          <button type="button" class="rest-btn" data-rest="short">Short Rest</button>
          <button type="button" class="rest-btn" data-rest="long">Long Rest</button>
        </div>
        <div class="section-title">OTHER RESOURCES</div>
        ${resourcesBlock}
        <div class="box tall-features">${featuresList(d)}</div>
      </div>
    </div>

    ${flags}
  `);
}

function abilityDropdown(sk) {
  return `<select class="ability-select" data-path="proficiencies.skillAbilityOverrides.${sk.id}" title="governing ability">
    ${ABILITIES.map((a) => `<option value="${a}" ${sk.ability === a ? 'selected' : ''} ${a === sk.originalAbility ? 'class="orig"' : ''}><span>${ABILITY_LABEL[a]}</span></option>`).join('')}
  </select>`;
}

function customSkillMod(cs, d) {
  const ab = cs.ability || 'str';
  const base = d.mods[ab] ?? 0;
  const proficient = !!cs.proficient || !!cs.expertise;
  const proficiency = cs.expertise ? 2 * d.proficiencyBonus : (proficient ? d.proficiencyBonus : (character.proficiencies.jackOfAllTrades ? Math.floor(d.proficiencyBonus / 2) : 0));
  const bonusRaw = Number(character.proficiencies.skillBonus);
  const bonus = Number.isFinite(bonusRaw) ? bonusRaw : 0;
  return base + proficiency + bonus;
}

// ================= PAGE 2 (Background) =================
function page2(d) {
  const id = character.identity || {};
  return el(`
  <div class="page2">
    <div class="hrow">${field('CHARACTER NAME', character.name, 'name', 'class="charname"')}</div>
    ${pageNav(2)}
    <div class="hrow">
      ${field('AGE', id.age, 'identity.age')}
      ${field('HEIGHT', id.height, 'identity.height')}
      ${field('WEIGHT', id.weight, 'identity.weight')}
    </div>
    <div class="hrow hrow--2">
      ${field('HAIR', id.hair, 'identity.hair')}
      ${field('SKIN', id.skin, 'identity.skin')}
    </div>
    <div class="grid2">
      <div>${area('CHARACTER APPEARANCE', id.appearance, 'identity.appearance', 'class="tall"')}${area('CHARACTER BACKSTORY', id.backstory, 'identity.backstory', 'class="tall"')}</div>
      <div>${area('ALLIES & ORGANIZATIONS', id.alliesOrganizations, 'identity.alliesOrganizations', 'class="tall"')}${area('ADDITIONAL FEATURES & TRAITS', id.additionalFeaturesTraits, 'identity.additionalFeaturesTraits', 'class="tall"')}${area('TREASURE', id.treasure, 'identity.treasure')}</div>
    </div>
    <!-- moved here from Stats page -->
    <div class="grid2">
      <div>${area('PERSONALITY TRAITS', id.personalityTraits, 'identity.personalityTraits', 'class="tall"')}${area('IDEALS', id.ideals, 'identity.ideals', 'class="tall"')}</div>
      <div>${area('BONDS', id.bonds, 'identity.bonds', 'class="tall"')}${area('FLAWS', id.flaws, 'identity.flaws', 'class="tall"')}</div>
    </div>
    <div class="flags">${(d.flags||[]).length ? '' : ''}</div>
  </div>`);
}

// ================= PAGE 3 (Spells, separate later) =================
function page3(d) {
  const s = d.spellcasting;
  const slots = s.slots.filter((x) => x.level >= 1);
  const slotRows = slots.map((x) => `<tr><td>${x.level}</td><td><input type="number" value="${x.totalTracked ?? x.total ?? 0}"></td><td><input type="number" value="${x.used ?? 0}"></td></tr>`).join('');
  return el(`
  <div class="page3">
    <div class="spellcast-top">
      <div class="sc-left">
        <label class="f sc-class"><span class="f__label">SPELLCASTING CLASS</span><input class="f__input" data-path="spells.spellcastingClass" value="${esc(s.spellcastingClass || '')}"></label>
        <label class="f sc-ability"><span class="f__label">SPELLCASTING ABILITY</span><input class="f__input" data-path="spells.spellcastingAbility" value="${esc((s.spellcastingAbility || '').toUpperCase())}"></label>
      </div>
      <div class="sc-right">
        <div class="box stat"><span class="f__label">SPELL SAVE DC</span><div class="big">${s.spellSaveDC}</div></div>
        <div class="box stat"><span class="f__label">SPELL ATTACK BONUS</span><div class="big">${fmtMod(s.spellAttackBonus)}</div></div>
      </div>
    </div>
    ${pageNav(3)}
    <p class="muted">Spells page is not part of this restructure and will be worked on separately.</p>
    ${s.hasSpellcasting ? '' : '<p class="muted">This character has no spellcasting class; slots are not derived.</p>'}
    <div class="spells-layout">
      <div class="box"><div class="section-title">SPELL SLOTS</div><table class="slots"><thead><tr><th>LEVEL</th><th>TOTAL</th><th>EXPENDED</th></tr></thead><tbody><tr><td>0</td><td>-</td><td>-</td></tr>${slotRows}</tbody></table></div>
      <div class="box"><div class="section-title">SPELLS KNOWN / PREPARED</div>${spellsByLevel(s)}</div>
    </div>
  </div>`);
}

// ---- spells known/prepared: split by spell level; each spell collapsible + settings ----
const SPELL_LEVEL_LABELS = ['Cantrip', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
const SPELL_SCHOOL_NAMES = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation', P: 'Psionic', X: 'Custom', O: 'Other' };
let spellUi = { expanded: new Set(), editing: new Set() };

function spellSnapshot(k) { return (k && k.snapshot && typeof k.snapshot === 'object') ? k.snapshot : (k || {}); }

function spellLevelOf(k) {
  const sp = spellSnapshot(k);
  const lvl = k.level ?? sp.level;
  const n = Number(lvl);
  return Number.isFinite(n) ? Math.max(0, Math.min(9, Math.trunc(n))) : null;
}

function spellsByLevel(s) {
  const known = (Array.isArray(s.known) ? s.known : []);
  const prepared = (Array.isArray(s.prepared) ? s.prepared : []);
  // render known + prepared together, split by spell level
  const items = [...known, ...prepared];
  if (!items.length) return '<p class="muted">No spells added.</p>';
  // keep real known-array indices for data-path editing; prepared entries flagged
  const entries = [
    ...known.map((k, i) => ({ k, idx: i, list: 'known' })),
    ...prepared.map((k, i) => ({ k, idx: i, list: 'prepared' })),
  ];
  // group by level
  const groups = new Map();
  for (const e of entries) { const lvl = spellLevelOf(e.k); const g = lvl == null ? 'Other' : SPELL_LEVEL_LABELS[lvl]; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(e); }
  const order = [...SPELL_LEVEL_LABELS, 'Other'].filter((g) => groups.has(g));
  return order.map((g) => `
    <div class="spell-level">
      <div class="spell-level__title">${esc(g)}</div>
      ${groups.get(g).map((e) => spellEntry(e.k, e.idx, e.list)).join('')}
    </div>`).join('');
}

function spellEntry(k, idx, list) {
  const key = `${list}.${idx}`;
  const sp = spellSnapshot(k);
  const expanded = spellUi.expanded.has(key);
  const editing = spellUi.editing.has(key);
  const state = ['white', 'green', 'blue'].includes(k.trackingState) ? k.trackingState : 'white';
  const name = k.name || sp.name || '(untitled spell)';
  const source = k.source || sp.source || '';
  const basePath = list === 'prepared' ? `spells.prepared.${idx}` : `spells.known.${idx}`;
  const snapPath = `${basePath}.snapshot`;
  const desc = rich((Array.isArray(sp.entries) ? sp.entries : []).map((e) => typeof e === 'string' ? e : '').filter(Boolean).join(' ')) || (() => { try { return renderEntries(sp.entries || []); } catch { return ''; } })();
  return `
  <section class="spell${expanded ? ' is-expanded' : ''}${editing ? ' is-editing' : ''}" data-spell-key="${key}">
    <div class="spell__header">
      ${stateCircle(state, 'spell-circle', key, `${name} tracking state`)}
      <button type="button" class="spell__toggle" data-spell-toggle="${key}" aria-expanded="${expanded ? 'true' : 'false'}">
        <span class="spell__chevron" aria-hidden="true">${expanded ? '▾' : '▸'}</span>
        <span class="spell__title">${esc(name)}</span>
        ${source ? `<span class="spell__subtitle">${esc(source)}</span>` : ''}
      </button>
      <div class="spell__actions">
        <button type="button" class="spell__settings" data-spell-settings="${key}" aria-pressed="${editing ? 'true' : 'false'}" aria-label="Spell settings" title="Settings">⚙</button>
        ${editing ? `<button type="button" class="spell__remove" data-spell-remove="${key}" data-spell-list="${list}" data-spell-idx="${idx}" aria-label="Delete spell" title="Delete spell">${TRASH_SVG}</button>` : ''}
      </div>
    </div>
    ${expanded ? `<div class="spell__desc">${desc ? `<div class="spell__desc-body">${desc}</div>` : '<span class="muted">No description.</span>'}</div>` : ''}
    ${editing ? spellSettings(sp, snapPath, key, list, idx, name) : ''}
  </section>`;
}

function spellSettings(sp, snapPath, key, list, idx, name) {
  const comp = (sp.components && typeof sp.components === 'object') ? sp.components : {};
  const mText = componentMaterialText(comp.m) || (typeof comp.mText === 'string' ? comp.mText : '');
  return `
  <div class="spell__edit">
    <label class="f__label">CASTING TIME</label><div class="spell__field">${esc(spellCastingTime(sp.time)) || '<span class="muted">—</span>'}</div>
    <label class="f__label">RANGE</label><div class="spell__field">${esc(spellRange(sp.range)) || '<span class="muted">—</span>'}</div>
    <label class="f__label">COMPONENTS</label>
    <div class="spell__comps">
      <label><input type="checkbox" data-path="${snapPath}.components.v" ${comp.v ? 'checked' : ''}> V</label>
      <label><input type="checkbox" data-path="${snapPath}.components.s" ${comp.s ? 'checked' : ''}> S</label>
      <label><input type="checkbox" data-path="${snapPath}.components.m" ${(comp.m != null && comp.m !== '' && comp.m !== false) ? 'checked' : ''}> M</label>
      <input type="text" class="spell__m" data-path="${snapPath}.components.mText" value="${esc(mText)}" placeholder="material components" aria-label="Material components">
    </div>
    <label class="f__label">SCHOOL</label><div class="spell__field">${esc(spellSchool(sp.school)) || '<span class="muted">—</span>'}</div>
    <label class="f__label">DURATION</label><div class="spell__field">${esc(spellDuration(sp.duration)) || '<span class="muted">—</span>'}</div>
  </div>`;
}

function componentMaterialText(m) {
  if (m == null || m === true || m === false || m === '') return '';
  if (typeof m === 'string') return m;
  if (typeof m === 'object') return m.text || m.material || '';
  return String(m);
}

function spellCastingTime(time) {
  if (!time) return '';
  const arr = Array.isArray(time) ? time : [time];
  return arr.map((t) => { const num = t.number ?? 1; const unit = t.unit || ''; const cond = t.condition ? ` (${t.condition})` : ''; return `${num} ${unit}${num === 1 ? '' : ''}${cond}`.trim(); }).join(', ');
}

function spellRange(range) {
  if (!range) return '';
  const type = range.type || '';
  const d = range.distance || {};
  if (type === 'self') return 'Self';
  if (type === 'touch') return 'Touch';
  if (type === 'sight') return 'Sight';
  if (type === 'unlimited') return 'Unlimited';
  if (d.type === 'feet' || d.type === 'miles') return `${d.amount} ${d.type}`;
  if (d.type === 'self') return 'Self';
  if (d.type === 'touch') return 'Touch';
  if (type === 'point' && d.type) return `${d.amount ?? ''} ${d.type}`.trim();
  if (d.type) return `${d.amount ? d.amount + ' ' : ''}${d.type}`;
  return type || '';
}

function spellSchool(school) { if (!school) return ''; const s = String(school); return SPELL_SCHOOL_NAMES[s] || s; }

function spellDuration(duration) {
  if (!duration) return '';
  const arr = Array.isArray(duration) ? duration : [duration];
  return arr.map((d) => {
    const type = d.type || '';
    if (type === 'instant') return 'Instantaneous';
    if (type === 'permanent') return 'Permanent';
    if (type === 'special') return 'Special';
    const dd = d.duration || {};
    const base = `${dd.amount ?? ''} ${dd.type ?? type}`.trim();
    const conc = d.concentration ? 'Concentration, ' : '';
    return `${conc}${base}`.trim();
  }).join(', ');
}

// ================= PAGE 4 (Settings, user will list contents) =================
function page4(d) {
  return el(`
  <div class="page4">
    <div class="section-title">ADDITIONAL SHEET SETTINGS</div>
    ${pageNav(4)}
    <div class="section-title">CHARACTER SHEET</div>
    <div class="settings-actions">
      <button type="button" data-action="export">Export sheet JSON</button>
      <button type="button" data-action="import">Import sheet JSON</button>
    </div>
    <p class="muted">Export / import the entire character sheet as JSON.</p>
    <div class="section-title">RACE</div>
    <div class="settings-actions">
      <button type="button" data-action="import-race">Import custom ancestry</button>
    </div>
    <p class="muted">Import a custom ancestry JSON (from the custom ancestry page) as a species; all of its abilities are added to Features &amp; Traits.</p>
    <div class="settings-actions">
      <button type="button" data-action="reset">Reset sample</button>
    </div>
    <p class="muted">Placeholder page. You will list the settings to include here.</p>
    <div class="grid2">
      <div class="box">${area('NOTES', character.identity.notes || '', 'identity.notes', 'class="tall"')}</div>
      <div class="box">
        <div class="section-title">RESERVED</div>
        <ul class="muted">
          <li>Sheet-wide rules toggles (2014/2024 deprecated-readable, N1HB defaults)</li>
          <li>Warnings / ignorable conflicts (rules engine, cl.6)</li>
          <li>derivedOverrides + provenance</li>
          <li>Short/Long rest behavior (rest buttons on Stats page)</li>
        </ul>
      </div>
    </div>
  </div>`);
}

// ---- data binding ----
function bindInputs(root) {
  root.querySelectorAll('[data-path]').forEach((input) => {
    input.addEventListener('change', async () => {
      const path = input.dataset.path;
      if (path.startsWith('__')) return;
      let val = input.type === 'checkbox' ? input.checked : input.value;
      if (input.tagName === 'SELECT') val = input.value;
      if (path === 'spells.spellcastingAbility' && typeof val === 'string') val = val.toLowerCase();
      if (input.type === 'number' && val !== '') val = Number(val);
      if (input.type === 'number' && val === '') val = null;
      const movementField = path.match(/^movement\.(speed|climb|swim|fly|burrow)$/);
      if (movementField && val != null) {
        const multiplier = character.movement.doubleSpeed ? 2 : 1;
        val /= multiplier;
        if (movementField[1] === 'speed') val -= Number(character.movement.bonusSpeed) || 0;
      }
      setPath(character, path, val);
      capCurrentHp(character);
      // ensure arrays
      if (path.startsWith('inspirations.') && !Array.isArray(character.inspirations)) character.inspirations = [];
      if (path.startsWith('resources.') && !Array.isArray(character.resources)) character.resources = [];
      if (path.startsWith('proficiencies.customSkills.') && !Array.isArray(character.proficiencies.customSkills)) character.proficiencies.customSkills = [];
      if (path.startsWith('proficiencies.skillAbilityOverrides.') && (character.proficiencies.skillAbilityOverrides == null)) character.proficiencies.skillAbilityOverrides = {};
      // requirement 1: keep sheet-core `inspiration` boolean in sync with the inspiration list
      if (path.startsWith('inspirations.')) syncInspiration(character);
      // requirement 3: keep sheet-core deathSaves.successes/failures counts in sync with slot colors
      if (path.startsWith('deathSaves.')) syncDeathCounts(character);
      // defaults: clearing an override reverts to default
      if (path === 'derivedOverrides.ac' && val == null) delete character.derivedOverrides.ac;
      if (path === 'derivedOverrides.initiative' && val == null) delete character.derivedOverrides.initiative;
      character.updatedAt = new Date().toISOString();
      await storage.save(character);
      render();
    });
  });

  root.querySelectorAll('[data-save-circle]').forEach((btn) => btn.addEventListener('click', () => {
    const ability = btn.dataset.saveCircle;
    const current = derive(character).savingThrows[ability];
    const state = nextProfState(proficiencyState(current.proficient, current.expertise));
    setListState(character.proficiencies.saves, [ability], ability, state !== 'white');
    setListState(character.proficiencies.saveExpertise, [ability], ability, state === 'blue');
    character.updatedAt = new Date().toISOString(); persist(); render();
  }));
  root.querySelectorAll('[data-skill-circle]').forEach((btn) => btn.addEventListener('click', () => {
    const id = btn.dataset.skillCircle;
    const skill = SKILLS.find((entry) => entry.id === id);
    if (!skill) return;
    const current = derive(character).skills.find((entry) => entry.id === id);
    const state = nextProfState(proficiencyState(current.proficient, current.expertise));
    const variants = [skill.id, skill.name];
    setListState(character.proficiencies.skills, variants, skill.id, state !== 'white');
    setListState(character.proficiencies.expertise, variants, skill.id, state === 'blue');
    character.updatedAt = new Date().toISOString(); persist(); render();
  }));
  root.querySelectorAll('[data-custom-skill-circle]').forEach((btn) => btn.addEventListener('click', () => {
    const skill = character.proficiencies.customSkills[+btn.dataset.customSkillCircle];
    if (!skill) return;
    const state = nextProfState(proficiencyState(!!skill.proficient, !!skill.expertise));
    skill.proficient = state !== 'white';
    skill.expertise = state === 'blue';
    character.updatedAt = new Date().toISOString(); persist(); render();
  }));

  // custom skills add/remove
  root.querySelectorAll('[data-remove-custom]').forEach((btn) => btn.addEventListener('click', () => {
    character.proficiencies.customSkills.splice(+btn.dataset.removeCustom, 1); persist(); render();
  }));

  // Features & Traits: collapse / settings(edit) / add. Feature field edits reuse [data-path="features.N.<field>"].
  root.querySelectorAll('[data-feature-toggle]').forEach((btn) => btn.addEventListener('click', () => {
    toggleSet(featureUi.expanded, btn.dataset.featureToggle); render();
  }));
  root.querySelectorAll('[data-feature-settings]').forEach((btn) => btn.addEventListener('click', () => {
    toggleSet(featureUi.editing, btn.dataset.featureSettings); render();
  }));
  const addFeatureBtn = root.querySelector('[data-feature-add]');
  if (addFeatureBtn) addFeatureBtn.addEventListener('click', () => {
    character.features = Array.isArray(character.features) ? character.features : [];
    const idx = character.features.length;
    character.features.push(blankFeature());
    featureUi.expanded.add(featureKey(idx));   // new blank entry opens expanded...
    featureUi.editing.add(featureKey(idx));    // ...and in edit mode for editing
    character.updatedAt = new Date().toISOString();
    persist(); render();
  });
  // requirement 3: delete a feature (when settings toggled on)
  root.querySelectorAll('[data-feature-remove]').forEach((btn) => btn.addEventListener('click', () => {
    const i = +btn.dataset.featureRemove;
    const list = Array.isArray(character.features) ? character.features : [];
    if (i < 0 || i >= list.length) return;
    list.splice(i, 1);
    // re-index collapse/edit/hidden UI state (no stable ids; entries keep order otherwise)
    reindexSet(featureUi.expanded, i); reindexSet(featureUi.editing, i);
    character.updatedAt = new Date().toISOString();
    persist(); render();
  }));
  // requirement 7: per-entry eye hides/shows a feature
  root.querySelectorAll('[data-feature-hide]').forEach((btn) => btn.addEventListener('click', () => {
    const i = +btn.dataset.featureHide;
    const list = Array.isArray(character.features) ? character.features : [];
    if (i >= 0 && i < list.length) {
      list[i].hidden = !list[i].hidden;
      character.updatedAt = new Date().toISOString();
      persist(); render();
    }
  }));
  // requirement 7: show-hidden toggle (beneath Features & Traits, opposite side of plus)
  const showHiddenBtn = root.querySelector('[data-feature-showhidden]');
  if (showHiddenBtn) showHiddenBtn.addEventListener('click', () => { featureUi.showHidden = !featureUi.showHidden; render(); });

  // requirement 4: Items list (sheet-core inventory) collapse / settings / add / delete
  root.querySelectorAll('[data-item-toggle]').forEach((btn) => btn.addEventListener('click', () => { toggleSet(itemUi.expanded, btn.dataset.itemToggle); render(); }));
  root.querySelectorAll('[data-item-settings]').forEach((btn) => btn.addEventListener('click', () => { toggleSet(itemUi.editing, btn.dataset.itemSettings); render(); }));
  const addItemBtn = root.querySelector('[data-item-add]');
  if (addItemBtn) addItemBtn.addEventListener('click', () => {
    character.inventory = Array.isArray(character.inventory) ? character.inventory : [];
    const idx = character.inventory.length;
    character.inventory.push(blankItem());
    itemUi.expanded.add(itemKey(idx)); itemUi.editing.add(itemKey(idx));
    character.updatedAt = new Date().toISOString(); persist(); render();
  });
  // requirement 4: delete an item
  root.querySelectorAll('[data-item-remove]').forEach((btn) => btn.addEventListener('click', () => {
    const i = +btn.dataset.itemRemove;
    const list = Array.isArray(character.inventory) ? character.inventory : [];
    if (i < 0 || i >= list.length) return;
    list.splice(i, 1); reindexSet(itemUi.expanded, i); reindexSet(itemUi.editing, i); character.updatedAt = new Date().toISOString(); persist(); render();
  }));

  // requirement 1: inspiration list add/remove
  const addInspBtn = root.querySelector('[data-insp-add]');
  if (addInspBtn) addInspBtn.addEventListener('click', () => {
    ensureInspirations(character);
    character.inspirations.push({ id: 'insp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7), name: '', checked: false, note: '' });
    character.updatedAt = new Date().toISOString();
    persist(); render();
  });
  root.querySelectorAll('[data-insp-remove]').forEach((btn) => btn.addEventListener('click', () => {
    const i = +btn.dataset.inspRemove;
    const list = character.inspirations || [];
    // only user-added entries (index >= 2; reserved bardic/heroic cannot be removed)
    if (i >= 2) { list.splice(i, 1); syncInspiration(character); character.updatedAt = new Date().toISOString(); persist(); render(); }
  }));

  // requirement 3: death-save circular checkboxes toggle white -> red -> black
  root.querySelectorAll('[data-ds]').forEach((btn) => btn.addEventListener('click', () => {
    ensureDeathSaves(character);
    const [track, idxStr] = btn.dataset.ds.split('.');
    const arr = character.deathSaves[track] || [];
    const j = +idxStr;
    arr[j] = nextSlotColor(arr[j]);
    syncDeathCounts(character);
    character.updatedAt = new Date().toISOString();
    persist(); render();
  }));

  // ---- Hit Points adjustment: amount box + Heal / Harm / Resist / Undo ----
  const hpAmountInput = root.querySelector('[data-hp-amount]');
  if (hpAmountInput) hpAmountInput.addEventListener('input', () => { hpAdjustAmount = hpAmountInput.value; });
  const hpSettings = root.querySelector('[data-health-settings]');
  if (hpSettings) hpSettings.addEventListener('click', () => { healthSettingsOpen = !healthSettingsOpen; render(); });
  root.querySelectorAll('[data-hp-action]').forEach((btn) => btn.addEventListener('click', () => {
    const amount = hpAmountInput ? hpAmountInput.value : hpAdjustAmount;
    applyHpAction(btn.dataset.hpAction, amount);
  }));

  // ---- Other proficiencies: tabs + per-entry tri-state circular checkbox + add ----
  root.querySelectorAll('[data-prof-tab]').forEach((btn) => btn.addEventListener('click', () => { profTab = btn.dataset.profTab; render(); }));
  root.querySelectorAll('[data-prof-circle]').forEach((btn) => btn.addEventListener('click', () => {
    const [cat, id] = btn.dataset.profCircle.split('.');
    const lists = ensureProfLists(character);
    const entry = (lists[cat] || []).find((e) => e.id === id);
    if (entry) { entry.state = nextProfState(entry.state); character.updatedAt = new Date().toISOString(); persist(); render(); }
  }));
  root.querySelectorAll('[data-prof-add]').forEach((btn) => btn.addEventListener('click', () => {
    const cat = btn.dataset.profAdd;
    const input = root.querySelector(`[data-prof-add-input="${cat}"]`);
    const name = input ? input.value.trim() : '';
    if (!name) return;
    const lists = ensureProfLists(character);
    lists[cat].push({ id: profId(), name, state: 'white' });
    character.updatedAt = new Date().toISOString(); persist(); render();
  }));

  // Long rests also reset resources that recover on a short rest.
  root.querySelectorAll('[data-rest]').forEach((btn) => btn.addEventListener('click', () => {
    const type = btn.dataset.rest; // 'short' | 'long'
    let didResetResource = false;
    (Array.isArray(character.resources) ? character.resources : []).forEach((resource) => {
      if (!resource) return;
      const resetsOnRest = resource.resetOn === 'short' || (type === 'long' && resource.resetOn === 'long');
      if (!resetsOnRest || resource.max == null || resource.max === '') return;
      const max = Number(resource.max);
      if (!Number.isFinite(max) || resource.current === max) return;
      resource.current = max;
      didResetResource = true;
    });
    if (didResetResource) {
      character.updatedAt = new Date().toISOString();
      persist();
      render();
    }
    window.dispatchEvent(new CustomEvent('nat1:rest', { detail: { type, character } }));
  }));

  // ignorable flags
  root.querySelectorAll('[data-ignore]').forEach((btn) => btn.addEventListener('click', () => {
    const id = btn.dataset.ignore;
    character.warningOverrides = (character.warningOverrides || []).filter((w) => w.flagId !== id);
    character.warningOverrides.push({ flagId: id, ignored: true });
    persist(); render();
  }));
}

async function persist() { await storage.save(character); }

// ---- Hit Points adjustment ----
// action: 'heal' | 'harm' | 'resist' | 'undo'
// heal:   current += amount, capped at max
// harm:   current -= amount, can go below zero
// resist: current -= floor(amount / 2)  (half the value, rounded down)
// undo:   revert the last change made by heal/harm/resist (up to HP_UNDO_MAX times)
// heal/harm/resist only act when `rawAmount` is a number ("when there is a number in this field")
function applyHpAction(action, rawAmount) {
  character.hp = character.hp || {};
  capCurrentHp(character);
  const d = derive(character);
  const curRaw = Number(d.hp.current);
  const cur = Number.isFinite(curRaw) ? curRaw : 0;
  const maxRaw = Number(d.hp.max);
  const hasMax = d.hp.max != null && Number.isFinite(maxRaw);

  if (action === 'undo') {
    if (!hpUndoStack.length) return;
    const prev = hpUndoStack.pop();
    character.hp.current = prev;
    capCurrentHp(character);
    character.updatedAt = new Date().toISOString();
    persist(); render();
    return;
  }

  if (rawAmount === '' || rawAmount == null) return;      // no number in the field -> no effect
  const amount = Number(rawAmount);
  if (!Number.isFinite(amount)) return;

  let next;
  if (action === 'heal') { next = cur + amount; if (hasMax && next > maxRaw) next = maxRaw; }
  else if (action === 'harm') { next = cur - amount; }
  else if (action === 'resist') {
    // reduce current HP by half the value (rounded down); but if amount is in (0,1] (incl. 1), always at least 1 point of damage
    let reduce = Math.floor(amount / 2);
    if (amount > 0 && amount <= 1) reduce = Math.max(reduce, 1);
    next = cur - reduce;
  }
  else return;

  if (next === cur) return;                                // nothing actually changed -> nothing to undo
  hpUndoStack.push(cur);
  if (hpUndoStack.length > HP_UNDO_MAX) hpUndoStack.shift();
  character.hp.current = next;
  capCurrentHp(character);
  character.updatedAt = new Date().toISOString();
  persist(); render();
}

function toggle(arr, v, on) { const i = arr.indexOf(v); if (on && i < 0) arr.push(v); if (!on && i >= 0) arr.splice(i, 1); }
function setListState(list, variants, canonical, enabled) {
  const keys = new Set(variants.map((value) => String(value).toLowerCase()));
  for (let i = list.length - 1; i >= 0; i--) {
    if (keys.has(String(list[i]).toLowerCase())) list.splice(i, 1);
  }
  if (enabled) list.push(canonical);
}
function toggleSet(set, v) { if (set.has(v)) set.delete(v); else set.add(v); }
// re-index a string-keyed Set after removing index `removed`
function reindexSet(set, removed) {
  const out = new Set();
  for (const k of set) { const n = +k; if (n === removed) continue; out.add(String(n > removed ? n - 1 : n)); }
  set.clear(); for (const k of out) set.add(k);
}

// ================= INSPIRATION (requirement 1; sheet-core `inspiration` kept in sync) =================
// Multiple inspiration types. Reserved first two: bardic (+ small note field) then heroic; user-added after.
// Each: { id, name, checked, note }. sheet-core `inspiration` (boolean) = any checked. `name`=title; no schema removal.
const INSP_BARDIC = 'bardic';
const INSP_HEROIC = 'heroic';

function ensureInspirations(c) {
  const raw = Array.isArray(c.inspirations) ? c.inspirations : [];
  const bardic = raw.find((x) => x && x.id === INSP_BARDIC) || null;
  const heroic = raw.find((x) => x && x.id === INSP_HEROIC) || null;
  const customs = raw.filter((x) => x && x.id !== INSP_BARDIC && x.id !== INSP_HEROIC);
  const b = {
    id: INSP_BARDIC, name: 'Bardic Inspiration',
    checked: bardic ? !!bardic.checked : !!c.inspiration,   // preserve legacy sheet-core `inspiration`
    note: bardic ? (bardic.note || '') : '',
  };
  const h = { id: INSP_HEROIC, name: 'Heroic Inspiration', checked: heroic ? !!heroic.checked : false, note: '' };
  const cleanedCustoms = customs.map((x, i) => ({
    id: x.id || ('insp_' + i + '_' + Date.now().toString(36)),
    name: x.name || '', checked: !!x.checked, note: x.note || '',
  }));
  c.inspirations = [b, h, ...cleanedCustoms];
  syncInspiration(c);
}

function syncInspiration(c) {
  c.inspiration = (c.inspirations || []).some((x) => x && x.checked);   // sheet-core boolean
  return c.inspiration;
}

const PLUS_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>';
const X_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>';
// dustbin/trash icon for delete buttons (replaces the X on data-*-remove / data-insp-remove)
const TRASH_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M10 11v6M14 11v6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>';
const EYE_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>';
const SUN_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false" aria-label="successes"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>';
const SKULL_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false" aria-label="failures"><path d="M12 3a8 8 0 00-8 8c0 3 1.7 5.6 4.2 7v2a1 1 0 001 1h5.6a1 1 0 001-1v-2c2.5-1.4 4.2-4 4.2-7a8 8 0 00-8-8z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="9" cy="11" r="1.6" fill="currentColor"/><circle cx="15" cy="11" r="1.6" fill="currentColor"/><path d="M10.5 16l1.5-2 1.5 2" stroke="currentColor" stroke-width="1.4" fill="none"/></svg>';

function inspirationsList(d) {
  const list = character.inspirations || [];
  return `<div class="insp-list">
    ${list.map((insp, i) => inspRow(insp, i)).join('')}
    <button type="button" class="insp-add" data-insp-add aria-label="Add inspiration type" title="Add inspiration type">${PLUS_SVG}</button>
  </div>`;
}

function inspRow(insp, i) {
  const reserved = insp.id === INSP_BARDIC || insp.id === INSP_HEROIC;
  const checked = !!insp.checked;
  // bardic + heroic have fixed titles; user-added entries are named by the user
  const titleControl = reserved
    ? `<span>${esc(insp.name)}</span>`
    : `<input class="insp-name" type="text" data-path="inspirations.${i}.name" value="${esc(insp.name)}" placeholder="name this inspiration" aria-label="Inspiration name">`;
  const checkbox = `<input type="checkbox" data-path="inspirations.${i}.checked" ${checked ? 'checked' : ''} aria-label="${esc(insp.name || 'inspiration')}">`;
  let extra = '';
  if (insp.id === INSP_BARDIC) {
    // small text field to the right of bardic inspiration
    extra = `<input class="insp-note" type="text" data-path="inspirations.${i}.note" value="${esc(insp.note || '')}" placeholder="…" aria-label="Bardic inspiration detail">`;
  }
  let del = '';
  if (!reserved) {
    // small delete button to the right of user-added entries
    del = `<button type="button" class="insp-remove" data-insp-remove="${i}" aria-label="Remove inspiration type" title="Remove">${TRASH_SVG}</button>`;
  }
  return `<span class="c insp-row insp-row--${reserved ? insp.id : 'custom'}">${checkbox}${titleControl}${extra}${del}</span>`;
}

// ================= DEATH SAVES (requirement 3; sheet-core counts kept in sync) =================
// Each track (successes / failures) = 3 circular checkboxes toggling white -> red -> black.
// sheet-core `deathSaves.successes`/`failures` (0-3) = number of non-white slots in that track.
// Slot colors persisted as NEW extra fields deathSaves.successSlots / failureSlots (sheet-core preserves unknowns).
const SLOT_COLORS = ['white', 'red', 'black'];
function nextSlotColor(cur) { const i = SLOT_COLORS.indexOf(cur); return SLOT_COLORS[(i + 1) % SLOT_COLORS.length] || SLOT_COLORS[0]; }
function normSlots(arr, count) {
  if (Array.isArray(arr) && arr.length === 3 && arr.every((x) => SLOT_COLORS.includes(x))) return arr.slice();
  const slots = ['white', 'white', 'white'];
  const n = Math.max(0, Math.min(3, Number(count) || 0));
  for (let k = 0; k < n; k++) slots[k] = 'black';   // migrate legacy numeric count -> checked slots
  return slots;
}
function ensureDeathSaves(c) {
  const ds = c.deathSaves = c.deathSaves || {};
  ds.successSlots = normSlots(ds.successSlots, ds.successes);
  ds.failureSlots = normSlots(ds.failureSlots, ds.failures);
  syncDeathCounts(c);
}
function syncDeathCounts(c) {
  const ds = c.deathSaves = c.deathSaves || {};
  ds.successes = (ds.successSlots || []).filter((s) => s !== 'white').length;   // sheet-core 0-3
  ds.failures = (ds.failureSlots || []).filter((s) => s !== 'white').length;
}
// requirement 8: symbol label (sun=success slots, skull=failure slots), no 'death saves' text
function deathSavesCircles(labelHtml, track, slots, name) {
  const arr = normSlots(slots, 0);
  const circles = arr.map((col, j) => {
    const aria = col === 'white' ? 'false' : (col === 'red' ? 'mixed' : 'true');
    return `<button type="button" class="ds-circle ds-${col}" role="checkbox" aria-checked="${aria}"
      data-ds="${track}.${j}" aria-label="${esc(name || '')} slot ${j + 1}: ${col}" title="${col} (click to change)"></button>`;
  }).join('');
  return `<span class="ds-track"><span class="ds-label">${labelHtml}</span>${circles}</span>`;
}
function setPath(obj, path, val) {
  const keys = path.split('.'); let o = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const next = keys[i + 1];
    if (o[keys[i]] == null || typeof o[keys[i]] !== 'object') o[keys[i]] = /^\d+$/.test(next) ? [] : {};
    o = o[keys[i]];
  }
  o[keys[keys.length - 1]] = val;
}

function classLevelString() { return (character.classes || []).map((c) => `${(c.ref && c.ref.name) || '?'} ${c.level}`).join(' / '); }
function speciesName() { return (character.identity.species && character.identity.species.name) || ''; }
function backgroundName() { return (character.identity.background && character.identity.background.name) || ''; }
function inventoryString(d) { return (d.inventory || []).map((i) => `${i.quantity > 1 ? i.quantity + 'x ' : ''}${i.name}${i.equipped ? ' (equipped)' : ''}${i.attuned ? ' (attuned)' : ''}`).join('\n'); }
function proficienciesString(d) { return [...(d.proficiencies.armor || []), ...(d.proficiencies.weapons || []), ...(d.proficiencies.languages || [])].join(', '); }

// ================= OTHER PROFICIENCIES (reworked bottom proficiency section) =================
// One titled section "Other proficiencies". Entries cycle white -> green -> blue.
// sheet-core string arrays (proficiencies.armor/weapons/languages/tools[/vehicles]) are preserved;
// display data lives in `proficiencies.lists[category]` = [{ id, name, state }].
const PROF_CATS = ['weapons', 'languages', 'armor', 'tools', 'vehicles', 'other'];
const PROF_LABELS = { weapons: 'Weapons', languages: 'Languages', armor: 'Armor', tools: 'Tools', vehicles: 'Vehicles', other: 'Other' };
const PROF_STATES = ['white', 'green', 'blue'];
let profTab = 'weapons';   // active tab (UI state; not persisted)

function profId() { return 'pf_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7); }
function nextProfState(s) { const i = PROF_STATES.indexOf(s); return PROF_STATES[(i + 1) % PROF_STATES.length] || 'white'; }
function profStateAria(s) { return s === 'blue' ? 'true' : (s === 'green' ? 'mixed' : 'false'); }

// Seed lists once from existing sheet-core proficiency strings; never remove user data.
function ensureProfLists(c) {
  const p = c.proficiencies = c.proficiencies || {};
  p.lists = p.lists || {};
  for (const cat of PROF_CATS) if (!Array.isArray(p.lists[cat])) p.lists[cat] = [];
  if (!p.listsSeeded) {
    const seeds = { weapons: p.weapons, armor: p.armor, languages: p.languages, tools: p.tools, vehicles: p.vehicles, other: p.other };
    for (const cat of PROF_CATS) {
      const arr = p.lists[cat];
      const have = new Set(arr.map((e) => String((e && e.name) || '').toLowerCase()));
      for (const s of (seeds[cat] || [])) {
        const name = String(s == null ? '' : s).trim();
        if (!name) continue;
        const k = name.toLowerCase();
        if (have.has(k)) continue;
        have.add(k);
        arr.push({ id: profId(), name, state: 'white' });
      }
    }
    p.listsSeeded = true;
  }
  // normalize entries (stable ids; valid tri-state)
  for (const cat of PROF_CATS) {
    p.lists[cat] = p.lists[cat].map((e) => {
      const state = e && e.state === 'yellow' ? 'green' : (e && e.state === 'red' ? 'blue' : e && e.state);
      const normalized = {
        id: (e && e.id) || profId(),
        name: (e && e.name) || '',
        state: PROF_STATES.includes(state) ? state : 'white',
      };
      if (cat === 'tools') normalized.ability = ABILITIES.includes(e && e.ability) ? e.ability : 'int';
      return normalized;
    });
  }
  return p.lists;
}

function proficienciesSection(d) {
  const lists = ensureProfLists(character);
  const cat = PROF_CATS.includes(profTab) ? profTab : 'weapons';
  const tabs = PROF_CATS.map((c) => `<button type="button" role="tab" class="prof-tab ${c === cat ? 'is-active' : ''}" aria-selected="${c === cat ? 'true' : 'false'}" data-prof-tab="${c}">${PROF_LABELS[c]}</button>`).join('');
  const list = lists[cat] || [];
  const rows = list.length
    ? list.map((e, i) => profEntryRow(cat, e, i, d)).join('')
    : `<div class="prof-empty muted">No ${esc(PROF_LABELS[cat].toLowerCase())} added.</div>`;
  return `<div class="prof-tabs" role="tablist">${tabs}</div>
    <div class="prof-panel" role="tabpanel" data-prof-panel="${cat}">
      <div class="prof-entries">${rows}</div>
      <div class="prof-add">
        <input type="text" class="prof-add-name" data-prof-add-input="${cat}" placeholder="add ${esc(PROF_LABELS[cat].toLowerCase())}…" aria-label="Add ${esc(PROF_LABELS[cat])} entry">
        <button type="button" class="prof-add-btn" data-prof-add="${cat}">+ add</button>
      </div>
    </div>`;
}

function profEntryRow(cat, e, i, d) {
  const state = PROF_STATES.includes(e.state) ? e.state : 'white';
  const key = `${cat}.${e.id}`;
  const toolAbility = ABILITIES.includes(e.ability) ? e.ability : 'int';
  const toolBonus = state === 'blue' ? 2 * d.proficiencyBonus : (state === 'green' ? d.proficiencyBonus : 0);
  const toolFields = cat === 'tools' ? `
    <select class="ability-select tool-ability" data-path="proficiencies.lists.tools.${i}.ability" aria-label="${esc(e.name || 'Tool')} ability">
      ${ABILITIES.map((a) => `<option value="${a}" ${toolAbility === a ? 'selected' : ''}>${ABILITY_LABEL[a]}</option>`).join('')}
    </select>
    <span class="prof-mod">${fmtMod((d.mods[toolAbility] || 0) + toolBonus)}</span>` : '';
  return `<div class="prof-entry" data-prof-entry="${esc(key)}">
    <button type="button" class="prof-circle prof-${state}" role="checkbox" aria-checked="${profStateAria(state)}"
      data-prof-circle="${esc(key)}" title="${state} (click to change: white → green → blue)" aria-label="${esc(e.name || 'entry')}: ${state}"></button>
    <input class="prof-name" type="text" data-path="proficiencies.lists.${cat}.${i}.name" value="${esc(e.name || '')}" aria-label="Entry name" placeholder="name">
    ${toolFields}
  </div>`;
}
function toolsString(d) { return (d.proficiencies.tools || []).join(', '); }

// ================= FEATURES & TRAITS (sheet-core character.features) =================
// Requirement: collapsible entries; title + subtitle(source) + description.
// sheet-core schema names used: `name` (title), `grantedBy` (subtitle / source), `notes` (description).
// Preserves untouched sheet-core fields: ref, snapshot, source, level, appended, eligibility, addedWhileIneligible.
function featureKey(i) { return String(i); }

function featuresList(d) {
  const feats = Array.isArray(d.features) ? d.features : [];
  // requirement 7: hidden features excluded unless "show hidden" toggled; remember real array index for data-paths
  const rows = feats.map((f, i) => ({ f: f || {}, i }))
    .filter((x) => !x.f.hidden || featureUi.showHidden)
    .map((x) => featureEntry(x.f, x.i)).join('');
  return `<div class="section-title">FEATURES &amp; TRAITS</div>
    <div class="feature-list" data-feature-list>
      ${rows}
      <div class="feature-footer">
        <button type="button" class="feature-add" data-feature-add aria-label="Add feature" title="Add feature">${PLUS_SVG}</button>
        <button type="button" class="feature-showhidden" data-feature-showhidden aria-pressed="${featureUi.showHidden ? 'true' : 'false'}" aria-label="${featureUi.showHidden ? 'Hide hidden features' : 'Show hidden features'}" title="${featureUi.showHidden ? 'Hide hidden features' : 'Show hidden features'}">${EYE_SVG}</button>
      </div>
    </div>`;
}

function featureEntry(f, i) {
  const key = featureKey(i);
  const editing = featureUi.editing.has(key);
  const expanded = editing || featureUi.expanded.has(key); // start collapsed; editing forces open
  const name = f.name || '';
  const grantedBy = f.grantedBy || '';
  const notes = f.notes || '';
  const titleText = name || '(untitled feature)';
  // re-render model: feature fields are sheet-core data-paths; edits persist + re-render
  const head = `
    <div class="feature__header">
      <button type="button" class="feature__toggle" data-feature-toggle="${key}" aria-expanded="${expanded ? 'true' : 'false'}" aria-label="${expanded ? 'Collapse' : 'Expand'} feature">
        <span class="feature__chevron" aria-hidden="true">${expanded ? '▾' : '▸'}</span>
        <span class="feature__titles">
          <span class="feature__title">${esc(titleText)}</span>
          ${grantedBy ? `<span class="feature__subtitle">${esc(grantedBy)}</span>` : ''}
        </span>
      </button>
      <button type="button" class="feature__hide" data-feature-hide="${key}" aria-pressed="${f.hidden ? 'true' : 'false'}" aria-label="${f.hidden ? 'Show feature' : 'Hide feature'}" title="${f.hidden ? 'Show feature' : 'Hide feature'}">${EYE_SVG}</button>
      <div class="feature__actions">
        <button type="button" class="feature__settings" data-feature-settings="${key}" aria-pressed="${editing ? 'true' : 'false'}" aria-label="Edit feature" title="Settings">
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M12 8a4 4 0 100 8 4 4 0 000-8zm8.94 4a7.06 7.06 0 00-.06-.9l1.9-1.48-1.9-3.29-2.24.95a6.94 6.94 0 00-1.55-.9l-.34-2.39h-3.78l-.34 2.39a6.94 6.94 0 00-1.55.9l-2.24-.95-1.9 3.29 1.9 1.48a7.06 7.06 0 000 1.8l-1.9 1.48 1.9 3.29 2.24-.95c.46.38.99.68 1.55.9l.34 2.39h3.78l.34-2.39c.56-.22 1.09-.52 1.55-.9l2.24.95 1.9-3.29-1.9-1.48c.04-.3.06-.6.06-.9z" fill="currentColor"/></svg>
        </button>
        ${editing ? `<button type="button" class="feature__remove" data-feature-remove="${key}" aria-label="Delete feature" title="Delete feature">${TRASH_SVG}</button>` : ''}
      </div>
    </div>`;
  let body = '';
  if (editing) {
    body = `<div class="feature__edit">
      <label class="f__label">Name</label>
      <input class="f__input" data-path="features.${i}.name" value="${esc(name)}">
      <label class="f__label">Source</label>
      <input class="f__input" data-path="features.${i}.grantedBy" value="${esc(grantedBy)}" placeholder="source of the feature">
      <label class="f__label">Notes</label>
      <textarea class="f__input feature__desc" data-path="features.${i}.notes" rows="5">${esc(notes)}</textarea>
    </div>`;
  } else if (expanded) {
    body = `<div class="feature__desc-view">${notes ? esc(notes) : '<span class="muted">No description.</span>'}</div>`;
  }
  const hidden = !!f.hidden;   // requirement 7: hidden features get dotted border; revealed via "show hidden"
  return `<section class="feature${editing ? ' is-editing' : ''}${expanded ? ' is-expanded' : ''}${hidden ? ' is-hidden' : ''}" data-feature-key="${key}">${head}${body}</section>`;
}

// blank sheet-core feature record; ref:null + snapshot:null (hybrid reference+snapshot system is a later phase)
function blankFeature() {
  return {
    ref: null, snapshot: null, grantedBy: '', level: null, name: '', source: '', appended: [],
    notes: '', eligibility: { status: 'unknown', reasons: [] }, addedWhileIneligible: false,
  };
}

// ================= ITEMS (requirement 4; sheet-core character.inventory; entries like Features & Traits) =================
function itemKey(i) { return String(i); }

function itemsList(d) {
  const items = Array.isArray(character.inventory) ? character.inventory : (Array.isArray(d.inventory) ? d.inventory : []);
  const rows = items.map((it, i) => itemEntry(it || {}, i)).join('');
  return `<div class="item-list feature-list" data-item-list>
      ${rows}
      <div class="feature-footer">
        <button type="button" class="feature-add" data-item-add aria-label="Add item" title="Add item">${PLUS_SVG}</button>
      </div>
    </div>`;
}

function itemEntry(f, i) {
  const key = itemKey(i);
  const editing = itemUi.editing.has(key);
  const expanded = editing || itemUi.expanded.has(key);
  const name = f.name || '';
  const grantedBy = f.grantedBy || '';
  const notes = f.notes || '';
  const titleText = name || '(untitled item)';
  const head = `
    <div class="feature__header">
      <button type="button" class="feature__toggle" data-item-toggle="${key}" aria-expanded="${expanded ? 'true' : 'false'}" aria-label="${expanded ? 'Collapse' : 'Expand'} item">
        <span class="feature__chevron" aria-hidden="true">${expanded ? '▾' : '▸'}</span>
        <span class="feature__titles">
          <span class="feature__title">${esc(titleText)}</span>
          ${grantedBy ? `<span class="feature__subtitle">${esc(grantedBy)}</span>` : ''}
        </span>
      </button>
      <div class="feature__actions">
        <button type="button" class="feature__settings" data-item-settings="${key}" aria-pressed="${editing ? 'true' : 'false'}" aria-label="Edit item" title="Settings">
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M12 8a4 4 0 100 8 4 4 0 000-8zm8.94 4a7.06 7.06 0 00-.06-.9l1.9-1.48-1.9-3.29-2.24.95a6.94 6.94 0 00-1.55-.9l-.34-2.39h-3.78l-.34 2.39a6.94 6.94 0 00-1.55.9l-2.24-.95-1.9 3.29 1.9 1.48a7.06 7.06 0 000 1.8l-1.9 1.48 1.9 3.29 2.24-.95c.46.38.99.68 1.55.9l.34 2.39h3.78l.34-2.39c.56-.22 1.09-.52 1.55-.9l2.24.95 1.9-3.29-1.9-1.48c.04-.3.06-.6.06-.9z" fill="currentColor"/></svg>
        </button>
        ${editing ? `<button type="button" class="feature__remove" data-item-remove="${key}" aria-label="Delete item" title="Delete item">${TRASH_SVG}</button>` : ''}
      </div>
    </div>`;
  let body = '';
  if (editing) {
    body = `<div class="feature__edit">
      <label class="f__label">Name</label>
      <input class="f__input" data-path="inventory.${i}.name" value="${esc(name)}">
      <label class="f__label">Source</label>
      <input class="f__input" data-path="inventory.${i}.grantedBy" value="${esc(grantedBy)}" placeholder="source of the item">
      <label class="f__label">Notes</label>
      <textarea class="f__input feature__desc" data-path="inventory.${i}.notes" rows="5">${esc(notes)}</textarea>
    </div>`;
  } else if (expanded) {
    body = `<div class="feature__desc-view">${notes ? esc(notes) : '<span class="muted">No description.</span>'}</div>`;
  }
  return `<section class="feature item${editing ? ' is-editing' : ''}${expanded ? ' is-expanded' : ''}" data-item-key="${key}">${head}${body}</section>`;
}

// sheet-core inventory record; preserves quantity/equipped/attuned/containerId/ref/snapshot etc. (untouched)
function blankItem() {
  return { ref: null, snapshot: null, name: '', quantity: 1, equipped: false, attuned: false, containerId: null, grantedBy: '', source: '', appended: [], notes: '' };
}
// ---- export / import (VTT-friendly; no presentation) ----
function exportJson() {
  const blob = new Blob([serialize(character)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${(character.name || 'character').replace(/\s+/g, '_')}.json`; a.click();
}
async function importJson() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    const file = inp.files && inp.files[0];
    if (!file) return; // cancelled file picker
    let txt;
    try { txt = await file.text(); } catch (e) { window.alert(`Could not read "${file.name}".`); return; }
    // sheet-core deserialize() migrates forward but never rejects parseable JSON; pre-check it's a character sheet
    let raw;
    try { raw = JSON.parse(txt); } catch (e) { window.alert(`Could not import "${file.name}": not valid JSON.`); return; }
    const looksLikeCharacter = raw && typeof raw === 'object' && !Array.isArray(raw)
      && (raw.schemaVersion != null || raw.identity != null || raw.abilities != null);
    if (!looksLikeCharacter) { window.alert(`Could not import "${file.name}": not a valid character-sheet JSON file. For a custom ancestry, use "Import custom ancestry".`); return; }
    const c = deserialize(txt);
    if (!c) { window.alert(`Could not import "${file.name}": not a valid character-sheet JSON file.`); return; }
    character = applyCharacterDefaults(c);
    hpUndoStack = [];
    capCurrentHp(character);
    character.updatedAt = new Date().toISOString();
    await persist();   // save imported character immediately
    render();
  };
  inp.click();
}

// separate "Import race" path: custom-ancestry page export -> add as a species + all abilities (Features & Traits)
async function importCustomAncestry() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    const file = inp.files && inp.files[0];
    if (!file) return; // cancelled file picker
    let raw;
    try { raw = JSON.parse(await file.text()); } catch (e) { window.alert(`Could not import "${file.name}": not valid JSON.`); return; }
    if (!isCustomAncestryJson(raw)) { window.alert(`Could not import "${file.name}": not a valid custom-ancestry JSON file.`); return; }
    const result = addEntryToCharacter(character, 'race', customAncestryToRace(raw));
    character = applyCharacterDefaults(result.character);
    capCurrentHp(character);
    character.updatedAt = new Date().toISOString();
    await persist();
    render();
  };
  inp.click();
}

init();
