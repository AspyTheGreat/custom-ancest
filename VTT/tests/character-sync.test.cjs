// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const test = require("node:test");
const vm = require("node:vm");
const deployedHandlerPath = require.resolve("../../netlify/functions/characterSync.js");
const { handler: deployedHandler } = require(deployedHandlerPath);
const fields = require("../vtt-character-document.js");

const dm = "10000000-0000-4000-8000-000000000001";
const player = "10000000-0000-4000-8000-000000000002";
const room = "10000000-0000-4000-8000-000000000003";
const reference = "iron-harbor/aldric";
const catalogPath = "iron-harbor/aldric.json";
const path = `VTT/character-data/${catalogPath}`;
const base = { schemaVersion: 1, id: "aldric", name: "Aldric", combat: { hitPoints: { current: 20 } }, extra: ["a", "b"] };
const digest = data => createHash("sha256").update(fields.canonical(data)).digest("hex");
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });

const functionRequire = createRequire(deployedHandlerPath);
const functionContext = {
  exports: {}, process, Buffer, URL, AbortSignal, fetch: (...args) => globalThis.fetch(...args),
  require(id) {
    if (id === "../../VTT/character-catalog.json") {
      return { campaigns: [{ id: "iron-harbor", name: "Iron Harbor", characters: [
        { id: "aldric", path: catalogPath, public: true },
      ] }] };
    }
    return functionRequire(id);
  },
};
vm.runInNewContext(readFileSync(deployedHandlerPath, "utf8"), functionContext, { filename: deployedHandlerPath });
const { handler } = functionContext.exports;

test("the deployed function rejects retired demo references before accessing external services", async t => {
  const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected network request"); });
  const publicRead = await deployedHandler({ httpMethod: "GET", queryStringParameters: { reference } });
  const roomSync = await deployedHandler({ httpMethod: "POST", headers: { authorization: "Bearer manager-test-token" },
    body: JSON.stringify({ action: "seed", reference, roomId: room }) });
  assert.equal(publicRead.statusCode, 404);
  assert.equal(roomSync.statusCode, 404);
  assert.equal(fetch.mock.callCount(), 0);
});

function fixture(t, { secretKey = "", legacyKey = "test-db-key", branch = "existing" } = {}) {
  const keys = { SUPABASE_URL: "https://db.test", SUPABASE_SECRET_KEY: secretKey, SUPABASE_SERVICE_ROLE_KEY: legacyKey,
    GITHUB_OWNER: "archive", GITHUB_REPO: "world", GITHUB_TOKEN: "test-github-key", GITHUB_BRANCH: branch,
    VTT_CHARACTER_SYNC_MANAGERS: JSON.stringify({ [dm]: ["iron-harbor/*"] }) };
  const saved = Object.fromEntries(Object.keys(keys).map(key => [key, process.env[key]]));
  Object.assign(process.env, keys);
  const state = { doc: structuredClone(base), sha: "a".repeat(40), reads: 0, puts: 0, databaseCalls: 0, metadataError: false };
  const mock = t.mock.method(globalThis, "fetch", async (address, options) => {
    const url = new URL(address);
    if (url.hostname === "db.test") {
      assert.equal(options.headers.apikey, secretKey.trim() || legacyKey);
      if (url.pathname === "/auth/v1/user") {
        if (options.headers.Authorization === "Bearer player-test-token") return json({ id: player });
        if (options.headers.Authorization === "Bearer manager-test-token") return json({ id: dm });
        return json({}, 401);
      }
      state.databaseCalls++;
      assert.equal(url.pathname, "/rest/v1/rpc/vtt_git_character");
      assert.equal("Authorization" in options.headers, !secretKey.trim());
      if (!secretKey.trim()) assert.equal(options.headers.Authorization, `Bearer ${legacyKey}`);
      const request = JSON.parse(options.body);
      const data = request.p_data;
      assert.equal(request.p_reference, reference);
      if (request.p_room !== room) return json({ code: "42501" }, 403);
      if (["read", "read-seed"].includes(request.p_action)) return json({ owner: request.p_actor === dm, record: state.row });
      if (request.p_action === "seed") {
        state.row ??= { id: "sheet", reference, file_path: path, synced_hash: data.hash, github_sha: data.sha,
          revision: 0, sync_revision: 0, raw_json: data.document };
        return json({ conflict: false, record: state.row });
      }
      if (state.metadataError) return json({}, 503);
      if (data.syncRevision !== state.row.sync_revision || (request.p_action === "import" && data.revision !== state.row.revision)) {
        return json({ conflict: true, record: state.row });
      }
      if (request.p_action === "import" && digest(data.document) !== digest(state.row.raw_json)) {
        state.row.raw_json = data.document;
        state.row.revision++;
      }
      if (data.hash !== state.row.synced_hash || data.sha !== state.row.github_sha) state.row.sync_revision++;
      state.row.synced_hash = data.hash;
      state.row.github_sha = data.sha;
      return json({ conflict: false, record: state.row });
    }
    assert.equal(url.hostname, "api.github.com");
    assert.equal(url.pathname, `/repos/archive/world/contents/${path}`);
    assert.equal(options.headers.Authorization, "Bearer test-github-key");
    if (options.method === "PUT") {
      state.puts++;
      const data = JSON.parse(options.body);
      assert.equal(data.branch, branch);
      assert.equal(data.sha, state.sha);
      assert.equal(data.message, "Update character sheet: Aldric [skip netlify]");
      if (state.rejectPut) return json({}, 409);
      state.doc = JSON.parse(Buffer.from(data.content, "base64"));
      state.sha = String(state.puts).repeat(40);
      state.duringPut?.();
      return json({ content: { sha: state.sha } });
    }
    state.reads++;
    assert.equal(options.cache, "no-store");
    assert.equal(url.searchParams.get("ref"), branch);
    const content = JSON.stringify(state.doc, null, 2);
    state.duringRead?.();
    return json({ type: "file", path, sha: state.sha, size: Buffer.byteLength(content), encoding: "base64",
      content: Buffer.from(content).toString("base64") });
  });
  t.after(() => {
    mock.mock.restore();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const call = async (action, extras = {}, token = "manager-test-token") => {
    const result = await handler({ httpMethod: "POST", headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, reference, roomId: room, ...extras }) });
    return { status: result.statusCode, ...JSON.parse(result.body) };
  };
  const changeDatabase = hp => { state.row.raw_json.combat.hitPoints.current = hp; state.row.revision++; };
  const changeGit = (hp, sha = "b") => { state.doc.combat.hitPoints.current = hp; state.sha = sha.repeat(40); };
  return { state, call, changeDatabase, changeGit };
}

test("the canonical fingerprint ignores layout and object order and preserves array order", () => {
  assert.equal(digest({ b: [3, 4], a: { y: 1, x: 2 } }), digest({ a: { x: 2, y: 1 }, b: [3, 4] }));
  assert.notEqual(digest({ a: [1, 2] }), digest({ a: [2, 1] }));
});

test("character initiative uses explicit signed integers before the Dexterity fallback", () => {
  assert.equal(fields.initiativeModifier({ abilities: { dexterity: 8 }, combat: { initiativeModifier: 3 } }), 3);
  assert.equal(fields.initiativeModifier({ abilities: { dexterity: 18 }, combat: { initiativeModifier: 0 } }), 0);
  assert.equal(fields.initiativeModifier({ abilities: { dexterity: 7 }, combat: { initiativeModifier: "20" } }), -2);
  assert.equal(fields.initiativeModifier({ abilities: { dexterity: 17 } }), 3);
  assert.equal(fields.initiativeModifier({}), 0);
});

test("seeding an existing document preserves gameplay changes without calling GitHub", async t => {
  const { state, call, changeDatabase } = fixture(t);
  assert.equal((await call("seed")).status, 200);
  changeDatabase(10);
  const live = await call("seed");
  assert.equal(live.record.raw_json.combat.hitPoints.current, 10);
  assert.deepEqual(live.record.raw_json.extra, ["a", "b"]);
  assert.equal(state.reads, 1);
});

test("unauthenticated, unauthorized, and arbitrary repository requests never reach GitHub", async t => {
  const { state, call } = fixture(t);
  assert.equal((await call("export", {}, "expired-test-token")).status, 401);
  assert.equal((await call("export", {}, "player-test-token")).status, 403);
  assert.equal((await call("import", { roomId: dm })).status, 403);
  assert.equal((await call("export", { path: "private.json" })).status, 400);
  assert.equal((await call("check", { reference: "not/catalogued" })).status, 404);
  process.env.VTT_CHARACTER_SYNC_MANAGERS = JSON.stringify({ [dm]: ["lantern-road/*"] });
  assert.equal((await call("export")).status, 403);
  assert.equal(state.reads + state.puts, 0);
});

test("an opaque Supabase secret alone supports user verification and privileged database writes", async t => {
  const { state, call, changeDatabase } = fixture(t, { secretKey: "sb_secret_test-db-key", legacyKey: "" });
  assert.equal((await call("seed")).status, 200);
  changeDatabase(12);
  assert.equal((await call("export")).committed, true);
  assert.equal(state.doc.combat.hitPoints.current, 12);
});

test("the Supabase secret takes precedence and preserves the room and manager checks", async t => {
  const { state, call } = fixture(t, { secretKey: "sb_secret_preferred" });
  assert.equal((await call("export", {}, "expired-test-token")).status, 401);
  assert.equal(state.databaseCalls, 0);
  assert.equal((await call("export", { roomId: dm })).status, 403);
  assert.equal((await call("export", {}, "player-test-token")).status, 403);
  assert.equal(state.reads + state.puts, 0);
  assert.equal((await call("seed")).status, 200);
  assert.equal((await call("check")).canManage, true);
});

test("public requests read the current approved GitHub document without Supabase", async t => {
  const { state, changeGit, call } = fixture(t, { legacyKey: "" });
  delete process.env.SUPABASE_URL;
  const read = () => handler({ httpMethod: "GET", queryStringParameters: { reference } });
  const first = await read();
  assert.equal(first.statusCode, 200);
  assert.equal(first.headers["Cache-Control"], "no-store");
  assert.deepEqual(JSON.parse(first.body), { character: base });
  changeGit(15);
  const next = await read();
  assert.equal(next.statusCode, 200);
  assert.equal(JSON.parse(next.body).character.combat.hitPoints.current, 15);
  assert.equal((await call("seed")).status, 503);
  assert.equal(state.reads, 2);
  assert.equal(state.puts + state.databaseCalls, 0);
});

test("public reads, seeding, and export use vttes when no branch override is set", async t => {
  const { state, call, changeDatabase } = fixture(t, { branch: "vttes" });
  delete process.env.GITHUB_BRANCH;
  const publicSheet = await handler({ httpMethod: "GET", queryStringParameters: { reference } });
  assert.equal(publicSheet.statusCode, 200);
  assert.equal((await call("seed")).status, 200);
  changeDatabase(12);
  assert.equal((await call("export")).committed, true);
  assert.equal(state.reads, 3);
  assert.equal(state.puts, 1);
});

test("public requests reject unknown references, raw paths, and ambiguous queries before accessing GitHub", async t => {
  const { state } = fixture(t);
  const read = (queryStringParameters, multiValueQueryStringParameters) =>
    handler({ httpMethod: "GET", queryStringParameters, multiValueQueryStringParameters });
  assert.equal((await read({ reference: "other/private" })).statusCode, 404);
  assert.equal((await read({ reference: path })).statusCode, 400);
  assert.equal((await read({ reference, ref: "other-branch" })).statusCode, 400);
  assert.equal((await read({ reference }, { reference: [reference, "other/private"] })).statusCode, 400);
  assert.equal(state.reads + state.puts + state.databaseCalls, 0);
});

test("both overwrite directions require confirmation for the exact verified versions", async t => {
  const { state, call, changeDatabase, changeGit } = fixture(t);
  await call("seed");
  changeDatabase(10);
  changeGit(14);
  const prompt = await call("export");
  assert.equal(prompt.status, 409);
  changeGit(15, "c");
  const second = await call("export", { confirmation: prompt.confirmation });
  assert.equal(second.status, 409);
  assert.equal(state.puts, 0);
  assert.equal((await call("export", { confirmation: second.confirmation })).committed, true);
  changeDatabase(9);
  changeGit(17, "d");
  const importPrompt = await call("import");
  assert.equal(importPrompt.status, 409);
  const imported = await call("import", { confirmation: importPrompt.confirmation });
  assert.equal(imported.record.raw_json.combat.hitPoints.current, 17);
  assert.equal(state.puts, 1);
});

test("an export records the exact snapshot while newer database edits remain pending", async t => {
  const { state, call, changeDatabase } = fixture(t);
  await call("seed");
  changeDatabase(10);
  state.duringPut = () => changeDatabase(8);
  const result = await call("export");
  assert.equal(result.status, 200);
  assert.equal(state.doc.combat.hitPoints.current, 10);
  assert.equal(result.record.raw_json.combat.hitPoints.current, 8);
  assert.equal(result.repositoryHash, result.record.synced_hash);
  assert.notEqual(result.repositoryHash, digest(result.record.raw_json));
});

test("metadata recovery reconciles an equivalent GitHub document without a duplicate commit", async t => {
  const { state, call, changeDatabase } = fixture(t);
  await call("seed");
  changeDatabase(10);
  state.metadataError = true;
  assert.ok((await call("export")).warning);
  state.metadataError = false;
  const reconciled = await call("export");
  assert.equal(reconciled.committed, false);
  assert.equal(reconciled.record.synced_hash, digest(state.doc));
  assert.equal(state.puts, 1);
});

test("an import cannot replace a database document changed during GitHub verification", async t => {
  const { state, call, changeDatabase, changeGit } = fixture(t);
  await call("seed");
  changeGit(13);
  state.duringRead = () => changeDatabase(9);
  const result = await call("import");
  assert.equal(result.status, 409);
  assert.equal(state.row.raw_json.combat.hitPoints.current, 9);
  assert.equal(state.puts, 0);
});
