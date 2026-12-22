// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

"use strict";

/* ==========================================================
   Shared crafting data
   Constants, static material lists, and recipe normalization
   shared by the Recipe Crafter and the Crafting Browser.

   Load this file before recipe_crafter.js or crafting_browser.js.
   ========================================================== */

const ITEMS_JSON_PATH = "compendium/data/items.json";
const ITEMS_BASE_JSON_PATH = "compendium/data/items-base.json";
const CLASS_OPTIONS_JSON_PATH = "compendium/data/class/class-options.json";
const RECIPES_JSON_PATH = "compendium/data/crafting-recipes.json";
const LS_MASTER = "nat1-crafting-recipes-master";
const LS_DRAFT = "nat1-crafting-recipes-draft";
const SCHEMA_VERSION = 1;
const MAX_MATERIALS = 7;
const MATERIA_CATEGORY_ID = "Materia";
const MAX_CUSTOM_MATERIAL_NAME_LENGTH = 120;

const MATERIAL_CATEGORIES = [
	{
		id: "Extracts",
		materials: [
			"Extract of Heat",
			"Extract of Chill",
			"Extract of Conduction",
			"Extract of Bane",
			"Extract of Tremors",
			"Extract of Corrosion",
			"Extract of Mind",
			"Extract of Death",
			"Extract of Ichor",
			"Extract of Force",
			"Extract of Restoration",
		],
	},
	{
		id: "Essences",
		materials: [
			"Essence of Arachnid",
			"Essence of the Sea",
			"Essence of Arbor",
			"Essence of the Astral",
			"Essence of Strength",
			"Essence of Dexterity",
			"Essence of Constitution",
			"Essence of Intelligence",
			"Essence of Wisdom",
			"Essence of Charisma",
			"Essence of the Divine",
			"Essence of the Damned",
			"Essence of the Outlands",
			"Essence of Monsters",
			"Essence of Fey",
			"Essence of Dragons",
			"Essence of Men",
			"Essence of Beast",
			"Essence of Order",
			"Essence of Chaos",
			"Essence of Benevolence",
			"Essence of Maleficence",
			"Essence of Balance",
		],
	},
	{
		id: "Substances",
		materials: [
			"Teaching Substance",
			"Guiding Substance",
			"Dualic Substance",
			"Alacritous Substance",
			"Gloomy Substance",
			"Charming Substance",
			"Dulling Substance",
			"Accursed Substance",
			"Pathic Substance",
			"Capacitous Substance",
			"Chanceful Substance",
			"Warding Substance",
			"Osmotic Substance",
			"Invoking Substance",
			"Chromatic Substance",
			"Planar Substance",
		],
	},
	{
		id: "Wondrous Components",
		materials: [
			"Sapience",
			"Miracle",
			"Metamorphosis",
			"Serendipity",
			"Arcane Substance",
			"Nullity",
			"Resisting Substance",
		],
	},
	{
		id: MATERIA_CATEGORY_ID,
		materials: [
			"Hide",
			"Metals",
			"Lumbers",
			"Linen",
			"Stones",
			"Inks",
			"Pages",
			"Schema",
			"Bones",
		],
	},
];

const MATERIAL_NAME_ALIASES = {
	"metamorphic substance": "Metamorphosis",
	"serendipitous substance": "Serendipity",
	"adaptive substance": "Resisting Substance",
	"voiding substance": "Nullity",
};

const MATERIAL_CATEGORY_ALIASES = {
	"Special Components": "Wondrous Components",
};

const REMOVED_MATERIAL_NAMES = new Set([
	"natural substance",
	"shifting substance",
]);

const CANONICAL_MATERIAL_NAMES = new Map(
	MATERIAL_CATEGORIES.flatMap(category => category.materials.map(name => [name.toLowerCase(), name])),
);

const WONDROUS_COMPONENT_NAMES = new Set([
	"metamorphosis",
	"serendipity",
	"arcane substance",
	"nullity",
	"resisting substance",
	"sapience",
	"miracle",
]);

function migrateMaterialName (name) {
	const normalized = String(name).trim().toLowerCase();
	return MATERIAL_NAME_ALIASES[normalized] || CANONICAL_MATERIAL_NAMES.get(normalized) || String(name).trim();
}

function migrateMaterial (category, name) {
	const migratedCategory = MATERIAL_CATEGORY_ALIASES[category] || category;
	const migratedName = migrateMaterialName(name);
	const normalizedName = migratedName.toLowerCase();
	if (REMOVED_MATERIAL_NAMES.has(normalizedName)) return null;

	if (WONDROUS_COMPONENT_NAMES.has(normalizedName)) {
		return { category: "Wondrous Components", name: migratedName };
	}

	return { category: migratedCategory, name: migratedName };
}

const MATERIA_GRADES = ["Special", "Unique", "Precious", "Exquisite", "Anomalous"];

const RARITY_ORDER = ["common", "uncommon", "rare", "very rare", "legendary", "artifact", "divine arm"];

/* ==========================================================
   Small helpers
   ========================================================== */

function recipeKey (name, source) {
	// Unit separator: not expected in item names or sources, and safe in
	// attributes and CSS selectors (unlike a NUL character).
	return `${name}\u241F${source || ""}`;
}

function slug (value) {
	return String(value)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

function capitalize (value) {
	return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function getCategory (id) {
	return MATERIAL_CATEGORIES.find(category => category.id === id) || MATERIAL_CATEGORIES[0];
}

function customMaterialKey (category, name) {
	return `${category}\u241F${name.toLowerCase()}`;
}

/* ==========================================================
   Data model
   ========================================================== */

function isMaterialChoice (entry) {
	return Boolean(entry && Array.isArray(entry.choices));
}

function isToolChoice (entry) {
	return Boolean(entry && typeof entry === "object" && Array.isArray(entry.choices));
}

function normalizeAmount (amount) {
	const parsed = Math.floor(Number(amount));
	return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

function normalizeCustomMaterial (raw) {
	if (!raw || !raw.name) return null;
	const name = String(raw.name).trim();
	if (!name) return null;
	const category = MATERIAL_CATEGORIES.some(entry => entry.id === raw.category)
		? String(raw.category)
		: MATERIAL_CATEGORIES[0].id;
	const migrated = migrateMaterial(category, name);
	if (!migrated) return null;
	return migrated;
}

function extractCustomMaterialArray (payload) {
	if (payload && Array.isArray(payload.customMaterials)) return payload.customMaterials;
	return [];
}

function normalizeMaterialOption (raw) {
	if (!raw || !raw.name) return null;
	const name = String(raw.name).trim();
	if (!name) return null;

	const category = MATERIAL_CATEGORIES.some(entry => entry.id === raw.category)
		? String(raw.category)
		: MATERIAL_CATEGORIES[0].id;
	const migrated = migrateMaterial(category, name);
	if (!migrated) return null;
	const option = {
		category: migrated.category,
		name: migrated.name,
		amount: normalizeAmount(raw.amount),
	};
	if (category === MATERIA_CATEGORY_ID) {
		option.grade = raw.grade && MATERIA_GRADES.includes(String(raw.grade))
			? String(raw.grade)
			: MATERIA_GRADES[0];
	}
	return option;
}

// A material entry is either a single material or a group of alternatives.
function normalizeMaterialEntry (raw) {
	if (!raw) return null;
	if (!Array.isArray(raw.choices)) return normalizeMaterialOption(raw);

	const choices = raw.choices.map(normalizeMaterialOption).filter(Boolean);
	if (choices.length >= 2) return { choices };
	// Collapse a choice group that no longer has at least two options.
	return choices[0] || null;
}

function serializeMaterialOption (material) {
	const serialized = {
		category: material.category,
		name: material.name,
		amount: material.amount,
	};
	if (material.category === MATERIA_CATEGORY_ID && material.grade) serialized.grade = material.grade;
	return serialized;
}

function serializeMaterialEntry (entry) {
	if (isMaterialChoice(entry)) {
		const choices = entry.choices.filter(option => option && option.name).map(serializeMaterialOption);
		if (choices.length >= 2) return { choices };
		return choices[0] || null;
	}
	if (!entry || !entry.name) return null;
	return serializeMaterialOption(entry);
}

function normalizeToolEntry (raw) {
	if (typeof raw === "string") {
		const value = raw.trim();
		return value || null;
	}
	if (!isToolChoice(raw)) return null;

	const seen = new Set();
	const choices = [];
	for (const candidate of raw.choices) {
		if (candidate === null || candidate === undefined) continue;
		const value = String(candidate).trim();
		if (!value || seen.has(value)) continue;
		seen.add(value);
		choices.push(value);
	}
	if (choices.length >= 2) return { choices };
	return choices[0] || null;
}

function serializeToolEntry (entry) {
	if (typeof entry === "string") {
		const value = entry.trim();
		return value || null;
	}
	if (!isToolChoice(entry)) return null;

	const choices = [];
	const seen = new Set();
	for (const candidate of entry.choices) {
		if (candidate === null || candidate === undefined) continue;
		const value = String(candidate).trim();
		if (!value || seen.has(value)) continue;
		seen.add(value);
		choices.push(value);
	}
	if (choices.length >= 2) return { choices };
	return choices[0] || null;
}

function normalizeRecipe (raw) {
	if (!raw || !raw.item || !raw.item.name) return null;

	const recipe = {
		item: { name: String(raw.item.name), source: raw.item.source ? String(raw.item.source) : "" },
	};

	if (Array.isArray(raw.craftingMaterials)) {
		recipe.craftingMaterials = raw.craftingMaterials
			.map(normalizeMaterialEntry)
			.filter(Boolean)
			.slice(0, MAX_MATERIALS);
	}

	if (Array.isArray(raw.toolRequirements)) {
		recipe.toolRequirements = raw.toolRequirements
			.map(normalizeToolEntry)
			.filter(Boolean);
	}

	if (raw.goldRequirement !== null && raw.goldRequirement !== undefined && raw.goldRequirement !== "") {
		const gold = Number(raw.goldRequirement);
		if (Number.isFinite(gold) && gold >= 0) recipe.goldRequirement = gold;
	}

	if (Array.isArray(raw.classRequirements)) {
		recipe.classRequirements = raw.classRequirements.filter(Boolean).map(String);
	}

	return recipe;
}

function serializeRecipe (recipe) {
	const output = { item: { name: recipe.item.name, source: recipe.item.source || "" } };

	const materials = (recipe.craftingMaterials || [])
		.map(serializeMaterialEntry)
		.filter(Boolean);
	if (materials.length) output.craftingMaterials = materials;

	const tools = (recipe.toolRequirements || [])
		.map(serializeToolEntry)
		.filter(Boolean);
	if (tools.length) output.toolRequirements = tools;

	if (recipe.goldRequirement !== null && recipe.goldRequirement !== undefined) {
		output.goldRequirement = recipe.goldRequirement;
	}

	const classes = (recipe.classRequirements || []).filter(Boolean);
	if (classes.length) output.classRequirements = classes;

	return output;
}

function compareRecipes (a, b) {
	const nameA = (a.item && a.item.name) || "";
	const nameB = (b.item && b.item.name) || "";
	const byName = nameA.localeCompare(nameB);
	if (byName !== 0) return byName;
	return ((a.item && a.item.source) || "").localeCompare((b.item && b.item.source) || "");
}

function recipeSignature (recipes) {
	return JSON.stringify(recipes);
}

function extractRecipeArray (payload) {
	if (Array.isArray(payload)) return payload;
	if (payload && Array.isArray(payload.craftingRecipes)) return payload.craftingRecipes;
	return [];
}

if (typeof module !== "undefined" && module.exports) {
	module.exports = {
		ITEMS_JSON_PATH,
		ITEMS_BASE_JSON_PATH,
		CLASS_OPTIONS_JSON_PATH,
		RECIPES_JSON_PATH,
		LS_MASTER,
		LS_DRAFT,
		SCHEMA_VERSION,
		MAX_MATERIALS,
		MATERIA_CATEGORY_ID,
		MAX_CUSTOM_MATERIAL_NAME_LENGTH,
		MATERIAL_CATEGORIES,
		MATERIA_GRADES,
		RARITY_ORDER,
		recipeKey,
		slug,
		capitalize,
		getCategory,
		customMaterialKey,
		isMaterialChoice,
		isToolChoice,
		normalizeAmount,
		normalizeCustomMaterial,
		extractCustomMaterialArray,
		normalizeMaterialOption,
		normalizeMaterialEntry,
		serializeMaterialOption,
		serializeMaterialEntry,
		normalizeToolEntry,
		serializeToolEntry,
		normalizeRecipe,
		serializeRecipe,
		compareRecipes,
		recipeSignature,
		extractRecipeArray,
	};
}
