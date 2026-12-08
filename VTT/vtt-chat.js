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
    const breakdown = document.createElement("small");
    if (message.roll.kind === "initiative") {
      result.textContent = message.body;
      breakdown.textContent = initiativeFormula(message.roll);
    } else {
      result.textContent = `Rolled ${count}d${sides} → ${total}`;
      breakdown.textContent = faces.join(", ");
    }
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

  function rollDie(sides) {
    if (window.crypto?.getRandomValues) {
      const array = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / sides) * sides;
      let value;
      do {
        window.crypto.getRandomValues(array);
        value = array[0];
      } while (value >= limit);
      return (value % sides) + 1;
    }
    return Math.floor(Math.random() * sides) + 1;
  }

  function evaluateRollFormula(formula) {
    const cleaned = String(formula || "").replace(/\s+/g, "");
    if (!cleaned || !/^[+-]?(\d+d\d+(?:k[hl]\d+)?|\d+)([+-](\d+d\d+(?:k[hl]\d+)?|\d+))*$/i.test(cleaned)) return null;
    const tokens = cleaned.match(/[+-]?(\d+d\d+(?:k[hl]\d+)?|\d+)/gi);
    if (!tokens) return null;
    let total = 0;
    const parts = [];
    for (const token of tokens) {
      const sign = token.startsWith("-") ? -1 : 1;
      const body = token.replace(/^[+-]/, "");
      const diceMatch = body.match(/^(\d+)d(\d+)(?:k([hl])(\d+))?$/i);
      if (diceMatch) {
        const count = Number(diceMatch[1]);
        const sides = Number(diceMatch[2]);
        const keepKind = diceMatch[3]?.toLowerCase();
        const keepCount = diceMatch[4] ? Number(diceMatch[4]) : count;
        if (count < 1 || count > 100 || sides < 2 || sides > 1000 || keepCount < 1) return null;
        const rolls = [];
        for (let i = 0; i < count; i += 1) rolls.push(rollDie(sides));
        const kept = keepKind
          ? [...rolls].sort((a, b) => (keepKind === "h" ? b - a : a - b)).slice(0, Math.min(keepCount, count))
          : rolls;
        const sum = kept.reduce((acc, n) => acc + n, 0);
        total += sign * sum;
        const prefix = parts.length ? (sign < 0 ? " - " : " + ") : (sign < 0 ? "-" : "");
        parts.push(`${prefix}[${rolls.join(", ")}]`);
      } else {
        const value = Number(body);
        total += sign * value;
        const prefix = parts.length ? (sign < 0 ? " - " : " + ") : (sign < 0 ? "-" : "");
        parts.push(`${prefix}${value}`);
      }
    }
    return { total, detail: parts.join("") };
  }

  window.addEventListener("message", async (event) => {
    if (event.origin !== location.origin) return;
    const data = event.data;
    if (!data || data.type !== "nat1:roll" || !ready || !chat) return;
    const formula = String(data.formula || "").trim();
    const label = String(data.label || "Roll").trim();
    const name = String(data.name || "Character").trim();
    const evaluated = evaluateRollFormula(formula);
    const rawText = evaluated
      ? `${name} rolled ${label} (${formula}): ${evaluated.detail} = ${evaluated.total}`
      : `${name} rolled ${label}: ${formula}`;
    const text = rawText.slice(0, 300);
    const activeChat = chat;
    try {
      const posted = await activeChat.post(crypto.randomUUID(), text);
      if (chat !== activeChat) return;
      addMessages([posted], true);
      log.scrollTop = log.scrollHeight;
    } catch (error) {
      if (chat === activeChat) feedback.textContent = error.message || "Could not post character roll.";
    }
  });

  window.VttChat = { open, clearThrough, close, initiativeFormula };
})();
