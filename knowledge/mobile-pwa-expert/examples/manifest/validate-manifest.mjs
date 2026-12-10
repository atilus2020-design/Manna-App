#!/usr/bin/env node
// Checks a web app manifest against the installability rules in
// ../../docs/01-manifest-and-install-criteria.md (MDN "Making PWAs installable"
// + web.dev "What does it take to be installable?").
//
// Usage: node validate-manifest.mjs <path-to-manifest> [--base https://example.com/]
// Exit code 0 = installable per the checked rules (warnings allowed), 1 = errors.
// It checks the manifest only; HTTPS and the Chrome engagement heuristic
// (one click/tap + 30 s viewing) cannot be checked from a file.

import { readFileSync } from "node:fs";

// Chrome: display must be one of these for beforeinstallprompt to fire (web.dev install criteria).
const INSTALLABLE_DISPLAY = new Set(["fullscreen", "standalone", "minimal-ui", "window-controls-overlay"]);
const KNOWN_PURPOSES = new Set(["any", "maskable", "monochrome"]);

/** Parse `sizes` ("48x48 96x96" or "any") into a list of [w, h] or "any". */
function parseSizes(sizes) {
  if (typeof sizes !== "string" || sizes.trim() === "") return [];
  return sizes
    .trim()
    .split(/\s+/)
    .map((s) => (s.toLowerCase() === "any" ? "any" : s.toLowerCase().split("x").map(Number)))
    .filter((s) => s === "any" || (s.length === 2 && s.every(Number.isFinite)));
}

/** Purposes the browser will use. Unknown keywords are dropped; all-unknown means the icon is ignored. */
function effectivePurposes(purpose) {
  if (purpose === undefined) return ["any"];
  const kws = String(purpose).split(/\s+/).filter(Boolean);
  return kws.filter((k) => KNOWN_PURPOSES.has(k)); // case-sensitive, per MDN
}

/** Does any usable "any"-purpose icon cover `px`x`px` (exactly, or via sizes="any")? */
function hasIcon(icons, px) {
  return icons.some(
    (i) =>
      typeof i?.src === "string" &&
      effectivePurposes(i.purpose).includes("any") &&
      parseSizes(i.sizes).some((s) => s === "any" || (s[0] === px && s[1] === px)),
  );
}

export function validateManifest(m, base = "https://example.com/") {
  const errors = [];
  const warnings = [];
  if (m === null || typeof m !== "object" || Array.isArray(m)) return { errors: ["manifest must be a JSON object"], warnings };

  // --- Required for Chromium install (MDN + web.dev) ---
  const name = typeof m.name === "string" && m.name.trim() !== "";
  const shortName = typeof m.short_name === "string" && m.short_name.trim() !== "";
  if (!name && !shortName) errors.push("needs `name` or `short_name`");

  const icons = Array.isArray(m.icons) ? m.icons : [];
  if (!Array.isArray(m.icons)) errors.push("`icons` must be an array");
  for (const [n, i] of icons.entries()) {
    if (typeof i?.src !== "string" || i.src === "") errors.push(`icons[${n}] has no \`src\` (the only required icon property)`);
    if (i?.purpose !== undefined && effectivePurposes(i.purpose).length === 0)
      warnings.push(`icons[${n}] purpose "${i.purpose}" has no valid keyword, so browsers ignore this icon`);
    if (i?.type === undefined) warnings.push(`icons[${n}] has no \`type\`; browsers may have to sniff the format`);
  }
  if (!hasIcon(icons, 192)) errors.push("needs a 192x192 icon (purpose any)");
  if (!hasIcon(icons, 512)) errors.push("needs a 512x512 icon (purpose any)");

  if (typeof m.start_url !== "string" || m.start_url === "") errors.push("needs `start_url`");

  const overrides = Array.isArray(m.display_override) ? m.display_override : [];
  const displayOk = INSTALLABLE_DISPLAY.has(m.display) || overrides.some((d) => INSTALLABLE_DISPLAY.has(d));
  if (!displayOk)
    errors.push(
      `\`display\` (or a \`display_override\` entry) must be one of ${[...INSTALLABLE_DISPLAY].join(", ")}; got ${JSON.stringify(m.display ?? "(missing, defaults to browser)")}`,
    );

  if (m.prefer_related_applications !== undefined && m.prefer_related_applications !== false)
    errors.push("`prefer_related_applications` must be false or absent");

  // --- Not required, but matter on our target platforms ---
  if (!icons.some((i) => effectivePurposes(i?.purpose).includes("maskable")))
    warnings.push("no `maskable` icon (one designed for icon masks and the safe zone); platforms that mask icons get the `any` icon instead");
  if (m.display === "minimal-ui" || m.display === "fullscreen")
    warnings.push(`iOS/iPadOS only support standalone: "${m.display}" falls back (minimal-ui -> browser shortcut, fullscreen -> standalone)`);
  if (!m.description || !Array.isArray(m.screenshots) || m.screenshots.length === 0)
    warnings.push("no `description` + `screenshots`: Chrome on Android shows the small install UI instead of the richer dialog");
  if (m.id === undefined) warnings.push("no `id`; Manna sets `id` explicitly so the app identity does not depend on start_url");

  if (typeof m.start_url === "string" && typeof m.scope === "string") {
    const start = new URL(m.start_url, base);
    const scope = new URL(m.scope, base);
    if (start.origin !== scope.origin || !start.pathname.startsWith(scope.pathname))
      warnings.push(`start_url ${start.href} is outside scope ${scope.href}; keep start_url inside scope`);
  }
  return { errors, warnings };
}

// CLI
if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node validate-manifest.mjs <manifest.json>");
    process.exit(2);
  }
  const { errors, warnings } = validateManifest(JSON.parse(readFileSync(file, "utf8")));
  for (const e of errors) console.log(`ERROR  ${e}`);
  for (const w of warnings) console.log(`warn   ${w}`);
  console.log(errors.length === 0 ? `OK: ${file} meets the checked install criteria` : `FAIL: ${errors.length} error(s) in ${file}`);
  process.exit(errors.length === 0 ? 0 : 1);
}
