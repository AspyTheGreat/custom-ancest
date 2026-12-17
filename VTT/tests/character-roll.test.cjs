// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS)
// SPDX-License-Identifier: AGPL-3.0-or-later

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createChatFixture(postCharacterRoll, post) {
  const listeners = new Map();
  const sent = [];
  const posted = [];
  const animations = [];
  let setStatus;
  let receiveMessages;
  const replies = [];
  const sheetWindow = { postMessage(message, origin) { replies.push({ message, origin }); } };
  const wrapper = { dataset: { sheetId: "creator-owner/s-character" } };
  const frame = {
    contentWindow: sheetWindow,
    closest(selector) { assert.equal(selector, ".vtt-sheet-window"); return wrapper; },
  };
  const element = () => {
    const children = [];
    return {
      dataset: {},
      addEventListener() {},
      setAttribute() {},
      replaceChildren() { children.length = 0; },
      append(...items) { children.push(...items); },
      insertBefore(item, next) {
        const index = next ? children.indexOf(next) : -1;
        if (index < 0) children.push(item);
        else children.splice(index, 0, item);
      },
      classList: { toggle() {} },
      get children() { return children; },
      get firstElementChild() { return children[0] || null; },
      get lastElementChild() { return children[children.length - 1] || null; },
      scrollHeight: 0,
      scrollTop: 0,
      clientHeight: 1,
    };
  };
  const log = element();
  const elements = new Map([
    ["room-chat", { ...element(), open: false }],
    ["pin-chat", { ...element(), getAttribute: () => "false" }],
    ["chat-log", log],
    ["chat-form", element()],
    ["chat-message", { ...element(), value: "" }],
    ["chat-send", element()],
    ["chat-connection", { ...element(), textContent: "" }],
    ["chat-status", { ...element(), textContent: "" }],
  ]);
  const context = vm.createContext({
    document: {
      getElementById: id => elements.get(id),
      createElement: element,
      querySelectorAll: selector => selector === ".vtt-sheet-window iframe" ? [frame] : [],
      addEventListener() {},
    },
    window: {
      VttDiceEffects: { enable() {}, clear() {}, play(roll) { animations.push(roll); } },
      addEventListener(type, listener) { listeners.set(type, listener); },
      clearTimeout() {},
      setTimeout() {},
    },
    location: { origin: "https://nat1.test" },
    localStorage: { getItem: () => null, setItem() {} },
    crypto: { randomUUID: () => "request-id" },
    matchMedia: () => ({ matches: true }),
    console,
  });
  vm.runInContext(readFileSync(resolve(__dirname, "../vtt-chat.js"), "utf8"), context);
  context.window.VttChat.open({
    watch(onMessages, onStatus) { receiveMessages = onMessages; setStatus = onStatus; },
    async postCharacterRoll(request, roll) {
      sent.push({ request, roll });
      if (postCharacterRoll) return postCharacterRoll(request, roll);
      return {
        id: "1",
        body: roll.label,
        display_name: "Player",
        roll: {
          kind: "character", character: roll.name, label: roll.label,
          formula: roll.formula, total: 20, terms: [{ sign: 1, faces: [16, 20], keptFaces: [16] }],
        },
      };
    },
    async post(request, message) {
      posted.push({ request, message });
      if (post) return post(request, message);
      return { id: "9", body: message, display_name: "Player", roll: null };
    },
  });

  return {
    sent,
    posted,
    animations,
    replies,
    sendMessage(message, context = {}, source = sheetWindow) {
      listeners.get("message")({
        origin: "https://nat1.test",
        source,
        data: {
          namespace: "nat1-character-sheet",
          version: 1,
          type: "chat-message-request",
          characterId: wrapper.dataset.sheetId,
          data: {
            requestId: "30000000-0000-4000-8000-000000000002",
            message,
            ...context,
          },
        },
      });
    },
    receive(source = sheetWindow, context = {}) {
      listeners.get("message")({
        origin: "https://nat1.test",
        source,
        data: {
          namespace: "nat1-character-sheet",
          version: 1,
          type: "roll-request",
          characterId: wrapper.dataset.sheetId,
          data: {
            requestId: "30000000-0000-4000-8000-000000000001",
            formula: "2d20kh1+4", label: "Perception", name: "Sable",
            ...context,
          },
        },
      });
    },
    markReady() { setStatus(null); },
    emit(messages, animate = false) { receiveMessages(messages, animate); },
    log,
  };
}

test("Supabase accepts live roll-mode edits and routes room dice through the shared formula parser", () => {
  const sql = readFileSync(resolve(__dirname, "../supabase.sql"), "utf8");
  const sync = readFileSync(resolve(__dirname, "../vtt-sync.js"), "utf8");
  assert.match(sql, /'settings\.rollQuery'/);
  assert.match(sql, /create or replace function public\.vtt_roll_formula\(p_formula text\)/);
  assert.match(sql, /result := public\.vtt_roll_formula\(dice\[1\]\) \|\| jsonb_build_object\('kind', 'scripted'\)/);
  assert.match(sql, /d\[hl\]\[0-9\]\{0,3\}\|k\[hl\]\[0-9\]\{0,3\}\|!!\|!/);
  assert.match(sql, /hide_details := formula ~/);
  assert.match(sql, /'hideDetails', hide_details/);
  assert.match(sql, /elsif modifier = '!!' then/);
  assert.match(sql, /array_agg\(item\.face_index order by faces\[item\.face_index\] desc, item\.face_index\)[\s\S]*from unnest\(retained_indexes\) as item\(face_index\)/);
  assert.match(sql, /array_agg\(item\.face_index order by faces\[item\.face_index\] asc, item\.face_index\)[\s\S]*from unnest\(retained_indexes\) as item\(face_index\)/);
  assert.match(sql, /r\[0-9\]\{1,4\}\[<>\]\[0-9\]\{1,4\}/);
  assert.match(sql, /replacement_match := regexp_match\(modifier, '\^r\(\[0-9\]\{1,4\}\)\(\[<>\]\)\(\[0-9\]\{1,4\}\)\$'\)/);
  assert.match(sql, /faces\[i\] := replacement/);
  assert.match(sql, /p_roll_context text, p_effect_context text/);
  assert.match(sql, /roll_context = coalesce\(p_roll_context, chronicle_event\.roll_context\)/);
  assert.match(sql, /select public\.vtt_post_character_roll\(p_room, p_request, p_formula, p_label, p_character_name, null, null\)/);
  assert.match(sync, /if \(roll\.rollContext !== undefined \|\| roll\.effectContext !== undefined\) \{[\s\S]*p_roll_context = roll\.rollContext \?\? null;[\s\S]*p_effect_context = roll\.effectContext \?\? null;/);
});

test("VTT accepts roll requests only from the matching open sheet and queues until chat is ready", async () => {
  const fixture = createChatFixture();
  fixture.receive({});
  assert.equal(fixture.sent.length, 0);

  fixture.receive();
  assert.equal(fixture.sent.length, 0);
  fixture.markReady();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(fixture.sent.length, 1);
  assert.equal(fixture.sent[0].request, "request-id");
  assert.deepEqual({ ...fixture.sent[0].roll }, {
    requestId: "30000000-0000-4000-8000-000000000001",
    formula: "2d20kh1+4",
    label: "Perception",
    name: "Sable",
  });
  assert.equal(fixture.replies[0].message.type, "roll-result");
  assert.equal(fixture.replies[0].message.data.requestId, "30000000-0000-4000-8000-000000000001");
  assert.equal(fixture.replies[0].message.data.total, 20);
});

test("VTT preserves explicit attack and damage context from character-sheet rolls", async () => {
  const fixture = createChatFixture();
  fixture.receive(undefined, { rollContext: "attack", effectContext: "damage" });
  fixture.markReady();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(fixture.sent.length, 1);
  assert.equal(fixture.sent[0].roll.rollContext, "attack");
  assert.equal(fixture.sent[0].roll.effectContext, "damage");
});

test("VTT character-roll chat keeps spell save DC and attribute in the roll label", () => {
  const fixture = createChatFixture();
  fixture.emit([{
    id: "2",
    body: "Fireball (DC 15 Dexterity saving throw)",
    display_name: "Player",
    roll: {
      kind: "character",
      character: "Sable",
      label: "Fireball (DC 15 Dexterity saving throw)",
      formula: "1d20",
      total: 11,
      terms: [{ sign: 1, faces: [11], keptFaces: [11] }],
    },
  }]);

  assert.equal(
    fixture.log.children[0].children[1].textContent,
    "Sable · Fireball (DC 15 Dexterity saving throw): 11",
  );
});

test("VTT returns a posting error to the character sheet", async () => {
  const fixture = createChatFixture(async () => { throw new Error("The room rejected the roll."); });
  fixture.receive();
  fixture.markReady();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(fixture.replies[0].message.type, "roll-result");
  assert.equal(fixture.replies[0].message.data.error, "The room rejected the roll.");
});

test("VTT posts spell messages from the matching open sheet and replies to the sheet", async () => {
  const fixture = createChatFixture();
  const body = "Fireball | Save: DC 15 Dexterity saving throw | Damage: 8d6 fire - A bright streak flashes.";
  fixture.sendMessage(body);
  assert.equal(fixture.posted.length, 0);
  fixture.markReady();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(fixture.posted.length, 1);
  assert.equal(fixture.posted[0].message, body);
  assert.equal(fixture.replies[0].message.type, "chat-message-result");
  assert.equal(fixture.replies[0].message.data.requestId, "30000000-0000-4000-8000-000000000002");
  assert.equal(fixture.replies[0].message.data.ok, true);
});

test("VTT returns a chat message posting error to the character sheet", async () => {
  const fixture = createChatFixture(undefined, async () => { throw new Error("The room rejected the message."); });
  fixture.sendMessage("Fireball");
  fixture.markReady();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(fixture.replies[0].message.type, "chat-message-result");
  assert.equal(fixture.replies[0].message.data.error, "The room rejected the message.");
});

test("VTT ignores spell messages from other sheets and over the length limit", async () => {
  const fixture = createChatFixture();
  fixture.sendMessage("Fireball", {}, {});
  fixture.sendMessage("x".repeat(301));
  fixture.markReady();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(fixture.posted.length, 0);
  assert.equal(fixture.replies.length, 0);
});

test("room chat renders scripted formulas and kept dice details", () => {
  const fixture = createChatFixture();
  fixture.markReady();
  fixture.emit([{
    id: "2",
    body: "/roll 2d20kh1+4",
    display_name: "Player",
    roll: {
      kind: "scripted",
      formula: "2d20kh1+4",
      total: 24,
      count: 2,
      sides: 20,
      faces: [20, 8],
      terms: [
        { sign: 1, faces: [20, 8], keptFaces: [20] },
        { sign: 1, modifier: 4 },
      ],
    },
  }]);

  const [, result, breakdown] = fixture.log.children[0].children;
  assert.equal(result.textContent, "Rolled 2d20kh1+4: 24");
  assert.equal(breakdown.textContent, "2d20kh1+4: + [20, 8] (kept 20) + 4 = 24");
});

test("room chat hides total-only formulas and dice details", () => {
  const fixture = createChatFixture();
  fixture.emit([{
    id: "3",
    body: "/roll [[2d20kh1+4]]",
    display_name: "Player",
    roll: {
      kind: "scripted",
      formula: "2d20kh1+4",
      total: 24,
      count: 2,
      sides: 20,
      faces: [20, 8],
      hideDetails: true,
      terms: [{ sign: 1, faces: [20, 8], keptFaces: [20] }, { sign: 1, modifier: 4 }],
    },
  }], true);

  const [, result] = fixture.log.children[0].children;
  assert.equal(result.textContent, "Rolled: 24");
  assert.equal(fixture.log.children[0].children.length, 2);
  assert.equal(fixture.animations.length, 0);
});
