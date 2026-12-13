// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  function tokenOptions(tokens) {
    const counts = new Map();
    for (const [, { label }] of tokens) counts.set(label, (counts.get(label) ?? 0) + 1);
    return tokens.map(([tokenId, { label }]) => ({
      tokenId, name: counts.get(label) > 1 ? `${label} · ${tokenId.slice(0, 8)}` : label,
    }));
  }

  function create({
    sendChange, inspectToken, focusToken, openToken, unrestricted,
    beforeCombatStart = async () => ({}), afterCombatStart = async () => {},
    beforeCombatEnd = async () => ({}), afterCombatEnd = async () => {},
  }) {
    const get = id => document.getElementById(id);
    const dock = get("turn-tracker");
    const list = get("turn-entries");
    const form = get("turn-entry-form");
    const tokenChoice = get("turn-token");
    const input = get("turn-value");
    const status = get("turn-status");
    const hideNpcs = get("turn-hide-npcs");
    const management = get("turn-management");
    let room;
    let board;
    let saving = false;
    let preparing = false;
    let scheduled = false;
    let rowsKey;
    let choicesKey;

    function paintSoon() {
      if (!dock.open || scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        if (dock.open) render();
      });
    }

    function row({ tokenId, initiative, label, portrait, visible }, current, editing, index, count) {
      const item = document.createElement("li");
      item.dataset.tokenId = tokenId;
      if (current) item.setAttribute("aria-current", "step");
      const target = document.createElement("button");
      target.type = "button";
      target.className = "tile vtt-turn-token";
      target.disabled = !visible;
      target.title = !visible ? "Token is outside the current view."
        : openToken ? "Focus token. Double-click to open its character sheet." : "Focus token.";
      const miniature = document.createElement("span");
      miniature.className = "vtt-turn-portrait";
      miniature.setAttribute("aria-hidden", "true");
      if (portrait) {
        const image = document.createElement("img");
        image.src = portrait;
        image.alt = "";
        miniature.append(image);
      } else {
        miniature.textContent = [...label][0]?.toUpperCase() ?? "?";
      }
      target.append(miniature, document.createTextNode(label));
      const score = document.createElement("strong");
      score.className = "vtt-turn-score";
      score.textContent = initiative;
      item.append(target, score);
      if (editing) {
        for (const [op, text, title, disabled] of [
          ["edit", "Edit", "Edit initiative", false],
          ["up", "↑", "Move earlier", index === 0],
          ["down", "↓", "Move later", index === count - 1],
          ["remove", "×", "Remove from tracker", false],
        ]) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "tile";
          button.dataset.turnOp = op;
          button.title = title;
          button.setAttribute("aria-label", `${title} for ${label}`);
          button.textContent = text;
          button.disabled = disabled || saving;
          item.append(button);
        }
      }
      return item;
    }

    function render() {
      const tracker = board?.initiative;
      if (!tracker || !room) return;
      const editing = room.isOwner && unrestricted();
      const rows = tracker.entries.flatMap(entry => {
        const token = board.tokens[entry.tokenId];
        if (!token) return [];
        const { visible, portrait } = inspectToken(entry.tokenId);
        if (!editing && tracker.hideUnseenNpcs && !token.assignedUserId && !visible) return [];
        return [{ ...entry, label: token.label, visible, portrait }];
      });
      const current = rows.find(entry => entry.tokenId === tracker.currentTokenId);
      const key = JSON.stringify([rows, current?.tokenId, editing, saving, preparing]);
      if (key !== rowsKey) {
        const focused = list.contains(document.activeElement) && document.activeElement;
        const focusId = focused && focused.closest("li")?.dataset.tokenId;
        const focusOp = focused && focused.dataset.turnOp;
        const items = rows.map((entry, index) => row(entry, entry.tokenId === tracker.currentTokenId,
          editing, index, rows.length));
        list.replaceChildren(...items);
        if (focusId) {
          const item = items.find(row => row.dataset.tokenId === focusId);
          const control = item?.querySelector(focusOp ? `[data-turn-op="${focusOp}"]` : ".vtt-turn-token");
          (control && !control.disabled ? control : dock.querySelector("summary")).focus({ preventScroll: true });
        }
        rowsKey = key;
      }
      get("turn-round").textContent = `Round ${tracker.round}`;
      get("turn-current").textContent = tracker.active ? current
        ? `Current turn: ${current.label}` : "Waiting for the next visible turn" : "Combat inactive";
      get("turn-empty").hidden = Boolean(rows.length || tracker.active);
      management.hidden = !editing;
      if (!editing) return;

      const choices = tokenOptions(Object.entries(board.tokens));
      const nextChoicesKey = JSON.stringify(choices);
      if (nextChoicesKey !== choicesKey) {
        const previous = tokenChoice.value;
        tokenChoice.replaceChildren(new Option("Choose a token", ""), ...choices.map(({ tokenId, name }) => new Option(name, tokenId)));
        if (choices.some(({ tokenId }) => tokenId === previous)) tokenChoice.value = previous;
        choicesKey = nextChoicesKey;
      }
      tokenChoice.disabled = input.disabled = saving || preparing || !choices.length;
      for (const button of form.querySelectorAll("button")) button.disabled = input.disabled || !tokenChoice.value;
      hideNpcs.disabled = saving || preparing;
      hideNpcs.checked = tracker.hideUnseenNpcs;
      for (const button of management.querySelectorAll("[data-turn-op]")) {
        const op = button.dataset.turnOp;
        button.hidden = op === "start" ? tracker.active : op === "end" && !tracker.active;
        const needsCombat = ["next", "previous", "end"].includes(op);
        button.disabled = saving || preparing || (needsCombat ? !tracker.active : op === "reset" ? tracker.round === 1 : !tracker.entries.length);
      }
    }

    async function change(op, data = {}) {
      if (!room || !board?.initiative) throw new Error("Run the updated VTT SQL to enable the turn tracker.");
      if (saving) throw new Error("An initiative change is already in progress.");
      const activeRoom = room;
      saving = true;
      paintSoon();
      try {
        const next = await sendChange("initiative", { ...data, op, revision: board.initiative.revision });
        if (room === activeRoom) return next.initiativeRoll;
      } finally {
        if (room === activeRoom) {
          saving = false;
          paintSoon();
        }
      }
    }

    async function manage(op, data) {
      if (!room?.isOwner || saving || preparing) return;
      const activeRoom = room;
      status.textContent = "";
      preparing = op === "start" || op === "end";
      paintSoon();
      try {
        let lifecycleData = {};
        if (op === "start") lifecycleData = await beforeCombatStart();
        if (op === "end") lifecycleData = await beforeCombatEnd();
        const roll = await change(op, { ...data, ...lifecycleData });
        if (room === activeRoom && roll) status.textContent = `${roll.label} rolls initiative. ${window.VttChat.initiativeFormula(roll)}`;
        if (room === activeRoom && op === "start") await afterCombatStart();
        if (room === activeRoom && op === "end") await afterCombatEnd();
      } catch (error) {
        if (room === activeRoom) status.textContent = error.message || "Could not update initiative.";
      } finally {
        preparing = false;
        paintSoon();
      }
    }

    dock.addEventListener("toggle", paintSoon);
    tokenChoice.addEventListener("change", paintSoon);
    hideNpcs.addEventListener("change", () => manage("visibility", { hideUnseenNpcs: hideNpcs.checked }));
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      manage(event.submitter?.value || "set", { tokenId: tokenChoice.value, value: input.valueAsNumber });
    });
    dock.addEventListener("click", event => {
      const button = event.target.closest("button");
      const op = button?.dataset.turnOp;
      const tokenId = button?.closest("li")?.dataset.tokenId;
      if (op === "edit") {
        tokenChoice.value = tokenId;
        input.value = board.initiative.entries.find(entry => entry.tokenId === tokenId)?.initiative ?? 0;
        paintSoon();
        input.focus();
        input.select();
      } else if (op) {
        if (op === "clear" && !window.confirm("Clear the initiative order and reset the round?")) return;
        manage(op, tokenId ? { tokenId } : undefined);
      } else if (tokenId && button.classList.contains("vtt-turn-token")) {
        focusToken(tokenId);
      }
    });
    list.addEventListener("dblclick", event => {
      const button = event.target.closest(".vtt-turn-token");
      if (event.button === 0 && button && !button.disabled) openToken?.(button.closest("li").dataset.tokenId);
    });
    return {
      update(activeRoom, next) {
        room = activeRoom;
        board = next;
        dock.hidden = !board.initiative;
        paintSoon();
      },
      visibilityChanged: paintSoon,
      rollSheet(tokenId, reference, sheetRevision) { return change("roll_sheet", { tokenId, reference, sheetRevision }); },
      close() {
        room = board = rowsKey = choicesKey = undefined;
        saving = false;
        preparing = false;
        dock.hidden = true;
        dock.open = false;
        status.textContent = "";
        list.replaceChildren();
        tokenChoice.replaceChildren();
        input.value = 0;
      },
    };
  }

  window.VttTurnTracker = { create, tokenOptions };
})();
