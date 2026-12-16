// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const rollCategories = ["attack", "spell", "misc", "none"];
  const effectCategories = ["damage", "healing", "misc", "none"];
  const slug = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

  function buildReport(snapshot, campaign, battle, images) {
    const events = Array.isArray(snapshot?.events) ? snapshot.events : [];
    const included = events.filter(event => event.roll_context || event.effect_context);
    const characterMap = new Map();
    const rounds = new Map();

    for (const event of included) {
      const characterName = String(event.character || event.actor_name || "Unassigned");
      const round = Math.max(1, Number(event.round) || 1);
      const damageTaken = event.effect_context === "damage" && /damage taken/i.test(event.label || "");
      const saveForced = /saving throw/i.test(event.label || "") && /\bDC\s*\d+/i.test(event.label || "");
      const saveMade = /saving throw/i.test(event.label || "") && !saveForced;
      let character = characterMap.get(characterName);
      if (!character) {
        character = {
          name: characterName,
          slug: slug(characterName),
          levelClass: null,
          initiative: 0,
          portrait: null,
          stats: {
            hp: { current: null, max: null },
            actions: {}, bonusActions: {}, reactions: {},
            actionsTotal: 0, bonusActionsTotal: 0, reactionsTotal: 0,
            attacks: { hit: 0, total: 0 },
            saves: { forced: 0, succeeded: 0 },
            defense: { attacksDodged: 0, attacksTaken: 0, savesMade: 0, savesTotal: 0 },
            spellSlots: {}, resources: [], summons: [],
            damage: 0, healing: 0, damageTaken: 0, cc: 0,
            conditions: [], nat1: 0, nat20: 0,
          },
          rounds: [],
        };
        characterMap.set(characterName, character);
      }

      const amount = Number(event.amount ?? event.total ?? event.roll?.total ?? 0);
      if (event.effect_context === "damage" && damageTaken) character.stats.damageTaken += amount;
      else if (event.effect_context === "damage") character.stats.damage += amount;
      if (event.effect_context === "healing") character.stats.healing += amount;
      if (event.roll_context === "attack") character.stats.attacks.total++;
      if (saveForced) character.stats.saves.forced++;
      if (saveMade) {
        character.stats.defense.savesMade++;
        character.stats.defense.savesTotal++;
      }

      let roundEntry = rounds.get(round);
      if (!roundEntry) {
        roundEntry = new Map();
        rounds.set(round, roundEntry);
      }
      let player = roundEntry.get(characterName);
      if (!player) {
        player = {
          name: characterName, damage: 0, healing: 0, cc: 0, damageTaken: 0,
          actions: {}, bonusActions: {}, spellSlots: {}, attacks: { hit: 0, total: 0 },
          saves: { forced: 0, succeeded: 0 }, defense: {}, reactions: {},
          nat1: 0, nat20: 0, conditions: [],
        };
        roundEntry.set(characterName, player);
      }
      if (event.effect_context === "damage" && damageTaken) player.damageTaken += amount;
      else if (event.effect_context === "damage") player.damage += amount;
      if (event.effect_context === "healing") player.healing += amount;
      if (event.roll_context === "attack") player.attacks.total++;
      if (saveForced) player.saves.forced++;
      if (saveMade) {
        player.defense.savesMade++;
        player.defense.savesTotal++;
      }
      character.rounds[round - 1] ??= {
        round, damage: 0, healing: 0, cc: 0, damageTaken: 0,
        actions: {}, bonusActions: {}, spellSlots: {}, attacks: { hit: 0, total: 0 },
        saves: { forced: 0, succeeded: 0 }, defense: {}, reactions: {},
        nat1: 0, nat20: 0, conditions: [],
      };
      if (event.effect_context === "damage" && damageTaken) character.rounds[round - 1].damageTaken += amount;
      else if (event.effect_context === "damage") character.rounds[round - 1].damage += amount;
      if (event.effect_context === "healing") character.rounds[round - 1].healing += amount;
      if (event.roll_context === "attack") character.rounds[round - 1].attacks.total++;
      if (saveForced) character.rounds[round - 1].saves.forced++;
      if (saveMade) {
        character.rounds[round - 1].defense.savesMade++;
        character.rounds[round - 1].defense.savesTotal++;
      }
    }

    const roundCount = Math.max(0, ...rounds.keys());
    const roundSummaries = Array.from({ length: roundCount }, (_, index) => {
      const round = index + 1;
      const players = rounds.get(round) || new Map();
      const playerList = [...players.values()];
      const damage = playerList.reduce((sum, player) => sum + player.damage, 0);
      const healing = playerList.reduce((sum, player) => sum + player.healing, 0);
      return {
        round,
        totals: { damage, healing, cc: 0, averageDamage: playerList.length ? damage / playerList.length : 0 },
        players: playerList,
      };
    });
    const partyTotals = [...characterMap.values()].reduce((totals, character) => ({
      damage: totals.damage + character.stats.damage,
      healing: totals.healing + character.stats.healing,
      cc: 0,
    }), { damage: 0, healing: 0, cc: 0 });
    const characters = [...characterMap.values()].map(character => ({
      ...character,
      rounds: Array.from({ length: roundCount }, (_, index) => character.rounds[index] || {
        round: index + 1, damage: 0, healing: 0, cc: 0, damageTaken: 0,
        actions: {}, bonusActions: {}, spellSlots: {}, attacks: { hit: 0, total: 0 },
        saves: { forced: 0, succeeded: 0 }, defense: {}, reactions: {},
        nat1: 0, nat20: 0, conditions: [],
      }),
    }));
    const timestamp = new Date().toISOString();
    const campaignSlug = slug(campaign) || "unknown-campaign";
    const battleSlug = slug(battle) || "untitled-battle";
    const report = {
      campaign, campaignSlug, battle, battleSlug, name: battle, displayName: battle, timestamp, date: timestamp,
      partyLevel: null,
      players: [...characterMap.keys()].map(name => ({ name })),
      roundCount,
      images,
      characters,
      roundSummaries,
      roundsDetailed: characters.map(character => ({ name: character.name, rounds: character.rounds })),
      partyTotals: {
        ...partyTotals,
        damageTaken: [...characterMap.values()].reduce((sum, character) => sum + character.stats.damageTaken, 0),
      },
      chroniclesLog: { events, trackedEventCount: included.length },
      archive: {
        id: `${campaign}_${battle}`.replace(/\s+/g, "_"),
        title: battle,
        campaign,
        date: timestamp,
        summary: { roundCount: roundSummaries.length, partyDamage: partyTotals.damage, partyHealing: partyTotals.healing },
        thumbnail: images.end || images.start || null,
      },
    };
    return report;
  }

  function create({ captureMap }) {
    const get = id => document.getElementById(id);
    const panel = get("chronicles-panel");
    const status = get("chronicles-status");
    const entries = get("chronicles-entries");
    const empty = get("chronicles-empty");
    const metaForm = get("chronicles-meta-form");
    const campaignInput = get("chronicles-campaign");
    const battleInput = get("chronicles-battle");
    const accessSection = get("chronicles-access");
    const memberList = get("chronicles-member-list");
    const accessButton = get("chronicles-save-access");
    const uploadDialog = get("chronicles-upload-dialog");
    const uploadForm = get("chronicles-upload-form");
    const uploadCampaign = get("chronicles-upload-campaign");
    const uploadBattle = get("chronicles-upload-battle");
    const uploadStatus = get("chronicles-upload-status");
    const uploadButton = get("chronicles-upload-button");
    const downloadButton = get("chronicles-download-button");
    const trackingToggle = get("turn-chronicles-tracking");
    let room;
    let snapshot;
    let poll;
    let readingRoom;
    let readRequest = 0;
    let writing = false;
    let members = [];
    let accessUsers = new Set();
    let entriesKey;
    let lastError = "";

    function showError(error) {
      lastError = error?.message || "Chronicles could not be updated.";
      status.textContent = lastError;
    }

    function makeOption(select, value, label) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      select.append(option);
    }

    function addSelect(parent, label, value, choices) {
      const wrapper = document.createElement("label");
      wrapper.textContent = label;
      const select = document.createElement("select");
      makeOption(select, "", "Unclassified");
      for (const choice of choices) makeOption(select, choice, choice[0].toUpperCase() + choice.slice(1));
      select.value = choices.includes(value) ? value : "";
      wrapper.append(select);
      parent.append(wrapper);
      return select;
    }

    function renderEntries() {
      const events = snapshot?.visible === false ? [] : snapshot?.events || [];
      empty.hidden = snapshot?.visible === false || Boolean(events.length);
      const key = JSON.stringify(events);
      if (key === entriesKey) return;
      entriesKey = key;
      entries.replaceChildren();
      for (const event of events) {
        const item = document.createElement("li");
        const disclosure = document.createElement("details");
        disclosure.className = "vtt-chronicles-entry";
        const summary = document.createElement("summary");

        const heading = document.createElement("strong");
        heading.textContent = `${event.character || event.actor_name || "Unassigned"} · Round ${event.round}`;
        const details = document.createElement("span");
        const formula = event.formula ? ` · ${event.formula}` : "";
        details.textContent = `${event.label || "Roll"}: ${event.total ?? event.roll?.total ?? "?"}${formula}`;
        summary.append(heading, details);
        disclosure.append(summary);

        const edit = document.createElement("div");
        edit.className = "vtt-chronicles-edit";
        const roundLabel = document.createElement("label");
        roundLabel.textContent = "Round";
        const roundInput = document.createElement("input");
        roundInput.type = "number";
        roundInput.min = "1";
        roundInput.max = "10000";
        roundInput.step = "1";
        roundInput.value = String(event.round || 1);
        roundLabel.append(roundInput);

        const characterLabel = document.createElement("label");
        characterLabel.textContent = "Character";
        const characterInput = document.createElement("input");
        characterInput.type = "text";
        characterInput.maxLength = 100;
        characterInput.value = event.character || "";
        characterLabel.append(characterInput);
        edit.append(roundLabel, characterLabel);
        const rollContextSelect = addSelect(edit, "Roll context", event.roll_context, rollCategories);
        const effectContextSelect = addSelect(edit, "Damage/healing context", event.effect_context, effectCategories);

        const amountLabel = document.createElement("label");
        const amountCaption = document.createElement("span");
        const amountInput = document.createElement("input");
        amountInput.type = "number";
        amountInput.min = "0";
        amountInput.max = "1000000000";
        amountInput.step = "0.01";
        amountInput.value = event.amount == null ? "" : String(event.amount);
        amountLabel.append(amountCaption, amountInput);
        edit.append(amountLabel);
        const updateAmountField = () => {
          const context = effectContextSelect.value;
          amountCaption.textContent = context === "damage" ? "Damage amount"
            : context === "healing" ? "Healing amount" : "Damage/healing amount";
          amountInput.disabled = context !== "damage" && context !== "healing";
          if (!amountInput.value && amountInput.disabled === false) {
            const total = event.total ?? event.roll?.total;
            if (Number.isFinite(Number(total))) amountInput.value = String(total);
          }
        };
        effectContextSelect.addEventListener("change", updateAmountField);
        updateAmountField();

        const save = document.createElement("button");
        save.className = "tile";
        save.type = "button";
        save.textContent = "Save context";
        save.disabled = writing;
        save.addEventListener("click", () => {
          const round = Number(roundInput.value);
          if (!Number.isInteger(round) || round < 1 || round > 10000) {
            status.textContent = "Round must be a whole number from 1 to 10,000.";
            roundInput.focus();
            return;
          }
          const character = characterInput.value.trim();
          if (character.length > 100) {
            status.textContent = "Character names must be 100 characters or fewer.";
            characterInput.focus();
            return;
          }
          const amount = amountInput.value === "" ? null : Number(amountInput.value);
          if (amount != null && !Number.isFinite(amount)) {
            status.textContent = "Damage or healing must be a finite number.";
            amountInput.focus();
            return;
          }
          saveEntry(event.id, {
            round,
            character: character || null,
            rollContext: rollContextSelect.value || null,
            effectContext: effectContextSelect.value || null,
            amount,
          });
        });
        edit.append(save);
        disclosure.append(edit);
        item.append(disclosure);
        entries.append(item);
      }
    }

    function render() {
      if (!snapshot) return;
      const visible = snapshot.visible !== false;
      if (document.activeElement !== campaignInput) campaignInput.value = snapshot.campaign || "";
      if (document.activeElement !== battleInput) battleInput.value = snapshot.battle || "";
      trackingToggle.checked = snapshot.tracking === true;
      trackingToggle.disabled = !room?.isOwner || writing;
      metaForm.hidden = !visible || !room?.isOwner;
      for (const input of metaForm.querySelectorAll("input, button")) input.disabled = writing;
      accessSection.hidden = !visible || !room?.isOwner;
      if (!visible) {
        status.textContent = "The DM has not granted you access to the Chronicles log.";
      } else if (!lastError) {
        status.textContent = snapshot.tracking ? "Tracking rolls and saves." : "Tracking is off.";
      }
      renderEntries();
    }

    async function refresh(force = false) {
      if (!room || (!force && readingRoom === room) || document.hidden) return;
      const activeRoom = room;
      const request = ++readRequest;
      readingRoom = activeRoom;
      window.clearTimeout(poll);
      try {
        const next = await activeRoom.chronicles.read();
        if (room !== activeRoom || request !== readRequest) return;
        snapshot = next;
        accessUsers = new Set(snapshot.accessUserIds || []);
        lastError = "";
        render();
      } catch (error) {
        if (room !== activeRoom || request !== readRequest) return;
        snapshot = null;
        renderEntries();
        showError(error);
      } finally {
        if (request === readRequest) {
          readingRoom = undefined;
          if (room === activeRoom && !document.hidden) poll = window.setTimeout(refresh, 5000);
        }
      }
    }

    async function saveEntry(id, patch) {
      if (!room || writing) return;
      writing = true;
      try {
        snapshot = await room.chronicles.change("edit", { id, ...patch });
        lastError = "";
      } catch (error) {
        showError(error);
      } finally {
        writing = false;
        render();
      }
    }

    async function setTracking(enabled) {
      if (!room?.isOwner || writing) return;
      writing = true;
      status.textContent = "";
      try {
        let startImage = null;
        if (enabled) {
          const file = await captureMap();
          if (file) startImage = await room.upload(file);
        }
        snapshot = await room.chronicles.change("tracking", {
          enabled,
          campaign: campaignInput.value.trim(),
          battle: battleInput.value.trim(),
          startImage,
        });
        lastError = "";
      } catch (error) {
        showError(error);
        trackingToggle.checked = snapshot?.tracking === true;
      } finally {
        writing = false;
        render();
      }
    }

    async function capturePath() {
      if (!snapshot?.tracking) return null;
      const file = await captureMap();
      return file ? room.upload(file) : null;
    }

    async function prepareCombatStart() {
      if (!room?.isOwner) return {};
      const campaign = campaignInput.value.trim();
      const battle = battleInput.value.trim();
      if (campaign && battle && campaign.length <= 100 && battle.length <= 100) {
        snapshot = await room.chronicles.change("metadata", {
          campaign,
          battle,
        });
      }
      const file = await captureMap();
      const path = file ? await room.upload(file) : null;
      return {
        chroniclesStartImage: path,
        chroniclesCampaign: campaign,
        chroniclesBattle: battle,
      };
    }

    async function prepareCombatEnd() {
      await refresh(true);
      if (!snapshot) return { chroniclesEndImage: null };
      const file = snapshot.events?.length ? await captureMap() : null;
      const path = file ? await room.upload(file) : null;
      return { chroniclesEndImage: path };
    }

    async function afterCombatEnd() {
      await refresh(true);
      if (!snapshot?.events?.length || !room?.isOwner) return;
      uploadCampaign.value = snapshot.campaign || "";
      uploadBattle.value = snapshot.battle || "";
      uploadStatus.textContent = "";
      if (!uploadDialog.open) uploadDialog.showModal();
    }

    async function imageData(path) {
      if (!path) return null;
      const objectUrl = await room.chronicles.asset(path);
      try {
        const blob = await fetch(objectUrl).then(response => {
          if (!response.ok) throw new Error("Could not read the Chronicles battle image.");
          return response.blob();
        });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
        }
        return `data:${blob.type};base64,${btoa(binary)}`;
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    }

    async function makeReport() {
      const current = await room.chronicles.read();
      if (!current.visible) throw new Error("The Chronicles log is no longer available to this room member.");
      if (!uploadCampaign.value.trim() || !uploadBattle.value.trim()) {
        throw new Error("Enter a campaign and battle name before downloading or uploading.");
      }
      const images = {
        start: await imageData(current.startImage),
        end: await imageData(current.endImage),
      };
      return buildReport(current, uploadCampaign.value.trim(), uploadBattle.value.trim(), images);
    }

    async function downloadReport() {
      try {
        const report = await makeReport();
        const file = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${slug(report.campaign)}_${slug(report.battle)}.json`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        uploadStatus.textContent = "Battle JSON downloaded.";
      } catch (error) {
        uploadStatus.textContent = error.message || "Could not prepare the battle JSON.";
      }
    }

    async function uploadReport(event) {
      event.preventDefault();
      if (!room?.isOwner || writing || !uploadForm.reportValidity()) return;
      writing = true;
      uploadButton.disabled = downloadButton.disabled = true;
      uploadStatus.textContent = "Preparing and uploading battle JSON…";
      try {
        const report = await makeReport();
        const response = await fetch("/.netlify/functions/uploadBattle", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(report),
        });
        const result = await response.json();
        if (!response.ok || result.success !== true) {
          throw new Error(result.error || `The Chronicles upload failed (HTTP ${response.status}).`);
        }
        uploadStatus.textContent = "Battle uploaded to Chronicles.";
      } catch (error) {
        uploadStatus.textContent = error.message || "Could not upload this battle.";
      } finally {
        writing = false;
        uploadButton.disabled = downloadButton.disabled = false;
      }
    }

    async function loadAccess() {
      if (!room?.isOwner) return;
      try {
        members = await room.chronicles.roster();
        memberList.replaceChildren();
        for (const member of members) {
          if (member.id === room.userId) continue;
          const label = document.createElement("label");
          const input = document.createElement("input");
          input.type = "checkbox";
          input.value = member.id;
          input.checked = accessUsers.has(member.id);
          label.append(input, document.createTextNode(member.name));
          memberList.append(label);
        }
      } catch (error) {
        showError(error);
      }
    }

    metaForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (!metaForm.reportValidity() || !room?.isOwner || writing) return;
      writing = true;
      try {
        snapshot = await room.chronicles.change("metadata", {
          campaign: campaignInput.value.trim(),
          battle: battleInput.value.trim(),
        });
        lastError = "";
      } catch (error) {
        showError(error);
      } finally {
        writing = false;
        render();
      }
    });
    trackingToggle.addEventListener("change", () => setTracking(trackingToggle.checked));
    accessSection.addEventListener("toggle", () => {
      if (accessSection.open) loadAccess();
    });
    accessButton.addEventListener("click", async () => {
      if (!room?.isOwner || writing) return;
      writing = true;
      accessButton.disabled = true;
      try {
        const userIds = [...memberList.querySelectorAll("input:checked")].map(input => input.value);
        snapshot = await room.chronicles.change("access", { userIds });
        accessUsers = new Set(snapshot.accessUserIds || []);
        lastError = "";
      } catch (error) {
        showError(error);
      } finally {
        writing = false;
        accessButton.disabled = false;
        render();
        if (accessSection.open) loadAccess();
      }
    });
    uploadForm.addEventListener("submit", uploadReport);
    downloadButton.addEventListener("click", downloadReport);
    get("chronicles-upload-close").addEventListener("click", () => uploadDialog.close());
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);

    return {
      open(activeRoom) {
        readRequest++;
        room = activeRoom;
        snapshot = null;
        lastError = "";
        panel.hidden = false;
        void refresh();
      },
      close() {
        readRequest++;
        window.clearTimeout(poll);
        room = snapshot = readingRoom = undefined;
        panel.open = false;
        panel.hidden = true;
        if (uploadDialog.open) uploadDialog.close();
        entries.replaceChildren();
        entriesKey = undefined;
        status.textContent = "";
        trackingToggle.checked = false;
      },
      isTracking() { return snapshot?.tracking === true; },
      setTracking,
      prepareCombatStart,
      prepareCombatEnd,
      afterCombatEnd,
      refresh,
    };
  }

  window.VttChronicles = { create, buildReport };
})();
