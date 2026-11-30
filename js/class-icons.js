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
   * into [{ name, file, level, subclass }], sorted by level (highest first).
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
        index
      });
    });

    return Array.from(found.values()).sort(
      (a, b) => b.level - a.level || a.index - b.index
    );
  }

  /**
   * Build the icon row for a class string. Returns "" when no
   * supported class is found.
   */
  function html(levelClass, options = {}) {
    const entries = parse(levelClass);
    if (!entries.length) return "";

    const sizeStyle = options.size
      ? ` style="width:${options.size}px;height:${options.size}px"`
      : "";

    return (
      '<span class="class-icon-row">' +
      entries
        .map(entry => {
          const className = [entry.subclass, entry.name]
            .filter(Boolean)
            .join(" ");
          const label = entry.level > 0
            ? `${className} · Level ${entry.level}`
            : className;
          const iconFile = encodeURIComponent(`${entry.file} compressed.webp`);

          return (
            `<img class="class-icon"` +
            ` src="${ICON_BASE}${iconFile}"` +
            ` alt="${entry.name}"` +
            ` title="${escapeAttr(label)}"` +
            ` loading="lazy"` +
            ` decoding="async"` +
            ` draggable="false"${sizeStyle}>`
          );
        })
        .join("") +
      "</span>"
    );
  }

  global.ClassIcons = { parse, html, iconBase: ICON_BASE };
})(window);
