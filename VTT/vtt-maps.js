(() => {
  "use strict";

  const panel = document.getElementById("map-library");
  const list = document.getElementById("map-library-list");
  const notice = document.getElementById("map-library-status");
  const workspace = document.getElementById("map-workspace");
  const dragType = "application/x-nat1-vtt-map";
  const cards = new Map();
  const sessionMaps = new Map();
  let library;
  let onSelect;
  let activeKey;
  let listRequest = 0;
  let selecting = false;
  let localDatabase;
  let storageWarning = false;

  function videoContentType(path) {
    const extension = path.match(/\.(mp4|webm)$/i)?.[1];
    return extension ? `video/${extension.toLowerCase()}` : undefined;
  }

  function database() {
    localDatabase ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("nat1-vtt-maps", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("maps", { keyPath: "id" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return localDatabase;
  }

  async function withStore(mode, action) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("maps", mode);
      const request = action(transaction.objectStore("maps"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  const local = {
    async list() {
      const stored = await withStore("readonly", store => store.getAll()).catch(() => {
        storageWarning = true;
        return [];
      });
      const maps = new Map(stored.map(entry => [entry.id, entry]));
      for (const [id, entry] of sessionMaps) maps.set(id, entry);
      return [...maps.values()].sort((a, b) => b.createdAt - a.createdAt);
    },
    preview(entry) {
      return URL.createObjectURL(entry.file);
    },
  };

  function rememberLocal(entry) {
    sessionMaps.set(entry.id, entry);
    withStore("readwrite", store => store.put(entry)).catch(() => {
      storageWarning = true;
    }).finally(refresh);
  }

  function setActive(key) {
    if (activeKey === key) return;
    cards.get(activeKey)?.button.removeAttribute("aria-current");
    activeKey = key;
    cards.get(activeKey)?.button.setAttribute("aria-current", "true");
  }

  function open(source, select) {
    library = source;
    onSelect = select;
    panel.open = matchMedia("(min-width: 780px)").matches;
    panel.hidden = false;
    notice.textContent = "Loading saved maps…";
  }

  async function use(entry) {
    if (selecting) return;
    selecting = true;
    try {
      await onSelect(entry);
    } finally {
      selecting = false;
    }
  }

  function releasePreview(url) {
    if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
  }

  function releaseCardPreview(card) {
    if (card.videoElement) {
      card.videoElement.removeAttribute("src");
      card.videoElement.load();
      card.videoElement = null;
    }
    releasePreview(card.url);
    card.url = null;
  }

  function removeCard(key, card) {
    previewObserver.unobserve(card.item);
    releaseCardPreview(card);
    card.item.remove();
    cards.delete(key);
  }

  function close() {
    listRequest++;
    library = null;
    for (const [key, card] of cards) removeCard(key, card);
    activeKey = undefined;
    panel.hidden = true;
    panel.open = false;
  }

  function showVideoPreview(card, media) {
    if (!card.item.isConnected) return;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const { videoWidth, videoHeight } = media;
    if (context && videoWidth && videoHeight) {
      const scale = Math.min(1, 320 / Math.max(videoWidth, videoHeight));
      canvas.width = Math.max(1, Math.round(videoWidth * scale));
      canvas.height = Math.max(1, Math.round(videoHeight * scale));
      try {
        context.drawImage(media, 0, 0, canvas.width, canvas.height);
        media.replaceWith(canvas);
        releaseCardPreview(card);
        return;
      } catch {
        // Keep the browser's paused video preview if a frame cannot be copied.
      }
    }
    media.hidden = false;
  }

  async function loadPreview(card) {
    try {
      const url = await library.preview(card.entry);
      if (!card.item.isConnected) {
        releasePreview(url);
        return;
      }
      card.url = url;
      const media = document.createElement(card.video ? "video" : "img");
      media.hidden = true;
      media.draggable = false;
      media.setAttribute("aria-hidden", "true");
      if (card.video) {
        card.videoElement = media;
        media.muted = true;
        media.playsInline = true;
        media.preload = "metadata";
      } else {
        media.alt = "";
      }
      media.addEventListener(card.video ? "loadeddata" : "load", () => {
        if (card.video) showVideoPreview(card, media);
        else media.hidden = false;
      }, { once: true });
      media.addEventListener("error", () => {
        media.remove();
        releaseCardPreview(card);
      }, { once: true });
      card.preview.append(media);
      media.src = card.video ? url + "#t=0.001" : url;
    } catch {
      // A failed preview still leaves the named map available to select.
    }
  }

  const previewObserver = new IntersectionObserver((changes) => {
    for (const { target, isIntersecting } of changes) {
      if (!isIntersecting) continue;
      previewObserver.unobserve(target);
      const card = cards.get(target.dataset.mapKey);
      if (card?.item === target) loadPreview(card);
    }
  }, { root: list });

  function makeCard(entry, key) {
    const item = document.createElement("li");
    item.dataset.mapKey = key;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tile vtt-map-card";
    button.title = entry.name;
    button.draggable = true;
    if (key === activeKey) button.setAttribute("aria-current", "true");
    const preview = document.createElement("span");
    preview.className = "vtt-map-preview";
    preview.setAttribute("aria-hidden", "true");
    const video = entry.kind === "video" || Boolean(videoContentType(entry.path ?? entry.name));
    preview.textContent = video ? "Video map" : "Map";
    const name = document.createElement("span");
    name.textContent = entry.name;
    button.append(preview, name);
    item.append(button);
    button.addEventListener("click", () => use(entry));
    button.addEventListener("dragstart", (event) => {
      event.dataTransfer.effectAllowed = "copy";
      event.dataTransfer.setData(dragType, key);
    });
    button.addEventListener("dragend", () => workspace.classList.remove("is-map-target"));
    return { entry, item, button, preview, video };
  }

  async function refresh() {
    if (!library || !panel.open) return;
    const request = ++listRequest;
    let entries;
    try {
      entries = await library.list();
    } catch (error) {
      if (request !== listRequest || !panel.open) return;
      notice.textContent = error.code === "PGRST205" || error.code === "42P01"
        ? "Run the latest VTT/supabase.sql to enable saved maps."
        : "Could not load saved maps. Reload to try again.";
      return;
    }
    if (request !== listRequest || !panel.open) return;

    const keys = new Set(entries.map(entry => entry.path ?? entry.id));
    for (const [key, card] of cards) {
      if (keys.has(key)) continue;
      removeCard(key, card);
    }

    let position = list.firstElementChild;
    for (const entry of entries) {
      const key = entry.path ?? entry.id;
      let card = cards.get(key);
      if (!card) {
        card = makeCard(entry, key);
        cards.set(key, card);
        list.insertBefore(card.item, position);
        previewObserver.observe(card.item);
      } else if (card.item !== position) {
        list.insertBefore(card.item, position);
      }
      position = card.item.nextElementSibling;
    }
    notice.textContent = library === local && storageWarning
      ? "Some maps could only be saved for this tab."
      : entries.length ? "" : "Upload a map to save it here.";
  }

  workspace.addEventListener("dragover", (event) => {
    if (!event.dataTransfer.types.includes(dragType)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    workspace.classList.add("is-map-target");
  });
  workspace.addEventListener("dragleave", (event) => {
    if (!workspace.contains(event.relatedTarget)) workspace.classList.remove("is-map-target");
  });
  workspace.addEventListener("drop", (event) => {
    if (!event.dataTransfer.types.includes(dragType)) return;
    event.preventDefault();
    workspace.classList.remove("is-map-target");
    const card = cards.get(event.dataTransfer.getData(dragType));
    if (card) use(card.entry);
  });
  panel.addEventListener("toggle", refresh);
  window.addEventListener("focus", refresh);

  window.VttMapLibrary = { local, rememberLocal, open, close, refresh, setActive, videoContentType };
})();
