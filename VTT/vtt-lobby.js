// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const sync = window.VttSync;
  const lobby = document.getElementById("vtt-lobby");
  const board = document.getElementById("shared-room-template");
  const url = new URL(location.href);

  if (url.searchParams.has("room")) {
    const back = document.getElementById("vtt-back");
    back.href = sync.roomLink();
    back.textContent = "Back to rooms";
    document.getElementById("room-controls").hidden = false;
    lobby.remove();
    board.replaceWith(board.content.cloneNode(true));
    return;
  }

  board.remove();
  lobby.hidden = false;
  const create = document.getElementById("create-room");
  const inviteInput = document.getElementById("join-invite");
  const joinStatus = document.getElementById("join-status");
  const status = document.getElementById("lobby-status");
  const roomsStatus = document.getElementById("lobby-rooms-status");
  const roomList = document.getElementById("lobby-room-list");
  const management = window.VttManagement;
  const managementPanel = document.getElementById("vtt-management");
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
  let owner;
  let listRequest = 0;

  if (!sync.configured) {
    create.disabled = inviteInput.disabled = document.getElementById("join-button").disabled = true;
    status.textContent = "Shared rooms need Supabase setup.";
    return;
  }

  function roomItem(room) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    const title = document.createElement("strong");
    const details = document.createElement("small");
    const action = document.createElement("span");

    link.className = "tile vtt-lobby-room";
    link.href = sync.roomLink(room.id);
    title.textContent = room.map?.name || "Room without a base map";
    const roomCode = room.id.slice(0, 8);
    details.textContent = room.last_activity_at
      ? `Room ${roomCode} · Last active ${dateFormat.format(new Date(room.last_activity_at))}`
      : `Room ${roomCode}`;
    action.textContent = "Open room";
    action.setAttribute("aria-hidden", "true");
    link.append(title, details, action);
    item.append(link);
    return item;
  }

  async function refreshRooms() {
    if (!owner) return;
    const request = ++listRequest;
    if (!roomList.children.length) roomsStatus.textContent = "Loading your rooms…";
    try {
      const rooms = await sync.listOwnedRooms(owner);
      if (request !== listRequest) return;
      roomList.replaceChildren(...rooms.map(roomItem));
      roomsStatus.textContent = rooms.length ? "" : "Your shared rooms will appear here after you create one.";
    } catch {
      if (request === listRequest) roomsStatus.textContent = "Could not load your rooms. Reload to try again.";
    }
  }

  function accountChanged(user) {
    const id = user?.id ?? null;
    if (owner === id) return;
    owner = id;
    listRequest++;
    roomList.replaceChildren();
    managementPanel.hidden = !user;
    management.accountChanged(user);
    if (user) refreshRooms();
    else roomsStatus.textContent = "Sign in with Discord to reopen rooms you own.";
  }

  create.addEventListener("click", async () => {
    if (create.disabled) return;
    create.disabled = true;
    status.textContent = "Creating shared room…";
    try {
      const id = await sync.create(owner);
      status.textContent = "";
      location.assign(sync.roomLink(id));
    } catch (error) {
      status.textContent = error?.message || "Could not create a room. Try again.";
    } finally {
      create.disabled = false;
    }
  });

  inviteInput.addEventListener("input", () => { joinStatus.textContent = ""; });
  document.getElementById("join-room").addEventListener("submit", (event) => {
    event.preventDefault();
    let inviteUrl;
    try {
      inviteUrl = new URL(inviteInput.value.trim());
    } catch {
      joinStatus.textContent = "Paste the full player invite link from your DM.";
      return;
    }
    const id = inviteUrl.searchParams.get("room");
    const invite = new URLSearchParams(inviteUrl.hash.slice(1)).get("invite");
    if (!["https:", "http:"].includes(inviteUrl.protocol) || !invite || !sync.validRoomLink(id, invite)) {
      joinStatus.textContent = "Paste the full player invite link from your DM.";
      return;
    }
    location.assign(sync.roomLink(id, invite));
  });

  management.initialize(sync.roomLink, refreshRooms, refreshRooms);
  managementPanel.hidden = true;
  roomsStatus.textContent = "Checking your account…";
  sync.auth.watch(accountChanged);
  sync.auth.current().catch(() => {
    if (owner === undefined) roomsStatus.textContent = "Could not check your account. Reload to try again.";
  });
  window.addEventListener("pageshow", event => { if (event.persisted) refreshRooms(); });
})();
