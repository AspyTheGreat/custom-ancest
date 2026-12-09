// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../vtt-character-catalog.js"), "utf8");
const catalogFile = "character-catalog.json";
const endpoint = "/.netlify/functions/characterSync";
const makeCatalog = () => ({
  schemaVersion: 1,
  renderer: "sheet-prototype/index.html",
  campaigns: [
    { id: "iron-harbor", name: "Iron Harbor", characters: [
      { id: "aldric", name: "Aldric", path: "iron-harbor/aldric.json", public: true },
      { id: "nyra", name: "Nyra", path: "iron-harbor/nyra.json", public: true },
    ] },
    { id: "lantern-road", name: "The Lantern Road", characters: [
      { id: "rowan", name: "Rowan", path: "lantern-road/rowan.json", public: true },
    ] },
  ],
});

function service(respond, origin = "https://archive.test") {
  const window = {};
  vm.runInNewContext(source, {
    window, URL,
    document: { currentScript: { src: `${origin}/project/VTT/vtt-character-catalog.js` } },
    async fetch(url, options) {
      assert.equal(url.origin, origin);
      assert.equal(options.mode, "same-origin");
      assert.equal(options.redirect, "error");
      if (url.pathname === endpoint) assert.equal(options.cache, "no-store");
      return respond(url.pathname.replace("/project/VTT/", ""), url);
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
      return Response.json({ character: { schemaVersion: 1, id: "nyra", name } });
    }
    assert.equal(file, catalogFile);
    return Response.json(makeCatalog());
  });
  const first = await catalog.read();
  assert.equal(await catalog.read(), first);
  assert.deepEqual(requests, [catalogFile]);
  assert.equal(first.campaigns.size, 2);
  const entry = first.sheets.get("iron-harbor/nyra");
  assert.equal(catalog.rendererUrl(entry, true, true).href,
    "https://archive.test/project/sheet-prototype/index.html?campaign=iron-harbor&character=nyra&embedded=1&live=1");
  assert.equal((await catalog.character(entry)).name, "Nyra from GitHub");
  name = "Nyra after another export";
  assert.equal((await catalog.character(entry)).name, name);
  assert.deepEqual(requests, [catalogFile, endpoint, endpoint]);
});

test("catalog paths reject traversal and a failed read can be retried", async () => {
  let attempts = 0;
  const catalog = service(() => {
    const manifest = makeCatalog();
    if (++attempts === 1) manifest.campaigns[0].characters[0].path = "../private.json";
    return { ok: true, json: () => manifest };
  });
  await assert.rejects(catalog.read(), /Invalid character in the character catalog/);
  assert.equal((await catalog.read()).sheets.size, 3);
});

test("the deployed catalog omits demo entries and external renderer URLs are rejected", async () => {
  const deployed = service(file => {
    assert.equal(file, catalogFile);
    return Response.json(require("../character-catalog.json"));
  });
  const { sheets } = await deployed.read();
  assert.equal(sheets.has("iron-harbor/aldric"), false);
  const external = service(() => Response.json({ ...makeCatalog(), renderer: "https://example.test/sheet.html" }));
  await assert.rejects(external.read(), /Invalid character renderer path/);
});

test("duplicate names across campaigns stay distinct and document identity is checked", async () => {
  const manifest = makeCatalog();
  manifest.campaigns[1].characters[0].name = manifest.campaigns[0].characters[0].name;
  const catalog = service(file => Response.json(file === catalogFile ? manifest : {
    character: { schemaVersion: 1, id: "aldric", name: "Aldric" },
  }));
  const { sheets } = await catalog.read();
  assert.equal(sheets.get("iron-harbor/aldric").name, sheets.get("lantern-road/rowan").name);
  await assert.rejects(catalog.character(sheets.get("lantern-road/rowan")), /does not match/);
});

test("the standalone renderer does not request entries omitted from the public allowlist", async () => {
  const manifest = makeCatalog();
  delete manifest.campaigns[0].characters[0].public;
  const catalog = service(file => {
    assert.equal(file, catalogFile);
    return Response.json(manifest);
  });
  const { sheets } = await catalog.read();
  await assert.rejects(catalog.character(sheets.get("iron-harbor/aldric")), /unavailable in the public catalog/);
});

test("a failed runtime read never requests a static copy", async () => {
  for (const origin of ["https://archive.test", "http://localhost:8000"]) {
    const catalog = service(file => {
      if (file === catalogFile) return Response.json(makeCatalog());
      assert.equal(file, endpoint);
      return new Response("Missing function", { status: 404 });
    }, origin);
    const { sheets } = await catalog.read();
    await assert.rejects(catalog.character(sheets.get("iron-harbor/aldric")), /latest character sheet \(HTTP 404\)/);
  }
});
