// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const initialUrl = new URL(location.href);
  const callbackFields = ["code", "error", "error_code", "error_description", "access_token", "refresh_token",
    "provider_token", "provider_refresh_token"];
  const urlFields = [...callbackFields, "error_uri", "state", "sb", "sb_flow_id", "expires_in", "expires_at", "token_type"];

  function callbackUrl(url) {
    const clean = new URL(url);
    clean.pathname = clean.pathname.replace(/\/index\.html$/i, "/");
    if (!clean.pathname.endsWith("/")) clean.pathname += "/";
    clean.search = "";
    clean.hash = "";
    return clean;
  }

  const callback = callbackUrl(initialUrl);
  const flowKey = `vtt-discord:${window.VTT_SUPABASE?.url ?? ""}:${callback.pathname}`;
  const hash = new URLSearchParams(initialUrl.hash.slice(1));
  const returning = callbackFields.some(key => initialUrl.searchParams.has(key) || hash.has(key));
  const cancelled = "Discord authorization was cancelled. You can start again from Account.";
  const accountChanged = "This browser’s account changed during Discord authorization. Start again from Account.";

  function stripCallback(url) {
    const clean = new URL(url);
    const fragment = new URLSearchParams(clean.hash.slice(1));
    const cleanFragment = callbackFields.some(key => fragment.has(key));
    for (const key of urlFields) {
      clean.searchParams.delete(key);
      if (cleanFragment) fragment.delete(key);
    }
    if (cleanFragment) clean.hash = fragment.toString();
    return clean;
  }

  function readFlow() {
    try {
      const flow = JSON.parse(window.sessionStorage.getItem(flowKey));
      if (!flow || !["link", "signin"].includes(flow.action) || typeof flow.returnTo !== "string") return null;
      if (typeof flow.owner !== "string" && (flow.owner !== null || flow.action === "link")) return null;
      const route = new URL(flow.returnTo, callback);
      if (callbackUrl(route).href !== callback.href) return null;
      return { ...flow, route: stripCallback(route) };
    } catch {
      return null;
    }
  }

  function forgetFlow() {
    try {
      window.sessionStorage.removeItem(flowKey);
    } catch {
      // Guest room invites can still work without tab storage.
    }
  }

  const pending = returning ? readFlow() : null;
  const roomUrl = returning ? pending?.route ?? stripCallback(initialUrl) : initialUrl;
  // Restore the room and invite before the board script reads the URL. Keep the code in memory only.
  if (returning) history.replaceState(history.state, "", roomUrl.href);

  function value(result) {
    if (result.error) throw result.error;
    return result.data;
  }

  function messageFor(code) {
    if (code === "access_denied") return cancelled;
    if (["identity_already_exists", "email_exists", "user_already_exists"].includes(code)) {
      return "This Discord identity is already linked to a VTT account. Choose a different Discord account, or sign in separately to the account that already uses it.";
    }
    if (code === "manual_linking_disabled") return "Enable Allow manual linking in Supabase to link Discord to this account.";
    if (code === "provider_disabled") return "Enable the Discord provider in Supabase to use Discord sign-in.";
    if (["bad_code_verifier", "flow_state_not_found", "flow_state_expired", "pkce_verifier_not_found"].includes(code)) {
      return "This Discord request expired or was already used. Start again in this tab.";
    }
    return "Discord authorization could not finish. Start again from Account.";
  }

  function cancelPending() {
    if (!readFlow()) return null;
    forgetFlow();
    return { ok: false, message: cancelled };
  }

  async function complete(client, hasSharedResources) {
    if (!returning) return cancelPending();
    const parameter = key => initialUrl.searchParams.get(key) ?? hash.get(key);
    try {
      const error = parameter("error_code") || parameter("error");
      if (error) return { ok: false, message: messageFor(error) };
      const code = parameter("code");
      if (!code || !pending) {
        return { ok: false, message: "Open Account and start the Discord request again in this tab." };
      }
      const { session: original } = value(await client.auth.getSession());
      if ((original?.user.id ?? null) !== pending.owner) {
        return { ok: false, message: accountChanged };
      }
      if (pending.action === "signin" && original?.user.is_anonymous) {
        if (await hasSharedResources(original)) {
          return { ok: false, message: "This guest account now owns shared rooms or media. Link Discord here to keep access, or sign in from another browser profile." };
        }
        const { session: latest } = value(await client.auth.getSession());
        if (latest?.user.id !== pending.owner) return { ok: false, message: accountChanged };
      }

      const options = typeof pending.flowId === "string" ? { flowId: pending.flowId } : undefined;
      const { session } = value(await client.auth.exchangeCodeForSession(code, options));
      const linked = pending.action === "link";
      if (linked && session?.user && session.user.id !== pending.owner) {
        try {
          const { session: restored } = value(await client.auth.setSession({
            access_token: original.access_token, refresh_token: original.refresh_token,
          }));
          if (restored?.user.id !== pending.owner) throw new Error("Could not restore the account.");
        } catch {
          await client.auth.signOut({ scope: "local" });
        }
        return { ok: false, message: "Discord returned a different account. Open Account to retry linking from your original session." };
      }
      if (!session?.user || session.user.is_anonymous) {
        return { ok: false, message: "Discord authorization did not complete. Start again from Account." };
      }
      return { ok: true, message: linked ? "Discord linked to your account. You can now sign in with Discord on other devices." : "Signed in with Discord." };
    } catch (error) {
      return { ok: false, message: messageFor(error?.code) };
    } finally {
      forgetFlow();
    }
  }

  async function start(client, action, owner) {
    if (readFlow()) throw new Error("A Discord request is already open in this tab. Reload to start again.");
    const route = stripCallback(location.href);
    const invite = new URLSearchParams(roomUrl.hash.slice(1)).get("invite");
    if (invite && route.searchParams.get("room") === roomUrl.searchParams.get("room") && !route.hash) {
      route.hash = new URLSearchParams({ invite }).toString();
    }
    const credentials = { provider: "discord", options: { redirectTo: callback.href, skipBrowserRedirect: true } };
    const response = action === "link" ? await client.auth.linkIdentity(credentials) : await client.auth.signInWithOAuth(credentials);
    if (response.error) throw new Error(messageFor(response.error.code));
    const { session } = value(await client.auth.getSession());
    if ((session?.user.id ?? null) !== owner) throw new Error("Your account changed. Start again from Account.");
    if (!response.data?.url) throw new Error("Discord authorization could not start. Try again from Account.");
    try {
      window.sessionStorage.setItem(flowKey, JSON.stringify({ action, owner, returnTo: route.href, flowId: response.data.flowId }));
    } catch {
      throw new Error("Allow this browser tab to store the Discord request, then try again.");
    }
    try {
      location.assign(response.data.url);
    } catch (error) {
      forgetFlow();
      throw error;
    }
  }

  function profile(user) {
    const identity = user?.identities?.find(entry => entry.provider === "discord");
    if (!identity) return null;
    const { global_name, full_name, name, picture, avatar_url } = identity.identity_data ?? {};
    const displayName = [global_name, full_name, name].find(value => typeof value === "string" && value.trim());
    // Supabase supplies Discord's avatar CDN URLs. Keep provider data out of permission checks.
    const avatar = [picture, avatar_url].find(value => typeof value === "string" && value.startsWith("https://cdn.discordapp.com/"));
    return { name: displayName ?? "Discord account", avatar };
  }

  window.VttDiscord = { complete, start, cancelPending, profile };
})();
