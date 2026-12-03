// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(function () {
  "use strict";

  // Door positions are x/y centers on the chronicles background image.
  // Adjust these values to fine-tune where each dot sits on its door.
  const NODES = [
    {
      label: "Character Stats",
      href: "Chronicles_character_stats.html",
      x: "83.6%",
      y: "51.9%"
    },
    {
      label: "Records",
      href: "Chronicles_all_time_stats.html",
      x: "60.3%",
      y: "31%"
    },
    {
      label: "Previous Battles",
      href: "Chronicles_previous_battles.html",
      x: "16%",
      y: "51.5%"
    },
    {
      label: "Track Chronicles",
      href: "Chronicles_tracker.html",
      x: "52.2%",
      y: "84.3%"
    }
  ];

  function render() {
    const mount = document.getElementById("chronicles-nodes");
    if (!mount) return;

    const stage = document.querySelector(".worlds-stage");
    const fragment = document.createDocumentFragment();

    function zoomTo(hotspot) {
      if (!stage) return;
      stage.style.setProperty("--zoom-x", hotspot.dataset.zoomX || "50%");
      stage.style.setProperty("--zoom-y", hotspot.dataset.zoomY || "50%");
      stage.classList.add("is-zooming");
    }

    function resetZoom() {
      if (stage) stage.classList.remove("is-zooming");
    }

    NODES.forEach(node => {
      const hotspot = document.createElement("a");
      hotspot.className = "chronicle-hotspot";
      hotspot.href = node.href;
      hotspot.style.setProperty("--x", node.x);
      hotspot.style.setProperty("--y", node.y);
      hotspot.dataset.zoomX = node.x;
      hotspot.dataset.zoomY = node.y;
      hotspot.setAttribute("aria-label", node.label);

      const label = document.createElement("span");
      label.className = "chronicle-hotspot-label";
      label.textContent = node.label;

      hotspot.appendChild(label);
      fragment.appendChild(hotspot);

      hotspot.addEventListener("mouseenter", () => zoomTo(hotspot));
      hotspot.addEventListener("mouseleave", resetZoom);
      hotspot.addEventListener("focus", () => zoomTo(hotspot));
      hotspot.addEventListener("blur", resetZoom);
    });

    mount.appendChild(fragment);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", render, { once: true });
  } else {
    render();
  }
})();
