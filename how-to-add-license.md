<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Add license using reuse < https://reuse.software/ >
reuse annotate \
  --copyright="Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>" \
  --license="AGPL-3.0-or-later" \
  --recursive \
  --fallback-dot-license \
  --skip-existing \
  <filenames>

# Check license compliance
reuse lint
