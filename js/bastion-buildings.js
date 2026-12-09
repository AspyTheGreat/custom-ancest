// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/* Shared Bastion / Lodge building-style sections.
   Reusable Currently built + Possible buildings tabs; Bastion uses
   Foundational / Auxiliary. Collapsible groups use native <details>.
   Research-gated buildings (research progress 0-100) cannot be chosen until
   researched. Choices are in-memory only; no persistence. */

(function () {
  "use strict";

  function activateTab(subsection, tabName) {
    subsection.querySelectorAll("button[data-buildings-tab]").forEach(function (btn) {
      const active = btn.getAttribute("data-buildings-tab") === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    subsection.querySelectorAll("[data-buildings-panel]").forEach(function (panel) {
      panel.hidden = panel.getAttribute("data-buildings-panel") !== tabName;
    });
  }

  function researchComplete(section, buildingId) {
    const progress = section.querySelector('[data-research-progress="' + buildingId + '"]');
    if (!progress) return true;
    const value = Number(progress.value);
    return isFinite(value) && value >= 100;
  }

  function syncResearchGates(section) {
    section.querySelectorAll("button[data-building-choose][data-research-required]").forEach(function (btn) {
      const buildingId = btn.getAttribute("data-building-choose");
      btn.disabled = !researchComplete(section, buildingId);
    });
  }

  function renderChooseButton(button, buildingId, chosenBuildings) {
    const chosen = chosenBuildings.has(buildingId);
    button.classList.toggle("is-chosen", chosen);
    button.textContent = chosen ? "Chosen" : "Choose";
  }

  function initBuildings(section) {
    const chosenBuildings = new Set();

    section.addEventListener("click", function (event) {
      const target = event.target;
      if (!target || typeof target.closest !== "function") return;

      const tabBtn = target.closest("button[data-buildings-tab]");
      if (tabBtn && section.contains(tabBtn)) {
        const subsection = tabBtn.closest(".buildings-subsection");
        if (subsection) activateTab(subsection, tabBtn.getAttribute("data-buildings-tab"));
        return;
      }

      const chooseBtn = target.closest("button[data-building-choose]");
      if (chooseBtn && section.contains(chooseBtn)) {
        if (chooseBtn.disabled) return;
        const buildingId = chooseBtn.getAttribute("data-building-choose");
        if (chooseBtn.hasAttribute("data-research-required") && !researchComplete(section, buildingId)) return;
        if (chosenBuildings.has(buildingId)) chosenBuildings.delete(buildingId);
        else chosenBuildings.add(buildingId);
        renderChooseButton(chooseBtn, buildingId, chosenBuildings);
      }
    });

    // Keep choice gating in sync with current research progress.
    syncResearchGates(section);
  }

  function init() {
    const sections = ["buildings", "lodge-improvements"]
      .map(function (id) { return document.getElementById(id); })
      .filter(Boolean);

    sections.forEach(initBuildings);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }
})();
