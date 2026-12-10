#!/usr/bin/env node
// Validate Manna agent files (.claude/agents/*.md) against
//  (1) what Claude Code needs to load a subagent (https://code.claude.com/docs/en/sub-agents), and
//  (2) Manna's stricter "Agent file standard" in .claude/agents/meta-agent.md.
// No dependencies (Node 22). Usage: node validate-agent-frontmatter.mjs <file.md> [...more files]
// Exit code 1 if any file has an ERROR; warnings never fail the run.
//
// The parser supports the subset of YAML that Manna agent files use: one `key: value` per line.
// Anything else (nested maps, lists, block scalars) is reported, because the Agent Console's
// index builder and this check both expect flat single-line frontmatter.

import { readFileSync } from "node:fs";
import { basename } from "node:path";

const REQUIRED_KEYS = ["name", "description", "model", "tools", "personality"]; // Manna standard
const MANNA_MODELS = new Set(["opus", "sonnet", "haiku", "inherit"]); // Manna standard
// Values Claude Code also accepts for `model` (docs: aliases incl. fable, full model IDs, inherit).
const CLAUDE_CODE_MODEL = /^(opus|sonnet|haiku|fable|inherit|claude-[a-z0-9-]+)$/;
// Built-in tool names listed in the subagents docs (Available tools section). MCP tools are
// matched by pattern; `Agent(type, ...)` and the legacy alias `Task` are accepted.
const KNOWN_TOOLS = new Set([
  "Agent", "Task", "Read", "Grep", "Glob", "LSP", "Bash", "PowerShell", "Edit", "Write",
  "NotebookEdit", "WebFetch", "WebSearch", "TodoWrite", "Skill", "ToolSearch", "EnterWorktree",
  "ExitWorktree", "Monitor", "TaskStop", "SendMessage",
]);
// Tools whose addition needs a security-expert review (meta-agent.md, Rules).
const REVIEW_TOOLS = new Set(["Bash", "Write", "WebFetch", "WebSearch", "Agent"]);
// Body sections the standard asks for. Matched case-insensitively against `## ` headings.
/** @type {Array<[string, RegExp]>} */
const SECTIONS = [
  ["Before you answer", /^before you answer/],
  ["You own", /^you own/],
  ["How it works", /^how you (work|review)/],
  ["Rules", /(rules|non-negotiables|must-haves|standards|principles)/],
  ["Hand-offs", /^hand-offs/],
  ["Definition of done", /definition of done/],
  ["Project context", /^project context \(shared by every manna agent\)/],
];

/** Split a file into { fm: Map, body, problems[] } without a YAML library. */
export function parseFrontmatter(text) {
  const problems = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== "---") {
    problems.push(["ERROR", "first line is not '---': Claude Code treats the file as documentation, not an agent"]);
    return { fm: new Map(), body: text, problems };
  }
  const end = lines.indexOf("---", 1);
  if (end === -1) {
    problems.push(["ERROR", "no closing '---' for the frontmatter"]);
    return { fm: new Map(), body: "", problems };
  }
  const fm = new Map();
  for (let i = 1; i < end; i++) {
    const line = lines[i];
    if (line.trim() === "") continue;
    const m = /^([A-Za-z][A-Za-z0-9_]*):(?:[ \t]+(.*))?$/.exec(line);
    if (!m) {
      problems.push(["ERROR", `line ${i + 1}: not a single-line 'key: value' pair (${JSON.stringify(line.slice(0, 40))})`]);
      continue;
    }
    const [, key, raw = ""] = m;
    if (fm.has(key)) problems.push(["ERROR", `duplicate key '${key}' (YAML parsers reject or overwrite it)`]);
    fm.set(key, scalar(raw.trim(), key, i + 1, problems));
  }
  return { fm, body: lines.slice(end + 1).join("\n"), problems };
}

/** Interpret one YAML scalar the way a YAML 1.2 parser would, and flag plain scalars that break YAML. */
function scalar(raw, key, lineNo, problems) {
  if (raw.startsWith('"')) {
    if (!/^"(?:[^"\\]|\\.)*"$/.test(raw)) problems.push(["ERROR", `line ${lineNo}: '${key}' has an unterminated double-quoted string`]);
    try { return JSON.parse(raw); } catch { return raw.slice(1, -1); }
  }
  if (raw.startsWith("'")) {
    if (!/^'(?:[^']|'')*'$/.test(raw)) problems.push(["ERROR", `line ${lineNo}: '${key}' has an unterminated single-quoted string`]);
    return raw.slice(1, -1).replace(/''/g, "'");
  }
  if (/^[[\]{}&*!|>%@`]/.test(raw) || /^[-?:](\s|$)/.test(raw)) {
    problems.push(["ERROR", `line ${lineNo}: '${key}' starts with a YAML indicator character; quote the value`]);
  }
  if (/:\s/.test(raw)) {
    problems.push(["ERROR", `line ${lineNo}: '${key}' contains ': ' in an unquoted value, which is invalid YAML (Claude Code skips files whose YAML doesn't parse); quote it or use ' - '`]);
  }
  const hash = raw.search(/\s#/);
  if (hash !== -1) {
    problems.push(["WARN", `line ${lineNo}: '${key}' contains ' #', which YAML reads as a comment; the value would be cut to ${JSON.stringify(raw.slice(0, hash))}`]);
    return raw.slice(0, hash).trimEnd();
  }
  return raw;
}

export function validateAgentFile(path) {
  const text = readFileSync(path, "utf8");
  const { fm, body, problems } = parseFrontmatter(text);
  const add = (level, msg) => problems.push([level, msg]);
  const file = basename(path, ".md");

  for (const k of REQUIRED_KEYS) if (!fm.has(k) || String(fm.get(k)).trim() === "") add("ERROR", `missing or empty required key '${k}'`);
  for (const k of fm.keys()) {
    if (!REQUIRED_KEYS.includes(k)) add("ERROR", `extra key '${k}': the Manna standard allows exactly ${REQUIRED_KEYS.join(", ")}`);
  }

  const name = fm.get("name");
  if (name) {
    if (name.startsWith("-") || name.includes(":") || name.length > 256) add("ERROR", "name starts with '-', contains ':' or is over 256 chars: Claude Code skips the file");
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) add("ERROR", `name '${name}' is not kebab-case`);
    if (name !== file) add("ERROR", `name '${name}' does not match the file name '${file}.md' (Manna standard)`);
  }

  const desc = fm.get("description");
  if (desc) {
    const sentences = desc.split(/(?<=[.!?])\s+(?=[A-Z"'(`])/).filter((s) => s.trim()).length;
    if (sentences > 2) add("WARN", `description has ${sentences} sentences; the standard asks for one or two (the orchestrator routes on it)`);
    if (!/\buse (for|when|first|to)\b/i.test(desc)) add("WARN", "description does not say when to use the agent ('Use for/when ...')");
  }

  const model = fm.get("model");
  if (model && !MANNA_MODELS.has(model)) {
    add(CLAUDE_CODE_MODEL.test(model) ? "WARN" : "ERROR",
      `model '${model}' is outside the Manna set (opus|sonnet|haiku|inherit)${CLAUDE_CODE_MODEL.test(model) ? " but Claude Code accepts it" : " and is not a Claude Code model value"}`);
  }

  const tools = fm.get("tools");
  if (tools) {
    const list = tools.split(",").map((t) => t.trim()).filter(Boolean);
    const seen = new Set();
    for (const t of list) {
      const base = t.replace(/\(.*\)$/, "");
      if (seen.has(base)) add("WARN", `tool '${base}' listed twice`);
      seen.add(base);
      if (!KNOWN_TOOLS.has(base) && !/^mcp__[A-Za-z0-9_-]+(__[A-Za-z0-9_*-]+)?$/.test(base)) {
        add("ERROR", `unknown tool '${t}' (check the canonical name; if no entry resolves, the subagent fails to launch)`);
      }
    }
    const review = list.filter((t) => REVIEW_TOOLS.has(t.replace(/\(.*\)$/, "")));
    if (review.length) add("INFO", `tools needing security-expert review when added: ${review.join(", ")}`);
  }

  const personality = fm.get("personality");
  if (personality && personality.length > 200) add("WARN", `personality is ${personality.length} chars; keep it to one short line for the Console`);

  if (!body.trim()) add("ERROR", "empty body: the body is the agent's system prompt");
  if (!/^You are /m.test(body)) add("WARN", "body has no 'You are ...' mission line");
  const headings = [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].trim().toLowerCase());
  for (const [label, re] of SECTIONS) {
    if (!headings.some((h) => re.test(h))) add("WARN", `body has no '${label}' section (meta-agent standard)`);
  }
  return problems;
}

// CLI
if (import.meta.url === `file://${process.argv[1]}`) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error("usage: node validate-agent-frontmatter.mjs <agent.md> [...]");
    process.exit(2);
  }
  let errors = 0, warns = 0;
  for (const f of files) {
    const ps = validateAgentFile(f);
    const e = ps.filter(([l]) => l === "ERROR").length;
    const w = ps.filter(([l]) => l === "WARN").length;
    errors += e; warns += w;
    console.log(`${e ? "FAIL" : "ok  "} ${f}  (${e} errors, ${w} warnings)`);
    for (const [level, msg] of ps) console.log(`     ${level.padEnd(5)} ${msg}`);
  }
  console.log(`\n${files.length} files, ${errors} errors, ${warns} warnings`);
  process.exit(errors ? 1 : 0);
}
