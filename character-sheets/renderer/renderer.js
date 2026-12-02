(() => {
  "use strict";

  const service = window.Nat1CharacterSheets;
  const params = new URLSearchParams(location.search);
  const embedded = params.get("embedded") === "1";
  const reference = `${params.get("campaign") ?? ""}/${params.get("character") ?? ""}`;
  const get = id => document.getElementById(id);
  const status = get("sheet-status");
  const sheet = get("sheet");
  const abilities = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];

  if (embedded) {
    document.body.classList.add("is-embedded");
    get("sheet-nav").hidden = true;
  }

  function notify(type) {
    if (embedded && window.parent !== window && location.origin !== "null") {
      window.parent.postMessage({ namespace: service.namespace, version: service.version, type, characterId: reference }, location.origin);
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

  function stats(list, rows) {
    for (const [label, value] of rows) {
      const item = node("div");
      item.append(node("dt", label), node("dd", display(value)));
      list.append(item);
    }
  }

  function section(title, content, open = false) {
    const details = node("details");
    details.open = open;
    details.append(node("summary", title), content);
    get("sheet-details").append(details);
  }

  function modifiers(title, values) {
    const rows = entries(values);
    const list = node("dl");
    list.className = "sheet-stats";
    stats(list, rows.map(([name, value]) => [name, signed(value)]));
    section(title, rows.length ? list : node("p", "No entries."));
  }

  function itemList(items, subtitle = item => item.description) {
    if (!Array.isArray(items) || !items.length) return node("p", "No entries.");
    const list = node("ul");
    for (const item of items) {
      const line = node("li");
      if (typeof item === "string") line.textContent = item;
      else if (item && typeof item.name === "string") {
        line.append(node("strong", item.name));
        const description = subtitle(item);
        if (typeof description === "string" && description.trim()) line.append(node("p", description));
      } else continue;
      list.append(line);
    }
    return list.childElementCount ? list : node("p", "No entries.");
  }

  function render(data, entry) {
    const identity = data.identity ?? {};
    const combat = data.combat ?? {};
    const hp = combat.hitPoints ?? {};
    get("sheet-name").textContent = data.name;
    get("sheet-portrait").textContent = data.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("");
    get("sheet-campaign").textContent = entry.campaignName;
    get("sheet-identity").textContent = [identity.species, identity.class, identity.subclass,
      Number.isFinite(identity.level) ? `Level ${identity.level}` : "", identity.background]
      .filter(value => typeof value === "string" && value.trim()).join(" · ");
    stats(get("sheet-combat"), [
      ["Current HP", hp.current], ["Maximum HP", hp.maximum], ["Temporary HP", hp.temporary],
      ["Armor class", combat.armorClass], ["Speed", Number.isFinite(combat.speed) ? `${combat.speed} ft` : "—"],
      ["Proficiency", signed(combat.proficiencyBonus)],
    ]);
    stats(get("sheet-abilities"), abilities.map(ability => {
      const score = data.abilities?.[ability];
      return [ability[0].toUpperCase() + ability.slice(1), Number.isFinite(score)
        ? `${score} (${signed(Math.floor((score - 10) / 2))})` : "—"];
    }));
    section("Actions", itemList(data.actions, item => [typeof item.attack === "string" && `Attack ${item.attack}`,
      typeof item.damage === "string" && `${item.damage} ${typeof item.damageType === "string" ? item.damageType : ""}`.trim()]
      .filter(Boolean).join(" · ")), true);
    section("Features", itemList(data.features));
    const spells = node("div");
    const slots = entries(data.spellSlots);
    if (slots.length) {
      const list = node("dl");
      list.className = "sheet-stats";
      stats(list, slots.map(([level, count]) => [`${level} slots`, count]));
      spells.append(list);
    }
    spells.append(itemList(data.spells));
    section("Spells", spells, Boolean(slots.length));
    modifiers("Skills", data.skills);
    modifiers("Saving throws", data.savingThrows);
    section("Inventory", itemList(data.inventory));
    section("Notes", node("p", typeof data.notes === "string" && data.notes.trim() ? data.notes : "No notes."));
    document.title = `${data.name} | Nat 1 Archive`;
    status.textContent = "";
    sheet.hidden = false;
    notify("ready");
  }

  service.read().then(async ({ sheets }) => {
    const entry = sheets.get(reference);
    if (!entry) throw new Error("Select a valid campaign and character from the character sheet library.");
    render(await service.character(entry), entry);
  }).catch(error => {
    status.textContent = error.message || "The character sheet is unavailable.";
    notify("load-error");
  });
})();
