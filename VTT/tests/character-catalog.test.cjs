// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "../../character-sheets");
const source = fs.readFileSync(path.join(root, "catalog.js"), "utf8");
const readJson = file => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const endpoint = "/.netlify/functions/characterSync";

function service(respond, origin = "https://archive.test") {
  const window = {};
  vm.runInNewContext(source, {
    window, URL,
    document: { currentScript: { src: `${origin}/project/character-sheets/catalog.js` } },
    async fetch(url, options) {
      assert.equal(url.origin, origin);
      assert.equal(options.mode, "same-origin");
      assert.equal(options.redirect, "error");
      if (url.pathname === endpoint) assert.equal(options.cache, "no-store");
      return respond(url.pathname.replace("/project/character-sheets/", ""), url);
    },
  });
  return window.Nat1CharacterSheets;
}

test("the manifest loads first and the standalone sheet gets current data by reference on every read", async () => {
  const requests = [];
  let name = "Nyra from GitHub";
  const catalog = service((file, url) => {
    requests.push(file);
    if (file === endpoint) {
      assert.deepEqual([...url.searchParams], [["reference", "iron-harbor/nyra"]]);
      return Response.json({ character: { ...readJson("iron-harbor/nyra.json"), name } });
    }
    return { ok: true, json: () => readJson(file) };
  });
  const first = await catalog.read();
  assert.equal(await catalog.read(), first);
  assert.deepEqual(requests, ["manifest.json"]);
  assert.equal(first.campaigns.size, 2);
  const entry = first.sheets.get("iron-harbor/nyra");
  assert.equal(catalog.rendererUrl(entry, true).href,
    "https://archive.test/project/character-sheets/renderer/index.html?campaign=iron-harbor&character=nyra&embedded=1");
  assert.equal((await catalog.character(entry)).name, "Nyra from GitHub");
  name = "Nyra after another export";
  assert.equal((await catalog.character(entry)).name, name);
  assert.deepEqual(requests, ["manifest.json", endpoint, endpoint]);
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
  const catalog = service(file => Response.json(file === "manifest.json" ? manifest : { character: readJson("iron-harbor/aldric.json") }));
  const { sheets } = await catalog.read();
  assert.equal(sheets.get("iron-harbor/aldric").name, sheets.get("lantern-road/rowan").name);
  await assert.rejects(catalog.character(sheets.get("lantern-road/rowan")), /does not match/);
});

test("the standalone renderer does not request entries omitted from the public allowlist", async () => {
  const manifest = readJson("manifest.json");
  delete manifest.campaigns[0].characters[0].public;
  const catalog = service(file => {
    assert.equal(file, "manifest.json");
    return Response.json(manifest);
  });
  const { sheets } = await catalog.read();
  await assert.rejects(catalog.character(sheets.get("iron-harbor/aldric")), /unavailable in the public catalog/);
});

test("a hosted runtime read failure does not use a deployed copy", async () => {
  const catalog = service(file => {
    if (file === "manifest.json") return Response.json(readJson(file));
    assert.equal(file, endpoint);
    return new Response("Missing function", { status: 404 });
  });
  const { sheets } = await catalog.read();
  await assert.rejects(catalog.character(sheets.get("iron-harbor/aldric")), /latest character sheet \(HTTP 404\)/);
});

test("a loopback static preview can use fixtures when the function is absent", async () => {
  let fetchFixture = true;
  const catalog = service(file => {
    if (file === endpoint) return fetchFixture ? new Response("Missing function", { status: 404 })
      : Response.json({ message: "Unavailable" }, { status: 404 });
    return Response.json(readJson(file));
  }, "http://localhost:8000");
  const { sheets } = await catalog.read();
  const entry = sheets.get("iron-harbor/aldric");
  assert.equal((await catalog.character(entry)).name, readJson(entry.path).name);
  fetchFixture = false;
  await assert.rejects(catalog.character(entry), /latest character sheet \(HTTP 404\)/);
});
