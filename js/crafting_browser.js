// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

"use strict";

/* ==========================================================
   Crafting Browser
   Read-only browser for readied crafting recipes (the Recipe
   Crafter working set, or the official crafting-recipes file
   when no working set exists) and crafting ingredients.

   Built-in ingredient fluff is loaded from crafting_fluff_data.js.
   Editable local notes are saved in localStorage only.
   Fluff storage shape:
     {
       _meta: { schemaVersion: 1 },
       fluff: { "<category>\u241F<lowercase name>": "text" }
     }
   ========================================================== */

const FLUFF_LS_KEY = "nat1-crafting-ingredient-fluff";
const FLUFF_SCHEMA_VERSION = 1;

const state = {
	recipes: [],
	recipeIndex: new Map(),
	customMaterials: [],
	items: [],
	itemIndex: new Map(),
	sourceMap: new Map(),
	ingredients: [],
	ingredientIndex: new Map(),
	latestSelection: null,
	recipeSearch: "",
	ingredientSearch: "",
	ingredientCategory: "all",
	fluff: {},
	fluffDirty: false,
	dataSource: "loading",
	loadNotes: [],
};

const els = {};

/* ==========================================================
   UI helpers
   ========================================================== */

function el (tag, props = {}, children = []) {
	const node = document.createElement(tag);
	for (const [key, value] of Object.entries(props)) {
		if (value === null || value === undefined) continue;
		if (key === "class") node.className = value;
		else if (key === "text") node.textContent = value;
		else if (key === "dataset") Object.assign(node.dataset, value);
		else if (key === "value") node.value = value;
		else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
		else node.setAttribute(key, value);
	}
	for (const child of [].concat(children)) {
		if (child === null || child === undefined) continue;
		node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
	}
	return node;
}

function debounce (fn, ms) {
	let timer = null;
	return function (...args) {
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => {
			timer = null;
			fn.apply(this, args);
		}, ms);
	};
}

function readJsonLS (key) {
	try {
		const raw = localStorage.getItem(key);
		if (!raw) return null;
		return JSON.parse(raw);
	} catch (err) {
		console.warn(`Crafting Browser: could not read ${key}`, err);
		return null;
	}
}

async function fetchJson (path) {
	const response = await fetch(path, { cache: "no-cache" });
	if (!response.ok) throw new Error(`HTTP ${response.status} while loading ${path}`);
	return response.json();
}

/* ==========================================================
   Data loading
   ========================================================== */

function setItemsFromPayload (data) {
	state.items = Array.isArray(data && data.item) ? data.item : [];
	state.sourceMap = new Map();
	for (const source of (data && data._meta && data._meta.sources) || []) {
		if (source && source.json) state.sourceMap.set(source.json, source);
	}
	state.itemIndex = new Map();
	for (const item of state.items) {
		if (!item || !item.name) continue;
		state.itemIndex.set(recipeKey(item.name, item.source), item);
	}
}

function sourceLabel (source) {
	if (!source) return "(no source)";
	const meta = state.sourceMap.get(source);
	return (meta && meta.abbreviation) || source;
}

function sourceTitle (source) {
	const meta = state.sourceMap.get(source);
	if (meta && meta.full) return `${meta.full} (${source})`;
	return source || "";
}

function buildIngredientCatalog (recipes, customMaterials) {
	const list = [];
	const seen = new Set();

	const add = (category, name, flags = {}) => {
		if (!category || !name) return;
		const key = customMaterialKey(category, name);
		if (seen.has(key)) return;
		seen.add(key);
		list.push({
			key,
			category,
			name,
			builtin: Boolean(flags.builtin),
			custom: Boolean(flags.custom),
		});
	};

	for (const category of MATERIAL_CATEGORIES) {
		for (const name of category.materials) add(category.id, name, { builtin: true });
	}

	for (const raw of customMaterials || []) {
		const material = normalizeCustomMaterial(raw);
		if (material) add(material.category, material.name, { custom: true });
	}

	// Include any material referenced by a recipe that is not in the lists
	// above (for example, a material from an imported or older working set).
	for (const recipe of recipes || []) {
		for (const entry of recipe.craftingMaterials || []) {
			const options = isMaterialChoice(entry) ? entry.choices : [entry];
			for (const option of options) {
				if (option && option.name) add(option.category, option.name, {});
			}
		}
	}

	const categoryOrder = new Map(MATERIAL_CATEGORIES.map((category, index) => [category.id, index]));
	return list.sort((a, b) => {
		const orderA = categoryOrder.has(a.category) ? categoryOrder.get(a.category) : MATERIAL_CATEGORIES.length;
		const orderB = categoryOrder.has(b.category) ? categoryOrder.get(b.category) : MATERIAL_CATEGORIES.length;
		if (orderA !== orderB) return orderA - orderB;
		return a.name.localeCompare(b.name);
	});
}

function loadFluffMap () {
	try {
		const raw = localStorage.getItem(FLUFF_LS_KEY);
		return raw ? normalizeFluffMap(JSON.parse(raw)) : {};
	} catch (err) {
		console.warn("Crafting Browser: could not read ingredient fluff", err);
		return {};
	}
}

function normalizeFluffMap (payload) {
	const map = {};
	if (!payload || typeof payload !== "object") return map;
	const source = payload.fluff && typeof payload.fluff === "object" ? payload.fluff : payload;
	for (const [key, value] of Object.entries(source)) {
		if (key === "_meta") continue;
		if (typeof value !== "string" || !value.trim()) continue;
		const parts = key.split("\u241F");
		if (parts.length !== 2) continue;
		const migrated = migrateMaterial(parts[0], parts[1]);
		if (!migrated) continue;
		map[customMaterialKey(migrated.category, migrated.name)] = value;
	}
	return map;
}

function fluffPayload () {
	return {
		_meta: { schemaVersion: FLUFF_SCHEMA_VERSION },
		fluff: { ...state.fluff },
	};
}

function saveFluffNow () {
	try {
		localStorage.setItem(FLUFF_LS_KEY, JSON.stringify(fluffPayload()));
		state.fluffDirty = false;
		return true;
	} catch (err) {
		console.warn("Crafting Browser: could not save ingredient fluff", err);
		updateFluffStatus(`Could not save fluff: ${err.message}`, true);
		return false;
	}
}

function hasFluff (key) {
	return Boolean(
		(BUILT_IN_INGREDIENT_FLUFF[key] && BUILT_IN_INGREDIENT_FLUFF[key].trim())
		|| (state.fluff[key] && state.fluff[key].trim()),
	);
}

/* ==========================================================
   Recipe / ingredient query helpers
   ========================================================== */

function materialOptionKey (option) {
	return customMaterialKey(option.category, option.name);
}

function recipeSearchText (recipe) {
	const item = state.itemIndex.get(recipeKey(recipe.item.name, recipe.item.source)) || recipe.item;
	const parts = [
		recipe.item.name,
		recipe.item.source || "",
		sourceLabel(recipe.item.source),
		sourceTitle(recipe.item.source),
		item.rarity || "",
	];

	for (const entry of recipe.craftingMaterials || []) {
		if (isMaterialChoice(entry)) {
			for (const option of entry.choices) {
				parts.push(option.name, option.category, option.grade || "");
			}
		} else if (entry) {
			parts.push(entry.name, entry.category, entry.grade || "");
		}
	}

	for (const entry of recipe.toolRequirements || []) {
		if (isToolChoice(entry)) parts.push(...entry.choices);
		else parts.push(String(entry));
	}

	if (recipe.goldRequirement !== null && recipe.goldRequirement !== undefined) {
		parts.push(`${recipe.goldRequirement} gp`);
	}

	for (const cls of recipe.classRequirements || []) parts.push(String(cls));

	return parts.join(" ").toLowerCase();
}

function recipeMatches (recipe, tokens) {
	if (!tokens.length) return true;
	const haystack = recipeSearchText(recipe);
	return tokens.every(token => haystack.includes(token));
}

function ingredientMatches (ingredient, tokens) {
	if (!tokens.length) return true;
	const haystack = `${ingredient.name} ${ingredient.category}`.toLowerCase();
	return tokens.every(token => haystack.includes(token));
}

function recipeSummaryParts (recipe) {
	const parts = [];
	const materialEntries = (recipe.craftingMaterials || []).filter(Boolean);
	if (materialEntries.length) {
		const choices = materialEntries.filter(isMaterialChoice).length;
		const choiceNote = choices ? ` (${choices} choice${choices === 1 ? "" : "s"})` : "";
		parts.push(`${materialEntries.length} material${materialEntries.length === 1 ? "" : "s"}${choiceNote}`);
	}
	if (recipe.goldRequirement !== null && recipe.goldRequirement !== undefined) {
		parts.push(`${recipe.goldRequirement} GP`);
	}
	const toolEntries = (recipe.toolRequirements || []).filter(Boolean);
	if (toolEntries.length) {
		const choices = toolEntries.filter(isToolChoice).length;
		const choiceNote = choices ? ` (${choices} choice${choices === 1 ? "" : "s"})` : "";
		parts.push(`${toolEntries.length} tool${toolEntries.length === 1 ? "" : "s"}${choiceNote}`);
	}
	const classCount = (recipe.classRequirements || []).length;
	if (classCount) parts.push(`${classCount} class${classCount === 1 ? "" : "es"}`);
	if (!parts.length) parts.push("No requirements");
	return parts.join(" \u00b7 ");
}

function computeRecipeSummary (recipe) {
	const materialEntries = (recipe.craftingMaterials || []).filter(Boolean);
	let materialOptions = 0;
	for (const entry of materialEntries) {
		materialOptions += isMaterialChoice(entry) ? entry.choices.length : 1;
	}
	const toolEntries = (recipe.toolRequirements || []).filter(Boolean);
	return {
		materialEntries: materialEntries.length,
		materialOptions,
		toolEntries: toolEntries.length,
		classRequirements: (recipe.classRequirements || []).length,
		goldRequirement: recipe.goldRequirement !== null && recipe.goldRequirement !== undefined
			? recipe.goldRequirement
			: null,
	};
}

function computeIngredientUsage (recipes, ingredient) {
	const usages = new Map();
	let fixedCount = 0;
	let choiceCount = 0;
	let totalAmount = 0;

	const record = (recipe, amount, isChoice) => {
		const key = recipeKey(recipe.item.name, recipe.item.source);
		if (!usages.has(key)) usages.set(key, { recipe, uses: [] });
		usages.get(key).uses.push({ amount, isChoice });
	};

	for (const recipe of recipes || []) {
		for (const entry of recipe.craftingMaterials || []) {
			if (isMaterialChoice(entry)) {
				for (const option of entry.choices) {
					if (materialOptionKey(option) !== ingredient.key) continue;
					choiceCount++;
					totalAmount += option.amount;
					record(recipe, option.amount, true);
				}
			} else if (entry && materialOptionKey(entry) === ingredient.key) {
				fixedCount++;
				totalAmount += entry.amount;
				record(recipe, entry.amount, false);
			}
		}
	}

	const list = [...usages.values()].sort((a, b) => compareRecipes(a.recipe, b.recipe));
	return {
		recipeCount: list.length,
		fixedCount,
		choiceCount,
		totalAmount,
		usages: list,
	};
}

/* ==========================================================
   Rendering: lists
   ========================================================== */

function populateCategoryFilter () {
	if (!els.ingredientCategory) return;
	const categoryIds = MATERIAL_CATEGORIES.map(category => category.id);
	for (const ingredient of state.ingredients) {
		if (!categoryIds.includes(ingredient.category)) categoryIds.push(ingredient.category);
	}
	if (state.ingredientCategory !== "all" && !categoryIds.includes(state.ingredientCategory)) {
		state.ingredientCategory = "all";
	}

	const options = [el("option", { value: "all", text: "All categories" })];
	for (const id of categoryIds) options.push(el("option", { value: id, text: id }));
	els.ingredientCategory.replaceChildren(...options);
	els.ingredientCategory.value = state.ingredientCategory;
}

function buildRecipeRow (recipe) {
	const key = recipeKey(recipe.item.name, recipe.item.source);
	const item = state.itemIndex.get(key) || recipe.item;
	const isSelected = state.latestSelection
		&& state.latestSelection.kind === "recipe"
		&& state.latestSelection.key === key;

	const meta = [];
	if (item.rarity && item.rarity !== "none") {
		meta.push(el("span", { class: `rarity-tag rarity-${slug(item.rarity)}`, text: item.rarity }));
	}
	meta.push(el("span", {
		class: "source-tag",
		text: sourceLabel(recipe.item.source),
		title: sourceTitle(recipe.item.source),
	}));

	return el("button", {
		type: "button",
		class: "selection-row" + (isSelected ? " is-selected" : ""),
		role: "option",
		"aria-selected": isSelected ? "true" : "false",
		dataset: { key, kind: "recipe" },
		onclick: () => selectRecipe(key),
	}, [
		el("span", { class: "selection-row-name", text: recipe.item.name }),
		el("span", { class: "selection-row-meta" }, meta),
		el("span", { class: "selection-row-summary", text: recipeSummaryParts(recipe) }),
	]);
}

function renderRecipeList () {
	if (!els.recipeList) return;
	const tokens = state.recipeSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
	const filtered = state.recipes.filter(recipe => recipeMatches(recipe, tokens));

	els.recipeCount.textContent = String(state.recipes.length);
	if (!state.recipes.length) {
		els.recipeNote.textContent = "";
		els.recipeList.replaceChildren(el("p", {
			class: "empty-note list-empty",
			text: "No readied recipes yet. Create recipes in the Recipe Crafter.",
		}));
		return;
	}

	els.recipeNote.textContent = filtered.length === state.recipes.length
		? `${state.recipes.length} readied recipe${state.recipes.length === 1 ? "" : "s"}`
		: `${filtered.length} of ${state.recipes.length} shown`;

	if (!filtered.length) {
		els.recipeList.replaceChildren(el("p", {
			class: "empty-note list-empty",
			text: "No recipes match your search.",
		}));
		return;
	}

	const fragment = document.createDocumentFragment();
	for (const recipe of filtered) fragment.appendChild(buildRecipeRow(recipe));
	els.recipeList.replaceChildren(fragment);
}

function buildIngredientRow (ingredient) {
	const isSelected = state.latestSelection
		&& state.latestSelection.kind === "ingredient"
		&& state.latestSelection.key === ingredient.key;

	const meta = [el("span", { class: "category-tag", text: ingredient.category })];
	if (ingredient.custom) meta.push(el("span", { class: "custom-tag", text: "custom" }));
	if (hasFluff(ingredient.key)) meta.push(el("span", { class: "fluff-badge", text: "fluff" }));

	return el("button", {
		type: "button",
		class: "selection-row" + (isSelected ? " is-selected" : ""),
		role: "option",
		"aria-selected": isSelected ? "true" : "false",
		dataset: { key: ingredient.key, kind: "ingredient" },
		onclick: () => selectIngredient(ingredient.key),
	}, [
		el("span", { class: "selection-row-name", text: ingredient.name }),
		el("span", { class: "selection-row-meta" }, meta),
	]);
}

function renderIngredientList () {
	if (!els.ingredientList) return;
	const tokens = state.ingredientSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
	const category = state.ingredientCategory;
	const filtered = state.ingredients.filter(ingredient => {
		if (category !== "all" && ingredient.category !== category) return false;
		return ingredientMatches(ingredient, tokens);
	});

	els.ingredientCount.textContent = String(state.ingredients.length);
	els.ingredientNote.textContent = filtered.length === state.ingredients.length
		? `${state.ingredients.length} ingredient${state.ingredients.length === 1 ? "" : "s"}`
		: `${filtered.length} of ${state.ingredients.length} shown`;

	if (!filtered.length) {
		els.ingredientList.replaceChildren(el("p", {
			class: "empty-note list-empty",
			text: "No ingredients match your filter.",
		}));
		return;
	}

	const fragment = document.createDocumentFragment();
	for (const ingredient of filtered) fragment.appendChild(buildIngredientRow(ingredient));
	els.ingredientList.replaceChildren(fragment);
}

function updateSelectionClasses () {
	const selection = state.latestSelection;
	const lists = [
		[els.recipeList, "recipe"],
		[els.ingredientList, "ingredient"],
	];
	for (const [list, kind] of lists) {
		if (!list) continue;
		for (const row of list.querySelectorAll(".selection-row")) {
			const isSelected = Boolean(selection && selection.kind === kind && row.dataset.key === selection.key);
			row.classList.toggle("is-selected", isSelected);
			row.setAttribute("aria-selected", isSelected ? "true" : "false");
		}
	}
}

function scrollListRowIntoView (list, key) {
	if (!list) return;
	for (const row of list.querySelectorAll(".selection-row")) {
		if (row.dataset.key === key) {
			row.scrollIntoView({ block: "nearest" });
			return;
		}
	}
}

function setRowFluffBadge (row, present) {
	const meta = row.querySelector(".selection-row-meta");
	if (!meta) return;
	const existing = meta.querySelector(".fluff-badge");
	if (present && !existing) meta.appendChild(el("span", { class: "fluff-badge", text: "fluff" }));
	if (!present && existing) existing.remove();
}

function updateFluffBadges (key) {
	const present = hasFluff(key);
	if (els.ingredientList) {
		for (const row of els.ingredientList.querySelectorAll(".selection-row")) {
			if (row.dataset.key === key) setRowFluffBadge(row, present);
		}
	}
	if (state.latestSelection && state.latestSelection.kind === "ingredient" && state.latestSelection.key === key) {
		setRowFluffBadgeMeta(els.selectionMeta, present);
	}
}

function setRowFluffBadgeMeta (meta, present) {
	if (!meta) return;
	const existing = meta.querySelector(".fluff-badge");
	if (present && !existing) meta.appendChild(el("span", { class: "fluff-badge", text: "fluff" }));
	if (!present && existing) existing.remove();
}

/* ==========================================================
   Rendering: selection details
   ========================================================== */

function formatAmount (amount) {
	return `${amount}\u00d7`;
}

function buildOptionInline (option) {
	const key = materialOptionKey(option);
	const ingredient = state.ingredientIndex.get(key);
	const nameNode = ingredient
		? el("button", {
			type: "button",
			class: "ingredient-link",
			text: option.name,
			title: `View ingredient: ${option.name}`,
			onclick: () => selectIngredient(key, true),
		})
		: el("span", { text: option.name });

	const children = [
		el("span", { class: "material-amount", text: formatAmount(option.amount) }),
		nameNode,
		el("span", { class: "category-tag", text: option.category }),
	];
	if (option.grade) children.push(el("span", { class: "grade-tag", text: option.grade }));
	return el("span", { class: "option-inline" }, children);
}

function buildMaterialEntryNode (entry) {
	if (isMaterialChoice(entry)) {
		const children = [el("span", { class: "choice-label", text: "Choice (any one)" })];
		entry.choices.forEach((option, index) => {
			if (index > 0) children.push(el("span", { class: "choice-or", text: "OR" }));
			children.push(buildOptionInline(option));
		});
		return el("div", { class: "material-choice-group" }, children);
	}
	return el("div", { class: "material-line" }, [buildOptionInline(entry)]);
}

function buildToolTag (entry) {
	if (isToolChoice(entry)) {
		const children = [];
		entry.choices.forEach((choice, index) => {
			if (index > 0) children.push(el("span", { class: "choice-or", text: "OR" }));
			children.push(el("span", { text: choice }));
		});
		return el("span", { class: "tag-pill" }, children);
	}
	return el("span", { class: "tag-pill", text: String(entry) });
}

function renderRecipeSelection (recipe) {
	const key = recipeKey(recipe.item.name, recipe.item.source);
	const item = state.itemIndex.get(key) || recipe.item;

	els.selectionTitle.textContent = recipe.item.name;

	const meta = [];
	if (item.rarity && item.rarity !== "none") {
		meta.push(el("span", { class: `rarity-tag rarity-${slug(item.rarity)}`, text: item.rarity }));
	}
	meta.push(el("span", {
		class: "source-tag",
		text: sourceLabel(recipe.item.source),
		title: sourceTitle(recipe.item.source),
	}));
	els.selectionMeta.replaceChildren(...meta);

	els.selectionDescription.textContent = item.name && !state.itemIndex.has(key)
		? "Requirements for this readied recipe. The item was not found in the compendium item data."
		: "Requirements for this readied recipe.";
	els.selectionDescription.className = "";

	const body = document.createDocumentFragment();

	const materialsGroup = el("section", { class: "requirement-group" }, [
		el("h3", { text: "Crafting Materials" }),
	]);
	const materialEntries = (recipe.craftingMaterials || []).filter(Boolean);
	if (!materialEntries.length) {
		materialsGroup.appendChild(el("p", { class: "empty-note", text: "No crafting materials required." }));
	} else {
		const list = el("div", { class: "requirement-list" });
		for (const entry of materialEntries) list.appendChild(buildMaterialEntryNode(entry));
		materialsGroup.appendChild(list);
	}
	body.appendChild(materialsGroup);

	const toolsGroup = el("section", { class: "requirement-group" }, [
		el("h3", { text: "Tool Requirements" }),
	]);
	const toolEntries = (recipe.toolRequirements || []).filter(Boolean);
	if (!toolEntries.length) {
		toolsGroup.appendChild(el("p", { class: "empty-note", text: "No tool requirements." }));
	} else {
		const tagList = el("div", { class: "tag-list" });
		for (const entry of toolEntries) tagList.appendChild(buildToolTag(entry));
		toolsGroup.appendChild(tagList);
	}
	body.appendChild(toolsGroup);

	const goldGroup = el("section", { class: "requirement-group" }, [
		el("h3", { text: "Gold Requirement" }),
	]);
	if (recipe.goldRequirement !== null && recipe.goldRequirement !== undefined) {
		goldGroup.appendChild(el("p", {}, [
			el("span", { class: "detail-value", text: `${recipe.goldRequirement} GP` }),
		]));
	} else {
		goldGroup.appendChild(el("p", { class: "empty-note", text: "No gold requirement." }));
	}
	body.appendChild(goldGroup);

	const classesGroup = el("section", { class: "requirement-group" }, [
		el("h3", { text: "Class Requirements" }),
	]);
	const classEntries = (recipe.classRequirements || []).filter(Boolean);
	if (!classEntries.length) {
		classesGroup.appendChild(el("p", { class: "empty-note", text: "No class requirements." }));
	} else {
		const tagList = el("div", { class: "tag-list" });
		for (const cls of classEntries) tagList.appendChild(el("span", { class: "tag-pill", text: String(cls) }));
		classesGroup.appendChild(tagList);
	}
	body.appendChild(classesGroup);

	els.selectionBody.replaceChildren(body);
}

let fluffSaveTimer = null;

function updateFluffStatus (message, isError = false) {
	const node = document.getElementById("fluff-status");
	if (!node) return;
	node.textContent = message || "";
	node.classList.toggle("is-error", Boolean(isError));
}

function scheduleFluffSave () {
	state.fluffDirty = true;
	if (fluffSaveTimer) clearTimeout(fluffSaveTimer);
	fluffSaveTimer = setTimeout(() => {
		fluffSaveTimer = null;
		if (saveFluffNow()) updateFluffStatus("Saved locally.");
	}, 300);
}

function renderIngredientSelection (ingredient) {
	els.selectionTitle.textContent = ingredient.name;

	const meta = [
		el("span", { class: "category-tag", text: ingredient.category }),
	];
	if (ingredient.custom) meta.push(el("span", { class: "custom-tag", text: "custom" }));
	if (ingredient.builtin) meta.push(el("span", { class: "source-tag", text: "built-in" }));
	if (hasFluff(ingredient.key)) meta.push(el("span", { class: "fluff-badge", text: "fluff" }));
	els.selectionMeta.replaceChildren(...meta);

	const hints = [];
	if (ingredient.category === MATERIA_CATEGORY_ID) {
		hints.push("Materia grade is chosen on each recipe requirement that uses this ingredient.");
	}
	if (ingredient.custom) {
		hints.push("This is a custom material from the crafting working set.");
	}
	els.selectionDescription.textContent = hints.length
		? hints.join(" ")
		: "Crafting ingredient used by readied recipes.";
	els.selectionDescription.className = "";

	const textarea = el("textarea", {
		id: "ingredient-fluff-input",
		rows: "8",
		maxlength: "4000",
		placeholder: `Add a local note about ${ingredient.name}\u2026`,
		"aria-label": `LocalStorage fluff for ${ingredient.name}`,
	});
	textarea.value = state.fluff[ingredient.key] || "";

	const status = el("span", { id: "fluff-status", role: "status", "aria-live": "polite" });
	const clearButton = el("button", {
		type: "button",
		class: "small danger",
		text: "Clear local note",
		title: `Clear the local note saved for ${ingredient.name}`,
		onclick: () => {
			textarea.value = "";
			delete state.fluff[ingredient.key];
			if (fluffSaveTimer) {
				clearTimeout(fluffSaveTimer);
				fluffSaveTimer = null;
			}
			updateFluffBadges(ingredient.key);
			saveFluffNow();
			updateFluffStatus("Local note cleared.");
			textarea.focus();
		},
	});

	textarea.addEventListener("input", () => {
		if (textarea.value.trim()) state.fluff[ingredient.key] = textarea.value;
		else delete state.fluff[ingredient.key];
		updateFluffBadges(ingredient.key);
		scheduleFluffSave();
	});

	const builtInSection = el("section", { class: "ingredient-fluff", "aria-label": "Built-in ingredient fluff" }, [
		el("h3", {}, [
			el("span", { text: "Built-in fluff" }),
			el("span", { class: "fluff-source-tag", text: "in source" }),
		]),
		el("div", {
			class: "fluff-content",
			text: BUILT_IN_INGREDIENT_FLUFF[ingredient.key] || "No built-in fluff for this ingredient.",
		}),
	]);

	const editor = el("section", { class: "fluff-editor", "aria-label": "Local ingredient fluff editor" }, [
		el("h3", {}, [
			el("span", { text: "LocalStorage fluff" }),
			el("span", { class: "fluff-source-tag", text: "this browser" }),
		]),
		el("p", {
			class: "fluff-hint",
			text: "These notes are saved in this browser only. They are separate from the built-in fluff above.",
		}),
		textarea,
		el("div", { class: "fluff-actions" }, [clearButton, status]),
	]);

	els.selectionBody.replaceChildren(builtInSection, editor);
}

function renderSelection () {
	if (!els.selectionTitle) return;
	const selection = state.latestSelection;

	if (!selection) {
		els.selectionTitle.textContent = "Choose a recipe or ingredient";
		els.selectionMeta.replaceChildren();
		els.selectionDescription.textContent = "Select a readied recipe or a crafting ingredient from the left column.";
		els.selectionDescription.className = "empty-note";
		els.selectionBody.replaceChildren();
		return;
	}

	if (selection.kind === "recipe") {
		const recipe = state.recipeIndex.get(selection.key);
		if (!recipe) {
			state.latestSelection = null;
			renderSelection();
			return;
		}
		renderRecipeSelection(recipe);
		return;
	}

	if (selection.kind === "ingredient") {
		const ingredient = state.ingredientIndex.get(selection.key);
		if (!ingredient) {
			state.latestSelection = null;
			renderSelection();
			return;
		}
		renderIngredientSelection(ingredient);
	}
}

/* ==========================================================
   Rendering: summary
   ========================================================== */

function renderStatGrid (stats) {
	if (!els.summaryStats) return;
	els.summaryStats.replaceChildren(...stats.map(([label, value]) => el("div", { class: "selection-stat" }, [
		el("span", { class: "selection-stat-label", text: label }),
		el("span", { class: "selection-stat-value", text: value }),
	])));
}

function renderRecipeSummary (recipe) {
	const summary = computeRecipeSummary(recipe);
	els.primaryReading.textContent = summary.goldRequirement === null
		? "No gold requirement"
		: `Gold Requirement: ${summary.goldRequirement} GP`;

	renderStatGrid([
		["Material entries", String(summary.materialEntries)],
		["Material options", String(summary.materialOptions)],
		["Tool entries", String(summary.toolEntries)],
		["Class requirements", String(summary.classRequirements)],
	]);

	const body = document.createDocumentFragment();
	body.appendChild(el("h3", { text: "Ingredient Breakdown" }));

	const materialEntries = (recipe.craftingMaterials || []).filter(Boolean);
	if (!materialEntries.length) {
		body.appendChild(el("p", { class: "empty-note", text: "No ingredients required." }));
		els.summaryBody.replaceChildren(body);
		return;
	}

	const list = el("ul", { class: "summary-list" });
	for (const entry of materialEntries) {
		if (isMaterialChoice(entry)) {
			const children = [el("span", { class: "choice-label", text: "Any one" })];
			entry.choices.forEach((option, index) => {
				if (index > 0) children.push(el("span", { class: "choice-or", text: "OR" }));
				children.push(buildOptionInline(option));
			});
			list.appendChild(el("li", {}, [el("span", { class: "summary-choice" }, children)]));
		} else {
			list.appendChild(el("li", {}, [buildOptionInline(entry)]));
		}
	}
	body.appendChild(list);
	els.summaryBody.replaceChildren(body);
}

function renderIngredientSummary (ingredient) {
	const usage = computeIngredientUsage(state.recipes, ingredient);
	els.primaryReading.textContent = usage.recipeCount
		? `${usage.recipeCount} readied recipe${usage.recipeCount === 1 ? "" : "s"} use${usage.recipeCount === 1 ? "s" : ""} this ingredient`
		: "Not used by any readied recipe";

	renderStatGrid([
		["Category", ingredient.category],
		["Fixed uses", String(usage.fixedCount)],
		["Choice uses", String(usage.choiceCount)],
		["Total listed amount", String(usage.totalAmount)],
	]);

	const body = document.createDocumentFragment();
	body.appendChild(el("h3", { text: "Used In Recipes" }));
	if (!usage.usages.length) {
		body.appendChild(el("p", { class: "empty-note", text: "Not used in any readied recipe yet." }));
		els.summaryBody.replaceChildren(body);
		return;
	}

	const list = el("ul", { class: "summary-list" });
	for (const entry of usage.usages) {
		const key = recipeKey(entry.recipe.item.name, entry.recipe.item.source);
		const children = [
			el("button", {
				type: "button",
				class: "summary-recipe-link",
				text: entry.recipe.item.name,
				title: `View recipe: ${entry.recipe.item.name}`,
				onclick: () => selectRecipe(key, true),
			}),
			el("span", { class: "source-tag", text: sourceLabel(entry.recipe.item.source), title: sourceTitle(entry.recipe.item.source) }),
		];
		for (const use of entry.uses) {
			children.push(el("span", { class: "material-amount", text: `${formatAmount(use.amount)}${use.isChoice ? " choice" : ""}` }));
		}
		list.appendChild(el("li", {}, children));
	}
	body.appendChild(list);
	els.summaryBody.replaceChildren(body);
}

function renderSummary () {
	if (!els.primaryReading) return;
	const selection = state.latestSelection;

	if (!selection) {
		els.primaryReading.textContent = "Nothing selected";
		renderStatGrid([]);
		els.summaryBody.replaceChildren(el("p", {
			class: "empty-note",
			text: "Select a readied recipe or ingredient to see a summary.",
		}));
		return;
	}

	if (selection.kind === "recipe") {
		const recipe = state.recipeIndex.get(selection.key);
		if (!recipe) return;
		renderRecipeSummary(recipe);
		return;
	}

	if (selection.kind === "ingredient") {
		const ingredient = state.ingredientIndex.get(selection.key);
		if (!ingredient) return;
		renderIngredientSummary(ingredient);
	}
}

/* ==========================================================
   Selection and status
   ========================================================== */

function selectRecipe (key, scrollIntoView = false) {
	const recipe = state.recipeIndex.get(key);
	if (!recipe) return;
	state.latestSelection = { kind: "recipe", key };
	updateSelectionClasses();
	renderSelection();
	renderSummary();
	if (scrollIntoView) scrollListRowIntoView(els.recipeList, key);
}

function selectIngredient (key, scrollIntoView = false) {
	const ingredient = state.ingredientIndex.get(key);
	if (!ingredient) return;
	state.latestSelection = { kind: "ingredient", key };
	updateSelectionClasses();
	renderSelection();
	renderSummary();
	if (scrollIntoView) scrollListRowIntoView(els.ingredientList, key);
}

let toolbarTimer = null;

function setToolbarStatus (message, isError = false) {
	if (!els.toolbarStatus) return;
	els.toolbarStatus.textContent = message || "";
	els.toolbarStatus.classList.toggle("is-error", Boolean(isError));
	if (toolbarTimer) clearTimeout(toolbarTimer);
	if (message) {
		toolbarTimer = setTimeout(() => {
			toolbarTimer = null;
			els.toolbarStatus.textContent = "";
			els.toolbarStatus.classList.remove("is-error");
		}, 6000);
	}
}

function updateDataSourceStatus () {
	if (!els.dataSource) return;
	const parts = [
		`Source: ${state.dataSource}`,
		`${state.recipes.length} recipe${state.recipes.length === 1 ? "" : "s"}`,
		`${state.ingredients.length} ingredient${state.ingredients.length === 1 ? "" : "s"}`,
	];
	if (state.loadNotes.length) parts.push(state.loadNotes.join(" "));
	els.dataSource.textContent = parts.join(" \u00b7 ");
	els.dataSource.classList.toggle("is-error", state.loadNotes.length > 0);
}

/* ==========================================================
   Loading and init
   ========================================================== */

async function loadCraftingData () {
	if (state.fluffDirty) {
		if (fluffSaveTimer) {
			clearTimeout(fluffSaveTimer);
			fluffSaveTimer = null;
		}
		saveFluffNow();
	}

	const previousSelection = state.latestSelection ? { ...state.latestSelection } : null;
	const notes = [];

	const [itemsResult, officialResult] = await Promise.allSettled([
		fetchJson(ITEMS_JSON_PATH),
		fetchJson(RECIPES_JSON_PATH),
	]);

	if (itemsResult.status === "fulfilled") {
		setItemsFromPayload(itemsResult.value);
	} else {
		setItemsFromPayload(null);
		notes.push("Compendium item data could not be loaded.");
		console.warn("Crafting Browser: failed to load compendium items", itemsResult.reason);
	}

	let officialRecipes = [];
	let officialCustom = [];
	if (officialResult.status === "fulfilled") {
		officialRecipes = extractRecipeArray(officialResult.value);
		officialCustom = extractCustomMaterialArray(officialResult.value);
	} else {
		notes.push("crafting-recipes.json could not be loaded (serve this page over http to read the data files).");
		console.warn("Crafting Browser: failed to load crafting-recipes.json", officialResult.reason);
	}

	const draft = readJsonLS(LS_DRAFT);
	const master = draft ? null : readJsonLS(LS_MASTER);

	let rawRecipes;
	let rawCustom;
	let sourceText;
	if (draft) {
		rawRecipes = extractRecipeArray(draft);
		rawCustom = extractCustomMaterialArray(draft);
		sourceText = "Recipe Crafter working draft";
	} else if (master) {
		rawRecipes = extractRecipeArray(master);
		rawCustom = extractCustomMaterialArray(master);
		sourceText = "Recipe Crafter committed master";
	} else {
		rawRecipes = officialRecipes;
		rawCustom = officialCustom;
		sourceText = "official crafting-recipes.json";
	}

	state.dataSource = sourceText;
	state.loadNotes = notes;

	const recipeMap = new Map();
	for (const raw of rawRecipes) {
		const recipe = normalizeRecipe(raw);
		if (!recipe) continue;
		recipeMap.set(recipeKey(recipe.item.name, recipe.item.source), recipe);
	}
	state.recipes = [...recipeMap.values()].sort(compareRecipes);
	state.recipeIndex = recipeMap;

	const customMaterials = [];
	const seenCustom = new Set();
	for (const raw of rawCustom) {
		const material = normalizeCustomMaterial(raw);
		if (!material) continue;
		const key = customMaterialKey(material.category, material.name);
		if (seenCustom.has(key)) continue;
		seenCustom.add(key);
		customMaterials.push(material);
	}
	state.customMaterials = customMaterials;

	state.fluff = loadFluffMap();
	state.fluffDirty = false;

	state.ingredients = buildIngredientCatalog(state.recipes, state.customMaterials);
	state.ingredientIndex = new Map(state.ingredients.map(ingredient => [ingredient.key, ingredient]));

	state.latestSelection = null;
	if (previousSelection) {
		if (previousSelection.kind === "recipe" && state.recipeIndex.has(previousSelection.key)) {
			state.latestSelection = previousSelection;
		} else if (previousSelection.kind === "ingredient" && state.ingredientIndex.has(previousSelection.key)) {
			state.latestSelection = previousSelection;
		}
	}

	populateCategoryFilter();
	renderRecipeList();
	renderIngredientList();
	renderSelection();
	renderSummary();
	updateDataSourceStatus();
}

function cacheEls () {
	els.dataSource = document.getElementById("data-source");
	els.toolbarStatus = document.getElementById("toolbar-status");
	els.reloadBtn = document.getElementById("btn-reload");

	els.recipeSearch = document.getElementById("recipe-search");
	els.recipeCount = document.getElementById("recipe-count");
	els.recipeList = document.getElementById("recipe-list");
	els.recipeNote = document.getElementById("recipe-note");

	els.ingredientSearch = document.getElementById("ingredient-search");
	els.ingredientCategory = document.getElementById("ingredient-category");
	els.ingredientCount = document.getElementById("ingredient-count");
	els.ingredientList = document.getElementById("ingredient-list");
	els.ingredientNote = document.getElementById("ingredient-note");

	els.selectionTitle = document.getElementById("selection-title");
	els.selectionMeta = document.getElementById("selection-meta");
	els.selectionDescription = document.getElementById("selection-description");
	els.selectionBody = document.getElementById("selection-body");

	els.primaryReading = document.getElementById("primary-reading");
	els.summaryStats = document.getElementById("summary-stats");
	els.summaryBody = document.getElementById("summary-body");
}

function wireEvents () {
	const debouncedRecipeSearch = debounce(() => {
		state.recipeSearch = els.recipeSearch.value;
		renderRecipeList();
	}, 120);
	els.recipeSearch.addEventListener("input", debouncedRecipeSearch);

	const debouncedIngredientSearch = debounce(() => {
		state.ingredientSearch = els.ingredientSearch.value;
		renderIngredientList();
	}, 120);
	els.ingredientSearch.addEventListener("input", debouncedIngredientSearch);

	els.ingredientCategory.addEventListener("change", () => {
		state.ingredientCategory = els.ingredientCategory.value;
		renderIngredientList();
	});

	els.reloadBtn.addEventListener("click", async () => {
		els.reloadBtn.disabled = true;
		await loadCraftingData();
		els.reloadBtn.disabled = false;
		setToolbarStatus("Reloaded crafting data.");
	});

	window.addEventListener("storage", event => {
		if (event.key === LS_DRAFT || event.key === LS_MASTER) {
			loadCraftingData().then(() => setToolbarStatus("Crafting data changed in another tab; reloaded."));
		}
	});

	window.addEventListener("beforeunload", () => {
		if (state.fluffDirty) saveFluffNow();
	});
}

async function init () {
	cacheEls();
	wireEvents();
	await loadCraftingData();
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
		computeRecipeSummary,
		computeIngredientUsage,
		normalizeFluffMap,
		fluffPayload,
		recipeSummaryParts,
	};
}
