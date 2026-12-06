// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const geometry = window.VttVisibilityGeometry;
  const get = id => document.getElementById("ambient-" + id);
  const maxRegions = 32;
  const maxVertices = 128;
  const maxTotalVertices = 2048;

  function compile(regions, previous) {
    const cached = new Map(previous.map(region => [region.id, region]));
    return regions.map((region, index) => {
      const key = JSON.stringify(region.points);
      const old = cached.get(region.id);
      let path = old?.key === key ? old.path : null;
      let bounds = old?.bounds;
      if (!path) {
        path = new Path2D();
        const [first, ...rest] = region.points;
        path.moveTo(first.x, first.y);
        for (const point of rest) path.lineTo(point.x, point.y);
        path.closePath();
        const xs = region.points.map(point => point.x);
        const ys = region.points.map(point => point.y);
        bounds = { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
      }
      return { ...region, index, key, path, bounds };
    }).sort((a, b) => a.priority - b.priority || a.index - b.index);
  }

  function createEditor({ state, apply, commit, resetDraft, invalidate, report }) {
    const tools = get("tools");
    const regionField = get("region");
    const shape = get("shape");
    const name = get("name");
    const preset = get("preset-region");
    const opacity = get("opacity");
    const value = get("value");
    const priority = get("priority");
    const enabled = get("enabled");
    const save = get("save");
    const remove = get("delete");
    const undo = get("undo");
    const clear = get("clear");
    let selected = "";
    let baseline = null;
    let order;

    function syncOpacity() {
      preset.value = Array.from(preset.options).some(option => option.value === opacity.value) ? opacity.value : "custom";
      value.textContent = opacity.value + "%";
      opacity.setAttribute("aria-valuetext", value.textContent);
    }

    function sync(active) {
      const { ready, pending, config, ambient } = state();
      const region = config.regions?.find(item => item.id === selected);
      if (!region) selected = "";
      if (order !== ambient) {
        order = ambient;
        const options = [...ambient].reverse().map(region => new Option(
          (region.name || "Region " + (region.index + 1)) + " (" + region.priority + ")", region.id,
        ));
        regionField.replaceChildren(new Option("New region", ""), ...options);
        regionField.value = selected;
      }
      if (baseline !== region) {
        baseline = region;
        name.value = region?.name ?? "";
        opacity.value = region?.opacity ?? 100;
        priority.value = region?.priority ?? 0;
        enabled.checked = region?.enabled ?? true;
        syncOpacity();
      }
      tools.hidden = !active;
      tools.disabled = !ready || pending;
      save.disabled = remove.disabled = !region;
      undo.disabled = !config.can_undo_regions;
      clear.disabled = !ambient.length;
    }

    function payload(points) {
      const { regions } = state().config;
      if (!priority.checkValidity() || !name.checkValidity()) {
        throw new Error("Enter a name up to 64 characters and a whole priority from −100 to 100.");
      }
      const vertices = points.length > 1 && geometry.samePoint(points[0], points.at(-1)) ? points.slice(0, -1) : points;
      if (vertices.length < 3 || vertices.length > maxVertices) throw new Error("Draw a region with 3 to 128 vertices.");
      const area = vertices.reduce((sum, point, i) => {
        const next = vertices[(i + 1) % vertices.length];
        return sum + point.x * next.y - point.y * next.x;
      }, 0);
      if (Math.abs(area) < 0.00001) throw new Error("Draw a region that encloses an area.");
      const region = {
        id: selected || crypto.randomUUID(), name: name.value.trim(), opacity: opacity.valueAsNumber,
        priority: priority.valueAsNumber, enabled: enabled.checked, points: vertices,
      };
      const next = selected ? regions.map(item => item.id === selected ? region : item) : [...regions, region];
      if (next.length > maxRegions || next.reduce((sum, item) => sum + item.points.length, 0) > maxTotalVertices) {
        throw new Error("The room allows up to 32 ambient regions and 2,048 total vertices.");
      }
      return next;
    }

    regionField.addEventListener("change", () => {
      selected = regionField.value;
      resetDraft();
    });
    shape.addEventListener("change", resetDraft);
    opacity.addEventListener("input", () => { syncOpacity(); invalidate(); });
    preset.addEventListener("change", () => {
      opacity.value = preset.value;
      syncOpacity();
      invalidate();
    });
    save.addEventListener("click", () => {
      const region = state().config.regions.find(item => item.id === selected);
      if (!region) return;
      try {
        apply("regions", payload(region.points));
      } catch (error) {
        report(error.message);
      }
    });
    remove.addEventListener("click", () => {
      if (selected) apply("regions", state().config.regions.filter(region => region.id !== selected));
    });
    undo.addEventListener("click", () => apply("undo_regions", null));
    clear.addEventListener("click", () => {
      if (window.confirm("Clear all ambient regions in this room?")) apply("regions", []);
    });

    return {
      sync, maxVertices,
      get tool() { return shape.value; },
      saveShape(points, version) { commit("regions", payload(points), version); },
      render(ctx, unit) {
        for (const region of state().ambient) {
          const active = region.id === selected;
          ctx.save();
          ctx.fillStyle = "#211638";
          ctx.globalAlpha = region.enabled ? 0.08 + 0.26 * region.opacity / 100 : 0.05;
          ctx.fill(region.path, "evenodd");
          ctx.globalAlpha = region.enabled || active ? 1 : 0.45;
          ctx.lineWidth = unit * (active ? 3 : 1.5);
          ctx.strokeStyle = active ? "#ffd27b" : "#d6c6ff";
          if (!region.enabled) ctx.setLineDash([unit * 4, unit * 4]);
          ctx.stroke(region.path);
          ctx.restore();
        }
      },
      previewFill() { return "rgba(181, 255, 229, " + (0.13 + opacity.valueAsNumber / 400) + ")"; },
    };
  }

  window.VttAmbientRegions = { compile, createEditor };
})();
