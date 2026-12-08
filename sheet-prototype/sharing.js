// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

export function createSheetSharing(account, beforeShare) {
  const get = id => document.getElementById(id);
  const dialog = get('sheet-sharing-dialog');
  const preferences = get('sheet-sharing-preferences');
  const roomFields = get('sheet-sharing-room-fields');
  const scope = get('sheet-sharing-scope');
  const assignment = get('sheet-sharing-assignment');
  const roomChoice = get('sheet-sharing-room');
  const roomList = get('sheet-sharing-rooms');
  const status = get('sheet-sharing-status');
  let current;

  const roomLabel = room => room.label ? `${room.label} · ${room.id.slice(0, 8)}` : `Room ${room.id.slice(0, 8)}`;

  function setControls(open) {
    preferences.disabled = !open;
    roomFields.disabled = !open || !roomChoice.value;
    roomList.querySelectorAll('button').forEach(button => { button.disabled = !open; });
  }

  function render(data) {
    scope.value = data.scope;
    assignment.checked = data.allowDmAssignment;
    const available = data.rooms.filter(room => room.canShare && !room.associated);
    roomChoice.replaceChildren(...available.map(room => new Option(roomLabel(room), room.id)));
    if (!available.length) roomChoice.add(new Option('No other rooms available', ''));
    roomList.replaceChildren(...data.rooms.filter(room => room.associated).map(room => {
      const row = document.createElement('div');
      row.className = 'sheet-vault-entry';
      const label = document.createElement('span');
      label.className = 'sheet-vault-entry__details';
      label.textContent = roomLabel(room);
      const revoke = document.createElement('button');
      revoke.type = 'button';
      revoke.textContent = 'Revoke';
      revoke.setAttribute('aria-label', `Revoke access for ${label.textContent}`);
      revoke.addEventListener('click', () => {
        if (!window.confirm(`Revoke access and clear this character’s token links in ${label.textContent}?`)) return;
        void perform(async view => {
          await account.revokeSheetRoom(view.owner, view.id, room.id);
          return { data: await account.sheetSharing(view.owner, view.id), notice: 'Room access revoked.' };
        });
      });
      row.append(label, revoke);
      return row;
    }));
    if (!roomList.children.length) {
      const empty = document.createElement('p');
      empty.className = 'sheet-vault-empty';
      empty.textContent = 'No rooms currently have access.';
      roomList.append(empty);
    }
  }

  async function perform(action) {
    const view = current;
    if (!view || view.busy) return;
    view.busy = true;
    status.textContent = 'Working…';
    setControls(false);
    try {
      const { data, notice } = await action(view);
      if (current !== view) return;
      render(data);
      view.loaded = true;
      status.textContent = notice;
    } catch (error) {
      if (current === view) status.textContent = error.message || 'Could not update character sharing.';
    } finally {
      if (current === view) {
        view.busy = false;
        setControls(view.loaded);
      }
    }
  }

  get('sheet-sharing-settings').addEventListener('submit', event => {
    event.preventDefault();
    const nextScope = scope.value;
    const allow = assignment.checked;
    void perform(async view => {
      await beforeShare(view.owner, view.id);
      const data = await account.setSheetSharing(view.owner, view.id, nextScope, allow);
      return { data, notice: 'Sharing settings saved.' };
    });
  });
  get('sheet-sharing-room-form').addEventListener('submit', event => {
    event.preventDefault();
    const roomId = roomChoice.value;
    if (!roomId) return;
    void perform(async view => {
      await beforeShare(view.owner, view.id);
      const data = await account.sheetSharing(view.owner, view.id);
      const room = data.rooms.find(item => item.id === roomId && item.canShare);
      if (!room) throw new Error('You are no longer a member of this room.');
      await account.shareSheetWithRoom(view.owner, room.id, data.reference, Number(data.revision), Number(room.characterRevision));
      return { data: await account.sheetSharing(view.owner, view.id), notice: 'Character shared with the room.' };
    });
  });
  dialog.addEventListener('close', () => { if (!dialog.open) current = null; });

  return {
    open(owner, id, name) {
      current = { owner, id, loaded: false };
      get('sheet-sharing-character').textContent = name;
      roomList.replaceChildren();
      if (!dialog.open) dialog.showModal();
      return perform(async view => ({ data: await account.sheetSharing(view.owner, view.id), notice: '' }));
    },
    accountChanged(owner) {
      if (current && owner !== current.owner) {
        current = null;
        dialog.close();
      }
    },
  };
}
