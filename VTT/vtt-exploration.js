// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const geometry = window.VttVisibilityGeometry;
  const batchSize = 16;
  const limitMessage = "This token's exploration has reached its detail limit. Previously saved terrain is preserved.";

  function fits(bands) {
    const spans = bands.reduce((sum, band) => sum + band[2].length / 2, 0);
    // PostgreSQL adds one space after each comma in these integer arrays.
    const bytes = JSON.stringify(bands).length + Math.max(0, 2 * (bands.length + spans) - 1);
    return bands.length <= 1024 && spans <= 4096 && bytes <= 64000;
  }

  function create({ invalidate, report }) {
    const records = new Map();
    let room;
    let wanted = new Map();
    let job;
    let queued = false;
    let interrupted = false;
    let unionEntries;
    let unionPath;

    function close() {
      room = job = unionEntries = unionPath = undefined;
      queued = interrupted = false;
      wanted.clear();
      records.clear();
    }

    function update(activeRoom, tokens) {
      if (activeRoom !== room) {
        close();
        room = activeRoom;
      }
      const next = new Map(tokens.filter(token => token.memoryRevision > 0).map(token => [token.id, token]));
      const changed = next.size !== wanted.size || Array.from(next).some(([id, token]) => {
        const before = wanted.get(id);
        return before?.memoryRevision !== token.memoryRevision || before?.memoryEpoch !== token.memoryEpoch;
      });
      if (!changed) return;
      wanted = next;
      let removed = false;
      for (const [id, record] of records) {
        if (record.epoch === wanted.get(id)?.memoryEpoch) continue;
        records.delete(id);
        removed = true;
      }
      if (removed) invalidate();
      if (job) queued = true;
      else refresh();
    }

    async function refresh() {
      if (job || !room?.exploration) return;
      const ids = [...wanted.keys()].filter(id => (records.get(id)?.revision ?? 0) < wanted.get(id).memoryRevision);
      if (!ids.length) return;
      const active = room;
      const request = {};
      job = request;
      try {
        for (let offset = 0; offset < ids.length && job === request; offset += batchSize) {
          const batch = ids.slice(offset, offset + batchSize).filter(id => wanted.has(id));
          if (!batch.length) continue;
          const rows = await active.exploration.read(batch);
          if (job !== request) return;
          let changed = false;
          for (const row of rows) {
            const epoch = Number(row.memory_epoch);
            const revision = Number(row.revision);
            const current = records.get(row.token_id);
            if (wanted.get(row.token_id)?.memoryEpoch !== epoch || (current?.revision ?? 0) >= revision) continue;
            records.set(row.token_id, { epoch, revision, bands: row.explored });
            changed = true;
          }
          if (changed) invalidate();
        }
        if (job === request && interrupted) {
          interrupted = false;
          report("");
        }
      } catch {
        if (job === request) {
          interrupted = true;
          report("Exploration sync interrupted. The room will retry when it refreshes.");
        }
      } finally {
        if (job === request) {
          job = undefined;
          if (queued) {
            queued = false;
            refresh();
          }
        }
      }
    }

    function path(tokens) {
      const entries = tokens.map(token => records.get(token.id)).filter(record => record?.bands.length);
      if (unionEntries?.length === entries.length && entries.every((entry, i) => entry === unionEntries[i])) return unionPath;
      unionEntries = entries;
      unionPath = entries.length ? new Path2D() : undefined;
      for (const entry of entries) {
        entry.path ??= geometry.bandPath(entry.bands, new Path2D());
        unionPath.addPath(entry.path);
      }
      return unionPath;
    }

    return { update, close, refresh, path, bands: id => records.get(id)?.bands ?? [] };
  }

  window.VttExploration = { create, fits, limitMessage };
})();
