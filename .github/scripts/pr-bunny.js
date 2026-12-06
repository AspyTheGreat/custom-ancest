// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const { execSync } = require('child_process');

const padToCol = (currentStr, targetCol, nextStr) => {
  if (!nextStr) return currentStr;
  const gap = Math.max(1, targetCol - currentStr.length);
  return `${currentStr}${' '.repeat(gap)}${nextStr}`;
};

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

  const barLen = 6;
  let addLen = Math.floor(barLen / 2);
  if (total > 0) {
    if (adds === 0) addLen = 0;
    else if (dels === 0) addLen = barLen;
    else addLen = Math.min(barLen - 1, Math.max(1, Math.round((adds / total) * barLen)));
  }
  const delLen = barLen - addLen;
  const sheet = `|${'#'.repeat(addLen)}${'-'.repeat(delLen)}|`;
  const blankSheet = ' '.repeat(sheet.length);

  const mainH = total === 0 ? 0 : total <= 100 ? 1 : total <= 200 ? 2 : total <= 400 ? 4 : 5;
  const leftH = total <= 400 ? 0 : total <= 600 ? 1 : total <= 800 ? 2 : 3;

  const smallTableTop = '+----+';
  const smallTableLegs = '|    |';

  const lines = [];

  if (total === 0) {
    const bunnyCol = 2;
    const bunnyFace = '( ^.^ )/';
    const tableCol = bunnyCol + bunnyFace.length + 1;

    lines.push(padToCol('', bunnyCol, '(\\(\\'));
    lines.push(padToCol(padToCol('', bunnyCol, bunnyFace), tableCol, smallTableTop));
    lines.push(padToCol(padToCol('', bunnyCol, 'o_(")(")'), tableCol, smallTableLegs));
  } else if (total <= 400) {
    const bunnyCol = 12;
    const bunnyFace = total <= 200 ? '( ^.^ )/' : '( T_T )/~';
    const tableCol = bunnyCol + bunnyFace.length + 1;
    const rows = Math.max(mainH, 3);

    for (let r = rows; r >= 1; r--) {
      const leftPart = `  ${r <= mainH ? sheet : blankSheet}`;
      if (r === 3) {
        lines.push(padToCol(leftPart, bunnyCol, '(\\(\\'));
      } else if (r === 2) {
        lines.push(padToCol(padToCol(leftPart, bunnyCol, bunnyFace), tableCol, smallTableTop));
      } else if (r === 1) {
        lines.push(padToCol(padToCol(leftPart, bunnyCol, 'o_(")(")'), tableCol, smallTableLegs));
      } else {
        lines.push(leftPart);
      }
    }
  } else {
    const flipCol = 21;
    const rows = Math.max(mainH, leftH, 1);
    const flipArt = total >= 800 ? '(╯°□°)╯︵ ┻━┻' : '(╯°□°)╯  ┬─┬';

    for (let r = rows; r >= 1; r--) {
      const leftCell = r <= leftH ? sheet : blankSheet;
      const mainCell = r <= mainH ? sheet : blankSheet;
      const stacksPart = `  ${leftCell} ${mainCell}`;

      if (r === 1) {
        lines.push(padToCol(stacksPart, flipCol, flipArt));
      } else {
        lines.push(stacksPart);
      }
    }
  }

  const floorWidth = Math.max(...lines.map((l) => l.length)) + 2;
  lines.push('='.repeat(floorWidth));

  return [
    '### PR Bunny',
    '```text',
    ...lines,
    '```',
    formatStats(adds, dels, total),
  ].join('\n');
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

module.exports = { generatePrBunny };
