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
  const nameInput = document.getElementById("chat-name");
  const messageInput = document.getElementById("chat-message");
  const sendButton = document.getElementById("chat-send");
  const connection = document.getElementById("chat-connection");
  const feedback = document.getElementById("chat-status");
  const storageKey = "nat1-vtt-chat-name";
  const pinKey = "nat1-vtt-chat-pinned";
  const messageIds = new Set();
  let chat;
  let ready = false;
  let sending = false;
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

  function rememberName() {
    try {
      localStorage.setItem(storageKey, nameInput.value.trim());
    } catch {
      // The name can still be used in this tab.
    }
  }

  function setSendAvailability() {
    sendButton.disabled = !ready || sending;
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
    const result = document.createElement("span");
    result.className = "vtt-chat-roll";
    result.textContent = `Rolled ${count}d${sides} → ${total}`;
    const breakdown = document.createElement("small");
    breakdown.textContent = faces.join(", ");
    item.append(result, breakdown);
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
      if (animate && message.roll && (!newestRoll || numericId > Number(newestRoll.id))) {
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
      nameInput.value = localStorage.getItem(storageKey) || "";
      setPinned(localStorage.getItem(pinKey) === "true");
    } catch {
      nameInput.value = "";
    }
    panel.hidden = false;
    window.VttDiceEffects.enable();
    connection.textContent = "Loading chat…";
    chat.watch(addMessages, (error) => {
      ready = !error;
      setSendAvailability();
      if (!error) {
        connection.textContent = "";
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
  nameInput.addEventListener("change", rememberName);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ready || sending) return;

    const name = nameInput.value.trim();
    const message = messageInput.value.trim();
    if (!name || !message) {
      feedback.textContent = "Enter a display name and a message.";
      return;
    }
    rememberName();
    if (!draft || draft.name !== name || draft.message !== message) {
      draft = { request: crypto.randomUUID(), name, message };
    }
    sending = true;
    setSendAvailability();
    feedback.textContent = "";
    const activeChat = chat;
    try {
      const posted = await activeChat.post(draft.request, name, message);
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

  window.VttChat = { open, clearThrough, close };
})();
