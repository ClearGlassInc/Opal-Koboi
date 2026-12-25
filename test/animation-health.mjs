/**
 * ClearGlass animation system health check.
 * Verifies that all animation assets exist, HTML pages reference the correct
 * CSS/JS files, and the CSS contains the required keyframe definitions.
 * This runs in Node.js — no browser required.
 */

import { readFileSync, existsSync } from "node:fs";

let failed = 0;
const pass = (msg) => console.log(`  ✓ ${msg}`);
const fail = (msg) => { console.error(`  ✗ ${msg}`); failed++; };

function check(condition, label) {
  condition ? pass(label) : fail(label);
}

/* ── 1. Asset files exist ─────────────────────────────────────────────── */
console.log("\n[1] Animation asset files");
const assets = [
  "assets/css/console.css",
  "assets/css/control-surface.css",
  "assets/js/console.js",
  "assets/js/control-surface.js",
];
assets.forEach((p) => check(existsSync(p), `${p} exists`));

/* ── 2. HTML pages reference the correct asset paths ─────────────────── */
console.log("\n[2] HTML page → asset wiring");
const pages = { "index.html": ["index"], "spec.html": ["spec"] };
for (const [page, _] of Object.entries(pages)) {
  if (!existsSync(page)) { fail(`${page} exists`); continue; }
  const html = readFileSync(page, "utf8");
  check(html.includes("assets/css/console.css"),        `${page} → console.css`);
  check(html.includes("assets/css/control-surface.css"),`${page} → control-surface.css`);
  check(html.includes("assets/js/console.js"),          `${page} → console.js`);
  check(html.includes("assets/js/control-surface.js"),  `${page} → control-surface.js`);
}

/* ── 3. Required CSS keyframes are defined ───────────────────────────── */
console.log("\n[3] CSS keyframes");
const css = readFileSync("assets/css/console.css", "utf8");
const keyframes = [
  "field-scan",
  "field-scan-h",
  "radar-spin",
  "border-flow",
  "pip-pulse",
  "chip-ping",
  "blip",
  "log-in",
  "data-pulse",
  "spark-draw",
  "spark-glow",
  "bloom-drift-1",
  "bloom-drift-2",
  "bloom-drift-3",
  "signal-sweep",
  "data-tick",
  "metric-scan",
  "ripple",
  "spin",
  "terminal-pulse",
];
keyframes.forEach((kf) =>
  check(css.includes(`@keyframes ${kf}`), `@keyframes ${kf}`)
);

/* ── 4. Control surface CSS keyframes ───────────────────────────────── */
console.log("\n[4] Control surface keyframes");
const csCss = readFileSync("assets/css/control-surface.css", "utf8");
const csKeyframes = ["cs-ping", "cs-pop", "cs-fade"];
csKeyframes.forEach((kf) =>
  check(csCss.includes(`@keyframes ${kf}`), `@keyframes ${kf}`)
);

/* ── 5. JS animation selectors reference real DOM patterns ──────────── */
console.log("\n[5] JS → DOM selector coverage");
const js = readFileSync("assets/js/console.js", "utf8");
const selectors = [
  "[data-reveal]",
  "[data-count]",
  "[data-tilt]",
  "[data-log]",
  "[data-clock]",
  ".field__bloom",
  ".metric__spark",
  ".card.glass--ticks",
  ".bar > span[data-fill]",
  "data-perf",
];
selectors.forEach((sel) =>
  check(js.includes(sel), `console.js references ${JSON.stringify(sel)}`)
);

/* ── 6. Reduced-motion safety ───────────────────────────────────────── */
console.log("\n[6] Reduced-motion safety");
check(
  css.includes("prefers-reduced-motion"),
  "console.css has @media (prefers-reduced-motion)"
);
check(
  csCss.includes("prefers-reduced-motion"),
  "control-surface.css has @media (prefers-reduced-motion)"
);
check(
  js.includes("prefers-reduced-motion"),
  "console.js checks prefers-reduced-motion"
);

/* ── 7. Visibility-aware animation pausing ──────────────────────────── */
console.log("\n[7] Background-tab animation pausing");
check(
  js.includes("visibilitychange"),
  "console.js pauses animations on visibilitychange"
);

/* ── Summary ─────────────────────────────────────────────────────────── */
console.log(`\nAnimation health: ${failed === 0 ? "ALL PASSED" : `${failed} FAILED`}\n`);
if (failed > 0) process.exit(1);
