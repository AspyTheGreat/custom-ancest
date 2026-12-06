// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const { createHash } = require("node:crypto");
const manifest = require("../../character-sheets/manifest.json");
const document = require("../../character-sheets/document.js");

const filePath =
  /^(?:[A-Za-z0-9][A-Za-z0-9 _-]*\/)+[A-Za-z0-9][A-Za-z0-9 _-]*\.json$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const maxRepositoryBytes = 524288;
const hash = (value) =>
  createHash("sha256").update(document.canonical(value)).digest("hex");
const catalog = new Map(
  manifest.campaigns.flatMap((campaign) =>
    campaign.characters.map((character) => [
      `${campaign.id}/${character.id}`,
      {
        campaign: campaign.name,
        path: `character-sheets/${character.path}`,
        valid: filePath.test(character.path),
        public: character.public === true,
      },
    ]),
  ),
);

function failure(status, message) {
  throw Object.assign(new Error(message), { status });
}

function response(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
    body: JSON.stringify(body),
  };
}

function githubConfiguration() {
  const {
    GITHUB_OWNER: owner,
    GITHUB_REPO: repo,
    GITHUB_TOKEN: token,
    GITHUB_BRANCH,
  } = process.env;
  const branch = GITHUB_BRANCH?.trim() || "vttes";
  return { owner, repo, token, branch };
}

function configuration() {
  const {
    SUPABASE_URL,
    SUPABASE_SECRET_KEY,
    SUPABASE_SERVICE_ROLE_KEY,
    VTT_CHARACTER_SYNC_MANAGERS,
  } = process.env;
  const secretKey = SUPABASE_SECRET_KEY?.trim();
  const legacyKey = SUPABASE_SERVICE_ROLE_KEY?.trim();
  const key = secretKey || legacyKey;
  if (!SUPABASE_URL || !key)
    failure(503, "The character sync service needs Supabase configuration.");
  let managers = {};
  try {
    managers = JSON.parse(VTT_CHARACTER_SYNC_MANAGERS ?? "{}");
  } catch {
    /* A malformed setting grants no access. */
  }
  return {
    ...githubConfiguration(),
    supabase: SUPABASE_URL.replace(/\/$/, ""),
    key,
    legacyJwt: !secretKey,
    managers,
  };
}

async function request(url, options, unavailable) {
  try {
    return await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      ...options,
    });
  } catch {
    failure(503, unavailable);
  }
}

async function authenticate(config, bearer) {
  const auth = await request(
    `${config.supabase}/auth/v1/user`,
    {
      headers: { apikey: config.key, Authorization: bearer },
    },
    "Could not verify your Supabase session.",
  );
  if (!auth.ok)
    failure(
      auth.status >= 500 ? 503 : 401,
      "Could not verify your Supabase session. Sign in again and retry.",
    );
  const actor = await auth.json();
  if (!uuid.test(actor?.id))
    failure(401, "A signed-in VTT account is required.");
  return actor.id;
}

async function database(config, context, operation, data = {}) {
  const headers = { apikey: config.key, "Content-Type": "application/json" };
  // The gateway handles opaque secret keys through apikey. Only the legacy key is a bearer JWT.
  if (config.legacyJwt) headers.Authorization = `Bearer ${config.key}`;
  const res = await request(
    `${config.supabase}/rest/v1/rpc/vtt_git_character`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        p_room: context.roomId,
        p_actor: context.actor,
        p_reference: context.reference,
        p_action: operation,
        p_data: data,
      }),
    },
    "Could not reach the character database.",
  );
  const result = await res.json().catch(() => null);
  if (result?.code === "42501")
    failure(403, "You do not have access to this room character.");
  if (!res.ok || !result)
    failure(
      503,
      "The character database operation failed. Check the VTT migration and retry.",
    );
  return result;
}

function githubUrl(config, path) {
  if (!config.owner || !config.repo || !config.token)
    failure(503, "GitHub synchronization is unavailable on this site.");
  return new URL(
    `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${path.split("/").map(encodeURIComponent).join("/")}`,
  );
}

function gitHeaders(config) {
  return {
    Authorization: `Bearer ${config.token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
  };
}

async function readGit(config, entry, reference, previous, needDocument) {
  const url = githubUrl(config, entry.path);
  url.searchParams.set("ref", config.branch);
  const res = await request(
    url,
    { headers: gitHeaders(config), cache: "no-store" },
    "GitHub status could not be verified.",
  );
  if (!res.ok)
    failure(503, "The approved character JSON could not be read from GitHub.");
  const file = await res.json();
  if (
    file.type !== "file" ||
    file.path !== entry.path ||
    !/^[0-9a-f]{40,64}$/.test(file.sha) ||
    !Number.isSafeInteger(file.size) ||
    file.size < 0 ||
    file.size > maxRepositoryBytes
  ) {
    failure(422, "The repository character file is invalid or oversized.");
  }
  if (!needDocument && file.sha === previous?.github_sha)
    return { sha: file.sha, hash: previous.synced_hash };
  if (file.encoding !== "base64" || typeof file.content !== "string")
    failure(422, "GitHub did not return character JSON content.");
  let data;
  try {
    data = JSON.parse(Buffer.from(file.content, "base64").toString("utf8"));
  } catch {
    failure(422, "The repository file contains invalid JSON.");
  }
  if (!document.validDocument(data, reference))
    failure(
      422,
      "The repository file does not contain a supported character document.",
    );
  return { sha: file.sha, hash: hash(data), data };
}

async function readPublicCharacter(event) {
  const query = event.queryStringParameters ?? {};
  const { reference } = query;
  if (
    Object.keys(query).length !== 1 ||
    typeof reference !== "string" ||
    !document.reference.test(reference) ||
    (event.multiValueQueryStringParameters?.reference?.length ?? 1) !== 1
  ) {
    failure(400, "Supply a single catalog character reference.");
  }
  const entry = catalog.get(reference);
  if (!entry?.valid || !entry.public)
    failure(404, "This character is unavailable in the public catalog.");
  const git = await readGit(
    githubConfiguration(),
    entry,
    reference,
    null,
    true,
  );
  return response(200, { character: git.data });
}

async function writeGit(config, entry, row, sha) {
  const record = row.raw_json;
  const pretty = `${JSON.stringify(record, null, 2)}\n`;
  const json =
    Buffer.byteLength(pretty) <= maxRepositoryBytes
      ? pretty
      : `${JSON.stringify(record)}\n`;
  const res = await request(
    githubUrl(config, entry.path),
    {
      method: "PUT",
      headers: gitHeaders(config),
      body: JSON.stringify({
        message: `Update character sheet: ${record.name.replace(/\s+/g, " ").trim()} [skip netlify]`,
        content: Buffer.from(json, "utf8").toString("base64"),
        sha,
        branch: config.branch,
      }),
    },
    "GitHub did not confirm the export. Check the current versions before retrying.",
  );
  if (res.status === 409 || res.status === 422)
    failure(
      409,
      "GitHub rejected the file update. Check the current versions before retrying.",
    );
  if (!res.ok)
    failure(503, "GitHub could not update the approved character file.");
  const result = await res.json();
  if (!/^[0-9a-f]{40,64}$/.test(result.content?.sha))
    failure(
      503,
      "GitHub did not return the new file version. Check synchronization before retrying.",
    );
  return result.content.sha;
}

function summary(record, git, canManage) {
  return {
    record,
    repositoryHash: git.hash,
    repositorySha: git.sha,
    canManage,
    checkedAt: Date.now(),
  };
}

exports.handler = async (event) => {
  try {
    if (event.httpMethod === "GET") return await readPublicCharacter(event);
    if (event.httpMethod !== "POST")
      return response(405, {
        message:
          "Use GET for public sheets or POST for character synchronization.",
      });
    const bearer = event.headers?.authorization ?? event.headers?.Authorization;
    if (typeof bearer !== "string" || !/^Bearer [\w.-]{10,12000}$/.test(bearer))
      failure(401, "Sign in to use character synchronization.");
    if (typeof event.body !== "string" || event.body.length > 4096)
      failure(400, "Invalid synchronization request.");
    let body;
    try {
      body = JSON.parse(event.body);
    } catch {
      failure(400, "Invalid synchronization request.");
    }
    const { action, roomId, reference, confirmation } = body ?? {};
    if (
      !body ||
      Object.keys(body).some(
        (key) =>
          !["action", "roomId", "reference", "confirmation"].includes(key),
      ) ||
      !["seed", "check", "import", "export"].includes(action) ||
      typeof reference !== "string" ||
      !document.reference.test(reference) ||
      typeof roomId !== "string" ||
      !uuid.test(roomId)
    )
      failure(400, "Invalid synchronization request.");
    const entry = catalog.get(reference);
    if (!entry?.valid)
      failure(404, "This character has no approved repository file.");
    const config = configuration();
    const actor = await authenticate(config, bearer);
    const context = { roomId, reference, actor };
    const access = await database(
      config,
      context,
      action === "seed" ? "read-seed" : "read",
    );
    const row = access.record;
    const scope = config.managers?.[actor.toLowerCase()];
    const canManage = Boolean(
      access.owner &&
      Array.isArray(scope) &&
      (
        scope.includes("*") ||
        scope.includes(reference) ||
        scope.includes(`${reference.split("/")[0]}/*`)),
    );
    if (["import", "export"].includes(action) && !canManage)
      failure(
        403,
        "Repository synchronization requires a configured DM account.",
      );
    if (row && row.file_path !== entry.path)
      failure(
        409,
        "The approved character path changed. Ask the site administrator to update its mapping.",
      );
    if (action === "seed") {
      if (row) return response(200, { record: row });
      const git = await readGit(config, entry, reference, null, true);
      const created = await database(config, context, "seed", {
        document: git.data,
        path: entry.path,
        campaign: entry.campaign,
        sha: git.sha,
        hash: git.hash,
      });
      return response(200, { record: created.record });
    }
    if (!row)
      failure(
        409,
        "Initialize the live sheet before checking synchronization.",
      );
    if (!document.validDocument(row.raw_json, reference))
      failure(422, "The database character document is invalid or oversized.");
    const git = await readGit(
      config,
      entry,
      reference,
      row,
      action === "import",
    );
    const state = summary(row, git, canManage);
    if (action === "check") return response(200, state);

    const dbHash = hash(row.raw_json);
    const verified = {
      revision: row.revision,
      syncRevision: row.sync_revision,
      sha: git.sha,
      dbHash,
    };
    const conflict =
      git.hash !== dbHash &&
      (action === "import"
        ? dbHash !== row.synced_hash
        : git.hash !== row.synced_hash);
    if (
      conflict &&
      (!confirmation ||
        document.canonical(confirmation) !== document.canonical(verified))
    ) {
      return response(409, {
        ...state,
        confirmation: verified,
        message:
          action === "import"
            ? "Replace unsynchronized database edits with the verified GitHub JSON?"
            : "Overwrite independent GitHub changes with the verified database version?",
      });
    }
    if (action === "import") {
      const imported = await database(config, context, "import", {
        document: git.data,
        sha: git.sha,
        hash: git.hash,
        revision: row.revision,
        syncRevision: row.sync_revision,
      });
      if (imported.conflict)
        return response(409, {
          ...summary(imported.record, git, canManage),
          message:
            "The live character changed during import. Review and retry.",
        });
      return response(200, summary(imported.record, git, canManage));
    }

    const committed = dbHash !== git.hash;
    const exported = {
      sha: committed ? await writeGit(config, entry, row, git.sha) : git.sha,
      hash: dbHash,
    };
    try {
      const recorded = await database(config, context, "record-export", {
        sha: exported.sha,
        hash: exported.hash,
        syncRevision: row.sync_revision,
      });
      return response(200, {
        ...summary(recorded.record, exported, canManage),
        committed,
        ...(recorded.conflict
          ? {
              warning:
                "The synchronization metadata changed. Check the current versions before continuing.",
            }
          : {}),
      });
    } catch {
      if (!committed)
        failure(
          503,
          "The versions match, but synchronization metadata could not be saved. Retry to reconcile it.",
        );
      return response(200, {
        ...summary(row, exported, canManage),
        committed: true,
        warning:
          "GitHub accepted the export. Synchronization metadata could not be saved. Check the current versions before continuing.",
      });
    }
  } catch (error) {
    return response(error.status ?? 500, {
      message: error.status
        ? error.message
        : "Character synchronization could not be completed.",
    });
  }
};
