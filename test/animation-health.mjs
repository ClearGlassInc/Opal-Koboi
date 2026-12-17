/**
 * ClearGlass Animation Health Check
 *
 * Validates the static animation system without a browser:
 *   - All CSS / JS assets referenced by HTML pages exist
 *   - All @keyframe names defined in CSS match every `animation:` reference
 *   - All JS data-* selectors have at least one matching element in HTML
 *   - No duplicate keyframe definitions (would indicate conflicting systems)
 *
 * Output: machine-readable table per the PAGE | ANIMATION | STATUS | ERROR spec.
 * Exit code: 0 = all checks pass, 1 = any check failed.
 */

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

/* ── helpers ── */
const read  = (f) => readFileSync(f, 'utf8');
const repo  = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const abs   = (...p) => path.join(repo, ...p);

/** Extract all @keyframes names from a CSS string */
const extractKeyframes = (css) =>
  [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);

/** Extract all animation names referenced in `animation:` shorthand or
 *  `animation-name:` property (excludes CSS keywords: none, inherit, etc.) */
const CSS_KEYWORDS = new Set(['none','inherit','initial','unset','revert','running','paused']);
const extractAnimRefs = (css) => {
  const refs = new Set();
  // animation-name: foo, bar;
  for (const [, v] of css.matchAll(/animation-name\s*:\s*([^;]+)/g))
    v.split(',').forEach((n) => { const t = n.trim(); if (t && !CSS_KEYWORDS.has(t)) refs.add(t); });
  // animation: foo 1s ease ...  — first token that is not a time/count/keyword
  // Match `animation:` shorthand only — not `animation-name:`, `animation-duration:` etc.
  const ANIM_SHORTHAND = /(?:^|[;{}])\s*animation\s*:\s*([^;!]+)/gm;
  // Duration: optional leading dot, digits, optional decimal, unit ms|s
  const TIME = /^\.?\d[\d.]*(?:ms|s)$/;
  // Plain number (iteration count)
  const NUM  = /^\.?\d[\d.]*$/;
  const ANIM_KEYWORD = /^(?:ease|linear|step|cubic-bezier|forwards|backwards|both|alternate|normal|reverse|infinite|initial|inherit|unset|revert|paused|running)/i;
  for (const [, v] of css.matchAll(ANIM_SHORTHAND)) {
    for (const anim of v.split(',')) {
      const tokens = anim.trim().split(/\s+/);
      for (const tok of tokens) {
        if (!tok || TIME.test(tok) || NUM.test(tok) || CSS_KEYWORDS.has(tok)) continue;
        if (ANIM_KEYWORD.test(tok)) continue;
        // Skip CSS function calls and vendor-prefixed values
        if (tok.includes('(') || tok.startsWith('-')) continue;
        refs.add(tok);
      }
    }
  }
  return refs;
};

/** Extract `href="..."` and `src="..."` values from HTML */
const extractAssetRefs = (html) => {
  const refs = [];
  for (const [, v] of html.matchAll(/(?:href|src)="([^"#?]+)"/g)) {
    if (v.startsWith('http') || v.startsWith('//') || v.startsWith('mailto')) continue;
    refs.push(v);
  }
  return refs;
};

/** Extract JS selector strings used as the first arg of $() / $$() */
const extractJsSelectors = (js) => {
  const sel = new Set();
  for (const [, v] of js.matchAll(/\$\$?\(\s*["'`]([^"'`]+)["'`]/g))
    sel.add(v);
  return sel;
};

/** Extract element attributes / classes from HTML */
const extractHtmlAttrs = (html) => {
  const attrs = new Set();
  for (const [, v] of html.matchAll(/\s(data-[\w-]+)(?:=|[\s>])/g)) attrs.add(`[${v}]`);
  for (const [, v] of html.matchAll(/\sclass="([^"]+)"/g))
    v.split(/\s+/).filter(Boolean).forEach((c) => attrs.add(`.${c}`));
  return attrs;
};

/* ── pages to audit ── */
const PAGES = [
  { file: 'index.html',  name: 'index' },
  { file: 'spec.html',   name: 'spec'  },
];

/* ── load shared CSS/JS ── */
const CSS_FILES = ['assets/css/console.css', 'assets/css/control-surface.css'];
const JS_FILES  = ['assets/js/console.js',   'assets/js/control-surface.js'];

const cssContent = CSS_FILES.map((f) => read(abs(f))).join('\n');
const jsContent  = JS_FILES.map((f) => read(abs(f))).join('\n');

const definedKeyframes = new Set(extractKeyframes(cssContent));
const referencedAnims  = extractAnimRefs(cssContent);
const jsSelectors      = extractJsSelectors(jsContent);

/* ── result collector ── */
const rows  = [];
let   fails = 0;

const row = (page, animation, status, error = '') => {
  if (status !== 'PASS') fails++;
  rows.push({ page, animation, status, error });
};

/* ─────────────────────────────── CHECK 1: shared assets exist ── */
for (const f of [...CSS_FILES, ...JS_FILES]) {
  const ok = existsSync(abs(f));
  row('(shared)', `asset: ${f}`, ok ? 'PASS' : 'FAIL', ok ? '' : 'File not found');
}

/* ─────────────────────────────── CHECK 2: keyframe definitions ── */
// Every name used in `animation:` must have a @keyframes block.
for (const name of referencedAnims) {
  const ok = definedKeyframes.has(name);
  row('(css)', `@keyframes ${name}`, ok ? 'PASS' : 'FAIL',
      ok ? '' : `Referenced in animation: but no @keyframes definition found`);
}

// Warn on duplicate keyframe names (would cause one to silently override).
const kfArr = extractKeyframes(cssContent);
const seen  = new Map();
kfArr.forEach((n) => seen.set(n, (seen.get(n) || 0) + 1));
for (const [n, count] of seen) {
  if (count > 1)
    row('(css)', `@keyframes ${n}`, 'WARN',
        `Defined ${count} times — later definition silently overrides earlier one`);
}

/* ─────────────────────────────── CHECK 3: per-page asset refs ── */
for (const { file, name } of PAGES) {
  const html = read(abs(file));
  const refs = extractAssetRefs(html);
  for (const ref of refs) {
    // Only check local asset-like refs (css, js, images, html docs)
    if (!/\.(css|js|png|jpg|svg|html|md)$/.test(ref)) continue;
    const ok = existsSync(abs(ref));
    row(name, `asset: ${ref}`, ok ? 'PASS' : 'FAIL',
        ok ? '' : `Linked asset not found on disk: ${ref}`);
  }
}

/* ─────────────────────────────── CHECK 4: JS selector coverage ── */
// Core selectors that MUST exist on at least one production page.
const REQUIRED_SELECTORS = [
  '[data-reveal]',
  '[data-count]',
  '[data-fill]',
  '[data-log]',
  '.btn',
  '[data-cs-bar]',
  '[data-cs-palette]',
  '[data-cs-drawer]',
  '[data-cs-rail]',
  '.radar__sweep',
  '.field__scan',
];

// Merge attrs across all audited pages
const allAttrs = new Set();
for (const { file } of PAGES) {
  const html = read(abs(file));
  for (const a of extractHtmlAttrs(html)) allAttrs.add(a);
}

for (const sel of REQUIRED_SELECTORS) {
  const ok = allAttrs.has(sel) ||
    // Attribute selectors: [data-foo] — also match data-foo="value" variants
    (sel.startsWith('[') && [...allAttrs].some((a) => a === sel || a.startsWith(sel.slice(0, -1))));
  row('(html)', `selector: ${sel}`, ok ? 'PASS' : 'FAIL',
      ok ? '' : `No element with this selector found in any audited page`);
}

/* ─────────────────────────────── CHECK 5: spec-doc visibility ── */
{
  const html = read(abs('spec.html'));
  const hasDataReveal = /class="container spec-doc"[^>]*data-reveal/.test(html) ||
                        /data-reveal[^>]*class="container spec-doc"/.test(html);
  row('spec', 'spec-doc visibility', hasDataReveal ? 'FAIL' : 'PASS',
      hasDataReveal
        ? 'spec-doc container has data-reveal — IO threshold 0.15 is never reached for a full-document container, leaving content permanently invisible'
        : '');
}

/* ─────────────────────────────── CHECK 6: reduced-motion guards ── */
{
  const hasReducedMotion = cssContent.includes('prefers-reduced-motion: reduce');
  row('(css)', 'reduced-motion guard', hasReducedMotion ? 'PASS' : 'FAIL',
      hasReducedMotion ? '' : 'No @media (prefers-reduced-motion: reduce) block found');
}

/* ─────────────────────────────── CHECK 7: perf-adaptive guard ── */
{
  const hasPerfAdaptive = cssContent.includes('data-perf="low"') &&
                          jsContent.includes('data-perf');
  row('(js+css)', 'perf-adaptive system', hasPerfAdaptive ? 'PASS' : 'FAIL',
      hasPerfAdaptive ? '' : 'data-perf="low" adaptive system is missing or incomplete');
}

/* ─────────────────────────────── CHECK 8: visibility-aware pause ── */
{
  const hasVisPause = jsContent.includes('visibilitychange') &&
                      jsContent.includes('animationPlayState');
  row('(js)', 'visibility-aware pause', hasVisPause ? 'PASS' : 'FAIL',
      hasVisPause ? '' : 'Animations not paused when tab is hidden');
}

/* ─────────────────────────────── REPORT ── */
const PAD  = (s, n) => String(s).padEnd(n);
const cols = { page: 14, animation: 42, status: 6, error: 70 };

const header =
  PAD('PAGE', cols.page) + PAD('ANIMATION', cols.animation) +
  PAD('STATUS', cols.status) + 'ERROR';
const sep = '-'.repeat(header.length);

console.log('\nClearGlass Animation Health Check\n' + sep);
console.log(header);
console.log(sep);
for (const r of rows) {
  const icon = r.status === 'PASS' ? '✓' : r.status === 'WARN' ? '⚠' : '✗';
  console.log(
    PAD(r.page, cols.page) +
    PAD(r.animation, cols.animation) +
    PAD(`${icon} ${r.status}`, cols.status + 2) +
    (r.error || '')
  );
}
console.log(sep);
console.log(`\n${rows.length} checks — ${rows.filter(r=>r.status==='PASS').length} passed, `+
  `${rows.filter(r=>r.status==='WARN').length} warnings, ${fails} failed.\n`);

if (fails > 0) {
  console.error('Animation health check FAILED.');
  process.exit(1);
} else {
  console.log('Animation health check PASSED.');
}
