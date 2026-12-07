<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

to update submodules and pull in latest changes from remote

`git submodule update --remote <submodule-name>`

to see diff of what changed after update (If your changes are staged add
--staged)

`git diff --submodule=diff -- <path-to-submodule>`

to see just the commit messages after update

`git diff --submodule=log -- <path-to-submodule>`

