// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "vtt-chronicles.js"), "utf8"), { window });

test("battle report excludes unclassified rolls and summarizes edited contexts", () => {
  const report = window.VttChronicles.buildReport({
    events: [
      { actor_name: "Guest", character: "Aria", round: 1, label: "Unclassified", total: 14 },
      { actor_name: "Guest", character: "Aria", round: 1, label: "Longbow", roll_context: "attack", total: 18 },
      { actor_name: "Guest", character: "Aria", round: 1, label: "Fire Bolt", roll_context: "spell", effect_context: "damage", amount: 9, total: 9 },
      { actor_name: "Guest", character: "Aria", round: 1, label: "Fireball (DC 15 Dexterity saving throw)", roll_context: "spell", total: 14 },
      { actor_name: "Guest", character: "Aria", round: 1, label: "Damage taken", effect_context: "damage", amount: 3, total: 3 },
      { actor_name: "Guest", character: "Aria", round: 3, label: "Wisdom saving throw", roll_context: "misc", total: 12 },
      { actor_name: "Guest", character: "Aria", round: 3, label: "Potion", effect_context: "healing", amount: 5, total: 5 },
    ],
  }, "The Dawn Cataclysm", "First Contact", { start: null, end: null });

  assert.equal(report.campaignSlug, "the-dawn-cataclysm");
  assert.equal(report.battleSlug, "first-contact");
  assert.equal(report.chroniclesLog.trackedEventCount, 6);
  assert.equal(report.characters.length, 1);
  assert.equal(report.characters[0].stats.attacks.total, 1);
  assert.equal(report.characters[0].stats.damage, 9);
  assert.equal(report.characters[0].stats.damageTaken, 3);
  assert.equal(report.characters[0].stats.healing, 5);
  assert.equal(report.characters[0].stats.saves.forced, 1);
  assert.equal(report.characters[0].stats.defense.savesMade, 1);
  assert.equal(report.characters[0].stats.defense.savesTotal, 1);
  assert.equal(report.characters[0].rounds.length, 3);
  assert.deepEqual(
    JSON.parse(JSON.stringify(report.roundSummaries.map(round => [round.round, round.totals.damage, round.totals.healing]))),
    [[1, 9, 0], [2, 0, 0], [3, 0, 5]],
  );
});
