// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const reference = /^[a-z0-9][a-z0-9-]{0,47}\/[a-z0-9][a-z0-9-]{0,47}$/;
  const maxBytes = 131072;

  function canonical(value) {
    if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
    if (value && typeof value === "object") {
      return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value);
  }

  function validDocument(data, id) {
    if (!reference.test(id) || data?.schemaVersion !== 1 || data.id !== id.split("/")[1] ||
      typeof data.name !== "string" || !data.name.trim() || data.name.length > 160) return false;
    function validValue(value, depth) {
      if (depth > 48) return false;
      if (value && typeof value === "object") return Object.values(value).every(item => validValue(item, depth + 1));
      return typeof value !== "number" || Number.isFinite(value);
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

  const api = { reference, maxBytes, canonical, validDocument, validPath, scalar, field, initiativeModifier, apply, arrayItems };
  if (typeof module === "object" && module.exports) module.exports = api;
  else window.Nat1CharacterDocument = api;
})();
