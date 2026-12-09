// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/* The Bastion - Shipments section
   Dropdown lists possible shipments; choosing one shows its details + effect.
   Shipment list is placeholder ("dummy") content; no persistence. */

(function () {
  "use strict";

  function setField(section, name, value) {
    const el = section.querySelector('[data-shipment="' + name + '"]');
    if (el) el.textContent = value;
  }

  function renderSelectedShipment(section) {
    const select = section.querySelector('[data-shipment="select"]');
    if (!select) return;

    const option = select.options[select.selectedIndex];
    if (!option) return;

    setField(section, "name", option.dataset.name || option.textContent.trim());
    setField(section, "description", option.dataset.description || "");
    setField(section, "effect", option.dataset.effect || "");
  }

  function init() {
    const section = document.getElementById("shipments");
    if (!section) return;

    const select = section.querySelector('[data-shipment="select"]');
    if (select) {
      select.value = "fortifications"; // currently incoming shipment
      select.addEventListener("change", function () { renderSelectedShipment(section); });
    }

    renderSelectedShipment(section);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }
})();
