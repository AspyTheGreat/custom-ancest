// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const service = window.Nat1CharacterSheets;
  const fields = window.Nat1CharacterDocument;
  const params = new URLSearchParams(location.search);
  const embedded = params.get("embedded") === "1";
  const live = embedded && params.get("live") === "1" && window.parent !== window && location.origin !== "null";
  const reference = `${params.get("campaign") ?? ""}/${params.get("character") ?? ""}`;
  const get = id => document.getElementById(id);
  const status = get("sheet-status");
  const sheet = get("sheet");
  const initiativeTarget = get("sheet-initiative-target");
  const initiativeToken = get("sheet-initiative-token");
  const initiativeRoll = get("sheet-initiative-roll");
  const initiativeStatus = get("sheet-initiative-status");
  const abilities = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
  const groups = new Map();
  const sections = new Map();
  const editors = new Map();
  const awaitingEcho = new Map();
  const numericDrafts = new WeakMap();
  let character;
  let revision = -1;
  let sequence = 0;

  if (embedded) {
    document.body.classList.add("is-embedded");
    get("sheet-nav").hidden = true;
  }

  function notify(type, data) {
    if (embedded && window.parent !== window && location.origin !== "null") {
      window.parent.postMessage({ namespace: service.namespace, version: service.version, type, characterId: reference,
        ...(data === undefined ? {} : { data }) }, location.origin);
    }
  }

  function node(tag, content) {
    const element = document.createElement(tag);
    if (content !== undefined) element.textContent = content;
    return element;
  }

  const display = value => typeof value === "string" || Number.isFinite(value) ? String(value) : "—";
  const signed = number => Number.isFinite(number) ? `${number >= 0 ? "+" : ""}${number}` : "—";
  const entries = value => value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value) : [];

  function editor(path, label, type = "number", minimum = 0) {
    const key = JSON.stringify(path);
    const value = fields.field(character, path);
    if (!live || !fields.validPath(path) || !fields.scalar(value)) return node("span", display(value));
    let input = editors.get(key);
    if (!input) {
      input = node(type === "text" ? "textarea" : "input");
      input.dataset.characterPath = key;
      if (type === "number") {
        input.type = "number";
        input.min = minimum;
        input.max = 1000000;
        input.step = 1;
        input.required = true;
        input.addEventListener("input", () => {
          if (!numericDrafts.has(input)) numericDrafts.set(input, fields.field(character, path));
        });
      } else {
        input.maxLength = 20000;
        input.rows = 4;
      }
      input.addEventListener(type === "text" ? "input" : "change", () => {
        const before = numericDrafts.has(input) ? numericDrafts.get(input) : fields.field(character, path);
        numericDrafts.delete(input);
        const next = type === "text" ? input.value : input.valueAsNumber;
        if (!input.checkValidity() || !fields.scalar(next)) {
          input.reportValidity();
          input.value = fields.field(character, path) ?? "";
          return;
        }
        const items = fields.arrayItems(character, path);
        if (!items || next === fields.field(character, path) || !fields.apply(character, { path, value: next })) return;
        const change = { path, before, value: next, revision, sequence: ++sequence, text: type === "text", items };
        awaitingEcho.set(key, change);
        notify("character-update", change);
      });
      editors.set(key, input);
    }
    input.setAttribute("aria-label", label);
    if (!numericDrafts.has(input) && input.value !== String(value ?? "")) input.value = value ?? "";
    return input;
  }

  function stats(list, rows) {
    list.replaceChildren(...rows.map(([label, value, path, minimum]) => {
      const card = node("div");
      const content = node("dd");
      if (live && path && typeof fields.field(character, path) === "number") {
        content.append(editor(path, label, "number", minimum));
        if (value !== undefined) content.append(node("small", ` ${display(value)}`));
      } else content.textContent = display(value ?? (path && fields.field(character, path)));
      card.append(node("dt", label), content);
      return card;
    }));
  }

  function section(title, content, open = false) {
    let details = sections.get(title);
    if (!details) {
      details = node("details");
      details.open = open;
      details.append(node("summary", title), node("div"));
      sections.set(title, details);
      get("sheet-details").append(details);
    }
    details.lastElementChild.replaceChildren(content);
  }

  function group(key, value, draw) {
    const serialized = fields.canonical(value);
    if (groups.has(key) && groups.get(key) === serialized) return;
    groups.set(key, serialized);
    draw();
  }

  function modifiers(title, key, values) {
    const rows = entries(values);
    const list = node("dl");
    list.className = "sheet-stats";
    stats(list, rows.map(([name, value]) => [name, signed(value), [key, name], -1000000]));
    section(title, rows.length ? list : node("p", "No entries."));
  }

  function itemList(items, subtitle = item => item.description, key) {
    if (!Array.isArray(items) || !items.length) return node("p", "No entries.");
    const list = node("ul");
    items.forEach((item, index) => {
      const line = node("li");
      if (typeof item === "string") line.textContent = item;
      else if (item && typeof item.name === "string") {
        line.append(node("strong", item.name));
        const description = subtitle(item);
        if (typeof description === "string" && description.trim()) line.append(node("p", description));
        if (key === "inventory" && Number.isFinite(item.quantity)) {
          const quantity = node("label", " Quantity ");
          quantity.className = "sheet-inline-edit";
          quantity.append(editor([key, index, "quantity"], `${item.name} quantity`));
          line.append(quantity);
        }
      } else return;
      list.append(line);
    });
    return list.childElementCount ? list : node("p", "No entries.");
  }

  function renderCharacter(data, campaign) {
    character = data;
    get("sheet-initiative-value").textContent = signed(fields.initiativeModifier(data));
    const focused = document.activeElement;
    const caret = focused?.tagName === "TEXTAREA" ? [focused.selectionStart, focused.selectionEnd] : null;
    const scroll = window.scrollY;
    const identity = data.identity ?? {};
    const combat = data.combat ?? {};
    const hp = combat.hitPoints ?? {};
    group("identity", [data.name, identity, campaign], () => {
      get("sheet-name").textContent = data.name;
      get("sheet-portrait").textContent = data.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("");
      get("sheet-campaign").textContent = campaign;
      get("sheet-identity").textContent = [identity.species, identity.class, identity.subclass,
        Number.isFinite(identity.level) ? `Level ${identity.level}` : "", identity.background]
        .filter(value => typeof value === "string" && value.trim()).join(" · ");
      document.title = `${data.name} | Nat 1 Archive`;
    });
    group("combat", combat, () => stats(get("sheet-combat"), [
      ["Current HP", hp.current, ["combat", "hitPoints", "current"]],
      ["Maximum HP", hp.maximum, ["combat", "hitPoints", "maximum"]],
      ["Temporary HP", hp.temporary, ["combat", "hitPoints", "temporary"]],
      ["Armor class", combat.armorClass, ["combat", "armorClass"]],
      ["Speed (ft)", combat.speed, ["combat", "speed"]],
      ["Proficiency", live ? undefined : signed(combat.proficiencyBonus), ["combat", "proficiencyBonus"]],
    ].map(([label, value, path]) => [label, live && Number.isFinite(fields.field(data, path)) ? undefined : value, path])));
    group("abilities", data.abilities, () => stats(get("sheet-abilities"), abilities.map(ability => {
      const score = data.abilities?.[ability];
      const modifier = Number.isFinite(score) ? `(${signed(Math.floor((score - 10) / 2))})` : "—";
      return [ability[0].toUpperCase() + ability.slice(1), live ? modifier : Number.isFinite(score)
        ? `${score} ${modifier}` : "—", ["abilities", ability]];
    })));
    group("actions", data.actions, () => section("Actions", itemList(data.actions, item => [typeof item.attack === "string" && `Attack ${item.attack}`,
      typeof item.damage === "string" && `${item.damage} ${typeof item.damageType === "string" ? item.damageType : ""}`.trim()]
      .filter(Boolean).join(" · ")), true));
    group("features", data.features, () => section("Features", itemList(data.features)));
    group("spells", [data.spells, data.spellSlots], () => {
      const spells = node("div");
      const slots = entries(data.spellSlots);
      if (slots.length) {
        const list = node("dl");
        list.className = "sheet-stats";
        stats(list, slots.map(([level, count]) => [`${level} slots`, live ? undefined : count, ["spellSlots", level]]));
        spells.append(list);
      }
      spells.append(itemList(data.spells));
      section("Spells", spells, Boolean(slots.length));
    });
    group("resources", data.resources, () => {
      if (!Array.isArray(data.resources) && !sections.has("Resources")) return;
      const list = node("dl");
      list.className = "sheet-stats";
      stats(list, (Array.isArray(data.resources) ? data.resources : []).flatMap((resource, index) => typeof resource?.name === "string" ? [
        [`${resource.name} uses`, live ? undefined : resource.remaining, ["resources", index, "remaining"]],
        [`${resource.name} maximum`, live ? undefined : resource.maximum, ["resources", index, "maximum"]],
      ] : []));
      section("Resources", list.childElementCount ? list : node("p", "No resources."));
    });
    group("skills", data.skills, () => modifiers("Skills", "skills", data.skills));
    group("savingThrows", data.savingThrows, () => modifiers("Saving throws", "savingThrows", data.savingThrows));
    group("inventory", data.inventory, () => section("Inventory", itemList(data.inventory, undefined, "inventory")));
    group("notes", data.notes, () => section("Notes", live && typeof data.notes === "string" ? editor(["notes"], "Notes", "text")
      : node("p", typeof data.notes === "string" && data.notes.trim() ? data.notes : "No notes.")));
    sheet.hidden = false;
    if (focused?.dataset.characterPath && focused.isConnected) {
      if (document.activeElement !== focused) focused.focus({ preventScroll: true });
      if (caret) focused.setSelectionRange(...caret);
    }
    if (window.scrollY !== scroll) window.scrollTo(0, scroll);
    status.textContent = "";
  }

  function saveStatus(data) {
    const shelf = { saving: "Saving…", saved: "Saved", conflict: "Save conflict", error: "Save failed" };
    get("sheet-save-state").textContent = `${shelf[data.state] ?? "Live sheet"}${data.message ? ` · ${data.message}` : ""}`;
    const retry = get("sheet-save-retry");
    retry.hidden = !data.retry;
    retry.textContent = data.state === "conflict" ? "Keep my edits" : "Retry save";
    get("sheet-save-discard").hidden = !data.discard;
  }

  function gitStatus(data) {
    const names = { "in-sync": "In sync", "database-changed": "Database changes pending",
      "github-changed": "New JSON version available", "both-changed": "Both versions have changed", unavailable: "GitHub status unavailable" };
    get("sheet-git-state").textContent = data.busy ? "Checking GitHub…" : names[data.state] ?? names.unavailable;
    const checked = data.checkedAt ? `Last checked ${new Date(data.checkedAt).toLocaleTimeString()}.` : "";
    get("sheet-git-detail").textContent = [data.message, checked].filter(Boolean).join(" ");
    get("sheet-git-check").disabled = !character || data.busy;
    const exportButton = get("sheet-git-export");
    const importButton = get("sheet-git-import");
    exportButton.hidden = !data.canManage || !(data.reconcile || ["database-changed", "both-changed"].includes(data.state));
    exportButton.textContent = data.reconcile ? "Record synchronization" : data.state === "both-changed" ? "Keep database / Update JSON" : "Update JSON";
    importButton.hidden = !data.canManage || !["github-changed", "both-changed"].includes(data.state);
    importButton.textContent = data.state === "both-changed" ? "Keep repository / Sync from JSON" : "Sync from JSON";
    exportButton.disabled = importButton.disabled = data.editing || data.busy;
  }

  if (live) {
    get("sheet-live").hidden = false;
    initiativeRoll.hidden = false;
    initiativeRoll.addEventListener("click", () => {
      initiativeRoll.disabled = true;
      initiativeStatus.textContent = "Rolling…";
      notify("initiative-roll-request", initiativeTarget.hidden ? undefined : initiativeToken.value);
    });
    get("sheet-save-retry").addEventListener("click", () => notify("character-retry"));
    get("sheet-save-discard").addEventListener("click", () => notify("character-discard"));
    for (const action of ["check", "import", "export"]) {
      get(`sheet-git-${action}`).addEventListener("click", () => notify("character-sync", action));
    }
    window.addEventListener("message", event => {
      const message = event.data;
      if (event.origin !== location.origin || event.source !== window.parent || message?.namespace !== service.namespace ||
        message.version !== service.version || message.characterId !== reference || !message.data || Object.keys(message).length !== 5) return;
      const data = message.data;
      if (message.type === "character-data" && Number.isSafeInteger(data.revision) && data.revision >= revision &&
        Number.isSafeInteger(data.editSequence) && typeof data.campaign === "string" && fields.validDocument(data.character, reference)) {
        revision = data.revision;
        for (const [id, edit] of awaitingEcho) {
          if (edit.sequence <= data.editSequence) awaitingEcho.delete(id);
          else if (fields.canonical(fields.arrayItems(data.character, edit.path)) === fields.canonical(edit.items)) fields.apply(data.character, edit);
        }
        renderCharacter(data.character, data.campaign);
      } else if (message.type === "character-save-status" && typeof data.state === "string") {
        saveStatus(data);
        if (!character && data.state === "error") status.textContent = "The live character sheet could not be loaded.";
      } else if (message.type === "character-sync-status" && typeof data.state === "string") gitStatus(data);
      else if (message.type === "initiative-roll-status") {
        const choices = Array.isArray(data.choices) ? data.choices : [];
        initiativeToken.replaceChildren(...choices.map(token => new Option(token.name, token.tokenId)));
        initiativeTarget.hidden = choices.length === 0;
        initiativeStatus.textContent = choices.length ? "Choose which token rolls initiative." :
          typeof data.message === "string" ? data.message : "";
        initiativeRoll.disabled = false;
      }
    });
    notify("ready");
  } else {
    service.read().then(async ({ sheets }) => {
      const entry = sheets.get(reference);
      if (!entry) throw new Error("Select a valid campaign and character from the character sheet library.");
      renderCharacter(await service.character(entry), entry.campaignName);
      notify("ready");
    }).catch(error => {
      status.textContent = error.message || "The character sheet is unavailable.";
      notify("load-error");
    });
  }
})();
