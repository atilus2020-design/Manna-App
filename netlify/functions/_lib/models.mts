// Agent frontmatter `model` → Claude API model ID (docs/05 §1). Keep this the ONLY place that maps models.
// Owner: agent-console-engineer. IDs from the Claude API model table; re-check GET /v1/models when upgrading.

export const DEFAULT_MODEL = "claude-opus-5-5";

const ALIASES: Record<string, string> = {
  opus: "claude-opus-5-5",
  inherit: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5",
};

/** Explicit IDs are passed through only when they look like a Claude model ID. */
const EXPLICIT_ID = /^claude-[a-z0-9-]{3,60}$/;

export function MODEL_FOR(alias: unknown): string {
  if (typeof alias !== "string") return DEFAULT_MODEL;
  const a = alias.trim().toLowerCase();
  if (!a) return DEFAULT_MODEL;
  if (ALIASES[a]) return ALIASES[a];
  if (EXPLICIT_ID.test(a)) return a;
  return DEFAULT_MODEL;
}

/**
 * Server-side refusal fallback (`fallbacks: "default"`, beta server-side-fallback-2026-07-01).
 * Claude Haiku 5.5 has no server-side fallback: the parameter must be omitted for it.
 */
export function supportsServerFallback(modelId: string): boolean {
  return !modelId.startsWith("claude-haiku-");
}
