// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const catalogService = window.Nat1CharacterSheets;
  const get = id => document.getElementById(id);
  const order = (a, b) => a.name.localeCompare(b.name);

  function create(sendChange, { rollInitiative }) {
    const dock = get("characters-dock");
    const list = get("room-sheets");
    const status = get("characters-status");
    const management = get("character-management");
    const librarySection = get("character-library");
    const libraryTitle = get("character-library-title");
    const libraryFilter = get("character-filter");
    const libraryFilterLabel = get("character-filter-label");
    const librarySearch = get("character-search");
    const libraryRefresh = get("character-library-refresh");
    const libraryStatus = get("character-library-status");
    const libraryList = get("character-library-list");
    const assignmentForm = get("character-assignment");
    const managedSheet = get("character-room-choice");
    const assignees = get("character-roster");
    const assignmentSave = get("character-assignment-save");
    const assignmentPolicy = get("character-assignment-policy");
    const remove = get("character-remove");
    const linkForm = get("sheet-link-form");
    const linkedSheet = get("sheet-link-choice");
    const alsoAssignField = get("sheet-link-assign-field");
    const alsoAssign = get("sheet-link-assign");
    const linkSave = get("sheet-link-save");
    const linkOpen = get("sheet-link-open");
    const linkStatus = get("sheet-link-status");
    const windows = window.VttSheetWindows.create(get("character-windows"), updateWindowStates, (entry, send) =>
      window.VttLiveCharacters.create(room, entry, id => current() && refs.has(id), send), requestInitiative);
    const dockButtons = new Map();
    let room;
    let board;
    let refs = new Map();
    let accessRevision = -1;
    let accessRequest;
    let readError = "";
    let catalog;
    let catalogRequest;
    let catalogError = "";
    let library = new Map();
    let libraryRequest;
    let libraryError = "";
    let roster;
    let rosterRequest;
    let rosterDirty = true;
    let selected;
    let linkBaseline;
    let assignmentBaseline;
    let saving = false;
    let notice = "";

    const supported = () => Boolean(room && board && Object.hasOwn(board, "character_revision"));
    const current = () => supported() && accessRevision >= Number(board.character_revision) && !readError;
    const knownSheet = id => {
      const entry = refs.get(id);
      if (entry?.creator) {
        const [campaign, character] = id.split("/");
        return { ...entry, campaign, character, renderer: "sheet-prototype/index.html" };
      }
      return catalog?.sheets.get(id);
    };
    const roomSheetLabel = id => {
      const entry = knownSheet(id);
      return entry ? `${entry.name} (${entry.campaignName})` : id;
    };
    const activeToken = () => board?.tokens[selected];
    const memberChecks = () => Array.from(assignees.querySelectorAll("input"));

    function setOptions(select, options, selection = select.value) {
      select.replaceChildren(...options.map(([label, value]) => new Option(label, value)));
      if (options.some(([, value]) => value === selection)) select.value = selection;
    }

    function updateWindowStates(focusId) {
      for (const [id, { state }] of dockButtons) state.textContent = windows.state(id);
      if (focusId) {
        const button = dockButtons.get(focusId)?.button;
        if (dock.open && button) button.focus({ preventScroll: true });
        else dock.querySelector("summary").focus({ preventScroll: true });
      }
    }

    function openSheet(id, tokenId = null) {
      const entry = current() && refs.has(id) && knownSheet(id);
      if (!entry) return false;
      windows.open(entry, tokenId);
      return true;
    }

    async function requestInitiative(reference, openedFrom, choice, initiativeRevision) {
      if (!current() || !refs.has(reference)) throw new Error("You no longer have access to this character sheet.");
      const activeRoom = room;
      const candidates = Object.entries(board.tokens).filter(([, token]) =>
        token.characterSheetId === reference && (room.isOwner || token.assignedUserId === room.userId));
      if (!candidates.length) throw new Error("Link this sheet to a token you can control before rolling initiative.");
      if (!openedFrom && choice === undefined && candidates.length > 1) {
        return { choices: window.VttTurnTracker.tokenOptions(candidates) };
      }
      const tokenId = openedFrom ?? choice ?? candidates[0][0];
      if ((openedFrom && choice !== undefined && choice !== openedFrom) ||
        !candidates.some(([id]) => id === tokenId)) {
        throw new Error("That token is no longer eligible. Reopen the sheet from the dock or a linked token.");
      }
      const revision = await initiativeRevision();
      if (room !== activeRoom || !current() || !refs.has(reference)) throw new Error("Character access changed. Roll again.");
      const roll = await rollInitiative(tokenId, reference, revision);
      if (room === activeRoom && current() && refs.has(reference) && roll) {
        return { message: `${roll.label} rolls initiative. ${window.VttChat.initiativeFormula(roll)}` };
      }
      return {};
    }

    function syncWindows() {
      if (!current()) return;
      // Keep previously opened repository windows until the optional catalog has loaded.
      if (!catalog && [...refs.values()].some(entry => !entry.creator) && !catalogError) return;
      const allowed = new Map();
      for (const id of refs.keys()) if (knownSheet(id)) allowed.set(id, knownSheet(id));
      windows.setAllowed(allowed);
    }

    function renderDock() {
      const focused = document.activeElement?.dataset.sheetId;
      dockButtons.clear();
      list.replaceChildren();
      const entries = [...refs.values()].map(ref => ({ id: ref.id, name: knownSheet(ref.id)?.name ?? ref.id,
        campaignName: knownSheet(ref.id)?.campaignName })).sort(order);
      const names = new Map();
      for (const { name } of entries) names.set(name, (names.get(name) ?? 0) + 1);
      for (const entry of entries) {
        const row = document.createElement("li");
        const button = document.createElement("button");
        const state = document.createElement("small");
        button.type = "button";
        button.className = "tile";
        button.dataset.sheetId = entry.id;
        button.textContent = names.get(entry.name) > 1 ? roomSheetLabel(entry.id) : entry.name;
        button.title = entry.campaignName ?? "Sheet unavailable in the character catalog";
        button.disabled = !current() || !knownSheet(entry.id);
        button.addEventListener("click", () => openSheet(entry.id));
        row.append(button, state);
        list.append(row);
        dockButtons.set(entry.id, { button, state });
      }
      updateWindowStates(focused);
    }

    function renderLibrary() {
      librarySection.hidden = !supported();
      if (librarySection.hidden) return;
      libraryTitle.textContent = room.isOwner ? "Character library" : "My characters";
      libraryFilterLabel.hidden = !room.isOwner;
      libraryRefresh.disabled = Boolean(libraryRequest || saving);
      const sources = { mine: "My character", room_members: "Shared with My DMs", public: "Public library",
        room: "Shared with this room", repository: "Repository" };
      const entries = [...library.values()];
      if (room.isOwner) {
        for (const entry of catalog?.sheets.values() ?? []) entries.push({ ...entry, source: "repository" });
        for (const ref of refs.values()) {
          if (ref.creator && !library.has(ref.id)) {
            entries.push({ ...ref, source: "room" });
          } else if (!ref.creator && !catalog?.sheets.has(ref.id)) {
            entries.push({ id: ref.id, name: ref.id, source: "repository" });
          }
        }
      }
      const filter = room.isOwner ? libraryFilter.value : "mine";
      const query = librarySearch.value.trim().toLocaleLowerCase();
      const visible = entries.filter(entry => {
        const associated = refs.has(entry.id);
        return (filter === "all" || (filter === "associated" ? associated : entry.source === filter)) &&
          [entry.name, entry.campaignName, entry.ownerName].some(value => value?.toLocaleLowerCase().includes(query));
      }).sort(order);
      libraryStatus.textContent = libraryError || (libraryRequest ? "Loading characters…" :
        !visible.length ? "No characters match this view." : "");
      libraryList.replaceChildren(...visible.map(entry => {
        const associated = refs.has(entry.id);
        const row = document.createElement("li");
        const details = document.createElement("div");
        const name = document.createElement("strong");
        const meta = document.createElement("small");
        name.textContent = entry.name;
        meta.textContent = [entry.campaignName, entry.ownerName, sources[entry.source],
          associated ? "In this room" : undefined,
          associated && !knownSheet(entry.id) ? "Unavailable in the repository catalog" : undefined].filter(Boolean).join(" · ");
        details.append(name, meta);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tile";
        button.textContent = associated ? "Open sheet" : room.isOwner ? "Add to room" : "Share with this room";
        button.disabled = !current() || saving || (associated && !knownSheet(entry.id)) ||
          (entry.creator && !associated && entry.initiativeReady === false);
        if (!associated && entry.creator && entry.initiativeReady === false) {
          const help = document.createElement("small");
          help.textContent = entry.source === "mine" ? "Save this sheet in the creator to initialize initiative."
            : "The owner needs to save this sheet in the creator first.";
          details.append(help);
        }
        button.addEventListener("click", () => {
          if (associated) openSheet(entry.id);
          else write(room.isOwner ? "sheet_import" : "sheet_share", { sheetId: entry.id }, entry);
        });
        row.append(details, button);
        return row;
      }));
    }

    function syncAssignment() {
      const ref = refs.get(managedSheet.value);
      const baseline = ref?.assignedUserIds ?? [];
      const locked = ref?.allowDmAssignment === false;
      const key = JSON.stringify([ref?.id, baseline, locked, ref?.ownerMemberId]);
      const checked = key === assignmentBaseline && memberChecks().length ? new Set(memberChecks().filter(input => input.checked).map(input => input.value))
        : new Set(baseline);
      assignmentBaseline = key;
      const names = new Map();
      for (const member of roster ?? []) names.set(member.name, (names.get(member.name) ?? 0) + 1);
      assignees.replaceChildren(...(roster ?? []).map(member => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = member.id;
        input.checked = checked.has(member.id) || member.id === ref?.ownerMemberId;
        input.disabled = locked || member.id === ref?.ownerMemberId;
        label.append(input, ` ${member.name}${names.get(member.name) > 1 ? ` · ${member.id.slice(0, 8)}` : ""}`);
        return label;
      }));
      if (!roster) assignees.textContent = rosterRequest ? "Loading room members…" : "Open Characters to load room members.";
      assignmentPolicy.hidden = !locked;
      assignmentSave.disabled = locked || !ref || !current() || !roster || saving;
      remove.disabled = !ref || !current() || saving;
    }

    function syncLinkButtons() {
      const token = activeToken();
      const disabled = !token || !current() || saving;
      alsoAssignField.hidden = !token?.assignedUserId || !knownSheet(linkedSheet.value) ||
        refs.get(linkedSheet.value)?.allowDmAssignment === false;
      alsoAssign.disabled = disabled;
      linkSave.disabled = disabled || (linkedSheet.value === (token.characterSheetId ?? "") &&
        (alsoAssignField.hidden || !alsoAssign.checked));
      linkOpen.disabled = disabled || !refs.has(token?.characterSheetId) || !knownSheet(token?.characterSheetId);
    }

    function syncLink() {
      const token = activeToken();
      linkForm.hidden = !room?.isOwner || !supported() || !token;
      if (linkForm.hidden) return;
      const key = JSON.stringify([selected, token.characterSheetId, token.assignedUserId, accessRevision, Boolean(catalog)]);
      if (key !== linkBaseline) {
        linkBaseline = key;
        alsoAssign.checked = false;
        linkStatus.textContent = "";
        const options = [...refs.keys()].filter(id => knownSheet(id) || token.characterSheetId === id)
          .map(id => [knownSheet(id) ? roomSheetLabel(id) : `${id} (unavailable)`, id]);
        setOptions(linkedSheet, [["No linked sheet", ""], ...options], token.characterSheetId ?? "");
      }
      syncLinkButtons();
    }

    function render() {
      dock.hidden = !room;
      if (!room) return;
      management.hidden = !room.isOwner || !supported();
      assignmentForm.hidden = !refs.size;
      status.textContent = !supported() ? "Run the updated VTT/supabase.sql to enable room character sheets."
        : readError || notice || (!current() ? "Loading room sheets…"
          : catalogError || (!refs.size ? (room.isOwner ? "This room has no shared characters." : "You have no assigned sheets.") : ""));
      renderDock();
      renderLibrary();
      setOptions(managedSheet, [...refs.keys()].map(id => [roomSheetLabel(id), id]));
      syncAssignment();
      syncLink();
    }

    function loadCatalog() {
      if (catalog) return Promise.resolve(catalog);
      if (catalogRequest) return catalogRequest;
      catalogError = "";
      catalogRequest = catalogService.read().then(data => {
        catalog = data;
        syncWindows();
        return data;
      }).catch(error => { catalogError = error.message || "Could not load the repository catalog."; syncWindows(); })
        .finally(() => { catalogRequest = undefined; render(); });
      render();
      return catalogRequest;
    }

    function loadLibrary() {
      if (!supported() || !dock.open || libraryRequest) return;
      const activeRoom = room;
      const revision = Number(board.character_revision);
      libraryError = "";
      const request = activeRoom.isOwner ? activeRoom.listShareableSheets() : activeRoom.listMyRoomSheets();
      libraryRequest = request.then(entries => {
        if (room === activeRoom) library = new Map(entries.map(entry => [entry.id, entry]));
      }).catch(error => {
        if (room === activeRoom) {
          library.clear();
          libraryError = error.message || "Could not load characters.";
        }
      }).finally(() => {
        if (room !== activeRoom) return;
        libraryRequest = undefined;
        renderLibrary();
        if (Number(board.character_revision) !== revision) loadLibrary();
      });
      renderLibrary();
    }

    function refresh() {
      if (!supported() || current()) return;
      if (accessRequest) return accessRequest;
      const activeRoom = room;
      const requestedRevision = Number(board.character_revision);
      let overtaken = false;
      accessRequest = activeRoom.readSheets().then(result => {
        if (room !== activeRoom) return;
        const revision = Number(result.revision);
        if (revision < requestedRevision) throw new Error("Waiting for the current room sheets.");
        if (revision < Number(board.character_revision)) { overtaken = true; return; }
        accessRevision = revision;
        refs = new Map(result.sheets.map(ref => [ref.id, ref]));
        readError = "";
        if ([...refs.values()].some(entry => !entry.creator) && !catalog) loadCatalog();
        syncWindows();
      }).catch(error => {
        if (room !== activeRoom) return;
        readError = error.message || "Could not load room character sheets.";
        windows.suspend();
      }).finally(() => {
        if (room !== activeRoom) return;
        accessRequest = undefined;
        render();
        if (overtaken) refresh();
      });
      return accessRequest;
    }

    function loadRoster() {
      if (!room?.isOwner || !supported() || !dock.open || !rosterDirty || rosterRequest) return;
      const activeRoom = room;
      rosterDirty = false;
      rosterRequest = activeRoom.visibility.roster().then(members => {
        if (room === activeRoom) roster = members.sort(order);
      }).catch(error => {
        if (room !== activeRoom) return;
        roster = undefined;
        notice = error.message || "Could not load the room roster.";
      }).finally(() => {
        if (room !== activeRoom) return;
        rosterRequest = undefined;
        render();
        if (rosterDirty) loadRoster();
      });
      syncAssignment();
    }

    async function write(action, data, entry) {
      if (!current() || saving || (!room.isOwner && (action !== "sheet_share" || entry?.source !== "mine"))) return;
      const activeRoom = room;
      const output = action === "sheet_link" ? linkStatus : status;
      saving = true;
      notice = "";
      render();
      output.textContent = "Saving…";
      const revision = accessRevision;
      try {
        if (action === "sheet_import" || action === "sheet_share") {
          if (entry.creator) data = { ...data, sheetRevision: Number(entry.revision) };
          else await activeRoom.syncCharacter("seed", data.sheetId);
        }
        if (room !== activeRoom) return;
        await sendChange(action, { ...data, characterRevision: revision });
        if (room !== activeRoom) return;
        await refresh();
        if (room !== activeRoom) return;
        if (action === "sheet_link") linkStatus.textContent = "Link saved.";
        else notice = action === "sheet_import" || action === "sheet_share" ? "Sheet added to room."
          : action === "sheet_remove" ? "Sheet removed." : "Assignments saved.";
      } catch (error) {
        if (room !== activeRoom) return;
        const message = error.message || "Could not save character sheet changes.";
        if (action === "sheet_link") linkStatus.textContent = message;
        else notice = message;
        if (entry) loadLibrary();
      } finally {
        if (room === activeRoom) { saving = false; render(); }
      }
    }

    dock.addEventListener("toggle", () => {
      if (!dock.open || !supported()) return;
      loadLibrary();
      if (room.isOwner) {
        loadCatalog();
        if (!roster) rosterDirty = true;
        loadRoster();
      }
      refresh();
    });
    libraryFilter.addEventListener("change", renderLibrary);
    librarySearch.addEventListener("input", renderLibrary);
    libraryRefresh.addEventListener("click", loadLibrary);
    managedSheet.addEventListener("change", syncAssignment);
    linkedSheet.addEventListener("change", () => { alsoAssign.checked = false; syncLinkButtons(); });
    alsoAssign.addEventListener("change", syncLinkButtons);
    linkOpen.addEventListener("click", () => openSheet(activeToken()?.characterSheetId, selected));
    assignmentForm.addEventListener("submit", event => {
      event.preventDefault();
      if (!assignmentSave.disabled) write("sheet_assign", { sheetId: managedSheet.value,
        assignedUserIds: memberChecks().filter(input => input.checked).map(input => input.value) });
    });
    remove.addEventListener("click", () => {
      const id = managedSheet.value;
      if (!remove.disabled && window.confirm(`Remove ${knownSheet(id)?.name ?? id} and its assignments and token links from this room?`)) {
        write("sheet_remove", { sheetId: id });
      }
    });
    linkForm.addEventListener("submit", event => {
      event.preventDefault();
      if (linkSave.disabled) return;
      const token = activeToken();
      const assign = !alsoAssignField.hidden && alsoAssign.checked;
      write("sheet_link", { id: selected, sheetId: linkedSheet.value || null, previousSheetId: token?.characterSheetId ?? null,
        ...(assign ? { assignToTokenPlayer: true, expectedAssignedUserId: token.assignedUserId } : {}) });
    });

    return {
      open(activeRoom, roomId) { room = activeRoom; windows.openRoom(roomId, room.userId); },
      update(next) {
        const revisionChanged = board?.character_revision !== next.character_revision || !board;
        board = next;
        if (!revisionChanged) { syncLink(); return; }
        if (Number(board.character_revision) === 0) {
          accessRevision = 0;
          syncWindows();
        } else {
          if (!room?.isOwner && !current()) windows.suspend();
          refresh();
        }
        render();
        loadLibrary();
      },
      refresh,
      selectToken(id) { selected = id; linkStatus.textContent = ""; syncLink(); },
      rosterChanged() { rosterDirty = true; loadRoster(); loadLibrary(); },
      openToken(id) { return openSheet(board?.tokens[id]?.characterSheetId, id); },
      close() {
        room = board = selected = roster = accessRequest = rosterRequest = libraryRequest = undefined;
        accessRevision = -1;
        refs.clear();
        library.clear();
        libraryFilter.value = "all";
        librarySearch.value = "";
        dockButtons.clear();
        linkBaseline = assignmentBaseline = undefined;
        saving = false;
        rosterDirty = true;
        dock.open = false;
        dock.hidden = linkForm.hidden = true;
        readError = notice = libraryError = linkStatus.textContent = "";
        windows.closeRoom();
      },
    };
  }

  window.VttCharacters = { create };
})();
