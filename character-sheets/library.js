// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const service = window.Nat1CharacterSheets;
  const campaign = document.getElementById("campaign");
  const characters = document.getElementById("characters");
  const status = document.getElementById("library-status");

  service.read().then(({ campaigns }) => {
    const publicCampaigns = Array.from(campaigns.values()).filter(item => item.characters.some(entry => entry.public));
    campaign.replaceChildren(...publicCampaigns.map(item => new Option(item.name, item.id)));
    campaign.disabled = !publicCampaigns.length;
    function showCampaign() {
      const entries = campaigns.get(campaign.value)?.characters.filter(entry => entry.public) ?? [];
      characters.replaceChildren(...entries.map(entry => {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.href = service.rendererUrl(entry).href;
        link.textContent = entry.name;
        item.append(link);
        return item;
      }));
      status.textContent = entries.length ? "" : "This campaign has no character sheets.";
    }
    campaign.addEventListener("change", showCampaign);
    showCampaign();
  }).catch(error => { status.textContent = error.message || "Could not load the character catalog."; });
})();
