// Deploy-context gate for secret-bearing features (Agent Console, GitHub writes). Owner: security-expert.
// Netlify sets CONTEXT per deploy: "production", "deploy-preview", "branch-deploy", or "dev" under `netlify dev`.
// Deploy Previews run PR-controlled function code, so even if a secret is mis-scoped to "All contexts" in the
// Netlify UI, the console and GitHub access stay off outside production (and local `netlify dev`).

const ALLOWED_CONTEXTS = new Set(["production", "dev"]);

export function secretsContextAllowed(): boolean {
  return ALLOWED_CONTEXTS.has(process.env.CONTEXT ?? "");
}
