// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const roomId = "10000000-0000-4000-8000-000000000001";
const ownerId = "10000000-0000-4000-8000-000000000002";
const otherUserId = "10000000-0000-4000-8000-000000000003";
const fileId = "10000000-0000-4000-8000-000000000004";
const file = { type: "image/png", size: 1024 };
const filePath = `${roomId}/${fileId}.png`;
const initial = { id: roomId, owner_id: ownerId, revision: 0, map: null };
const scripts = ["../../Shared/account.js", "../vtt-sync.js"].map(file =>
  new vm.Script(readFileSync(path.join(__dirname, file), "utf8"), { filename: file }));
const ok = data => ({ data, error: null });

async function fixture(upload = async () => ok({ path: filePath })) {
  let active = { user: { id: ownerId, is_anonymous: true }, access_token: "owner-token" };
  let onAuthStateChange;
  const uploads = [];
  const client = {
    auth: {
      async getSession() { return ok({ session: active }); },
      onAuthStateChange(listener) { onAuthStateChange = listener; },
    },
    from(table) {
      assert.equal(table, "vtt_rooms");
      return {
        select() { return this; },
        eq(key, id) { assert.equal(key, "id"); assert.equal(id, roomId); return this; },
        async maybeSingle() { return ok(initial); },
      };
    },
    rpc(name, args) {
      assert.equal(name, "vtt_change");
      assert.equal(args.p_room, roomId);
      assert.equal(args.p_action, "map");
      assert.equal(args.p_data.path, filePath);
      return { setHeader(header, token) {
        assert.equal(header, "Authorization");
        assert.equal(token, "Bearer owner-token");
        return ok({ ...initial, revision: 1, map: args.p_data });
      } };
    },
    storage: { from(bucket) {
      assert.equal(bucket, "vtt-media");
      return {
        upload(path, file, { contentType }) {
          uploads.push({ path, file, contentType });
          return upload();
        },
      };
    } },
  };
  const context = vm.createContext({
    VTT_SUPABASE: { url: "https://project.test", publishableKey: "sb_publishable_test" },
    Nat1Discord: { complete: async () => null, profile: () => null },
    supabase: { createClient: () => client },
    crypto: { randomUUID: () => fileId },
    setTimeout() {},
  });
  context.window = context;
  for (const script of scripts) script.runInContext(context);
  const room = await context.VttSync.open(roomId);
  return {
    room, uploads,
    changeAccount(id) {
      active = id ? { user: { id }, access_token: "different-token" } : null;
      onAuthStateChange(id ? "SIGNED_IN" : "SIGNED_OUT", active);
    },
  };
}

test("the DM can upload a map and save it to the shared room", async () => {
  const { room, uploads } = await fixture();
  const path = await room.upload(file, { map: true });
  assert.equal(path, filePath);
  assert.deepEqual(uploads, [{ path: filePath, file, contentType: file.type }]);

  const map = { path, name: "Battlefield", width: 1200, height: 800, geometryVersion: 0 };
  const updated = await room.change("map", map);
  assert.equal(updated.revision, 1);
  assert.equal(updated.map, map);
});

test("switching accounts invalidates an in-flight upload and stops further uploads in the old room", async () => {
  let finishUpload;
  const inFlight = new Promise(resolve => { finishUpload = resolve; });
  const { room, uploads, changeAccount } = await fixture(() => inFlight);
  const result = room.upload(file, { map: true });
  try {
    assert.equal(uploads.length, 1);
    changeAccount(otherUserId);
  } finally {
    finishUpload(ok({ path: filePath }));
    await assert.rejects(result, { message: "Open the room again to continue." });
  }
  await assert.rejects(room.upload(file, { map: true }), { message: "Open the room again to continue." });
  assert.equal(uploads.length, 1);
});

test("signing out stops an old room from uploading to storage", async () => {
  const { room, uploads, changeAccount } = await fixture();
  changeAccount(null);
  await assert.rejects(room.upload(file, { map: true }), { message: "Open the room again to continue." });
  assert.equal(uploads.length, 0);
});
