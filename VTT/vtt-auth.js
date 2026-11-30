(() => {
  "use strict";

  const sync = window.VttSync;
  if (!sync.configured) return;

  const { auth } = sync;
  const discord = window.VttDiscord;
  const opener = document.getElementById("open-account");
  const dialog = document.getElementById("vtt-account");
  const identity = document.getElementById("account-identity");
  const avatar = document.getElementById("account-avatar");
  const actions = document.getElementById("account-actions");
  const save = document.getElementById("save-account");
  const signIn = document.getElementById("sign-in-account");
  const linkDiscord = document.getElementById("link-discord");
  const signInDiscord = document.getElementById("sign-in-discord");
  const signOut = document.getElementById("sign-out-account");
  const library = document.getElementById("account-library");
  const form = document.getElementById("account-form");
  const emailField = document.getElementById("account-email");
  const codeField = document.getElementById("account-code-field");
  const codeInput = document.getElementById("account-code");
  const back = document.getElementById("account-back");
  const resend = document.getElementById("account-resend");
  const submit = document.getElementById("account-submit");
  const close = document.getElementById("account-close");
  const feedback = document.getElementById("account-status");
  const resendDelay = 60000;
  let user;
  let mode;
  let challenge;
  let resendTimer;
  let displayedAvatar;
  let busy = false;

  function value(result) {
    if (result.error) throw result.error;
    return result.data;
  }

  function render() {
    const saved = Boolean(user && !user.is_anonymous);
    const profile = discord.profile(user);
    opener.textContent = user?.is_anonymous ? "Guest account" : "Account";
    actions.hidden = user === undefined || Boolean(mode);
    save.hidden = signIn.hidden = signInDiscord.hidden = saved;
    linkDiscord.hidden = !user || Boolean(profile);
    save.textContent = user ? "Save with email" : "Create with email";
    signOut.hidden = library.hidden = !saved;
    if (mode) identity.textContent = mode === "save" ? "Save your account with an email address." : "Sign in with your saved account’s email address.";
    else if (saved && profile) identity.textContent = `Signed in as ${profile.name} · Discord linked`;
    else if (saved) identity.textContent = user.email ? `Signed in as ${user.email}.` : "Signed in to your saved account.";
    else if (user) identity.textContent = "You’re a guest. Link Discord or save with email to open your shared rooms and maps on other devices.";
    else identity.textContent = user === undefined ? "Checking your account…" : "Sign in to open your shared rooms and maps.";

    const avatarUrl = saved && !mode ? profile?.avatar : undefined;
    if (avatarUrl !== displayedAvatar) {
      displayedAvatar = avatarUrl;
      avatar.hidden = !avatarUrl;
      if (avatarUrl) avatar.src = avatarUrl;
      else avatar.removeAttribute("src");
    }

    form.hidden = !mode;
    emailField.readOnly = Boolean(challenge);
    codeField.hidden = resend.hidden = !challenge;
    codeInput.disabled = !challenge || busy;
    resend.disabled = busy || !challenge || Date.now() < challenge.resendAt;
    submit.textContent = challenge ? (mode === "save" ? "Save account" : "Sign in") : "Send code";
    for (const control of [save, signIn, linkDiscord, signInDiscord, signOut, library, emailField, back, submit, close]) {
      control.disabled = busy;
    }
  }

  function resetForm() {
    window.clearTimeout(resendTimer);
    mode = challenge = undefined;
    emailField.value = "";
    codeInput.value = "";
  }

  function showUser(next) {
    const changed = user?.id !== next?.id || user?.is_anonymous !== next?.is_anonymous;
    user = next;
    const expectedGuest = mode === "save" && next?.is_anonymous && challenge?.owner === next.id;
    if (mode && changed && !busy && !expectedGuest) {
      resetForm();
      feedback.textContent = "The account in this browser changed. Start again with the current account.";
    }
    render();
  }

  function messageFor(error) {
    if (["email_exists", "user_already_exists", "identity_already_exists"].includes(error?.code)) {
      return "That email belongs to another account. Use a different email to save this account.";
    }
    if (error?.code === "otp_expired") return "That code is invalid or expired. Check it or request a new one.";
    if (error?.status === 429) return "Too many code requests. Wait a minute and try again.";
    return error?.message || "Could not complete the account request. Try again.";
  }

  async function perform(action) {
    if (busy) return;
    busy = true;
    feedback.textContent = "Working…";
    render();
    try {
      feedback.textContent = await action();
    } catch (error) {
      feedback.textContent = messageFor(error);
    } finally {
      busy = false;
      render();
      if (mode) (challenge ? codeInput : emailField).focus();
    }
  }

  function begin(next) {
    resetForm();
    mode = next;
    feedback.textContent = "";
    render();
    emailField.focus();
  }

  async function checkAccount(expectedId) {
    const active = await auth.current();
    if ((active?.id ?? null) !== expectedId) {
      resetForm();
      throw new Error("The account in this browser changed. Start again with the current account.");
    }
    return active;
  }

  async function checkSignIn(active, preserve = "Save it here first") {
    if (!active) return;
    if (!active.is_anonymous) throw new Error("Sign out before signing in to a different account.");
    if (await auth.hasSharedResources(active.id)) {
      resetForm();
      throw new Error(`This guest account owns shared rooms or media. ${preserve}, or use another browser profile to sign in separately.`);
    }
    await checkAccount(active.id);
  }

  async function sendCode() {
    const client = await auth.client();
    const email = challenge?.email ?? emailField.value.trim();
    let active = challenge ? await checkAccount(challenge.owner) : await auth.current();
    if (mode === "save") {
      active ??= await auth.guest();
      if (!active.is_anonymous) throw new Error("This is already a saved account.");
      if (challenge) value(await client.auth.resend({ type: "email_change", email }));
      else {
        const { user: updated } = value(await client.auth.updateUser({ email }));
        if (updated.id !== active.id) throw new Error("The account in this browser changed. Start again with the current account.");
      }
    } else {
      await checkSignIn(active);
      const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
      if (error && !["otp_disabled", "user_not_found"].includes(error.code)) throw error;
    }
    await checkAccount(active?.id ?? null);
    challenge = { email, owner: active?.id ?? null, resendAt: Date.now() + resendDelay };
    emailField.value = email;
    codeInput.value = "";
    window.clearTimeout(resendTimer);
    resendTimer = window.setTimeout(render, resendDelay);
    return mode === "save" ? "Enter the code sent to your email." : "If a saved account uses that email, a code will arrive.";
  }

  async function verifyCode() {
    const client = await auth.client();
    const { email, owner } = challenge;
    const token = codeInput.value.trim();
    if (!/^[0-9]{6}$/.test(token)) return "Enter the six-digit code from your email.";
    const active = await checkAccount(owner);
    const saving = mode === "save";
    if (!saving) await checkSignIn(active);
    const { session } = value(await client.auth.verifyOtp({ email, token, type: saving ? "email_change" : "email" }));
    if (!session?.user || session.user.is_anonymous || (saving && session.user.id !== owner)) {
      throw new Error("Could not confirm the saved account. Check your email and try again.");
    }
    resetForm();
    showUser(session.user);
    return saving ? "Account saved. You can now sign in on another device." : "Signed in. Open My rooms and maps to see your library.";
  }

  function openDiscord(action) {
    return perform(async () => {
      const client = await auth.client();
      const active = await auth.current();
      if (action === "link") {
        if (!active) throw new Error("Open a shared room or sign in to an account before linking Discord.");
      } else {
        await checkSignIn(active, "Link Discord to this account to keep access to them");
      }
      await discord.start(client, action, active?.id ?? null);
      return "Opening Discord…";
    });
  }

  function showDiscordNotice(result) {
    if (!result) return;
    feedback.textContent = result.message;
    if (!dialog.open) dialog.showModal();
  }

  opener.hidden = false;
  opener.addEventListener("click", () => {
    dialog.showModal();
    if (user === undefined) perform(async () => { showUser(await auth.current()); return ""; });
  });
  save.addEventListener("click", () => begin("save"));
  signIn.addEventListener("click", () => begin("signIn"));
  linkDiscord.addEventListener("click", () => openDiscord("link"));
  signInDiscord.addEventListener("click", () => openDiscord("signin"));
  avatar.addEventListener("error", () => { avatar.hidden = true; });
  signOut.addEventListener("click", () => perform(async () => {
    const client = await auth.client();
    const result = await client.auth.signOut({ scope: "local" });
    showUser(await auth.current());
    if (user) value(result);
    return "Signed out on this browser.";
  }));
  library.addEventListener("click", () => {
    dialog.close();
    window.VttManagement.showLibrary();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (mode) perform(challenge ? verifyCode : sendCode);
  });
  resend.addEventListener("click", () => {
    if (challenge && Date.now() >= challenge.resendAt) perform(sendCode);
  });
  back.addEventListener("click", () => {
    resetForm();
    feedback.textContent = "";
    render();
    (user && !user.is_anonymous ? library : save).focus();
  });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    resetForm();
    feedback.textContent = "";
    render();
  });

  auth.watch(showUser);
  auth.current().then(() => auth.discordNotice()).then(showDiscordNotice).catch(() => {});
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    const result = discord.cancelPending();
    auth.current().then(() => showDiscordNotice(result)).catch(() => {});
  });
  render();
})();
