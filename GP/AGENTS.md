<!--
SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# GP scope

GP is an experimental fork called **GP**. It is not the main VTT.

- Work in `GP/` only when the request explicitly names GP or `GP/`.
- Requests targeting `VTT/`, Virtual Tabletop, the main VTT, or custom-ancest's VTT without explicitly naming GP apply to `../VTT`, not this directory.
- Keep GP changes separate. Do not rename `VTT/`, change main VTT files, share VTT storage keys, or merge GP into VTT unless explicitly requested.
- GP uses `GP_SUPABASE`, `GpSync`, `GpDiscord`, `GpManagement`, `GpMapLibrary`, `GpChat`, `GpDiceEffects`, `gp-*`, `gp_*`, and `gp-media`; the main VTT uses `VTT_SUPABASE`, `Vtt*`, `vtt-*`, `vtt_*`, and `vtt-media`.
- GP has its own `supabase.sql`, creating `gp_*` tables/functions and `gp-media`; run it in a separate GP Supabase project or a project where those GP names are not already used. Its renamed Supabase backend is not automatically applied.
- GP is reached secretly from `../archs_armor_analyses.html`; do not add unrelated public links.
