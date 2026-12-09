<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Add license using reuse < https://reuse.software/ >
reuse annotate \
  --copyright="Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>" \
  --license="AGPL-3.0-or-later" \
  --skip-existing \
  <filenames>

# Check license compliance
reuse lint

# Easy script

You can use the script provided in tools/add-license.zsh for a easier
way to add license.

TODO: add commit hook 
