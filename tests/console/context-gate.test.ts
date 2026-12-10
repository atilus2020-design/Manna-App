// Secret-bearing features stay off outside production (and `netlify dev`), and only fine-grained PATs are accepted.
import { afterEach, describe, expect, it, vi } from "vitest";
import { consoleSecrets } from "../../netlify/functions/_lib/auth.mts";
import { githubConfig } from "../../netlify/functions/_lib/github.mts";
import { setConsoleEnv } from "./helpers";

afterEach(() => vi.unstubAllEnvs());

describe("deploy-context gate", () => {
  it("enables the console and GitHub in production and netlify dev", () => {
    for (const ctx of ["production", "dev"]) {
      setConsoleEnv({ CONTEXT: ctx });
      expect(consoleSecrets()).not.toBeNull();
      expect(githubConfig()).not.toBeNull();
    }
  });

  it("disables both on Deploy Previews, branch deploys and when CONTEXT is unset, even with secrets present", () => {
    for (const ctx of ["deploy-preview", "branch-deploy", "", undefined]) {
      setConsoleEnv({ CONTEXT: ctx });
      expect(consoleSecrets()).toBeNull();
      expect(githubConfig()).toBeNull();
    }
  });
});

describe("GitHub token type", () => {
  it("refuses classic and other non-fine-grained tokens", () => {
    for (const token of ["ghp_" + "a".repeat(36), "gho_" + "a".repeat(36), "some-token"]) {
      setConsoleEnv({ GITHUB_TOKEN: token });
      expect(githubConfig()).toBeNull();
    }
    setConsoleEnv({ GITHUB_TOKEN: "github_pat_" + "a".repeat(40) });
    expect(githubConfig()).not.toBeNull();
  });
});
