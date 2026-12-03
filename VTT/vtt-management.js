// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const panel = document.getElementById("vtt-management");
  const controls = document.getElementById("management-controls");
  const loadStatus = document.getElementById("management-load-status");
  const feedback = document.getElementById("management-status");
  const errors = document.getElementById("management-errors");
  const errorFiles = document.getElementById("management-error-files");
  const roomsList = document.getElementById("manage-room-list");
  const roomsEmpty = document.getElementById("manage-room-empty");
  const savedMaps = document.getElementById("manage-saved-maps");
  const mapsList = document.getElementById("manage-map-list");
  const mapsEmpty = document.getElementById("manage-map-empty");
  const mapCount = document.getElementById("manage-map-count");
  const storageSummary = document.getElementById("manage-storage-summary");
  const deleteRooms = document.getElementById("delete-owned-rooms");
  const clearChat = document.getElementById("clear-room-chat");
  const deleteSelected = document.getElementById("delete-selected-maps");
  const deleteAllMaps = document.getElementById("delete-all-maps");
  const cleanUnused = document.getElementById("clean-unused-media");
  const clearMedia = document.getElementById("clear-shared-media");
  const retryMedia = document.getElementById("retry-media-removal");
  const dialog = document.getElementById("management-confirm");
  const dialogForm = document.getElementById("management-confirm-form");
  const dialogTitle = document.getElementById("management-confirm-title");
  const dialogDetail = document.getElementById("management-confirm-detail");
  const confirmButton = document.getElementById("confirm-management");
  const roomDeleteOptions = document.getElementById("room-delete-options");
  const roomMediaEstimate = document.getElementById("room-media-estimate");
  const removeRoomMedia = document.getElementById("remove-room-media");

  const api = window.VttSync.management;
  const selected = new Set();
  const dates = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  const numbers = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
  let snapshot;
  let activeRoom;
  let clearCurrentChat;
  let roomUrl, onRoomsDeleted, onMapsChanged;
  let request = 0;
  let accountVersion = 0;
  let busy = false;
  let confirmation;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(label, action) {
    const node = element("button", label, "tile");
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  function bytes(value) {
    if (value >= 1e9) return `${numbers.format(value / 1e9)} GB`;
    if (value >= 1e6) return `${numbers.format(value / 1e6)} MB`;
    if (value >= 1e3) return `${numbers.format(value / 1e3)} KB`;
    return `${numbers.format(value)} B`;
  }

  function count(value, noun) {
    return `${value} ${noun}${value === 1 ? "" : "s"}`;
  }

  function date(value) {
    return value ? dates.format(new Date(value)) : "Unknown";
  }

  function describeMedia(media) {
    const lines = [count(media.removed, "file") + " removed."];
    if (media.failed.length) lines.push(`${count(media.failed.length, "file")} pending. Use Retry pending removals.`);
    if (media.unconfirmed.length) lines.push(`Storage could not confirm removal of ${count(media.unconfirmed.length, "file")}. Check the Storage logs.`);
    if (media.issue) lines.push(media.issue);
    for (const path of media.failed) errorFiles.append(element("li", `${path} · Pending`));
    for (const path of media.unconfirmed) errorFiles.append(element("li", `${path} · Unconfirmed by Storage`));
    errors.hidden = !errorFiles.firstElementChild;
    return lines.join(" ");
  }

  async function run(action) {
    if (busy || !snapshot) return;
    const version = accountVersion;
    const isCurrent = () => version === accountVersion;
    const owner = snapshot.accountId;
    busy = true;
    controls.disabled = true;
    errors.hidden = true;
    errors.open = false;
    errorFiles.replaceChildren();
    feedback.textContent = "Working…";
    try {
      const message = await action(owner, isCurrent);
      if (isCurrent()) feedback.textContent = message;
    } catch (error) {
      if (isCurrent()) feedback.textContent = error?.message || "Could not finish the request. Check the updated list and retry.";
    } finally {
      if (isCurrent()) {
        busy = false;
        controls.disabled = false;
        await refresh(owner);
      }
    }
  }

  function confirm(title, detail, label, action, room) {
    if (busy || controls.disabled || dialog.open) return;
    dialogTitle.textContent = title;
    dialogDetail.textContent = detail;
    confirmButton.textContent = label;
    roomDeleteOptions.hidden = !room;
    if (room) {
      roomMediaEstimate.textContent = `Remove up to ${count(room.reclaimable_files, "file")} (${bytes(room.reclaimable_bytes)}) that would become unused. Keep saved maps.`;
    }
    removeRoomMedia.checked = true;
    confirmation = action;
    dialog.showModal();
  }

  document.getElementById("cancel-management").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { confirmation = null; });
  dialogForm.addEventListener("submit", event => {
    event.preventDefault();
    const action = confirmation;
    const withMedia = removeRoomMedia.checked;
    confirmation = null;
    dialog.close();
    if (action) run((owner, isCurrent) => action(owner, isCurrent, withMedia));
  });

  function roomRow(room) {
    const id = room.id.split("-")[0];
    const label = `Room ${id}`;
    const detail = element("div", undefined, "vtt-managed-item");
    detail.append(element("strong", label), element("small", room.map_name || "Empty board"),
      element("small", `${count(room.members, "member")} · ${count(room.tokens, "token")}`),
      element("small", `Created ${date(room.created_at)} · Active ${date(room.last_activity_at)}`));
    const open = element("a", "Open room", "tile");
    open.href = roomUrl(room.id);
    open.target = "_blank";
    open.rel = "noopener";
    open.setAttribute("aria-label", `Open ${label}`);
    if (room.id === activeRoom) open.setAttribute("aria-current", "page");

    const remove = button("Delete room", () => confirm(`Delete ${label}?`,
      "This permanently deletes the board, members, chat, and player invite.", "Delete room", async (owner, isCurrent, withMedia) => {
        const result = await api.deleteRoom(room.id, withMedia, owner);
        if (!isCurrent()) return;
        onRoomsDeleted(room.id);
        return withMedia ? `Room deleted. ${describeMedia(result.media)}` : "Room deleted. All files and saved maps were kept.";
      }, room));
    remove.setAttribute("aria-label", `Delete ${label}`);
    const row = element("li");
    row.append(detail, open, remove);
    return row;
  }

  function confirmMaps(paths) {
    const wholeLibrary = paths === null;
    const maps = wholeLibrary ? snapshot.maps : snapshot.maps.filter(map => !map.in_use && paths.includes(map.path));
    if (!maps.length) return;
    const estimate = bytes(maps.reduce((sum, map) => sum + (map.bytes ?? 0), 0));
    const effects = wholeLibrary
      ? "Affected rooms lose these maps and matching portraits. The rooms, tokens, and chat are kept."
      : "";
    confirm(wholeLibrary ? "Clear the shared map library?" : "Delete saved maps?",
      `Permanently remove up to ${count(maps.length, "saved map")} and ${estimate} of media. ${effects}`.trim(),
      "Delete maps", async (owner, isCurrent) => {
        const result = await api.deleteMaps(paths, wholeLibrary, owner);
        if (!isCurrent()) return;
        onMapsChanged();
        const skipped = result.in_use ? ` ${count(result.in_use, "in-use map")} kept.` : "";
        const updated = result.rooms_updated ? ` ${count(result.rooms_updated, "room")} updated.` : "";
        return `${count(result.maps_deleted, "saved map")} deleted.${skipped}${updated} ${describeMedia(result.media)}`;
      });
  }

  function mapRow(map) {
    const item = element("li");
    const info = element("div", undefined, "vtt-managed-item");
    const label = element("label", undefined, "vtt-map-selection");
    const select = element("input");
    select.type = "checkbox";
    select.disabled = map.in_use;
    select.checked = selected.has(map.path);
    select.addEventListener("change", () => {
      if (select.checked) selected.add(map.path);
      else selected.delete(map.path);
      deleteSelected.disabled = !selected.size;
    });
    label.append(select, element("strong", map.name));
    const extension = map.path.split(".").at(-1).toUpperCase();
    info.append(label, element("small", `${extension} · ${map.bytes === null ? "Size unknown" : bytes(map.bytes)} · ${date(map.created_at)}`));
    if (map.in_use) info.append(element("small", "In use by a room"));
    const remove = button("Delete map", () => confirmMaps([map.path]));
    remove.disabled = map.in_use;
    remove.setAttribute("aria-label", `Delete ${map.name}`);
    if (map.in_use) remove.title = "Clear this map from the rooms using it before deleting it individually.";
    item.append(info, remove);
    return item;
  }

  function render(data) {
    const { rooms, maps, storage } = data;
    roomsList.replaceChildren(...rooms.map(roomRow));
    roomsEmpty.hidden = rooms.length > 0;
    deleteRooms.disabled = !rooms.length;

    const available = new Set(maps.filter(map => !map.in_use).map(map => map.path));
    for (const path of selected) if (!available.has(path)) selected.delete(path);
    mapsList.replaceChildren(...maps.map(mapRow));
    mapsEmpty.hidden = maps.length > 0;
    mapCount.textContent = `(${maps.length})`;
    deleteSelected.disabled = !selected.size;
    deleteAllMaps.disabled = !maps.length;

    const stats = [
      ["Total", `${count(storage.files, "file")} · ${bytes(storage.bytes)}`],
      ["Images", bytes(storage.image_bytes)],
      ["Videos", bytes(storage.video_bytes)],
      ["Portraits in use", bytes(storage.portrait_bytes)],
      ["Unused", bytes(storage.unused_bytes)],
      ["Eligible to reclaim", `${count(storage.eligible_files, "file")} · ${bytes(storage.eligible_bytes)}`],
    ];
    storageSummary.replaceChildren(...stats.map(([label, value]) => {
      const stat = element("div");
      stat.append(element("dt", label), element("dd", value));
      return stat;
    }));
    cleanUnused.disabled = !storage.eligible_files;
    clearMedia.disabled = !storage.files && !maps.length;
    retryMedia.hidden = !storage.pending_files;
  }

  async function refresh(owner) {
    if (busy || panel.hidden || !panel.open) return;
    const current = ++request;
    controls.disabled = true;
    loadStatus.textContent = "Loading shared rooms and storage…";
    try {
      const result = await api.summary(owner);
      if (current !== request) return;
      snapshot = result;
      render(result);
      controls.hidden = false;
      loadStatus.textContent = "";
    } catch (error) {
      if (current !== request) return;
      controls.hidden = true;
      loadStatus.textContent = error.code === "PGRST202" || error.code === "42883"
        ? "Run the latest VTT/supabase.sql to enable shared room and storage management."
        : "Could not load shared resources. Reopen this panel to retry.";
    } finally {
      if (current === request) controls.disabled = busy;
    }
  }

  deleteRooms.addEventListener("click", () => confirm("Delete all my rooms?",
    `Permanently delete ${count(snapshot.rooms.length, "room")} and their boards, chat, memberships, and invites. Saved maps and files are kept.`,
    "Delete all rooms", async (owner, isCurrent) => {
      const removed = await api.deleteRooms(owner);
      if (!isCurrent()) return;
      onRoomsDeleted(null);
      return `${count(removed, "room")} deleted. Saved maps and files were kept.`;
    }));

  clearChat.addEventListener("click", () => confirm("Clear this room’s chat?",
    "Permanently remove all chat messages and dice rolls in this room for everyone.", "Clear chat", async () => {
      if (!clearCurrentChat) return "This room is no longer available.";
      await clearCurrentChat();
      return "Room chat cleared.";
    }));

  deleteSelected.addEventListener("click", () => confirmMaps([...selected]));
  deleteAllMaps.addEventListener("click", () => confirmMaps(null));
  cleanUnused.addEventListener("click", () => {
    const { eligible_files: files, eligible_bytes: size } = snapshot.storage;
    confirm("Clean unused media?",
      `Permanently remove up to ${count(files, "file")} (${bytes(size)}). Only unreferenced uploads at least 24 hours old qualify.`,
      "Clean unused media", async (owner, isCurrent) => {
        const result = await api.cleanMedia("unused", owner);
        if (isCurrent()) return describeMedia(result.media);
      });
  });

  clearMedia.addEventListener("click", () => {
    const { files, bytes: size } = snapshot.storage;
    confirm("Clear all my shared media?",
      `Permanently remove up to ${count(files, "file")} (${bytes(size)}) and clear your shared map library. Affected rooms lose their selected maps or portraits. The rooms, tokens, and chat are kept.`,
      "Permanently clear media", async (owner, isCurrent) => {
        const result = await api.cleanMedia("all", owner);
        if (!isCurrent()) return;
        onMapsChanged();
        return `${count(result.maps_deleted, "saved map")} cleared. ${count(result.rooms_updated, "room")} updated. ${describeMedia(result.media)}`;
      });
  });
  retryMedia.addEventListener("click", () => run(async (owner, isCurrent) => {
    const result = await api.retryMedia(owner);
    if (isCurrent()) return describeMedia(result);
  }));
  panel.addEventListener("toggle", () => refresh());

  function accountChanged(user) {
    request++;
    accountVersion++;
    busy = false;
    snapshot = undefined;
    confirmation = null;
    selected.clear();
    if (dialog.open) dialog.close();
    controls.disabled = true;
    controls.hidden = true;
    errors.hidden = true;
    errorFiles.replaceChildren();
    roomsList.replaceChildren();
    mapsList.replaceChildren();
    storageSummary.replaceChildren();
    mapCount.textContent = "";
    feedback.textContent = "";
    loadStatus.textContent = "";
    if (user) refresh(user.id);
    else panel.open = false;
  }

  function initialize(makeRoomUrl, roomsDeleted, mapsChanged) {
    roomUrl = makeRoomUrl;
    onRoomsDeleted = roomsDeleted;
    onMapsChanged = mapsChanged;
    panel.hidden = !window.VttSync.configured;
  }

  function setCurrentRoom(id, clear) {
    activeRoom = id;
    clearCurrentChat = clear;
    clearChat.hidden = !clear;
  }

  function showLibrary() {
    savedMaps.open = true;
    if (panel.open) refresh();
    else panel.open = true;
    panel.querySelector("summary").focus();
  }

  window.VttManagement = { initialize, refresh, setCurrentRoom, accountChanged, showLibrary };
})();
