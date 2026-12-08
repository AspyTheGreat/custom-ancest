// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Coordinate one owner-scoped working copy and one revisioned database row. */
export function createCreatorCloud({ account, snapshot, prepare, equivalent, hydrate, editing, report }) {
  let active;

  const belongs = (view, row) => row?.creator_sheet === true && row.created_by === view.owner &&
    row.raw_json?.id === view.id && Number.isSafeInteger(Number(row.revision)) &&
    (!view.record || row.id === view.record.id);
  const status = (view, state, message = '') => { if (active === view) report(state, message, Boolean(view.record)); };

  function close() {
    if (!active) return;
    clearTimeout(active.timer);
    active.unsubscribe?.();
    active = undefined;
  }

  function conflict(view, row) {
    view.record = row;
    view.conflict = true;
    view.dirty = true;
    status(view, 'conflict', 'The saved character changed elsewhere. Choose which version to keep.');
  }

  function receive(view, row) {
    if (active !== view || !belongs(view, row) || Number(row.revision) <= Number(view.record?.revision ?? -1)) return;
    if (view.saving) {
      if (!view.deferred || Number(row.revision) > Number(view.deferred.revision)) view.deferred = row;
    } else if (view.dirty || view.conflict || editing()) {
      conflict(view, row);
    } else {
      view.record = row;
      hydrate(row.raw_json);
      status(view, 'saved', 'Updated from Supabase.');
    }
  }

  async function watch(view) {
    if (!view.record || view.unsubscribe) return;
    const client = await account.client();
    if (active !== view || view.unsubscribe) return;
    view.unsubscribe = account.watchCharacter(client, view.record.id, row => receive(view, row), async () => {
      try {
        const row = await account.sheetVaultRead(view.owner, view.id);
        if (row) receive(view, row);
      } catch (error) {
        status(view, 'error', error.message || 'Could not refresh the saved character.');
      }
    });
  }

  async function read(view) {
    try {
      const row = await account.sheetVaultRead(view.owner, view.id);
      if (active !== view) return;
      if (row && !belongs(view, row)) throw new Error('The saved character identity is invalid.');
      view.record = row;
      if (!row) return;
      if (!equivalent(view.initial, row.raw_json) && (
        !view.preferRemote || view.dirty || !equivalent(view.initial, snapshot()) || editing()
      )) conflict(view, row);
      else if (!view.dirty) {
        if (!equivalent(snapshot(), row.raw_json)) hydrate(row.raw_json);
        status(view, 'saved', 'Saved to Supabase.');
      }
      await watch(view);
    } catch (error) {
      status(view, 'error', error.message || 'Could not check the saved character. Retry to continue.');
    }
  }

  function bind(owner, id, { preferRemote = false, replace = false } = {}) {
    if (!replace && active && active.owner === owner && active.id === id) return;
    close();
    if (!owner || !id) return;
    const view = { owner, id, initial: snapshot(), preferRemote, record: undefined, dirty: false };
    active = view;
    view.loading = read(view);
  }

  async function flush(view = active) {
    if (!view || active !== view || !view.dirty || view.conflict) return false;
    clearTimeout(view.timer);
    await view.loading;
    if (active !== view || view.conflict || !view.dirty) return false;
    if (view.saving) return view.saving;
    if (view.record === undefined) {
      status(view, 'error', 'Could not verify the saved revision. Retry before saving.');
      return false;
    }
    view.saving = (async () => {
      try {
        const document = prepare(snapshot());
        if (document.id !== view.id) throw new Error('The open character changed. Save it again.');
        view.dirty = false;
        status(view, 'saving', 'Saving to Supabase…');
        const result = await account.sheetVaultSave(view.owner, document, view.record ? Number(view.record.revision) : null);
        if (active !== view) return false;
        if (!belongs(view, result?.record)) throw new Error('The save returned an invalid character record.');
        if (result.conflict) {
          conflict(view, result.record);
          await watch(view);
          return false;
        }
        view.record = result.record;
        view.failed = false;
        status(view, view.dirty ? 'saving' : 'saved', view.dirty ? 'Saving to Supabase…' : 'Saved to Supabase.');
        await watch(view);
        return true;
      } catch (error) {
        view.failed = true;
        view.dirty = true;
        status(view, 'error', error.message || 'Could not save to Supabase.');
        return false;
      }
    })();
    try { return await view.saving; } finally {
      view.saving = undefined;
      const deferred = view.deferred;
      view.deferred = undefined;
      if (deferred) receive(view, deferred);
      if (active === view && view.dirty && !view.failed && !view.conflict) queue(0);
    }
  }

  function queue(delay) {
    if (!active) return;
    const view = active;
    view.dirty = true;
    clearTimeout(view.timer);
    if (view.conflict) return;
    status(view, 'saving', 'Saving to Supabase…');
    view.timer = setTimeout(() => void flush(view), delay);
  }

  return {
    bind, close, queue, flush,
    async save() {
      if (!active) return false;
      active.dirty = true;
      const view = active;
      if (view.saving) await view.saving;
      return flush(view);
    },
    async retry() {
      if (!active) return false;
      const view = active;
      view.conflict = view.failed = false;
      view.dirty = true;
      if (view.record === undefined) view.loading = read(view);
      return flush(view);
    },
    discard() {
      if (!active?.record || active.saving) return;
      clearTimeout(active.timer);
      active.conflict = active.dirty = active.failed = false;
      hydrate(active.record.raw_json);
      status(active, 'saved', 'Loaded the saved version.');
    },
  };
}
