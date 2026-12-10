#!/usr/bin/env node
// Builds agents.json from .claude/agents/*.md (docs/05 §1). Owner: agent-console-engineer.
// agents.json is gitignored and generated on every build; Netlify bundles it into the console functions.
//
// Usage: node scripts/build-agents-index.mjs [--dir .claude/agents] [--out agents.json]
//
// Frontmatter is the flat Claude Code sub-agent format (one `key: value` per line). We parse it ourselves
// instead of pulling in a YAML dependency: only name, description, model, tools and personality are read.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_PROMPT_CHARS = 60_000;

/** Parses `---\nkey: value\n---\nbody`. Returns null when there is no frontmatter block. */
export function parseAgentFile(text) {
  const src = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(src);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split("\n")) {
    const kv = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    let v = kv[2].trim();
    if ((v.startsWith('"') && v.endsWith('"') && v.length >= 2) || (v.startsWith("'") && v.endsWith("'") && v.length >= 2)) {
      v = v.slice(1, -1);
    } else {
      v = v.replace(/\s+#.*$/, "").trim(); // YAML comment after whitespace
    }
    meta[kv[1]] = v;
  }
  return { meta, body: m[2].trim() };
}

function firstSentence(body) {
  const plain = body
    .split("\n")
    .filter((l) => l.trim() && !l.trim().startsWith("#"))
    .join(" ")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const m = /^(.{1,240}?[.!?])(\s|$)/.exec(plain);
  return (m ? m[1] : plain.slice(0, 240)).trim();
}

/** Builds the index entries from a directory of agent files. Throws on duplicate names. */
export function buildIndex(dir) {
  const files = readdirSync(dir).filter((f) => f.endsWith(".md")).sort();
  const out = [];
  const seen = new Set();
  for (const file of files) {
    const parsed = parseAgentFile(readFileSync(join(dir, file), "utf8"));
    if (!parsed) {
      console.warn(`build-agents-index: ${file} has no frontmatter, skipped`);
      continue;
    }
    const { meta, body } = parsed;
    const name = (meta.name || file.replace(/\.md$/, "")).trim();
    if (!NAME_RE.test(name)) {
      console.warn(`build-agents-index: ${file} has an invalid name, skipped`);
      continue;
    }
    if (seen.has(name)) throw new Error(`build-agents-index: duplicate agent name "${name}"`);
    seen.add(name);
    out.push({
      name,
      description: (meta.description || "").slice(0, 600),
      model: (meta.model || "inherit").toLowerCase(),
      tools: (meta.tools || "").split(",").map((t) => t.trim()).filter(Boolean).slice(0, 30),
      personality: (meta.personality || firstSentence(body)).slice(0, 400),
      file: `.claude/agents/${file}`,
      systemPrompt: body.slice(0, MAX_PROMPT_CHARS),
    });
  }
  return out;
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const dir = resolve(root, arg("--dir", ".claude/agents"));
  const outFile = resolve(root, arg("--out", "agents.json"));
  const agents = buildIndex(dir);
  writeFileSync(outFile, JSON.stringify({ generatedAt: new Date().toISOString(), agents }, null, 2) + "\n");
  console.log(`build-agents-index: wrote ${agents.length} agents to ${outFile}`);
}
