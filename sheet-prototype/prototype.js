// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Prototype shell. NOT the product. sheet-core = data; this file = presentation.
// Layout per requirements:
//  Page 1 (Stats): 3 equal vertical columns.
//   Col1 (two pieces, break ~2/3 down):
//     piece1: ability scores+mods thin column + right column [inspiration, proficiency bonus, saving throws, skills, passive perception, senses]
//     piece2: tool proficiencies & custom skill, other proficiencies & languages
//   Col2: AC/initiative/speed row, Hit Points, attacks, equipment
//   Col3: Short/Long rest buttons, 6 other-resource boxes (2x3, editable), tall features & traits
//  Page 2 (Background): appearance/backstory + personality traits/ideals/bonds/flaws (moved here)
//  Page 3 (Spells): unchanged / separate later
//  Page 4 (Settings): roll options, global modifiers, class settings, and sheet actions.
// AC default 10+Dex unless edited directly. Initiative default Dex mod unless edited directly.
// Per-skill governing-ability dropdown (default = original ability, in bold).
import {
  createCharacter, derive,
  renderEntries, renderInline, serialize, SKILLS, SENSES, defaultSenses, ABILITIES,
  createLocalStorageAdapter, createLocalVaultAdapter, deserialize,
  addEntryToCharacter, hasMartialWeaponProficiency, customAncestryToRace, featureNotes, createFetchProvider, SHEET_SETTINGS_DEFAULT, migrate, projectInitiative,
  normalizeSlotProgression, extractClassSlotProgression,
  GLOBAL_MODIFIER_KEYS, normalizeGlobalModifierList,
  numericModifierTotal, diceModifierExpressions, allModifierExpressions, appendFormulaExpression,
} from '../sheet-core/src/index.js';
import { initCompendiumDrop } from './compendium-dnd.js';
import { createCreatorCloud } from './creator-cloud.js';
import { createLiveSheet } from './live.js';
import { createSheetSharing } from './sharing.js';

const sheetParams = new URLSearchParams(location.search);
const LIVE = sheetParams.get('live') === '1';
const EMBED = LIVE || sheetParams.get('embed') === '1' || sheetParams.get('embedded') === '1';
if (!LIVE) {
  try {
    await import('../VTT/supabase-config.js');
    await import('../Shared/account-discord.js');
    await import('../Shared/account.js');
    await import('../Shared/account-ui.js');
  } catch (error) {
    console.error('Could not initialize character creator accounts.', error);
  }
}
const localVault = LIVE ? null : createLocalVaultAdapter();
const account = window.Nat1Account;
const documentFields = window.Nat1CharacterDocument;
const root = document.getElementById('proto-root');
let live;
const pendingVttRolls = new Map();
const pendingVttMessages = new Map();
const LIVE_CHARACTER_ID = `${sheetParams.get('campaign') || ''}/${sheetParams.get('character') || ''}`;

if (LIVE) {
  window.addEventListener('message', event => {
    const message = event.data;
    if (event.origin !== location.origin || event.source !== window.parent ||
        message?.namespace !== 'nat1-character-sheet' || message.version !== 1 ||
        message.characterId !== LIVE_CHARACTER_ID || typeof message.data?.requestId !== 'string') return;
    if (message.type === 'chat-message-result') {
      const pendingMessage = pendingVttMessages.get(message.data.requestId);
      if (!pendingMessage) return;
      clearTimeout(pendingMessage.timer);
      pendingVttMessages.delete(message.data.requestId);
      pendingMessage.resolve({
        error: typeof message.data.error === 'string' ? message.data.error.slice(0, 250) : null,
      });
      return;
    }
    if (message.type !== 'roll-result') return;
    const pending = pendingVttRolls.get(message.data.requestId);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingVttRolls.delete(message.data.requestId);
    pending.resolve({
      total: typeof message.data.total === 'number' && Number.isFinite(message.data.total)
        ? message.data.total
        : null,
      naturalD20: typeof message.data.naturalD20 === 'number' && Number.isFinite(message.data.naturalD20)
        ? message.data.naturalD20
        : null,
      error: typeof message.data.error === 'string' ? message.data.error.slice(0, 250) : null,
    });
  });
}

const ABILITY_LABEL = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
const PAGE_SETTINGS_KEY='__nat1_page';
const ABILITY_NAME = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };

const PAGES = [
  { n: 1, label: 'Stats' },
  { n: 2, label: 'Bio' },
  { n: 3, label: 'Spells' },
  { n: 4, label: 'Settings' },
];

let character = null;
let page = 1;
let backstoryPageIndex = 0;
let campaignNotesPageIndex = 0;
let healthSettingsOpen = false;
let compendiumProvider = null;
let classHitDice = new Map();
let classHitDiceErrors = new Map();
let compendiumClasses = [];
const storage = LIVE ? null : createLocalStorageAdapter(null, 'nat1.sheet-core.prototype');
let vaultUser;
let vaultBusy = false;
// Automatic Supabase persistence of every named, campaign-linked creator sheet.
// The manual vault controls also use the creator rows in character_sheets.
const CREATOR_SAVE_DELAY = 1200;
const CAMPAIGN_LIMIT = 160;
let guestSaveTimer;
const fieldStates = new WeakMap();
// Features & Traits per-entry UI state (collapse / edit mode); NOT persisted.
// Keyed by array index (no reorder/delete in this phase); entries stay in order.
const featureUi = { expanded: new Set(), editing: new Set(), showHidden: false };   // showHidden: reveal hidden features
// requirement 4: Items list (sheet-core inventory) mirrors Features & Traits entries
const itemUi = { expanded: new Set(), editing: new Set() };
const attackUi = { editing: new Set() };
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

function focusedField() {
  const input = document.activeElement;
  const state = fieldStates.get(input);
  if (!state || !root.contains(input) || input.type === 'checkbox') return null;
  return { path: input.dataset.path, value: input.value, before: state.before,
    dirty: input.value !== state.value, start: input.selectionStart, end: input.selectionEnd };
}

function restoreField(previous) {
  if (!previous) return;
  const input = root.querySelector(`[data-path="${CSS.escape(previous.path)}"]`);
  if (!input || input.disabled) return;
  if (previous.dirty) {
    input.value = previous.value;
    fieldStates.get(input).before = previous.before;
  }
  input.focus({ preventScroll: true });
  if (previous.start != null && previous.end != null) input.setSelectionRange(previous.start, previous.end);
}

function creatorSnapshot() {
  return deserialize(serialize(character));
}

function comparableCreatorDocument(value) {
  const normalized = migrate(value);
  const { updatedAt, combat, ...rest } = normalized;
  const { initiativeModifier, ...otherCombat } = combat ?? {};
  return documentFields.canonical({ ...rest, ...(Object.keys(otherCombat).length && { combat: otherCombat }) });
}

const creatorCloud = account?.configured && !LIVE ? createCreatorCloud({
  account,
  snapshot: creatorSnapshot,
  prepare(document) {
    document.campaign = campaignName();
    if (!document.name.trim() || !document.campaign) throw new Error('Enter a character name and campaign before saving.');
    // The room RPC requires a valid projection. Creator-only sheets can use wider homebrew modifiers.
    return projectInitiative(document, { required: false });
  },
  equivalent: (left, right) => comparableCreatorDocument(left) === comparableCreatorDocument(right),
  hydrate(document) {
    character = applyCharacterDefaults(migrate(structuredClone(document)));
    campaignInput.value = character.campaign;
    render();
    void storage.save(character);
    void loadClassHitDice().then(render);
  },
  editing: () => Boolean(focusedField()?.dirty),
  report(state, message, hasSaved) {
    setCreatorSaveStatus(message, state === 'error' || state === 'conflict');
    creatorRetry.hidden = state !== 'error' && state !== 'conflict';
    creatorRetry.textContent = state === 'conflict' ? 'Save my version' : 'Retry save';
    creatorDiscard.hidden = !hasSaved || (state !== 'error' && state !== 'conflict');
  },
}) : null;

const sharing = creatorCloud && !EMBED ? createSheetSharing(account, async (owner, id) => {
  if (character?.id === id) {
    const saved = await saveCurrentToVault(owner);
    if (!saved) throw new Error('Resolve the character save in the creator before sharing.');
  }
}) : null;

function bindCreatorDocument(owner = vaultUser?.id, options) {
  if (!character) return;
  creatorCloud?.bind(owner, character.id, options);
}

function updateVaultMode() {
  const status = document.getElementById('creator-vault-status');
  if (!status) return;
  status.textContent = vaultUser === undefined
    ? 'Checking account storage…'
    : vaultUser && !vaultUser.is_anonymous
      ? 'Vault is linked to your signed-in account. Sheet edits save to Supabase.'
      : vaultUser
        ? 'Using a guest account. Sheets save to Supabase under this guest ID; link Discord to use them on other devices.'
        : account?.configured
          ? 'Continue as a guest or sign in to save sheets to Supabase.'
          : 'Supabase is not configured. The vault is cached in this browser.';
}

function configureVaultAccount() {
  if (!account?.configured) {
    vaultUser = null;
    updateVaultMode();
    return;
  }
  account.watch((user) => {
    vaultUser = user;
    sharing?.accountChanged(user?.id);
    bindCreatorDocument(user?.id);
    updateVaultMode();
    const dialog = document.getElementById('sheet-vault-dialog');
    if (dialog.open) refreshVault().catch(showVaultError);
  });
  account.current().then((user) => {
    if (vaultUser === undefined) vaultUser = user;
    bindCreatorDocument();
    updateVaultMode();
  }).catch((error) => {
    vaultUser = undefined;
    document.getElementById('creator-vault-status').textContent =
      `Could not check account storage: ${error.message || 'try again.'}`;
  });
}

async function currentVaultUser(expectedId) {
  if (!account?.configured) {
    vaultUser = null;
    updateVaultMode();
    return null;
  }
  vaultUser = (await account.session(expectedId)).user;
  updateVaultMode();
  return vaultUser;
}

function showVaultError(error) {
  const message = error?.message || 'Could not access the character vault.';
  document.getElementById('creator-vault-status').textContent = message;
  const status = document.getElementById('sheet-vault-dialog-status');
  if (status) status.textContent = message;
}

function setVaultBusy(busy) {
  vaultBusy = busy;
  document.getElementById('creator-save-vault').disabled = busy || !character;
  document.getElementById('creator-share-sheet').disabled = busy || !character;
  document.getElementById('creator-open-vault').disabled = busy;
  document.getElementById('sheet-vault-close').disabled = busy;
  document.querySelectorAll('#sheet-vault-list button').forEach((button) => { button.disabled = busy; });
}

async function withVaultBusy(action) {
  if (vaultBusy) return;
  setVaultBusy(true);
  try {
    await action();
  } catch (error) {
    showVaultError(error);
  } finally {
    setVaultBusy(false);
  }
}

function normalizedRemoteEntry(entry) {
  const character = entry && typeof entry.character === 'object'
    ? deserialize(JSON.stringify(entry.character))
    : null;
  if (!character || character.id !== entry.id || typeof entry.name !== 'string') {
    throw new Error('The account vault contains an invalid character sheet.');
  }
  return { ...entry, character };
}

function renderVaultEntries(entries, user) {
  const list = document.getElementById('sheet-vault-list');
  list.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement('p');
    empty.className = 'sheet-vault-empty';
    empty.textContent = 'No saved character sheets yet.';
    list.append(empty);
    return;
  }

  for (const entry of entries) {
    const row = document.createElement('article');
    row.className = 'sheet-vault-entry';
    const details = document.createElement('div');
    details.className = 'sheet-vault-entry__details';
    const name = document.createElement('strong');
    name.textContent = entry.name;
    const metadata = document.createElement('span');
    const campaign = entry.campaignName ? `Campaign: ${entry.campaignName}` : 'No campaign';
    const updated = entry.updatedAt ? ` · Updated ${new Date(entry.updatedAt).toLocaleString()}` : '';
    metadata.textContent = campaign + updated;
    details.append(name, metadata);

    const load = document.createElement('button');
    load.type = 'button';
    load.textContent = 'Load';
    load.addEventListener('click', () => withVaultBusy(async () => {
      character = applyCharacterDefaults(entry.character);
      character.campaign = entry.campaignName || character.campaign || '';
      const campaignInput = document.getElementById('creator-campaign');
      if (campaignInput) campaignInput.value = character.campaign;
      capCurrentHp(character);
      hpUndoStack = [];
      hpAdjustAmount = '';
      page = 1;
      await loadClassHitDice();
      render();
      await storage.save(character);
      bindCreatorDocument(user?.id, { preferRemote: true, replace: true });
      document.getElementById('sheet-vault-dialog').close();
      document.getElementById('creator-vault-status').textContent = `Loaded "${entry.name}".`;
    }));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Delete';
    remove.setAttribute('aria-label', `Delete ${entry.name}`);
    remove.addEventListener('click', () => {
      if (!window.confirm(`Delete "${entry.name}" from your character vault?`)) return;
      withVaultBusy(async () => {
        if (user) await account.sheetVaultDelete(user.id, entry.id);
        else await localVault.remove(entry.id);
        await refreshVault();
        document.getElementById('creator-vault-status').textContent = `Deleted "${entry.name}".`;
      });
    });
    row.append(details, load);
    if (user && sharing) {
      const share = document.createElement('button');
      share.type = 'button';
      share.textContent = 'Sharing';
      share.setAttribute('aria-label', `Sharing for ${entry.name}`);
      share.addEventListener('click', () => withVaultBusy(() => sharing.open(user.id, entry.id, entry.name)));
      row.append(share);
    }
    row.append(remove);
    list.append(row);
  }
}

async function refreshVault() {
  const dialogStatus = document.getElementById('sheet-vault-dialog-status');
  const list = document.getElementById('sheet-vault-list');
  dialogStatus.textContent = 'Loading saved sheets…';
  list.replaceChildren();
  const user = account?.configured ? await currentVaultUser() : null;
  const entries = account?.configured
    ? (await account.sheetVaultList(user.id)).map(normalizedRemoteEntry)
    : await localVault.list();
  renderVaultEntries(entries, user);
  dialogStatus.textContent = user
    ? 'These sheets are saved to your account.'
    : 'These sheets are saved only in this browser.';
}

async function saveCurrentToVault(expectedOwner) {
  if (!character) throw new Error('The character sheet is still loading.');
  const name = character.name.trim();
  if (!name) {
    document.querySelector('[data-path="name"]')?.focus();
    throw new Error('Enter a character name before saving this sheet.');
  }
  const campaign = campaignName();
  if (!campaign) {
    document.getElementById('creator-campaign')?.focus();
    throw new Error('Enter a campaign name before saving this character sheet.');
  }
  character.campaign = campaign;
  await storage.save(character);
  if (account?.configured) {
    clearTimeout(guestSaveTimer);
    const user = await currentVaultUser(expectedOwner);
    bindCreatorDocument(user.id);
    if (!await creatorCloud.save()) return false;
    document.getElementById('creator-vault-status').textContent = `Saved "${name}" to your account vault.`;
  } else {
    await localVault.save(character, name);
    document.getElementById('creator-vault-status').textContent = `Saved "${name}" in this browser because Supabase is not configured.`;
  }
  return true;
}

function campaignName() {
  const value = typeof character?.campaign === 'string' ? character.campaign : '';
  return value.trim().slice(0, CAMPAIGN_LIMIT);
}

function setCreatorSaveStatus(message, isError = false) {
  const status = document.getElementById('creator-cloud-status');
  if (!status) return;
  status.textContent = message;
  status.classList.toggle('is-error', isError);
}

function setCampaignRequirement() {
  setCreatorSaveStatus('Enter a campaign name to save to Supabase.', true);
}

function scheduleCreatorSheetSave() {
  if (EMBED || !creatorCloud || !character) return;
  clearTimeout(guestSaveTimer);
  if (!character.name.trim()) {
    setCreatorSaveStatus('Enter a character name to save to Supabase.', true);
    return;
  }
  if (!campaignName()) {
    setCampaignRequirement();
    return;
  }
  if (vaultUser?.id) {
    bindCreatorDocument();
    creatorCloud.queue(CREATOR_SAVE_DELAY);
    return;
  }
  const id = character.id;
  guestSaveTimer = setTimeout(async () => {
    try {
      if (character.id !== id || !character.name.trim() || !campaignName()) return;
      const user = await currentVaultUser();
      if (character.id !== id) return;
      bindCreatorDocument(user.id);
      creatorCloud.queue(0);
    } catch (error) {
      if (character.id === id) setCreatorSaveStatus(error.message || 'Could not start the account session.', true);
    }
  }, CREATOR_SAVE_DELAY);
}

function announceSheetReady() {
  try {
    if (window.parent !== window) window.parent.postMessage({ type: 'nat1:sheet-ready' }, '*');
  } catch (e) { /* standalone or cross-origin host */ }
}

async function init() {
  const saved = await storage.load();
  const builtNew = !saved;
  character = applyCharacterDefaults(saved || await buildSampleCharacter());
  compendiumProvider = createFetchProvider(new URL('../compendium', location.href).href);
  const campaignInput = document.getElementById('creator-campaign');
  if (campaignInput) campaignInput.value = campaignName();
  if (capCurrentHp(character)) await storage.save(character);
  render();
  bindCreatorDocument();
  document.getElementById('creator-save-vault').disabled = false;
  document.getElementById('creator-share-sheet').disabled = !sharing;
  // A freshly built sample is a new sheet; persist it locally (stable id) and to Supabase.
  if (builtNew) await persist();
  // compendium drag-and-drop -> add spells/items/feats/background/species/features as ContentRefs
  initCompendiumDrop(document.getElementById('proto-root') || document.body, {
    getCharacter: () => character,
    setCharacter: (c) => { character = c; },
    persist,
    render: async () => { await loadClassHitDice(); render(); },
    compendiumBaseUrl: new URL('../compendium', location.href).href,
    provider: compendiumProvider,
  });
  void loadClassHitDice().then(render).catch((error) => {
    classHitDiceErrors = new Map([[0, String(error)]]);
    render();
  });
  void loadAvailableClasses().then(render);
  announceSheetReady();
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
  c.attacks = [
    { name: 'Longsword', attackRoll: '1d20', attribute: 'str', proficient: true, damage: '1d8 + 3 slashing', notes: '' },
    { name: 'Javelin', attackRoll: '1d20', attribute: 'str', proficient: true, damage: '1d6 + 3 piercing', notes: '' },
  ];
  c.settings.globalModifiers.attack = [];
  c.settings.globalModifiers.damage = [];
  c.currency = { cp: 0, sp: 0, ep: 0, gp: 15, pp: 0 };
  return c;
}

function isCustomAncestryJson(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  if (raw.schemaVersion != null || raw.identity != null || raw.abilities != null) return false;
  if (raw.raceName != null) return true;
  return raw.primaryRace != null && (
    raw['creature-type'] != null || raw['creature-size'] != null || raw['creature-speed'] != null ||
    raw.racialProficiencies != null || raw.racialTraits != null || raw.skillTrait != null || raw.resistances != null ||
    Array.isArray(raw.traits)
  );
}

function applyCharacterDefaults(c) {
  if (!c.id || typeof c.id !== 'string') c.id = createCharacter().id;
  if (typeof c.name !== 'string') c.name = '';
  if (typeof c.campaign !== 'string') c.campaign = '';
  else c.campaign = c.campaign.trim().slice(0, CAMPAIGN_LIMIT);
  c.abilities = c.abilities && typeof c.abilities === 'object' ? c.abilities : {};
  if (!c.abilities.scores || typeof c.abilities.scores !== 'object') c.abilities.scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const usedAbilityIds = new Set(ABILITIES);
  c.abilities.custom = (Array.isArray(c.abilities.custom) ? c.abilities.custom : [])
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry, index) => {
      let id = String(entry.id ?? '').trim().replace(/[^A-Za-z0-9_-]/g, '_');
      if (!id || usedAbilityIds.has(id)) {
        let n = index + 1;
        while (usedAbilityIds.has(`attr-${n}`)) n += 1;
        id = `attr-${n}`;
      }
      usedAbilityIds.add(id);
      const score = entry.score == null || entry.score === '' ? 10 : Number(entry.score);
      return { ...entry, id, name: String(entry.name || ''), score: Number.isFinite(score) ? score : 10 };
    });
  c.proficiencies = c.proficiencies || {};
  c.proficiencies.skills = c.proficiencies.skills || [];
  c.proficiencies.saves = c.proficiencies.saves || [];
  c.proficiencies.saveExpertise = c.proficiencies.saveExpertise || [];
  c.proficiencies.tools = c.proficiencies.tools || [];
  c.proficiencies.customSkills = c.proficiencies.customSkills || [];
  c.proficiencies.customSaves = c.proficiencies.customSaves || [];
  c.proficiencies.skillAbilityOverrides = c.proficiencies.skillAbilityOverrides || {};
  if (!c.proficiencies.reliableTalent || typeof c.proficiencies.reliableTalent !== 'object' || Array.isArray(c.proficiencies.reliableTalent)) c.proficiencies.reliableTalent = {};
  if (!c.proficiencies.skillBonuses || typeof c.proficiencies.skillBonuses !== 'object' || Array.isArray(c.proficiencies.skillBonuses)) c.proficiencies.skillBonuses = {};
  if (!c.proficiencies.saveBonuses || typeof c.proficiencies.saveBonuses !== 'object' || Array.isArray(c.proficiencies.saveBonuses)) c.proficiencies.saveBonuses = {};
  c.hp = c.hp || {};
  if (!c.hp.hitDiceSpent || typeof c.hp.hitDiceSpent !== 'object' || Array.isArray(c.hp.hitDiceSpent)) c.hp.hitDiceSpent = {};
  c.movement = c.movement || { speed: null, climb: null, swim: null, fly: null, burrow: null };
  c.senses = c.senses && typeof c.senses === 'object' && !Array.isArray(c.senses) ? c.senses : defaultSenses();
  for (const { key } of SENSES) {
    if (!c.senses[key] || typeof c.senses[key] !== 'object' || Array.isArray(c.senses[key])) c.senses[key] = { state: 'white', value: null };
  }
  c.resources = Array.isArray(c.resources) ? c.resources : [];
  c.attacks = Array.isArray(c.attacks) ? c.attacks : [];
  c.settings = mergeSheetSettings(c.settings);
  c.derivedOverrides = c.derivedOverrides || {};
  return c;
}

function mergeSheetSettings(settings = {}) {
  const defaults = SHEET_SETTINGS_DEFAULT;
  const globalModifiers = { ...defaults.globalModifiers, ...(settings.globalModifiers || {}) };
  for (const key of GLOBAL_MODIFIER_KEYS) globalModifiers[key] = normalizeGlobalModifierList(globalModifiers[key]);
  return {
    ...defaults, ...settings,
    initiative: { ...defaults.initiative, ...(settings.initiative || {}) },
    abilityModifiers: { ...defaults.abilityModifiers, ...(settings.abilityModifiers || {}) },
    globalModifiers,
    showGlobalModifiers: { ...defaults.showGlobalModifiers, ...(settings.showGlobalModifiers || {}) },
    hitDice: { ...defaults.hitDice, ...(settings.hitDice || {}) },
  };
}

let classHitDiceQueue = Promise.resolve();

async function loadAvailableClasses() {
  if (!compendiumProvider) return;
  try {
    let options = [];
    if (typeof compendiumProvider.listClasses === 'function') {
      options = await compendiumProvider.listClasses();
    } else if (typeof compendiumProvider.list === 'function') {
      const classes = await compendiumProvider.list('class');
      options = (Array.isArray(classes) ? classes : []).map((entity) => ({
        name: entity.name || '',
        source: entity.source || '',
        faces: Number(entity.hd && entity.hd.faces),
        casterProgression: entity.casterProgression || null,
        spellcastingAbility: entity.spellcastingAbility || null,
        slotProgression: extractClassSlotProgression(entity),
      }));
    }
    const unique = new Map();
    for (const option of Array.isArray(options) ? options : []) {
      const name = String((option && option.name) || '').trim();
      if (!name) continue;
      const normalized = {
        name,
        source: String((option && option.source) || ''),
        faces: option && option.faces != null && Number.isInteger(Number(option.faces)) ? Number(option.faces) : null,
        casterProgression: (option && option.casterProgression) || null,
        spellcastingAbility: (option && option.spellcastingAbility) || null,
        slotProgression: normalizeSlotProgression(option && option.slotProgression),
      };
      unique.set(classOptionValue(normalized).toLowerCase(), normalized);
    }
    compendiumClasses = [...unique.values()].sort((a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source));
  } catch {
    compendiumClasses = [];
  }
}

function validClassHitDiceFaces(value) {
  const faces = Number(value);
  return Number.isInteger(faces) && faces >= 2 && faces <= 100 ? faces : null;
}

function loadClassHitDice() {
  const run = classHitDiceQueue.then(readClassHitDice);
  classHitDiceQueue = run.catch(() => {});
  return run;
}

async function readClassHitDice() {
  const classes = Array.isArray(character && character.classes) ? character.classes : [];
  const results = await Promise.all(classes.map(async (classEntry, index) => {
    const ref = (classEntry && classEntry.ref) || {};
    const snapshot = ref.snapshot || null;
    let faces = snapshot ? validClassHitDiceFaces(snapshot.hd && snapshot.hd.faces) : null;
    let error = null;
    if (!snapshot && compendiumProvider && ref.name) {
      try {
        if (typeof compendiumProvider.getClassHitDiceFaces === 'function') {
          faces = await compendiumProvider.getClassHitDiceFaces(ref.name, ref.source || undefined);
        } else {
          const entity = await compendiumProvider.get('class', ref.name, ref.source || undefined)
            || await compendiumProvider.get('class', ref.name);
          faces = entity ? validClassHitDiceFaces(entity.hd && entity.hd.faces) : null;
        }
      } catch (e) {
        error = String(e);
      }
    }
    faces = validClassHitDiceFaces(faces);
    return { index, faces, error };
  }));

  const nextHitDice = new Map();
  const nextErrors = new Map();
  for (const result of results) {
    if (result.error) nextErrors.set(result.index, result.error);
    if (result.faces != null) nextHitDice.set(result.index, result.faces);
  }
  classHitDice = nextHitDice;
  classHitDiceErrors = nextErrors;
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

function halflingLuckEnabled() {
  return !!(character && character.proficiencies && character.proficiencies.halflingLuck);
}

function checkFormulaWithReliable(mod, reliable) {
  const safe = normaliseMod(mod);
  const die = safeCoreDie();
  let suffix = '';
  // Halfling Luck rerolls a natural 1 once before Reliable Talent lifts low rolls to 10.
  if (halflingLuckEnabled()) suffix += 'ro<2';
  if (reliable) suffix += 'r10<10';
  const base = `${die}${suffix}`;
  return safe === 0 ? base : `${base}${safe > 0 ? '+' : ''}${safe}`;
}

function checkFormula(mod) {
  return checkFormulaWithReliable(mod, false);
}

// Insert Halfling Luck's one-time reroll of a natural 1 after the leading die term of an arbitrary formula.
function applyHalflingLuck(formula) {
  if (!halflingLuckEnabled()) return formula;
  const source = String(formula || '');
  const match = /^(\s*\d*d\d+(?:d[hl]\d*|k[hl]\d*|!!|!|r\d+[<>]\d+|(?:ro|rr|ra)[<>]\d+)*)/i.exec(source);
  if (!match) return source;
  if (/ro[<>]/i.test(match[0])) return source;
  return `${match[0]}ro<2${source.slice(match[0].length)}`;
}

function customSkillKey(cs, index) {
  const raw = cs && cs.id != null && String(cs.id) ? String(cs.id) : String(index);
  return `custom-${raw.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}

function customSaveKey(cs, index) {
  const raw = cs && cs.id != null && String(cs.id) ? String(cs.id) : String(index);
  return `custom-${raw.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}

function newCustomEntryId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function customAbilityLabel(id, d = null) {
  if (ABILITY_LABEL[id]) return ABILITY_LABEL[id];
  const key = String(id ?? '');
  const entry = d && Array.isArray(d.customAbilities)
    ? d.customAbilities.find((item) => item && String(item.id) === key)
    : (character && character.abilities && Array.isArray(character.abilities.custom)
      ? character.abilities.custom.find((item) => item && String(item.id) === key)
      : null);
  const name = entry && String(entry.name || '').trim();
  return name || key || '—';
}

function customAbilityName(id, d = null) {
  if (ABILITY_NAME[id]) return ABILITY_NAME[id];
  return customAbilityLabel(id, d);
}

function abilityChoiceOptions(d, selected, { includeStandard = true } = {}) {
  const options = [];
  if (includeStandard) {
    for (const ability of ABILITIES) options.push({ value: ability, label: ABILITY_LABEL[ability] });
  }
  const custom = d && Array.isArray(d.customAbilities)
    ? d.customAbilities
    : ((character && character.abilities && character.abilities.custom) || []).map((entry) => ({
      id: String(entry.id), name: String(entry.name || ''),
    }));
  for (const entry of custom) {
    if (!entry || entry.id == null) continue;
    const value = String(entry.id);
    if (options.some((option) => option.value === value)) continue;
    options.push({ value, label: String(entry.name || '').trim() || value });
  }
  const current = selected == null ? '' : String(selected);
  if (current && !options.some((option) => option.value === current)) options.push({ value: current, label: current });
  return options;
}

function abilityOptionsHtml(d, selected) {
  const current = selected == null ? '' : String(selected);
  return abilityChoiceOptions(d, current).map(({ value, label }) =>
    `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`).join('');
}

function saveCustomBonus(key) {
  const map = character && character.proficiencies && character.proficiencies.saveBonuses;
  if (!map || typeof map !== 'object' || Array.isArray(map)) return '';
  const raw = map[key];
  return raw == null ? '' : String(raw).trim();
}

function saveCheckFormulaWithGlobal(mod, key) {
  const modifiers = (character.settings.globalModifiers && character.settings.globalModifiers.savingThrow) || [];
  let formula = appendDiceExpressions(checkFormula(mod), modifiers);
  const customBonus = saveCustomBonus(key);
  if (customBonus) formula = appendDiceExpressions(formula, customBonus);
  return formula;
}

function skillIsReliableTalent(key) {
  const map = character && character.proficiencies && character.proficiencies.reliableTalent;
  return !!(map && map[key] === 'reliable');
}

function skillCustomBonus(key) {
  const map = character && character.proficiencies && character.proficiencies.skillBonuses;
  if (!map || typeof map !== 'object' || Array.isArray(map)) return '';
  const raw = map[key];
  return raw == null ? '' : String(raw).trim();
}

function skillBonusNumeric(value) {
  const n = Number(String(value ?? '').trim());
  return Number.isFinite(n) ? n : 0;
}

function isValidBonusExpression(value) {
  const text = String(value ?? '').trim();
  return text === '' || (/^[0-9dDkhlKHLroarROAR+\-\s<>!]+$/.test(text) && /[0-9]/.test(text));
}

function skillCheckFormula(mod, key) {
  return checkFormulaWithReliable(mod, skillIsReliableTalent(key));
}

function skillCheckFormulaWithGlobal(mod, key) {
  const modifiers = (character.settings.globalModifiers && character.settings.globalModifiers.skill) || [];
  let formula = appendDiceExpressions(skillCheckFormula(mod, key), modifiers);
  const customBonus = skillCustomBonus(key);
  if (customBonus) formula = appendDiceExpressions(formula, customBonus);
  return formula;
}

function appendDiceExpressions(formula, value) {
  let result = formula;
  for (const expression of diceModifierExpressions(value)) result = appendFormulaExpression(result, expression);
  return result;
}

function checkFormulaWithGlobal(mod, key) {
  const modifiers = (character.settings.globalModifiers && character.settings.globalModifiers[key]) || [];
  return appendDiceExpressions(checkFormula(mod), modifiers);
}

function checkFormulaWithExpressions(mod, expressions) {
  let formula = checkFormula(mod);
  for (const expression of diceModifierExpressions(expressions)) formula = appendFormulaExpression(formula, expression);
  return formula;
}

function formulaForModeCheck(formula, mode) {
  if (mode === 'normal') return formula;
  const source = String(formula || '');
  const match = /\d*d\d+/i.exec(source);
  if (!match) return formula;
  const [countText, faces] = match[0].split(/d/i);
  const count = Math.max(1, Number(countText || 1) || 1);
  const keep = mode === 'advantage' ? `kh${count}` : `kl${count}`;
  const prefix = source.slice(0, match.index);
  const rest = source.slice(match.index + match[0].length).replace(/k[hl]\d*/i, '');
  return `${prefix}${count * 2}d${faces}${keep}${rest}`;
}

function modFromCheckFormula(formula) {
  const match = /^(\d*d\d+(?:k[hl]\d+)?)([+-]\d+)?$/i.exec(String(formula || '').trim());
  return match && match[2] ? Number(match[2]) : 0;
}

function isSafeCoreDie(value) {
  const match = /^(\d*)d(\d+)$/i.exec(String(value || '').trim());
  if (!match) return false;
  const count = Number(match[1] || 1);
  const faces = Number(match[2]);
  return Number.isInteger(count) && count >= 1 && count <= 50
    && Number.isInteger(faces) && faces >= 2 && faces <= 1000;
}

function safeCoreDie() {
  const value = String(character && character.settings && character.settings.coreDie || '1d20').trim();
  return isSafeCoreDie(value) ? value : '1d20';
}

function rollModeFor(forcedMode) {
  if (['normal', 'advantage', 'disadvantage'].includes(forcedMode)) return forcedMode;
  const mode = character.settings.rollQuery;
  return mode === 'advantage' || mode === 'disadvantage' ? mode : 'normal';
}

function formulaForMode(mod, mode) {
  const die = safeCoreDie();
  const dieParts = /^(\d*)d(\d+)$/i.exec(die);
  const count = dieParts ? Math.max(1, Number(dieParts[1]) || 1) : 1;
  const faces = dieParts ? Number(dieParts[2]) : 20;
  const roll = mode === 'advantage' ? `${count * 2}d${faces}kh${count}`
    : mode === 'disadvantage' ? `${count * 2}d${faces}kl${count}`
      : die;
  const luck = halflingLuckEnabled() ? 'ro<2' : '';
  const safe = normaliseMod(mod);
  return safe === 0 ? `${roll}${luck}` : `${roll}${luck}${safe > 0 ? '+' : ''}${safe}`;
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

async function rollCheck(label, mod, forcedMode, kind = 'check', fullFormula = null) {
  const safe = normaliseMod(mod);
  const mode = rollModeFor(forcedMode);
  const formula = fullFormula
    ? formulaForModeCheck(fullFormula, mode)
    : formulaForMode(safe, mode);
  try { window.dispatchEvent(new CustomEvent('nat1:roll', { detail: { formula, label, name: character?.name || 'Character' } })); } catch (e) {}
  const pending = sendToCompendiumDiceRoller(formula, label, {
    rollContext: ['attack', 'spell', 'misc'].includes(kind) ? kind : null,
  });
  if (pending === POSTED_ROLL) return; // cross-origin bridge: the roller handles display
  if (pending) {
    const response = await pending;
    const total = typeof response === 'number' ? response : response?.total;
    if (typeof total === 'number' && Number.isFinite(total)) {
      rememberRoll(label, total - safe, safe, total);
      notifyCriticalRoll(label, total, safe, kind, { silent: true });
    }
    else showRollToast(`${label}: ${response?.error || 'The Compendium roller did not return a result.'}`);
    return;
  }
  const rollMeta = {};
  const total = rollLocalFormula(formula, rollMeta);
  if (!Number.isFinite(Number(total))) { showRollToast(`${label}: ${formula}`); return; }
  rememberRoll(label, Number(total) - safe, safe, Number(total));
  if (!notifyCriticalRoll(label, Number(total), safe, kind)) {
    showRollToast(rollMeta.hideDetails ? `${label}: ${total}` : `${label}: ${formula} = ${total}`);
  }
}

function notifyCriticalRoll(label, total, modifier, kind, { silent = false } = {}) {
  const threshold = Number(character.settings.criticalRange) || 20;
  if (kind !== 'attack' || Number(total) - modifier < threshold) return false;
  if (!silent) showRollToast(`${label}: Critical hit! (${total})`);
  return true;
}

function sendToCompendiumDiceRoller(formula, label, context = {}) {
  const name = (character && character.name) || 'Character';
  if (LIVE && window.parent && window.parent !== window) {
    return new Promise(resolve => {
      const requestId = crypto.randomUUID();
      const timer = window.setTimeout(() => {
        pendingVttRolls.delete(requestId);
        resolve({ total: null, error: 'The VTT did not respond. Check the room connection and try again.' });
      }, 15000);
      pendingVttRolls.set(requestId, { resolve, timer });
      try {
        window.parent.postMessage({
          namespace: 'nat1-character-sheet',
          version: 1,
          type: 'roll-request',
          characterId: LIVE_CHARACTER_ID,
          data: {
            requestId, formula, label, name,
            ...(context.rollContext ? { rollContext: context.rollContext } : {}),
            ...(context.effectContext ? { effectContext: context.effectContext } : {}),
          },
        }, location.origin);
      } catch (error) {
        clearTimeout(timer);
        pendingVttRolls.delete(requestId);
        resolve({ total: null, error: error.message || 'Could not contact the VTT room.' });
      }
    });
  }
  try {
    const parentWin = window.parent;
    if (parentWin && parentWin !== window) {
      const dice = parentWin.Renderer && parentWin.Renderer.dice;
      if (dice && typeof dice.pRoll2 === 'function') {
        // Return the rolled total so the sheet can rebuild the die + modifier breakdown.
        return (async () => {
          try {
            if (!dice._wrpRoll && typeof dice._pInit === 'function') await Promise.resolve(dice._pInit());
            const nat1Meta = {};
            const rendered = await dice.pRoll2(formula, { isUser: true, name, label }, { nat1Meta, hideCopyButton: true });
            if (typeof rendered === 'number' && Number.isFinite(rendered) && nat1Meta.naturalD20 != null) {
              return { total: rendered, naturalD20: nat1Meta.naturalD20 };
            }
            return rendered;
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

function postVttChatMessage(message) {
  return new Promise(resolve => {
    const requestId = crypto.randomUUID();
    const timer = window.setTimeout(() => {
      pendingVttMessages.delete(requestId);
      resolve({ error: 'The VTT did not respond. Check the room connection and try again.' });
    }, 15000);
    pendingVttMessages.set(requestId, { resolve, timer });
    try {
      window.parent.postMessage({
        namespace: 'nat1-character-sheet',
        version: 1,
        type: 'chat-message-request',
        characterId: LIVE_CHARACTER_ID,
        data: { requestId, message },
      }, location.origin);
    } catch (error) {
      clearTimeout(timer);
      pendingVttMessages.delete(requestId);
      resolve({ error: error.message || 'Could not contact the VTT room.' });
    }
  });
}

function doubleDamageDice(formula) {
  return String(formula || '').replace(/(\d*)d(\d+)/gi, (_match, countText, faces) => `${Math.max(1, Number(countText || 1)) * 2}d${faces}`);
}

function damageResultLine(result) {
  const rolled = result.hideDetails
    ? (result.total == null ? 'Roll posted' : String(result.total))
    : result.total == null ? result.formula : `${result.formula} = ${result.total}`;
  const type = result.type ? ` ${result.type}` : '';
  return `${rolled}${type} damage`;
}

async function rollDamage(label, damageText, options = {}) {
  const original = String(damageText || '').trim();
  if (!original) return { formula: '', total: null, type: options.type || '', label };
  const parsed = splitLegacyDamage(original);
  let formula = parsed.roll.trim();
  const type = String(options.type ?? options.damageType ?? parsed.type ?? '').trim();
  if (!formula) return { formula: '', total: null, type, label };
  for (const expression of allModifierExpressions(character.settings.globalModifiers.damage)) {
    formula = appendFormulaExpression(formula, expression);
  }
  if (options.critical) formula = doubleDamageDice(formula);
  if (options.critical && options.extraCritical) formula = appendFormulaExpression(formula, options.extraCritical);
  const hideDetails = unwrapTotalOnlyFormula(formula).hideDetails;
  try { window.dispatchEvent(new CustomEvent('nat1:roll', { detail: { formula, label, name: character?.name || 'Character' } })); } catch (e) {}
  const pending = sendToCompendiumDiceRoller(formula, label, { effectContext: 'damage' });
  const result = { formula, total: null, type, label, critical: !!options.critical, hideDetails };
  if (pending === POSTED_ROLL) { // cross-origin bridge: the roller handles display
    return result;
  }
  let handledByRoller = false;
  if (pending) {
    const response = await pending;
    if (typeof response === 'number' && Number.isFinite(response)) {
      result.total = response;
      handledByRoller = true;
    }
    else if (Number.isFinite(response?.total)) {
      result.total = response.total;
      handledByRoller = true;
    }
    else {
      result.error = response?.error || 'The Compendium roller did not return a result.';
      if (!options.silent) showRollToast(`${label}: ${result.error}`);
      return result;
    }
  } else {
    const rollMeta = {};
    const total = rollLocalFormula(formula, rollMeta);
    result.hideDetails = result.hideDetails || rollMeta.hideDetails;
    if (total == null) {
      result.error = 'The formula could not be rolled.';
      if (!options.silent) showRollToast(`${label}: ${formula}${type ? ` ${type}` : ''} damage`); return result;
    }
    result.total = total;
  }
  if (!options.silent && !handledByRoller) {
    const lines = [`${label}: ${damageResultLine(result)}`];
    if (options.description) lines.push(String(options.description));
    showRollToast(lines.join('\n'));
  }
  return result;
}

function naturalD20FromResponse(response) {
  if (!response || typeof response === 'number') return null;
  const value = response.naturalD20 ?? response.naturalRoll ?? response.natural ?? response.dieRoll ?? response.roll ?? response.meta?.naturalD20 ?? response.metadata?.naturalD20;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function rollAttack(label, attack, index) {
  const a = attack || {};
  const saveOnly = a.attackRollEnabled === false && savingThrowEnabled(a);
  const fullFormula = saveOnly ? '1d20' : attackRollFormula(a);
  const mode = saveOnly ? 'normal' : rollModeFor();
  const formula = saveOnly ? fullFormula : formulaForModeCheck(fullFormula, mode);
  const hideDetails = unwrapTotalOnlyFormula(formula).hideDetails;
  const range = String(a.range ?? a.attackRange ?? a.reach ?? a.distance ?? '').trim();
  const rendererLabel = (saveOnly
    ? savingThrowRollLabel(a, label)
    : (range ? `${label} (${range})` : label)).slice(0, 100);
  try { window.dispatchEvent(new CustomEvent('nat1:roll', { detail: { formula, label: rendererLabel, name: character?.name || 'Character' } })); } catch (e) {}
  const pending = sendToCompendiumDiceRoller(formula, rendererLabel, {
    rollContext: saveOnly ? 'spell' : 'attack',
  });
  let total = null;
  let critical = false;
  let error = '';
  let response = null;
  if (pending === POSTED_ROLL) { // cross-origin bridge: the roller handles display
    // Results are rendered by the Compendium roller; damage and context are sent separately.
  } else if (pending) {
    response = await pending;
    if (typeof response === 'number' && Number.isFinite(response)) total = response;
    else if (Number.isFinite(response?.total)) total = response.total;
    else error = response?.error || 'The Compendium roller did not return a result.';
    if (!saveOnly) {
      if (response?.isCritical === true || response?.critical === true || response?.isCrit === true) critical = true;
      const natural = naturalD20FromResponse(response);
      if (natural != null && natural >= critRange(a)) critical = true;
    }
  } else {
    const localMeta = {};
    total = rollLocalFormula(formula, localMeta);
    if (total == null) error = 'The attack formula could not be rolled.';
    if (!saveOnly && localMeta.naturalD20 != null && localMeta.naturalD20 >= critRange(a)) critical = true;
  }
  const attackLine = hideDetails
    ? `${saveOnly ? rendererLabel : label}: ${total == null ? 'Roll posted' : total}`
    : saveOnly
      ? `${rendererLabel}: ${formula}${total == null ? '' : ` = ${total}`}`
      : `${label}: Attack roll ${formula}${total == null ? '' : ` = ${total}`}`;
  const output = [critical ? `${attackLine}; Critical hit!` : attackLine];
  if (range) output.push(`Range: ${range}`);
  if (error) output.push(error);
  const damageEntries = attackDamageEntries(a);
  let damageNumber = 0;
  for (const entry of damageEntries) {
    if (!String(damageEntryRoll(entry) || '').trim()) continue;
    const formulaBase = damageBaseFormula(entry, a);
    if (!formulaBase) continue;
    damageNumber++;
    const type = damageEntryType(entry);
    const damageResult = await rollDamage(`${label} damage${damageEntries.length > 1 ? ` ${damageNumber}` : ''}`, formulaBase, {
      silent: true,
      critical,
      type,
      extraCritical: damageCritical(entry),
      description: '',
    });
    output.push(damageResultLine(damageResult));
    if (damageResult.error) output.push(damageResult.error);
  }
  const description = attackDescription(a);
  if (description) output.push(`Description: ${description}`);
  if (savingThrowEnabled(a) && !saveOnly) {
    const savingAttribute = savingThrowAttribute(a);
    const savingLabel = savingAttribute === 'none' ? '' : `${attributeName(savingAttribute)} `;
    output.push(`Save: DC ${saveDcOutput(a)} ${savingLabel}saving throw`.replace(/\s+/g, ' '));
    const effects = saveEffect(a);
    if (effects) output.push(`Save effects: ${effects}`);
  }
  const handledByRoller = pending === POSTED_ROLL || (pending && !error);
  if (!handledByRoller || error) showRollToast(output.join('\n'));
  return { formula, total, critical, damageCount: damageNumber };
}

async function rollHitDie(classIndex) {
  const classEntry = character.classes[classIndex];
  if (!classEntry) return;
  const faces = classHitDiceFaces(classEntry, classIndex);
  const trackPerClass = character.settings.hitDice.trackPerClass !== false;
  const key = trackPerClass ? hitDieKey(classEntry, classIndex) : '__all';
  const spent = Math.max(0, Number(character.hp.hitDiceSpent[key]) || 0);
  const level = Math.max(0, Number(classEntry.level) || 0);
  const totalLevel = character.classes.reduce((sum, entry) => sum + Math.max(0, Number(entry.level) || 0), 0);
  if (spent >= (trackPerClass ? level : totalLevel)) return;
  const con = normaliseMod(derive(character).mods.con);
  const formula = `1d${faces}${con > 0 ? '+' : ''}${con || ''}`;
  try { window.dispatchEvent(new CustomEvent('nat1:roll', { detail: { formula, label: `${classEntry.ref?.name || 'Class'} hit die`, name: character?.name || 'Character' } })); } catch (e) {}
  const pending = sendToCompendiumDiceRoller(formula, `${classEntry.ref?.name || 'Class'} hit die`);
  if (pending === POSTED_ROLL) {
    showRollToast('Hit die rolled, but the result could not be returned to update HP.');
    return;
  }
  const response = pending ? await pending : null;
  const total = pending ? typeof response === 'number' ? response : response?.total : rollLocalFormula(formula);
  if (typeof total !== 'number' || !Number.isFinite(total)) {
    showRollToast(`${response?.error || 'Hit die result unavailable'}; no die was spent.`);
    return;
  }
  const healed = Math.max(0, Number(total));
  const hp = derive(character).hp;
  const current = Number(character.hp.current ?? hp.current ?? 0);
  const next = current + healed;
  character.hp.current = hp.max == null ? next : Math.min(Number(hp.max), next);
  character.hp.hitDiceSpent[key] = spent + 1;
  character.updatedAt = new Date().toISOString();
  await persist();
  showRollToast(`Hit die: ${total}; HP ${current} to ${character.hp.current}`);
  render();
}

function hitDieKey(classEntry, index) {
  const ref = classEntry.ref || {};
  return `${ref.name || `class-${index}`}|${ref.source || ''}`;
}

function hitDiceMarkup() {
  const classes = Array.isArray(character.classes) ? character.classes : [];
  const spentByClass = character.hp.hitDiceSpent || {};
  const trackPerClass = character.settings.hitDice.trackPerClass !== false;
  const totalSpent = trackPerClass
    ? classes.reduce((sum, entry, index) => sum + Math.max(0, Number(spentByClass[hitDieKey(entry, index)]) || 0), 0)
    : Math.max(0, Number(spentByClass.__all) || 0);
  const totalLevel = classes.reduce((sum, entry) => sum + Math.max(0, Number(entry.level) || 0), 0);
  const rows = classes.map((entry, index) => {
    const level = Math.max(0, Number(entry.level) || 0);
    const key = hitDieKey(entry, index);
    const spent = trackPerClass ? Math.max(0, Number(spentByClass[key]) || 0) : totalSpent;
    const faces = classHitDiceFaces(entry, index);
    const name = entry.ref?.name || `Class ${index + 1}`;
    const isAvailable = trackPerClass ? spent < level : totalSpent < totalLevel;
    return `<button type="button" class="hit-die-roll" data-roll-hit-die="${index}" ${isAvailable ? '' : 'disabled'} title="Roll and spend one ${esc(name)} hit die">${esc(name)} d${faces} ${trackPerClass ? `(${Math.max(0, level - spent)}/${level})` : ''}</button>`;
  }).join('');
  if (!classes.length) return '<div class="hit-dice-empty">Add a class to roll hit dice.</div>';
  const warnings = [...classHitDiceErrors.values()].length
    ? `<div class="hit-dice__warning" title="${esc([...classHitDiceErrors.values()].join('; '))}">Some class data could not be loaded; fallback hit die used.</div>`
    : '';
  return `<div class="hit-dice">${warnings}${trackPerClass ? rows : `<div class="hit-dice__summary">Available: ${Math.max(0, totalLevel - totalSpent)} / ${totalLevel}</div>${rows}`}</div>`;
}

// Minimal local evaluator for dice formulas (NdM terms plus flat modifiers) used when the sheet
// is opened standalone. The compendium roller handles any additional grammar when embedded.
function unwrapTotalOnlyFormula(formula) {
  let hideDetails = false;
  const expression = String(formula || '').replace(/\[\[([^\[\]]+)\]\]/g, (_match, inner) => {
    hideDetails = true;
    return inner;
  });
  return { expression, hideDetails };
}

function rollLocalFormula(formula, meta = null) {
  const unwrapped = unwrapTotalOnlyFormula(formula);
  if (meta && unwrapped.hideDetails) meta.hideDetails = true;
  const cleaned = unwrapped.expression.replace(/\s+/g, '');
  if (!cleaned || !/^[0-9dDkhlKHLroar+\-<>!]+$/i.test(cleaned)) return null;
  const tokens = cleaned.match(/[+-]?[^+-]+/g) || [];
  let total = 0;
  for (const token of tokens) {
    const sign = token.startsWith('-') ? -1 : 1;
    const body = token.replace(/^[+-]/, '');
    const dice = /^(\d*)d(\d+)((?:d[hl]\d*|k[hl]\d*|!!|!|r\d+[<>]\d+|(?:ro|rr|ra)[<>]\d+)*)$/i.exec(body);
    if (dice) {
      const dropCount = /d[hl](\d*)/i.exec(dice[3]);
      if (dropCount && dropCount[1] && Number(dropCount[1]) < 1) return null;
      total += sign * rollDiceWithModifiers(dice[1], dice[2], dice[3], meta);
    }
    else if (/^\d+$/.test(body)) total += sign * Number(body);
    else return null;
  }
  return total;
}

function rollDiceWithModifiers(countText, facesText, modifierText, meta = null) {
  const count = Math.min(100, Math.max(1, Number(countText || 1)));
  const faces = Math.max(2, Number(facesText) || 0);
  const rollDie = () => ({ val: secureRandomInt(faces) + 1 });
  const rolls = Array.from({ length: count }, rollDie);
  const isFirstDice = !!meta && !meta.diceCount;
  const originalFirstRolls = rolls.map(roll => roll.val);
  if (isFirstDice && faces === 20) {
    const suffix = String(modifierText || '').toLowerCase();
    const keepOneHigh = suffix.includes('kh1') || /\bkh(?!\d)/.test(suffix);
    const keepOneLow = suffix.includes('kl1') || /\bkl(?!\d)/.test(suffix);
    let natural = originalFirstRolls[0];
    if (keepOneHigh) natural = Math.max(...originalFirstRolls);
    if (keepOneLow) natural = Math.min(...originalFirstRolls);
    meta.naturalD20 = natural;
  }
  if (meta) meta.diceCount = (meta.diceCount || 0) + 1;
  const suffix = String(modifierText || '');
  const modifierPattern = /d[hl]\d*|k[hl]\d*|!!|!|r\d+[<>]\d+|(?:ro|rr|ra)[<>]\d+/gi;
  const modifiers = [...suffix.matchAll(modifierPattern)].map(match => match[0]);
  const matching = (roll, comparison, threshold) => comparison === '<' ? roll.val < threshold : roll.val > threshold;
  const retained = () => rolls.filter(roll => !roll.isDropped);

  function addRoll() { return rollDie(); }
  function reroll(marked) {
    marked.forEach(roll => { roll.isDropped = true; });
    return marked.map(() => addRoll());
  }
  function applyKeep(kind, requested) {
    const available = retained();
    const keep = Math.max(1, Math.min(available.length, Number(requested || 1)));
    const kept = new Set([...available].sort((a, b) => kind === 'kh' ? b.val - a.val : a.val - b.val).slice(0, keep));
    available.forEach(roll => { if (!kept.has(roll)) roll.isDropped = true; });
  }
  function applyDrop(kind, requested) {
    const available = retained();
    const dropCount = Math.min(available.length, Math.max(0, Number(requested || 1)));
    const dropped = new Set(available
      .slice()
      .sort((a, b) => kind === 'dh' ? b.val - a.val : a.val - b.val)
      .slice(0, dropCount));
    available.forEach(roll => { if (dropped.has(roll)) roll.isDropped = true; });
  }

  for (const rawModifier of modifiers) {
    const modifier = rawModifier.toLowerCase();
    const replacement = /^r(\d+)([<>])(\d+)$/.exec(modifier);
    if (replacement) {
      const replacementValue = Number(replacement[1]);
      const comparison = replacement[2];
      const threshold = Number(replacement[3]);
      retained().forEach(roll => {
        if (matching(roll, comparison, threshold)) roll.val = replacementValue;
      });
    } else if (modifier === '!!') {
      const toExplode = retained().filter(roll => !roll.isExploded && roll.val === faces);
      toExplode.forEach(roll => { roll.isExploded = true; });
      rolls.push(...toExplode.map(addRoll));
    } else if (modifier === '!') {
      let toExplodeNext = retained();
      while (toExplodeNext.length) {
        const toExplode = toExplodeNext.filter(roll => !roll.isExploded && roll.val === faces);
        if (!toExplode.length) break;
        toExplode.forEach(roll => { roll.isExploded = true; });
        const added = toExplode.map(addRoll);
        rolls.push(...added);
        toExplodeNext = added;
      }
    } else if (modifier.startsWith('dh')) applyDrop('dh', modifier.slice(2));
    else if (modifier.startsWith('dl')) applyDrop('dl', modifier.slice(2));
    else if (modifier.startsWith('kh')) applyKeep('kh', modifier.slice(2));
    else if (modifier.startsWith('kl')) applyKeep('kl', modifier.slice(2));
    else {
      const kind = modifier.slice(0, 2);
      const comparison = modifier[2];
      const threshold = Number(modifier.slice(3));
      const snapshot = retained();
      if (kind === 'ro') {
        const first = snapshot.find(roll => matching(roll, comparison, threshold));
        if (first) rolls.push(...reroll([first]));
      } else if (kind === 'rr') {
        rolls.push(...reroll(snapshot.filter(roll => matching(roll, comparison, threshold))));
      } else if (kind === 'ra') {
        let toRerollNext = snapshot.filter(roll => matching(roll, comparison, threshold));
        while (toRerollNext.length) {
          const added = reroll(toRerollNext);
          rolls.push(...added);
          toRerollNext = added.filter(roll => matching(roll, comparison, threshold));
        }
      }
    }
  }

  return retained().map(roll => roll.val).reduce((sum, value) => sum + value, 0);
}

function secureRandomInt(maxExclusive) {
  const max = Math.max(1, Math.floor(maxExclusive) || 1);
  try {
    const cryptoObj = globalThis.crypto;
    if (cryptoObj && cryptoObj.getRandomValues) {
      const buf = new Uint32Array(1);
      cryptoObj.getRandomValues(buf);
      return buf[0] % max;
    }
  } catch (e) { /* fall through to Math.random */ }
  return Math.floor(Math.random() * max);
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

function bindViewControls() {
  root.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => {
    page = +button.dataset.page;
    render();
  }));

  const bindPagedBioText = ({ pageAttr, navAttr, pagesKey, summaryKey, getIndex, setIndex }) => {
    root.querySelectorAll(`[${pageAttr}]`).forEach((ta) => ta.addEventListener('input', () => {
      const idx = Number(ta.getAttribute(pageAttr)) || 0;
      const id = character.identity || (character.identity = {});
      if (!Array.isArray(id[pagesKey]) || !id[pagesKey].length) {
        id[pagesKey] = [id[summaryKey] || ''];
      }
      id[pagesKey][idx] = ta.value;
      if (idx === 0) id[summaryKey] = ta.value;
      character.updatedAt = new Date().toISOString();
      persist();
    }));

    root.querySelectorAll(`[${navAttr}]`).forEach((btn) => btn.addEventListener('click', () => {
      const id = character.identity || (character.identity = {});
      if (!Array.isArray(id[pagesKey]) || !id[pagesKey].length) {
        id[pagesKey] = [id[summaryKey] || ''];
      }
      const action = btn.getAttribute(navAttr);
      const current = getIndex();
      if (action === 'prev' && current > 0) {
        setIndex(current - 1);
      } else if (action === 'next' && current < id[pagesKey].length - 1) {
        setIndex(current + 1);
      } else if (action === 'add') {
        id[pagesKey].push('');
        setIndex(id[pagesKey].length - 1);
        character.updatedAt = new Date().toISOString();
        persist();
      }
      render();
    }));
  };

  bindPagedBioText({
    pageAttr: 'data-backstory-page',
    navAttr: 'data-backstory-nav',
    pagesKey: 'backstoryPages',
    summaryKey: 'backstory',
    getIndex: () => backstoryPageIndex,
    setIndex: (index) => { backstoryPageIndex = index; },
  });
  bindPagedBioText({
    pageAttr: 'data-campaign-notes-page',
    navAttr: 'data-campaign-notes-nav',
    pagesKey: 'campaignNotesPages',
    summaryKey: 'campaignNotes',
    getIndex: () => campaignNotesPageIndex,
    setIndex: (index) => { campaignNotesPageIndex = index; },
  });

  root.querySelectorAll('[data-img-upload]').forEach((input) => input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPath(character, input.dataset.imgUpload, String(reader.result || ''));
      character.updatedAt = new Date().toISOString();
      persist();
      render();
    };
    reader.readAsDataURL(file);
  }));

  root.querySelectorAll('[data-img-clear]').forEach((btn) => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    setPath(character, btn.dataset.imgClear, '');
    character.updatedAt = new Date().toISOString();
    persist();
    render();
  }));
  root.querySelectorAll('[data-class-settings-jump]').forEach(button => button.addEventListener('click', () => {
    page = 4;
    render();
    requestAnimationFrame(() => {
      const panel = document.getElementById('nat1-class-settings');
      panel?.scrollIntoView({ block: 'start' });
      panel?.querySelector('[data-class-add]')?.focus({ preventScroll: true });
    });
  }));
  for (const [key, state] of [['spellToggle', spellUi], ['featureToggle', featureUi], ['itemToggle', itemUi]]) {
    const attribute = key.replace('Toggle', '-toggle');
    root.querySelectorAll(`[data-${attribute}]`).forEach(button => button.addEventListener('click', () => {
      const id = button.dataset[key];
      toggleSet(state.expanded, id);
      if (attribute === 'spell-toggle' && !state.expanded.has(id)) state.editing.delete(id);
      render();
    }));
  }
  root.querySelector('[data-health-settings]')?.addEventListener('click', () => {
    healthSettingsOpen = !healthSettingsOpen;
    render();
  });
  root.querySelector('[data-feature-showhidden]')?.addEventListener('click', () => {
    featureUi.showHidden = !featureUi.showHidden;
    render();
  });
  root.querySelectorAll('[data-prof-tab]').forEach(button => button.addEventListener('click', () => {
    profTab = button.dataset.profTab;
    render();
  }));
  root.querySelectorAll('[data-roll-mode]').forEach(button => button.addEventListener('click', async () => {
    const mode = button.dataset.rollMode;
    if (!['normal', 'advantage', 'disadvantage'].includes(mode)) return;
    const previous = character.settings.rollQuery;
    if (LIVE) {
      if (!live.edit(['settings', 'rollQuery'], previous, mode)) {
        showRollToast('Could not update the shared roll mode.');
      }
      return;
    }
    character.settings.rollQuery = mode;
    character.updatedAt = new Date().toISOString();
    try {
      await persist();
    } catch (error) {
      character.settings.rollQuery = previous;
      showRollToast(`Could not save the roll mode: ${error.message || error}`);
    }
    render();
  }));
}

function sheetResolvedClasses() {
  const classes = Array.isArray(character.classes) ? character.classes : [];
  return classes.map((classEntry, index) => {
    const entry = classEntry || {};
    const ref = entry.ref || {};
    const name = ref.name || '';
    const source = ref.source || '';
    const snapshot = ref.snapshot || entry.snapshot || null;
    const sourceMatch = compendiumClasses.find((option) => classOptionMatches(option, name, source));
    const matching = sourceMatch || compendiumClasses.find((option) => String(option.name || '').toLowerCase() === name.toLowerCase());
    const entity = snapshot || entry.entity || {};
    const slotProgression = normalizeSlotProgression(entity.slotProgression)
      || normalizeSlotProgression(entry.slotProgression)
      || normalizeSlotProgression(matching && matching.slotProgression)
      || null;
    return {
      ...entry,
      level: Math.max(0, Number(entry.level) || 0),
      entity: {
        ...entity,
        name,
        source,
        hd: { ...(entity.hd || {}), faces: classHitDiceFaces(entry, index) },
        casterProgression: matching?.casterProgression || entry.casterProgression || entity.casterProgression || undefined,
        spellcastingAbility: matching?.spellcastingAbility || entity.spellcastingAbility || undefined,
        ...(slotProgression ? { slotProgression } : {}),
      },
    };
  });
}

function bindLiveControls(previous, scroll) {
  const viewControls = '[data-page], [data-health-settings], [data-prof-tab], [data-feature-toggle], [data-feature-showhidden], [data-feature-post], [data-item-toggle], [data-spell-toggle], [data-spell-post], [data-roll-mode], [data-class-settings-jump]';
  const rollControls = '[data-roll-formula], [data-roll-damage], [data-roll-hit-die]';
  root.querySelectorAll('button, input, select, textarea').forEach(control => {
    if (control.dataset.rollLabel === 'Initiative') {
      control.addEventListener('click', () => live.roll());
    } else if (!control.matches(viewControls) && !control.matches(rollControls) &&
      !(control.dataset.path && live.canEdit(control.dataset.path.split('.')))) {
      control.disabled = true;
      control.title ||= 'Available in the standalone character creator.';
    }
  });
  restoreField(previous);
  window.scrollTo(scroll.x, scroll.y);
}

function render() {
  if (!character) return;
  const previous = focusedField();
  const scroll = { x: window.scrollX, y: window.scrollY };
  ensureInspirations(character);   // requirement 1: reserved bardic + heroic + user-added types
  ensureDeathSaves(character);     // requirement 3: 3-slot white/red/black tracks, sheet-core counts synced
  const d = derive(character, { classes: sheetResolvedClasses() });
  root.innerHTML = '';
  if (!EMBED) root.appendChild(toolbar());
  const sheet = el(`<div class="sheet sheet--page${page} ${EMBED ? 'sheet--embed' : ''}"></div>`);
  if (page === 1) sheet.appendChild(page1(d));
  else if (page === 2) sheet.appendChild(page2(d));
  else if (page === 3) sheet.appendChild(page3(d));
  else sheet.appendChild(page4(d));
  root.appendChild(sheet);
  bindInputs(root);
  bindViewControls();
  // click-to-roll: ability mods + skill names/mods (rolls in the compendium dice roller or VTT room chat)
  root.querySelectorAll('[data-roll-formula]').forEach((btn) => btn.addEventListener('click', () => {
    const label = btn.dataset.rollLabel || 'Check';
    if (btn.dataset.attackIndex != null) {
      const index = +btn.dataset.attackIndex;
      rollAttack(label, (character.attacks || [])[index] || {}, index);
      return;
    }
    if (btn.dataset.rollFullFormula) {
      rollCheck(label, 0, btn.dataset.rollMode, btn.dataset.rollKind, btn.dataset.rollFullFormula);
      return;
    }
    rollCheck(label, modFromCheckFormula(btn.dataset.rollFormula), btn.dataset.rollMode, btn.dataset.rollKind);
  }));
  // damage rolls (attacks tab): arbitrary dice expressions, damage type, and description
  root.querySelectorAll('[data-roll-damage]').forEach((btn) => btn.addEventListener('click', () => {
    rollDamage(btn.dataset.rollLabel || 'Damage', btn.dataset.rollDamage, {
      type: btn.dataset.rollDamageType || '',
      description: btn.dataset.rollDescription || '',
    });
  }));
  root.querySelectorAll('[data-roll-hit-die]').forEach((btn) => btn.addEventListener('click', () => {
    rollHitDie(Number(btn.dataset.rollHitDie));
  }));
  root.querySelectorAll('[data-roll-formula][data-auto-damage-formula]').forEach((btn) => btn.addEventListener('click', () => {
    if (character.settings.autoDamageRoll) rollDamage(btn.dataset.damageLabel || 'Damage', btn.dataset.autoDamageFormula);
  }));
  // spell name click: post the spell description, save DC, and damage to chat or the dice roller
  root.querySelectorAll('[data-spell-post]').forEach((btn) => btn.addEventListener('click', () => {
    const record = spellRecordByKey(btn.dataset.spellPost);
    if (!record) return;
    const sp = spellSnapshot(record);
    void postSpellInfo(record.name || sp.name || '(untitled spell)', sp);
  }));
  root.querySelectorAll('[data-feature-post]').forEach((btn) => btn.addEventListener('click', () => {
    const index = +btn.dataset.featurePost;
    const feature = Array.isArray(character.features) ? character.features[index] : null;
    if (!feature) return;
    void postFeatureInfo(feature.name || feature.snapshot?.name || '(untitled feature)', feature);
  }));
  root.querySelectorAll('[data-class-choice]').forEach((select) => select.addEventListener('change', () => {
    if (LIVE) return;
    setClassChoice(+select.dataset.classChoice, select.value);
  }));
  root.querySelector('[data-class-add]')?.addEventListener('click', () => {
    if (LIVE || !character) return;
    const classes = Array.isArray(character.classes) ? character.classes : (character.classes = []);
    classes.push(blankClass());
    classesChanged();
  });
  root.querySelectorAll('[data-class-remove]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character || !Array.isArray(character.classes)) return;
    const index = +btn.dataset.classRemove;
    if (index < 0 || index >= character.classes.length) return;
    character.classes.splice(index, 1);
    classesChanged();
  }));
  root.querySelectorAll('[data-class-caster]').forEach((select) => select.addEventListener('change', () => {
    if (LIVE || !character || !Array.isArray(character.classes)) return;
    const index = +select.dataset.classCaster;
    const classEntry = character.classes[index];
    const value = select.value;
    if (!classEntry || !CASTER_OVERRIDE_OPTIONS.some(([option]) => option === value)) return;
    classEntry.casterOverride = value || null;
    character.updatedAt = new Date().toISOString();
    void persist();
    render();
  }));
  root.querySelectorAll('[data-additional-spell-level-add]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character) return;
    const input = root.querySelector('[data-additional-spell-level-input]');
    if (!input) return;
    input.setCustomValidity('');
    const raw = input.value.trim();
    const level = Number(raw);
    if (!raw || !Number.isInteger(level) || level < 10 || level > 99) {
      input.setCustomValidity('Enter a whole spell level from 10 to 99.');
      input.reportValidity();
      return;
    }
    const list = additionalSpellLevelList();
    if (list.includes(level)) {
      input.setCustomValidity(`Spell level ${level} is already in the table.`);
      input.reportValidity();
      return;
    }
    character.spells = character.spells || {};
    list.push(level);
    character.spells.additionalSpellLevels = list.sort((a, b) => a - b);
    character.updatedAt = new Date().toISOString();
    void persist();
    render();
  }));
  root.querySelector('[data-additional-spell-level-input]')?.addEventListener('input', (event) => {
    event.target.setCustomValidity('');
  });
  root.querySelectorAll('[data-additional-spell-level-remove]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character) return;
    const level = Number(btn.dataset.additionalSpellLevelRemove);
    if (!Number.isInteger(level) || level < 10) return;
    character.spells = character.spells || {};
    character.spells.additionalSpellLevels = additionalSpellLevelList().filter((value) => value !== level);
    if (character.spells.additionalSlots && typeof character.spells.additionalSlots === 'object') {
      delete character.spells.additionalSlots[level];
    }
    if (character.spells.slots && typeof character.spells.slots === 'object') {
      delete character.spells.slots[level];
    }
    character.updatedAt = new Date().toISOString();
    void persist();
    render();
  }));
  root.querySelectorAll('[data-global-modifier-add]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character) return;
    const key = btn.dataset.globalModifierAdd;
    if (!GLOBAL_MODIFIER_KEYS.includes(key)) return;
    const list = globalModifierList(key);
    list.push({ id: `gm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, name: '', value: '', enabled: true });
    character.updatedAt = new Date().toISOString();
    void persist(); render();
  }));
  root.querySelectorAll('[data-global-modifier-remove]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character) return;
    const [key, rawIndex] = String(btn.dataset.globalModifierRemove || '').split('.');
    if (!GLOBAL_MODIFIER_KEYS.includes(key)) return;
    const list = globalModifierList(key);
    const index = +rawIndex;
    if (index < 0 || index >= list.length) return;
    list.splice(index, 1);
    character.updatedAt = new Date().toISOString();
    void persist(); render();
  }));
  root.querySelectorAll('[data-attack-modifier-add]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character || !Array.isArray(character.attacks)) return;
    const index = +btn.dataset.attackModifierAdd;
    const attack = character.attacks[index];
    if (!attack) return;
    if (!Array.isArray(attack.additionalBonuses)) attack.additionalBonuses = normalizeGlobalModifierList(attack.additionalBonuses || attack.extraBonuses || []);
    attack.additionalBonuses.push({ id: `am_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, name: '', value: '', enabled: true });
    character.updatedAt = new Date().toISOString();
    void persist(); render();
  }));
  root.querySelectorAll('[data-attack-modifier-remove]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character || !Array.isArray(character.attacks)) return;
    const [rawAttack, rawModifier] = String(btn.dataset.attackModifierRemove || '').split('.');
    const attack = character.attacks[+rawAttack];
    if (!attack || !Array.isArray(attack.additionalBonuses)) return;
    const index = +rawModifier;
    if (index < 0 || index >= attack.additionalBonuses.length) return;
    attack.additionalBonuses.splice(index, 1);
    character.updatedAt = new Date().toISOString();
    void persist(); render();
  }));
  root.querySelectorAll('[data-attack-damage-add]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character || !Array.isArray(character.attacks)) return;
    const index = +btn.dataset.attackDamageAdd;
    const attack = character.attacks[index];
    if (!attack) return;
    if (!Array.isArray(attack.damages)) attack.damages = attackDamageEntries(attack);
    attack.damages.push(blankAttackDamage());
    character.updatedAt = new Date().toISOString();
    void persist(); render();
  }));
  root.querySelectorAll('[data-attack-damage-remove]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character || !Array.isArray(character.attacks)) return;
    const [rawAttack, rawDamage] = String(btn.dataset.attackDamageRemove || '').split('.');
    const attack = character.attacks[+rawAttack];
    if (!attack) return;
    if (!Array.isArray(attack.damages)) attack.damages = attackDamageEntries(attack);
    const index = +rawDamage;
    if (index < 0 || index >= attack.damages.length) return;
    attack.damages.splice(index, 1);
    character.updatedAt = new Date().toISOString();
    void persist(); render();
  }));
  if (LIVE) {
    bindLiveControls(previous, scroll);
    return;
  }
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
  root.querySelectorAll('[data-resource-proficiency]').forEach((input) => input.addEventListener('change', () => {
    const i = +input.dataset.resourceProficiency;
    character.resources = Array.isArray(character.resources) ? character.resources : [];
    while (character.resources.length < i) {
      character.resources.push({ id: `res_${Date.now().toString(36)}_${character.resources.length}`, name: '', current: '', max: '', notes: '', resetOn: 'none' });
    }
    let resource = character.resources[i];
    if (!resource || typeof resource !== 'object') {
      resource = { id: `res_${Date.now().toString(36)}`, name: '', current: '', max: '', notes: '', resetOn: 'none' };
      character.resources[i] = resource;
    }
    resource.maxSource = input.checked ? 'proficiencyBonus' : null;
    character.updatedAt = new Date().toISOString();
    persist(); render();
  }));
  // attacks (page 1): settings toggle + delete + add, same pattern as resources
  root.querySelectorAll('[data-attack-settings]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character) return;
    toggleSet(attackUi.editing, btn.dataset.attackSettings); render();
  }));
  root.querySelectorAll('[data-attack-remove]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character) return;
    const i = +btn.dataset.attackRemove;
    const list = Array.isArray(character.attacks) ? character.attacks : [];
    if (i < 0 || i >= list.length) return;
    list.splice(i, 1); reindexSet(attackUi.editing, i);
    character.updatedAt = new Date().toISOString();
    persist(); render();
  }));
  const addAttackBtn = root.querySelector('[data-attack-add]');
  if (addAttackBtn) addAttackBtn.addEventListener('click', () => {
    character.attacks = Array.isArray(character.attacks) ? character.attacks : [];
    const idx = character.attacks.length;
    character.attacks.push(blankAttack());
    attackUi.editing.add(attackKey(idx));
    character.updatedAt = new Date().toISOString();
    persist(); render();
  });
  // spells (page 3): collapsible + settings
  root.querySelectorAll('[data-spell-settings]').forEach((btn) => btn.addEventListener('click', () => { toggleSet(spellUi.editing, btn.dataset.spellSettings); render(); }));
  root.querySelectorAll('[data-spell-class]').forEach((select) => select.addEventListener('change', () => {
    if (LIVE || !character) return;
    const [list, rawIndex] = select.dataset.spellClass.split('.');
    const spell = character.spells && character.spells[list] && character.spells[list][Number(rawIndex)];
    if (!spell) return;
    const selected = characterSpellClasses().find((entry) => entry.key === select.value) || null;
    spell.spellClass = selected ? selected.key : null;
    spell.spellcastingAbility = selected && selected.ability ? selected.ability : null;
    character.updatedAt = new Date().toISOString();
    void persist();
    render();
  }));
  root.querySelectorAll('[data-spell-remaining]').forEach((input) => {
    input.addEventListener('input', () => input.setCustomValidity(''));
    input.addEventListener('change', () => {
      if (LIVE || !character) return;
      const level = Number(input.dataset.spellRemaining);
      if (!Number.isInteger(level) || level < 1) return;
      const slot = (d.spellcasting.slots || []).find((entry) => entry && entry.level === level);
      if (!slot) return;
      input.setCustomValidity('');
      const total = Math.max(0, Number(slot.totalTracked ?? slot.total) || 0);
      const raw = input.value.trim();
      const remaining = Number(raw);
      if (raw === '' || !Number.isInteger(remaining) || remaining < 0) {
        input.setCustomValidity('Current spell slots must be a whole number of 0 or more.');
        input.reportValidity();
        return;
      }
      character.spells = character.spells || {};
      character.spells.slots = character.spells.slots || {};
      character.spells.slots[level] = { ...(character.spells.slots[level] || {}), used: total - remaining };
      character.updatedAt = new Date().toISOString();
      void persist();
      render();
    });
    input.addEventListener('wheel', (event) => {
      if (LIVE || input.disabled || document.activeElement !== input || event.deltaY === 0) return;
      event.preventDefault();
      const level = Number(input.dataset.spellRemaining);
      if (!Number.isInteger(level) || level < 1) return;
      const current = Number(input.value);
      if (!Number.isInteger(current)) return;
      const next = Math.max(0, current + (event.deltaY < 0 ? 1 : -1));
      if (next === current) return;
      input.value = String(next);
      input.dispatchEvent(new Event('change', { bubbles: true }));
      const replacement = root.querySelector(`[data-spell-remaining="${level}"]`);
      if (replacement && !replacement.disabled) replacement.focus({ preventScroll: true });
    }, { passive: false });
  });
  root.querySelectorAll('[data-spell-step]').forEach((btn) => btn.addEventListener('click', () => {
    if (LIVE || !character) return;
    const input = btn.closest('.spell-level__slot')?.querySelector('[data-spell-remaining]');
    if (!input || input.disabled) return;
    const level = Number(input.dataset.spellRemaining);
    if (!Number.isInteger(level) || level < 1) return;
    const current = Number(input.value);
    if (!Number.isInteger(current)) return;
    const next = Math.max(0, current + Number(btn.dataset.spellStep));
    if (next === current) return;
    input.value = String(next);
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }));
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
  root.querySelectorAll('[data-action="reset"]').forEach((b) => b.addEventListener('click', async () => { character = applyCharacterDefaults(await buildSampleCharacter()); if (campaignInput) campaignInput.value = ''; await storage.remove(); hpUndoStack = []; hpAdjustAmount = ''; await loadClassHitDice(); render(); await persist(); }));
  restoreField(previous);
  if (previous) window.scrollTo(scroll.x, scroll.y);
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

const CASTER_OVERRIDE_OPTIONS = [
  ['', 'Default'],
  ['quarter', 'quarter-caster'],
  ['third', 'third-caster'],
  ['half', 'half-caster'],
  ['two-thirds', 'two-thirds caster'],
  ['three-fourths', 'three-fourths caster'],
  ['full', 'full caster'],
  ['pact', 'pact caster'],
];

function classSettingsPanel(d, customAttributeRows = '') {
  const classes = Array.isArray(character.classes) ? character.classes : [];
  const canRemove = classes.length > 1;
  const rows = classes.map((classEntry, index) => {
    const ref = (classEntry && classEntry.ref) || {};
    const className = ref.name || '';
    const classSource = ref.source || '';
    const customClass = !!classEntry.customClass;
    const casterOverride = CASTER_OVERRIDE_OPTIONS.some(([value]) => value && value === classEntry?.casterOverride)
      ? classEntry.casterOverride : '';
    const level = Math.max(0, Math.trunc(Number(classEntry && classEntry.level) || 0));
    const hitDiceFaces = classHitDiceFaces(classEntry, index);
    const currentChoice = classOptionValue({ name: className, source: classSource });
    const options = [...compendiumClasses];
    if (!customClass && className && !options.some((option) => classOptionMatches(option, className, classSource))) {
      options.unshift({ name: className, source: classSource, faces: null });
    }
    const classField = customClass
      ? `<label class="f"><span class="f__label">Class</span>
          <input class="f__input" type="text" data-path="classes.${index}.ref.name" value="${esc(className)}" placeholder="Class name">
        </label>`
      : `<label class="f"><span class="f__label">Class</span>
          <select class="f__input" data-class-choice="${index}">
            <option value="" ${className ? '' : 'selected'}>${className ? '' : 'Select class'}</option>
            ${options.map((option) => `<option value="${esc(classOptionValue(option))}" ${classOptionValue(option) === currentChoice ? 'selected' : ''}>${esc(classOptionLabel(option))}</option>`).join('')}
          </select>
        </label>`;
    const hitDiceField = customClass
      ? `<label class="f"><span class="f__label">Hit dice</span>
          <input class="f__input num" type="number" min="2" max="100" step="1" data-path="classes.${index}.hitDiceFaces" value="${hitDiceFaces}">
        </label>`
      : `<div class="class-setting__hit-dice"><span class="f__label">Hit dice</span><span>d${hitDiceFaces}</span></div>`;
    return `
      <section class="class-setting${customClass ? ' class-setting--custom' : ''}" data-class-setting="${index}">
        ${classField}
        <label class="f"><span class="f__label">Level</span>
          <input class="f__input num" type="number" min="0" max="20" step="1" data-path="classes.${index}.level" value="${level}">
        </label>
        ${hitDiceField}
        <label class="f class-setting__caster"><span class="f__label">Caster progression</span>
          <select class="f__input" data-class-caster="${index}" aria-label="Caster progression override"${LIVE ? ' disabled' : ''}>
            ${CASTER_OVERRIDE_OPTIONS.map(([value, label]) => `<option value="${value}" ${casterOverride === value ? 'selected' : ''}>${label}</option>`).join('')}
          </select>
        </label>
        <label class="c class-setting__custom"><input type="checkbox" data-path="classes.${index}.customClass" ${customClass ? 'checked' : ''}><span>custom class</span></label>
        ${canRemove ? `<button type="button" class="rm class-setting__remove" data-class-remove="${index}" title="Remove class" aria-label="Remove class">x</button>` : ''}
      </section>`;
  }).join('');

  const spellcasting = d.spellcasting || {};
  const slotRows = additionalSpellSlotRows(spellcasting);
  const settings = character.settings || {};
  const enablingAdditionalLevels = !!(character.spells && character.spells.enableAdditionalSpellLevels);
  const nextAdditionalLevel = nextAdditionalSpellLevel();
  const abilityModifiers = ABILITIES.map((ability) => `
    <label class="sheet-setting__number">${ABILITY_NAME[ability]} modifier
      <input type="number" step="1" data-path="settings.abilityModifiers.${ability}" value="${esc(settings.abilityModifiers[ability] ?? 0)}">
    </label>`).join('');
  return `<div id="nat1-class-settings" class="class-settings-panel" aria-label="Class settings">
    <p class="muted">Class levels feed proficiency bonus, spell slots, hit dice, and other derived values.</p>
    <div class="class-settings-panel__hit-dice">
      ${check('Track hit dice per class', !!settings.hitDice?.trackPerClass, 'settings.hitDice.trackPerClass')}
      <label class="sheet-setting__number">Fallback hit die (used when class data is unavailable)
        <select data-path="settings.hitDice.fallbackFaces">
          ${[4, 6, 8, 10, 12, 20].map((faces) => `<option value="${faces}" ${Number(settings.hitDice?.fallbackFaces) === faces ? 'selected' : ''}>d${faces}</option>`).join('')}
        </select>
      </label>
    </div>
    <div class="class-settings-panel__list">
      ${rows || '<p class="muted">No classes yet.</p>'}
    </div>
    <button type="button" class="feature-add class-setting__add" data-class-add aria-label="Add class" title="Add class">+</button>
    <section class="class-settings-panel__section">
      <div class="section-title">PROFICIENCY BONUS</div>
      <div class="class-settings-panel__proficiency">
        <label class="sheet-setting__number">Proficiency bonus override (blank uses level-based bonus)
          <input type="number" min="0" max="20" step="1" data-path="settings.proficiencyBonus" value="${esc(settings.proficiencyBonus ?? '')}">
        </label>
        <span class="muted">Current: ${fmtMod(d.proficiencyBonus)}</span>
      </div>
    </section>
    <section class="class-settings-panel__section class-settings-panel__split">
      <div class="class-settings-panel__column">
        <div class="section-title">ADDITIONAL SPELL SLOTS</div>
        <p class="muted">Adds slots above the usual class logic.</p>
        ${check('Enable additional spell levels', enablingAdditionalLevels, 'spells.enableAdditionalSpellLevels', 'additional-spell-levels__enable')}
        ${enablingAdditionalLevels ? `<div class="additional-spell-levels__add">
          <label class="f additional-spell-levels__field"><span class="f__label">Add spell level</span>
            <input class="f__input num" type="number" min="10" max="99" step="1" data-additional-spell-level-input value="${nextAdditionalLevel}" aria-label="Spell level to add">
          </label>
          <button type="button" class="feature-add" data-additional-spell-level-add aria-label="Add spell level" title="Add spell level">+</button>
        </div>` : ''}
        <table class="slots class-setting__slots"><thead><tr><th>LEVEL</th><th>ADDITIONAL</th></tr></thead><tbody>${slotRows}</tbody></table>
      </div>
      <div class="class-settings-panel__column">
        <div class="section-title">ABILITY &amp; INITIATIVE</div>
        <div class="sheet-settings__grid">${abilityModifiers}</div>
        <section class="box box--attribute-settings add-attribute-window" aria-label="Add attribute">
          <div class="section-title">ADD ATTRIBUTE</div>
          <p class="muted">Adds a custom attribute with a matching saving throw.</p>
          <div class="custom-attribute-list">${customAttributeRows || '<p class="muted">No custom attributes yet.</p>'}</div>
          <div class="custom-add-row">
            <input type="text" data-add-custom-attribute-input placeholder="Custom attribute" aria-label="Custom attribute name">
            <button type="button" class="feature-add" data-add-custom-attribute aria-label="Add attribute" title="Add attribute">+</button>
          </div>
        </section>
        <div class="initiative-settings">
          <label>Initiative style
            <select data-path="settings.initiative.rollMode">
              <option value="normal" ${settings.initiative.rollMode === 'normal' ? 'selected' : ''}>Normal</option>
              <option value="advantage" ${settings.initiative.rollMode === 'advantage' ? 'selected' : ''}>Advantage</option>
              <option value="disadvantage" ${settings.initiative.rollMode === 'disadvantage' ? 'selected' : ''}>Disadvantage</option>
            </select>
          </label>
          <label class="sheet-setting__number">Initiative bonus
            <input type="text" data-path="settings.initiative.modifier" value="${esc(settings.initiative.modifier ?? '')}" placeholder="Number or dice script, e.g. 1d4 + 1" title="Initiative bonus: number or dice expression, e.g. 2 or 1d4 + 1">
          </label>
        </div>
        ${check('Add Dexterity to initiative', settings.initiative.addDex !== false, 'settings.initiative.addDex')}
      </div>
    </section>
  </div>`;
}

function additionalSpellLevelList() {
  const raw = character && character.spells ? character.spells.additionalSpellLevels : null;
  const levels = Array.isArray(raw) ? raw : [];
  const valid = levels
    .map((value) => Number(value))
    .filter((level) => Number.isInteger(level) && level >= 10 && level <= 99);
  return [...new Set(valid)].sort((a, b) => a - b);
}

function nextAdditionalSpellLevel() {
  const existing = new Set(additionalSpellLevelList());
  let level = 10;
  while (level <= 99 && existing.has(level)) level++;
  return level <= 99 ? level : '';
}

function additionalSpellSlotRows(s) {
  const extras = (character.spells && character.spells.additionalSlots) || {};
  const enablingAdditionalLevels = !!(character.spells && character.spells.enableAdditionalSpellLevels);
  const levels = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  if (enablingAdditionalLevels) levels.push(...additionalSpellLevelList());
  return levels.map((level) => {
    const additional = nonNegativeInteger(extras[level]);
    const remove = enablingAdditionalLevels && level > 9
      ? `<button type="button" class="rm additional-spell-levels__remove" data-additional-spell-level-remove="${level}" title="Remove spell level ${level}" aria-label="Remove spell level ${level}">x</button>`
      : '';
    return `<tr data-additional-slot-level="${level}"><td>${level}${remove}</td><td><input type="number" min="0" step="1" data-path="spells.additionalSlots.${level}" value="${additional}"></td></tr>`;
  }).join('');
}

function nonNegativeInteger(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

function classOptionValue(option) { return `${(option && option.name) || ''}|${(option && option.source) || ''}`; }
function classOptionLabel(option) { return `${(option && option.name) || ''}${option && option.source ? ` (${option.source})` : ''}`; }
function classOptionMatches(option, name, source) {
  return String((option && option.name) || '').toLowerCase() === String(name || '').toLowerCase()
    && String((option && option.source) || '').toLowerCase() === String(source || '').toLowerCase();
}

function setClassChoice(index, value) {
  const classEntry = character.classes[index];
  if (!classEntry || !value) return;
  const [name, source = ''] = value.split('|');
  const option = compendiumClasses.find((candidate) => classOptionValue(candidate) === value);
  classEntry.ref = { ...(classEntry.ref || {}), type: 'class', name, source, mode: 'reference', appended: (classEntry.ref && classEntry.ref.appended) || [] };
  classEntry.ref.key = `${name.toLowerCase()}|${source.toLowerCase()}`;
  classEntry.hitDiceFaces = null;
  classEntry.customClass = false;
  if (option && Number.isInteger(option.faces)) classEntry.hitDiceFaces = option.faces;
  if (option && option.casterProgression) classEntry.casterProgression = option.casterProgression;
  else delete classEntry.casterProgression;
  const slotProgression = normalizeSlotProgression(option && option.slotProgression);
  if (slotProgression) classEntry.slotProgression = slotProgression;
  else delete classEntry.slotProgression;
  classesChanged();
}

function classHitDiceFaces(classEntry, index) {
  const explicit = Number(classEntry && classEntry.hitDiceFaces);
  if (Number.isInteger(explicit) && explicit >= 2 && explicit <= 100) return explicit;
  const loaded = classHitDice.get(index);
  if (Number.isInteger(loaded) && loaded >= 2 && loaded <= 100) return loaded;
  return Number(character.settings && character.settings.hitDice && character.settings.hitDice.fallbackFaces) || 10;
}

function classDescriptionString() {
  const classes = Array.isArray(character.classes) ? character.classes : [];
  if (!classes.length) return 'No classes added.';
  return classes.map((c) => {
    const name = (c && c.ref && c.ref.name) || 'Unnamed class';
    const level = Math.max(0, Number(c && c.level) || 0);
    return `${name} ${level}`;
  }).join(' / ');
}

function classDescriptionHtml() {
  const classes = Array.isArray(character.classes) ? character.classes : [];
  if (!classes.length) return esc(classDescriptionString());
  return classes.map((c) => {
    const name = (c && c.ref && c.ref.name) || 'Unnamed class';
    const level = Math.max(0, Number(c && c.level) || 0);
    const icon = window.ClassIcons ? window.ClassIcons.iconFor(name, { size: 22 }) : '';
    return `<span class="classes-description__class">${icon}<span class="classes-description__text">${esc(name)} ${level}</span></span>`;
  }).join('<span class="classes-description__sep" aria-hidden="true"> / </span>');
}

function blankClass() {
  return {
    ref: { type: 'class', name: '', source: '', mode: 'reference', appended: [], key: '' },
    subclass: null,
    level: 1,
    appended: [],
    notes: '',
    hitDiceFaces: null,
    customClass: false,
    casterOverride: null,
  };
}

function classesChanged() {
  if (!character || LIVE) return;
  character.updatedAt = new Date().toISOString();
  capCurrentHp(character);
  void persist();
  render();
  void loadClassHitDice().then(render);
}

// ================= PAGE 1 =================
function page1(d) {
  // Requirement 2: shorten ability names to first 3 letters, slightly larger but still inside box
  const standardAbilities = ABILITIES.map((a) => {
    const label = `${ABILITY_NAME[a]} check`;
    const formula = checkFormula(d.mods[a]);
    return `
    <div class="ability">
      <button type="button" class="ability__roll rollable" data-roll-formula="${formula}" data-roll-full-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, d.mods[a]))}" aria-label="Roll ${esc(label)} (${formula})">
        <span class="ability__name">${ABILITY_LABEL[a]}</span>
        <span class="ability__mod">${fmtMod(d.mods[a])}</span>
      </button>
      <input class="ability__score" type="number" data-path="abilities.scores.${a}" value="${esc(d.scores[a])}" min="1" max="30">
    </div>`;
  }).join('');
  const customAbilities = (d.customAbilities || []).map((ability, i) => {
    const name = ability.name || 'Custom attribute';
    const label = `${name} check`;
    const mod = ability.mod ?? d.mods[ability.id] ?? 0;
    const formula = checkFormula(mod);
    return `
    <div class="ability ability--custom" data-custom-attribute="${esc(ability.id)}">
      <button type="button" class="ability__roll rollable" data-roll-formula="${formula}" data-roll-full-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, mod))}" aria-label="Roll ${esc(label)} (${formula})">
        <span class="ability__name" title="${esc(name)}">${esc(name)}</span>
        <span class="ability__mod">${fmtMod(mod)}</span>
      </button>
      <input class="ability__score" type="number" data-path="abilities.custom.${i}.score" value="${esc(ability.score)}" min="1" max="30" aria-label="${esc(name)} score">
    </div>`;
  }).join('');
  const abilities = standardAbilities + customAbilities;
  const showGlobalModifiers = character.settings.showGlobalModifiers || {};
  const saveOptions = showGlobalModifiers.savingThrow
    ? `<div class="save-options">${globalModifierEditor('savingThrow', 'Saving throw modifier')}</div>`
    : '';

  const saves = ABILITIES.map((a) => {
    const label = `${ABILITY_NAME[a]} saving throw`;
    const mod = d.savingThrows[a].mod;
    const formula = saveCheckFormulaWithGlobal(mod, a);
    return `
    <div class="save">
      ${stateCircle(proficiencyState(d.savingThrows[a].proficient, d.savingThrows[a].expertise), 'save-circle', a, `${ABILITY_NAME[a]} saving throw`)}
      <button type="button" class="save__name rollable" data-roll-formula="${checkFormula(mod)}" data-roll-full-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, mod))}" aria-label="Roll ${esc(label)} (${formula})">${ABILITY_NAME[a]}</button>
      <button type="button" class="save__mod rollable" data-roll-formula="${checkFormula(mod)}" data-roll-full-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, mod))}" aria-label="Roll ${esc(label)} (${formula})">${fmtMod(mod)}</button>
    </div>`;
  }).join('');

  const customSaves = (d.customSavingThrows || []).map((cs, i) => {
    const name = cs.name || 'Custom saving throw';
    const label = `${name} saving throw`;
    const sourceIndex = Number.isInteger(cs.sourceIndex) ? cs.sourceIndex : i;
    const key = cs.key || customSaveKey(cs, sourceIndex);
    const mod = cs.mod ?? 0;
    const formula = saveCheckFormulaWithGlobal(mod, key);
    return `
    <div class="save custom-save">
      ${stateCircle(proficiencyState(!!cs.proficient, !!cs.expertise), 'custom-save-circle', sourceIndex, name)}
      <button type="button" class="save__name rollable" data-roll-formula="${checkFormula(mod)}" data-roll-full-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, mod))}" aria-label="Roll ${esc(label)} (${formula})">${esc(name)}</button>
      <button type="button" class="save__mod rollable" data-roll-formula="${checkFormula(mod)}" data-roll-full-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, mod))}" aria-label="Roll ${esc(label)} (${formula})">${fmtMod(mod)}</button>
    </div>`;
  }).join('');

  const skills = SKILLS.map((s) => {
    const sk = d.skills.find((x) => x.id === s.id);
    const label = `${s.name} check`;
    const formula = skillCheckFormulaWithGlobal(sk.mod, s.id);
    return `
    <div class="skill">
      ${stateCircle(proficiencyState(sk.proficient, sk.expertise), 'skill-circle', s.id, s.name)}
      <button type="button" class="skill__name rollable" data-roll-formula="${skillCheckFormula(sk.mod, s.id)}" data-roll-full-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, sk.mod))}" aria-label="Roll ${esc(label)} (${formula})">${s.name}</button>
      ${abilityDropdown(sk, d)}
      <button type="button" class="skill__mod rollable" data-roll-formula="${skillCheckFormula(sk.mod, s.id)}" data-roll-full-formula="${formula}" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" title="${esc(rollTitle(label, sk.mod))}" aria-label="Roll ${esc(label)} (${formula})">${fmtMod(sk.mod)}</button>
    </div>`;
  }).join('');

  const customSkills = (d.proficiencies.customSkills || []).map((cs, i) => {
    const customMod = customSkillMod(cs, d, i);
    const customLabel = `${cs.name || 'Custom skill'} check`;
    const key = customSkillKey(cs, i);
    const formula = skillCheckFormulaWithGlobal(customMod, key);
    return `
    <div class="skill custom-skill">
      ${stateCircle(proficiencyState(!!cs.proficient, !!cs.expertise), 'custom-skill-circle', i, cs.name || 'Custom skill')}
      <input class="skill__name custom-name" type="text" data-path="proficiencies.customSkills.${i}.name" value="${esc(cs.name || '')}" placeholder="custom skill" aria-label="Custom skill name">
      <select class="ability-select" data-path="proficiencies.customSkills.${i}.ability" aria-label="${esc(cs.name || 'Custom skill')} ability">${abilityOptionsHtml(d, cs.ability || 'str')}</select>
      <button type="button" class="skill__mod rollable" data-roll-formula="${skillCheckFormula(customMod, key)}" data-roll-full-formula="${formula}" data-roll-key="${esc(customLabel)}" data-roll-label="${esc(customLabel)}" title="${esc(rollTitle(customLabel, customMod))}" aria-label="Roll ${esc(customLabel)} (${formula})">${fmtMod(customMod)}</button>
      <button type="button" class="rm" data-remove-custom="${i}" title="remove">x</button>
    </div>`;
  }).join('');
  const skillOptions = `
    <div class="skill-options">
      ${showGlobalModifiers.skill ? globalModifierEditor('skill', 'Skill modifier') : ''}
    </div>`;
  const sensesList = SENSES.map(({ key, name }) => {
    const entry = (character.senses && character.senses[key]) || {};
    const state = entry.state || 'white';
    return `
    <div class="sense">
      ${stateCircle(state, 'sense-circle', key, name)}
      <span class="sense__name">${esc(name)}</span>
      <input class="sense__value" type="number" min="0" step="1" data-path="senses.${key}.value" value="${esc(entry.value ?? '')}" placeholder="ft" aria-label="${esc(name)} range in feet" title="${esc(name)} range in feet">
    </div>`;
  }).join('');

  const realResourceCount = (character.resources || []).length;
  const resources = d.resources.map((r, i) => {
    const key = String(i);
    const editing = resourceUi.editing.has(key);
    const isReal = i < realResourceCount;   // backed by character.resources (vs padded empty slot)
    const usesProficiency = r.maxSource === 'proficiencyBonus';
    const usesClassLevel = r.maxSource === 'classLevel';
    const usesCharacterLevel = r.maxSource === 'characterLevel';
    const usesLevelScaling = usesClassLevel || usesCharacterLevel;
    const maxTitle = usesProficiency
      ? "Max equals the character's proficiency bonus"
      : usesClassLevel
        ? 'Max scales with the class level'
        : usesCharacterLevel
          ? 'Max scales with character level'
          : '';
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
        <input type="number" data-path="resources.${i}.max" value="${esc(r.max ?? '')}" placeholder="max" class="num"${usesProficiency || usesLevelScaling ? ` disabled aria-disabled="true" title="${esc(maxTitle)}"` : ''}>
      </div>
      ${editing ? `
        ${usesLevelScaling ? `<span class="resource__proficiency">${usesClassLevel ? 'max scales with class level' : 'max scales with character level'}</span>` : `
        <label class="c resource__proficiency" title="Max equals the character's proficiency bonus">
          <input type="checkbox" data-resource-proficiency="${key}" ${usesProficiency ? 'checked' : ''}>
          <span>use proficiency</span>
        </label>`}
        <label class="resource__reset" title="Short-rest resources also reset on a long rest">
          Reset on
          <select data-path="resources.${i}.resetOn" aria-label="Resource reset timing">
            <option value="none" ${r.resetOn === 'none' ? 'selected' : ''}>Never</option>
            <option value="short" ${r.resetOn === 'short' ? 'selected' : ''}>Short rest</option>
            <option value="long" ${r.resetOn === 'long' ? 'selected' : ''}>Long rest</option>
            <option value="dawn" ${r.resetOn === 'dawn' ? 'selected' : ''}>Dawn</option>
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
        <div class="f classes-description">
          <span class="f__label">CLASSES</span>
          <div class="classes-description__value" aria-label="Classes">${classDescriptionHtml()}</div>
        </div>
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
              <div class="box"><div class="section-title">SAVING THROWS</div>${saves}${customSaves}${saveOptions}</div>
              <div class="box"><div class="section-title">SKILLS</div><div class="skills">${skills}</div>${skillOptions}</div>
              <div class="box passive-perception-box"><div class="section-title">PASSIVE PERCEPTION</div><div class="passive-perception__value">${d.passivePerception}</div></div>
              <div class="box senses-box"><div class="section-title">SENSES</div><div class="senses-list">${sensesList}</div></div>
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
          <div class="combat__item"><span class="f__label">ARMOR CLASS</span>${numField('', d.ac.value, 'derivedOverrides.ac', `class="ac-in" placeholder="${10 + d.mods.dex}"`)}
            ${character.settings.showGlobalModifiers.armorClass ? `<input class="combat__modifier" type="number" step="1" data-path="settings.globalModifiers.armorClass" value="${esc(character.settings.globalModifiers.armorClass ?? 0)}" aria-label="Global armor class modifier" title="Global armor class modifier">` : ''}
          </div>
          <div class="combat__item"><span class="f__label">INITIATIVE</span>${numField('', d.initiative, 'derivedOverrides.initiative', `class="ac-in" placeholder="${d.mods.dex}"`)}
            <button type="button" class="initiative-roll rollable" data-roll-formula="${checkFormula(d.initiative)}" data-roll-full-formula="${checkFormulaWithExpressions(d.initiative, character.settings.initiative.modifier)}" data-roll-label="Initiative" data-roll-mode="${esc(character.settings.initiative.rollMode)}" title="Roll initiative (${checkFormulaWithExpressions(d.initiative, character.settings.initiative.modifier)})">Roll</button>
          </div>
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
            <button type="button" class="hp-settings" data-health-settings aria-expanded="${healthSettingsOpen ? 'true' : 'false'}" aria-label="Health settings" title="Health settings"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M12 8a4 4 0 100 8 4 4 0 000-8zm8.94 4a7.06 7.06 0 00-.06-.9l1.9-1.48-1.9-3.29-2.24.95a6.94 6.94 0 00-1.55-.9l-.34-2.39h-3.78l-.34 2.39a6.94 6.94 0 00-1.55.9l-2.24-.95-1.9 3.29 1.9 1.48a7.06 7.06 0 000 1.8l-1.9 1.48 1.9 3.29 2.24-.95c.46.38.99.68 1.55.9l.34 2.39h3.78l.34-2.39c.56-.22 1.09-.52 1.55-.9l2.24.95 1.9-3.29-1.9-1.48c.04-.3.06-.6.06-.9z" fill="currentColor"/></svg></button>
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
            <label class="hp__field"><input class="hp__big" type="number" data-path="hp.current" value="${esc(d.hp.current ?? '')}" aria-label="Current hit points"><span class="f__label hp__under">current</span></label>
            <label class="hp__field"><input class="hp__big" type="number" data-path="hp.temp" value="${esc(d.hp.temp ?? 0)}" aria-label="Temporary hit points"><span class="f__label hp__under">temp</span></label>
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
          <div class="hp__row class-settings-summary">
            <button type="button" class="f__label class-settings-open" data-class-settings-jump title="Go to class settings on the Settings page">CLASS SETTINGS</button>
            <span class="hd">${d.hp.hitDiceTotal}</span><span class="f__label">Total hit dice</span>
          </div>
          ${hitDiceMarkup()}
          <div class="hp__row hp__row--death">${deathSavesCircles(SUN_SVG,'successSlots', d.deathSaves.successSlots || normSlots(null, d.deathSaves.successes), 'Success')}${deathSavesCircles(SKULL_SVG,'failureSlots', d.deathSaves.failureSlots || normSlots(null, d.deathSaves.failures), 'Failure')}
            <button type="button" class="death-save-roll rollable" data-roll-formula="${checkFormula(numericModifierTotal(character.settings.globalModifiers.deathSave))}" data-roll-full-formula="${checkFormulaWithGlobal(numericModifierTotal(character.settings.globalModifiers.deathSave), 'deathSave')}" data-roll-label="Death saving throw" title="Roll death saving throw">Roll</button>
          </div>
          ${character.settings.showGlobalModifiers.deathSave ? globalModifierEditor('deathSave', 'Global death save modifier') : ''}
        </div>

        <div class="box attacks"><div class="section-title">ATTACKS</div>
          ${attacksBlock()}
        </div>

        <div class="box"><div class="section-title">EQUIPMENT</div>
          <div class="currency">${['cp','sp','ep','gp','pp'].map((c) => `<label class="cur"><span>${c.toUpperCase()}</span><input type="number" data-path="currency.${c}" value="${esc(d.currency[c] || 0)}"></label>`).join('')}</div>
          ${itemsList(d)}
        </div>
      </div>

      <!-- ===== COLUMN 3 ===== -->
      <div class="col col3">
        ${character.settings.shortLongRest !== false ? `<div class="rests">
          <button type="button" class="rest-btn" data-rest="short">Short Rest</button>
          <button type="button" class="rest-btn" data-rest="long">Long Rest</button>
          <button type="button" class="rest-btn" data-rest="dawn">Dawn</button>
        </div>` : ''}
        <div class="section-title">OTHER RESOURCES</div>
        ${resourcesBlock}
        <div class="box tall-features">${featuresList(d)}</div>
      </div>
    </div>

    ${flags}
  `);
}

function abilityDropdown(sk, d = null) {
  return `<select class="ability-select" data-path="proficiencies.skillAbilityOverrides.${sk.id}" title="governing ability" aria-label="${esc(sk.name || sk.id)} governing ability">
    ${abilityChoiceOptions(d, sk.ability).map(({ value, label }) => `<option value="${esc(value)}" ${sk.ability === value ? 'selected' : ''} ${value === sk.originalAbility ? 'class="orig"' : ''}>${esc(label)}</option>`).join('')}
  </select>`;
}

function customSkillMod(cs, d, index = 0) {
  const requested = cs.ability || 'str';
  const ab = Object.prototype.hasOwnProperty.call(d.mods, requested) ? requested : 'str';
  const base = d.mods[ab] ?? 0;
  const proficient = !!cs.proficient || !!cs.expertise;
  const proficiency = cs.expertise ? 2 * d.proficiencyBonus : (proficient ? d.proficiencyBonus : (character.proficiencies.jackOfAllTrades ? Math.floor(d.proficiencyBonus / 2) : 0));
  const bonusRaw = Number(character.proficiencies.skillBonus);
  const bonus = Number.isFinite(bonusRaw) ? bonusRaw : 0;
  const customBonus = skillBonusNumeric(skillCustomBonus(customSkillKey(cs, index)));
  return base + proficiency + bonus + customBonus + numericModifierTotal(character.settings.globalModifiers.skill);
}

// ================= PAGE 2 (Background) =================
function pagedBioWindow(label, windowKey, pages, index, pageAttr, navAttr) {
  const idx = Math.max(0, Math.min(index, pages.length - 1));
  return `<div class="backstory-window" data-bio-window="${windowKey}">
    <div class="f f--area">
      <label>${label}</label>
      <textarea ${pageAttr}="${idx}" aria-label="${label}">${esc(pages[idx] || '')}</textarea>
      <div class="backstory-pager">
        <button type="button" class="backstory-pager__btn" ${navAttr}="prev" ${idx === 0 ? 'disabled' : ''} title="Previous page" aria-label="${label} previous page">&larr;</button>
        <span class="backstory-pager__count">Page ${idx + 1} of ${pages.length}</span>
        <button type="button" class="backstory-pager__btn" ${navAttr}="next" ${idx >= pages.length - 1 ? 'disabled' : ''} title="Next page" aria-label="${label} next page">&rarr;</button>
        <button type="button" class="backstory-pager__btn" ${navAttr}="add" title="Add page" aria-label="${label} add page">+</button>
      </div>
    </div>
  </div>`;
}

function page2(d) {
  const id = character.identity || {};
  const backstoryPages = Array.isArray(id.backstoryPages) && id.backstoryPages.length ? id.backstoryPages : [id.backstory || ''];
  backstoryPageIndex = Math.max(0, Math.min(backstoryPageIndex, backstoryPages.length - 1));
  const campaignNotesPages = Array.isArray(id.campaignNotesPages) && id.campaignNotesPages.length ? id.campaignNotesPages : [id.campaignNotes || ''];
  campaignNotesPageIndex = Math.max(0, Math.min(campaignNotesPageIndex, campaignNotesPages.length - 1));
  return el(`
  <div class="page2">
    <div class="hrow">${field('CHARACTER NAME', character.name, 'name', 'class="charname"')}</div>
    ${pageNav(2)}
    <div class="grid2 bio-images">
      <div class="f f--img">
        <label>CHARACTER PORTRAIT</label>
        <div class="img-box">
          ${id.portrait ? `<img src="${esc(id.portrait)}" alt="Character Portrait" class="img-box__preview" /><button type="button" class="img-box__clear" data-img-clear="identity.portrait" title="Remove portrait">&times;</button>` : '<span class="img-box__empty">No portrait</span>'}
          <input type="file" accept="image/*" data-img-upload="identity.portrait" class="img-box__input" />
        </div>
      </div>
      <div class="f f--img">
        <label>CHARACTER TOKEN</label>
        <div class="img-box">
          ${id.token ? `<img src="${esc(id.token)}" alt="Character Token" class="img-box__preview" /><button type="button" class="img-box__clear" data-img-clear="identity.token" title="Remove token">&times;</button>` : '<span class="img-box__empty">No token</span>'}
          <input type="file" accept="image/*" data-img-upload="identity.token" class="img-box__input" />
        </div>
      </div>
    </div>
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
      <div>${area('CHARACTER APPEARANCE', id.appearance, 'identity.appearance', 'class="tall"')}${area('TREASURE', id.treasure, 'identity.treasure', 'class="tall"')}</div>
      <div>${area('ALLIES & ORGANIZATIONS', id.alliesOrganizations, 'identity.alliesOrganizations', 'class="tall"')}${area('ADDITIONAL FEATURES & TRAITS', id.additionalFeaturesTraits, 'identity.additionalFeaturesTraits', 'class="tall"')}</div>
    </div>
    <!-- moved here from Stats page -->
    <div class="grid2">
      <div>${area('PERSONALITY TRAITS', id.personalityTraits, 'identity.personalityTraits', 'class="tall"')}${area('IDEALS', id.ideals, 'identity.ideals', 'class="tall"')}</div>
      <div>${area('BONDS', id.bonds, 'identity.bonds', 'class="tall"')}${area('FLAWS', id.flaws, 'identity.flaws', 'class="tall"')}</div>
    </div>
    <div class="grid2 backstory-split">
      ${pagedBioWindow('CHARACTER BACKSTORY', 'backstory', backstoryPages, backstoryPageIndex, 'data-backstory-page', 'data-backstory-nav')}
      ${pagedBioWindow('CAMPAIGN NOTES', 'campaign-notes', campaignNotesPages, campaignNotesPageIndex, 'data-campaign-notes-page', 'data-campaign-notes-nav')}
    </div>
    <div class="flags">${(d.flags||[]).length ? '' : ''}</div>
  </div>`);
}

// ================= PAGE 3 (Spells) =================
function page3(d) {
  const s = d.spellcasting;
  const spellClasses = characterSpellClasses();
  const seenClassNames = new Set();
  const classOptionList = spellClasses.filter((entry) => {
    if (seenClassNames.has(entry.name)) return false;
    seenClassNames.add(entry.name);
    return true;
  });
  const currentClass = s.spellcastingClass || '';
  const classFallback = currentClass && !classOptionList.some((entry) => entry.name === currentClass)
    ? `<option value="${esc(currentClass)}" selected>${esc(currentClass)}</option>`
    : '';
  const classOptions = classOptionList
    .map((entry) => `<option value="${esc(entry.name)}"${currentClass === entry.name ? ' selected' : ''}>${esc(entry.label)}</option>`)
    .join('');
  const currentAbility = (s.spellcastingAbility || '').toLowerCase();
  const abilityOptions = `<option value=""${currentAbility ? '' : ' selected'}>—</option>`
    + ABILITIES.map((ability) => `<option value="${ability}"${currentAbility === ability ? ' selected' : ''}>${ABILITY_LABEL[ability]}</option>`).join('');
  return el(`
  <div class="page3">
    <div class="spellcast-top">
      <div class="sc-left">
        <label class="f sc-class"><span class="f__label">SPELLCASTING CLASS</span><select class="f__input" data-path="spells.spellcastingClass"><option value=""${currentClass ? '' : ' selected'}>—</option>${classFallback}${classOptions}</select></label>
        <label class="f sc-ability"><span class="f__label">SPELLCASTING ABILITY</span><select class="f__input" data-path="spells.spellcastingAbility">${abilityOptions}</select></label>
      </div>
      <div class="sc-right">
        <div class="box stat"><span class="f__label">SPELL SAVE DC</span><div class="big">${esc(appendDiceExpressions(String(s.spellSaveDC), character.settings.globalModifiers.spellSaveDc))}</div></div>
        <div class="box stat"><span class="f__label">SPELL ATTACK BONUS</span>
          <button type="button" class="big rollable" data-roll-formula="${checkFormula(s.spellAttackBonus)}" data-roll-full-formula="${checkFormulaWithGlobal(s.spellAttackBonus, 'magicAttack')}" data-roll-label="Spell attack" title="Roll spell attack (${checkFormulaWithGlobal(s.spellAttackBonus, 'magicAttack')})">${fmtMod(s.spellAttackBonus)}</button>
        </div>
      </div>
      <div class="spellcast-modifiers">
        ${character.settings.showGlobalModifiers.spellSaveDc ? globalModifierEditor('spellSaveDc', 'Spell save DC modifier') : ''}
        ${character.settings.showGlobalModifiers.magicAttack ? globalModifierEditor('magicAttack', 'Magic attack modifier') : ''}
      </div>
    </div>
    ${pageNav(3)}
    ${s.hasSpellcasting ? '' : '<p class="muted">This character has no spellcasting class; slots are not derived.</p>'}
    <div class="box spells-known"><div class="section-title">SPELLS KNOWN / PREPARED</div>${spellsByLevel(s)}</div>
  </div>`);
}

// ---- spells known/prepared: split by spell level; each spell collapsible + settings ----
const SPELL_LEVEL_LABELS = ['Cantrip', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
const SPELL_SCHOOL_NAMES = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation', P: 'Psionic', X: 'Custom', O: 'Other' };
let spellUi = { expanded: new Set(), editing: new Set() };

function spellSnapshot(k) { return (k && k.snapshot && typeof k.snapshot === 'object') ? k.snapshot : (k || {}); }

function spellLevelLabel(level) {
  if (level === 0) return 'Cantrip';
  if (level >= 1 && level <= 9) return SPELL_LEVEL_LABELS[level];
  const lastTwo = level % 100;
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[level % 10] || 'th');
  return `${level}${suffix}`;
}

function spellLevelOf(k) {
  const sp = spellSnapshot(k);
  const lvl = k.level ?? sp.level;
  const n = Number(lvl);
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : null;
}

function spellSlotSummary(s, level) {
  if (level === 0) return { total: null, remaining: null };
  const slots = Array.isArray(s.slots) ? s.slots : [];
  const slot = slots.find((entry) => entry && entry.level === level) || {};
  const additional = nonNegativeInteger(slot.additional);
  const total = Number(slot.totalTracked ?? ((Number(slot.classTotal) || 0) + additional)) || 0;
  const used = Number(slot.used) || 0;
  return { total, remaining: Math.max(0, total - used) };
}

function spellsByLevel(s) {
  const known = (Array.isArray(s.known) ? s.known : []);
  const prepared = (Array.isArray(s.prepared) ? s.prepared : []);
  // keep real known-array indices for data-path editing; prepared entries flagged
  const entries = [
    ...known.map((k, i) => ({ k, idx: i, list: 'known' })),
    ...prepared.map((k, i) => ({ k, idx: i, list: 'prepared' })),
  ];
  const groups = new Map();
  for (const e of entries) {
    const lvl = spellLevelOf(e.k);
    const key = lvl == null ? 'other' : lvl;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const levels = new Set();
  for (let level = 0; level <= 9; level++) levels.add(level);
  if (character.spells && character.spells.enableAdditionalSpellLevels) {
    for (const level of additionalSpellLevelList()) levels.add(level);
    for (const slot of (Array.isArray(s.slots) ? s.slots : [])) {
      const level = Number(slot && slot.level);
      if (Number.isInteger(level) && level > 9) levels.add(level);
    }
  }
  for (const key of groups.keys()) if (typeof key === 'number') levels.add(key);
  const renderLevel = (level) => {
    const label = spellLevelLabel(level);
    const { total, remaining } = spellSlotSummary(s, level);
    const totalText = total == null ? '—' : String(total);
    const remainingText = remaining == null ? '—' : String(remaining);
    const headerLabel = total == null
      ? `${label}: no spell slots`
      : `${label}: ${totalText} slots total, ${remainingText} slots remaining`;
    return `
    <div class="spell-level" data-spell-level="${level}">
      <div class="spell-level__header" role="group" aria-label="${esc(headerLabel)}">
        <span class="spell-level__name">${esc(label)}</span>
        <span class="spell-level__total" title="Slots total">${esc(totalText)}</span>
        ${level === 0
          ? `<span class="spell-level__remaining" title="Slots remaining">${esc(remainingText)}</span>`
          : `<span class="spell-level__slot">
              <span class="spell-level__slot-stepper">
                <button type="button" class="spell-level__slot-step" data-spell-step="1" data-spell-step-level="${level}" tabindex="-1" aria-label="Increase ${esc(label)} current spell slots" title="Increase current spell slots"${LIVE ? ' disabled' : ''}>▲</button>
                <button type="button" class="spell-level__slot-step" data-spell-step="-1" data-spell-step-level="${level}" tabindex="-1" aria-label="Decrease ${esc(label)} current spell slots" title="Decrease current spell slots"${LIVE ? ' disabled' : ''}>▼</button>
              </span>
              <input class="spell-level__slot-input" type="number" min="0" step="1" data-spell-remaining="${level}" value="${esc(remainingText)}" aria-label="${esc(label)} current spell slots" title="${LIVE ? 'Current spell slots (read-only in shared view)' : 'Current spell slots'}"${LIVE ? ' disabled' : ''}>
            </span>`}
      </div>
      ${(groups.get(level) || []).map((e) => spellEntry(e.k, e.idx, e.list)).join('')}
    </div>`;
  };
  const extraLevels = [...levels].filter((level) => level > 9).sort((a, b) => a - b);
  const columnLevels = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [8, 9, ...extraLevels],
  ];
  const columns = columnLevels.map((column, index) => `
    <div class="spell-column" data-spell-column="${index}">
      ${column.map(renderLevel).join('')}
    </div>`).join('');
  const otherEntries = groups.get('other') || [];
  const other = otherEntries.length ? `
    <div class="spell-level spell-level--other">
      <div class="spell-level__header" role="group" aria-label="Other spell levels">
        <span class="spell-level__name">Other</span>
      </div>
      ${otherEntries.map((e) => spellEntry(e.k, e.idx, e.list)).join('')}
    </div>` : '';
  const empty = entries.length ? '' : '<p class="muted">No spells added.</p>';
  return `<div class="spell-levels">${columns}</div>${other}${empty}`;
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
  return `
  <section class="spell${expanded ? ' is-expanded' : ''}${editing ? ' is-editing' : ''}" data-spell-key="${key}">
    <div class="spell__header">
      ${stateCircle(state, 'spell-circle', key, `${name} tracking state`)}
      <button type="button" class="spell__toggle" data-spell-toggle="${key}" aria-expanded="${expanded ? 'true' : 'false'}" aria-label="${expanded ? 'Collapse' : 'Expand'} ${esc(name)} details" title="${expanded ? 'Collapse' : 'Expand'} details">
        <span class="spell__chevron" aria-hidden="true">${expanded ? '▾' : '▸'}</span>
      </button>
      <button type="button" class="spell__name rollable" data-spell-post="${key}" title="Post ${esc(name)}" aria-label="Post ${esc(name)}">
        <span class="spell__title">${esc(name)}</span>
        ${source ? `<span class="spell__subtitle">${esc(source)}</span>` : ''}
      </button>
      <div class="spell__actions">
        <button type="button" class="spell__info" data-spell-toggle="${key}" aria-expanded="${expanded ? 'true' : 'false'}" aria-label="Spell info" title="Spell info"><span class="spell__info-glyph" aria-hidden="true">i</span></button>
        ${expanded ? `<button type="button" class="spell__settings${editing ? ' is-active' : ''}" data-spell-settings="${key}" aria-pressed="${editing ? 'true' : 'false'}" aria-label="Spell settings" title="Spell settings">⚙</button>` : ''}
        ${editing ? `<button type="button" class="spell__remove" data-spell-remove="${key}" data-spell-list="${list}" data-spell-idx="${idx}" aria-label="Delete spell" title="Delete spell">${TRASH_SVG}</button>` : ''}
      </div>
    </div>
    ${expanded ? (editing ? spellSettings(k, sp, basePath, snapPath, key, list, idx, name) : spellInfo(sp)) : ''}
  </section>`;
}

function characterSpellClasses() {
  return sheetResolvedClasses().map((classEntry, index) => {
    const ref = (classEntry && classEntry.ref) || {};
    const entity = (classEntry && classEntry.entity) || {};
    const name = String(ref.name || entity.name || '').trim();
    if (!name) return null;
    const source = String(ref.source || entity.source || '').trim();
    const ability = typeof entity.spellcastingAbility === 'string'
      ? entity.spellcastingAbility.toLowerCase()
      : '';
    return {
      index,
      name,
      key: classOptionValue({ name, source }),
      label: classOptionLabel({ name, source }),
      ability: ABILITIES.includes(ability) ? ability : '',
    };
  }).filter(Boolean);
}

function spellAbility(value) {
  const ability = typeof value === 'string' ? value.toLowerCase() : '';
  return ABILITIES.includes(ability) ? ability : '';
}

function spellSelectOptions(options, selected) {
  const list = options.map(([value, label]) => [String(value), label]);
  const current = selected == null ? '' : String(selected);
  if (current && !list.some(([value]) => value === current)) list.push([current, current]);
  return list.map(([value, label]) =>
    `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`).join('');
}

function spellSettings(spell, sp, basePath, snapPath, key, list, idx, name) {
  const comp = (sp.components && typeof sp.components === 'object') ? sp.components : {};
  const mText = typeof comp.mText === 'string' ? comp.mText : componentMaterialText(comp.m);

  const spellClasses = characterSpellClasses();
  const savedClass = typeof spell.spellClass === 'string' ? spell.spellClass : '';
  const selectedClass = spellClasses.find((entry) => entry.key === savedClass) || null;
  const currentAbility = spellAbility(spell.spellcastingAbility) || (selectedClass ? selectedClass.ability : '');
  const unknownClass = savedClass && !selectedClass
    ? `<option value="${esc(savedClass)}" selected>${esc(savedClass.replace('|', ' (').replace(/\|$/, '') + (savedClass.includes('|') ? ')' : ''))}</option>`
    : '';

  const castingTimeValue = spellCastingTimeText(sp);
  const rangeValue = spellRangeText(sp);
  const durationValue = spellDurationText(sp);
  const descriptionValue = spellDescriptionText(sp);
  const concentrationValue = spellConcentration(sp);
  const schoolOptions = Object.entries(SPELL_SCHOOL_NAMES).filter(([school]) => school !== 'O' && school !== 'X');

  return `
  <div class="spell__edit">
    <div class="spell__setting">
      <span class="f__label">CLASS</span>
      <div class="spell__controls">
        <select class="spell__input spell__select" data-spell-class="${esc(key)}" aria-label="Spell class"${LIVE ? ' disabled' : ''}>
          <option value=""${savedClass ? '' : ' selected'}>Default</option>
          ${unknownClass}
          ${spellClasses.map((entry) => `<option value="${esc(entry.key)}"${entry.key === savedClass ? ' selected' : ''}>${esc(entry.label)}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="spell__setting">
      <span class="f__label">SPELLCASTING ABILITY</span>
      <div class="spell__controls">
        <select class="spell__input spell__select" data-path="${basePath}.spellcastingAbility" aria-label="Spellcasting ability"${LIVE ? ' disabled' : ''}>
          <option value=""${currentAbility ? '' : ' selected'}>Default</option>
          ${ABILITIES.map((ability) => `<option value="${ability}"${currentAbility === ability ? ' selected' : ''}>${ABILITY_LABEL[ability]}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="spell__setting">
      <span class="f__label">CASTING TIME</span>
      <div class="spell__controls">
        <input class="spell__input spell__text" type="text" data-path="${snapPath}.castingTime" value="${esc(castingTimeValue)}" placeholder="e.g. 1 action" aria-label="Casting time"${LIVE ? ' disabled' : ''}>
      </div>
    </div>
    <div class="spell__setting">
      <span class="f__label">RANGE</span>
      <div class="spell__controls">
        <input class="spell__input spell__text" type="text" data-path="${snapPath}.rangeText" value="${esc(rangeValue)}" placeholder="e.g. 60 feet" aria-label="Range"${LIVE ? ' disabled' : ''}>
      </div>
    </div>
    <div class="spell__setting">
      <span class="f__label">COMPONENTS</span>
      <div class="spell__comps">
        <label><input type="checkbox" data-path="${snapPath}.components.v" ${comp.v ? 'checked' : ''}${LIVE ? ' disabled' : ''}> V</label>
        <label><input type="checkbox" data-path="${snapPath}.components.s" ${comp.s ? 'checked' : ''}${LIVE ? ' disabled' : ''}> S</label>
        <label><input type="checkbox" data-path="${snapPath}.components.m" ${(comp.m != null && comp.m !== '' && comp.m !== false) ? 'checked' : ''}${LIVE ? ' disabled' : ''}> M</label>
        <input type="text" class="spell__m" data-path="${snapPath}.components.mText" value="${esc(mText)}" placeholder="material components" aria-label="Material components"${LIVE ? ' disabled' : ''}>
      </div>
    </div>
    <div class="spell__setting">
      <span class="f__label">SCHOOL</span>
      <div class="spell__controls">
        <select class="spell__input spell__select" data-path="${snapPath}.school" aria-label="Spell school"${LIVE ? ' disabled' : ''}>
          <option value=""${sp.school ? '' : ' selected'}>None</option>
          ${spellSelectOptions(schoolOptions, sp.school || '')}
        </select>
      </div>
    </div>
    <div class="spell__setting">
      <span class="f__label">DURATION</span>
      <div class="spell__controls">
        <input class="spell__input spell__text" type="text" data-path="${snapPath}.durationText" value="${esc(durationValue)}" placeholder="e.g. up to 1 minute" aria-label="Duration"${LIVE ? ' disabled' : ''}>
      </div>
    </div>
    <div class="spell__setting">
      <span class="f__label">CONCENTRATION</span>
      <div class="spell__controls">
        <label class="spell__switch">
          <input type="checkbox" data-path="${snapPath}.concentration" ${concentrationValue ? 'checked' : ''}${LIVE ? ' disabled' : ''} aria-label="Concentration">
          <span class="spell__switch-text">Requires concentration</span>
        </label>
      </div>
    </div>
    <div class="spell__setting">
      <span class="f__label">DESCRIPTION</span>
      <div class="spell__controls">
        <textarea class="spell__input spell__textarea" rows="4" data-path="${snapPath}.description" placeholder="Spell description" aria-label="Spell description"${LIVE ? ' disabled' : ''}>${esc(descriptionValue)}</textarea>
      </div>
    </div>
  </div>`;
}

function componentMaterialText(m) {
  if (m == null || m === true || m === false || m === '') return '';
  if (typeof m === 'string') return m;
  if (typeof m === 'object') return m.text || m.material || '';
  return String(m);
}

function spellCastingTimeText(sp) {
  if (sp && typeof sp.castingTime === 'string') return sp.castingTime;
  return spellCastingTime(sp && sp.time);
}

function spellRangeText(sp) {
  if (sp && typeof sp.rangeText === 'string') return sp.rangeText;
  return spellRange(sp && sp.range);
}

function spellDurationText(sp) {
  if (sp && typeof sp.durationText === 'string') return sp.durationText;
  return spellDuration(sp && sp.duration).replace(/^Concentration,\s*/i, '');
}

function spellConcentration(sp) {
  if (sp && typeof sp.concentration === 'boolean') return sp.concentration;
  const duration = sp && sp.duration;
  const arr = Array.isArray(duration) ? duration : (duration ? [duration] : []);
  return arr.some((entry) => entry && typeof entry === 'object' && entry.concentration === true);
}

function spellDurationDisplay(sp) {
  const text = spellDurationText(sp);
  if (!spellConcentration(sp)) return text;
  if (/^concentration\b/i.test(text)) return text;
  return text ? `Concentration, ${text}` : 'Concentration';
}

function spellComponentsText(comp) {
  const c = (comp && typeof comp === 'object') ? comp : {};
  const parts = [];
  if (c.v) parts.push('V');
  if (c.s) parts.push('S');
  const material = typeof c.mText === 'string' && c.mText.trim() ? c.mText.trim() : componentMaterialText(c.m);
  const hasMaterial = (c.m != null && c.m !== '' && c.m !== false) || Boolean(material);
  if (hasMaterial) parts.push(material ? `M (${material})` : 'M');
  return parts.join(', ');
}

function spellDescriptionHtml(sp) {
  if (sp && typeof sp.description === 'string') return sp.description.trim() ? rich(sp.description) : '';
  const entries = Array.isArray(sp && sp.entries) ? sp.entries : [];
  const plain = entries.map((e) => typeof e === 'string' ? e : '').filter(Boolean).join(' ');
  return rich(plain) || (() => { try { return renderEntries(entries); } catch { return ''; } })();
}

function spellDescriptionText(sp) {
  if (sp && typeof sp.description === 'string') return sp.description;
  const entries = Array.isArray(sp && sp.entries) ? sp.entries : [];
  return entries.map((entry) => {
    if (typeof entry === 'string') return entry;
    if (entry && typeof entry === 'object' && typeof entry.entry === 'string') return entry.entry;
    return '';
  }).filter(Boolean).join('\n\n');
}

function spellDescriptionPlainText(sp) {
  if (sp && typeof sp.description === 'string') return stripSpellTags(sp.description);
  const entries = Array.isArray(sp && sp.entries) ? sp.entries : [];
  const parts = [];
  const visit = (value, prefix = '') => {
    if (typeof value === 'string') { const text = stripSpellTags(value).trim(); if (text) parts.push(prefix + text); return; }
    if (Array.isArray(value)) { value.forEach((item) => visit(item, prefix)); return; }
    if (!value || typeof value !== 'object') return;
    const label = value.name ? `${stripSpellTags(String(value.name)).trim()}. ` : '';
    if (typeof value.entry === 'string') { const text = stripSpellTags(value.entry).trim(); if (text) parts.push(prefix + label + text); return; }
    if (Array.isArray(value.items)) {
      value.items.forEach((item) => visit(item, prefix || '• '));
      return;
    }
    if (value.entries != null) visit(value.entries, prefix + label);
    else if (value.entry != null) visit(value.entry, prefix + label);
  };
  visit(entries);
  return parts.join('\n');
}

function stripSpellTags(text) {
  return String(text || '')
    .replace(/\{@atk\s+([^}]+)\}/gi, (_match, codes) => codes.split(/[,|]/).map((code) => ({
      mw: 'Melee Weapon Attack', rw: 'Ranged Weapon Attack', ms: 'Melee Spell Attack', rs: 'Ranged Spell Attack',
    }[String(code).trim().toLowerCase()] || code.trim())).join(', '))
    .replace(/\{@(\w+)\s*([^{}]*)\}/g, (_match, tag, body) => {
      if (String(tag).toLowerCase() === 'br') return '\n';
      return String(body).split('|')[0] || '';
    });
}

function spellSavingThrowAttribute(sp) {
  const raw = sp && (sp.savingThrow ?? sp.saveAttribute ?? sp.savingThrowAttribute);
  const first = Array.isArray(raw) ? raw[0] : raw;
  const key = normaliseAttackAttribute(first, 'none');
  return key === 'none' ? null : key;
}

function spellDamageRolls(sp) {
  const rolls = [];
  const visit = (value) => {
    if (typeof value === 'string') {
      for (const match of value.matchAll(/\{@(?:damage|scaledamage)\s+([^}|]+)/gi)) {
        const formula = match[1].replace(/\s+/g, '');
        if (/^\d{0,3}d\d{1,4}(?:[+-]\d{1,7})*$/i.test(formula)) rolls.push(formula);
      }
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      if (value.entries != null) visit(value.entries);
      else if (value.entry != null) visit(value.entry);
    }
  };
  visit(sp && sp.entries);
  if (!rolls.length && sp && typeof sp.description === 'string') visit(sp.description);
  return rolls;
}

function spellPostData(sp, fallbackName) {
  const source = sp || {};
  const name = String(fallbackName || source.name || '(untitled spell)').trim() || '(untitled spell)';
  const description = spellDescriptionPlainText(source).trim();
  const saveAttribute = spellSavingThrowAttribute(source);
  const save = saveAttribute
    ? `DC ${saveDcOutput({ dcAttribute: 'spell' })} ${attributeName(saveAttribute)} saving throw`
    : '';
  const damageTypes = Array.isArray(source.damageInflict)
    ? source.damageInflict
    : (typeof source.damageInflict === 'string' && source.damageInflict ? [source.damageInflict] : []);
  const damage = spellDamageRolls(source)
    .map((roll, index) => {
      const type = String(damageTypes[index] || damageTypes[0] || '').trim();
      return type ? `${roll} ${type}` : roll;
    })
    .join(', ');
  return { name, description, save, damage };
}

function spellPostLines(data) {
  const lines = [data.name];
  if (data.save) lines.push(`Save: ${data.save}`);
  if (data.damage) lines.push(`Damage: ${data.damage}`);
  if (data.description) lines.push(data.description);
  return lines;
}

function spellPostText(data) {
  return spellPostLines(data).join('\n');
}

function spellPostHtml(data) {
  const lines = [data.name];
  if (data.save) lines.push(`Save: ${data.save}`);
  if (data.damage) lines.push(`Damage: ${data.damage}`);
  if (data.description) lines.push(data.description);
  return `<div class="spell-post">${lines.map((line, index) =>
    (index === 0 ? `<strong>${esc(line)}</strong>` : esc(line).replace(/\n/g, '<br>'))).join('<br>')}</div>`;
}

function spellPostChatMessages(data) {
  const header = [data.name];
  if (data.save) header.push(`Save: ${data.save}`);
  if (data.damage) header.push(`Damage: ${data.damage}`);
  const description = data.description ? data.description.replace(/\s+/g, ' ').trim() : '';
  const full = description ? `${header.join(' | ')} - ${description}` : header.join(' | ');
  const messages = [];
  let rest = full;
  while (rest.length > 300) {
    let cut = rest.lastIndexOf(' ', 300);
    if (cut < 120) cut = 300;
    messages.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) messages.push(rest);
  return messages;
}

async function postSpellInfo(name, sp) {
  await postInfoToChat(spellPostData(sp, name));
}

async function postFeatureInfo(name, feature) {
  await postInfoToChat(featurePostData(feature, name));
}

function featurePostData(feature, fallbackName) {
  const source = feature || {};
  const snapshot = source.snapshot && typeof source.snapshot === 'object' ? source.snapshot : source;
  const name = String(fallbackName || source.name || snapshot.name || '(untitled feature)').trim() || '(untitled feature)';
  let description = typeof source.notes === 'string' ? source.notes.trim() : '';
  if (!description) {
    try { description = featureNotes(snapshot).trim(); } catch { description = ''; }
  }
  return { name, description, save: '', damage: '' };
}

async function postInfoToChat(data) {
  const text = spellPostText(data);
  if (LIVE && window.parent && window.parent !== window) {
    for (const chunk of spellPostChatMessages(data)) {
      const result = await postVttChatMessage(chunk);
      if (result && result.error) { showRollToast(`${data.name}: ${result.error}`); return; }
    }
    return;
  }
  if (window.parent && window.parent !== window) {
    try {
      const dice = window.parent.Renderer && window.parent.Renderer.dice;
      if (dice && typeof dice.addElement === 'function') {
        if (!dice._wrpRoll && typeof dice._pInit === 'function') await Promise.resolve(dice._pInit());
        dice.addElement({ rolledBy: { name: character?.name || 'Character' }, html: spellPostHtml(data) });
        return;
      }
    } catch (error) { /* cross-origin or unavailable: fall through to the message bridge */ }
    try {
      window.parent.postMessage({ type: 'nat1:post', text, name: character?.name || 'Character' }, '*');
      return;
    } catch (error) { /* no parent */ }
  }
  showRollToast(text);
}

function spellRecordByKey(key) {
  const match = /^(known|prepared)\.(\d+)$/.exec(String(key || ''));
  if (!match) return null;
  const list = character && character.spells && Array.isArray(character.spells[match[1]])
    ? character.spells[match[1]] : [];
  return list[Number(match[2])] || null;
}

function spellInfo(sp) {
  const rows = [
    ['CASTING TIME', spellCastingTimeText(sp)],
    ['RANGE', spellRangeText(sp)],
    ['COMPONENTS', spellComponentsText(sp.components)],
    ['DURATION', spellDurationDisplay(sp)],
    ['SCHOOL', spellSchool(sp.school)],
  ];
  const grid = rows.map(([label, value]) =>
    `<div class="spell__info-row"><span class="spell__info-label">${label}</span><span class="spell__info-value">${value ? esc(value) : '—'}</span></div>`).join('');
  const desc = spellDescriptionHtml(sp);
  return `<div class="spell__details">
    <div class="spell__info-grid">${grid}</div>
    <div class="spell__desc">${desc ? `<div class="spell__desc-body">${desc}</div>` : '<span class="muted">No description.</span>'}</div>
  </div>`;
}

function spellCastingTime(time) {
  if (!time) return '';
  const arr = Array.isArray(time) ? time : [time];
  return arr.map((t) => { const num = t.number ?? 1; const unit = t.unit === 'bonus' ? 'bonus action' : (t.unit || ''); const cond = t.condition ? ` (${t.condition})` : ''; return `${num} ${unit}${cond}`.trim(); }).join(', ');
}

function spellRange(range) {
  if (!range) return '';
  const type = range.type || '';
  const d = range.distance || {};
  if (type === 'self') return 'Self';
  if (type === 'touch') return 'Touch';
  if (type === 'sight') return 'Sight';
  if (type === 'unlimited') return 'Unlimited';
  if (d.type === 'feet' || d.type === 'miles') return d.amount != null && d.amount !== '' ? `${d.amount} ${d.type}` : d.type;
  if (d.type === 'self') return 'Self';
  if (d.type === 'touch') return 'Touch';
  if (type === 'point' && d.type) return `${d.amount ?? ''} ${d.type}`.trim();
  if (d.type) return `${d.amount != null && d.amount !== '' ? d.amount + ' ' : ''}${d.type}`;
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

function globalModifierList(key) {
  const globalModifiers = character.settings.globalModifiers;
  if (!Array.isArray(globalModifiers[key])) globalModifiers[key] = normalizeGlobalModifierList(globalModifiers[key]);
  return globalModifiers[key];
}

function globalModifierEditor(key, label) {
  const list = normalizeGlobalModifierList(character.settings.globalModifiers[key]);
  const rows = list.map((modifier, index) => `
    <div class="global-modifier__row" data-global-modifier-row="${esc(modifier.id || `${key}-${index}`)}">
      <input type="checkbox" class="modifier-circle" data-path="settings.globalModifiers.${key}.${index}.enabled" ${modifier.enabled !== false ? 'checked' : ''} aria-label="Enable modifier">
      <input type="text" data-path="settings.globalModifiers.${key}.${index}.name" value="${esc(modifier.name || '')}" placeholder="Modifier name" aria-label="Modifier name">
      <input type="text" data-path="settings.globalModifiers.${key}.${index}.value" value="${esc(modifier.value ?? '')}" placeholder="Number or dice script, e.g. 1d4 + 1" aria-label="Bonus">
      <button type="button" class="rm" data-global-modifier-remove="${key}.${index}" title="Remove modifier" aria-label="Remove modifier">x</button>
    </div>`).join('');
  return `<section class="global-modifier-window" data-global-modifier="${key}" aria-label="${esc(label)}">
    <div class="section-title">${esc(label)}</div>
    <div class="global-modifier__list">${rows || '<p class="muted">No modifiers.</p>'}</div>
    <button type="button" class="feature-add" data-global-modifier-add="${key}" title="Add modifier" aria-label="Add modifier">+</button>
  </section>`;
}

// ================= PAGE 4 (Settings) =================
function page4(d) {
  const settings = character.settings;
  const rollMode = ['advantage', 'disadvantage'].includes(settings.rollQuery) ? settings.rollQuery : 'normal';
  const showGlobalModifiers = settings.showGlobalModifiers || {};
  const globalModifierToggles = [
    ['savingThrow', 'Saving throw'], ['skill', 'Skill'], ['attack', 'Attack'], ['damage', 'Damage'],
    ['magicAttack', 'Magic attack'], ['spellSaveDc', 'Spell save DC'], ['deathSave', 'Death save'],
  ].map(([key, label]) => check(
    `Show global ${label.toLowerCase()} modifier field`,
    !!showGlobalModifiers[key],
    `settings.showGlobalModifiers.${key}`,
  )).join('');
  const armorClassField = `
    <div class="sheet-setting__modifier">
      ${check('Show global armor class modifier field', !!settings.showGlobalModifiers.armorClass, 'settings.showGlobalModifiers.armorClass')}
      <label class="sheet-setting__number">Armor Class modifier
        <input type="number" step="1" data-path="settings.globalModifiers.armorClass" value="${esc(settings.globalModifiers.armorClass ?? 0)}">
      </label>
    </div>`;
  const reliableTalent = character.proficiencies.reliableTalent || {};
  const customAttributes = (character.abilities && Array.isArray(character.abilities.custom))
    ? character.abilities.custom
    : [];
  const customAttributeRows = customAttributes.map((attribute, i) => {
    const id = String(attribute.id);
    return `
      <div class="custom-attribute-row" data-custom-attribute-setting="${esc(id)}">
        <input class="custom-attribute__name" type="text" data-path="abilities.custom.${i}.name" value="${esc(attribute.name || '')}" placeholder="Attribute name" aria-label="Custom attribute name">
        <label class="custom-attribute__score"><span>Score</span><input type="number" min="1" max="30" step="1" data-path="abilities.custom.${i}.score" value="${esc(attribute.score ?? 10)}"></label>
        <label class="custom-attribute__mod"><span>Modifier</span><input type="number" step="1" data-path="settings.abilityModifiers.${esc(id)}" value="${esc(settings.abilityModifiers[id] ?? 0)}"></label>
        <button type="button" class="rm" data-remove-custom-attribute="${i}" title="Remove custom attribute" aria-label="Remove ${esc(attribute.name || 'custom attribute')}">x</button>
      </div>`;
  }).join('');
  const skillSettingEntries = [
    ...SKILLS.map((s) => ({ key: s.id, name: s.name, customIndex: null })),
    ...(character.proficiencies.customSkills || []).map((cs, i) => ({ key: customSkillKey(cs, i), name: cs.name || `Custom skill ${i + 1}`, customIndex: i })),
  ];
  const skillSettingRows = skillSettingEntries.map(({ key, name, customIndex }) => {
    const reliable = reliableTalent[key] === 'reliable';
    const customBonus = skillCustomBonus(key);
    const remove = customIndex == null ? '' : `<button type="button" class="rm skill-setting__remove" data-remove-custom="${customIndex}" title="Remove custom skill" aria-label="Remove ${esc(name)}">x</button>`;
    return `
      <div class="skill-setting__row">
        <span class="skill-setting__name">${esc(name)}</span>
        <input class="skill-setting__bonus" type="text" data-path="proficiencies.skillBonuses.${esc(key)}" value="${esc(customBonus)}" placeholder="Bonus" aria-label="${esc(name)} custom bonus" title="Custom bonus: number or dice expression, e.g. 2 or 1d4">
        <select data-path="proficiencies.reliableTalent.${esc(key)}" aria-label="${esc(name)} reliable talent">
          <option value="default"${reliable ? '' : ' selected'}>Default</option>
          <option value="reliable"${reliable ? ' selected' : ''}>Reliable Talent</option>
        </select>
        ${remove}
      </div>`;
  }).join('');
  const saveSettingEntries = [
    ...ABILITIES.map((ability) => ({ key: ability, name: ABILITY_NAME[ability], customIndex: null })),
    ...(d.customSavingThrows || []).map((cs, i) => ({
      key: cs.key || customSaveKey(cs, i),
      name: cs.name || `Custom save ${i + 1}`,
      customIndex: Number.isInteger(cs.sourceIndex) ? cs.sourceIndex : i,
      ability: cs.ability || 'str',
    })),
  ];
  const saveSettingRows = saveSettingEntries.map(({ key, name, customIndex, ability }) => {
    const customBonus = saveCustomBonus(key);
    if (customIndex == null) {
      return `
      <div class="skill-setting__row save-setting__row">
        <span class="skill-setting__name">${esc(name)}</span>
        <input class="skill-setting__bonus" type="text" data-path="proficiencies.saveBonuses.${esc(key)}" value="${esc(customBonus)}" placeholder="Bonus" aria-label="${esc(name)} saving throw custom bonus" title="Custom bonus: number or dice expression, e.g. 2 or 1d4">
      </div>`;
    }
    return `
      <div class="skill-setting__row save-setting__row save-setting__row--custom">
        <input class="save-setting__name" type="text" data-path="proficiencies.customSaves.${customIndex}.name" value="${esc(character.proficiencies.customSaves[customIndex].name || '')}" placeholder="Custom save" aria-label="Custom saving throw name">
        <select class="save-setting__ability" data-path="proficiencies.customSaves.${customIndex}.ability" aria-label="${esc(name)} ability">${abilityOptionsHtml(d, ability)}</select>
        <input class="skill-setting__bonus" type="text" data-path="proficiencies.saveBonuses.${esc(key)}" value="${esc(customBonus)}" placeholder="Bonus" aria-label="${esc(name)} saving throw custom bonus" title="Custom bonus: number or dice expression, e.g. 2 or 1d4">
        <button type="button" class="rm skill-setting__remove" data-remove-custom-save="${customIndex}" title="Remove custom saving throw" aria-label="Remove ${esc(name)}">x</button>
      </div>`;
  }).join('');
  return el(`
  <div class="page4">
    <div class="section-title">SHEET SETTINGS</div>
    ${pageNav(4)}
    <div class="grid2 sheet-settings">
      <section class="box">
        <div class="section-title">DICE &amp; ROLLS</div>
        <label class="sheet-setting__number">Core die
          <input type="text" data-path="settings.coreDie" value="${esc(settings.coreDie)}" pattern="\\d*d\\d+" title="Enter a dice expression such as 1d20">
        </label>
        <div class="sheet-setting__roll-mode">
          <span class="f__label">Default roll mode</span>
          <div class="roll-mode-toggle" role="group" aria-label="Default roll mode">
            ${[['normal', 'Normal'], ['advantage', 'Advantage'], ['disadvantage', 'Disadvantage']].map(([value, label]) =>
              `<button type="button" data-roll-mode="${value}" aria-pressed="${rollMode === value ? 'true' : 'false'}">${label}</button>`).join('')}
          </div>
          <small class="muted">Applies to checks, attacks, and death saves. Initiative uses its separate setting.</small>
        </div>
        ${check('Automatically roll damage when an attack is rolled', !!settings.autoDamageRoll, 'settings.autoDamageRoll')}
        ${check('Enable short/long rest actions', settings.shortLongRest !== false, 'settings.shortLongRest')}
        <label class="sheet-setting__number">Critical hit range
          <input type="number" min="2" max="20" step="1" data-path="settings.criticalRange" value="${esc(settings.criticalRange ?? 20)}">
        </label>
        <p class="muted">Rolls appear in the room chat when opened in a VTT room, or in the Compendium dice roller elsewhere.</p>
      </section>
      <section class="box">
        <div class="section-title">GLOBAL MODIFIERS</div>
        ${globalModifierToggles}
        ${armorClassField}
      </section>
      <section class="box box--class-settings">
        <div class="section-title">CLASS SETTINGS</div>
        ${classSettingsPanel(d, customAttributeRows)}
      </section>
      <section class="box box--skill-settings">
        <div class="section-title">SKILLS</div>
        <div class="skill-settings-list">${skillSettingRows}</div>
        <div class="custom-add-row">
          <input type="text" data-add-custom-skill-input placeholder="Custom skill" aria-label="Custom skill name">
          <select data-add-custom-skill-ability aria-label="Custom skill ability">${abilityOptionsHtml(d, 'str')}</select>
          <button type="button" class="feature-add" data-add-custom-skill aria-label="Add custom skill" title="Add custom skill">+</button>
        </div>
        ${check('Jack of All Trades', !!character.proficiencies.jackOfAllTrades, 'proficiencies.jackOfAllTrades')}
        ${check('Halfling Luck', !!character.proficiencies.halflingLuck, 'proficiencies.halflingLuck')}
      </section>
      <section class="box box--save-settings">
        <div class="section-title">SAVING THROWS</div>
        <div class="skill-settings-list save-settings-list">${saveSettingRows}</div>
        <div class="custom-add-row">
          <input type="text" data-add-custom-save-input placeholder="Custom saving throw" aria-label="Custom saving throw name">
          <select data-add-custom-save-ability aria-label="Custom saving throw ability">${abilityOptionsHtml(d, 'str')}</select>
          <button type="button" class="feature-add" data-add-custom-save aria-label="Add custom saving throw" title="Add custom saving throw">+</button>
        </div>
      </section>
    </div>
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
    <div class="grid2">
      <div class="box">${area('NOTES', character.identity.notes || '', 'identity.notes', 'class="tall"')}</div>
      <div class="box">
        <div class="section-title">ROLL20-ONLY OPTIONS</div>
        <p class="muted">GM whisper rolls, character-sheet templates, API-driven ammo/encumbrance, and Roll20-specific class automation are not provided by the Compendium roller.</p>
      </div>
    </div>
  </div>`);
}

// ---- data binding ----
function bindInputs(root) {
  root.querySelectorAll('[data-path]').forEach((input) => {
    const path = input.dataset.path;
    const livePath = path.split('.');
    const state = { value: input.value, before: LIVE ? live.value(livePath) : undefined };
    fieldStates.set(input, state);
    input.addEventListener('change', async () => {
      if (input.disabled || path.startsWith('__')) return;
      let val = input.type === 'checkbox' ? input.checked : input.value;
      if (input.tagName === 'SELECT') val = input.value;
      if (path === 'settings.coreDie' && !isSafeCoreDie(val)) {
        input.setCustomValidity('Enter a dice expression such as 1d20 (1-50 dice, 2-1000 sides).');
        input.reportValidity();
        return;
      }
      if (path === 'settings.proficiencyBonus' && val !== '' && (Number(val) < 0 || Number(val) > 20)) {
        input.setCustomValidity('Proficiency bonus must be between 0 and 20.');
        input.reportValidity();
        return;
      }
      if (path === 'settings.criticalRange' && (Number(val) < 2 || Number(val) > 20)) {
        input.setCustomValidity('Critical hit range must be between 2 and 20.');
        input.reportValidity();
        return;
      }
      const attackCritRangeMatch = path.match(/^attacks\.\d+\.critRange$/);
      if (attackCritRangeMatch && val != null && (!Number.isInteger(Number(val)) || Number(val) < 1 || Number(val) > 20)) {
        input.setCustomValidity('Critical hit range must be a whole number between 1 and 20.');
        input.reportValidity();
        return;
      }
      input.setCustomValidity('');
      const customBonusMatch = path.match(/^proficiencies\.(?:skillBonuses|saveBonuses)\./);
      if (customBonusMatch && typeof val === 'string') {
        val = val.trim();
        if (!isValidBonusExpression(val)) {
          input.setCustomValidity('Enter a number or dice expression such as 1d4 or 1d4 + 2.');
          input.reportValidity();
          return;
        }
      }
      if (path === 'settings.initiative.modifier' && typeof val === 'string') {
        val = val.trim();
        if (!isValidBonusExpression(val)) {
          input.setCustomValidity('Enter a number or dice expression such as 2 or 1d4 + 1.');
          input.reportValidity();
          return;
        }
      }
      if (path === 'spells.spellcastingAbility' && typeof val === 'string') val = val.toLowerCase();
      if (/^spells\.(?:known|prepared|alwaysPrepared)\.\d+\.spellcastingAbility$/.test(path)) {
        val = typeof val === 'string' && val ? val.toLowerCase() : null;
      }
      if (input.type === 'number' && val !== '') val = Number(val);
      if (input.type === 'number' && val === '') val = null;
      const classLevelMatch = path.match(/^classes\.(\d+)\.level$/);
      if (classLevelMatch && val == null) val = 0;
      if (classLevelMatch && val != null && (!Number.isInteger(val) || val < 0 || val > 20)) {
        input.setCustomValidity('Class level must be a whole number from 0 to 20.');
        input.reportValidity();
        return;
      }
      const classHitDiceMatch = path.match(/^classes\.(\d+)\.hitDiceFaces$/);
      if (classHitDiceMatch && val != null && (!Number.isInteger(val) || val < 2 || val > 100)) {
        input.setCustomValidity('Hit dice must be a whole number from 2 to 100.');
        input.reportValidity();
        return;
      }
      const additionalSlotMatch = path.match(/^spells\.additionalSlots\.(\d+)$/);
      if (additionalSlotMatch && val == null) val = 0;
      if (additionalSlotMatch && val != null && (!Number.isInteger(val) || val < 0)) {
        input.setCustomValidity('Additional spell slots must be a whole number of zero or more.');
        input.reportValidity();
        return;
      }
      const slotUsedMatch = path.match(/^spells\.slots\.(\d+)\.used$/);
      if (slotUsedMatch && val == null) val = 0;
      if (slotUsedMatch && val != null && (!Number.isInteger(val) || val < 0)) {
        input.setCustomValidity('Expended spell slots must be a whole number of zero or more.');
        input.reportValidity();
        return;
      }
      const senseValueMatch = path.match(/^senses\.[A-Za-z]+\.value$/);
      if (senseValueMatch && val != null && (!Number.isInteger(val) || val < 0)) {
        input.setCustomValidity('Sense range must be a whole number of feet, zero or more.');
        input.reportValidity();
        return;
      }
      const customClassMatch = path.match(/^classes\.(\d+)\.customClass$/);
      if (customClassMatch && !LIVE) {
        const classEntry = character.classes[+customClassMatch[1]];
        if (classEntry) {
          if (val) classEntry.hitDiceFaces ??= classHitDiceFaces(classEntry, +customClassMatch[1]);
          else classEntry.hitDiceFaces = null;
        }
      }
      if (LIVE) {
        const previous = state.value;
        state.value = input.value;
        if (!live.edit(livePath, state.before, val)) {
          state.value = previous;
          input.setCustomValidity('Enter a valid value for this shared field.');
          input.reportValidity();
        }
        return;
      }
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
      if (path.startsWith('proficiencies.customSaves.') && !Array.isArray(character.proficiencies.customSaves)) character.proficiencies.customSaves = [];
      if (path.startsWith('abilities.custom.') && !Array.isArray(character.abilities.custom)) character.abilities.custom = [];
      if (path.startsWith('proficiencies.saveBonuses.') && (character.proficiencies.saveBonuses == null || typeof character.proficiencies.saveBonuses !== 'object')) character.proficiencies.saveBonuses = {};
      if (path.startsWith('proficiencies.skillAbilityOverrides.') && (character.proficiencies.skillAbilityOverrides == null)) character.proficiencies.skillAbilityOverrides = {};
      // requirement 1: keep sheet-core `inspiration` boolean in sync with the inspiration list
      if (path.startsWith('inspirations.')) syncInspiration(character);
      // requirement 3: keep sheet-core deathSaves.successes/failures counts in sync with slot colors
      if (path.startsWith('deathSaves.')) syncDeathCounts(character);
      // defaults: clearing an override reverts to default
      if (path === 'derivedOverrides.ac' && val == null) delete character.derivedOverrides.ac;
      if (path === 'derivedOverrides.initiative' && val == null) delete character.derivedOverrides.initiative;
      character.updatedAt = new Date().toISOString();
      state.value = input.value;
      await persist();
      render();
      const classIdentityChanged = /^classes\.\d+\.ref\.(name|source)$/.test(path);
      if (classIdentityChanged || customClassMatch) void loadClassHitDice().then(render);
    });
  });
  if (LIVE) return;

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
  root.querySelectorAll('[data-custom-save-circle]').forEach((btn) => btn.addEventListener('click', () => {
    const save = (character.proficiencies.customSaves || [])[+btn.dataset.customSaveCircle];
    if (!save) return;
    const state = nextProfState(proficiencyState(!!save.proficient, !!save.expertise));
    save.proficient = state !== 'white';
    save.expertise = state === 'blue';
    character.updatedAt = new Date().toISOString(); persist(); render();
  }));
  root.querySelectorAll('[data-sense-circle]').forEach((btn) => btn.addEventListener('click', () => {
    const key = btn.dataset.senseCircle;
    if (!SENSES.some((sense) => sense.key === key)) return;
    character.senses = character.senses || {};
    if (!character.senses[key] || typeof character.senses[key] !== 'object' || Array.isArray(character.senses[key])) {
      character.senses[key] = { state: 'white', value: null };
    }
    const entry = character.senses[key];
    entry.state = nextProfState(entry.state || 'white');
    character.updatedAt = new Date().toISOString(); persist(); render();
  }));

  // custom attributes, skills, and saving throws: add/remove
  ['[data-add-custom-attribute-input]', '[data-add-custom-skill-input]', '[data-add-custom-save-input]'].forEach((selector) => {
    root.querySelector(selector)?.addEventListener('input', (event) => event.target.setCustomValidity(''));
  });
  root.querySelectorAll('[data-add-custom-attribute]').forEach((btn) => btn.addEventListener('click', () => {
    if (!character) return;
    const input = root.querySelector('[data-add-custom-attribute-input]');
    if (!input) return;
    input.setCustomValidity('');
    const raw = input.value.trim();
    if (!raw) {
      input.setCustomValidity('Enter a custom attribute name.');
      input.reportValidity();
      return;
    }
    const normalized = raw.toLowerCase();
    character.abilities = character.abilities && typeof character.abilities === 'object' ? character.abilities : {};
    const list = Array.isArray(character.abilities.custom) ? character.abilities.custom : (character.abilities.custom = []);
    const reserved = ABILITIES.some((ability) => ability === normalized || ABILITY_NAME[ability].toLowerCase() === normalized || ABILITY_LABEL[ability].toLowerCase() === normalized);
    if (reserved || list.some((entry) => String((entry && entry.name) || '').trim().toLowerCase() === normalized)) {
      input.setCustomValidity(`An attribute named "${raw}" already exists.`);
      input.reportValidity();
      return;
    }
    const id = newCustomEntryId('attr');
    list.push({ id, name: raw, score: 10 });
    character.settings = character.settings || {};
    character.settings.abilityModifiers = character.settings.abilityModifiers || {};
    if (character.settings.abilityModifiers[id] == null) character.settings.abilityModifiers[id] = 0;
    character.proficiencies = character.proficiencies || {};
    const customSaves = Array.isArray(character.proficiencies.customSaves) ? character.proficiencies.customSaves : (character.proficiencies.customSaves = []);
    const matchingSave = customSaves.find((entry) => String((entry && entry.name) || '').trim().toLowerCase() === normalized);
    if (matchingSave) {
      matchingSave.ability = id;
      matchingSave.source = 'attribute';
    } else {
      customSaves.push({ id: newCustomEntryId('save'), name: raw, ability: id, source: 'attribute', proficient: false, expertise: false, notes: '' });
    }
    character.updatedAt = new Date().toISOString();
    void persist();
    render();
  }));
  root.querySelectorAll('[data-remove-custom-attribute]').forEach((btn) => btn.addEventListener('click', () => {
    if (!character) return;
    const index = +btn.dataset.removeCustomAttribute;
    const list = character.abilities && Array.isArray(character.abilities.custom) ? character.abilities.custom : [];
    if (index < 0 || index >= list.length) return;
    const [removed] = list.splice(index, 1);
    const removedId = removed && removed.id != null ? String(removed.id) : '';
    if (removedId) {
      if (character.settings && character.settings.abilityModifiers) delete character.settings.abilityModifiers[removedId];
      for (const skill of (character.proficiencies.customSkills || [])) {
        if (skill && skill.ability === removedId) skill.ability = 'str';
      }
      for (const save of (character.proficiencies.customSaves || [])) {
        if (save && save.ability === removedId) {
          save.ability = 'str';
          if (save.source === 'attribute') save.source = 'custom';
        }
      }
      const overrides = character.proficiencies.skillAbilityOverrides;
      if (overrides && typeof overrides === 'object' && !Array.isArray(overrides)) {
        for (const [skillId, ability] of Object.entries(overrides)) {
          if (ability === removedId) delete overrides[skillId];
        }
      }
    }
    character.updatedAt = new Date().toISOString();
    void persist();
    render();
  }));
  root.querySelectorAll('[data-add-custom-skill]').forEach((btn) => btn.addEventListener('click', () => {
    if (!character) return;
    const input = root.querySelector('[data-add-custom-skill-input]');
    if (!input) return;
    input.setCustomValidity('');
    const raw = input.value.trim();
    if (!raw) {
      input.setCustomValidity('Enter a custom skill name.');
      input.reportValidity();
      return;
    }
    const normalized = raw.toLowerCase();
    character.proficiencies = character.proficiencies || {};
    const list = Array.isArray(character.proficiencies.customSkills) ? character.proficiencies.customSkills : (character.proficiencies.customSkills = []);
    const exists = SKILLS.some((skill) => skill.name.toLowerCase() === normalized || skill.id.toLowerCase() === normalized)
      || list.some((entry) => String((entry && entry.name) || '').trim().toLowerCase() === normalized);
    if (exists) {
      input.setCustomValidity(`A skill named "${raw}" already exists.`);
      input.reportValidity();
      return;
    }
    const abilitySelect = root.querySelector('[data-add-custom-skill-ability]');
    const ability = abilitySelect && abilitySelect.value ? abilitySelect.value : 'str';
    list.push({ id: newCustomEntryId('skill'), name: raw, ability, proficient: false, expertise: false, notes: '' });
    character.updatedAt = new Date().toISOString();
    void persist();
    render();
  }));
  root.querySelectorAll('[data-remove-custom]').forEach((btn) => btn.addEventListener('click', () => {
    if (!character) return;
    const index = +btn.dataset.removeCustom;
    const list = character.proficiencies && Array.isArray(character.proficiencies.customSkills) ? character.proficiencies.customSkills : [];
    if (index < 0 || index >= list.length) return;
    const [removed] = list.splice(index, 1);
    const key = customSkillKey(removed, index);
    if (character.proficiencies.skillBonuses && typeof character.proficiencies.skillBonuses === 'object') delete character.proficiencies.skillBonuses[key];
    if (character.proficiencies.reliableTalent && typeof character.proficiencies.reliableTalent === 'object') delete character.proficiencies.reliableTalent[key];
    character.updatedAt = new Date().toISOString();
    void persist();
    render();
  }));
  root.querySelectorAll('[data-add-custom-save]').forEach((btn) => btn.addEventListener('click', () => {
    if (!character) return;
    const input = root.querySelector('[data-add-custom-save-input]');
    if (!input) return;
    input.setCustomValidity('');
    const raw = input.value.trim();
    if (!raw) {
      input.setCustomValidity('Enter a custom saving throw name.');
      input.reportValidity();
      return;
    }
    const normalized = raw.toLowerCase();
    character.proficiencies = character.proficiencies || {};
    const list = Array.isArray(character.proficiencies.customSaves) ? character.proficiencies.customSaves : (character.proficiencies.customSaves = []);
    const reserved = ABILITIES.some((ability) => ability === normalized || `${ABILITY_NAME[ability]} saving throw`.toLowerCase() === normalized);
    if (reserved || list.some((entry) => String((entry && entry.name) || '').trim().toLowerCase() === normalized)) {
      input.setCustomValidity(`A saving throw named "${raw}" already exists.`);
      input.reportValidity();
      return;
    }
    const abilitySelect = root.querySelector('[data-add-custom-save-ability]');
    const ability = abilitySelect && abilitySelect.value ? abilitySelect.value : 'str';
    list.push({ id: newCustomEntryId('save'), name: raw, ability, source: 'custom', proficient: false, expertise: false, notes: '' });
    character.updatedAt = new Date().toISOString();
    void persist();
    render();
  }));
  root.querySelectorAll('[data-remove-custom-save]').forEach((btn) => btn.addEventListener('click', () => {
    if (!character) return;
    const index = +btn.dataset.removeCustomSave;
    const list = character.proficiencies && Array.isArray(character.proficiencies.customSaves) ? character.proficiencies.customSaves : [];
    if (index < 0 || index >= list.length) return;
    const [removed] = list.splice(index, 1);
    const key = customSaveKey(removed, index);
    if (character.proficiencies.saveBonuses && typeof character.proficiencies.saveBonuses === 'object') delete character.proficiencies.saveBonuses[key];
    character.updatedAt = new Date().toISOString();
    void persist();
    render();
  }));

  // Features & Traits: collapse / settings(edit) / add. Feature field edits reuse [data-path="features.N.<field>"].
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

  // requirement 4: Items list (sheet-core inventory) collapse / settings / add / delete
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
  root.querySelectorAll('[data-hp-action]').forEach((btn) => btn.addEventListener('click', () => {
    const amount = hpAmountInput ? hpAmountInput.value : hpAdjustAmount;
    applyHpAction(btn.dataset.hpAction, amount);
  }));

  // ---- Other proficiencies: tabs + per-entry tri-state circular checkbox + add ----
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
    const type = btn.dataset.rest; // 'short' | 'long' | 'dawn'
    const derived = derive(character);
    const derivedResources = derived.resources || [];
    let didResetResource = false;
    (Array.isArray(character.resources) ? character.resources : []).forEach((resource, index) => {
      if (!resource) return;
      const resetsOnRest = type === 'dawn'
        ? resource.resetOn === 'dawn'
        : resource.resetOn === 'short' || (type === 'long' && resource.resetOn === 'long');
      const maxValue = derivedResources[index] ? derivedResources[index].max : resource.max;
      if (!resetsOnRest || maxValue == null || maxValue === '') return;
      const max = Number(maxValue);
      if (!Number.isFinite(max) || resource.current === max) return;
      resource.current = max;
      didResetResource = true;
    });
    if (type === 'long') {
      const classes = Array.isArray(character.classes) ? character.classes : [];
      const totalDice = classes.reduce((sum, entry) => sum + Math.max(0, Number(entry.level) || 0), 0);
      const spentByClass = character.hp.hitDiceSpent || (character.hp.hitDiceSpent = {});
      const trackPerClass = character.settings.hitDice.trackPerClass !== false;
      const spentTotal = trackPerClass
        ? classes.reduce((sum, entry, index) => sum + Math.max(0, Number(spentByClass[hitDieKey(entry, index)]) || 0), 0)
        : Math.max(0, Number(spentByClass.__all) || 0);
      let recover = Math.min(spentTotal, totalDice ? Math.max(1, Math.floor(totalDice / 2)) : 0);
      if (!trackPerClass && recover > 0) {
        spentByClass.__all = spentTotal - recover;
        didResetResource = true;
      } else {
        for (let i = 0; i < classes.length && recover > 0; i++) {
          const key = hitDieKey(classes[i], i);
          const spent = Math.max(0, Number(spentByClass[key]) || 0);
          const restored = Math.min(spent, recover);
          if (!restored) continue;
          spentByClass[key] = spent - restored;
          recover -= restored;
          didResetResource = true;
        }
      }
    }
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

async function persist() {
  if (LIVE) return;
  await storage.save(character);
  bindCreatorDocument();
  scheduleCreatorSheetSave();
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
const CHAT_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path d="M4 5h16v10H9l-5 4V5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 9h8M8 12h5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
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
      <button type="button" class="feature__post" data-feature-post="${key}" aria-label="Post ${esc(titleText)} to chat" title="Post to chat">${CHAT_SVG}</button>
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

// ================= ATTACKS (click-to-roll + editable entries) =================
function attackKey(i) { return String(i); }

function blankAttack() {
  return {
    name: '',
    attackRoll: '1d20',
    attribute: 'none',
    range: '',
    proficient: hasMartialWeaponProficiency(character),
    critRange: 20,
    additionalBonuses: [],
    bonus: 0,
    damage: '',
    damages: [blankAttackDamage()],
    savingThrow: false,
    saveAttribute: 'none',
    dcAttribute: 'spell',
    saveEffect: '',
    description: '',
    notes: '',
  };
}

function attacksBlock() {
  const attacks = Array.isArray(character.attacks) ? character.attacks : [];
  const rows = attacks.map((atk, i) => attackEntry(atk || {}, i)).join('');
  return `<div class="attack-list" data-attack-list>
      <div class="attack__row attack__row--head">
        <span>NAME</span><span>ATTACK ROLL</span><span>DAMAGE ROLL</span><span aria-hidden="true"></span>
      </div>
      ${rows || '<div class="attack-empty">No attacks yet. Add one below.</div>'}
      ${(character.settings.showGlobalModifiers.attack || character.settings.showGlobalModifiers.damage) ? `<div class="attack__global-modifiers">
        ${character.settings.showGlobalModifiers.attack ? globalModifierEditor('attack', 'Global attack modifier') : ''}
        ${character.settings.showGlobalModifiers.damage ? globalModifierEditor('damage', 'Global damage modifier') : ''}
      </div>` : ''}
      <div class="feature-footer">
        <button type="button" class="feature-add" data-attack-add aria-label="Add attack" title="Add attack">${PLUS_SVG}</button>
      </div>
    </div>`;
}

function appendAllModifierExpressions(formula, value) {
  let result = formula;
  for (const expression of allModifierExpressions(value)) result = appendFormulaExpression(result, expression);
  return result;
}

function damageEntryRoll(entry) {
  return (entry && (entry.roll ?? entry.damageRoll ?? entry.formula ?? entry.expression ?? entry.damage)) || '';
}
function damageEntryType(entry) { return (entry && (entry.type ?? entry.damageType)) || ''; }

function splitLegacyDamage(raw) {
  const value = String(raw || '').trim();
  const match = /^(.*\S)\s+([A-Za-z][A-Za-z -]*)$/.exec(value);
  if (match) {
    const possibleType = match[2].trim();
    if (!/^(?:k[hl]|d[hl]|ro|rr|ra|r|x|cs|cf|mi|ma)$/i.test(possibleType)) return { roll: match[1].trim(), type: possibleType };
  }
  return { roll: value, type: '' };
}

function attackDamageEntries(a) {
  if (Array.isArray(a.damages)) return a.damages;
  if (Array.isArray(a.damageEntries)) return a.damageEntries;
  if (Array.isArray(a.damageRolls)) return a.damageRolls;
  const raw = String(a.damage || '').trim();
  if (!raw) return [];
  const legacy = splitLegacyDamage(raw);
  const explicitType = a.type ?? a.damageType;
  return [{ id: 'legacy-damage', roll: legacy.roll || raw, type: String(explicitType ?? legacy.type ?? '').trim() }];
}

function attackRollFormula(a) {
  let formula = String(a.attackRoll || a.attackRollExpression || '1d20').trim() || '1d20';
  formula = applyHalflingLuck(formula);
  const attribute = attackAttribute(a);
  formula = appendFormulaExpression(formula, abilityModifier(attribute));
  if (a.proficient) formula = appendFormulaExpression(formula, attackDerived().proficiencyBonus);
  const perAttackBonuses = Array.isArray(a.additionalBonuses) && a.additionalBonuses.length
    ? a.additionalBonuses
    : (a.extraBonuses || a.additionalBonuses || []);
  formula = appendAllModifierExpressions(formula, perAttackBonuses);
  const globalModifier = a.attackSource === 'spell' ? 'magicAttack' : 'attack';
  formula = appendAllModifierExpressions(formula, (character.settings.globalModifiers && character.settings.globalModifiers[globalModifier]) || []);
  return formula;
}

function attackAdditionalBonusesEditor(index, a) {
  const source = Array.isArray(a.additionalBonuses) && a.additionalBonuses.length
    ? a.additionalBonuses
    : (a.extraBonuses || a.additionalBonuses || []);
  const list = normalizeGlobalModifierList(source);
  const modifier = list[0] || { enabled: true, value: '' };
  const listName = !(Array.isArray(a.additionalBonuses) && a.additionalBonuses.length) && a.extraBonuses ? 'extraBonuses' : 'additionalBonuses';
  return `<label class="attack__additional-inline">Additional bonus
    <span class="attack__additional-control">
      <span class="attack__additional-plus" aria-hidden="true">+</span>
      <input type="text" data-path="attacks.${index}.${listName}.0.value" value="${esc(modifier.value ?? '')}" aria-label="Additional attack modifier">
    </span>
  </label>`;
}

const ATTACK_ATTRIBUTES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const ATTACK_ATTRIBUTE_LABELS = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
const ATTACK_ATTRIBUTE_ALIASES = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha', spellcasting: 'spell' };

function normaliseAttackAttribute(value, fallback = 'none', extra = []) {
  let key = String(value || '').trim().toLowerCase();
  key = ATTACK_ATTRIBUTE_ALIASES[key] || key;
  if (key === 'none') return 'none';
  if (ATTACK_ATTRIBUTES.includes(key) || extra.includes(key)) return key;
  return fallback;
}

function attributeOptions(selected, { includeNone = true, includeSpell = false, noneLabel = 'NON' } = {}) {
  const current = String(selected || 'none').toLowerCase();
  const options = [];
  if (includeNone) options.push(`<option value="none" ${current === 'none' ? 'selected' : ''}>${esc(noneLabel)}</option>`);
  for (const key of ATTACK_ATTRIBUTES) options.push(`<option value="${key}" ${current === key ? 'selected' : ''}>${key.toUpperCase()}</option>`);
  if (includeSpell) options.push(`<option value="spell" ${current === 'spell' ? 'selected' : ''}>Spell</option>`);
  return options.join('');
}

function attackAttribute(a) {
  return normaliseAttackAttribute(a.attribute ?? a.ability ?? a.stat ?? a.attackStat ?? a.attackingAttribute ?? a.attackingStat, 'none', ['spell']);
}
function damageAttribute(entry) {
  const source = entry || {};
  return normaliseAttackAttribute(source.attribute ?? source.ability ?? source.stat ?? source.damageAttribute, 'none');
}
function damageAdditionalModifier(entry) {
  const source = entry || {};
  return String(source.additionalModifier ?? source.additional ?? source.modifier ?? source.additionalBonus ?? source.extra ?? '').trim();
}
function damageCritical(entry) {
  const source = entry || {};
  return String(source.criticalDamage ?? source.critDamage ?? source.crit ?? source.extraCrit ?? source.critical ?? '').trim();
}
function attackDerived() { return derive(character, { classes: sheetResolvedClasses() }); }
function abilityModifier(key) {
  const attribute = key === 'spell' ? spellcastingAttribute() : key;
  return attribute ? normaliseMod(attackDerived().mods[attribute]) : 0;
}
function appendDamageModifier(formula, expression) { return appendFormulaExpression(formula, expression); }

function damageBaseFormula(entry, a = {}) {
  let formula = String(damageEntryRoll(entry || {}) || '').trim();
  if (!formula) return '';
  formula = appendDamageModifier(formula, abilityModifier(damageAttribute(entry)));
  formula = appendDamageModifier(formula, damageAdditionalModifier(entry));
  return formula;
}

function blankAttackDamage() {
  return { id: `dmg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, roll: '', type: '', attribute: 'none', additionalModifier: '', criticalDamage: '' };
}

function savingThrowAttribute(a) { return normaliseAttackAttribute(a.saveAttribute ?? a.savingThrowAttribute ?? a.saveAbility ?? a.saveAttr, 'none'); }
function saveDcAttribute(a) {
  const key = normaliseAttackAttribute(a.dcAttribute ?? a.saveDcAttribute ?? a.dcSource ?? a.dcStat, 'spell', ['spell']);
  return key === 'none' ? 'spell' : key;
}
function savingThrowEnabled(a) { return !!(a.savingThrow || a.saveThrow || a.isSpell || a.save === true); }
function attackDescription(a) { return String(a.description ?? a.notes ?? '').trim(); }
function saveEffect(a) {
  const legacy = typeof a.save === 'string' ? a.save : '';
  return String(a.saveEffect ?? a.saveEffects ?? a.savingThrowEffect ?? legacy).trim();
}
function critRange(a) {
  const n = Number(a.critRange ?? a.criticalRange ?? a.critMin ?? a.critThreshold ?? 20);
  return Number.isInteger(n) ? Math.max(1, Math.min(20, n)) : 20;
}

function spellcastingAttribute() {
  const derived = attackDerived();
  const key = derived.spellcasting && derived.spellcasting.spellcastingAbility;
  return ATTACK_ATTRIBUTES.includes(key) ? key : null;
}

function saveDcValue(a) {
  const source = saveDcAttribute(a);
  const derived = attackDerived();
  const proficiency = normaliseMod(derived.proficiencyBonus);
  const global = numericModifierTotal((character.settings.globalModifiers && character.settings.globalModifiers.spellSaveDc) || []);
  if (source === 'spell') {
    const value = Number(derived.spellcasting && derived.spellcasting.spellSaveDC);
    if (Number.isFinite(value)) return value;
    const key = spellcastingAttribute();
    return 8 + proficiency + (key ? normaliseMod(derived.mods[key]) : 0) + global;
  }
  const key = source === 'none' ? null : source;
  return 8 + proficiency + (key ? normaliseMod(derived.mods[key]) : 0) + global;
}

function saveDcOutput(a) {
  let output = String(saveDcValue(a));
  const modifiers = (character.settings.globalModifiers && character.settings.globalModifiers.spellSaveDc) || [];
  for (const expression of diceModifierExpressions(modifiers)) output = appendFormulaExpression(output, expression);
  return output;
}

function savingThrowRollLabel(a, fallback = 'Attack') {
  const name = String(a.name || fallback || 'Attack').trim() || 'Attack';
  const attribute = savingThrowAttribute(a);
  const attributeLabel = attribute === 'none' ? '' : `${attributeName(attribute)} `;
  const details = `(DC ${saveDcOutput(a)} ${attributeLabel}saving throw)`.replace(/\s+/g, ' ');
  return `${name.slice(0, Math.max(1, 100 - details.length - 1))} ${details}`;
}

function attributeName(key) { return ATTACK_ATTRIBUTE_LABELS[key] || 'Unspecified'; }

function attackEntry(a, i) {
  const key = attackKey(i);
  const editing = attackUi.editing.has(key);
  const name = a.name || '';
  const label = `${name || 'Attack'} attack`;
  const damageLabel = `${name || 'Attack'} damage`;
  const attackRollEnabled = a.attackRollEnabled !== false;
  const saveOnly = !attackRollEnabled && savingThrowEnabled(a);
  const attackFormula = attackRollFormula(a);
  const savePromptLabel = savingThrowRollLabel(a, name || 'Attack');
  const damageEntries = attackDamageEntries(a);
  const displayName = name || '(unnamed attack)';
  const title = esc(attackRollEnabled
    ? `Roll ${label} (${attackFormula})`
    : saveOnly ? `Roll ${savePromptLabel}` : 'Attack roll disabled');
  const renderedDamage = damageEntries.map((entry, damageIndex) => {
    const rawRoll = String(damageEntryRoll(entry) || '').trim();
    const damageFormula = damageBaseFormula(entry, a);
    const type = damageEntryType(entry);
    const entryLabel = `${damageLabel}${damageEntries.length > 1 ? ` ${damageIndex + 1}` : ''}`;
    return rawRoll
      ? `<div class="attack__damage-entry"><button type="button" class="attack__damage rollable" data-roll-damage="${esc(damageFormula)}" data-roll-damage-type="${esc(type)}" data-roll-description="${esc(attackDescription(a))}" data-roll-label="${esc(entryLabel)}" title="Roll ${esc(entryLabel)} (${esc(damageFormula)})" aria-label="Roll ${esc(entryLabel)} (${esc(damageFormula)})">${esc(rawRoll)}</button>${type ? `<span class="attack__damage-type">${esc(type)}</span>` : ''}</div>`
      : '';
  }).filter(Boolean).join('');
  const editingSource = damageEntries.length ? damageEntries : [blankAttackDamage()];
  const editingDamage = editingSource.map((entry, damageIndex) => `
      <div class="attack__damage-edit">
        <label class="attack__damage-roll">Damage roll
          <input class="f__input" type="text" data-path="attacks.${i}.damages.${damageIndex}.roll" value="${esc(damageEntryRoll(entry))}" aria-label="Damage roll">
        </label>
        <span class="attack__formula-plus" aria-hidden="true">+</span>
        <label class="attack__additional-modifier">
          <input class="f__input" type="text" data-path="attacks.${i}.damages.${damageIndex}.additionalModifier" value="${esc(damageAdditionalModifier(entry))}" aria-label="Additional modifier">
        </label>
        <label class="attack__attribute-label">Attribute
          <select class="f__input attack__attribute" data-path="attacks.${i}.damages.${damageIndex}.attribute" aria-label="Damage attribute">${attributeOptions(damageAttribute(entry))}</select>
        </label>
        <label class="attack__damage-type">Damage type
          <input class="f__input" type="text" data-path="attacks.${i}.damages.${damageIndex}.type" value="${esc(damageEntryType(entry))}" placeholder="Damage type" aria-label="Damage type">
        </label>
        <label class="attack__crit">Crit
          <input class="f__input" type="text" data-path="attacks.${i}.damages.${damageIndex}.criticalDamage" value="${esc(damageCritical(entry))}" aria-label="Additional damage on critical hits">
        </label>
        <button type="button" class="rm" data-attack-damage-remove="${i}.${damageIndex}" aria-label="Remove damage" title="Remove damage">x</button>
      </div>`).join('');
  return `<div class="attack${editing ? ' is-editing' : ''}" data-attack-key="${key}">
    <div class="attack__row">
      ${attackRollEnabled
        ? `<button type="button" class="attack__name rollable" data-roll-kind="attack" data-roll-formula="1d20" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" data-attack-index="${i}" title="${title}" aria-label="Roll ${esc(label)} (${esc(attackFormula)})">${esc(displayName)}</button>`
        : saveOnly
          ? `<button type="button" class="attack__name rollable" data-roll-kind="attack" data-roll-formula="1d20" data-roll-key="${esc(savePromptLabel)}" data-roll-label="${esc(savePromptLabel)}" data-attack-index="${i}" title="${title}" aria-label="Roll ${esc(savePromptLabel)}">${esc(displayName)}</button>`
          : `<span class="attack__name" title="${title}">${esc(displayName)}</span>`}
      ${attackRollEnabled
        ? `<button type="button" class="attack__bonus rollable" data-roll-kind="attack" data-roll-formula="1d20" data-roll-key="${esc(label)}" data-roll-label="${esc(label)}" data-attack-index="${i}" title="${title}" aria-label="Roll ${esc(label)} (${esc(attackFormula)})">${esc(attackFormula)}</button>`
        : saveOnly
          ? `<span class="attack__save-dc-value" title="${title}">Save DC ${esc(saveDcOutput(a))}</span>`
          : '<span class="attack__save-dc-value">No attack roll</span>'}
      <div class="attack__damage-list">${renderedDamage || '<span class="muted">No damage rolls.</span>'}</div>
      <div class="attack__actions">
        <button type="button" class="feature__settings" data-attack-settings="${key}" aria-pressed="${editing ? 'true' : 'false'}" aria-label="Edit attack" title="Settings">
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M12 8a4 4 0 100 8 4 4 0 000-8zm8.94 4a7.06 7.06 0 00-.06-.9l1.9-1.48-1.9-3.29-2.24.95a6.94 6.94 0 00-1.55-.9l-.34-2.39h-3.78l-.34 2.39a6.94 6.94 0 00-1.55.9l-2.24-.95-1.9 3.29 1.9 1.48a7.06 7.06 0 000 1.8l-1.9 1.48 1.9 3.29 2.24-.95c.46.38.99.68 1.55.9l.34 2.39h3.78l.34-2.39c.56-.22 1.09-.52 1.55-.9l2.24.95 1.9-3.29-1.9-1.48c.04-.3.06-.6.06-.9z" fill="currentColor"/></svg>
        </button>
        ${editing ? `<button type="button" class="feature__remove" data-attack-remove="${key}" aria-label="Delete attack" title="Delete attack">${TRASH_SVG}</button>` : ''}
      </div>
    </div>
    ${editing ? `<div class="attack__edit">
      <label class="f__label attack__name-field">Name
        <input class="f__input" data-path="attacks.${i}.name" value="${esc(name)}" placeholder="Attack name" aria-label="Attack name">
      </label>
      <section class="attack__rolls" aria-label="Attack roll">
        <div class="section-title attack__section-title">Attack roll
          <label class="attack__roll-enabled"><input type="checkbox" data-path="attacks.${i}.attackRollEnabled" ${attackRollEnabled ? 'checked' : ''}><span>Enabled</span></label>
        </div>
        ${attackRollEnabled ? `<label class="attack__roll-input">Roll
          <input class="f__input" type="text" data-path="attacks.${i}.attackRoll" value="${esc(a.attackRoll || '1d20')}" placeholder="1d20" aria-label="Attack roll">
        </label>
        <label class="attack__attribute-label">Attribute
          <select class="f__input attack__attribute" data-path="attacks.${i}.attribute" aria-label="Attacking attribute">${attributeOptions(attackAttribute(a), { includeSpell: true })}</select>
        </label>
        <label class="c attack__proficient"><span>Proficient</span><input type="checkbox" class="prof-circle attack__proficient-checkbox" data-path="attacks.${i}.proficient" ${a.proficient ? 'checked' : ''}></label>
        ${attackAdditionalBonusesEditor(i, a)}
        <section class="attack__range-crit">
          <label class="attack__range">Range
            <input class="f__input" type="text" data-path="attacks.${i}.range" value="${esc(a.range ?? a.attackRange ?? a.reach ?? a.distance ?? '')}" placeholder="Range" aria-label="Attack range">
          </label>
          <label class="attack__crit-range">Crit range
            <input class="f__input" type="number" min="1" max="20" step="1" data-path="attacks.${i}.critRange" value="${critRange(a)}" aria-label="Critical hit range">
          </label>
        </section>
        ` : '<p class="attack__roll-disabled">This script uses a saving throw DC instead of an attack roll.</p>'}
      </section>
      <section class="attack__damage-section">
        <div class="section-title">Damage rolls</div>
        ${editingDamage}
        <button type="button" class="feature-add attack__damage-add" data-attack-damage-add="${i}" aria-label="Add damage" title="Add damage">+</button>
      </section>
      <label class="c attack__saving-throw"><input type="checkbox" data-path="attacks.${i}.savingThrow" ${savingThrowEnabled(a) ? 'checked' : ''}><span>Saving throw</span></label>
      ${savingThrowEnabled(a) ? `<section class="attack__save-section" aria-label="Saving throw">
        <label>Saving throw attribute
          <select class="f__input attack__attribute" data-path="attacks.${i}.saveAttribute" aria-label="Saving throw attribute">${attributeOptions(savingThrowAttribute(a))}</select>
        </label>
        <label>vs DC
          <select class="f__input attack__attribute" data-path="attacks.${i}.dcAttribute" aria-label="DC source attribute">${attributeOptions(saveDcAttribute(a), { includeNone: false, includeSpell: true })}</select>
        </label>
        <label class="f__label">Save effects
          <textarea class="f__input attack__save-effect" data-path="attacks.${i}.saveEffect" rows="2">${esc(saveEffect(a))}</textarea>
        </label>
        <div class="attack__save-dc" aria-label="Save DC">DC ${esc(saveDcOutput(a))}</div>
      </section>` : ''}
      <label class="f__label">Description
        <textarea class="f__input attack__notes attack__description" data-path="attacks.${i}.description" rows="3">${esc(String(a.description ?? a.notes ?? ''))}</textarea>
      </label>
    </div>` : ''}
  </div>`;
}

// Damage fields may include a type ("1d8 + 3 slashing"); only the leading dice expression is rollable.
function sanitizeDamageFormula(text) {
  const match = /^\s*([0-9dDkhlKHLroarROAR+\-\s<>!]+)/.exec(String(text || ''));
  const formula = (match ? match[1] : '').trim();
  return /d/i.test(formula) ? formula : '';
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
    if (!file) return;
    let txt;
    try { txt = await file.text(); } catch (e) { window.alert(`Could not read "${file.name}".`); return; }
    let raw;
    try { raw = JSON.parse(txt); } catch (e) { window.alert(`Could not import "${file.name}": not valid JSON.`); return; }
    const looksLikeCharacter = raw && typeof raw === 'object' && !Array.isArray(raw)
      && (raw.schemaVersion != null || raw.identity != null || raw.abilities != null);
    if (!looksLikeCharacter) {
      window.alert(`Could not import "${file.name}": not a valid character-sheet JSON file. For a custom ancestry, use "Import custom ancestry".`);
      return;
    }
    const imported = deserialize(txt);
    if (!imported) { window.alert(`Could not import "${file.name}": not a valid character-sheet JSON file.`); return; }
    character = applyCharacterDefaults(imported);
    hpUndoStack = [];
    capCurrentHp(character);
    character.updatedAt = new Date().toISOString();
    await loadClassHitDice();
    await persist();
    render();
  };
  inp.click();
}

async function applyCustomAncestryImport(raw) {
  if (!isCustomAncestryJson(raw)) return false;
  const result = addEntryToCharacter(character, 'race', customAncestryToRace(raw));
  character = applyCharacterDefaults(result.character);
  capCurrentHp(character);
  character.updatedAt = new Date().toISOString();
  await persist();
  render();
  return true;
}

async function importCustomAncestry() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    const file = inp.files && inp.files[0];
    if (!file) return;
    let raw;
    try { raw = JSON.parse(await file.text()); } catch (e) { window.alert(`Could not import "${file.name}": not valid JSON.`); return; }
    if (!isCustomAncestryJson(raw)) { window.alert(`Could not import "${file.name}": not a valid custom-ancestry JSON file.`); return; }
    await applyCustomAncestryImport(raw);
  };
  inp.click();
}

const campaignInput = document.getElementById('creator-campaign');
const creatorRetry = document.getElementById('creator-save-retry');
const creatorDiscard = document.getElementById('creator-save-discard');

function startLive() {
  document.querySelector('.creator-account').hidden = true;
  document.getElementById('live-sheet-controls').hidden = false;
  const status = document.getElementById('live-sheet-status');
  const retry = document.getElementById('live-sheet-retry');
  const discard = document.getElementById('live-sheet-discard');
  const repository = document.getElementById('live-sheet-repository');
  const repositoryStatus = document.getElementById('live-sheet-repository-status');
  const initiative = document.getElementById('live-sheet-initiative');
  const syncButtons = Object.fromEntries(['check', 'import', 'export'].map(action =>
    [action, document.getElementById(`live-sheet-${action}`)]));
  compendiumProvider = createFetchProvider(new URL('../compendium', location.href).href);
  let classKey;

  live = createLiveSheet(window, documentFields, {
    onData(data) {
      character = applyCharacterDefaults(migrate(structuredClone(data)));
      const key = serialize(character.classes);
      render();
      if (classKey !== key) {
        classKey = key;
        void loadClassHitDice().then(render);
      }
      document.getElementById('live-sheet-scope').hidden = false;
    },
    onSave({ state, message, retry: canRetry, discard: canDiscard }) {
      const labels = { saved: 'Saved to the room.', saving: 'Saving…', error: 'Save failed.', conflict: 'Conflicting edits.' };
      status.textContent = message || labels[state];
      retry.textContent = state === 'conflict' ? 'Keep my edits' : character ? 'Retry save' : 'Retry loading';
      retry.hidden = !canRetry;
      discard.hidden = !canDiscard;
    },
    onSync(data) {
      repository.hidden = false;
      const labels = { unavailable: 'Repository status unavailable.', 'in-sync': 'In sync with GitHub.',
        'database-changed': 'Room edits are ahead of JSON.', 'github-changed': 'GitHub JSON has changed.',
        'both-changed': 'The room and GitHub both changed.' };
      repositoryStatus.textContent = data.message || labels[data.state];
      syncButtons.check.disabled = data.busy;
      syncButtons.import.disabled = syncButtons.export.disabled = !data.canManage || data.busy || data.editing;
      syncButtons.export.textContent = data.reconcile ? 'Record synchronization' : 'Update JSON';
    },
    onInitiative({ message, choices }) {
      initiative.textContent = message;
      if (choices.length) initiative.textContent = 'Choose a token for initiative. ';
      for (const choice of choices) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tile';
        button.textContent = choice.name;
        button.addEventListener('click', () => { initiative.textContent = 'Rolling…'; live.roll(choice.tokenId); });
        initiative.append(button);
      }
    },
  });
  retry.addEventListener('click', () => live.retry());
  discard.addEventListener('click', () => live.discard());
  for (const [action, button] of Object.entries(syncButtons)) button.addEventListener('click', () => live.sync(action));
  live.start();
}

function startCreator() {
  document.getElementById('creator-save-vault').addEventListener('click', () => withVaultBusy(saveCurrentToVault));
  const share = document.getElementById('creator-share-sheet');
  share.hidden = !sharing;
  if (sharing) share.addEventListener('click', () => withVaultBusy(async () => {
    const id = character.id;
    const user = await currentVaultUser();
    const saved = await account.sheetVaultRead(user.id, id);
    if (character.id !== id) return;
    if (!saved && !await saveCurrentToVault(user.id)) return;
    if (character.id === id) await sharing.open(user.id, id, saved?.character_name ?? character.name);
  }));
  creatorRetry.addEventListener('click', () => void creatorCloud?.retry());
  creatorDiscard.addEventListener('click', () => creatorCloud?.discard());
  campaignInput?.addEventListener('input', () => {
    if (!character) return;
    character.campaign = campaignInput.value;
    void persist();
  });
  campaignInput?.addEventListener('change', () => {
    if (!character) return;
    character.campaign = campaignInput.value.trim().slice(0, CAMPAIGN_LIMIT);
    campaignInput.value = character.campaign;
    void persist();
  });
  document.getElementById('creator-open-vault').addEventListener('click', () => {
    const dialog = document.getElementById('sheet-vault-dialog');
    if (!dialog.open) dialog.showModal();
    withVaultBusy(refreshVault);
  });
  document.getElementById('sheet-vault-close').addEventListener('click', () => {
    document.getElementById('sheet-vault-dialog').close();
  });
  window.addEventListener('message', async (event) => {
    if (window.parent === window || event.source !== window.parent || event.origin !== location.origin) return;
    if (event.data?.type === 'nat1:sheet-save') {
      withVaultBusy(saveCurrentToVault);
      return;
    }
    if (event.data?.type !== 'nat1:import-custom-ancestry') return;
    let ok = false;
    try {
      ok = await applyCustomAncestryImport(event.data.payload);
    } catch (error) {
      console.error('Failed to import custom ancestry from the builder.', error);
    }
    try {
      event.source.postMessage({ type: 'nat1:import-custom-ancestry-result', ok }, event.origin);
    } catch (error) { /* parent unavailable */ }
  });
  // Try to flush a pending debounced save when the creator is hidden or closed.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void creatorCloud?.flush();
  });
  window.addEventListener('pagehide', () => {
    clearTimeout(guestSaveTimer);
    creatorCloud?.close();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) bindCreatorDocument(); });

  configureVaultAccount();
  void init();
}

if (LIVE) startLive();
else startCreator();
