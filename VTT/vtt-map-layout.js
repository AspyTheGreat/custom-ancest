// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const viewport = document.getElementById("map-layers");
  if (!viewport) return;

  const baseId = "base";
  const maxSpan = 64_000;
  const maxMapSize = 16_000;
  const { videoContentType } = window.VttMapLibrary;

  function placements(state) {
    const attachments = state.attachments ?? [];
    return state.map ? [{ ...state.map, id: baseId, x: 0, y: 0 }, ...attachments] : attachments;
  }

  function size(map) {
    // Round to image pixels the same way as vtt_board_bounds.
    const hundredths = Math.round((map.scale ?? 100) * 100);
    return {
      width: Math.max(1, Math.round(map.width * hundredths / 10_000)),
      height: Math.max(1, Math.round(map.height * hundredths / 10_000)),
    };
  }

  function bounds(maps) {
    if (!maps.length) return null;
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const map of maps) {
      const { x, y } = map;
      const { width, height } = size(map);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + width);
      bottom = Math.max(bottom, y + height);
    }
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function position(element, map, area) {
    const { width, height } = size(map);
    element.style.left = `${(map.x - area.left) / area.width * 100}%`;
    element.style.top = `${(map.y - area.top) / area.height * 100}%`;
    element.style.width = `${width / area.width * 100}%`;
    element.style.height = `${height / area.height * 100}%`;
  }

  function preset(side, area, map) {
    const { width, height } = size(map);
    if (side === "above") return { x: area.left, y: area.top - height };
    if (side === "below") return { x: area.left, y: area.bottom };
    if (side === "left") return { x: area.left - width, y: area.top };
    return { x: area.right, y: area.top };
  }

  async function inspectFile(picked) {
    const type = videoContentType(picked.name) ?? (/\.gif$/i.test(picked.name) ? "image/gif" : picked.type);
    const file = type && picked.type !== type ? new File([picked], picked.name, { type }) : picked;
    const isVideo = file.type.startsWith("video/");
    const url = URL.createObjectURL(file);
    const probe = isVideo ? document.createElement("video") : new Image();
    let width, height;
    try {
      if (isVideo) {
        probe.preload = "metadata";
        await new Promise((resolve, reject) => {
          probe.addEventListener("loadedmetadata", resolve, { once: true });
          probe.addEventListener("error", reject, { once: true });
          probe.src = url;
        });
        ({ videoWidth: width, videoHeight: height } = probe);
      } else {
        probe.src = url;
        await probe.decode();
        ({ naturalWidth: width, naturalHeight: height } = probe);
      }
    } catch {
      URL.revokeObjectURL(url);
      throw new Error("Could not open that map. Choose a PNG, JPEG, WebP, GIF, MP4, or WebM file your browser can play.");
    } finally {
      if (isVideo) {
        probe.removeAttribute("src");
        probe.load();
      }
    }
    if (!width || !height || width > maxMapSize || height > maxMapSize) {
      URL.revokeObjectURL(url);
      throw new Error("Shared maps must be between 1 and 16,000 pixels wide and tall.");
    }
    return { file, name: file.name, width, height, url, isVideo };
  }

  function createRenderer(playback, retry, status) {
    const layers = new Map();
    const assets = new Map();
    const videoLayers = new WeakMap();
    // The implicit root accounts for the board viewport's clip and ordinary page scrolling.
    const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        const layer = videoLayers.get(target);
        if (!layer || !current(layer) || layer.visible === isIntersecting) continue;
        layer.visible = isIntersecting;
        updatePlayback(layer);
      }
      report();
    }) : null;
    let activeRoom;
    let pauseVideos = false;

    function canPause(videos) {
      return !pauseVideos && (videos.some(layer => !layer.element.paused) || videos.every(layer => !layer.visible));
    }

    function report() {
      const active = [...layers.values()];
      const videos = active.filter(layer => layer.type && !layer.error);
      playback.hidden = !videos.length;
      const label = `${canPause(videos) ? "Pause" : "Play"} map ${videos.length === 1 ? "video" : "videos"}`;
      if (playback.textContent !== label) playback.textContent = label;
      const failure = active.find(layer => layer.error)?.error;
      retry.hidden = !failure;
      const message = failure || (active.some(layer => layer.loading) ? "Loading shared map media…" : "");
      if (status.textContent !== message) status.textContent = message;
    }

    function updatePlayback(layer) {
      const element = layer.element;
      if (!layer.visible || document.hidden || pauseVideos) {
        if (!element.paused) element.pause();
        return;
      }
      if (layer.error) return;
      if (!layer.url && !layer.loading) load(layer);
      else if (layer.url && element.paused) element.play().catch(report);
    }

    playback.addEventListener("click", () => {
      const videos = [...layers.values()].filter(layer => layer.type && !layer.error);
      pauseVideos = canPause(videos);
      for (const layer of videos) updatePlayback(layer);
      report();
    });

    document.addEventListener("visibilitychange", () => {
      for (const layer of layers.values()) if (layer.type) updatePlayback(layer);
    });

    function current(layer) {
      return layers.get(layer.id) === layer;
    }

    function loadObjectUrl(asset) {
      asset.request ??= asset.room.asset(asset.path, asset.type).then(url => {
        if (assets.get(asset.path) !== asset) {
          URL.revokeObjectURL(url);
          return null;
        }
        asset.url = url;
        return url;
      }).catch(error => {
        asset.request = null;
        throw error;
      });
      return asset.request;
    }

    async function load(layer, download = false) {
      layer.loading = true;
      layer.error = "";
      report();
      const { asset, element, type } = layer;
      try {
        const stream = type && !download ? await asset.room.videoUrl(asset.path).catch(() => null) : null;
        if (!current(layer)) return;
        const url = stream ?? await loadObjectUrl(asset);
        if (!current(layer)) return;
        layer.streaming = Boolean(stream);
        layer.url = url;
        element.style.visibility = "";
        element.src = url;
        if (type) updatePlayback(layer);
      } catch (error) {
        if (!current(layer)) return;
        layer.loading = false;
        layer.error = `Could not load ${layer.name}. ${error.message || "Try again."}`;
      }
      if (current(layer)) report();
    }

    retry.addEventListener("click", () => {
      for (const layer of layers.values()) {
        if (!layer.error) continue;
        layer.error = "";
        layer.url = null;
        if (!layer.type || (layer.visible && !document.hidden)) load(layer);
      }
      report();
    });

    function add(map, room) {
      const type = videoContentType(map.path);
      const element = document.createElement(type ? "video" : "img");
      let asset = assets.get(map.path);
      if (!asset) {
        asset = { room, path: map.path, type, users: 0 };
        assets.set(map.path, asset);
      }
      asset.users++;
      const layer = { id: map.id, name: map.name, element, asset, type, visible: !observer };
      element.className = "vtt-map-media";
      element.style.visibility = "hidden";
      element.draggable = false;
      if (type) {
        element.crossOrigin = "anonymous";
        element.muted = element.loop = element.playsInline = true;
        element.preload = "metadata";
        element.addEventListener("play", report);
        element.addEventListener("pause", report);
        videoLayers.set(element, layer);
      } else {
        element.alt = "";
      }
      element.addEventListener(type ? "loadeddata" : "load", () => {
        if (!current(layer)) return;
        layer.loading = false;
        report();
      });
      element.addEventListener("error", () => {
        if (!current(layer)) return;
        if (layer.streaming) {
          layer.streaming = false;
          layer.url = null;
          load(layer, true);
          return;
        }
        layer.loading = false;
        layer.error = type
          ? `Could not play ${map.name}. Try an H.264 MP4 or a VP8/VP9 WebM.`
          : `Could not display ${map.name}.`;
        element.style.visibility = "hidden";
        report();
      });
      layers.set(map.id, layer);
      if (!type) load(layer);
      else if (observer) observer.observe(element);
      else updatePlayback(layer);
      return layer;
    }

    function remove(id, layer) {
      layers.delete(id);
      const element = layer.element;
      if (layer.type) {
        observer?.unobserve(element);
        videoLayers.delete(element);
        element.pause();
      }
      element.removeAttribute("src");
      if (layer.type) element.load();
      element.remove();
      layer.asset.users--;
    }

    function releaseUnusedAssets() {
      for (const [path, asset] of assets) {
        if (asset.users) continue;
        assets.delete(path);
        if (asset.url) URL.revokeObjectURL(asset.url);
      }
    }

    function clear() {
      for (const [id, layer] of layers) remove(id, layer);
      releaseUnusedAssets();
      activeRoom = null;
      pauseVideos = false;
      report();
    }

    function update(room, maps, area) {
      if (activeRoom !== room) {
        clear();
        activeRoom = room;
      }
      const wanted = new Map(maps.map(map => [map.id, map]));
      for (const [id, layer] of layers) {
        if (wanted.get(id)?.path !== layer.asset.path) remove(id, layer);
      }
      let sibling = viewport.firstElementChild;
      for (const map of maps) {
        const { element } = layers.get(map.id) ?? add(map, room);
        position(element, map, area);
        if (element !== sibling) viewport.insertBefore(element, sibling);
        sibling = element.nextElementSibling;
      }
      releaseUnusedAssets();
      report();
    }

    return { update, clear };
  }

  window.VttMapLayout = { baseId, maxSpan, placements, size, bounds, position, preset, inspectFile, createRenderer };
})();
