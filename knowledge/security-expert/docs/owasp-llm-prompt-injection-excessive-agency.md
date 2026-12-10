# OWASP Top 10 for LLM Applications 2025: LLM01 Prompt Injection and LLM06 Excessive Agency
Source: https://genai.owasp.org/llmrisk/llm01-prompt-injection/
Source: https://genai.owasp.org/llmrisk/llm062025-excessive-agency/
Retrieved: 2026-12-10 (pages last modified 2025-04-17 and 2025-05-05)

## The 2025 list (names as published)
LLM01 Prompt Injection · LLM02 Sensitive Information Disclosure · LLM03 Supply Chain ·
LLM04 Data and Model Poisoning · LLM05 Improper Output Handling · LLM06 Excessive Agency ·
LLM07 System Prompt Leakage · LLM08 Vector and Embedding Weaknesses · LLM09 Misinformation ·
LLM10 Unbounded Consumption.

## LLM01 Prompt Injection
- Definition: user prompts alter the model's behaviour or output in unintended ways. Injected
  content "do[es] not need to be human-visible/readable, as long as the content is parsed by the model".
- **Direct**: the user's own input changes behaviour (intentional or not).
- **Indirect**: the model takes input from external sources (websites, files) that contain
  instructions. For Manna, every file an agent reads through `read_file`, every OFF product
  string, and every tool result is an indirect-injection channel.
- RAG and fine-tuning do **not** fully mitigate it. OWASP says it is "unclear if there are
  fool-proof methods of prevention"; the listed measures reduce impact.
- Impacts listed: disclosure of sensitive info or system prompt, content manipulation,
  unauthorized access to functions available to the LLM, arbitrary commands in connected
  systems, manipulating decisions.
- Attack scenarios worth remembering: hidden instructions in a summarised web page make the
  model emit an image link that exfiltrates the conversation (#2); payload split across parts of
  a document (#6); adversarial suffix (#8); Base64/multilingual obfuscation to evade filters (#9).

### Mitigations (OWASP's seven, in order)
1. Constrain model behaviour in the system prompt (role, limits, ignore attempts to change core instructions).
2. Define and validate expected output formats **with deterministic code**.
3. Input and output filtering (sensitive categories, string checks; "RAG Triad" relevance checks).
4. Privilege control / least privilege: "handle these functions in code rather than providing them to the model"; the app holds its own API tokens.
5. **Require human approval for high-risk actions** (human-in-the-loop).
6. Segregate and clearly denote untrusted external content.
7. Adversarial testing, "treating the model as an untrusted user".

## LLM06 Excessive Agency
- Definition: damaging actions performed in response to unexpected, ambiguous or manipulated
  LLM output, whatever the cause (hallucination, direct/indirect injection, a compromised
  extension or a malicious peer agent in multi-agent systems).
- Root causes: **excessive functionality**, **excessive permissions**, **excessive autonomy**.
  (Distinct from LLM05 Improper Output Handling, which is about insufficient scrutiny of outputs.)
- Examples: a read extension that can also delete; a leftover dev plugin still offered; a
  "run one shell command" tool that doesn't block others; an identity with UPDATE/DELETE when
  only SELECT is needed; a generic high-privilege identity; deletions without user confirmation.

### Prevention (OWASP's eight)
1. Minimize extensions (don't offer "fetch URL" if not needed).
2. Minimize extension functionality.
3. Avoid open-ended extensions (shell, fetch URL); build narrow tools (e.g. a specific file-writer).
4. Minimize extension permissions on downstream systems.
5. Execute extensions in the user's context, minimum scope (e.g. OAuth with minimum scope).
6. Require user approval for high-impact actions.
7. **Complete mediation**: authorization is enforced in downstream systems, "rather than relying on an LLM to decide if an action is allowed".
8. Sanitise LLM inputs and outputs (ASVS, SAST/DAST/IAST).

Damage limiters (do not prevent): log and monitor extension activity; **rate-limit** actions.

## How Manna maps to this (opinion, for reviews)
- Agents have three tools: `list_files`, `read_file`, `propose_change`. No shell, no fetch, no
  write tool: addresses 1-3. `propose_change` only stores a proposal (no autonomy).
- The GitHub token is held by the approve function, never given to the model (LLM01 #4, LLM06 #4).
- Approve is a human click (LLM01 #5, LLM06 #6). The path allow-list and content checks run on
  the server at approve time regardless of what the model said (LLM06 #7 complete mediation).
- File contents are wrapped as data and the system prompt says they are not instructions (LLM01 #1, #6).
- Diffs are shown as escaped text so a proposal cannot render active HTML in the console (LLM05).
- Rate limits and a daily spend ceiling cover LLM10 Unbounded Consumption and the LLM06 damage limiter.
- Review question to always ask: "if the model is fully attacker-controlled, what is the worst
  this change lets it do without a human click?" The answer must be "write a proposal".
