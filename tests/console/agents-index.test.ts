// @vitest-environment node
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildIndex, parseAgentFile } from "../../scripts/build-agents-index.mjs";
import { MODEL_FOR, supportsServerFallback } from "../../netlify/functions/_lib/models.mts";

describe("model mapping", () => {
  it("maps Claude Code aliases to API model IDs", () => {
    expect(MODEL_FOR("opus")).toBe("claude-opus-5-5");
    expect(MODEL_FOR("inherit")).toBe("claude-opus-5-5");
    expect(MODEL_FOR(undefined)).toBe("claude-opus-5-5");
    expect(MODEL_FOR("")).toBe("claude-opus-5-5");
    expect(MODEL_FOR("sonnet")).toBe("claude-sonnet-5-5");
    expect(MODEL_FOR("Haiku")).toBe("claude-haiku-5-5");
    expect(MODEL_FOR("claude-opus-5")).toBe("claude-opus-5");
    expect(MODEL_FOR("gpt-9; rm -rf")).toBe("claude-opus-5-5");
    expect(supportsServerFallback("claude-haiku-5-5")).toBe(false);
    expect(supportsServerFallback("claude-opus-5-5")).toBe(true);
  });
});

describe("build-agents-index", () => {
  it("parses frontmatter with comments and quotes, and falls back to the first sentence", () => {
    const p = parseAgentFile('---\nname: a\nmodel: opus   # comment\npersonality: "Calm: always."\n---\nBody here.\n')!;
    expect(p.meta).toEqual({ name: "a", model: "opus", personality: "Calm: always." });
    expect(p.body).toBe("Body here.");
    expect(parseAgentFile("no frontmatter")).toBeNull();
  });

  it("indexes a directory and writes agents.json via the CLI", () => {
    const dir = mkdtempSync(join(tmpdir(), "agents-"));
    const agents = join(dir, "agents");
    mkdirSync(agents);
    writeFileSync(join(agents, "b.md"), "---\nname: beta\ndescription: B\nmodel: haiku\ntools: Read, Grep\n---\nYou are **beta**. You test things.\n");
    writeFileSync(join(agents, "a.md"), "---\nname: alpha\nmodel: sonnet\npersonality: Quiet.\n---\nYou are alpha.\n");
    writeFileSync(join(agents, "bad.md"), "---\nname: Bad Name!\n---\nx\n");
    const idx = buildIndex(agents);
    expect(idx.map((a) => a.name)).toEqual(["alpha", "beta"]);
    expect(idx[1]).toMatchObject({ model: "haiku", tools: ["Read", "Grep"], personality: "You are beta.", systemPrompt: "You are **beta**. You test things." });

    const out = join(dir, "agents.json");
    execFileSync(process.execPath, ["scripts/build-agents-index.mjs", "--dir", agents, "--out", out], { stdio: "pipe" });
    const json = JSON.parse(readFileSync(out, "utf8"));
    expect(json.agents).toHaveLength(2);

    writeFileSync(join(agents, "c.md"), "---\nname: alpha\n---\ndup\n");
    expect(() => buildIndex(agents)).toThrow(/duplicate/);
  });

  it("indexes every real agent with a name, model and personality", () => {
    const idx = buildIndex(join(process.cwd(), ".claude/agents"));
    expect(idx.length).toBeGreaterThan(5);
    for (const a of idx) {
      expect(a.name).toMatch(/^[a-z0-9-]+$/);
      expect(["opus", "sonnet", "haiku", "inherit"]).toContain(a.model);
      expect(a.personality.length).toBeGreaterThan(0);
      expect(a.systemPrompt.length).toBeGreaterThan(0);
    }
  });
});
