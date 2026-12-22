// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

"use strict";

/* ==========================================================
   Recipe Crafter
   Author crafting recipes for compendium items and export them
   for integration into the official crafting-recipes data file.

   Data flow:
     - Compendium items are loaded from compendium/data/items.json.
     - Recipes are authored in a "working set" that is autosaved to
       localStorage so work is not lost.
     - "Commit to master" copies the working set into a separate
       master localStorage key. This is a temporary workflow until
       the official crafting-recipes data file becomes the source.
     - "Export" downloads the working set as crafting-recipes.json
       so it can be merged into the official file.
     - "Import" merges a previously exported file into the working set.

   A recipe references a compendium item by name and source. Every
   requirement field is optional; an item may have no requirements.
   ========================================================== */

// Shared crafting constants, material lists, and recipe normalization live in
// js/crafting_data.js, which must be loaded before this script.

const state = {
	items: [],
	itemIndex: new Map(),
	sourceMap: new Map(),
	toolOptions: { tools: [], artisanTools: [] },
	classOptions: [],
	customMaterials: [],
	recipes: new Map(),
	selectedKey: null,
	draft: null,
	templateSelectedKey: null,
	templateOptions: [],
	templateActiveIndex: -1,
	templateOpen: false,
	templateShowAll: false,
	rarityFilter: "any",
	searchTerm: "",
	itemsLoadFailed: false,
	activeTab: "builder",
};

const els = {};

/* ==========================================================
   Small helpers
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

function clone (value) {
	return JSON.parse(JSON.stringify(value));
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

// Built-in materials followed by any custom materials for that category.
function getAllMaterialNames (categoryId) {
	const category = getCategory(categoryId);
	const seen = new Set(category.materials.map(name => name.toLowerCase()));
	const custom = [];
	for (const material of state.customMaterials) {
		if (material.category !== category.id) continue;
		const lower = material.name.toLowerCase();
		if (seen.has(lower)) continue;
		seen.add(lower);
		custom.push(material.name);
	}
	return [...category.materials, ...custom];
}

function setCustomMaterials (list) {
	state.customMaterials = [];
	const seen = new Set();
	for (const raw of list || []) {
		const material = normalizeCustomMaterial(raw);
		if (!material) continue;
		const key = customMaterialKey(material.category, material.name);
		if (seen.has(key)) continue;
		seen.add(key);
		state.customMaterials.push(material);
	}
}

function currentCustomMaterialArray () {
	return state.customMaterials.map(material => ({
		category: material.category,
		name: material.name,
	}));
}

function customMaterialExists (categoryId, name) {
	const target = name.trim().toLowerCase();
	if (!target) return true;
	return getAllMaterialNames(categoryId).some(existing => existing.toLowerCase() === target);
}

/* ==========================================================
   Data model
   ========================================================== */

function emptyRecipe (item) {
	return {
		item: { name: item.name, source: item.source || "" },
		craftingMaterials: [],
		toolRequirements: [],
		classRequirements: [],
	};
}

function currentRecipeArray () {
	return [...state.recipes.values()].map(serializeRecipe).sort(compareRecipes);
}

function setRecipes (list) {
	state.recipes = new Map();
	for (const raw of list) {
		const recipe = normalizeRecipe(raw);
		if (!recipe) continue;
		state.recipes.set(recipeKey(recipe.item.name, recipe.item.source), recipe);
	}
}

/* ==========================================================
   Persistence
   ========================================================== */

function readJsonLS (key) {
	try {
		const raw = localStorage.getItem(key);
		if (!raw) return null;
		return JSON.parse(raw);
	} catch (err) {
		console.warn(`Recipe Crafter: could not read ${key}`, err);
		return null;
	}
}

function loadWorkingSet () {
	const draft = readJsonLS(LS_DRAFT);
	if (draft) {
		setRecipes(extractRecipeArray(draft));
		setCustomMaterials(extractCustomMaterialArray(draft));
		return "draft";
	}
	const master = readJsonLS(LS_MASTER);
	if (master) {
		setRecipes(extractRecipeArray(master));
		setCustomMaterials(extractCustomMaterialArray(master));
		return "master";
	}
	return null;
}

function workingSetPayload () {
	const payload = {
		_meta: { schemaVersion: SCHEMA_VERSION },
		craftingRecipes: currentRecipeArray(),
	};
	if (state.customMaterials.length) payload.customMaterials = currentCustomMaterialArray();
	return payload;
}

function saveDraftNow () {
	try {
		localStorage.setItem(LS_DRAFT, JSON.stringify(workingSetPayload()));
	} catch (err) {
		console.warn("Recipe Crafter: failed to save the working set", err);
	}
}

async function trySeedFromOfficialFile () {
	try {
		const response = await fetch(RECIPES_JSON_PATH, { cache: "no-cache" });
		if (!response.ok) return;
		const data = await response.json();
		const list = extractRecipeArray(data);
		const customMaterials = extractCustomMaterialArray(data);
		if (!list.length && !customMaterials.length) return;
		setRecipes(list);
		setCustomMaterials(customMaterials);
		saveDraftNow();
		setStatus(`Loaded ${state.recipes.size} recipe(s) from crafting-recipes.json.`);
	} catch (err) {
		// The official file may not exist yet; that is expected during authoring.
	}
}

/* ==========================================================
   Loading compendium items
   ========================================================== */

async function loadCompendiumItems () {
	const response = await fetch(ITEMS_JSON_PATH, { cache: "no-cache" });
	if (!response.ok) throw new Error(`HTTP ${response.status} while loading ${ITEMS_JSON_PATH}`);
	const data = await response.json();

	state.items = Array.isArray(data.item) ? data.item : [];
	state.sourceMap = new Map();
	for (const source of (data._meta && data._meta.sources) || []) {
		if (source && source.json) state.sourceMap.set(source.json, source);
	}

	state.itemIndex = new Map();
	for (const item of state.items) {
		if (!item || !item.name) continue;
		state.itemIndex.set(recipeKey(item.name, item.source), item);
	}
}

// Tool and class choices come from the same data the compendium and the
// character creator prototype use. These are best-effort: if either file
// fails to load, the rest of the crafter still works with custom entries.
async function loadCompendiumReferences () {
	const [baseResult, classResult] = await Promise.allSettled([
		fetch(ITEMS_BASE_JSON_PATH, { cache: "no-cache" }).then(response => {
			if (!response.ok) throw new Error(`HTTP ${response.status} while loading ${ITEMS_BASE_JSON_PATH}`);
			return response.json();
		}),
		fetch(CLASS_OPTIONS_JSON_PATH, { cache: "no-cache" }).then(response => {
			if (!response.ok) throw new Error(`HTTP ${response.status} while loading ${CLASS_OPTIONS_JSON_PATH}`);
			return response.json();
		}),
	]);

	let baseItems = [];
	if (baseResult.status === "fulfilled") {
		const data = baseResult.value;
		baseItems = Array.isArray(data && data.baseitem) ? data.baseitem : [];
	} else {
		console.warn("Recipe Crafter: failed to load compendium item base data", baseResult.reason);
	}

	const allItems = [...state.items, ...baseItems];
	const collectNames = typeCode => {
		const names = new Set();
		for (const item of allItems) {
			if (!item || !item.name) continue;
			if (String(item.type || "").split("|")[0] !== typeCode) continue;
			names.add(String(item.name));
		}
		return [...names].sort((a, b) => a.localeCompare(b));
	};

	state.toolOptions = {
		tools: collectNames("T"),
		artisanTools: collectNames("AT"),
	};

	// "Spellcaster" is not a class entry in the compendium, but it is a valid
	// class requirement for recipes that any spellcasting class can craft.
	const classNames = new Set(["Spellcaster"]);
	if (classResult.status === "fulfilled") {
		const list = Array.isArray(classResult.value) ? classResult.value : [];
		for (const option of list) {
			if (!option || !option.name) continue;
			const name = String(option.name).trim();
			if (name) classNames.add(name);
		}
	} else {
		console.warn("Recipe Crafter: failed to load class options", classResult.reason);
	}
	state.classOptions = [...classNames].sort((a, b) => a.localeCompare(b));
}

function allToolNames () {
	return [...new Set([...state.toolOptions.tools, ...state.toolOptions.artisanTools])];
}

// Shared grouped tool options for both the main tool selector and each option
// inside a tool requirement choice group.
function buildToolOptionNodes (selectedValue) {
	const nodes = [];
	const allNames = allToolNames();

	// Preserve a custom or imported tool that is not in the compendium lists.
	if (selectedValue && !allNames.includes(selectedValue)) {
		nodes.push(el("option", { value: selectedValue, text: `${selectedValue} (custom)` }));
	}
	if (state.toolOptions.tools.length) {
		nodes.push(el("optgroup", { label: "Tools" },
			state.toolOptions.tools.map(name => el("option", { value: name, text: name }))));
	}
	if (state.toolOptions.artisanTools.length) {
		nodes.push(el("optgroup", { label: "Artisan's Tools" },
			state.toolOptions.artisanTools.map(name => el("option", { value: name, text: name }))));
	}
	return nodes;
}

function populateRequirementSelects () {
	const toolOptions = [
		el("option", { value: "", text: "Add tool from items\u2026" }),
		...buildToolOptionNodes(""),
	];
	els.toolSelect.replaceChildren(...toolOptions);
	els.toolSelect.disabled = !state.toolOptions.tools.length && !state.toolOptions.artisanTools.length;

	const classOptions = [el("option", { value: "", text: "Add class from list\u2026" })];
	for (const name of state.classOptions) {
		classOptions.push(el("option", { value: name, text: name }));
	}
	els.classSelect.replaceChildren(...classOptions);
	els.classSelect.disabled = !state.classOptions.length;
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

/* ==========================================================
   Rendering: item picker
   ========================================================== */

function getFilteredItems () {
	const tokens = state.searchTerm.trim().toLowerCase().split(/\s+/).filter(Boolean);
	const rarity = state.rarityFilter;

	return state.items.filter(item => {
		if (rarity !== "any" && (item.rarity || "") !== rarity) return false;
		if (!tokens.length) return true;
		const haystack = `${item.name} ${item.source || ""}`.toLowerCase();
		return tokens.every(token => haystack.includes(token));
	});
}

function buildRarityOptions () {
	const rarities = new Set();
	for (const item of state.items) {
		if (item.rarity) rarities.add(item.rarity);
	}

	const ordered = [...rarities].sort((a, b) => {
		const indexA = RARITY_ORDER.indexOf(a.toLowerCase());
		const indexB = RARITY_ORDER.indexOf(b.toLowerCase());
		if (indexA !== -1 && indexB !== -1) return indexA - indexB;
		if (indexA !== -1) return -1;
		if (indexB !== -1) return 1;
		return a.localeCompare(b);
	});

	const options = [el("option", { value: "any", text: "All rarities" })];
	for (const rarity of ordered) options.push(el("option", { value: rarity, text: capitalize(rarity) }));
	els.rarity.replaceChildren(...options);
	els.rarity.value = state.rarityFilter;
}

function buildItemRow (item) {
	const key = recipeKey(item.name, item.source);
	const hasRecipe = state.recipes.has(key);
	const isSelected = state.selectedKey === key;
	const showRarity = item.rarity && item.rarity !== "none";

	const meta = el("span", { class: "item-row-meta" }, [
		showRarity ? el("span", { class: `rarity-tag rarity-${slug(item.rarity)}`, text: item.rarity }) : null,
		el("span", { class: "source-tag", text: sourceLabel(item.source), title: sourceTitle(item.source) }),
		hasRecipe ? el("span", { class: "recipe-badge", text: "recipe" }) : null,
	]);

	return el("button", {
		type: "button",
		class: "item-row" + (isSelected ? " is-selected" : "") + (hasRecipe ? " has-recipe" : ""),
		role: "option",
		"aria-selected": isSelected ? "true" : "false",
		dataset: { key },
		onclick: () => selectItem(item),
	}, [
		el("span", { class: "item-row-name", text: item.name }),
		meta,
	]);
}

function renderPicker () {
	if (!els.itemList) return;

	if (state.itemsLoadFailed) {
		els.pickerCount.textContent = "Could not load compendium items";
		els.itemList.replaceChildren(el("p", { class: "empty-note error" },
			"Unable to load compendium/data/items.json. Serve this page over http (for example, with a local static server) so the item data can be fetched."));
		return;
	}

	const items = getFilteredItems();
	els.pickerCount.textContent = state.items.length
		? `${items.length} of ${state.items.length} item${state.items.length === 1 ? "" : "s"} shown`
		: "No compendium items loaded";

	const fragment = document.createDocumentFragment();
	for (const item of items) fragment.appendChild(buildItemRow(item));
	els.itemList.replaceChildren(fragment);
}

function updatePickerSelection () {
	if (!els.itemList) return;
	for (const row of els.itemList.children) {
		const isSelected = row.dataset.key === state.selectedKey;
		row.classList.toggle("is-selected", isSelected);
		row.setAttribute("aria-selected", isSelected ? "true" : "false");
	}
}

function findPickerRow (key) {
	if (!els.itemList) return null;
	for (const row of els.itemList.children) {
		if (row.dataset.key === key) return row;
	}
	return null;
}

function scrollPickerToSelected () {
	if (!state.selectedKey) return;
	const row = findPickerRow(state.selectedKey);
	if (row) row.scrollIntoView({ block: "nearest" });
}

function markPickerRowHasRecipe (key) {
	const row = findPickerRow(key);
	if (!row || row.classList.contains("has-recipe")) return;
	row.classList.add("has-recipe");
	const meta = row.querySelector(".item-row-meta");
	if (meta && !meta.querySelector(".recipe-badge")) {
		meta.appendChild(el("span", { class: "recipe-badge", text: "recipe" }));
	}
}

function markPickerRowNoRecipe (key) {
	const row = findPickerRow(key);
	if (!row) return;
	row.classList.remove("has-recipe");
	const badge = row.querySelector(".recipe-badge");
	if (badge) badge.remove();
}

/* ==========================================================
   Rendering: editor
   ========================================================== */

function renderEditor () {
	if (!state.selectedKey || !state.draft) {
		els.editor.hidden = true;
		els.editorEmpty.hidden = false;
		return;
	}

	const item = state.itemIndex.get(state.selectedKey) || state.draft.item;

	els.editor.hidden = false;
	els.editorEmpty.hidden = true;
	els.editorTitle.textContent = item.name;

	const metaParts = [];
	if (item.rarity && item.rarity !== "none") {
		metaParts.push(el("span", { class: `rarity-tag rarity-${slug(item.rarity)}`, text: item.rarity }));
	}
	metaParts.push(el("span", { class: "source-tag", text: sourceLabel(item.source), title: sourceTitle(item.source) }));
	els.editorMeta.replaceChildren(...metaParts);

	renderMaterials();
	renderTags("tools");
	renderTags("classes");
	els.goldInput.value = state.draft.goldRequirement !== null && state.draft.goldRequirement !== undefined
		? String(state.draft.goldRequirement)
		: "";

	updateEditorChrome();
}

function updateEditorChrome () {
	const hasRecipe = Boolean(state.selectedKey && state.recipes.has(state.selectedKey));
	els.deleteRecipeBtn.hidden = !hasRecipe;
	els.saveRecipeBtn.textContent = hasRecipe ? "Update recipe" : "Add recipe";
	updateTemplateCopyState();
}

/* ==========================================================
   Recipe template copier
   ========================================================== */

function templateDisplayLabel (recipe) {
	const name = (recipe && recipe.item && recipe.item.name) || "";
	const source = recipe && recipe.item ? recipe.item.source : "";
	return source ? `${name} (${sourceLabel(source)})` : name;
}

function updateTemplateCopyState () {
	if (!els.templateSearch || !els.copyTemplateBtn) return;

	if (state.templateSelectedKey && !state.recipes.has(state.templateSelectedKey)) {
		state.templateSelectedKey = null;
		els.templateSearch.value = "";
		if (state.templateOpen) closeTemplateOptions();
	}

	const hasRecipes = state.recipes.size > 0;
	const source = state.templateSelectedKey ? state.recipes.get(state.templateSelectedKey) : null;
	els.templateSearch.disabled = !hasRecipes;
	els.templateSearch.placeholder = hasRecipes ? "Search recipe templates\u2026" : "No recipes yet";
	els.copyTemplateBtn.disabled = !source || !state.draft;
	els.copyTemplateBtn.title = source
		? `Copy requirements from ${templateDisplayLabel(source)}`
		: "Select a recipe template first";
}

function renderTemplateOptions () {
	if (!els.templateOptions || !els.templateSearch) return;

	const recipes = [...state.recipes.values()].sort(compareRecipes);
	const selected = state.templateSelectedKey ? state.recipes.get(state.templateSelectedKey) : null;
	const selectedLabel = selected ? templateDisplayLabel(selected) : "";
	let query = els.templateSearch.value;
	// When a recipe is selected and the field shows its label, focusing the
	// field should show the full recipe list rather than filtering to that one item.
	if (state.templateShowAll && selected && query === selectedLabel) query = "";

	const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
	const matches = recipes.filter(recipe => {
		if (!tokens.length) return true;
		const source = recipe.item.source || "";
		const haystack = [
			recipe.item.name,
			source,
			sourceLabel(source),
			sourceTitle(source),
		].join(" ").toLowerCase();
		return tokens.every(token => haystack.includes(token));
	});

	state.templateOptions = matches.map(recipe => recipeKey(recipe.item.name, recipe.item.source));
	if (state.templateActiveIndex >= state.templateOptions.length) {
		state.templateActiveIndex = state.templateOptions.length - 1;
	}

	const fragment = document.createDocumentFragment();
	if (!matches.length) {
		fragment.appendChild(el("p", {
			class: "template-options-empty",
			text: recipes.length ? "No matching recipes." : "No recipes to copy yet.",
		}));
	} else {
		matches.forEach((recipe, index) => {
			const key = state.templateOptions[index];
			const isSelected = key === state.templateSelectedKey;
			const optionId = `template-option-${index}`;
			fragment.appendChild(el("button", {
				type: "button",
				id: optionId,
				class: "template-option"
					+ (isSelected ? " is-selected" : "")
					+ (index === state.templateActiveIndex ? " is-active" : ""),
				role: "option",
				"aria-selected": isSelected ? "true" : "false",
				tabindex: "-1",
				dataset: { key },
				onmousedown: event => event.preventDefault(),
				onclick: () => selectTemplateRecipe(key),
			}, [
				el("span", { class: "template-option-name", text: recipe.item.name }),
				el("span", {
					class: "template-option-meta",
					text: recipe.item.source ? sourceLabel(recipe.item.source) : "(no source)",
				}),
			]));
		});
	}
	els.templateOptions.replaceChildren(fragment);

	if (state.templateActiveIndex >= 0 && state.templateOptions.length) {
		els.templateSearch.setAttribute("aria-activedescendant", `template-option-${state.templateActiveIndex}`);
		const activeNode = els.templateOptions.querySelector(`#template-option-${state.templateActiveIndex}`);
		if (activeNode) activeNode.scrollIntoView({ block: "nearest" });
	} else {
		els.templateSearch.removeAttribute("aria-activedescendant");
	}
}

function openTemplateOptions (showAll = false) {
	if (!els.templateOptions || !els.templateSearch) return;
	state.templateOpen = true;
	state.templateShowAll = showAll;
	els.templateOptions.hidden = false;
	els.templateSearch.setAttribute("aria-expanded", "true");
	renderTemplateOptions();
}

function closeTemplateOptions () {
	if (!els.templateOptions || !els.templateSearch) return;
	state.templateOpen = false;
	state.templateActiveIndex = -1;
	els.templateOptions.hidden = true;
	els.templateSearch.setAttribute("aria-expanded", "false");
	els.templateSearch.removeAttribute("aria-activedescendant");
}

function setTemplateActiveIndex (index) {
	state.templateActiveIndex = index;
	if (!els.templateOptions || !els.templateSearch) return;
	const optionNodes = [...els.templateOptions.querySelectorAll(".template-option")];
	optionNodes.forEach((node, nodeIndex) => {
		node.classList.toggle("is-active", nodeIndex === index);
	});
	if (index >= 0 && optionNodes[index]) {
		els.templateSearch.setAttribute("aria-activedescendant", optionNodes[index].id);
		optionNodes[index].scrollIntoView({ block: "nearest" });
	} else {
		els.templateSearch.removeAttribute("aria-activedescendant");
	}
}

function selectTemplateRecipe (key) {
	const recipe = state.recipes.get(key);
	if (!recipe) return;
	state.templateSelectedKey = key;
	els.templateSearch.value = templateDisplayLabel(recipe);
	closeTemplateOptions();
	updateTemplateCopyState();
}

function refreshTemplatePicker () {
	if (!els.templateSearch) return;
	updateTemplateCopyState();
	if (state.templateOpen) renderTemplateOptions();
}

function copyTemplateSelections () {
	if (!state.draft) return;
	const source = state.templateSelectedKey ? state.recipes.get(state.templateSelectedKey) : null;
	if (!source) {
		setStatus("Select a recipe template to copy first.", true);
		updateTemplateCopyState();
		return;
	}

	const copied = normalizeRecipe({
		item: clone(state.draft.item),
		craftingMaterials: clone(source.craftingMaterials || []),
		toolRequirements: clone(source.toolRequirements || []),
		goldRequirement: source.goldRequirement,
		classRequirements: clone(source.classRequirements || []),
	});
	if (!copied) return;

	const targetName = state.draft.item.name;
	state.draft = copied;
	renderEditor();
	onDraftEdited();
	setStatus(`Copied recipe template from ${source.item.name} to ${targetName}.`);
}

function defaultMaterialOption (categoryId = MATERIAL_CATEGORIES[0].id, preferredName) {
	const names = getAllMaterialNames(categoryId);
	const name = preferredName && names.includes(preferredName) ? preferredName : names[0];
	return { category: categoryId, name, amount: 1 };
}

// Prefer another material from the same category so a new choice starts with
// two distinct options when one is available.
function defaultMaterialChoiceOption (group) {
	const existing = (group && group.choices) || [];
	const categories = existing.length
		? [...new Set(existing.map(option => option.category))]
		: [MATERIAL_CATEGORIES[0].id];

	for (const categoryId of categories) {
		const names = getAllMaterialNames(categoryId);
		const used = new Set(existing.filter(option => option.category === categoryId).map(option => option.name));
		const name = names.find(candidate => !used.has(candidate));
		if (name) return { category: categoryId, name, amount: 1 };
	}

	return defaultMaterialOption();
}

function defaultMaterialChoiceOptions () {
	const group = { choices: [] };
	const first = defaultMaterialChoiceOption(group);
	group.choices.push(first);
	const second = defaultMaterialChoiceOption(group);
	return [first, second];
}

function renderMaterials () {
	const materials = state.draft.craftingMaterials || (state.draft.craftingMaterials = []);
	els.materialsList.replaceChildren();
	materials.forEach((material, index) => {
		els.materialsList.appendChild(isMaterialChoice(material)
			? buildMaterialChoiceRow(material, index)
			: buildMaterialRow(material, index));
	});

	const atMax = materials.length >= MAX_MATERIALS;
	const maxTitle = atMax ? `Maximum ${MAX_MATERIALS} material entries` : "";
	els.addMaterialBtn.disabled = atMax;
	els.addMaterialChoiceBtn.disabled = atMax;
	els.addMaterialBtn.title = maxTitle;
	els.addMaterialChoiceBtn.title = maxTitle;
}

function buildMaterialRow (material, index) {
	return el("div", { class: "material-row" }, [
		...buildMaterialOptionFields(material),
		el("button", {
			type: "button",
			class: "icon-btn danger",
			title: "Remove material",
			"aria-label": "Remove material",
			text: "\u00d7",
			onclick: () => {
				state.draft.craftingMaterials.splice(index, 1);
				renderMaterials();
				onDraftEdited();
			},
		}),
	]);
}

function buildMaterialChoiceRow (group, groupIndex) {
	const optionsWrap = el("div", { class: "material-choice-options" });
	group.choices.forEach((option, optionIndex) => {
		if (optionIndex > 0) optionsWrap.appendChild(el("span", { class: "choice-or", text: "OR" }));
		optionsWrap.appendChild(buildMaterialChoiceOptionRow(group, option, optionIndex));
	});

	return el("div", {
		class: "material-choice-group",
		role: "group",
		"aria-label": "Material choice, any one",
	}, [
		el("div", { class: "material-choice-header" }, [
			el("span", { class: "choice-label", text: "Choice (any one)" }),
			el("button", {
				type: "button",
				class: "icon-btn danger",
				title: "Remove material choice",
				"aria-label": "Remove material choice",
				text: "\u00d7",
				onclick: () => {
					state.draft.craftingMaterials.splice(groupIndex, 1);
					renderMaterials();
					onDraftEdited();
				},
			}),
		]),
		optionsWrap,
		el("button", {
			type: "button",
			class: "small",
			text: "+ Add option",
			onclick: () => {
				group.choices.push(defaultMaterialChoiceOption(group));
				renderMaterials();
				onDraftEdited();
			},
		}),
	]);
}

function buildMaterialChoiceOptionRow (group, option, optionIndex) {
	const children = [...buildMaterialOptionFields(option)];
	if (group.choices.length > 2) {
		children.push(el("button", {
			type: "button",
			class: "icon-btn danger",
			title: "Remove option",
			"aria-label": "Remove material choice option",
			text: "\u00d7",
			onclick: () => {
				group.choices.splice(optionIndex, 1);
				renderMaterials();
				onDraftEdited();
			},
		}));
	}
	return el("div", { class: "material-row" }, children);
}

function buildMaterialOptionFields (material) {
	const categorySelect = el("select", {
		"aria-label": "Material category",
		onchange: event => {
			material.category = event.target.value;
			const names = getAllMaterialNames(material.category);
			material.name = names[0];
			nameSelect.replaceChildren(...names.map(name => el("option", { value: name, text: name })));
			nameSelect.value = material.name;
			if (material.category === MATERIA_CATEGORY_ID) {
				if (!material.grade || !MATERIA_GRADES.includes(material.grade)) material.grade = MATERIA_GRADES[0];
				gradeSelect.value = material.grade;
			} else {
				delete material.grade;
			}
			gradeField.hidden = material.category !== MATERIA_CATEGORY_ID;
			onDraftEdited();
		},
	}, MATERIAL_CATEGORIES.map(category => el("option", { value: category.id, text: category.id })));

	if (!MATERIAL_CATEGORIES.some(category => category.id === material.category)) {
		material.category = MATERIAL_CATEGORIES[0].id;
	}
	categorySelect.value = material.category;

	const names = getAllMaterialNames(material.category);
	// Preserve a material name that is no longer in the list (for example a
	// removed custom material) so existing recipes are not silently rewritten.
	if (material.name && !names.includes(material.name)) names.push(material.name);
	if (!material.name) material.name = names[0];

	const nameSelect = el("select", {
		"aria-label": "Material",
		onchange: event => {
			material.name = event.target.value;
			onDraftEdited();
		},
	}, names.map(name => el("option", { value: name, text: name })));
	nameSelect.value = material.name;

	if (material.category === MATERIA_CATEGORY_ID) {
		if (!material.grade || !MATERIA_GRADES.includes(material.grade)) material.grade = MATERIA_GRADES[0];
	} else {
		delete material.grade;
	}

	const gradeSelect = el("select", {
		"aria-label": "Materia grade",
		onchange: event => {
			material.grade = event.target.value;
			onDraftEdited();
		},
	}, MATERIA_GRADES.map(grade => el("option", { value: grade, text: grade })));
	gradeSelect.value = material.grade || MATERIA_GRADES[0];

	const gradeField = el("label", { class: "material-field grade-field" }, [
		el("span", { text: "Grade" }),
		gradeSelect,
	]);
	gradeField.hidden = material.category !== MATERIA_CATEGORY_ID;

	const amountInput = el("input", {
		type: "number",
		min: "1",
		step: "1",
		class: "amount-input",
		value: String(material.amount || 1),
		"aria-label": "Amount",
		oninput: event => {
			material.amount = normalizeAmount(event.target.value);
			onDraftEdited();
		},
	});

	return [
		el("label", { class: "material-field" }, [el("span", { text: "Category" }), categorySelect]),
		el("label", { class: "material-field grow" }, [el("span", { text: "Material" }), nameSelect]),
		gradeField,
		el("label", { class: "material-field amount-field" }, [el("span", { text: "Amount" }), amountInput]),
	];
}

function renderTags (kind) {
	const isTools = kind === "tools";
	const wrap = isTools ? els.toolsTags : els.classesTags;
	const values = isTools
		? (state.draft.toolRequirements || (state.draft.toolRequirements = []))
		: (state.draft.classRequirements || (state.draft.classRequirements = []));

	wrap.replaceChildren();
	if (!values.length) {
		wrap.appendChild(el("span", { class: "tags-empty", text: "None" }));
		return;
	}

	values.forEach((value, index) => {
		if (isTools && isToolChoice(value)) {
			wrap.appendChild(buildToolChoiceGroup(value, index, values));
			return;
		}
		if (typeof value !== "string") return;

		wrap.appendChild(el("span", { class: "tag" }, [
			el("span", { text: value }),
			el("button", {
				type: "button",
				class: "tag-remove",
				title: `Remove ${value}`,
				"aria-label": `Remove ${value}`,
				text: "\u00d7",
				onclick: () => {
					values.splice(index, 1);
					renderTags(kind);
					onDraftEdited();
				},
			}),
		]));
	});
}

function nextUnusedToolName (existingChoices) {
	const used = new Set((existingChoices || [])
		.map(value => String(value).trim().toLowerCase())
		.filter(Boolean));
	return allToolNames().find(name => !used.has(name.toLowerCase())) || "";
}

function defaultToolChoiceOptions () {
	const names = allToolNames();
	const first = names[0] || "";
	const second = names.find(name => name !== first) || "";
	return [first, second];
}

function buildToolChoiceGroup (entry, index, values) {
	const optionsWrap = el("div", { class: "tool-choice-options" });
	entry.choices.forEach((choice, choiceIndex) => {
		if (choiceIndex > 0) optionsWrap.appendChild(el("span", { class: "choice-or", text: "OR" }));

		const selectOptions = [];
		if (!choice) selectOptions.push(el("option", { value: "", text: "Select a tool\u2026" }));
		selectOptions.push(...buildToolOptionNodes(choice));

		const select = el("select", {
			"aria-label": `Tool choice option ${choiceIndex + 1}`,
			onchange: event => {
				entry.choices[choiceIndex] = event.target.value;
				onDraftEdited();
			},
		}, selectOptions);
		select.value = choice || "";

		const optionChildren = [select];
		if (entry.choices.length > 2) {
			optionChildren.push(el("button", {
				type: "button",
				class: "icon-btn danger",
				title: "Remove option",
				"aria-label": "Remove tool choice option",
				text: "\u00d7",
				onclick: () => {
					entry.choices.splice(choiceIndex, 1);
					renderTags("tools");
					onDraftEdited();
				},
			}));
		}
		optionsWrap.appendChild(el("div", { class: "tool-choice-option" }, optionChildren));
	});

	return el("div", {
		class: "tool-choice-group",
		role: "group",
		"aria-label": "Tool choice, any one",
	}, [
		el("div", { class: "tool-choice-header" }, [
			el("span", { class: "choice-label", text: "Choice (any one)" }),
			el("button", {
				type: "button",
				class: "icon-btn danger",
				title: "Remove tool choice",
				"aria-label": "Remove tool choice",
				text: "\u00d7",
				onclick: () => {
					values.splice(index, 1);
					renderTags("tools");
					onDraftEdited();
				},
			}),
		]),
		optionsWrap,
		el("button", {
			type: "button",
			class: "small",
			text: "+ Add option",
			onclick: () => {
				const next = nextUnusedToolName(entry.choices);
				if (!next) {
					setStatus("All available tools are already used in this choice.", true);
					return;
				}
				entry.choices.push(next);
				renderTags("tools");
				onDraftEdited();
			},
		}),
	]);
}

function addToolChoice () {
	if (!state.draft) return;
	const values = state.draft.toolRequirements || (state.draft.toolRequirements = []);
	values.push({ choices: defaultToolChoiceOptions() });
	renderTags("tools");
	onDraftEdited();
}

function addTagValue (kind, rawValue) {
	if (!state.draft) return;
	const value = rawValue.trim();
	if (!value) return;

	const values = kind === "tools"
		? (state.draft.toolRequirements || (state.draft.toolRequirements = []))
		: (state.draft.classRequirements || (state.draft.classRequirements = []));

	if (values.includes(value)) return;
	values.push(value);
	renderTags(kind);
	onDraftEdited();
}

function addTag (kind) {
	if (!state.draft) return;
	const input = kind === "tools" ? els.toolInput : els.classInput;
	const value = input.value.trim();
	if (!value) return;
	addTagValue(kind, value);
	input.value = "";
}

function addMaterial () {
	if (!state.draft) return;
	const materials = state.draft.craftingMaterials || (state.draft.craftingMaterials = []);
	if (materials.length >= MAX_MATERIALS) return;
	materials.push(defaultMaterialOption());
	renderMaterials();
	onDraftEdited();
}

function addMaterialChoice () {
	if (!state.draft) return;
	const materials = state.draft.craftingMaterials || (state.draft.craftingMaterials = []);
	if (materials.length >= MAX_MATERIALS) return;
	materials.push({ choices: defaultMaterialChoiceOptions() });
	renderMaterials();
	onDraftEdited();
}

function onGoldInput () {
	if (!state.draft) return;
	const raw = els.goldInput.value.trim();
	if (raw === "") {
		delete state.draft.goldRequirement;
		onDraftEdited();
		return;
	}
	const gold = Number(raw);
	if (!Number.isFinite(gold) || gold < 0) return;
	state.draft.goldRequirement = gold;
	onDraftEdited();
}

/* ==========================================================
   Selection and draft commits
   ========================================================== */

function selectItem (item) {
	const key = recipeKey(item.name, item.source);
	state.selectedKey = key;
	const existing = state.recipes.get(key);
	state.draft = existing ? clone(existing) : emptyRecipe(item);
	renderEditor();
	updatePickerSelection();
}

function selectRecipe (recipe) {
	const key = recipeKey(recipe.item.name, recipe.item.source);
	state.selectedKey = key;
	state.draft = clone(recipe);
	renderEditor();
	updatePickerSelection();
	scrollPickerToSelected();
}

function onDraftEdited () {
	commitDraft();
}

function commitDraft () {
	if (!state.draft || !state.selectedKey) return;
	state.recipes.set(state.selectedKey, clone(state.draft));
	scheduleAutosave();
	scheduleRecipesRender();
	markPickerRowHasRecipe(state.selectedKey);
	updateEditorChrome();
}

let autosaveTimer = null;
let recipesRenderTimer = null;

function scheduleAutosave () {
	if (autosaveTimer) clearTimeout(autosaveTimer);
	autosaveTimer = setTimeout(() => {
		autosaveTimer = null;
		saveDraftNow();
		updateStatus();
	}, 200);
}

function scheduleRecipesRender () {
	if (recipesRenderTimer) return;
	recipesRenderTimer = setTimeout(() => {
		recipesRenderTimer = null;
		renderRecipesList();
	}, 150);
}

/* ==========================================================
   Rendering: authored recipes
   ========================================================== */

function renderRecipesList () {
	if (!els.recipesList) return;
	els.recipesList.replaceChildren();

	const recipes = [...state.recipes.values()].sort(compareRecipes);
	els.recipesCount.textContent = String(recipes.length);
	refreshTemplatePicker();

	if (!recipes.length) {
		els.recipesList.appendChild(el("p", { class: "empty-note", text: "No recipes yet. Select an item and add requirements to begin." }));
		return;
	}

	const fragment = document.createDocumentFragment();
	for (const recipe of recipes) fragment.appendChild(buildRecipeRow(recipe));
	els.recipesList.replaceChildren(fragment);
}

function buildRecipeRow (recipe) {
	const key = recipeKey(recipe.item.name, recipe.item.source);
	const item = state.itemIndex.get(key) || recipe.item;
	const showRarity = item.rarity && item.rarity !== "none";

	const summary = [];
	const materialEntries = (recipe.craftingMaterials || []).filter(Boolean);
	const materialCount = materialEntries.length;
	if (materialCount) {
		const materialChoices = materialEntries.filter(isMaterialChoice).length;
		const choiceNote = materialChoices ? ` (${materialChoices} choice${materialChoices === 1 ? "" : "s"})` : "";
		summary.push(`${materialCount} material${materialCount === 1 ? "" : "s"}${choiceNote}`);
	}
	if (recipe.goldRequirement !== null && recipe.goldRequirement !== undefined) summary.push(`${recipe.goldRequirement} gp`);
	const toolEntries = (recipe.toolRequirements || []).filter(Boolean);
	const toolCount = toolEntries.length;
	if (toolCount) {
		const toolChoices = toolEntries.filter(isToolChoice).length;
		const choiceNote = toolChoices ? ` (${toolChoices} choice${toolChoices === 1 ? "" : "s"})` : "";
		summary.push(`${toolCount} tool${toolCount === 1 ? "" : "s"}${choiceNote}`);
	}
	const classCount = (recipe.classRequirements || []).length;
	if (classCount) summary.push(`${classCount} class${classCount === 1 ? "" : "es"}`);
	if (!summary.length) summary.push("No requirements");

	const titleParts = [el("span", { class: "recipe-row-name", text: item.name })];
	if (showRarity) titleParts.push(el("span", { class: `rarity-tag rarity-${slug(item.rarity)}`, text: item.rarity }));
	titleParts.push(el("span", { class: "source-tag", text: sourceLabel(item.source), title: sourceTitle(item.source) }));

	return el("div", { class: "recipe-row" }, [
		el("div", { class: "recipe-row-main" }, [
			el("div", { class: "recipe-row-title" }, titleParts),
			el("div", { class: "recipe-row-summary", text: summary.join(" \u00b7 ") }),
		]),
		el("div", { class: "recipe-row-actions" }, [
			el("button", { type: "button", class: "small", text: "Edit", onclick: () => selectRecipe(recipe) }),
			el("button", { type: "button", class: "small danger", text: "Remove", onclick: () => removeRecipe(recipe) }),
		]),
	]);
}

function removeRecipe (recipe) {
	const key = recipeKey(recipe.item.name, recipe.item.source);
	state.recipes.delete(key);

	if (state.selectedKey === key) {
		state.draft = emptyRecipe(state.itemIndex.get(key) || recipe.item);
		renderEditor();
	}

	markPickerRowNoRecipe(key);
	renderRecipesList();
	scheduleAutosave();
	setStatus(`Removed recipe for ${recipe.item.name}.`);
}

/* ==========================================================
   Custom materials
   ========================================================== */

function populateCustomMaterialCategories () {
	els.customCategory.replaceChildren(
		...MATERIAL_CATEGORIES.map(category => el("option", { value: category.id, text: category.id }))
	);
}

function renderCustomMaterials () {
	if (!els.customMaterialsList) return;
	els.customMaterialsCount.textContent = String(state.customMaterials.length);

	if (!state.customMaterials.length) {
		els.customMaterialsList.replaceChildren(el("p", {
			class: "empty-note",
			text: "No custom materials yet. Add one above and it will be appended to that category in the recipe material dropdowns.",
		}));
		return;
	}

	const fragment = document.createDocumentFragment();
	for (const material of state.customMaterials) {
		fragment.appendChild(el("div", { class: "custom-material-row" }, [
			el("div", { class: "custom-material-row-main" }, [
				el("span", { class: "custom-material-name", text: material.name }),
				el("span", { class: "category-tag", text: material.category }),
				el("span", { class: "custom-tag", text: "custom" }),
			]),
			el("button", {
				type: "button",
				class: "small danger",
				text: "Remove",
				"aria-label": `Remove custom material ${material.name}`,
				onclick: () => removeCustomMaterial(material),
			}),
		]));
	}
	els.customMaterialsList.replaceChildren(fragment);
}

function addCustomMaterial (event) {
	event.preventDefault();
	const categoryId = getCategory(els.customCategory.value).id;
	const name = els.customName.value.trim();

	if (!name) {
		setStatus("Enter a name for the custom material.", true);
		els.customName.focus();
		return;
	}
	if (name.length > MAX_CUSTOM_MATERIAL_NAME_LENGTH) {
		setStatus(`Custom material names cannot exceed ${MAX_CUSTOM_MATERIAL_NAME_LENGTH} characters.`, true);
		return;
	}
	if (customMaterialExists(categoryId, name)) {
		setStatus(`"${name}" already exists in ${categoryId}.`, true);
		return;
	}

	state.customMaterials.push({ category: categoryId, name });
	els.customName.value = "";
	saveDraftNow();
	renderCustomMaterials();
	if (state.draft) renderMaterials();
	updateStatus();
	setStatus(`Added custom material "${name}" to ${categoryId}.`);
}

function removeCustomMaterial (material) {
	const key = customMaterialKey(material.category, material.name);
	const index = state.customMaterials.findIndex(entry => customMaterialKey(entry.category, entry.name) === key);
	if (index === -1) return;

	const [removed] = state.customMaterials.splice(index, 1);
	saveDraftNow();
	renderCustomMaterials();
	if (state.draft) renderMaterials();
	updateStatus();
	setStatus(`Removed custom material "${removed.name}" from ${removed.category}.`);
}

/* ==========================================================
   Import / export / master
   ========================================================== */

function exportRecipes () {
	const payload = {
		_meta: {
			schemaVersion: SCHEMA_VERSION,
			exportedAt: new Date().toISOString(),
			count: state.recipes.size,
		},
		craftingRecipes: currentRecipeArray(),
	};
	if (state.customMaterials.length) payload.customMaterials = currentCustomMaterialArray();

	const blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = "crafting-recipes.json";
	document.body.appendChild(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
	setStatus(`Exported ${state.recipes.size} recipe(s) to crafting-recipes.json.`);
}

async function importRecipes (file) {
	let payload;
	try {
		payload = JSON.parse(await file.text());
	} catch (err) {
		setStatus("Import failed: the file is not valid JSON.", true);
		return;
	}

	const list = extractRecipeArray(payload);
	const customList = extractCustomMaterialArray(payload);
	if (!list.length && !customList.length) {
		setStatus("Import failed: no recipes or custom materials were found in the file.", true);
		return;
	}

	let added = 0;
	let updated = 0;
	let skipped = 0;

	for (const raw of list) {
		const recipe = normalizeRecipe(raw);
		if (!recipe) {
			skipped++;
			continue;
		}
		const key = recipeKey(recipe.item.name, recipe.item.source);
		if (state.recipes.has(key)) updated++;
		else added++;
		state.recipes.set(key, recipe);
	}

	let addedCustom = 0;
	for (const raw of customList) {
		const material = normalizeCustomMaterial(raw);
		if (!material) continue;
		const key = customMaterialKey(material.category, material.name);
		if (state.customMaterials.some(entry => customMaterialKey(entry.category, entry.name) === key)) continue;
		if (customMaterialExists(material.category, material.name)) continue;
		state.customMaterials.push(material);
		addedCustom++;
	}

	saveDraftNow();
	refreshEditorDraft();
	renderPicker();
	renderRecipesList();
	renderCustomMaterials();
	updateStatus();
	const customNote = addedCustom ? `, ${addedCustom} custom material(s) added` : "";
	setStatus(`Imported ${added + updated} recipe(s): ${added} new, ${updated} updated${skipped ? `, ${skipped} skipped` : ""}${customNote}.`);
}

// Re-sync the open editor with the working set after an external change
// (e.g. an import) so the fields reflect the current recipe.
function refreshEditorDraft () {
	if (!state.selectedKey || !state.draft) return;
	const existing = state.recipes.get(state.selectedKey);
	state.draft = existing ? clone(existing) : emptyRecipe(state.draft.item);
	renderEditor();
}

function commitToMaster () {
	try {
		localStorage.setItem(LS_MASTER, JSON.stringify(workingSetPayload()));
	} catch (err) {
		setStatus(`Could not commit to master: ${err.message}`, true);
		return;
	}
	updateStatus();
	const customCount = state.customMaterials.length;
	setStatus(`Committed ${state.recipes.size} recipe(s)${customCount ? ` and ${customCount} custom material(s)` : ""} to master.`);
}

function loadMaster () {
	const master = readJsonLS(LS_MASTER);
	if (!master) {
		setStatus("No master saved yet. Use 'Commit to master' first.", true);
		return;
	}
	if (!window.confirm("Replace the current working set with the committed master version?")) return;

	setRecipes(extractRecipeArray(master));
	setCustomMaterials(extractCustomMaterialArray(master));
	state.selectedKey = null;
	state.draft = null;
	saveDraftNow();
	renderEditor();
	renderPicker();
	renderRecipesList();
	renderCustomMaterials();
	updateStatus();
	setStatus("Loaded the working set from master.");
}

function clearWorkingSet () {
	if (!window.confirm("Clear the entire working set (recipes and custom materials)? The committed master is not affected until you commit again.")) return;

	state.recipes.clear();
	state.customMaterials = [];
	state.selectedKey = null;
	state.draft = null;
	saveDraftNow();
	renderEditor();
	renderPicker();
	renderRecipesList();
	renderCustomMaterials();
	updateStatus();
	setStatus("Working set cleared.");
}

/* ==========================================================
   Status
   ========================================================== */

let statusTimer = null;

function setStatus (message, isError = false) {
	if (!els.toolbarStatus) return;
	els.toolbarStatus.textContent = message || "";
	els.toolbarStatus.classList.toggle("is-error", Boolean(isError));
	if (statusTimer) clearTimeout(statusTimer);
	if (message) {
		statusTimer = setTimeout(() => {
			els.toolbarStatus.textContent = "";
			els.toolbarStatus.classList.remove("is-error");
		}, 8000);
	}
}

function stateSignature (recipes, customMaterials) {
	return recipeSignature({ recipes, customMaterials });
}

function updateStatus () {
	if (!els.syncStatus) return;

	const workingSignature = stateSignature(currentRecipeArray(), currentCustomMaterialArray());
	const master = readJsonLS(LS_MASTER);

	let syncText;
	if (!master) {
		syncText = "no master committed yet";
	} else {
		const masterRecipes = extractRecipeArray(master)
			.map(normalizeRecipe)
			.filter(Boolean)
			.map(serializeRecipe)
			.sort(compareRecipes);
		const masterCustom = extractCustomMaterialArray(master)
			.map(normalizeCustomMaterial)
			.filter(Boolean)
			.map(material => ({ category: material.category, name: material.name }));
		syncText = stateSignature(masterRecipes, masterCustom) === workingSignature
			? "in sync with master"
			: "unsaved changes vs master";
	}

	const customCount = state.customMaterials.length;
	const customPart = customCount ? ` \u00b7 ${customCount} custom material${customCount === 1 ? "" : "s"}` : "";
	els.syncStatus.textContent = `Working set: ${state.recipes.size} recipe${state.recipes.size === 1 ? "" : "s"}${customPart} \u00b7 ${syncText}`;
}

/* ==========================================================
   Tabs
   ========================================================== */

function selectTab (tabName) {
	const isBuilder = tabName !== "custom-materials";
	state.activeTab = isBuilder ? "builder" : "custom-materials";

	const builderTab = els.tabBuilder;
	const customTab = els.tabCustom;
	builderTab.classList.toggle("is-active", isBuilder);
	builderTab.setAttribute("aria-selected", isBuilder ? "true" : "false");
	builderTab.tabIndex = isBuilder ? 0 : -1;
	customTab.classList.toggle("is-active", !isBuilder);
	customTab.setAttribute("aria-selected", isBuilder ? "false" : "true");
	customTab.tabIndex = isBuilder ? -1 : 0;

	els.builderPanel.hidden = !isBuilder;
	els.customMaterialsPanel.hidden = isBuilder;
}

/* ==========================================================
   Wiring and init
   ========================================================== */

function cacheEls () {
	els.search = document.getElementById("item-search");
	els.rarity = document.getElementById("rarity-filter");
	els.pickerCount = document.getElementById("picker-count");
	els.itemList = document.getElementById("item-list");

	els.editorEmpty = document.getElementById("editor-empty");
	els.editor = document.getElementById("editor");
	els.editorTitle = document.getElementById("editor-title");
	els.editorMeta = document.getElementById("editor-meta");
	els.saveRecipeBtn = document.getElementById("btn-save-recipe");
	els.deleteRecipeBtn = document.getElementById("btn-delete-recipe");
	els.templatePicker = document.getElementById("template-picker");
	els.templateSearch = document.getElementById("template-search");
	els.templateOptions = document.getElementById("template-options");
	els.copyTemplateBtn = document.getElementById("btn-copy-template");

	els.materialsList = document.getElementById("materials-list");
	els.addMaterialBtn = document.getElementById("btn-add-material");
	els.addMaterialChoiceBtn = document.getElementById("btn-add-material-choice");

	els.toolsTags = document.getElementById("tools-tags");
	els.toolSelect = document.getElementById("tool-select");
	els.toolInput = document.getElementById("tool-input");
	els.addToolBtn = document.getElementById("btn-add-tool");
	els.addToolChoiceBtn = document.getElementById("btn-add-tool-choice");

	els.goldInput = document.getElementById("gold-input");

	els.classesTags = document.getElementById("classes-tags");
	els.classSelect = document.getElementById("class-select");
	els.classInput = document.getElementById("class-input");
	els.addClassBtn = document.getElementById("btn-add-class");

	els.recipesList = document.getElementById("recipes-list");
	els.recipesCount = document.getElementById("recipes-count");

	els.tabBuilder = document.getElementById("tab-builder");
	els.tabCustom = document.getElementById("tab-custom-materials");
	els.builderPanel = document.getElementById("tab-panel-builder");
	els.customMaterialsPanel = document.getElementById("tab-panel-custom-materials");

	els.customMaterialForm = document.getElementById("custom-material-form");
	els.customCategory = document.getElementById("custom-material-category");
	els.customName = document.getElementById("custom-material-name");
	els.customMaterialsList = document.getElementById("custom-materials-list");
	els.customMaterialsCount = document.getElementById("custom-materials-count");

	els.importBtn = document.getElementById("btn-import");
	els.fileImport = document.getElementById("file-import");
	els.exportBtn = document.getElementById("btn-export");
	els.commitBtn = document.getElementById("btn-commit");
	els.loadMasterBtn = document.getElementById("btn-load-master");
	els.clearBtn = document.getElementById("btn-clear");

	els.syncStatus = document.getElementById("sync-status");
	els.toolbarStatus = document.getElementById("toolbar-status");
}

function wireEvents () {
	els.search.addEventListener("input", debounce(() => {
		state.searchTerm = els.search.value;
		renderPicker();
	}, 150));

	els.rarity.addEventListener("change", () => {
		state.rarityFilter = els.rarity.value;
		renderPicker();
	});

	els.addMaterialBtn.addEventListener("click", addMaterial);
	els.addMaterialChoiceBtn.addEventListener("click", addMaterialChoice);

	els.addToolBtn.addEventListener("click", () => addTag("tools"));
	els.toolInput.addEventListener("keydown", event => {
		if (event.key === "Enter") {
			event.preventDefault();
			addTag("tools");
		}
	});
	els.toolSelect.addEventListener("change", () => {
		const value = els.toolSelect.value;
		els.toolSelect.value = "";
		if (value) addTagValue("tools", value);
	});
	els.addToolChoiceBtn.addEventListener("click", addToolChoice);

	els.addClassBtn.addEventListener("click", () => addTag("classes"));
	els.classInput.addEventListener("keydown", event => {
		if (event.key === "Enter") {
			event.preventDefault();
			addTag("classes");
		}
	});
	els.classSelect.addEventListener("change", () => {
		const value = els.classSelect.value;
		els.classSelect.value = "";
		if (value) addTagValue("classes", value);
	});

	els.customMaterialForm.addEventListener("submit", addCustomMaterial);

	els.tabBuilder.addEventListener("click", () => selectTab("builder"));
	els.tabCustom.addEventListener("click", () => selectTab("custom-materials"));
	els.tabBuilder.addEventListener("keydown", event => {
		if (event.key === "ArrowRight") {
			selectTab("custom-materials");
			els.tabCustom.focus();
		}
	});
	els.tabCustom.addEventListener("keydown", event => {
		if (event.key === "ArrowLeft") {
			selectTab("builder");
			els.tabBuilder.focus();
		}
	});

	els.goldInput.addEventListener("input", onGoldInput);

	els.saveRecipeBtn.addEventListener("click", () => {
		commitDraft();
		setStatus("Recipe saved to the working set.");
	});

	els.templateSearch.addEventListener("focus", () => {
		state.templateActiveIndex = -1;
		openTemplateOptions(true);
	});
	els.templateSearch.addEventListener("click", () => {
		if (!state.templateOpen) {
			state.templateActiveIndex = -1;
			openTemplateOptions(true);
		}
	});
	els.templateSearch.addEventListener("input", () => {
		if (state.templateSelectedKey) {
			const selected = state.recipes.get(state.templateSelectedKey);
			if (!selected || els.templateSearch.value !== templateDisplayLabel(selected)) {
				state.templateSelectedKey = null;
			}
		}
		state.templateActiveIndex = 0;
		openTemplateOptions(false);
		updateTemplateCopyState();
	});
	els.templateSearch.addEventListener("keydown", event => {
		if (event.key === "ArrowDown") {
			event.preventDefault();
			if (!state.templateOpen) openTemplateOptions(true);
			const count = state.templateOptions.length;
			if (count) {
				setTemplateActiveIndex(state.templateActiveIndex < 0
					? 0
					: (state.templateActiveIndex + 1) % count);
			}
		} else if (event.key === "ArrowUp") {
			event.preventDefault();
			if (!state.templateOpen) openTemplateOptions(true);
			const count = state.templateOptions.length;
			if (count) {
				setTemplateActiveIndex(state.templateActiveIndex <= 0
					? count - 1
					: state.templateActiveIndex - 1);
			}
		} else if (event.key === "Enter") {
			if (state.templateOpen && state.templateOptions.length) {
				event.preventDefault();
				const count = state.templateOptions.length;
				const index = state.templateActiveIndex >= 0 && state.templateActiveIndex < count
					? state.templateActiveIndex
					: 0;
				selectTemplateRecipe(state.templateOptions[index]);
			}
		} else if (event.key === "Escape" && state.templateOpen) {
			event.preventDefault();
			closeTemplateOptions();
		}
	});
	els.copyTemplateBtn.addEventListener("click", copyTemplateSelections);
	document.addEventListener("mousedown", event => {
		if (!state.templateOpen || !els.templatePicker) return;
		if (!els.templatePicker.contains(event.target)) closeTemplateOptions();
	});

	els.deleteRecipeBtn.addEventListener("click", () => {
		if (!state.selectedKey) return;
		const recipe = state.recipes.get(state.selectedKey);
		if (recipe) removeRecipe(recipe);
	});

	els.exportBtn.addEventListener("click", exportRecipes);

	els.importBtn.addEventListener("click", () => els.fileImport.click());
	els.fileImport.addEventListener("change", async event => {
		const file = event.target.files && event.target.files[0];
		if (file) await importRecipes(file);
		event.target.value = "";
	});

	els.commitBtn.addEventListener("click", commitToMaster);
	els.loadMasterBtn.addEventListener("click", loadMaster);
	els.clearBtn.addEventListener("click", clearWorkingSet);

	window.addEventListener("beforeunload", () => {
		try {
			saveDraftNow();
		} catch (err) {
			// Ignore unload-time storage failures.
		}
	});
}

async function init () {
	cacheEls();
	wireEvents();
	populateCustomMaterialCategories();

	try {
		await loadCompendiumItems();
	} catch (err) {
		state.itemsLoadFailed = true;
		console.error("Recipe Crafter: failed to load compendium items", err);
	}

	await loadCompendiumReferences();
	populateRequirementSelects();
	buildRarityOptions();

	if (!loadWorkingSet()) {
		await trySeedFromOfficialFile();
	}

	renderPicker();
	renderRecipesList();
	renderCustomMaterials();
	renderEditor();
	updateStatus();
	selectTab("builder");
}

if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", init);
} else {
	init();
}
