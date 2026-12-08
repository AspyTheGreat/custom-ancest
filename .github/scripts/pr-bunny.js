// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const { execSync } = require('child_process');

// In GitHub Actions, GITHUB_REPOSITORY is set automatically (e.g. "owner/repo").
// Replace 'OWNER/REPO' below if you also run this locally without that env var.
const REPO = process.env.GITHUB_REPOSITORY || 'OWNER/REPO';
const BRANCH = process.env.PR_BUNNY_BRANCH || 'main';
const ASSETS_BASE_URL = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/.github/assets`;

function getBunnyGif(total) {
  if (total <= 200) return 'happy.gif';
  if (total <= 400) return 'sweating.gif';
  return 'flip.gif';
}

function formatStats(adds, dels, total) {
  const base = `+${adds} / -${dels}`;

  if (total === 0) {
    return `${base} | total changes: 0 _(peaceful)_`;
  }
  if (total <= 100) {
    return `🟢 ${base} | total changes: ${total}`;
  }
  if (total <= 200) {
    return `🟡 ${base} | total changes: **${total}**`;
  }
  if (total <= 400) {
    return `🟠 **${base} | total changes: ${total}** _(PR Bunny is sweating...)_`;
  }
  if (total < 800) {
    return `🔴 **${base} | TOTAL CHANGES: ${total}** — _send help for PR Bunny_`;
  }
  if (total < 1500) {
    return `🔥 **${base} | TOTAL CHANGES: ${total}** — **PR BUNNY IS LOSING IT** 🔥`;
  }
  return `💀🚨 **${base} | TOTAL CHANGES: ${total}** — **PR BUNNY HAS LEFT THE CHAT** 🚨💀`;
}

function generatePrBunny(adds, dels) {
  adds = Math.max(0, Number(adds) || 0);
  dels = Math.max(0, Number(dels) || 0);
  const total = adds + dels;

  const gifFile = getBunnyGif(total);
  const gifUrl = `${ASSETS_BASE_URL}/${gifFile}`;

  return [
    '### PR Bunny',
    `![PR Bunny](${gifUrl})`,
    formatStats(adds, dels, total),
  ].join('\n\n');
}

if (require.main === module) {
  const [argAdds, argDels] = process.argv.slice(2);
  let adds = 0;
  let dels = 0;

  if (argAdds !== undefined || argDels !== undefined) {
    adds = parseInt(argAdds || '0', 10) || 0;
    dels = parseInt(argDels || '0', 10) || 0;
  } else {
    const diff = execSync('git diff --shortstat main...HEAD').toString();
    const addMatch = diff.match(/(\d+) insertion/);
    const delMatch = diff.match(/(\d+) deletion/);
    adds = addMatch ? parseInt(addMatch[1], 10) : 0;
    dels = delMatch ? parseInt(delMatch[1], 10) : 0;
  }

  console.log(generatePrBunny(adds, dels));
}

module.exports = { generatePrBunny, formatStats, getBunnyGif };
