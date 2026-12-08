// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const root = new URL("./", document.currentScript.src);
  const namespace = "nat1-character-sheet";
  const version = 1;
  const slug = /^[a-z0-9][a-z0-9-]{0,47}$/;
  const filePath = /^(?:[A-Za-z0-9][A-Za-z0-9 _-]*\/)+[A-Za-z0-9][A-Za-z0-9 _-]*\.json$/;
  const rendererPath = /^(?:[A-Za-z0-9][A-Za-z0-9_-]*\/)*[A-Za-z0-9][A-Za-z0-9_-]*\.html$/;
  let catalogRequest;

  async function json(url) {
    const response = await fetch(url, { mode: "same-origin", redirect: "error" });
    if (!response.ok) throw new Error(`Could not load ${url.pathname.split("/").at(-1)} (HTTP ${response.status}).`);
    return response.json();
  }

  function parse(manifest) {
    if (manifest?.schemaVersion !== 1 || !Array.isArray(manifest.campaigns)) {
      throw new Error("Unsupported character catalog format.");
    }
    const { renderer } = manifest;
    if (renderer !== undefined && (typeof renderer !== "string" || !rendererPath.test(renderer))) {
      throw new Error("Invalid character renderer path.");
    }
    const campaigns = new Map();
    const sheets = new Map();
    for (const campaign of manifest.campaigns) {
      if (typeof campaign?.id !== "string" || !slug.test(campaign.id) || campaigns.has(campaign.id) ||
        typeof campaign.name !== "string" || !campaign.name.trim() || !Array.isArray(campaign.characters)) {
        throw new Error("Invalid campaign in the character catalog.");
      }
      const characters = [];
      for (const character of campaign.characters) {
        const id = `${campaign.id}/${character?.id}`;
        if (typeof character?.id !== "string" || !slug.test(character.id) || sheets.has(id) ||
          typeof character.name !== "string" || !character.name.trim() ||
          typeof character.path !== "string" || !filePath.test(character.path)) {
          throw new Error("Invalid character in the character catalog.");
        }
        if (!renderer) throw new Error("Set the character renderer before adding catalog entries.");
        const entry = { id, name: character.name, campaign: campaign.id, campaignName: campaign.name,
          character: character.id, path: character.path, public: character.public === true, renderer };
        characters.push(entry);
        sheets.set(id, entry);
      }
      campaigns.set(campaign.id, { id: campaign.id, name: campaign.name, characters });
    }
    return { campaigns, sheets };
  }

  function read() {
    catalogRequest ??= json(new URL("character-catalog.json", root)).then(parse).catch(error => {
      catalogRequest = undefined;
      throw error;
    });
    return catalogRequest;
  }

  function rendererUrl(entry, embedded = false, live = false) {
    const url = new URL(entry.renderer, new URL("../", root));
    url.searchParams.set("campaign", entry.campaign);
    url.searchParams.set("character", entry.character);
    if (embedded) url.searchParams.set("embedded", "1");
    if (live) url.searchParams.set("live", "1");
    if (entry.creator) url.searchParams.set("row", entry.rowId);
    return url;
  }

  async function character(entry) {
    if (!entry.public) throw new Error("This character is unavailable in the public catalog.");
    const url = new URL("/.netlify/functions/characterSync", root);
    url.searchParams.set("reference", entry.id);
    const response = await fetch(url, { mode: "same-origin", redirect: "error", cache: "no-store" });
    if (!response.ok) throw new Error(`Could not load the latest character sheet (HTTP ${response.status}).`);
    const data = (await response.json())?.character;
    if (data?.schemaVersion !== 1 || data.id !== entry.character || typeof data.name !== "string" || !data.name.trim()) {
      throw new Error("The character document does not match this catalog entry.");
    }
    return data;
  }

  window.Nat1CharacterSheets = { read, rendererUrl, character, namespace, version };
})();
