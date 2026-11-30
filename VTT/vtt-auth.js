// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const sync = window.VttSync;
  if (!sync.configured) return;

  const { auth } = sync;
  const discord = window.VttDiscord;
  const opener = document.getElementById("open-account");
  const lobbyDiscord = document.getElementById("lobby-discord");
  const dialog = document.getElementById("vtt-account");
  const identity = document.getElementById("account-identity");
  const avatar = document.getElementById("account-avatar");
  const actions = document.getElementById("account-actions");
  const linkDiscord = document.getElementById("link-discord");
  const signInDiscord = document.getElementById("sign-in-discord");
  const signOut = document.getElementById("sign-out-account");
  const library = document.getElementById("account-library");
  const close = document.getElementById("account-close");
  const feedback = document.getElementById("account-status");
  const nameForm = document.getElementById("display-name-form");
  const nameInput = document.getElementById("display-name");
  const nameSave = document.getElementById("save-display-name");
  const nameStatus = document.getElementById("display-name-status");
  let user;
  let displayedAvatar;
  let busy = false;
  let playerIdentity;
  let nameRequest = false;
  let identityVersion = 0;

  function renderDisplayName() {
    const editable = playerIdentity?.kind === "guest";
    nameForm.hidden = !user;
    nameInput.disabled = !playerIdentity || nameRequest;
    nameInput.readOnly = !editable;
    nameInput.title = editable ? "" : playerIdentity?.name ?? "";
    nameSave.hidden = playerIdentity ? !editable : nameRequest;
    nameSave.textContent = playerIdentity ? "Save" : "Retry";
    nameSave.disabled = nameRequest || (editable && nameInput.value.trim() === playerIdentity.name);
  }

  function render() {
    const saved = Boolean(user && !user.is_anonymous);
    const profile = discord.profile(user);
    opener.textContent = user?.is_anonymous ? "Guest account" : "Account";
    opener.title = playerIdentity?.guestId ?? "";
    actions.hidden = user === undefined;
    signInDiscord.hidden = saved;
    linkDiscord.hidden = !user || Boolean(profile);
    signOut.hidden = library.hidden = !saved;
    if (lobbyDiscord) {
      lobbyDiscord.hidden = user === undefined || Boolean(profile);
      lobbyDiscord.textContent = user ? "Link Discord account" : "Sign in with Discord";
      lobbyDiscord.disabled = busy;
    }
    if (saved && profile) identity.textContent = playerIdentity
      ? "Signed in as " + playerIdentity.name + " · Discord linked"
      : "Signed in with Discord.";
    else if (saved) identity.textContent = "Link Discord to sign in to this account again.";
    else if (user) {
      const guestLabel = playerIdentity ? "Guest ID " + playerIdentity.guestId : "You’re a guest";
      const detail = playerIdentity && playerIdentity.name !== playerIdentity.guestId
        ? playerIdentity.name + " · " + guestLabel
        : guestLabel;
      identity.textContent = detail + ". Link Discord to open your shared rooms and maps on other devices.";
    } else identity.textContent = user === undefined ? "Checking your account…" : "Sign in with Discord to open your shared rooms and maps.";

    const avatarUrl = saved ? profile?.avatar : undefined;
    if (avatarUrl !== displayedAvatar) {
      displayedAvatar = avatarUrl;
      avatar.hidden = !avatarUrl;
      if (avatarUrl) avatar.src = avatarUrl;
      else avatar.removeAttribute("src");
    }

    for (const control of [linkDiscord, signInDiscord, signOut, library, close]) {
      control.disabled = busy;
    }
    renderDisplayName();
  }

  function showUser(next) {
    const oldDiscord = discord.profile(user);
    const nextDiscord = discord.profile(next);
    const changed = user?.id !== next?.id || user?.is_anonymous !== next?.is_anonymous ||
      Boolean(oldDiscord) !== Boolean(nextDiscord) || oldDiscord?.updatedAt !== nextDiscord?.updatedAt;
    user = next;
    if (changed) {
      identityVersion++;
      playerIdentity = undefined;
      nameInput.value = "";
      nameStatus.textContent = "";
      nameRequest = false;
    }
    render();
    if (changed && user) requestName(auth.playerIdentity);
  }

  async function requestName(action, saving = false) {
    if (!user || nameRequest) return;
    const version = identityVersion;
    const owner = user.id;
    nameRequest = true;
    nameStatus.textContent = saving ? "Saving name…" : "Loading name…";
    renderDisplayName();
    try {
      const next = await action(owner);
      if (identityVersion !== version) return;
      if (next?.id !== owner) throw new Error("Sign in again to load your display name.");
      if (saving || next.kind !== "guest" || !playerIdentity || nameInput.value === playerIdentity.name) {
        nameInput.value = next.name;
      }
      playerIdentity = next;
      nameStatus.textContent = saving ? "Name saved." : "";
    } catch (error) {
      if (identityVersion === version) nameStatus.textContent = error.code === "PGRST202"
        ? "Apply the latest VTT/supabase.sql to use display names."
        : error.message || "Could not load or save your display name. Try again.";
    } finally {
      if (identityVersion === version) {
        nameRequest = false;
        render();
      }
    }
  }

  async function perform(action) {
    if (busy) return;
    busy = true;
    feedback.textContent = "Working…";
    render();
    try {
      feedback.textContent = await action();
    } catch (error) {
      feedback.textContent = error?.message || "Could not complete the account request. Try again.";
    } finally {
      busy = false;
      render();
    }
  }

  async function checkSignIn(active) {
    if (!active) return;
    if (!active.is_anonymous) throw new Error("Sign out before signing in to a different account.");
    if (await auth.hasSharedResources(active.id)) {
      throw new Error("This guest account owns shared rooms or media. Link Discord to this account to keep access to them, or use another browser profile to sign in separately.");
    }
    if ((await auth.current())?.id !== active.id) {
      throw new Error("This browser’s account changed. Start again from Account.");
    }
  }

  function openDiscord(action) {
    return perform(async () => {
      const client = await auth.client();
      const active = await auth.current();
      if (action === "link") {
        if (!active) throw new Error("Open a shared room or sign in to an account before linking Discord.");
      } else {
        await checkSignIn(active);
      }
      await discord.start(client, action, active?.id ?? null);
      return "Opening Discord…";
    });
  }

  function showDiscordNotice(result) {
    if (!result) return;
    if (result.ok && lobbyDiscord && !dialog.open) {
      document.getElementById("lobby-status").textContent = result.message;
      return;
    }
    feedback.textContent = result.message;
    if (!dialog.open) dialog.showModal();
  }

  opener.hidden = false;
  opener.addEventListener("click", () => {
    dialog.showModal();
    if (user === undefined) perform(async () => { showUser(await auth.current()); return ""; });
  });
  lobbyDiscord?.addEventListener("click", () => {
    dialog.showModal();
    openDiscord(user ? "link" : "signin");
  });
  linkDiscord.addEventListener("click", () => openDiscord("link"));
  signInDiscord.addEventListener("click", () => openDiscord("signin"));
  avatar.addEventListener("error", () => { avatar.hidden = true; });
  signOut.addEventListener("click", () => perform(async () => {
    const client = await auth.client();
    const result = await client.auth.signOut({ scope: "local" });
    showUser(await auth.current());
    if (user && result.error) throw result.error;
    return "Signed out on this browser.";
  }));
  library.addEventListener("click", () => {
    dialog.close();
    window.VttManagement.showLibrary();
  });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  dialog.addEventListener("close", () => { feedback.textContent = ""; });
  nameInput.addEventListener("input", () => {
    nameStatus.textContent = "";
    renderDisplayName();
  });
  nameForm.addEventListener("submit", event => {
    event.preventDefault();
    if (nameRequest || !user) return;
    if (!playerIdentity) {
      requestName(auth.playerIdentity);
      return;
    }
    if (playerIdentity.kind !== "guest") return;
    const raw = nameInput.value;
    const name = raw.trim();
    if (/[\u0000-\u001f\u007f-\u009f]/u.test(raw) || !name || [...name].length > 24) {
      nameStatus.textContent = "Enter 1 to 24 characters without control characters.";
      return;
    }
    if (name === playerIdentity.name) {
      nameInput.value = name;
      return;
    }
    requestName(owner => auth.saveDisplayName(owner, name), true);
  });

  auth.watch(showUser);
  auth.current().then(() => auth.discordNotice()).then(showDiscordNotice).catch(() => {});
  window.addEventListener("online", () => { if (!playerIdentity) requestName(auth.playerIdentity); });
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    const result = discord.cancelPending();
    auth.current().then(active => {
      showUser(active);
      if (active) requestName(auth.playerIdentity);
      showDiscordNotice(result);
    }).catch(() => {});
  });
  render();
})();
