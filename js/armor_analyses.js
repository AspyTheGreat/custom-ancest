// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

"use strict";

/* ==========================================================
   Arch's Armor Analyses
   D&D armor planner / designer.

   Flow: pick an Armor type -> pick an Armor-Profile ->
   choose Armor features (limited by modification points).

   No armor features are defined yet; `features` hooks on each
   armor type are ready for features to be added later. Feature
   shape:
     {
       id: "unique-id",
       name: "Feature name",
       description: "What it does.",
       effects: ["Cumulative effect lines"],   // optional
       modificationPointCost: 1,              // points it spends
       cost: 0,                               // GP added
       weight: 0,                             // lbs added
       acBonus: 0,                            // AC added
       common: true,                          // available in all profiles
       profiles: ["profile-id"],              // restrict to profiles; omit for all
       requiresMastery: false,                // only shown with Armor Mastery
     }
   ========================================================== */

const ARMOR_MASTERY_POINTS = 1; // checking Armor Mastery grants 1 extra modification point

const ARMOR_TYPES = [
    {
        id: "robes",
        name: "Robes",
        description: "A simple, unarmored layer that favors freedom of movement over protection.",
        baseAC: 10,
        baseCost: 1,      // GP
        baseWeight: 4,    // lbs
        dexMode: "full",  // Dex mod. is added to AC
        strengthRequirement: null,
        baseFeatures: [
            "No disadvantage on Stealth checks",
            "Base AC of 10",
            "Base Cost of 1GP",
            "Base weight of 4 lbs",
            "Dex mod. is added to AC",
        ],
        profiles: [],     // No profiles
        features: [],     // armor features (added later)
    },
    {
        id: "light-armor",
        name: "Light Armor",
        description: "Light armor balances basic protection with freedom of movement.",
        baseAC: 11,
        baseCost: 5,      // GP
        baseWeight: 8,    // lbs
        dexMode: "full",  // Dex mod. is added to AC
        strengthRequirement: null,
        baseFeatures: [
            "Base AC of 11",
            "Base cost of 5 GP",
            "Base weight of 8 lbs",
            "Dex mod. is added to AC",
        ],
        profiles: [
            {
                id: "clothen",
                name: "Clothen",
                description: "A close-fitting cloth profile that keeps the armor light and flexible.",
                features: ["Disadvantage on Stealth checks"],
                pointsAvailable: 2,
                acBonus: 0,
                cost: 0,   // GP
                weight: 0, // lbs
            },
            {
                id: "leather",
                name: "Leather",
                description: "A flexible leather profile that protects without imposing Stealth disadvantage.",
                features: ["No disadvantage on Stealth checks"],
                pointsAvailable: 1,
                acBonus: 0,
                cost: 0,
                weight: 0,
            },
        ],
        features: [],
    },
    {
        id: "medium-armor",
        name: "Medium Armor",
        description: "Medium armor offers stronger protection while retaining some mobility.",
        baseAC: 12,
        baseCost: 10,     // GP
        baseWeight: 12,   // lbs
        dexMode: "max2",  // Dex mod. is added to AC (max of 2)
        strengthRequirement: null,
        baseFeatures: [
            "Base AC of 12",
            "Base cost of 10",
            "Base weight of 12 lbs",
            "Dex mod. is added to AC (max of 2)",
        ],
        profiles: [
            {
                id: "free-form",
                name: "Free-Form",
                description: "A flexible profile with room to adapt the armor to its wearer.",
                features: [],
                pointsAvailable: 3,
                acBonus: 0,
                cost: 0,
                weight: 0,
            },
            {
                id: "enveloping",
                name: "Enveloping",
                description: "An enclosing profile that adds protection at the cost of quieter movement.",
                features: ["+2 AC", "Disadvantage on Stealth checks"],
                pointsAvailable: 1,
                acBonus: 2,
                cost: 0,
                weight: 0,
            },
            {
                id: "pugnum",
                name: "Pugnum",
                description: "A balanced medium-armor profile, leaving room for additional customization.",
                features: [],
                pointsAvailable: 2,
                acBonus: 0,
                cost: 0,
                weight: 0,
            },
        ],
        features: [],
    },
    {
        id: "heavy-armor",
        name: "Heavy Armor",
        description: "Heavy armor prioritizes sturdy protection over ease of movement.",
        baseAC: 14,
        baseCost: 30,     // GP
        baseWeight: 40,   // lbs
        dexMode: "none",
        strengthRequirement: null, // profiles may set one (e.g. Sheet: 15)
        baseFeatures: [
            "Base AC of 14",
            "Base cost of 30GP",
            "Base weight of 40 lbs",
            "Disadvantage on Stealth checks",
            "10ft malus to speed if strength requirement not met",
        ],
        profiles: [
            {
                id: "linkage",
                name: "Linkage",
                description: "A linked construction that can be tailored with additional armor features.",
                features: [],
                pointsAvailable: 3,
                acBonus: 0,
                cost: 0,
                weight: 0,
            },
            {
                id: "sheet",
                name: "Sheet",
                description: "A reinforced plate profile that increases protection and requires greater strength.",
                features: ["+3 AC", "15 Strength score requirement"],
                pointsAvailable: 1,
                acBonus: 3,
                strengthRequirement: 15,
                cost: 0,
                weight: 0,
            },
            {
                id: "praelium",
                name: "Praelium",
                description: "A heavy-armor profile with room to shape its final configuration.",
                features: [],
                pointsAvailable: 2,
                acBonus: 0,
                cost: 0,
                weight: 0,
            },
        ],
        features: [],
    },
    {
        id: "super-heavy-armor",
        name: "Super-Heavy Armor",
        description: "Super-heavy armor maximizes defense and demands considerable strength from its wearer.",
        baseAC: 16,
        baseCost: 400,    // GP
        baseWeight: 60,   // lbs
        dexMode: "none",
        strengthRequirement: 15,      // Base strength requirement of 15
        requiresHeavyArmorMastery: true, // Requires Heavy Armor Mastery
        baseFeatures: [
            "Base AC of 16",
            "Base strength requirement of 15",
            "Requires Heavy Armor Mastery",
            "Base Cost of 400GP",
            "Base weight of 60 lbs",
            "Disadvantage on Stealth checks",
            "20ft malus to speed if strength requirement not met",
        ],
        profiles: [
            {
                id: "panoply",
                name: "Panoply",
                description: "A layered profile that adds protection while leaving points for further customization.",
                features: ["+1 AC"],
                pointsAvailable: 2,
                acBonus: 1,
                cost: 0,
                weight: 0,
            },
            {
                id: "juggernaut",
                name: "Juggernaut",
                description: "A heavily reinforced profile built for exceptional protection and strength.",
                features: ["+2 AC", "18 strength score requirement"],
                pointsAvailable: 1,
                acBonus: 2,
                strengthRequirement: 18,
                cost: 0,
                weight: 0,
            },
            {
                id: "bellicum",
                name: "Bellicum",
                description: "A super-heavy profile with room to tailor its additional features.",
                features: [],
                pointsAvailable: 2,
                acBonus: 0,
                cost: 0,
                weight: 0,
            },
        ],
        features: [],
    },
];

/* ==========================================================
   Application state
   ========================================================== */

let state = {
    armorType: null,   // armor type id
    profileId: null,   // armor profile id (within the type)
    selectedFeatures: [], // ids of chosen armor features
    armorMastery: false,  // Armor Mastery checkbox
    latestSelection: null,
};

let validationMessage = "";

/* ==========================================================
   Data lookups
   ========================================================== */

function getArmorType(typeId) {
    return ARMOR_TYPES.find((type) => type.id === typeId) ?? null;
}

function currentType(appState) {
    return getArmorType(appState.armorType);
}

function typeSelected(appState) {
    return Boolean(currentType(appState));
}

function currentProfile(appState) {
    const type = currentType(appState);
    if (!type) return null;
    return type.profiles.find((profile) => profile.id === appState.profileId) ?? null;
}

function profileSelected(appState) {
    const type = currentType(appState);
    if (!type) return false;
    if (type.profiles.length === 0) return true; // e.g. Robes: No profiles
    return currentProfile(appState) !== null;
}

function profileFeatures(appState) {
    const profile = currentProfile(appState);
    return profile ? profile.features ?? [] : [];
}

function typeFeatures(appState) {
    const type = currentType(appState);
    return type ? type.baseFeatures ?? [] : [];
}

function getAvailableFeatures(appState) {
    const type = currentType(appState);
    if (!type) return [];
    if (!profileSelected(appState)) return [];

    const profile = currentProfile(appState);
    const hasProfiles = type.profiles.length > 0;

    return (type.features ?? []).filter((feature) => {
        if (feature.requiresMastery && !appState.armorMastery) return false;

        if (feature.common === true) return true;

        const allowedProfiles = feature.profiles; // undefined / "*" / list of profile ids
        if (allowedProfiles === undefined || allowedProfiles === null || allowedProfiles === "*") {
            return true;
        }
        if (Array.isArray(allowedProfiles)) {
            if (allowedProfiles.includes("*")) return true;
            if (!hasProfiles || !profile) return false;
            return allowedProfiles.includes(profile.id);
        }
        return true;
    });
}

function featureById(type, featureId) {
    if (!type) return null;
    return (type.features ?? []).find((feature) => feature.id === featureId) ?? null;
}

function selectedFeatureRecords(appState) {
    const type = currentType(appState);
    if (!type) return [];
    const chosen = appState.selectedFeatures ?? [];
    return (type.features ?? []).filter((feature) => chosen.includes(feature.id));
}

/* ==========================================================
   Modification points
   ========================================================== */

function featurePointCost(feature) {
    return feature?.modificationPointCost ?? 0;
}

function getPointsAvailable(appState) {
    if (!currentType(appState)) return 0;
    const profile = currentProfile(appState);
    const profilePoints = profile?.pointsAvailable ?? 0;
    const masteryPoints = appState.armorMastery ? ARMOR_MASTERY_POINTS : 0;
    return profilePoints + masteryPoints;
}

function getPointsSpent(appState) {
    return selectedFeatureRecords(appState).reduce((sum, feature) => sum + featurePointCost(feature), 0);
}

function getPointsRemaining(appState) {
    return getPointsAvailable(appState) - getPointsSpent(appState);
}

/* ==========================================================
   Cumulative summary: features, AC, cost, weight
   ========================================================== */

function sumBy(items, pick) {
    return items.reduce((sum, item) => sum + (pick(item) ?? 0), 0);
}

function featureEffects(feature) {
    if (Array.isArray(feature.effects)) return feature.effects;
    if (feature.description) return [feature.description];
    return [];
}

function featureCumulativeEntries(feature) {
    const effects = featureEffects(feature);
    if (effects.length > 0) return effects;
    return [feature.name];
}

function formatAC(ac, dexMode) {
    let suffix = "";
    if (dexMode === "full") suffix = " + Dex";
    if (dexMode === "max2") suffix = " + Dex (max +2)";
    return `AC ${ac}${suffix}`;
}

function formatGP(amount) {
    return `${amount} GP`;
}

function formatWeight(amount) {
    return `${amount} lbs`;
}

function computeSummary(appState) {
    const type = currentType(appState);
    const ready = Boolean(type) && profileSelected(appState);

    const empty = {
        ready: false,
        armorTypeName: type ? type.name : null,
        profileName: null,
        ac: 0,
        acTypeBase: 0,
        acProfileBonus: 0,
        acFeatureBonus: 0,
        acDisplay: "AC: not selected",
        dexMode: type ? type.dexMode : "none",
        typeFeatures: [],
        profileFeatures: [],
        selectedFeatures: [],
        selectedFeatureNames: [],
        cumulativeFeatures: [],
        features: [],
        typeCost: 0,
        profileCost: 0,
        featuresCost: 0,
        totalCost: 0,
        typeWeight: 0,
        profileWeight: 0,
        featuresWeight: 0,
        totalWeight: 0,
        pointsAvailable: 0,
        pointsSpent: 0,
        pointsRemaining: 0,
        strengthRequirement: null,
        requiresHeavyArmorMastery: false,
    };

    if (!ready) return empty;

    const profile = currentProfile(appState);
    const chosen = selectedFeatureRecords(appState);

    const acProfileBonus = profile?.acBonus ?? 0;
    const acFeatureBonus = sumBy(chosen, (feature) => feature.acBonus ?? 0);
    const ac = type.baseAC + acProfileBonus + acFeatureBonus;

    const tFeatures = typeFeatures(appState);
    const pFeatures = profileFeatures(appState);
    const chosenEffects = chosen.flatMap((feature) => featureCumulativeEntries(feature));
    const cumulativeFeatures = [...tFeatures, ...pFeatures, ...chosenEffects];

    const typeCost = type.baseCost ?? 0;
    const profileCost = profile?.cost ?? 0;
    const featuresCost = sumBy(chosen, (feature) => feature.cost ?? 0);
    const totalCost = typeCost + profileCost + featuresCost;

    const typeWeight = type.baseWeight ?? 0;
    const profileWeight = profile?.weight ?? 0;
    const featuresWeight = sumBy(chosen, (feature) => feature.weight ?? 0);
    const totalWeight = typeWeight + profileWeight + featuresWeight;

    const strengthRequirement = profile?.strengthRequirement ?? type.strengthRequirement ?? null;

    const pointsAvailable = getPointsAvailable(appState);
    const pointsSpent = getPointsSpent(appState);

    return {
        ready: true,
        armorTypeName: type.name,
        profileName: profile ? profile.name : null,
        ac,
        acTypeBase: type.baseAC,
        acProfileBonus,
        acFeatureBonus,
        acDisplay: formatAC(ac, type.dexMode),
        dexMode: type.dexMode,
        typeFeatures: tFeatures,
        profileFeatures: pFeatures,
        selectedFeatures: chosen,
        selectedFeatureNames: chosen.map((feature) => feature.name),
        cumulativeFeatures,
        features: cumulativeFeatures,
        typeCost,
        profileCost,
        featuresCost,
        totalCost,
        typeWeight,
        profileWeight,
        featuresWeight,
        totalWeight,
        pointsAvailable,
        pointsSpent,
        pointsRemaining: pointsAvailable - pointsSpent,
        strengthRequirement,
        requiresHeavyArmorMastery: Boolean(type.requiresHeavyArmorMastery),
    };
}

/* ==========================================================
   State transitions (feature selection + Armor Mastery)
   ========================================================== */

function attemptToggleFeature(appState, featureId, checked) {
    const type = currentType(appState);
    if (!type) return { ok: false, message: "Select an armor type first." };
    if (!profileSelected(appState)) return { ok: false, message: "Select an armor profile first." };

    const currentlySelected = (appState.selectedFeatures ?? []).includes(featureId);
    if (checked === currentlySelected) return { ok: true, message: "" };

    if (!checked) {
        // Unchecking never requires the feature to still be available.
        appState.selectedFeatures = (appState.selectedFeatures ?? []).filter((id) => id !== featureId);
        return { ok: true, message: "" };
    }

    const available = getAvailableFeatures(appState);
    const feature = available.find((f) => f.id === featureId);
    if (!feature) {
        // Feature may exist but be hidden / restricted; check the raw list for a clearer message.
        if (!featureById(type, featureId)) {
            return { ok: false, message: "Unknown armor feature." };
        }
        return { ok: false, message: `${featureById(type, featureId).name} is not available for this armor type/profile.` };
    }

    const spent = getPointsSpent(appState);
    const availablePoints = getPointsAvailable(appState);
    const cost = featurePointCost(feature);
    if (spent + cost > availablePoints) {
        const remaining = availablePoints - spent;
        return {
            ok: false,
            message: `Not enough modification points: ${feature.name} costs ${cost}; ${remaining} remaining.`,
        };
    }
    appState.selectedFeatures = [...(appState.selectedFeatures ?? []), featureId];
    return { ok: true, message: "" };
}

function setArmorMastery(appState, checked) {
    if (checked === appState.armorMastery) return { ok: true, message: "" };

    if (checked) {
        appState.armorMastery = true;
        return { ok: true, message: "" };
    }

    // Unchecking Armor Mastery: remove mastery-only selections first, then verify the budget.
    const type = currentType(appState);
    const previouslySelected = [...(appState.selectedFeatures ?? [])];
    const masteryOnlyIds = previouslySelected.filter((id) => featureById(type, id)?.requiresMastery === true);
    appState.selectedFeatures = previouslySelected.filter((id) => !masteryOnlyIds.includes(id));

    const profile = currentProfile(appState);
    const availableWithoutMastery = profile?.pointsAvailable ?? 0;
    if (getPointsSpent(appState) > availableWithoutMastery) {
        // Roll back; the user must unselect features first.
        appState.selectedFeatures = previouslySelected;
        return {
            ok: false,
            message: "Unselect features to free up points before disabling Armor Mastery.",
        };
    }

    appState.armorMastery = false;
    return { ok: true, message: "" };
}

/* ==========================================================
   Rendering
   ========================================================== */

function escapeHtml(text) {
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function renderProfileOptions() {
    const typeSelect = document.getElementById("armor-type-select");
    const profileSelect = document.getElementById("armor-profile-select");
    const profileSection = document.getElementById("armor-profile-section");
    if (!typeSelect || !profileSelect || !profileSection) return;

    const type = currentType(state);
    if (!type) {
        profileSection.classList.add("hidden");
        profileSelect.disabled = true;
        profileSelect.innerHTML = `<option value="">Select an armor profile</option>`;
        profileSelect.value = "";
        return;
    }

    profileSection.classList.remove("hidden");

    if (type.profiles.length === 0) {
        // e.g. Robes: No profiles
        profileSelect.disabled = true;
        profileSelect.innerHTML = `<option value="">No profiles</option>`;
        profileSelect.value = "";
        return;
    }

    profileSelect.disabled = false;
    const options = [`<option value="">Select an armor profile</option>`];
    for (const profile of type.profiles) {
        const points = profile.pointsAvailable ?? 0;
        const label = `${escapeHtml(profile.name)} (${points} point${points === 1 ? "" : "s"} available)`;
        options.push(`<option value="${escapeHtml(profile.id)}">${label}</option>`);
    }
    profileSelect.innerHTML = options.join("");
    profileSelect.value = state.profileId ?? "";
}

function renderFeatureSection() {
    const section = document.getElementById("armor-features-section");
    const pointsReadout = document.getElementById("points-readout");
    const validationEl = document.getElementById("validation-message");
    const featuresList = document.getElementById("armor-features-list");
    const featureCount = document.getElementById("feature-count");
    if (!section || !pointsReadout || !validationEl || !featuresList || !featureCount) return;

    const ready = typeSelected(state) && profileSelected(state);
    section.classList.toggle("hidden", !ready);
    if (!ready) {
        pointsReadout.textContent = "";
        validationEl.textContent = validationMessage;
        featuresList.innerHTML = "";
        featureCount.textContent = "0 selected";
        return;
    }

    const pointsAvailable = getPointsAvailable(state);
    const pointsSpent = getPointsSpent(state);
    const pointsRemaining = pointsAvailable - pointsSpent;
    pointsReadout.textContent =
        `Modification Points: ${pointsSpent} spent / ${pointsAvailable} available (${pointsRemaining} remaining)`;
    validationEl.textContent = validationMessage;

    const available = getAvailableFeatures(state);
    const chosenIds = state.selectedFeatures ?? [];
    const selectedCount = available.filter((feature) => chosenIds.includes(feature.id)).length;
    featureCount.textContent = `${selectedCount} selected`;

    if (available.length === 0) {
        featuresList.innerHTML =
            `<p class="empty-note">No armor features available for this selection. Features will be added later.</p>`;
        return;
    }

    const rows = available.map((feature) => {
        const checked = chosenIds.includes(feature.id);
        const checkedAttr = checked ? "checked" : "";
        const cost = featurePointCost(feature);
        const price = feature.cost ?? 0;
        const weight = feature.weight ?? 0;
        const acBonus = feature.acBonus ?? 0;
        const description = feature.description ?? "";
        const effects = featureEffects(feature);
        const effectsHtml = effects.length
            ? `<ul class="feature-effects">${effects.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul>`
            : "";
        return `
            <label class="feature-option" for="feature-${escapeHtml(feature.id)}">
                <input type="checkbox" class="armor-feature-checkbox" id="feature-${escapeHtml(feature.id)}"
                       value="${escapeHtml(feature.id)}" ${checkedAttr}>
                <span class="feature-name">${escapeHtml(feature.name)}</span>
                <span class="feature-meta">(modification point cost: ${cost}${price ? `; cost: ${formatGP(price)}` : ""}${weight ? `; weight: ${formatWeight(weight)}` : ""}${acBonus ? `; AC: +${acBonus}` : ""})</span>
                ${description ? `<span class="feature-description">${escapeHtml(description)}</span>` : ""}
                ${effectsHtml}
            </label>`;
    });
    featuresList.innerHTML = rows.join("");

    for (const checkbox of featuresList.querySelectorAll(".armor-feature-checkbox")) {
        checkbox.addEventListener("change", (event) => {
            const result = attemptToggleFeature(state, event.target.value, event.target.checked);
            if (result.ok) {
                state.latestSelection = { kind: "feature", featureId: event.target.value };
            }
            validationMessage = result.ok ? "" : result.message;
            render();
        });
    }
}

function renderLatestSelection() {
    const title = document.getElementById("latest-selection-title");
    const description = document.getElementById("latest-selection-description");
    const statsGrid = document.getElementById("selection-stat-grid");
    if (!title || !description || !statsGrid) return;

    const latest = state.latestSelection;
    const type = currentType(state);
    if (!latest || (!type && latest.kind !== "mastery")) {
        title.textContent = "Choose an armor selection";
        description.textContent = "Details for your latest selection will appear here.";
        statsGrid.innerHTML = "";
        return;
    }

    let selectionTitle = type ? type.name : "";
    let selectionDescription = type ? type.description : "";
    let stats = type ? [
        ["Base AC", formatAC(type.baseAC, type.dexMode)],
        ["Base cost", formatGP(type.baseCost)],
        ["Base weight", formatWeight(type.baseWeight)],
    ] : [];

    if (latest.kind === "profile") {
        const profile = currentProfile(state);
        if (!profile) return;
        selectionTitle = profile.name;
        selectionDescription = profile.description || `A ${profile.name} profile for ${type.name}.`;
        stats = [
            ["AC bonus", `+${profile.acBonus ?? 0}`],
            ["Modification points", String(profile.pointsAvailable ?? 0)],
            ["Cost", formatGP(profile.cost ?? 0)],
            ["Weight", formatWeight(profile.weight ?? 0)],
        ];
    } else if (latest.kind === "feature") {
        const feature = featureById(type, latest.featureId);
        if (!feature) return;
        selectionTitle = feature.name;
        selectionDescription = feature.description || featureEffects(feature).join(" ") ||
            `${feature.name} modifies this armor configuration.`;
        stats = [
            ["Modification point cost", String(featurePointCost(feature))],
            ["AC bonus", `+${feature.acBonus ?? 0}`],
            ["Cost", formatGP(feature.cost ?? 0)],
            ["Weight", formatWeight(feature.weight ?? 0)],
        ];
    } else if (latest.kind === "mastery") {
        selectionTitle = "Armor Mastery";
        selectionDescription = "Armor Mastery grants an extra modification point and reveals features that require this training.";
        stats = [["Bonus modification points", String(ARMOR_MASTERY_POINTS)]];
    }

    title.textContent = selectionTitle;
    description.textContent = selectionDescription;
    statsGrid.innerHTML = stats.map(([label, value]) => `
        <div class="selection-stat">
            <span class="selection-stat-label">${escapeHtml(label)}</span>
            <span class="selection-stat-value">${escapeHtml(value)}</span>
        </div>`).join("");
}

function renderSummary() {
    const acReading = document.getElementById("ac-reading");
    const cumulativeList = document.getElementById("cumulative-features");
    const totalCostEl = document.getElementById("total-cost");
    const totalWeightEl = document.getElementById("total-weight");
    const modificationPointsEl = document.getElementById("total-modification-points");
    const strengthRequirementEl = document.getElementById("strength-requirement");
    const costBreakdownEl = document.getElementById("cost-breakdown");
    const weightBreakdownEl = document.getElementById("weight-breakdown");
    if (!acReading || !cumulativeList || !totalCostEl || !totalWeightEl) return;

    const summary = computeSummary(state);

    if (!summary.ready) {
        acReading.textContent = "AC: not selected";
        cumulativeList.innerHTML =
            `<li class="empty-note">Select an armor type and profile to see cumulative features.</li>`;
        totalCostEl.textContent = formatGP(0);
        totalWeightEl.textContent = formatWeight(0);
        if (modificationPointsEl) modificationPointsEl.textContent = "0 / 0";
        if (strengthRequirementEl) strengthRequirementEl.textContent = "None";
        if (costBreakdownEl) costBreakdownEl.textContent = `Type ${formatGP(0)} + Profile ${formatGP(0)} + Features ${formatGP(0)}`;
        if (weightBreakdownEl) weightBreakdownEl.textContent = `Type ${formatWeight(0)} + Profile ${formatWeight(0)} + Features ${formatWeight(0)}`;
        return;
    }

    acReading.textContent = summary.acDisplay;

    if (summary.cumulativeFeatures.length === 0) {
        cumulativeList.innerHTML = `<li class="empty-note">No features.</li>`;
    } else {
        cumulativeList.innerHTML = summary.cumulativeFeatures
            .map((entry) => `<li>${escapeHtml(entry)}</li>`)
            .join("");
    }

    totalCostEl.textContent = formatGP(summary.totalCost);
    totalWeightEl.textContent = formatWeight(summary.totalWeight);
    if (modificationPointsEl) {
        modificationPointsEl.textContent = `${summary.pointsSpent} / ${summary.pointsAvailable}`;
    }
    if (strengthRequirementEl) {
        strengthRequirementEl.textContent = summary.strengthRequirement === null
            ? "None"
            : `${summary.strengthRequirement}`;
    }
    if (costBreakdownEl) {
        costBreakdownEl.textContent =
            `Type ${formatGP(summary.typeCost)} + Profile ${formatGP(summary.profileCost)} + Features ${formatGP(summary.featuresCost)}`;
    }
    if (weightBreakdownEl) {
        weightBreakdownEl.textContent =
            `Type ${formatWeight(summary.typeWeight)} + Profile ${formatWeight(summary.profileWeight)} + Features ${formatWeight(summary.featuresWeight)}`;
    }
}

function render() {
    if (typeof document === "undefined") return;

    const typeSelect = document.getElementById("armor-type-select");
    if (typeSelect) typeSelect.value = state.armorType ?? "";

    const masteryCheckbox = document.getElementById("armor-mastery-checkbox");
    if (masteryCheckbox) masteryCheckbox.checked = Boolean(state.armorMastery);

    renderProfileOptions();
    renderFeatureSection();
    renderLatestSelection();
    renderSummary();
}

/* ==========================================================
   Wiring
   ========================================================== */

function populateArmorTypes() {
    const typeSelect = document.getElementById("armor-type-select");
    if (!typeSelect) return;
    const options = [`<option value="">Select an armor type</option>`];
    for (const type of ARMOR_TYPES) {
        options.push(`<option value="${escapeHtml(type.id)}">${escapeHtml(type.name)}</option>`);
    }
    typeSelect.innerHTML = options.join("");
    typeSelect.value = state.armorType ?? "";
}

function init() {
    const typeSelect = document.getElementById("armor-type-select");
    const profileSelect = document.getElementById("armor-profile-select");
    const masteryCheckbox = document.getElementById("armor-mastery-checkbox");

    populateArmorTypes();

    if (typeSelect) {
        typeSelect.addEventListener("change", (event) => {
            state.armorType = event.target.value || null;
            state.profileId = null;
            state.selectedFeatures = [];
            state.latestSelection = state.armorType ? { kind: "type" } : null;
            validationMessage = "";
            render();
        });
    }

    if (profileSelect) {
        profileSelect.addEventListener("change", (event) => {
            state.profileId = event.target.value || null;
            state.selectedFeatures = [];
            state.latestSelection = state.profileId
                ? { kind: "profile" }
                : (state.armorType ? { kind: "type" } : null);
            validationMessage = "";
            render();
        });
    }

    if (masteryCheckbox) {
        masteryCheckbox.checked = state.armorMastery;
        masteryCheckbox.addEventListener("change", (event) => {
            const result = setArmorMastery(state, event.target.checked);
            if (result.ok) state.latestSelection = { kind: "mastery" };
            validationMessage = result.ok ? "" : result.message;
            render();
        });
    }

    render();
}

if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
}

/* Node testing hooks (browser <script> tag ignores this). */
if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        ARMOR_TYPES,
        ARMOR_MASTERY_POINTS,
        getArmorType,
        currentType,
        typeSelected,
        currentProfile,
        profileSelected,
        profileFeatures,
        typeFeatures,
        getAvailableFeatures,
        featureById,
        selectedFeatureRecords,
        featurePointCost,
        getPointsAvailable,
        getPointsSpent,
        getPointsRemaining,
        sumBy,
        featureEffects,
        featureCumulativeEntries,
        formatAC,
        formatGP,
        formatWeight,
        computeSummary,
        attemptToggleFeature,
        setArmorMastery,
        escapeHtml,
    };
}
