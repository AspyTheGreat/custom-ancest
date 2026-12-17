// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const panel = document.getElementById("room-chat");
  if (!panel) return;
  const pin = document.getElementById("pin-chat");
  const log = document.getElementById("chat-log");
  const form = document.getElementById("chat-form");
  const messageInput = document.getElementById("chat-message");
  const sendButton = document.getElementById("chat-send");
  const connection = document.getElementById("chat-connection");
  const feedback = document.getElementById("chat-status");
  const pinKey = "nat1-vtt-chat-pinned";
  const messageIds = new Set();
  let chat;
  let ready = false;
  let sending = false;
  let processingCharacterRolls = false;
  const pendingCharacterRolls = [];
  let processingCharacterMessages = false;
  const pendingCharacterMessages = [];
  let draft;
  let clearedThrough = 0;

  function setPinned(pinned) {
    panel.classList.toggle("is-pinned", pinned);
    pin.setAttribute("aria-pressed", String(pinned));
    if (pinned) panel.open = true;
  }

  pin.addEventListener("click", () => {
    const pinned = pin.getAttribute("aria-pressed") !== "true";
    setPinned(pinned);
    try {
      localStorage.setItem(pinKey, String(pinned));
    } catch {
      // Pinning still works for this tab.
    }
  });

  function setSendAvailability() {
    sendButton.disabled = !ready || sending;
  }

  function initiativeFormula({ faces, modifier, total }) {
    return `1d20 (${faces[0]}) ${modifier < 0 ? "−" : "+"} ${Math.abs(modifier)} = ${total}`;
  }

  function rollTermsBreakdown(roll) {
    return `${roll.formula}: ${roll.terms.map(term => {
      const sign = term.sign < 0 ? "−" : "+";
      if (Object.hasOwn(term, "modifier")) return `${sign} ${term.modifier}`;
      const kept = term.keptFaces.length !== term.faces.length
        ? ` (kept ${term.keptFaces.join(", ")})`
        : "";
      return `${sign} [${term.faces.join(", ")}]${kept}`;
    }).join(" ")}`;
  }

  function renderMessage(message) {
    const item = document.createElement("li");
    item.dataset.id = String(message.id);

    const name = document.createElement("strong");
    name.className = "vtt-chat-author";
    name.textContent = message.display_name;
    item.append(name);
    if (!message.roll) {
      const body = document.createElement("span");
      body.textContent = message.body;
      item.append(body);
      return item;
    }

    const { count, sides, faces, total } = message.roll;
    const hideDetails = message.roll.hideDetails === true;
    const result = document.createElement("span");
    result.className = "vtt-chat-roll";
    const breakdown = document.createElement("small");
    if (message.roll.kind === "initiative") {
      result.textContent = message.body;
      breakdown.textContent = initiativeFormula(message.roll);
    } else if (message.roll.kind === "character") {
      result.textContent = `${message.roll.character} · ${message.roll.label}: ${total}`;
      breakdown.textContent = `${rollTermsBreakdown(message.roll)} = ${total}`;
    } else if (message.roll.kind === "scripted") {
      result.textContent = hideDetails
        ? `Rolled: ${total}`
        : `Rolled ${message.roll.formula}: ${total}`;
      breakdown.textContent = `${rollTermsBreakdown(message.roll)} = ${total}`;
    } else {
      result.textContent = `Rolled ${count}d${sides} → ${total}`;
      breakdown.textContent = faces.join(", ");
    }
    item.append(result);
    if (!hideDetails) item.append(breakdown);
    return item;
  }

  function addMessages(messages, animate = false) {
    let atBottom;
    let newestRoll;
    for (const message of messages) {
      const id = String(message.id);
      const numericId = Number(id);
      if (message.cleared || numericId <= clearedThrough || messageIds.has(id)) continue;
      const first = log.firstElementChild;
      const beforeFirst = first && numericId < Number(first.dataset.id);
      if (messageIds.size === 50 && beforeFirst) continue;

      atBottom ??= panel.open && log.scrollHeight - log.scrollTop - log.clientHeight < 32;
      const last = log.lastElementChild;
      let next = null;
      if (beforeFirst) next = first;
      else if (last && numericId < Number(last.dataset.id)) {
        next = [...log.children].find((item) => Number(item.dataset.id) > numericId);
      }
      log.insertBefore(renderMessage(message), next ?? null);
      messageIds.add(id);
      if (animate && message.roll && message.roll.hideDetails !== true && (!newestRoll || numericId > Number(newestRoll.id))) {
        newestRoll = message;
      }
      if (messageIds.size > 50) {
        const oldest = log.firstElementChild;
        messageIds.delete(oldest.dataset.id);
        oldest.remove();
      }
    }
    if (atBottom) log.scrollTop = log.scrollHeight;
    if (newestRoll) window.VttDiceEffects.play(newestRoll.roll);
  }

  function clearThrough(id) {
    const cutoff = Number(id);
    if (cutoff <= clearedThrough) return;
    clearedThrough = cutoff;
    while (log.firstElementChild && Number(log.firstElementChild.dataset.id) <= cutoff) {
      const oldest = log.firstElementChild;
      messageIds.delete(oldest.dataset.id);
      oldest.remove();
    }
  }

  function close() {
    chat = null;
    ready = false;
    sending = false;
    draft = null;
    for (const request of pendingCharacterRolls) {
      replyCharacterRoll(request, { error: "The VTT room closed before the roll was sent." });
    }
    pendingCharacterRolls.length = 0;
    for (const request of pendingCharacterMessages) {
      replyCharacterMessage(request, { error: "The VTT room closed before the message was sent." });
    }
    pendingCharacterMessages.length = 0;
    clearedThrough = 0;
    messageInput.value = "";
    feedback.textContent = "";
    setSendAvailability();
    messageIds.clear();
    log.replaceChildren();
    window.VttDiceEffects.clear();
    panel.hidden = true;
  }

  function open(roomChat) {
    chat = roomChat;
    try {
      setPinned(localStorage.getItem(pinKey) === "true");
    } catch {
      // Chat still works without a stored pin preference.
    }
    panel.hidden = false;
    window.VttDiceEffects.enable();
    connection.textContent = "Loading chat…";
    chat.watch(addMessages, (error) => {
      ready = !error;
      setSendAvailability();
      if (!error) {
        connection.textContent = "";
        processCharacterRolls();
        processCharacterMessages();
      } else if (error.code === "PGRST205" || error.code === "42P01") {
        connection.textContent = "Chat needs the latest VTT/supabase.sql applied in Supabase.";
      } else {
        connection.textContent = "Chat is unavailable. Retrying…";
      }
    });
  }

  panel.addEventListener("toggle", () => {
    if (panel.open) log.scrollTop = log.scrollHeight;
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ready || sending) return;

    const message = messageInput.value.trim();
    if (!message) {
      feedback.textContent = "Enter a message.";
      return;
    }
    if (!draft || draft.message !== message) {
      draft = { request: crypto.randomUUID(), message };
    }
    sending = true;
    setSendAvailability();
    feedback.textContent = "";
    const activeChat = chat;
    try {
      const posted = await activeChat.post(draft.request, message);
      if (chat !== activeChat) return;
      addMessages([posted], true);
      if (messageInput.value.trim() === message) messageInput.value = "";
      log.scrollTop = log.scrollHeight;
      draft = null;
    } catch (error) {
      if (chat === activeChat) feedback.textContent = error.message || "Could not send that message. Try again.";
    } finally {
      if (chat === activeChat) {
        sending = false;
        setSendAvailability();
      }
    }
  });

  async function processCharacterRolls() {
    if (processingCharacterRolls || !ready || !chat) return;
    processingCharacterRolls = true;
    try {
      while (ready && chat && pendingCharacterRolls.length) {
        const request = pendingCharacterRolls.shift();
        const { roll } = request;
        const activeChat = chat;
        try {
          const posted = await activeChat.postCharacterRoll(crypto.randomUUID(), roll);
          if (typeof posted?.roll?.total !== "number" || !Number.isFinite(posted.roll.total)) {
            throw new Error("The VTT did not return a character roll result.");
          }
          if (chat !== activeChat) {
            replyCharacterRoll(request, { total: posted.roll.total, naturalD20: naturalD20FromRoll(posted.roll) });
            continue;
          }
          panel.open = true;
          addMessages([posted], true);
          log.scrollTop = log.scrollHeight;
          replyCharacterRoll(request, { total: posted.roll.total, naturalD20: naturalD20FromRoll(posted.roll) });
        } catch (error) {
          if (chat === activeChat) feedback.textContent = error.message || "Could not post character roll.";
          replyCharacterRoll(request, { error: error.message || "Could not post character roll." });
        }
      }
    } finally {
      processingCharacterRolls = false;
      if (ready && chat && pendingCharacterRolls.length) processCharacterRolls();
    }
  }

  async function processCharacterMessages() {
    if (processingCharacterMessages || !ready || !chat) return;
    processingCharacterMessages = true;
    try {
      while (ready && chat && pendingCharacterMessages.length) {
        const request = pendingCharacterMessages.shift();
        const activeChat = chat;
        try {
          const posted = await activeChat.post(crypto.randomUUID(), request.body);
          if (chat === activeChat && !posted?.cleared) {
            panel.open = true;
            addMessages([posted], true);
            log.scrollTop = log.scrollHeight;
          }
          replyCharacterMessage(request, { ok: true });
        } catch (error) {
          if (chat === activeChat) feedback.textContent = error.message || "Could not post that message.";
          replyCharacterMessage(request, { error: error.message || "Could not post that message." });
        }
      }
    } finally {
      processingCharacterMessages = false;
      if (ready && chat && pendingCharacterMessages.length) processCharacterMessages();
    }
  }

  function naturalD20FromRoll(roll) {
    const firstD20 = (Array.isArray(roll?.terms) ? roll.terms : []).find(term => term?.sides === 20 && Array.isArray(term.faces) && term.faces.length);
    if (!firstD20) return undefined;
    const retained = Array.isArray(firstD20.keptFaces) && firstD20.keptFaces.length ? firstD20.keptFaces : firstD20.faces;
    const values = retained.map(Number).filter(Number.isFinite);
    return values.length ? Math.max(...values) : undefined;
  }

  function replyCharacterRoll(request, result) {
    request.source.postMessage({
      namespace: "nat1-character-sheet",
      version: 1,
      type: "roll-result",
      characterId: request.characterId,
      data: { requestId: request.roll.requestId, ...result },
    }, location.origin);
  }

  function replyCharacterMessage(request, result) {
    request.source.postMessage({
      namespace: "nat1-character-sheet",
      version: 1,
      type: "chat-message-result",
      characterId: request.characterId,
      data: { requestId: request.requestId, ...result },
    }, location.origin);
  }

  function isOpenSheetFrame(event, characterId) {
    return [...document.querySelectorAll(".vtt-sheet-window iframe")].some(frame =>
      frame.contentWindow === event.source &&
      frame.closest(".vtt-sheet-window")?.dataset.sheetId === characterId);
  }

  function isOpenSheetRoll(event, data) {
    if (event.origin !== location.origin || !event.source ||
        data.namespace !== "nat1-character-sheet" || data.version !== 1 ||
        data.type !== "roll-request" || typeof data.characterId !== "string" ||
        Object.keys(data).length !== 5 || !data.data || typeof data.data !== "object" ||
        Array.isArray(data.data)) return false;
    const allowedKeys = ["requestId", "formula", "label", "name", "rollContext", "effectContext"];
    const { requestId, formula, label, name, rollContext, effectContext } = data.data;
    if (Object.keys(data.data).length < 4 || Object.keys(data.data).length > allowedKeys.length ||
        Object.keys(data.data).some(key => !allowedKeys.includes(key)) || typeof requestId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId) ||
        typeof formula !== "string" || formula.length > 200 ||
        typeof label !== "string" || !label.trim() || label.length > 100 ||
        typeof name !== "string" || !name.trim() || name.length > 160 ||
        (rollContext != null && !["attack", "spell", "misc", "none"].includes(rollContext)) ||
        (effectContext != null && !["damage", "healing", "misc", "none"].includes(effectContext))) return false;
    return isOpenSheetFrame(event, data.characterId);
  }

  function isOpenSheetChatMessage(event, data) {
    if (event.origin !== location.origin || !event.source ||
        data.namespace !== "nat1-character-sheet" || data.version !== 1 ||
        data.type !== "chat-message-request" || typeof data.characterId !== "string" ||
        Object.keys(data).length !== 5 || !data.data || typeof data.data !== "object" ||
        Array.isArray(data.data)) return false;
    const { requestId, message } = data.data;
    if (Object.keys(data.data).length !== 2 || typeof requestId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId) ||
        typeof message !== "string" || !message.trim() || message.length > 300) return false;
    return isOpenSheetFrame(event, data.characterId);
  }

  window.addEventListener("message", async (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (isOpenSheetChatMessage(event, data)) {
      const request = {
        characterId: data.characterId,
        source: event.source,
        requestId: data.data.requestId,
        body: data.data.message.trim(),
      };
      if (!chat) {
        feedback.textContent = "Join a room before posting from a character sheet.";
        replyCharacterMessage(request, { error: feedback.textContent });
        return;
      }
      if (pendingCharacterMessages.length >= 20) {
        feedback.textContent = "Character message queue is full. Wait for chat to reconnect.";
        replyCharacterMessage(request, { error: feedback.textContent });
        return;
      }
      pendingCharacterMessages.push(request);
      processCharacterMessages();
      return;
    }
    if (!isOpenSheetRoll(event, data)) return;
    const roll = {
      requestId: data.data.requestId,
      formula: data.data.formula.trim(),
      label: data.data.label.trim(),
      name: data.data.name.trim(),
    };
    if (data.data.rollContext != null) roll.rollContext = data.data.rollContext;
    if (data.data.effectContext != null) roll.effectContext = data.data.effectContext;
    const request = {
      characterId: data.characterId,
      source: event.source,
      roll,
    };
    if (!chat) {
      feedback.textContent = "Join a room before rolling from a character sheet.";
      replyCharacterRoll(request, { error: feedback.textContent });
      return;
    }
    if (pendingCharacterRolls.length >= 20) {
      feedback.textContent = "Character roll queue is full. Wait for chat to reconnect.";
      replyCharacterRoll(request, { error: feedback.textContent });
      return;
    }
    pendingCharacterRolls.push(request);
    processCharacterRolls();
  });

  window.VttChat = { open, clearThrough, close, initiativeFormula };
})();
