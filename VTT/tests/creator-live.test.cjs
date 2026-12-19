// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const fields = require("../vtt-character-document.js");

function loadAdapter(file) {
  const source = readFileSync(resolve(__dirname, "../../sheet-prototype", file));
  return import(`data:text/javascript;base64,${source.toString("base64")}`);
}

const owner = "10000000-0000-0000-0000-000000000001";
const rowId = "20000000-0000-0000-0000-000000000001";
const reference = "creator-10000000000000000000000000000001/s-12345678901234567890123456789012";
const document = { schemaVersion: 1, id: "ch_original_id", name: "Fixture", campaign: "Campaign",
  hp: { current: 10, temp: 0 }, derivedOverrides: {} };
const withHp = value => ({ ...document, hp: { ...document.hp, current: value } });

test("creator documents retain their IDs and can edit only approved live fields", () => {
  const copy = structuredClone(document);
  assert.equal(fields.validCreatorDocument(copy, "ch_original_id"), true);
  assert.equal(fields.validCreatorDocument(copy, reference.split("/")[1]), false);
  assert.equal(fields.validDocument(copy, reference), false);
  assert.equal(fields.applyLive(copy, { path: ["hp", "current"], value: 7 }), true);
  assert.equal(fields.applyLive(copy, { path: ["derivedOverrides", "initiative"], value: 0 }), true);
  assert.equal(fields.applyLive(copy, { path: ["campaign"], value: "Unrelated campaign" }), false);
  assert.equal(fields.applyLive(copy, { path: ["hp.current"], value: 7 }), false);
  assert.equal(fields.applyLive(copy, { path: ["hp", "__proto__"], value: 7 }), false);
  assert.equal(copy.hp.current, 7);
  assert.equal(copy.derivedOverrides.initiative, 0);
});

test("live sheets can sync normal, advantage, and disadvantage roll settings", () => {
  const copy = { ...structuredClone(document), settings: { rollQuery: "query" } };
  const validate = fields.liveValidator(copy, ["settings", "rollQuery"]);
  assert.equal(validate("normal"), true);
  assert.equal(validate("advantage"), true);
  assert.equal(validate("disadvantage"), true);
  assert.equal(validate("query"), false);
  assert.equal(fields.applyLive(copy, { path: ["settings", "rollQuery"], value: "advantage" }), true);
  assert.equal(copy.settings.rollQuery, "advantage");
});

test("sheet roll modes never wait for an embedded browser prompt", () => {
  const source = readFileSync(resolve(__dirname, "../../sheet-prototype/prototype.js"), "utf8");
  const start = source.indexOf("function rollModeFor(");
  const end = source.indexOf("\nfunction formulaForMode(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const context = {
    character: { settings: { rollQuery: "query" } },
    window: { prompt() { throw new Error("Rolls must not prompt."); } },
  };
  const rollModeFor = vm.runInNewContext(`(${source.slice(start, end)})`, context);
  assert.equal(rollModeFor(), "normal");
  assert.equal(rollModeFor("normal"), "normal");
  context.character.settings.rollQuery = "advantage";
  assert.equal(rollModeFor(), "advantage");
});

test("sheet roll formulas apply Halfling Luck, Reliable Talent, and per-skill bonuses", () => {
  const source = readFileSync(resolve(__dirname, "../../sheet-prototype/prototype.js"), "utf8");
  const start = source.indexOf("function normaliseMod(");
  const end = source.indexOf("\nfunction formulaForModeCheck(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const context = {
    character: { settings: { coreDie: "1d20" }, proficiencies: { reliableTalent: {}, skillBonuses: {} } },
    safeCoreDie: () => "1d20",
    diceModifierExpressions: value => {
      const raw = String(value ?? "").trim();
      return raw && !Number.isFinite(Number(raw)) ? [raw] : [];
    },
    appendFormulaExpression: (formula, expression) => {
      const extra = String(expression || "").trim();
      if (!extra) return formula;
      return `${formula}${extra.startsWith("+") || extra.startsWith("-") ? "" : "+"}${extra}`;
    },
  };
  const helpers = vm.runInNewContext(
    `(() => {\n${source.slice(start, end)}\nreturn { checkFormula, checkFormulaWithReliable, checkFormulaWithExpressions, skillCheckFormulaWithGlobal, applyHalflingLuck };\n})()`,
    context,
  );
  context.character.proficiencies.reliableTalent = { perception: "reliable" };
  context.character.proficiencies.skillBonuses = { perception: "1d4", athletics: "2" };
  assert.equal(helpers.skillCheckFormulaWithGlobal(3, "perception"), "1d20r10<10+3+1d4");
  assert.equal(helpers.skillCheckFormulaWithGlobal(3, "stealth"), "1d20+3");
  assert.equal(helpers.applyHalflingLuck("1d20+3"), "1d20+3");
  context.character.proficiencies.halflingLuck = true;
  assert.equal(helpers.skillCheckFormulaWithGlobal(3, "perception"), "1d20ro<2r10<10+3+1d4");
  assert.equal(helpers.skillCheckFormulaWithGlobal(3, "stealth"), "1d20ro<2+3");
  assert.equal(helpers.checkFormula(2), "1d20ro<2+2");
  assert.equal(helpers.applyHalflingLuck("1d20+3"), "1d20ro<2+3");
  assert.equal(helpers.applyHalflingLuck("2d20kh1ro<2+3"), "2d20kh1ro<2+3");
  assert.equal(helpers.checkFormulaWithExpressions(2, "1d4 + 1"), "1d20ro<2+2+1d4 + 1");
  assert.equal(helpers.checkFormulaWithExpressions(2, "-1d4"), "1d20ro<2+2-1d4");
});

test("spell chat messages split to fit VTT chat while preserving the full description", () => {
  const source = readFileSync(resolve(__dirname, "../../sheet-prototype/prototype.js"), "utf8");
  const start = source.indexOf("function spellPostChatMessages(");
  const end = source.indexOf("\nasync function postSpellInfo(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const spellPostChatMessages = vm.runInNewContext(`(${source.slice(start, end)})`, {});
  const description = Array.from({ length: 40 }, (_, i) => `Sentence ${i + 1} describes the spell effect in detail.`).join(" ");
  const messages = spellPostChatMessages({
    name: "Fireball", save: "DC 15 Dexterity saving throw", damage: "8d6 fire", description,
  });
  assert.ok(messages.length > 1);
  for (const message of messages) {
    assert.ok(message.length > 0 && message.length <= 300);
  }
  assert.match(messages[0], /^Fireball \| Save: DC 15 Dexterity saving throw \| Damage: 8d6 fire - Sentence 1 /);
  assert.equal(messages.join(" "), `Fireball | Save: DC 15 Dexterity saving throw | Damage: 8d6 fire - ${description}`);
});

test("feature post data uses notes or snapshot description for chat broadcasts", () => {
  const source = readFileSync(resolve(__dirname, "../../sheet-prototype/prototype.js"), "utf8");
  const start = source.indexOf("function featurePostData(");
  const end = source.indexOf("\nasync function postInfoToChat(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const featurePostData = vm.runInNewContext(`(${source.slice(start, end)})`, {
    featureNotes: entity => Array.isArray(entity.entries) ? entity.entries.join(" ") : "",
  });
  assert.deepEqual(JSON.parse(JSON.stringify(featurePostData({ name: "Sneak Attack", notes: "  Deal extra damage once per turn.  " }, "Sneak Attack"))), {
    name: "Sneak Attack", description: "Deal extra damage once per turn.", save: "", damage: "",
  });
  assert.deepEqual(JSON.parse(JSON.stringify(featurePostData({ name: "Second Wind", snapshot: { name: "Second Wind", entries: ["Regain hit points."] } }, "Second Wind"))), {
    name: "Second Wind", description: "Regain hit points.", save: "", damage: "",
  });
});

test("live renderer authenticates its parent and hydrates without echoing a save", async () => {
  const { createLiveSheet } = await loadAdapter("live.js");
  const messages = [], views = [], statuses = [];
  const origin = "https://fixture.test";
  const parent = { postMessage(message, target) { messages.push({ message, target }); } };
  const host = {
    parent, location: new URL(`${origin}/sheet-prototype/?campaign=${reference.split("/")[0]}&character=${reference.split("/")[1]}&row=${rowId}`),
    addEventListener(type, receive) { assert.equal(type, "message"); this.receive = receive; },
  };
  const live = createLiveSheet(host, fields, {
    onData: data => views.push(data.hp.current), onSave: status => statuses.push(status), onSync() {}, onInitiative() {},
  });
  live.start();
  assert.equal(messages[0].message.type, "ready");
  assert.equal(messages[0].target, origin);
  const receive = (data, source = parent, eventOrigin = origin, characterId = reference) => host.receive({
    origin: eventOrigin, source,
    data: { namespace: "nat1-character-sheet", version: 1, type: "character-data", characterId, data },
  });
  const initial = { character: document, creator: true, rowId, documentId: document.id, campaign: document.campaign,
    revision: 2, editSequence: 0 };
  receive(initial, {});
  receive(initial, parent, "https://elsewhere.test");
  receive(initial, parent, origin, "different/ref");
  assert.deepEqual(views, []);
  receive({ ...initial, documentId: "wrong_id" });
  assert.equal(statuses.at(-1).state, "error");
  receive(initial);
  assert.deepEqual(views, [10]);
  assert.equal(messages.length, 1);

  assert.equal(live.edit(["hp", "current"], 10, 8), true);
  assert.deepEqual(messages.at(-1).message.data, {
    path: ["hp", "current"], before: 10, value: 8, revision: 2, sequence: 1, text: false, items: [],
  });
  receive({ ...initial, character: withHp(9), revision: 3 });
  assert.equal(views.at(-1), 8);
  receive({ ...initial, character: withHp(8), revision: 4, editSequence: 1 });
  live.roll();
  assert.equal(messages.at(-1).message.type, "initiative-roll-request");
  assert.equal(Object.hasOwn(messages.at(-1).message, "data"), false);
  assert.equal(messages.filter(({ message }) => message.type === "character-update").length, 1);
});

test("live renderer leaves check, damage, and hit-die rolls enabled", () => {
  const source = readFileSync(resolve(__dirname, "../../sheet-prototype/prototype.js"), "utf8");
  const start = source.indexOf("function bindLiveControls(");
  const end = source.indexOf("\nfunction render()", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const controls = [
    { attribute: "data-roll-formula" },
    { attribute: "data-roll-damage" },
    { attribute: "data-roll-hit-die" },
    { attribute: "data-roll-mode" },
    { dataset: { rollLabel: "Initiative" } },
    { dataset: {} },
  ].map(({ attribute, dataset = {} }) => ({
    dataset, disabled: false, title: "",
    matches(selector) { return selector.split(", ").includes(attribute ? `[${attribute}]` : ""); },
    addEventListener() {},
  }));
  const bindLiveControls = vm.runInNewContext(`(${source.slice(start, end)})`, {
    root: { querySelectorAll: () => controls },
    live: { canEdit: () => false, roll() {} },
    restoreField() {},
    window: { scrollTo() {} },
  });

  bindLiveControls(null, { x: 0, y: 0 });
  assert.deepEqual(controls.map(control => control.disabled), [false, false, false, false, false, true]);
});

test("creator submits the last observed revision and handles external updates and cleanup", async () => {
  const { createCreatorCloud } = await loadAdapter("creator-cloud.js");
  let current = document, receive;
  let unsubscribed = 0;
  const writes = [], statuses = [];
  const row = (raw_json, revision) => ({ id: rowId, creator_sheet: true, created_by: owner, raw_json, revision });
  const account = {
    async client() { return {}; },
    async sheetVaultRead() { return row(document, 2); },
    async sheetVaultSave(actor, saved, revision) {
      writes.push({ actor, saved, revision });
      return { conflict: false, record: row(saved, revision + 1) };
    },
    watchCharacter(_client, id, listener) {
      assert.equal(id, rowId);
      receive = listener;
      return () => { unsubscribed++; };
    },
  };
  const sync = createCreatorCloud({ account, snapshot: () => current, prepare: value => value,
    equivalent: (a, b) => fields.canonical(a) === fields.canonical(b), hydrate: value => { current = value; },
    editing: () => false, report: state => statuses.push(state) });
  sync.bind(owner, document.id);
  await new Promise(resolve => setImmediate(resolve));
  receive(row(withHp(7), 3));
  assert.equal(current.hp.current, 7);
  assert.equal(writes.length, 0);
  current = withHp(5);
  sync.queue(60_000);
  assert.equal(await sync.flush(), true);
  assert.deepEqual(writes.map(write => [write.actor, write.saved.hp.current, write.revision]), [[owner, 5, 3]]);
  receive(row(withHp(6), 3));
  assert.equal(current.hp.current, 5);
  assert.equal(statuses.at(-1), "saved");
  sync.close();
  assert.equal(unsubscribed, 1);
});

test("stale creator saves retain the draft until the user explicitly discards or retries", async () => {
  const { createCreatorCloud } = await loadAdapter("creator-cloud.js");
  let current = document;
  const revisions = [], statuses = [];
  const row = (raw_json, revision) => ({ id: rowId, creator_sheet: true, created_by: owner, raw_json, revision });
  const account = {
    async client() { return {}; },
    async sheetVaultRead() { return row(document, 2); },
    async sheetVaultSave(_actor, saved, revision) {
      revisions.push(revision);
      return revision === 2 ? { conflict: true, record: row(withHp(9), 3) }
        : { conflict: false, record: row(saved, 4) };
    },
    watchCharacter() { return () => {}; },
  };
  const sync = createCreatorCloud({ account, snapshot: () => current, prepare: value => value,
    equivalent: (a, b) => fields.canonical(a) === fields.canonical(b), hydrate: value => { current = value; },
    editing: () => false, report: state => statuses.push(state) });
  sync.bind(owner, document.id);
  current = withHp(4);
  assert.equal(await sync.save(), false);
  assert.equal(current.hp.current, 4);
  assert.equal(statuses.at(-1), "conflict");
  assert.equal(await sync.flush(), false);
  assert.deepEqual(revisions, [2]);
  assert.equal(await sync.retry(), true);
  assert.deepEqual(revisions, [2, 3]);
  assert.equal(current.hp.current, 4);
  sync.close();
});

test("initiative projects sheet-core bonuses and preserves explicit zero and negative overrides", async () => {
  const { createCharacter, projectInitiative } = await import("../../sheet-core/src/index.js");
  const character = createCharacter();
  character.abilities.scores.dex = 14;
  character.abilities.appendedBonuses.push({ ability: "dex", value: 2 });
  character.settings.abilityModifiers.dex = 1;
  character.settings.initiative.modifier = -6;
  assert.equal(projectInitiative(character).combat.initiativeModifier, -2);
  assert.equal(character.combat, undefined);
  character.derivedOverrides.initiative = 0;
  assert.equal(projectInitiative(character).combat.initiativeModifier, 0);
  character.derivedOverrides.initiative = -8;
  assert.equal(projectInitiative(character).combat.initiativeModifier, -8);
  character.derivedOverrides.initiative = 1001;
  assert.throws(() => projectInitiative(character), /−1000 and 1000/);
  assert.equal(projectInitiative(character, { required: false }).combat, undefined);
});
