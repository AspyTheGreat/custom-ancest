const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "../../character-sheets");
const source = fs.readFileSync(path.join(root, "catalog.js"), "utf8");
const readJson = file => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));

function service(respond) {
  const window = {};
  vm.runInNewContext(source, {
    window, URL,
    document: { currentScript: { src: "https://archive.test/project/character-sheets/catalog.js" } },
    async fetch(url, options) {
      assert.equal(url.origin, "https://archive.test");
      assert.equal(options.mode, "same-origin");
      assert.equal(options.redirect, "error");
      return respond(url.pathname.replace("/project/character-sheets/", ""));
    },
  });
  return window.Nat1CharacterSheets;
}

test("the manifest loads first and character data loads only when requested", async () => {
  const requests = [];
  const catalog = service(file => {
    requests.push(file);
    return { ok: true, json: () => readJson(file) };
  });
  const first = await catalog.read();
  assert.equal(await catalog.read(), first);
  assert.deepEqual(requests, ["manifest.json"]);
  assert.equal(first.campaigns.size, 2);
  const entry = first.sheets.get("iron-harbor/nyra");
  assert.equal(catalog.rendererUrl(entry, true).href,
    "https://archive.test/project/character-sheets/renderer/index.html?campaign=iron-harbor&character=nyra&embedded=1");
  assert.equal((await catalog.character(entry)).name, "Nyra Ashveil");
  assert.deepEqual(requests, ["manifest.json", "iron-harbor/nyra.json"]);
});

test("catalog paths reject traversal and a failed read can be retried", async () => {
  let attempts = 0;
  const catalog = service(() => {
    const manifest = readJson("manifest.json");
    if (++attempts === 1) manifest.campaigns[0].characters[0].path = "../private.json";
    return { ok: true, json: () => manifest };
  });
  await assert.rejects(catalog.read(), /Invalid character in the character catalog/);
  assert.equal((await catalog.read()).sheets.size, 3);
});

test("duplicate names across campaigns stay distinct and document identity is checked", async () => {
  const manifest = readJson("manifest.json");
  manifest.campaigns[1].characters[0].name = manifest.campaigns[0].characters[0].name;
  const catalog = service(file => ({ ok: true, json: () => file === "manifest.json" ? manifest : readJson("iron-harbor/aldric.json") }));
  const { sheets } = await catalog.read();
  assert.equal(sheets.get("iron-harbor/aldric").name, sheets.get("lantern-road/rowan").name);
  await assert.rejects(catalog.character(sheets.get("lantern-road/rowan")), /does not match/);
});
