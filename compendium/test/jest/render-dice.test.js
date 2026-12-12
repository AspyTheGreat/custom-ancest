// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rendererDiceSource = readFileSync(resolve(__dirname, "../../js/render-dice.js"), "utf8");

function createContext() {
  const context = vm.createContext({
    Renderer: {},
    window: { addEventListener() {} },
    document: {},
    Parser: { _decimalSeparator: "." },
    SortUtil: { ascSortProp(key, a, b) { return a[key] - b[key]; } },
    JqueryUtil: {},
    InputUiUtil: {},
    UiUtil: {},
    ExtensionUtil: { doSendRoll() {} },
    console,
  });
  vm.runInContext(`
    if (!Array.prototype.partition) Array.prototype.partition = function (fn) {
      const yes = [], no = [];
      for (const value of this) (fn(value) ? yes : no).push(value);
      return [yes, no];
    };
    if (!Array.prototype.sum) Array.prototype.sum = function () { return this.reduce((a, b) => a + b, 0); };
    if (!Array.prototype.last) Array.prototype.last = function () { return this[this.length - 1]; };
  `, context);
  vm.runInContext(rendererDiceSource, context);
  return context;
}

function evaluate(formula, randomSequence) {
  const context = createContext();
  const random = randomSequence.slice();
  context.RollerUtil = {
    randomise(max, min = 1) { return random.length ? random.shift() : min; },
    isCrypto() { return true; },
  };
  const parsed = context.Renderer.dice.lang.getTree3(formula, false);
  expect(parsed).not.toBeNull();
  return parsed.tree.evl({});
}

function evaluateWithMeta(formula, randomSequence) {
  const context = createContext();
  const random = randomSequence.slice();
  context.RollerUtil = {
    randomise(max, min = 1) { return random.length ? random.shift() : min; },
    isCrypto() { return true; },
  };
  const parsed = context.Renderer.dice.lang.getTree3(formula, false);
  expect(parsed).not.toBeNull();
  return { total: parsed.tree.evl({}), meta: parsed.meta };
}

test("kh keeps one highest die by default and khX keeps X highest dice", () => {
  expect(evaluate("4d6kh", [4, 3, 2, 1])).toBe(4);
  expect(evaluate("4d6kh1", [4, 3, 2, 1])).toBe(4);
  expect(evaluate("4d6kh2", [4, 3, 2, 1])).toBe(7);
  expect(evaluate("4d6kh3", [4, 3, 2, 1])).toBe(9);
});

test("dh and dl drop one die by default and accept an explicit count", () => {
  expect(evaluate("4d6dl", [4, 3, 2, 1])).toBe(9);
  expect(evaluate("4d6dl2", [4, 3, 2, 1])).toBe(7);
  expect(evaluate("4d6dh", [4, 3, 2, 1])).toBe(6);
  expect(evaluate("4d6dh2", [4, 3, 2, 1])).toBe(3);
});

test("! recursively explodes maximum rolls with no explicit explosion limit", () => {
  expect(evaluate("1d6!", [6, 6, 6, 3])).toBe(21);
  expect(evaluate("1d6!", [6, 6, 6, 6, 6, 3])).toBe(33);
});

test("!! explodes initial maximums once without chaining the added dice", () => {
  expect(evaluate("1d6!!", [6, 6, 3])).toBe(12);
  expect(evaluate("1d6!", [6, 6, 3])).toBe(15);
  expect(evaluate("2d6!!", [6, 6, 3, 6, 5])).toBe(21);
});

test("[[...]] marks a roll total-only and still evaluates its formula", () => {
  const wrapped = evaluateWithMeta("[[2d6+4]]", [2, 3]);
  expect(wrapped.total).toBe(9);
  expect(wrapped.meta.isTotalOnly).toBe(true);

  const embedded = evaluateWithMeta("1d6+[[1d4]]", [2, 3]);
  expect(embedded.total).toBe(5);
  expect(embedded.meta.isTotalOnly).toBe(true);
});

test("ro rerolls only the first matching result once", () => {
  expect(evaluate("4d4ro<3", [1, 4, 2, 3, 4])).toBe(13); // replaces the first matching 1
  expect(evaluate("1d4ro<2", [1, 4, 2])).toBe(4);
  expect(evaluate("1d4ro<2", [1, 4])).toBe(4);
  expect(evaluate("1d4ro<2", [2, 4])).toBe(2);
  expect(evaluate("1d4ro>2", [3, 1])).toBe(1);
  expect(evaluate("1d4ro>2", [3, 4])).toBe(4); // the reroll itself is not scanned again
  expect(evaluate("1d4ro>2", [1, 4])).toBe(1);
});

test("rr rerolls all matching results in the initial result once", () => {
  expect(evaluate("4d4rr<2", [1, 4, 2, 3, 4, 3])).toBe(13);
  expect(evaluate("4d4rr<2", [1, 4, 1, 3, 4, 2])).toBe(13);
  expect(evaluate("4d4rr>2", [3, 4, 2, 1, 1, 1])).toBe(5);
  expect(evaluate("4d4rr>2", [3, 4, 2, 1, 1, 2])).toBe(6);
});

test("ra recursively rerolls matching results, including matching rerolls", () => {
  expect(evaluate("1d4ra<3", [1, 1, 1, 4])).toBe(4);
  expect(evaluate("1d4ra<3", [1, 1, 1, 4, 2])).toBe(4);
  expect(evaluate("1d4ra<3", [4, 1, 1, 1])).toBe(4); // original 4 does not match
  expect(evaluate("1d4ra>2", [3, 4, 1, 1])).toBe(1);
});

test("rX replacement modifiers replace matching results without rerolling", () => {
  expect(evaluate("4d6r3<3", [1, 2, 3, 4])).toBe(13);
  expect(evaluate("4d6r3>3", [1, 2, 3, 4])).toBe(9);
  expect(evaluate("2d6r3<3", [3, 4])).toBe(7);
});
