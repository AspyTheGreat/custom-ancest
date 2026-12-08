// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const fields = window.Nat1CharacterDocument;
  const debounce = 500;
  const checkCooldown = 60_000;
  const sameItems = (data, edit) => fields.canonical(fields.arrayItems(data, edit.path)) === fields.canonical(edit.items);
  const digest = async data => {
    const bytes = new TextEncoder().encode(fields.canonical(data));
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  };

  function create(room, entry, allowed, send) {
    const actualSheet = entry.creator || entry.renderer === "sheet-prototype/index.html";
    const apply = actualSheet ? fields.applyLive : fields.apply;
    const valueAt = actualSheet ? fields.liveValue : fields.field;
    const validDocument = data => entry.creator ? fields.validCreatorDocument(data, entry.documentId)
      : fields.validDocument(data, entry.id);
    const needsProjection = data => actualSheet && (entry.creator || data.abilities?.scores);
    async function project(data) {
      if (!needsProjection(data)) return data;
      const { projectInitiative } = await import("../sheet-core/src/derive.js");
      return projectInitiative(data);
    }
    let record;
    let documentHash;
    let read;
    let unsubscribe;
    let closed = false;
    let inactive = false;
    let loadError = "";
    let editSequence = 0;
    let pending = new Map();
    let sending;
    let timer;
    let saveError = "";
    let conflict = "";
    let lastCheck;
    let lastAttempt = -Infinity;
    let gitBusy = false;
    let gitError = "";
    let warning = "";

    const active = () => !closed && !inactive && allowed(entry.id);
    const report = (type, data) => { if (active()) send(type, data); };
    const dirty = () => Boolean(pending.size || sending?.size);

    function saveStatus() {
      report("character-save-status", { state: conflict ? "conflict" : loadError || saveError ? "error" : dirty() ? "saving" : "saved",
        message: loadError || saveError, retry: Boolean(loadError || saveError) && conflict !== "items",
        discard: Boolean(conflict || (saveError && pending.size)) });
    }

    function syncStatus() {
      let state = "unavailable";
      const repository = lastCheck?.repositoryHash;
      if (!gitError && repository && documentHash) {
        const databaseChanged = documentHash !== record.synced_hash;
        const githubChanged = repository !== record.synced_hash;
        state = documentHash === repository ? "in-sync" : databaseChanged && githubChanged ? "both-changed"
          : databaseChanged ? "database-changed" : "github-changed";
      }
      report("character-sync-status", { state, repository: !entry.creator, busy: gitBusy, canManage: Boolean(lastCheck?.canManage),
        editing: dirty(), checkedAt: lastCheck?.checkedAt ?? null, message: gitError || warning,
        reconcile: state === "in-sync" && (record.github_sha !== lastCheck.repositorySha || record.synced_hash !== repository) });
    }

    function paint() {
      if (record) {
        const data = structuredClone(record.raw_json);
        for (const edit of sending?.values() ?? []) if (sameItems(data, edit)) apply(data, edit);
        for (const edit of pending.values()) if (sameItems(data, edit)) apply(data, edit);
        report("character-data", { character: data, campaign: record.campaign_name ?? entry.campaignName,
          creator: Boolean(entry.creator), rowId: record.id, documentId: record.raw_json.id,
          revision: Number(record.revision), editSequence });
      }
      saveStatus();
      syncStatus();
    }

    function accept(next) {
      if (closed || !next || next.reference !== entry.id ||
        (entry.creator ? next.creator_sheet !== true || next.id !== entry.rowId : next.creator_sheet === true) ||
        !validDocument(next.raw_json) ||
        !Number.isSafeInteger(Number(next.revision)) || !Number.isSafeInteger(Number(next.sync_revision)) ||
        (record && (Number(next.revision) < Number(record.revision) || Number(next.sync_revision) < Number(record.sync_revision)))) return;
      const newDocument = !record || Number(next.revision) !== Number(record.revision);
      record = next;
      loadError = "";
      if (newDocument && !entry.creator) {
        documentHash = undefined;
        const revision = Number(next.revision);
        digest(next.raw_json).then(result => {
          if (closed || Number(record?.revision) !== revision) return;
          documentHash = result;
          syncStatus();
        }).catch(() => {
          gitError = "This browser could not verify the character fingerprint.";
          syncStatus();
        });
      }
      paint();
    }

    function refresh(initialize = false) {
      if (!active() || read) return read;
      read = (async () => {
        let next = await room.readCharacter(entry.id);
        if (!active()) return;
        if (!next && initialize && !entry.creator) next = (await room.syncCharacter("seed", entry.id)).record;
        if (!active()) return;
        if (!next) throw new Error("The live character sheet is unavailable.");
        accept(next);
        if (!record) throw new Error("The live character document is invalid.");
        if (!unsubscribe) unsubscribe = room.watchCharacter(record.id, accept, () => {
          // Bridge the gap after each subscription becomes active, including reconnects.
          if (read) read.then(() => refresh());
          else refresh();
        });
      })().catch(error => {
        if (!active()) return;
        loadError = error.message || "Could not load the live character sheet.";
        paint();
      }).finally(() => { read = undefined; });
      return read;
    }

    function mergeBatch(batch) {
      const newer = pending;
      pending = new Map(batch);
      for (const [key, edit] of newer) {
        const earlier = pending.get(key);
        pending.set(key, earlier ? { ...edit, before: earlier.before } : edit);
      }
    }

    async function flush(attempt = 0) {
      if (!active() || !record || sending || conflict || saveError || !pending.size) return;
      clearTimeout(timer);
      const next = structuredClone(record.raw_json);
      for (const edit of pending.values()) {
        const current = valueAt(next, edit.path);
        if (!sameItems(next, edit) || !fields.scalar(current)) {
          conflict = "items";
          saveError = "An edited field or list entry moved or changed. Use the database version and edit it again.";
          paint();
          return;
        }
        if (current === edit.value) continue;
        if (current !== edit.before || !apply(next, edit)) {
          conflict = "field";
          saveError = "Another editor changed the same field. Keep your edits or use the database values.";
          paint();
          return;
        }
      }
      if (fields.canonical(next) === fields.canonical(record.raw_json)) {
        pending.clear();
        paint();
        return;
      }
      const revision = Number(record.revision);
      const batch = pending;
      pending = new Map();
      sending = batch;
      saveStatus();
      try {
        const document = await project(next);
        if (!validDocument(document)) throw new Error("The edited document is invalid or too large. Revise the value and retry.");
        const result = await room.saveCharacter(entry.id, revision, document);
        if (closed) return;
        sending = undefined;
        if (result.conflict) {
          mergeBatch(batch);
          if (attempt >= 2) saveError = "The character is changing in another window. Retry to save your edits.";
        }
        accept(result.record);
        if (result.conflict && !saveError) flush(attempt + 1);
        else if (pending.size && !saveError) timer = setTimeout(flush, debounce);
      } catch (error) {
        if (closed) return;
        sending = undefined;
        mergeBatch(batch);
        saveError = error.message || "Save failed. Retry to keep your edits.";
        paint();
      }
    }

    function edit(change) {
      if (!active() || !record || !change || !fields.validPath(change.path) || !fields.scalar(change.value) ||
        !fields.scalar(change.before) || typeof change.text !== "boolean" || !Number.isSafeInteger(change.revision) ||
        !Number.isSafeInteger(change.sequence) || change.sequence <= editSequence ||
        !Array.isArray(change.items) || change.items.length !== change.path.filter(key => typeof key === "number").length ||
        change.items.some(value => typeof value !== "string" || value.length > 500) ||
        change.revision > Number(record.revision) || (typeof change.value === "string" && change.value.length > fields.maxBytes)) return;
      if (actualSheet && !fields.liveValidator(record.raw_json, change.path)?.(change.value)) return;
      const key = JSON.stringify(change.path);
      editSequence = change.sequence;
      const before = pending.has(key) ? pending.get(key).before : change.before;
      if (before === change.value) pending.delete(key);
      else pending.set(key, { ...change, before });
      if (saveError && !conflict && !loadError) saveError = "";
      saveStatus();
      syncStatus();
      clearTimeout(timer);
      if (change.text) timer = setTimeout(flush, debounce);
      else flush();
    }

    async function synchronize(action, explicit = true) {
      if (entry.creator || !active() || !record || gitBusy || (!explicit && performance.now() - lastAttempt < checkCooldown)) return;
      if (action !== "check" && (dirty() || !lastCheck?.canManage)) return;
      gitBusy = true;
      gitError = warning = "";
      lastAttempt = performance.now();
      syncStatus();
      try {
        let result = await room.syncCharacter(action, entry.id);
        if (!active()) return;
        if (result.confirmation) {
          lastCheck = result;
          accept(result.record);
          if (!window.confirm(result.message) || !active() || dirty()) return;
          result = await room.syncCharacter(action, entry.id, result.confirmation);
          if (!active()) return;
        }
        lastCheck = result;
        warning = result.confirmation ? "The versions changed after confirmation. Check and review them again." : result.warning ?? result.message ?? "";
        accept(result.record);
      } catch (error) {
        if (active()) gitError = error.message || "GitHub status could not be verified.";
      } finally {
        gitBusy = false;
        syncStatus();
      }
    }

    async function ready() {
      editSequence = 0;
      if (record) paint();
      await refresh(true);
      await synchronize("check", false);
    }

    return { ready, edit, dirty,
      async initiativeRevision() {
        if (!active() || !record || dirty() || saveError || loadError) {
          throw new Error("Wait until the character is saved before rolling initiative.");
        }
        const current = record;
        const document = await project(current.raw_json);
        if (!active() || record !== current || dirty()) throw new Error("The sheet changed. Roll again.");
        if (needsProjection(document) && document.combat.initiativeModifier !== current.raw_json.combat?.initiativeModifier) {
          const result = await room.saveCharacter(entry.id, Number(current.revision), document);
          accept(result.record);
          if (result.conflict || dirty() || !active()) throw new Error("The sheet changed. Roll again.");
        }
        return Number(record.revision);
      },
      focus() { if (record) synchronize("check", false); },
      synchronize,
      retry() {
        if (!active() || sending || conflict === "items") return;
        if (!record) { ready(); return; }
        if (conflict) {
          for (const edit of pending.values()) edit.before = valueAt(record.raw_json, edit.path);
        }
        conflict = "";
        saveError = loadError = "";
        if (pending.size) flush();
        else refresh();
      },
      discard() { if (sending) return; pending.clear(); conflict = ""; saveError = ""; paint(); },
      suspend() { inactive = true; unsubscribe?.(); unsubscribe = undefined; },
      resume() {
        if (!inactive || closed) return;
        inactive = false;
        if (record) refresh().then(() => { paint(); flush(); });
        else ready();
      },
      close() { closed = true; clearTimeout(timer); unsubscribe?.(); },
    };
  }

  window.VttLiveCharacters = { create };
})();
