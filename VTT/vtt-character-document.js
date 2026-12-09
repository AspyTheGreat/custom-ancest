// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const reference = /^[a-z0-9][a-z0-9-]{0,47}\/[a-z0-9][a-z0-9-]{0,47}$/;
  const creatorReference = /^creator-[a-f0-9]{32}\/s-[a-f0-9]{32}$/;
  const creatorId = /^[a-z0-9][a-z0-9_-]{0,47}$/;
  const rowId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const maxBytes = 131072;

  function canonical(value) {
    if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
    if (value && typeof value === "object") {
      return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value);
  }

  function validDocument(data, id) {
    return typeof id === "string" && reference.test(id) && validContent(data, id.split("/")[1]);
  }

  function validCreatorDocument(data, id) {
    return typeof id === "string" && creatorId.test(id) && validContent(data, id) &&
      typeof data.campaign === "string" && Boolean(data.campaign.trim()) && [...data.campaign.trim()].length <= 160;
  }

  function validContent(data, id) {
    if (!data || Array.isArray(data) || data.schemaVersion !== 1 || data.id !== id ||
      typeof data.name !== "string" || !data.name.trim() || [...data.name.trim()].length > 160) return false;
    function validValue(value, depth) {
      if (depth > 48) return false;
      if (value && typeof value === "object") {
        return Object.entries(value).every(([key, item]) =>
          !["__proto__", "prototype", "constructor"].includes(key) && validValue(item, depth + 1));
      }
      return scalar(value);
    }
    return validValue(data, 0) && new TextEncoder().encode(JSON.stringify(data)).length <= maxBytes;
  }

  function validPath(path) {
    return Array.isArray(path) && path.length >= 1 && path.length <= 12 && typeof path[0] === "string" &&
      !["id", "schemaVersion"].includes(path[0]) && path.every(key => typeof key === "string"
        ? key.length <= 160 && !["__proto__", "prototype", "constructor"].includes(key)
        : Number.isInteger(key) && key >= 0 && key < 10000);
  }

  const scalar = value => value === null || typeof value === "boolean" || typeof value === "string" || Number.isFinite(value);

  function field(data, path) {
    let value = data;
    for (const key of path) {
      if (!value || typeof value !== "object" || Array.isArray(value) !== (typeof key === "number") || !Object.hasOwn(value, key)) return undefined;
      value = value[key];
    }
    return value;
  }

  function initiativeModifier(data) {
    const explicit = field(data, ["combat", "initiativeModifier"]);
    if (Number.isInteger(explicit) && Math.abs(explicit) <= 1000) return explicit;
    const dexterity = field(data, ["abilities", "dexterity"]);
    const derived = Number.isFinite(dexterity) ? Math.floor((dexterity - 10) / 2) : 0;
    return Math.abs(derived) <= 1000 ? derived : 0;
  }

  function apply(data, edit) {
    if (!validPath(edit.path) || !scalar(edit.value) || !scalar(field(data, edit.path))) return false;
    const parent = field(data, edit.path.slice(0, -1));
    parent[edit.path.at(-1)] = edit.value;
    return true;
  }

  function arrayItems(data, path) {
    const identities = [];
    for (let i = 0; i < path.length; i++) {
      if (typeof path[i] !== "number") continue;
      const item = field(data, path.slice(0, i + 1));
      if (typeof item?.id === "string") identities.push(item.id);
      else if (typeof item?.name === "string") identities.push(item.name);
      else return null;
    }
    return identities;
  }

  const number = value => value === null || Number.isFinite(value);
  const nonnegative = value => number(value) && (value === null || value >= 0);
  const ability = value => Number.isInteger(value) && value >= 1 && value <= 30;
  const abilityKey = value => value === null || ["str", "dex", "con", "int", "wis", "cha"].includes(value);
  const liveFields = new Map([
    ["name", value => typeof value === "string" && Boolean(value.trim()) && [...value.trim()].length <= 160],
    ["hp.current", number], ["hp.temp", nonnegative], ["hp.maxOverride", nonnegative], ["hp.bonusMax", nonnegative],
    ...["str", "dex", "con", "int", "wis", "cha"].map(key => [`abilities.scores.${key}`, ability]),
    ["settings.abilityModifiers.dex", number], ["settings.initiative.modifier", number],
    ["settings.initiative.addDex", value => typeof value === "boolean"],
    ["settings.initiative.rollMode", value => ["normal", "advantage", "disadvantage"].includes(value)],
    ["settings.rollQuery", value => ["normal", "advantage", "disadvantage"].includes(value)],
    ["derivedOverrides.initiative", number],
  ]);

  function liveValidator(data, path) {
    if (!validPath(path) || path.some(key => typeof key !== "string" || key.includes("."))) return null;
    const parent = field(data, path.slice(0, -1));
    if (!parent || typeof parent !== "object" || Array.isArray(parent)) return null;
    if (path.length === 3 && path[0] === "proficiencies" && path[1] === "skillAbilityOverrides") return abilityKey;
    return liveFields.get(path.join(".")) ?? null;
  }

  const liveValue = (data, path) => field(data, path) ?? null;

  function applyLive(data, edit) {
    const validate = liveValidator(data, edit.path);
    if (!validate?.(edit.value) || !scalar(liveValue(data, edit.path))) return false;
    field(data, edit.path.slice(0, -1))[edit.path.at(-1)] = edit.value;
    return true;
  }

  const api = { reference, creatorReference, rowId, maxBytes, canonical, validDocument, validCreatorDocument,
    validPath, scalar, field, initiativeModifier, apply, arrayItems, liveValidator, liveValue, applyLive };
  if (typeof module === "object" && module.exports) module.exports = api;
  else window.Nat1CharacterDocument = api;
})();
