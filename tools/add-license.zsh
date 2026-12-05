# SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
#
# SPDX-License-Identifier: AGPL-3.0-or-later

nat1-agpl3() {
  if [[ $# -eq 0 ]]; then
    echo "Usage: nat1-license <file1> [file2 ...]"
    return 1
  fi

  reuse annotate \
    --copyright="Contributors to nat1 (see AUTHORS) <https://github.com>" \
    --license="AGPL-3.0-or-later" \
    --skip-existing \
    "$@"
}

nat1-cc0() {
  if [[ $# -eq 0 ]]; then
    echo "Usage: nat1-cc0 <file1> [file2 ...]"
    return 1
  fi

  reuse annotate \
    --copyright="NONE" \
    --license="CC0-1.0" \
    --fallback-dot-license \
    "$@"
}


