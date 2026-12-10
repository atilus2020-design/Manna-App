# Example: turning a vague agent description into a precise one

The `description` is what Claude (and the orchestrator) routes on: "Claude uses each subagent's description to decide when to delegate tasks" (code.claude.com/docs/en/sub-agents). It must say **what the agent owns** and **when to use it**, and draw a **boundary** against neighbours, in one or two sentences.

## Case 1: vague first draft -> precise (agent-console-engineer)

**Before (vague draft):**
```yaml
description: Console expert. Helps with the console and backend stuff.
```

**Current file (real, as of 2026-12-10):**
```yaml
description: Builds the Agent Console - agents.json indexing of .claude/agents, the console UI, Claude API chat (streaming) and long jobs (background functions plus Blobs) inside Netlify Functions, propose_change tools, and the Approve flow that commits to GitHub and triggers a Netlify redeploy.
```

**After (proposed):**
```yaml
description: Builds and maintains the Agent Console - the agents.json index of .claude/agents, the console UI in src/console, and its Netlify Functions (console-login, agents, chat, agent-job, job-status, approve and netlify/functions/_lib) including the Claude API calls and the Approve-to-GitHub commit flow. Use for any change to those files; netlify.toml, env vars and Blobs settings go to netlify-engineer, and every change also needs a security-expert review.
```

**Why each change:**
| Problem | Evidence | Fix |
|---|---|---|
| "backend stuff" matches almost any request, and Manna has no backend beyond Functions | Claude routes on the description | name the exact files and folders (taken from the agent's own "You own" list) |
| The current text says what it builds but not **when to use** it | validator warning "description does not say when to use the agent" | add "Use for any change to those files" |
| Overlap with `netlify-engineer` ("Functions", "Blobs") | both descriptions mention Netlify Functions/Blobs; meta-agent rule: "If two descriptions would match the same request, sharpen them" | state the boundary: config/env/Blobs settings go to netlify-engineer |
| Required review not discoverable at routing time | routing table: Agent Console -> agent-console-engineer + security-expert + qa-engineer | mention the security review in the description |
| Length | docs: keep descriptions short (15,000-token combined limit; detail belongs in the body) | still two sentences; implementation detail (streaming, background jobs) stays in the body |

**YAML trap found while writing it:** the first attempt began `Builds and maintains the Agent Console: the agents.json ...`. An unquoted `: ` inside a plain YAML value does not parse, and Claude Code **skips** an agent file whose YAML doesn't parse. Manna files use ` - ` instead (or quote the value).

## Case 2: three sentences -> two (security-expert)

**Before (real):**
```yaml
description: Threat-models and reviews Manna security. Use for any change to Netlify Functions, the Agent Console, GitHub commits, auth, env vars, CSP or headers, agent tools, or user data handling. Has veto on security issues.
```
**After (proposed):**
```yaml
description: Threat-models and reviews Manna security, with veto on security issues. Use for any change to Netlify Functions, the Agent Console, GitHub commits, auth, env vars, CSP or headers, agent tools, or user data handling.
```
**Why:** the meta-agent standard asks for one or two sentences; the third sentence is a property of the role, so it folds into the first. No routing information is lost.

## Verification
Each variant was substituted into a scratch copy of the real file and run through `validate-agent-frontmatter.mjs` (see `examples/README.md` for commands and output):
- vague draft: passes format checks but warns "does not say when to use the agent" (the validator cannot judge vagueness; that still needs a human or a routing eval);
- colon version: `ERROR ... contains ': ' in an unquoted value, which is invalid YAML`;
- proposed "after": 0 errors, no description warnings.
