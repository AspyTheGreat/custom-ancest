// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Render 5etools `entries` trees + inline `{@tag}` to safe HTML.
// Full compendium `Renderer`/`Parser` reuse is wired at the site adapter layer;
// this is a dependency-free core fallback that never throws and never injects untrusted HTML.

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Inline tags we keep readable; everything else degrades to its display text.
const TAG_RE = /\{@(\w+)\s*([^{}]*)\}/g;
const SOURCE_CODES = new Set(['phb','xphb','dmg','xge','tce','scag','vgm','mtf','ftd','bmt','efa','abh','au']);

function renderTag(tag, body) {
  const parts = body.split('|');
  const disp = parts[0] || '';
  switch (tag.toLowerCase()) {
    case 'b': case 'bold': return `<strong>${escapeHtml(disp)}</strong>`;
    case 'i': case 'italic': return `<em>${escapeHtml(disp)}</em>`;
    case 'h': return `<strong>${escapeHtml(disp)}</strong>`;
    case 's': case 'strike': return `<s>${escapeHtml(disp)}</s>`;
    case 'atk': return escapeHtml(disp);
    case 'damage': case 'dice': case 'd20': case 'hit': case 'dc': case 'scaledice': case 'scaledamage':
      return `<span class="nat1-roll">${escapeHtml(disp)}</span>`;
    case 'spell': case 'item': case 'creature': case 'condition': case 'feat': case 'skill':
    case 'class': case 'classfeature': case 'subclass': case 'background': case 'race': case 'sense':
    case 'language': case 'variantrule': case 'action': case 'deity': case 'book': case 'adventure': {
      // display text = first segment, or trailing alias segment if present
      const last = parts[parts.length - 1];
      const alias = parts.length >= 3 && last && !SOURCE_CODES.has(last.toLowerCase()) ? last : disp;
      return escapeHtml(alias || disp);
    }
    case 'filter': return escapeHtml(disp);
    case 'note': case 'quote': return escapeHtml(disp);
    case 'br': return '<br>';
    default: return escapeHtml(disp);
  }
}

/**
 * Render inline string to SAFE html. All raw text is escaped; only known tag
 * output HTML we generate ourselves is reinserted. No untrusted HTML injection.
 */
export function renderInline(text) {
  if (text == null) return '';
  let s = String(text);
  const rendered = [];
  // pull out {@tag} tokens into placeholders so raw text can be escaped safely
  s = s.replace(TAG_RE, (_, tag, body) => { rendered.push(renderTag(tag, body)); return `\u0000${rendered.length - 1}\u0000`; });
  s = escapeHtml(s);
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => rendered[Number(i)] ?? '');
  // plain inline markdown-ish bold on already-escaped text
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return s;
}

/** Render one 5etools entry node to safe HTML. */
export function renderEntry(node, ctx = {}) {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return `<p>${renderInline(node)}</p>`;
  if (Array.isArray(node)) return node.map((n) => renderEntry(n, ctx)).join('');
  const type = node.type;
  const name = node.name ? `<strong>${escapeHtml(node.name)}.</strong> ` : '';
  const inner = (n) => renderEntries(n, ctx);
  switch (type) {
    case 'entries':
      return `<div class="nat1-entries">${name ? `<div class="nat1-entries__name">${escapeHtml(node.name)}</div>` : ''}${inner(node.entries)}</div>`;
    case 'section': case 'inset': case 'insetReadaloud':
      return `<section>${node.name ? `<h4>${escapeHtml(node.name)}</h4>` : ''}${inner(node.entries)}</section>`;
    case 'list':
      return `<ul>${(node.items || []).map((it) => `<li>${renderEntry(it, ctx)}</li>`).join('')}</ul>`;
    case 'item':
      return `${name}${typeof node.entry === 'string' ? renderInline(node.entry) : inner(node.entry || node.entries || '')}`;
    case 'table': {
      const caption = node.caption ? `<caption>${escapeHtml(node.caption)}</caption>` : '';
      const head = Array.isArray(node.colLabels) ? `<thead><tr>${node.colLabels.map((c) => `<th>${renderInline(c)}</th>`).join('')}</tr></thead>` : '';
      const body = (node.rows || []).map((row) => `<tr>${(Array.isArray(row) ? row : [row]).map((c) => `<td>${renderEntry(c, ctx)}</td>`).join('')}</tr>`).join('');
      return `<table>${caption}${head}<tbody>${body}</tbody></table>`;
    }
    case 'options':
      return `<ul class="nat1-options">${(node.entries || []).map((e) => `<li>${renderEntry(e, ctx)}</li>`).join('')}</ul>`;
    case 'refClassFeature': case 'refSubclassFeature': case 'refOptionalfeature': case 'refFeat':
      return `<p class="nat1-ref">${escapeHtml(node[type] || node.name || '')}</p>`;
    case 'refSubclass': case 'refClass': return '';
    case 'image': return ''; // images handled by host
    default:
      if (node.entries) return `<div class="nat1-entries">${name}${inner(node.entries)}</div>`;
      if (node.entry) return `<p>${name}${renderEntry(node.entry, ctx)}</p>`;
      return `<p>${name}${renderInline(node.name || '')}</p>`;
  }
}

export function renderEntries(entries, ctx = {}) {
  if (entries == null) return '';
  if (typeof entries === 'string' || typeof entries === 'number') return `<p>${renderInline(entries)}</p>`;
  if (Array.isArray(entries)) return entries.map((e) => renderEntry(e, ctx)).join('');
  return renderEntry(entries, ctx);
}
