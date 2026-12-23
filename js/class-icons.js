// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/* =========================================================
   CLASS ICONS
   Shared helper: detect D&D classes in free-form text and
   render the matching compressed icon(s) from
   assets/IMAGE ASSETS/Class icons/.
   ========================================================= */
(function (global) {
  "use strict";

  // Resolve the icon folder relative to this script, so the
  // helper works from any page that includes it.
  const ICON_BASE = (() => {
    const folder = "../assets/IMAGE ASSETS/Class icons/";
    const script = document.currentScript;

    if (script && script.src) {
      return new URL(folder, script.src).href;
    }

    return new URL(folder, document.baseURI).href;
  })();

  // Fixed background colour per class, sampled from the compressed icon
  // artwork in assets/IMAGE ASSETS/Class icons. The tooltip reuses this value.
  const CLASS_COLORS = {
    Artificer: "#A59476",
    Barbarian: "#C45933",
    Bard: "#764C71",
    Bloodhunter: "#682C2A",
    Cleric: "#576A70",
    Druid: "#7B8747",
    Fighter: "#592D1B",
    Flickwrist: "#108897",
    Gunslinger: "#322990",
    Illrigger: "#994529",
    Mesmer: "#AC174E",
    Monk: "#8FCFE9",
    Paladin: "#B49A4D",
    Prodigy: "#EA9210",
    Pugilist: "#484F3B",
    Ranger: "#327049",
    Rogue: "#4D4D48",
    Sorcerer: "#B45150",
    Warlock: "#663996",
    Wizard: "#184FA6"
  };

  // Compressed icons are lowercase `<class> compressed.webp` files.
  // Keep any `file` overrides lowercase so URLs work on case-sensitive hosts.
  const CLASSES = [
    { name: "Artificer", aliases: ["artificer"] },
    { name: "Barbarian", aliases: ["barbarian"] },
    { name: "Bard", aliases: ["bard"] },
    { name: "Cleric", aliases: ["cleric"] },
    { name: "Druid", aliases: ["druid"] },
    { name: "Fighter", aliases: ["fighter"] },
    { name: "Flickwrist", aliases: ["flickwrist"] },
    { name: "Gunslinger", aliases: ["gunslinger"] },
    { name: "Illrigger", aliases: ["illrigger"] },
    { name: "Mesmer", aliases: ["mesmer", "messmer"] },
    { name: "Monk", aliases: ["monk"] },
    { name: "Paladin", aliases: ["paladin"] },
    { name: "Prodigy", aliases: ["prodigy"] },
    { name: "Pugilist", aliases: ["pugilist"] },
    { name: "Bloodhunter", aliases: ["bloodhunter", "blood hunter"] },
    { name: "Ranger", aliases: ["ranger"] },
    { name: "Rogue", aliases: ["rogue"] },
    { name: "Sorcerer", aliases: ["sorcerer", "sorceror"], file: "sorcerer" },
    { name: "Warlock", aliases: ["warlock"] },
    { name: "Wizard", aliases: ["wizard"] }
  ].map(cls => ({
    ...cls,
    file: cls.file || cls.name.toLowerCase()
  }));

  // Case- and whitespace-insensitive lookup, so free-form class text such as
  // "blood hunter", "Blood  Hunter", or "BLOODHUNTER" still finds its icon.
  function normalizeClassKey(text) {
    return String(text || "").toLowerCase().replace(/\s+/g, "");
  }

  const CLASS_BY_KEY = new Map();
  CLASSES.forEach(cls => {
    [cls.name, ...cls.aliases].forEach(alias => {
      const key = normalizeClassKey(alias);
      if (key && !CLASS_BY_KEY.has(key)) CLASS_BY_KEY.set(key, cls);
    });
  });

  // Longest aliases first so compound names are matched whole.
  const MATCHERS = CLASSES
    .flatMap(cls => cls.aliases.map(alias => ({ cls, alias })))
    .sort((a, b) => b.alias.length - a.alias.length)
    .map(match => ({
      ...match,
      regex: new RegExp(
        "\\b" + match.alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b",
        "i"
      )
    }));

  function detectClass(text) {
    for (const match of MATCHERS) {
      if (match.regex.test(text)) return match.cls;
    }

    return null;
  }

  function escapeAttr(text) {
    return String(text).replace(/"/g, "&quot;");
  }

  // Keep tooltip text readable when a class colour is light.
  function tooltipTextColor(hex) {
    const match = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!match) return "#f0f0ff";

    const channels = [0, 2, 4].map(index => {
      const value = parseInt(match[1].slice(index, index + 2), 16) / 255;
      return value <= 0.03928
        ? value / 12.92
        : Math.pow((value + 0.055) / 1.055, 2.4);
    });

    const luminance =
      0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];

    return luminance > 0.28 ? "#111111" : "#f0f0ff";
  }

  // Pull the words before the class name out of a segment such as
  // "Level-4 Wild Magic Sorcerer" -> "Wild Magic".
  function subclassFrom(segment, cls) {
    const withoutLevel = segment.replace(/Level\s*-?\s*\d+/gi, "").trim();
    const matcher = MATCHERS.find(
      match => match.cls === cls && match.regex.test(withoutLevel)
    );

    if (!matcher) return "";

    const found = matcher.regex.exec(withoutLevel);
    return withoutLevel.slice(0, found.index).replace(/[|,]/g, "").trim();
  }

  /**
   * Parse free-form class text such as
   * "Level-9 School of Bladesinging Wizard | Level-8 Swashbuckler Rogue"
   * into [{ name, file, level, subclass, color }], sorted by level (highest first).
   */
  function parse(levelClass) {
    const raw = String(levelClass || "").trim();
    if (!raw) return [];

    const found = new Map();

    raw.split(/[|,]/).forEach((segment, index) => {
      const levelMatch = segment.match(/Level\s*-?\s*(\d+)/i);
      const level = levelMatch ? parseInt(levelMatch[1], 10) : 0;
      const cls = detectClass(segment);

      if (!cls) return;

      const subclass = subclassFrom(segment, cls);
      const existing = found.get(cls.name);

      if (existing) {
        existing.level += level;
        if (!existing.subclass) existing.subclass = subclass;
        return;
      }

      found.set(cls.name, {
        name: cls.name,
        file: cls.file,
        level,
        subclass,
        color: CLASS_COLORS[cls.name] || "#111",
        index
      });
    });

    return Array.from(found.values()).sort(
      (a, b) => b.level - a.level || a.index - b.index
    );
  }

  function renderEntry(entry, options, highlighted) {
    const className = [entry.subclass, entry.name]
      .filter(Boolean)
      .join(" ");
    const label = entry.level > 0
      ? `${className} · Level ${entry.level}`
      : className;
    const iconFile = options.highRes
      ? encodeURIComponent(`${entry.name}.png`)
      : encodeURIComponent(`${entry.file} compressed.webp`);
    const styles = [
      `--class-icon-bg:${entry.color}`,
      options.size ? `width:${options.size}px` : "",
      options.size ? `height:${options.size}px` : ""
    ]
      .filter(Boolean)
      .join(";");

    const iconClasses = ["class-icon"];
    if (highlighted.has(entry.name)) iconClasses.push("is-level-up");
    if (options.enlarge) iconClasses.push("is-enlargeable");

    const enlargeAttrs = options.enlarge
      ? ` data-enlarge-src="${ICON_BASE}${encodeURIComponent(`${entry.name}.png`)}"` +
        ` role="button" tabindex="0"`
      : "";

    return (
      `<img class="${iconClasses.join(" ")}"` +
      ` src="${ICON_BASE}${iconFile}"` +
      ` alt="${entry.name}"` +
      ` data-tip="${escapeAttr(label)}"` +
      ` aria-label="${escapeAttr(label)}"` +
      ` loading="lazy"` +
      ` decoding="async"` +
      ` draggable="false"` +
      enlargeAttrs +
      ` style="${styles}">`
    );
  }

  /**
   * Build the icon row for a class string. Returns "" when no
   * supported class is found. `options.highlightClasses` marks the
   * named classes with the `is-level-up` CSS class.
   */
  function html(levelClass, options = {}) {
    const entries = parse(levelClass);
    if (!entries.length) return "";

    const highlighted = new Set(options.highlightClasses || []);

    return (
      '<span class="class-icon-row">' +
      entries
        .map(entry => renderEntry(entry, options, highlighted))
        .join("") +
      "</span>"
    );
  }

  /**
   * Build the icon row for a single class name. Matching ignores case and
   * whitespace. Returns "" when the class has no icon.
   */
  function iconFor(className, options = {}) {
    const cls = CLASS_BY_KEY.get(normalizeClassKey(className));
    if (!cls) return "";

    return (
      '<span class="class-icon-row">' +
      renderEntry(
        {
          name: cls.name,
          file: cls.file,
          level: 0,
          subclass: "",
          color: CLASS_COLORS[cls.name] || "#111"
        },
        options,
        new Set()
      ) +
      "</span>"
    );
  }

  // Native title tooltips have a long, browser-controlled delay and cannot
  // be styled. Use one shared tooltip element so hover feedback is immediate;
  // its background colour comes from the icon's --class-icon-bg CSS variable.
  const TOOLTIP_ID = "class-icon-tooltip";

  function ensureTooltip() {
    let tip = document.getElementById(TOOLTIP_ID);

    if (!tip) {
      tip = document.createElement("div");
      tip.id = TOOLTIP_ID;
      tip.className = "class-icon-tooltip";
      tip.setAttribute("role", "tooltip");
      document.body.appendChild(tip);
    }

    return tip;
  }

  function positionTooltip(tip, event) {
    const gap = 14;
    const rect = tip.getBoundingClientRect();

    let left = event.clientX + gap;
    let top = event.clientY + gap;

    if (left + rect.width > window.innerWidth - 8) {
      left = event.clientX - rect.width - gap;
    }

    if (top + rect.height > window.innerHeight - 8) {
      top = event.clientY - rect.height - gap;
    }

    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  }

  function showTooltip(icon, event) {
    const tip = ensureTooltip();
    const background = getComputedStyle(icon)
      .getPropertyValue("--class-icon-bg")
      .trim();

    tip.textContent = icon.dataset.tip || "";
    tip.style.backgroundColor = background || "#111";
    tip.style.color = tooltipTextColor(background || "#111");
    tip.classList.add("is-visible");
    positionTooltip(tip, event);
  }

  document.addEventListener("mouseover", event => {
    const icon = event.target.closest(".class-icon[data-tip]");

    if (icon) showTooltip(icon, event);
  });

  document.addEventListener("mousemove", event => {
    const tip = document.getElementById(TOOLTIP_ID);

    if (tip && tip.classList.contains("is-visible")) positionTooltip(tip, event);
  });

  document.addEventListener("mouseout", event => {
    const icon = event.target.closest(".class-icon[data-tip]");
    if (!icon) return;

    if (event.relatedTarget && icon.contains(event.relatedTarget)) return;

    const tip = document.getElementById(TOOLTIP_ID);
    if (tip) tip.classList.remove("is-visible");
  });

  // Lightbox for enlargeable icons (e.g. the class table header).
  const LIGHTBOX_ID = "class-icon-lightbox";

  function ensureLightbox() {
    let lightbox = document.getElementById(LIGHTBOX_ID);

    if (!lightbox) {
      lightbox = document.createElement("div");
      lightbox.id = LIGHTBOX_ID;
      lightbox.className = "class-icon-lightbox";
      lightbox.setAttribute("role", "dialog");
      lightbox.setAttribute("aria-modal", "true");
      lightbox.setAttribute("aria-label", "Enlarged class icon");

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "class-icon-lightbox__close";
      closeBtn.setAttribute("aria-label", "Close enlarged icon");
      closeBtn.textContent = "\u00D7";

      const img = document.createElement("img");
      img.className = "class-icon-lightbox__img";
      img.alt = "";

      lightbox.append(closeBtn, img);
      document.body.appendChild(lightbox);
    }

    return lightbox;
  }

  function openLightbox(icon) {
    const src = icon.dataset.enlargeSrc;
    if (!src) return;

    const lightbox = ensureLightbox();
    const img = lightbox.querySelector(".class-icon-lightbox__img");
    img.src = src;
    img.alt = icon.alt || "";

    const tip = document.getElementById(TOOLTIP_ID);
    if (tip) tip.classList.remove("is-visible");

    const background = getComputedStyle(icon)
      .getPropertyValue("--class-icon-bg")
      .trim();
    img.style.backgroundColor = background || "#111";

    lightbox.classList.add("is-visible");
  }

  function closeLightbox() {
    const lightbox = document.getElementById(LIGHTBOX_ID);
    if (lightbox) lightbox.classList.remove("is-visible");
  }

  document.addEventListener("click", event => {
    const icon = event.target.closest(".class-icon.is-enlargeable");
    if (icon) {
<<<<<<< HEAD
      event.preventDefault();
      event.stopPropagation();
=======
<<<<<<< HEAD
      event.preventDefault();
      event.stopPropagation();
=======
>>>>>>> 3e933b3dbaf896073445a7dedf61c4532232f23c
>>>>>>> 749fa8eda7c1b4c05f00b116df2ddb3a60265e6f
      openLightbox(icon);
      return;
    }

    if (
      event.target.closest(".class-icon-lightbox__close") ||
      event.target.classList.contains("class-icon-lightbox")
    ) {
      closeLightbox();
    }
<<<<<<< HEAD
  }, true);
=======
<<<<<<< HEAD
  }, true);
=======
  });
>>>>>>> 3e933b3dbaf896073445a7dedf61c4532232f23c
>>>>>>> 749fa8eda7c1b4c05f00b116df2ddb3a60265e6f

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeLightbox();
      return;
    }

    if (event.key !== "Enter" && event.key !== " ") return;

    const icon = event.target.closest(".class-icon.is-enlargeable");
    if (!icon) return;

    event.preventDefault();
    openLightbox(icon);
  });

  global.ClassIcons = { parse, html, iconFor, findClass: className => CLASS_BY_KEY.get(normalizeClassKey(className)) || null, iconBase: ICON_BASE };
})(window);
