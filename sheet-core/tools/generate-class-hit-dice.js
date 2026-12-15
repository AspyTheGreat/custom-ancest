// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFile, writeFile } from 'node:fs/promises';
import { extractClassSlotProgression } from '../src/class-progression.js';

const classRoot = new URL('../../compendium/data/class/', import.meta.url);
const outputUrl = new URL('class-hit-dice.json', classRoot);
const classOptionsOutputUrl = new URL('class-options.json', classRoot);

const index = JSON.parse(await readFile(new URL('index.json', classRoot), 'utf8'));
const classFileNames = [...new Set(Object.values(index))];
const classes = [];

for (const fileName of classFileNames) {
  const source = JSON.parse(await readFile(new URL(fileName, classRoot), 'utf8'));
  if (Array.isArray(source.class)) classes.push(...source.class);
}

// Match createFetchProvider's current `_copy` policy. A full compendium build can extend this later.
const providerClasses = classes.some((entity) => !entity._copy)
  ? classes.filter((entity) => !entity._copy)
  : classes;

const hitDice = providerClasses
  .map((entity) => ({
    name: entity.name || '',
    source: entity.source || '',
    faces: Number(entity.hd && entity.hd.faces),
  }))
  .filter((entity) => entity.name
    && Number.isInteger(entity.faces)
    && entity.faces >= 2
    && entity.faces <= 100)
  .sort((a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source));

const classOptions = classes
  .map((entity) => {
    const faces = Number(entity.hd && entity.hd.faces);
    return {
      name: entity.name || '',
      source: entity.source || '',
      faces: Number.isInteger(faces) && faces >= 2 && faces <= 100 ? faces : null,
      casterProgression: entity.casterProgression || null,
      spellcastingAbility: entity.spellcastingAbility || null,
      slotProgression: extractClassSlotProgression(entity),
    };
  })
  .filter((entity) => entity.name)
  .sort((a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source));

await writeFile(outputUrl, `${JSON.stringify(hitDice, null, 2)}\n`);
await writeFile(classOptionsOutputUrl, `${JSON.stringify(classOptions, null, 2)}\n`);
console.log(`Wrote ${hitDice.length} class hit-die entries to ${outputUrl.pathname}`);
console.log(`Wrote ${classOptions.length} class options to ${classOptionsOutputUrl.pathname}`);
