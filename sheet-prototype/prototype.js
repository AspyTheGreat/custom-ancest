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
//  Page 4 (Summons): collapsible monster stat blocks for player-controlled summons
//  Page 5 (Settings): additional sheet settings (placeholder; user will list contents)
// AC default 10+Dex unless edited directly. Initiative default Dex mod unless edited directly.
// Per-skill governing-ability dropdown (default = original ability, in bold).
import {
  createCharacter, derive,
  renderEntries, renderInline, serialize, SKILLS, ABILITIES,
  abilityMod, createLocalStorageAdapter, deserialize,
} from '../sheet-core/src/index.js';

const EMBED = new URLSearchParams(location.search).get('embed') === '1';

const ABILITY_LABEL = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
const PAGE_SETTINGS_KEY='__nat1_page';
const ABILITY_NAME = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
const CLASS_DEFINITIONS = [
  { name: 'Artificer', hitDie: 'd8' },
  { name: 'Barbarian', hitDie: 'd12' },
  { name: 'Bard', hitDie: 'd8' },
  { name: 'Cleric', hitDie: 'd8' },
  { name: 'Druid', hitDie: 'd8' },
  { name: 'Fighter', hitDie: 'd10' },
  { name: 'Monk', hitDie: 'd8' },
  { name: 'Paladin', hitDie: 'd10' },
  { name: 'Ranger', hitDie: 'd10' },
  { name: 'Rogue', hitDie: 'd8' },
  { name: 'Sorcerer', hitDie: 'd6' },
  { name: 'Warlock', hitDie: 'd8' },
  { name: 'Wizard', hitDie: 'd6' },
  { name: 'Flickwrist', hitDie: 'd8' },
  { name: 'Gunslinger', hitDie: 'd8' },
  { name: 'Illrigger', hitDie: 'd10' },
  { name: 'Mesmer', hitDie: '2d4' },
  { name: 'Prodigy', hitDie: 'd8' },
  { name: 'Pugilist', hitDie: 'd8' },
];
const HIT_DIE_TYPES = ['d4', 'd6', 'd8', 'd10', 'd12', '2d4'];
const DAMAGE_TYPE_ROWS = [
  [
    { id: 'fire', name: 'Fire', symbol: '🔥' },
    { id: 'cold', name: 'Cold', symbol: '❄' },
    { id: 'lightning', name: 'Lightning', symbol: '⚡' },
    { id: 'acid', name: 'Acid', symbol: '☣' },
    { id: 'thunder', name: 'Thunder', symbol: '〰' },
  ],
  [
    { id: 'poison', name: 'Poison', symbol: '☠' },
    { id: 'radiant', name: 'Radiant', symbol: '☀' },
    { id: 'necrotic', name: 'Necrotic', symbol: '💀' },
    { id: 'psychic', name: 'Psychic', symbol: '◉' },
    { id: 'force', name: 'Force', symbol: '✦' },
  ],
  [
    { id: 'piercing', name: 'Piercing', symbol: '⟢' },
    { id: 'bludgeoning', name: 'Bludgeoning', symbol: '●' },
    { id: 'slashing', name: 'Slashing', symbol: '⚔' },
  ],
];

const PAGES = [
  { n: 1, label: 'Stats' },
  { n: 2, label: 'Background' },
  { n: 3, label: 'Spells' },
  { n: 4, label: 'Summons' },
  { n: 5, label: 'Settings' },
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
// Summons per-entry UI state (collapse / edit mode); NOT persisted. Keyed by array index; entries keep order.
const summonUi = { expanded: new Set(), editing: new Set(), tokenErrors: {} };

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
  character = saved || await buildSampleCharacter();
  // ensure proficiency containers exist on restored data
  character.proficiencies = character.proficiencies || {};
  character.proficiencies.skills = character.proficiencies.skills || [];
  character.proficiencies.saves = character.proficiencies.saves || [];
  character.proficiencies.saveExpertise = character.proficiencies.saveExpertise || [];
  character.proficiencies.tools = character.proficiencies.tools || [];
  character.proficiencies.customSkills = character.proficiencies.customSkills || [];
  character.proficiencies.skillAbilityOverrides = character.proficiencies.skillAbilityOverrides || {};
  character.hp = character.hp || {};
  character.movement = character.movement || { speed: null, climb: null, swim: null, fly: null, burrow: null };
  syncClassHitDie(character);
  ensureSummons(character);
  character.resources = Array.isArray(character.resources) ? character.resources : [];
  character.derivedOverrides = character.derivedOverrides || {};
  if (capCurrentHp(character)) await storage.save(character);
  render();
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
  syncClassHitDie(c);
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
  const baseSpeed = read('speed', derivedSpeed);
  const speed = baseSpeed + bonusSpeed;
  const halfSpeed = Math.floor(baseSpeed / 10) * 5;
  const withBonus = (value) => value > 0 ? value + bonusSpeed : value;
  return {
    speed: speed * multiplier,
    climb: withBonus(read('climb', halfSpeed)) * multiplier,
    swim: withBonus(read('swim', halfSpeed)) * multiplier,
    fly: withBonus(read('fly', 0)) * multiplier,
    burrow: withBonus(read('burrow', 0)) * multiplier,
  };
}
function classDefinition(name) {
  return CLASS_DEFINITIONS.find((entry) => entry.name === name) || null;
}
function syncClassHitDie(c) {
  c.classes = Array.isArray(c.classes) ? c.classes : [];
  c.hp = c.hp || {};
  const primaryClass = c.classes[0];
  const className = primaryClass && primaryClass.ref ? primaryClass.ref.name : '';
  const definition = classDefinition(className);
  const level = Math.min(20, Math.max(1, Number(primaryClass && primaryClass.level) || 1));
  const hitDice = Array.isArray(c.hp.hitDice) ? c.hp.hitDice : [];
  let classDie = hitDice.find((die) => die.classManaged);

  if (definition) {
    if (!classDie) {
      classDie = hitDice.find((die) => die.defaultClassSlot);
      if (classDie) {
        classDie.type = definition.hitDie;
        classDie.current = level;
        classDie.max = level;
        classDie.classManaged = true;
        delete classDie.defaultClassSlot;
      } else {
        classDie = { type: definition.hitDie, current: level, max: level, classManaged: true };
        hitDice.unshift(classDie);
      }
    } else {
      if (classDie.type !== definition.hitDie) classDie.current = level;
      classDie.type = definition.hitDie;
      classDie.max = level;
      classDie.current = Math.min(level, Math.max(0, Number(classDie.current) || 0));
    }
  } else if (classDie) {
    classDie.classManaged = false;
    classDie.defaultClassSlot = true;
    classDie.type = 'd8';
    classDie.max = Math.max(1, Number(classDie.max) || 1);
    const current = Number(classDie.current);
    classDie.current = Math.min(classDie.max, Math.max(0, Number.isFinite(current) ? current : classDie.max));
  } else if (!hitDice.length) {
    hitDice.push({ type: 'd8', current: 1, max: 1, classManaged: false, defaultClassSlot: true });
  }
  c.hp.hitDice = hitDice;
}
function dieShape(type) {
  if (type === '2d4') return '<polygon points="2,6 8,2 14,6 8,10"></polygon><polygon points="11,6 17,2 23,6 17,10"></polygon>';
  const points = {
    d4: '12,1 23,21 1,21',
    d6: '3,3 21,3 21,21 3,21',
    d8: '12,1 23,12 12,23 1,12',
    d10: '12,1 22,8 18,21 6,21 2,8',
    d12: '7,1 17,1 23,9 20,19 12,23 4,19 1,9',
  };
  return `<polygon points="${points[type] || points.d8}"></polygon>`;
}
function hitDieSymbol(type) {
  return `<span class="hit-die-symbol" aria-hidden="true"><svg viewBox="0 0 24 24">${dieShape(type)}</svg><span>${esc(type.toUpperCase())}</span></span>`;
}
function hitDiceMarkup() {
  const hitDice = character.hp.hitDice || [];
  return `<div class="hp-hit-dice">${hitDice.map((die, index) => {
    const type = HIT_DIE_TYPES.includes(die.type) ? die.type : 'd8';
    const maximum = Math.max(0, Number(die.max) || 0);
    const current = Math.min(maximum, Math.max(0, Number(die.current) || 0));
    return `<div class="hp-hit-die">
      <div class="hp-hit-die__symbol">${hitDieSymbol(type)}<button type="button" class="hit-die-roll" disabled title="Rolling hit dice is not available yet">Roll</button></div>
      <label class="hp-hit-die__count"><input type="number" min="0" max="${maximum}" data-path="hp.hitDice.${index}.current" value="${current}" aria-label="${type.toUpperCase()} hit dice available"><span class="f__label">Out of ${maximum}</span></label>
    </div>`;
  }).join('')}</div>`;
}
function hitDiceSettingsMarkup() {
  const hitDice = character.hp.hitDice || [];
  const availableTypes = HIT_DIE_TYPES.filter((type) => !hitDice.some((die) => die.type === type));
  const typeOptions = availableTypes.map((type) => `<option value="${type}">${type.toUpperCase()}</option>`).join('');
  const customDice = hitDice.map((die, index) => {
    const title = `${die.type.toUpperCase()}${die.classManaged ? ' (class hit die)' : ''}`;
    return `<div class="hit-die-setting">
      <span>${esc(title)}</span>
      ${die.classManaged
        ? `<span class="muted">Maximum: class level</span>`
        : `<label>Maximum<input type="number" min="1" data-path="hp.hitDice.${index}.max" value="${Math.max(1, Number(die.max) || 1)}" aria-label="Maximum ${esc(die.type.toUpperCase())} hit dice"></label>
          <button type="button" class="hit-die-remove" data-hit-die-remove="${index}" aria-label="Remove ${esc(die.type.toUpperCase())} hit dice">Remove</button>`}
    </div>`;
  }).join('');
  return `<div class="hit-die-settings">
    <div class="hit-die-settings__add"><label>Add hit die type<select data-hit-die-type ${availableTypes.length ? '' : 'disabled'}>${typeOptions}</select></label><button type="button" data-hit-die-add ${availableTypes.length ? '' : 'disabled'}>Add</button></div>
    ${customDice}
  </div>`;
}
function damageTypeMarkup() {
  return `<div class="damage-types" aria-label="Damage resistances, immunities, and vulnerabilities">${DAMAGE_TYPE_ROWS.map((row) => `
    <div class="damage-types__row">${row.map((type) => {
      const state = character.hp.damageTypes && character.hp.damageTypes[type.id] || 'white';
      const stateLabel = { white: 'Normal', green: 'Resistant', blue: 'Immune', red: 'Vulnerable' }[state] || 'Normal';
      const checked = state === 'white' ? 'false' : (state === 'green' ? 'mixed' : 'true');
      return `<button type="button" class="damage-type damage-type--${state}" role="checkbox" aria-checked="${checked}" data-damage-type="${type.id}" aria-label="${type.name}: ${stateLabel}" title="${type.name}: ${stateLabel} (click to change)"><span aria-hidden="true">${type.symbol}</span></button>`;
    }).join('')}</div>`).join('')}</div>`;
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
  ensureSummons(character);        // Summons: normalized per-entry monster stat blocks; unknown fields preserved
  const d = derive(character);
  const root = document.getElementById('proto-root');
  root.innerHTML = '';
  if (!EMBED) root.appendChild(toolbar());
  const sheet = el(`<div class="sheet sheet--page${page} ${EMBED ? 'sheet--embed' : ''}"></div>`);
  if (page === 1) sheet.appendChild(page1(d));
  else if (page === 2) sheet.appendChild(page2(d));
  else if (page === 3) sheet.appendChild(page3(d));
  else if (page === 4) sheet.appendChild(page4(d));
  else sheet.appendChild(page5(d));
  root.appendChild(sheet);
  bindInputs(root);
  root.querySelectorAll('[data-page]').forEach((btn) => btn.addEventListener('click', () => { page = +btn.dataset.page; render(); }));
  root.querySelectorAll('[data-action="export"]').forEach((b) => b.addEventListener('click', exportJson));
  root.querySelectorAll('[data-action="import"]').forEach((b) => b.addEventListener('click', importJson));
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
  const abilities = ABILITIES.map((a) => `
    <div class="ability">
      <div class="ability__name">${ABILITY_LABEL[a]}</div>
      <div class="ability__mod">${fmtMod(d.mods[a])}</div>
      <input class="ability__score" type="number" data-path="abilities.scores.${a}" value="${d.scores[a]}" min="1" max="30">
    </div>`).join('');
  const saveOptions = `
    <label class="save-bonus"><span class="f__label">BONUS MODIFIER TO SAVING THROWS</span>
      <input type="number" data-path="proficiencies.saveBonus" value="${esc(character.proficiencies.saveBonus ?? 0)}" step="1">
    </label>`;

  const saves = ABILITIES.map((a) => `
    <div class="save">
      ${stateCircle(proficiencyState(d.savingThrows[a].proficient, d.savingThrows[a].expertise), 'save-circle', a, `${ABILITY_NAME[a]} saving throw`)}
      <span class="save__name">${ABILITY_NAME[a]}</span>
      <span class="save__mod">${fmtMod(d.savingThrows[a].mod)}</span>
    </div>`).join('');

  const skills = SKILLS.map((s) => {
    const sk = d.skills.find((x) => x.id === s.id);
    return `
    <div class="skill">
      ${stateCircle(proficiencyState(sk.proficient, sk.expertise), 'skill-circle', s.id, s.name)}
      <span class="skill__name">${s.name}</span>
      ${abilityDropdown(sk)}
      <span class="skill__mod">${fmtMod(sk.mod)}</span>
    </div>`;
  }).join('');

  const customSkills = (d.proficiencies.customSkills || []).map((cs, i) => `
    <div class="skill custom-skill">
      ${stateCircle(proficiencyState(!!cs.proficient, !!cs.expertise), 'custom-skill-circle', i, cs.name || 'Custom skill')}
      <input class="skill__name custom-name" type="text" data-path="proficiencies.customSkills.${i}.name" value="${esc(cs.name || '')}" placeholder="custom skill">
      <select class="ability-select" data-path="proficiencies.customSkills.${i}.ability">
        ${ABILITIES.map((a) => `<option value="${a}" ${cs.ability === a ? 'selected' : ''}>${ABILITY_LABEL[a]}</option>`).join('')}
      </select>
      <span class="skill__mod">${fmtMod(customSkillMod(cs, d))}</span>
      <button type="button" class="rm" data-remove-custom="${i}" title="remove">x</button>
    </div>`).join('');
  const skillOptions = `
    <div class="skill-options">
      ${check('Jack of All Trades', !!character.proficiencies.jackOfAllTrades, 'proficiencies.jackOfAllTrades')}
      ${check('Guidance', !!character.proficiencies.guidance, 'proficiencies.guidance')}
      <label class="skill-bonus"><span class="f__label">BONUS MODIFIER TO SKILL</span>
        <input type="number" data-path="proficiencies.skillBonus" value="${esc(character.proficiencies.skillBonus ?? 0)}" step="1">
      </label>
    </div>`;

  const resources = d.resources.map((r, i) => `
    <div class="resource">
      <input class="resource__name" type="text" data-path="resources.${i}.name" value="${esc(r.name || '')}" placeholder="other resources">
      <div class="resource__io">
        <input type="number" data-path="resources.${i}.current" value="${esc(r.current ?? '')}" placeholder="cur" class="num">
        <span>/</span>
        <input type="number" data-path="resources.${i}.max" value="${esc(r.max ?? '')}" placeholder="max" class="num">
      </div>
    </div>`).join('');
  const movement = movementValues(character, d.speed);
  const movementFields = [
    ['speed', 'Speed'], ['climb', 'Climb'], ['swim', 'Swim'], ['fly', 'Fly'], ['burrow', 'Burrow'],
  ].map(([key, label]) => `
    <label class="movement-item">
      <input type="number" min="0" data-path="movement.${key}" value="${esc(movement[key])}" aria-label="${label}">
      <span class="f__label">${label}</span>
    </label>`).join('');
  const movementBonus = character.movement.bonusSpeed ?? 0;
  const primaryClass = character.classes[0] || {};
  const selectedClassName = primaryClass.ref && primaryClass.ref.name || '';
  const classOptions = CLASS_DEFINITIONS.map((entry) => `<option value="${esc(entry.name)}" ${selectedClassName === entry.name ? 'selected' : ''}>${esc(entry.name)}</option>`).join('');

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
        <label class="f class-choice"><span class="f__label">CLASS</span><select class="f__input" data-path="classes.0.ref.name"><option value="">Select class</option>${classOptions}</select></label>
        <label class="f level-choice"><span class="f__label">LEVEL</span><input class="f__input" type="number" min="1" max="20" data-path="classes.0.level" value="${esc(primaryClass.level ?? 1)}"></label>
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
            ${hitDiceSettingsMarkup()}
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
          <div class="hp__subsection-title">HIT DICE</div>
          ${hitDiceMarkup()}
          <div class="hp__subsection-title">RESISTANCES, IMMUNITIES & VULNERABILITIES</div>
          ${damageTypeMarkup()}
          <section class="hp__death-saves">
            <div class="hp__subsection-title">DEATH SAVES</div>
            <div class="hp__row hp__row--death">${deathSavesCircles(SUN_SVG,'successSlots', d.deathSaves.successSlots || normSlots(null, d.deathSaves.successes), 'Success')}${deathSavesCircles(SKULL_SVG,'failureSlots', d.deathSaves.failureSlots || normSlots(null, d.deathSaves.failures), 'Failure')}</div>
          </section>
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
        <div class="resources2x3">${resources}</div>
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
      <div class="box"><div class="section-title">SPELLS KNOWN / PREPARED</div><ul class="spells">${s.known.length ? s.known.map((k) => `<li>${esc(k.name || k)}</li>`).join('') : '<li class="muted">No spells added.</li>'}</ul></div>
    </div>
  </div>`);
}

// ================= PAGE 4 (Summons: controllable monster stat blocks) =================
const SUMMON_GEAR_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M12 8a4 4 0 100 8 4 4 0 000-8zm8.94 4a7.06 7.06 0 00-.06-.9l1.9-1.48-1.9-3.29-2.24.95a6.94 6.94 0 00-1.55-.9l-.34-2.39h-3.78l-.34 2.39a6.94 6.94 0 00-1.55.9l-2.24-.95-1.9 3.29 1.9 1.48a7.06 7.06 0 000 1.8l-1.9 1.48 1.9 3.29 2.24-.95c.46.38.99.68 1.55.9l.34 2.39h3.78l.34-2.39c.56-.22 1.09-.52 1.55-.9l2.24.95 1.9-3.29-1.9-1.48c.04-.3.06-.6.06-.9z" fill="currentColor"/></svg>';

function summonKey(i) { return String(i); }

function summonText(value) { return value == null ? '' : String(value); }

function blankSummon() {
  const abilities = {};
  const savingThrows = {};
  for (const a of ABILITIES) { abilities[a] = 10; savingThrows[a] = false; }
  return {
    name: '',
    tokenImage: '',
    abilities,
    savingThrows,
    additionalData: { left: '', right: '' },
    actions: '',
    bonusActions: '',
    reactions: '',
  };
}

function normalizeSummon(rawSummon) {
  const raw = rawSummon && typeof rawSummon === 'object' ? rawSummon : {};
  const rawAbilities = raw.abilities && typeof raw.abilities === 'object' ? raw.abilities : {};
  const rawSavingThrows = raw.savingThrows && typeof raw.savingThrows === 'object' ? raw.savingThrows : {};
  const rawAdditionalData = raw.additionalData && typeof raw.additionalData === 'object' ? raw.additionalData : {};
  const abilities = {};
  const savingThrows = {};
  for (const a of ABILITIES) {
    abilities[a] = rawAbilities[a] === undefined ? 10 : rawAbilities[a];
    savingThrows[a] = !!rawSavingThrows[a];
  }
  return {
    ...raw,
    name: summonText(raw.name),
    tokenImage: summonText(raw.tokenImage),
    abilities,
    savingThrows,
    additionalData: {
      left: summonText(rawAdditionalData.left),
      right: summonText(rawAdditionalData.right),
    },
    actions: summonText(raw.actions),
    bonusActions: summonText(raw.bonusActions),
    reactions: summonText(raw.reactions),
  };
}

function ensureSummons(c) {
  const raw = Array.isArray(c.summons) ? c.summons : [];
  c.summons = raw.map((s) => normalizeSummon(s));
  return c.summons;
}

function summonModifier(value) {
  if (value === '' || value == null) return 0;
  const n = Number(value);
  return Number.isFinite(n) ? abilityMod(n) : 0;
}

function summonAbilities(s, i, editing) {
  return ABILITIES.map((a) => {
    const score = s.abilities[a] ?? '';
    const saved = !!s.savingThrows[a];
    return `<div class="ability summon__ability">
      <div class="ability__name">${ABILITY_LABEL[a]}</div>
      <div class="ability__mod">${fmtMod(summonModifier(score))}</div>
      <input class="ability__score" type="number" data-path="summons.${i}.abilities.${a}" value="${esc(score)}" aria-label="${ABILITY_NAME[a]} score" ${editing ? '' : 'readonly'}>
      <button type="button" class="prof-circle prof-${saved ? 'green' : 'white'} summon__save" data-summon-save="${i}.${a}"
        role="checkbox" aria-checked="${saved ? 'true' : 'false'}"
        aria-label="${ABILITY_NAME[a]} saving throw proficiency" title="${ABILITY_NAME[a]} saving throw proficiency"></button>
    </div>`;
  }).join('');
}

function summonAdditionalDataColumn(side, value, i, editing) {
  const field = `summons.${i}.additionalData.${side}`;
  return `<div class="summon__data-col summon__data-${side}">
    ${editing
      ? `<textarea class="f__input summon__data-input" data-path="${field}" rows="5" placeholder="Additional data">${esc(value)}</textarea>`
      : `<div class="summon__data-view">${value ? esc(value) : '<span class="muted">No data.</span>'}</div>`}
  </div>`;
}

function summonSubsection(title, field, value, i, editing) {
  const path = `summons.${i}.${field}`;
  return `<section class="summon__subsection summon__subsection--${field}">
    <h4 class="summon__subsection-title">${title}</h4>
    ${editing
      ? `<textarea class="f__input summon__action-input" data-path="${path}" rows="4" placeholder="${title}">${esc(value)}</textarea>`
      : `<div class="summon__subsection-body">${value ? esc(value) : `<span class="muted">No ${title.toLowerCase()}.</span>`}</div>`}
  </section>`;
}

function summonEntry(s, i) {
  const key = summonKey(i);
  const editing = summonUi.editing.has(key);
  const expanded = editing || summonUi.expanded.has(key); // start collapsed; editing forces open
  const name = s.name || '';
  const titleText = name || '(untitled summon)';
  const tokenImage = s.tokenImage || '';
  const tokenError = summonUi.tokenErrors[key] || '';
  const expandedClass = expanded ? ' is-expanded' : '';
  const editingClass = editing ? ' is-editing' : '';
  if (!expanded) {
    return `<section class="feature summon${expandedClass}${editingClass}" data-summon-key="${key}">
      <div class="feature__header summon__header">
        <button type="button" class="feature__toggle summon__toggle" data-summon-toggle="${key}" aria-expanded="false" aria-label="Expand summon">
          <span class="feature__chevron" aria-hidden="true">▸</span>
          <span class="feature__titles"><span class="feature__title">${esc(titleText)}</span></span>
        </button>
      </div>
    </section>`;
  }
  return `<section class="feature summon${expandedClass}${editingClass}" data-summon-key="${key}">
    <div class="summon__grid">
      <section class="summon__token-section" aria-label="Token image">
        <div class="summon__token-frame">
          ${tokenImage
            ? `<img class="summon__token-img" src="${esc(tokenImage)}" alt="Token for ${esc(titleText)}">`
            : `<div class="summon__token-placeholder" aria-hidden="true">No token</div>`}
        </div>
        <label class="summon__token-upload">
          <span>Upload token</span>
          <input type="file" accept="image/*" data-summon-token="${key}" aria-label="Upload token image">
        </label>
        ${tokenError ? `<div class="summon__token-error" role="alert">${esc(tokenError)}</div>` : ''}
      </section>

      <section class="summon__title-section" aria-label="Title">
        <button type="button" class="summon__collapse" data-summon-toggle="${key}" aria-expanded="true" aria-label="Collapse summon">
          <span class="feature__chevron" aria-hidden="true">▾</span>
        </button>
        <button type="button" class="feature__settings summon__edit" data-summon-settings="${key}" aria-pressed="${editing ? 'true' : 'false'}" aria-label="Edit summon" title="Edit summon">
          ${SUMMON_GEAR_SVG}
        </button>
        <div class="feature__titles summon__titles">
          ${editing
            ? `<input class="f__input summon__name-input" data-path="summons.${i}.name" value="${esc(name)}" placeholder="Summon name" aria-label="Summon name">`
            : `<span class="feature__title">${esc(titleText)}</span>`}
        </div>
      </section>

      <section class="summon__abilities-section abilities-thin summon__abilities" aria-label="Ability scores, modifiers, and saving throw proficiency">
        ${summonAbilities(s, i, editing)}
      </section>

      <section class="summon__additional-data">
        ${summonAdditionalDataColumn('left', s.additionalData.left, i, editing)}
        ${summonAdditionalDataColumn('right', s.additionalData.right, i, editing)}
      </section>

      <section class="summon__actions">
        ${summonSubsection('Actions', 'actions', s.actions, i, editing)}
        ${summonSubsection('Bonus Actions', 'bonusActions', s.bonusActions, i, editing)}
        ${summonSubsection('Reactions', 'reactions', s.reactions, i, editing)}
      </section>
    </div>
  </section>`;
}

function summonsList() {
  const list = ensureSummons(character);
  const rows = list.map((s, i) => summonEntry(s || blankSummon(), i)).join('');
  return `<div class="feature-list summon-list" data-summon-list>
      ${rows}
      <div class="feature-footer summon-footer">
        <button type="button" class="feature-add" data-summon-add aria-label="Add summon" title="Add summon">${PLUS_SVG}</button>
      </div>
    </div>`;
}

function page4(d) {
  return el(`
  <div class="page4 summons-page">
    ${pageNav(4)}
    ${summonsList()}
  </div>`);
}

// ================= PAGE 5 (Settings, user will list contents) =================
function page5(d) {
  return el(`
  <div class="page5">
    <div class="section-title">ADDITIONAL SHEET SETTINGS</div>
    ${pageNav(5)}
    <div class="settings-actions">
      <button type="button" data-action="export">Export JSON</button>
      <button type="button" data-action="import">Import JSON</button>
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
        if (movementField[1] === 'speed' || val > 0) val -= Number(character.movement.bonusSpeed) || 0;
      }
      setPath(character, path, val);
      if (path === 'classes.0.ref.name' || path === 'classes.0.level') {
        character.classes[0] = character.classes[0] || {};
        character.classes[0].ref = character.classes[0].ref || { type: 'class', name: '', source: 'N1HB', mode: 'reference', appended: [] };
        character.classes[0].ref.name = character.classes[0].ref.name || '';
        character.classes[0].level = Math.min(20, Math.max(1, Number(character.classes[0].level) || 1));
        syncClassHitDie(character);
      }
      const hitDieField = path.match(/^hp\.hitDice\.(\d+)\.(current|max)$/);
      if (hitDieField) {
        const die = character.hp.hitDice[Number(hitDieField[1])];
        if (die) {
          die.max = die.classManaged ? Number(character.classes[0].level) || 1 : Math.max(1, Number(die.max) || 1);
          die.current = Math.min(die.max, Math.max(0, Number(die.current) || 0));
        }
      }
      if (path.startsWith('hp.damageTypes.')) {
        const type = path.slice('hp.damageTypes.'.length);
        character.hp.damageTypes = character.hp.damageTypes || {};
        character.hp.damageTypes[type] = val;
      }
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

  // Summons: collapsible monster stat blocks; per-entry edit; saving throws; token upload.
  root.querySelectorAll('[data-summon-toggle]').forEach((btn) => btn.addEventListener('click', () => { toggleSet(summonUi.expanded, btn.dataset.summonToggle); render(); }));
  root.querySelectorAll('[data-summon-settings]').forEach((btn) => btn.addEventListener('click', () => { toggleSet(summonUi.editing, btn.dataset.summonSettings); render(); }));
  const addSummonBtn = root.querySelector('[data-summon-add]');
  if (addSummonBtn) addSummonBtn.addEventListener('click', () => {
    const list = ensureSummons(character);
    const idx = list.length;
    list.push(blankSummon());
    summonUi.expanded.add(summonKey(idx));   // new blank entry opens expanded...
    summonUi.editing.add(summonKey(idx));    // ...and in edit mode for editing
    character.updatedAt = new Date().toISOString();
    persist(); render();
  });
  root.querySelectorAll('[data-summon-save]').forEach((btn) => btn.addEventListener('click', () => {
    const [indexRaw, ability] = String(btn.dataset.summonSave || '').split('.');
    const i = Number(indexRaw);
    const list = ensureSummons(character);
    const summon = list[i];
    if (!summon || !ABILITIES.includes(ability)) return;
    summon.savingThrows[ability] = !summon.savingThrows[ability];
    character.updatedAt = new Date().toISOString(); persist(); render();
  }));
  root.querySelectorAll('[data-summon-token]').forEach((input) => input.addEventListener('change', async () => {
    const key = input.dataset.summonToken;
    const i = Number(key);
    const list = ensureSummons(character);
    const summon = list[i];
    if (!summon) return;
    const file = input.files && input.files[0];
    if (!file) return;
    const isImage = file.type ? file.type.startsWith('image/') : /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(file.name || '');
    if (!isImage) { summonUi.tokenErrors[key] = 'Choose an image file.'; render(); return; }
    try {
      summon.tokenImage = await readFileAsDataUrl(file);
      delete summonUi.tokenErrors[key];
      character.updatedAt = new Date().toISOString();
      await persist(); render();
    } catch (err) {
      summonUi.tokenErrors[key] = 'Could not read that image.'; render();
    }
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
  // requirement 3: delete a feature (when settings toggled on); requirement: warn before deleting
  root.querySelectorAll('[data-feature-remove]').forEach((btn) => btn.addEventListener('click', () => {
    const i = +btn.dataset.featureRemove;
    const list = Array.isArray(character.features) ? character.features : [];
    if (i < 0 || i >= list.length) return;
    const name = (list[i] && list[i].name) || '(untitled feature)';
    confirmDelete('Warning', `Delete feature "${name}"? This cannot be undone.`, () => {
      // re-resolve index in case list changed while dialog open
      if (i < 0 || i >= list.length) return;
      list.splice(i, 1);
      // re-index collapse/edit/hidden UI state (no stable ids; entries keep order otherwise)
      reindexSet(featureUi.expanded, i); reindexSet(featureUi.editing, i);
      character.updatedAt = new Date().toISOString();
      persist(); render();
    });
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
  // requirement 4: delete an item; requirement: warn before deleting
  root.querySelectorAll('[data-item-remove]').forEach((btn) => btn.addEventListener('click', () => {
    const i = +btn.dataset.itemRemove;
    const list = Array.isArray(character.inventory) ? character.inventory : [];
    if (i < 0 || i >= list.length) return;
    const name = (list[i] && list[i].name) || '(untitled item)';
    confirmDelete('Warning', `Delete item "${name}"? This cannot be undone.`, () => {
      if (i < 0 || i >= list.length) return;
      list.splice(i, 1); reindexSet(itemUi.expanded, i); reindexSet(itemUi.editing, i); character.updatedAt = new Date().toISOString(); persist(); render();
    });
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

  root.querySelectorAll('[data-damage-type]').forEach((btn) => btn.addEventListener('click', () => {
    const type = btn.dataset.damageType;
    const states = ['white', 'green', 'blue', 'red'];
    const current = character.hp.damageTypes && character.hp.damageTypes[type] || 'white';
    const index = states.indexOf(current);
    character.hp.damageTypes = character.hp.damageTypes || {};
    character.hp.damageTypes[type] = states[(index + 1) % states.length];
    character.updatedAt = new Date().toISOString();
    persist(); render();
  }));

  // ---- Hit Points adjustment: amount box + Heal / Harm / Resist / Undo ----
  const hpAmountInput = root.querySelector('[data-hp-amount]');
  if (hpAmountInput) hpAmountInput.addEventListener('input', () => { hpAdjustAmount = hpAmountInput.value; });
  const hpSettings = root.querySelector('[data-health-settings]');
  if (hpSettings) hpSettings.addEventListener('click', () => { healthSettingsOpen = !healthSettingsOpen; render(); });
  const hitDieAdd = root.querySelector('[data-hit-die-add]');
  if (hitDieAdd && !hitDieAdd.disabled) hitDieAdd.addEventListener('click', () => {
    const select = root.querySelector('[data-hit-die-type]');
    const type = select ? select.value : '';
    if (!HIT_DIE_TYPES.includes(type) || character.hp.hitDice.some((die) => die.type === type)) return;
    character.hp.hitDice.push({ type, current: 1, max: 1, classManaged: false });
    character.updatedAt = new Date().toISOString();
    persist(); render();
  });
  root.querySelectorAll('[data-hit-die-remove]').forEach((btn) => btn.addEventListener('click', () => {
    const index = Number(btn.dataset.hitDieRemove);
    const die = character.hp.hitDice[index];
    if (!die || die.classManaged) return;
    character.hp.hitDice.splice(index, 1);
    character.updatedAt = new Date().toISOString();
    persist(); render();
  }));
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

  // rest buttons (functionality added later; emit event for host)
  root.querySelectorAll('[data-rest]').forEach((btn) => btn.addEventListener('click', () => {
    const type = btn.dataset.rest; // 'short' | 'long'
    window.dispatchEvent(new CustomEvent('nat1:rest', { detail: { type, character } }));
    // no-op for now; do not change data silently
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

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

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

// ---- delete confirmation: present a warning before removing anything ----
// In-page dialog (no native window.confirm; works in embedded/sandboxed contexts).
function confirmDelete(title, message, onConfirm) {
  const overlay = el(`
    <div class="confirm-overlay">
      <div class="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-msg">
        <div class="confirm__title" id="confirm-title"><span class="confirm__warn" aria-hidden="true">&#9888;</span>${esc(title || 'Warning')}</div>
        <div class="confirm__msg" id="confirm-msg">${esc(message)}</div>
        <div class="confirm__actions">
          <button type="button" class="confirm__cancel" data-confirm-cancel>Cancel</button>
          <button type="button" class="confirm__ok" data-confirm-ok>Delete</button>
        </div>
      </div>
    </div>`);
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  overlay.querySelector('[data-confirm-cancel]').addEventListener('click', close);
  overlay.querySelector('[data-confirm-ok]').addEventListener('click', () => { close(); onConfirm(); });
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  overlay.querySelector('[data-confirm-cancel]').focus();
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
    del = `<button type="button" class="insp-remove" data-insp-remove="${i}" aria-label="Remove inspiration type" title="Remove">${X_SVG}</button>`;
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
      <button type="button" class="feature__settings" data-feature-settings="${key}" aria-pressed="${editing ? 'true' : 'false'}" aria-label="Edit feature" title="Settings">
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M12 8a4 4 0 100 8 4 4 0 000-8zm8.94 4a7.06 7.06 0 00-.06-.9l1.9-1.48-1.9-3.29-2.24.95a6.94 6.94 0 00-1.55-.9l-.34-2.39h-3.78l-.34 2.39a6.94 6.94 0 00-1.55.9l-2.24-.95-1.9 3.29 1.9 1.48a7.06 7.06 0 000 1.8l-1.9 1.48 1.9 3.29 2.24-.95c.46.38.99.68 1.55.9l.34 2.39h3.78l.34-2.39c.56-.22 1.09-.52 1.55-.9l2.24.95 1.9-3.29-1.9-1.48c.04-.3.06-.6.06-.9z" fill="currentColor"/></svg>
      </button>
      ${editing ? `<button type="button" class="feature__remove" data-feature-remove="${key}" aria-label="Delete feature" title="Delete feature">${X_SVG}</button>` : ''}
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
      <button type="button" class="feature__settings" data-item-settings="${key}" aria-pressed="${editing ? 'true' : 'false'}" aria-label="Edit item" title="Settings">
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M12 8a4 4 0 100 8 4 4 0 000-8zm8.94 4a7.06 7.06 0 00-.06-.9l1.9-1.48-1.9-3.29-2.24.95a6.94 6.94 0 00-1.55-.9l-.34-2.39h-3.78l-.34 2.39a6.94 6.94 0 00-1.55.9l-2.24-.95-1.9 3.29 1.9 1.48a7.06 7.06 0 000 1.8l-1.9 1.48 1.9 3.29 2.24-.95c.46.38.99.68 1.55.9l.34 2.39h3.78l.34-2.39c.56-.22 1.09-.52 1.55-.9l2.24.95 1.9-3.29-1.9-1.48c.04-.3.06-.6.06-.9z" fill="currentColor"/></svg>
      </button>
      ${editing ? `<button type="button" class="feature__remove" data-item-remove="${key}" aria-label="Delete item" title="Delete item">${X_SVG}</button>` : ''}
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
  inp.onchange = async () => { const txt = await inp.files[0].text(); const c = deserialize(txt); if (c) { character = c; hpUndoStack = []; render(); } };
  inp.click();
}

init();
