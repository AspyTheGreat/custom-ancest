// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Modular eligibility-checking mechanism. SEPARATE from UI and from derivation.
// Requirement (Phase 5):
//  - Returns an eligibility STATUS; does not block.
//  - Entries with no eligibility info => 'unknown' (NOT auto-eligible).
//  - Does NOT invent or infer eligibility from `entries`/descriptions.
//  - Does NOT currently read 5etools `prerequisite`; existing compendium lacks a
//    dedicated eligibility field. When compendium JSON adds `eligibility` /
//    `nat1Eligibility`, this engine uses it WITHOUT a rewrite.
//  - Pluggable rule registry so new rule types can be added later.
//
// Status values: 'eligible' | 'ineligible' | 'unknown'

export const ELIGIBLE = 'eligible';
export const INELIGIBLE = 'ineligible';
export const UNKNOWN = 'unknown';

/** field names that may carry structured eligibility rules (forward-compatible) */
export const ELIGIBILITY_FIELDS = ['eligibility', 'nat1Eligibility', 'nat1EligibilityRules'];

// ---------- context ----------
export function buildEligibilityContext(character, resolved = {}) {
  const classes = (character.classes || []).map((c) => ({
    name: (c.ref && c.ref.name) || c.name || '',
    source: (c.ref && c.ref.source) || '',
    level: Number(c.level) || 0,
    subclass: c.subclass ? (c.subclass.name || c.subclass.shortName || '') : '',
  }));
  const level = classes.reduce((n, c) => n + c.level, 0) || (resolved.level ?? 1);
  const scores = { ...(character.abilities && character.abilities.scores ? character.abilities.scores : {}) };
  // appended ability bonuses
  for (const b of (character.abilities && character.abilities.appendBonuses) || (character.abilities && character.abilities.appendedBonuses) || []) {
    if (b && b.ability && typeof b.value === 'number' && scores[b.ability] != null) scores[b.ability] += b.value;
  }
  const proficiencies = character.proficiencies || {};
  return {
    level,
    classes,
    classNames: classes.map((c) => c.name.toLowerCase()),
    scores,
    proficiencies: {
      skills: (proficiencies.skills || []).map((s) => String(s).toLowerCase()),
      saves: (proficiencies.saves || []).map((s) => String(s).toLowerCase()),
      armor: (proficiencies.armor || []).map((s) => String(s).toLowerCase()),
      weapons: (proficiencies.weapons || []).map((s) => String(s).toLowerCase()),
      tools: (proficiencies.tools || []).map((s) => String(s).toLowerCase()),
      languages: (proficiencies.languages || []).map((s) => String(s).toLowerCase()),
      expertise: (proficiencies.expertise || []).map((s) => String(s).toLowerCase()),
    },
    editionBaseline: character.editionBaseline || 'N1HB',
    ruleset: character.ruleset || '2024',
  };
}

// ---------- pluggable rule registry ----------
const RULE_EVALUATORS = new Map();

/** registerRule(type, (rule, ctx) => ({ known:boolean, met:boolean, reason:string })) */
export function registerRule(type, evaluator) { RULE_EVALUATORS.set(type, evaluator); return type; }

/** collect eligibility rules from a compendium entry (structured only; NOT from `entries`/`prerequisite` text) */
export function rulesForEntry(entry) {
  if (!entry || typeof entry !== 'object') return [];
  for (const f of ELIGIBILITY_FIELDS) {
    const v = entry[f];
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object' && Array.isArray(v.rules)) return v.rules;
  }
  return [];
}

/** Does the entry carry any usable eligibility info? */
export function hasEligibilityInfo(entry) {
  return rulesForEntry(entry).length > 0;
}

// ---------- built-in rule evaluators (skeletons for later-added compendium data) ----------
registerRule('minLevel', (rule, ctx) => {
  const need = Number(rule.value ?? rule.min ?? rule.level ?? rule.minLevel ?? 0);
  const met = (ctx.level ?? 0) >= need;
  return { known: true, met, reason: met ? `level ${ctx.level} >= ${need}` : `requires level ${need} (have ${ctx.level})` };
});

registerRule('class', (rule, ctx) => {
  const want = (rule.classes || rule.classNames || (rule.className ? [rule.className] : rule.value ? [rule.value] : [])).map((s) => String(s).toLowerCase());
  if (!want.length) return { known: false, met: false, reason: 'class rule has no class names' };
  const met = want.some((w) => ctx.classNames.includes(w));
  return { known: true, met, reason: met ? `class ok (${want.join('/')})` : `requires class ${want.join('/')}` };
});

registerRule('subclass', (rule, ctx) => {
  const want = String(rule.value ?? rule.subclass ?? '').toLowerCase();
  const met = ctx.classes.some((c) => (c.subclass || '').toLowerCase() === want);
  return { known: true, met, reason: met ? 'subclass ok' : `requires subclass ${want}` };
});

registerRule('ability', (rule, ctx) => {
  // support {ability:'str', value:13} or {ability:{str:13,dex:13}}
  const reqs = {};
  if (typeof rule.ability === 'object' && rule.ability) Object.assign(reqs, rule.ability);
  else if (rule.ability) reqs[rule.ability] = Number(rule.value ?? rule.min ?? 13);
  else if (rule.scores && typeof rule.scores === 'object') Object.assign(reqs, rule.scores);
  const missing = Object.entries(reqs).filter(([a, need]) => (ctx.scores[a] ?? 10) < Number(need));
  return { known: true, met: missing.length === 0, reason: missing.length === 0 ? 'ability ok' : `requires ${missing.map(([a, n]) => `${a} ${n}`).join(', ')}` };
});

registerRule('proficiency', (rule, ctx) => {
  const kind = String(rule.kind || rule.proficiency || 'skills').toLowerCase();
  const name = String(rule.name || rule.value || '').toLowerCase();
  const list = ctx.proficiencies[kind] || [];
  const met = list.includes(name);
  return { known: true, met, reason: met ? `${kind} ok` : `requires ${kind} proficiency: ${name}` };
});

registerRule('source', (rule, ctx) => {
  // eligibility based on source allowlist not required for player mechanics; known but advisory
  return { known: false, met: false, reason: 'source rule not evaluated' };
});

// ---------- main API ----------
/**
 * checkEligibility(entry, context) ->
 *  { status, known, checks: [{ rule, known, met, reason }], reasons: string[], hasEligibilityInfo }
 * Never throws; unknown rules contribute UNKNOWN, not failure.
 */
export function checkEligibility(entry, context = {}) {
  const ctx = normalizeContext(context);
  const rules = rulesForEntry(entry);
  const checks = [];
  for (const rule of rules) {
    const type = rule && (rule.type || rule.kind || 'custom');
    const evalFn = RULE_EVALUATORS.get(type);
    if (!evalFn) { checks.push({ rule, known: false, met: false, reason: `unknown rule type '${type}'` }); continue; }
    try {
      const r = evalFn(rule, ctx) || {};
      checks.push({ rule, known: !!r.known, met: !!r.met, reason: r.reason || '' });
    } catch (e) {
      checks.push({ rule, known: false, met: false, reason: `rule error: ${String(e && e.message || e)}` });
    }
  }

  const hasInfo = checks.length > 0;
  // any known-and-unmet => ineligible; else if any known => eligible; else unknown
  const anyKnown = checks.some((c) => c.known);
  const anyUnmet = checks.some((c) => c.known && !c.met);
  const status = !hasInfo ? UNKNOWN : anyUnmet ? INELIGIBLE : anyKnown ? ELIGIBLE : UNKNOWN;

  return {
    status,
    known: hasInfo && anyKnown && !anyUnmet,
    hasEligibilityInfo: hasInfo,
    checks,
    reasons: checks.map((c) => c.reason).filter(Boolean),
    warning: status === INELIGIBLE ? 'Entry is ineligible for this character; you may add it anyway (flagged).' : null,
  };
}

function normalizeContext(context) {
  if (context && context.proficiencies && context.classes && context.scores) return context; // already a built context
  if (context && context.abilities) return buildEligibilityContext(context, context); // raw character
  return { level: 1, classes: [], classNames: [], scores: {}, proficiencies: { skills: [], saves: [], armor: [], weapons: [], tools: [], languages: [], expertise: [] }, ...context };
}
