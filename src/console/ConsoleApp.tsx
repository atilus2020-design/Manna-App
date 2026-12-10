// Agent Console UI (docs/05 §2): login → agent list → chat with streaming, Stop, Continue, and proposal review.
// Lazy-loaded route chunk; not linked from the tab bar; noindex. All text is rendered as text nodes (escaped).
import { useEffect, useRef, useState } from "preact/hooks";
import { ViewHeading } from "../components/parts";
import {
  ApiError, chat, getAgents, listProposals, login, logout,
  type AgentsResponse, type ConsoleAgent, type ProposalSummary,
} from "./api";
import { ProposalCard } from "./ProposalCard";
import "./console.css";

type Phase = { kind: "loading" } | { kind: "login" } | { kind: "ready"; data: AgentsResponse } | { kind: "error"; text: string };

function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

export function ConsoleApp() {
  useNoIndex();
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [agent, setAgent] = useState<ConsoleAgent | null>(null);

  const load = async () => {
    try {
      setPhase({ kind: "ready", data: await getAgents() });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setPhase({ kind: "login" });
      else if (e instanceof ApiError && e.status === 503) setPhase({ kind: "error", text: "The console isn't configured on this deploy." });
      else setPhase({ kind: "error", text: "Couldn't reach the console. Check your connection and try again." });
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const expired = () => {
    setAgent(null);
    setPhase({ kind: "login" });
  };

  if (phase.kind === "loading") return <p role="status" class="text-secondary">Loading console…</p>;
  if (phase.kind === "error") {
    return (
      <div class="stack">
        <ViewHeading title="Agent Console" />
        <p role="alert">{phase.text}</p>
        <div><button type="button" class="btn btn-primary" onClick={() => { setPhase({ kind: "loading" }); void load(); }}>Try again</button></div>
      </div>
    );
  }
  if (phase.kind === "login") return <LoginView onDone={load} />;

  const signOut = async () => {
    try {
      await logout();
    } catch {
      /* cookie expires anyway */
    }
    expired();
  };

  return (
    <div class="stack stack-lg console">
      <header class="row row-between">
        {agent ? (
          <button type="button" class="btn btn-plain" onClick={() => setAgent(null)}>‹ All agents</button>
        ) : <span />}
        <button type="button" class="btn btn-secondary" onClick={signOut}>Sign out</button>
      </header>
      {agent ? (
        <ChatView key={agent.name} agent={agent} data={phase.data} onUnauthorized={expired} />
      ) : (
        <HomeView data={phase.data} onOpen={setAgent} onUnauthorized={expired} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function LoginView({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: Event) => {
    e.preventDefault();
    if (!pw) return setErr("Enter the console password.");
    setBusy(true);
    setErr(null);
    try {
      await login(pw);
      setPw("");
      onDone();
    } catch (e2) {
      if (e2 instanceof ApiError && e2.status === 401) setErr("That password isn't right.");
      else if (e2 instanceof ApiError && e2.status === 429) {
        const mins = e2.retryAfterS ? Math.ceil(e2.retryAfterS / 60) : null;
        setErr(mins ? `Too many attempts. Try again in about ${mins} minute${mins === 1 ? "" : "s"}.` : "Too many attempts. Try again later.");
      } else if (e2 instanceof ApiError && e2.status === 503) setErr("The console isn't configured on this deploy.");
      else setErr("Couldn't sign in. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form class="stack console-login card" onSubmit={submit} noValidate>
      <ViewHeading title="Agent Console" />
      <p class="text-secondary">Admin only. Sign in to chat with the Manna agents and review their proposed changes.</p>
      <div class="field">
        <label for="console-password">Password</label>
        <input
          id="console-password"
          class="input"
          type="password"
          autoComplete="current-password"
          value={pw}
          onInput={(e) => setPw((e.target as HTMLInputElement).value)}
          aria-invalid={err ? "true" : undefined}
          aria-describedby={err ? "console-login-error" : undefined}
        />
        {err ? <p id="console-login-error" class="field-error" role="alert">{err}</p> : null}
      </div>
      <button type="submit" class="btn btn-primary btn-block" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}

// ---------------------------------------------------------------------------

function HomeView({ data, onOpen, onUnauthorized }: { data: AgentsResponse; onOpen: (a: ConsoleAgent) => void; onUnauthorized: () => void }) {
  const [proposals, setProposals] = useState<ProposalSummary[] | null>(null);
  useEffect(() => {
    listProposals()
      .then(setProposals)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) onUnauthorized();
        else setProposals([]);
      });
  }, []);
  const pending = (proposals ?? []).filter((p) => p.status === "proposed" || p.status === "committing");
  const recent = (proposals ?? []).filter((p) => p.status !== "proposed" && p.status !== "committing").slice(0, 10);
  const update = (s: ProposalSummary) => setProposals((ps) => (ps ?? []).map((p) => (p.id === s.id ? s : p)));
  return (
    <>
      <ViewHeading title="Agent Console" />
      {!data.chatEnabled ? <p class="card" role="note">Chat is off on this deploy (no Claude API key). You can still review proposals.</p> : null}
      <section class="stack" aria-labelledby="agents-h">
        <h2 id="agents-h" class="h2">Agents</h2>
        <ul class="list-plain stack console-agents">
          {data.agents.map((a) => (
            <li key={a.name}>
              <button
                type="button"
                class="card console-agent"
                onClick={() => onOpen(a)}
              >
                <span class="row row-between">
                  <strong class="console-agent-name">{a.name}</strong>
                  <span class="badge console-model" title={a.modelId}>{a.model}</span>
                </span>
                <span class="console-personality">{a.personality}</span>
                <span class="text-sm text-secondary">{a.description}</span>
              </button>
            </li>
          ))}
        </ul>
        {data.agents.length === 0 ? <p class="text-secondary">No agents found in this build.</p> : null}
      </section>
      <section class="stack" aria-labelledby="proposals-h">
        <h2 id="proposals-h" class="h2">Proposals waiting for review</h2>
        {proposals === null ? (
          <p role="status" class="text-secondary">Loading proposals…</p>
        ) : pending.length === 0 ? (
          <p class="text-secondary">Nothing to review.</p>
        ) : (
          pending.map((p) => <ProposalCard key={p.id} summary={p} branch={data.branch} onChange={update} onUnauthorized={onUnauthorized} />)
        )}
        {recent.length ? (
          <details class="stack">
            <summary>Recent decisions ({recent.length})</summary>
            {recent.map((p) => <ProposalCard key={p.id} summary={p} branch={data.branch} onChange={update} onUnauthorized={onUnauthorized} />)}
          </details>
        ) : null}
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------

interface Turn {
  id: number;
  role: "user" | "assistant";
  text: string;
  activities: string[];
  proposals: ProposalSummary[];
  note?: string;
}

let turnSeq = 0;

function ChatView({ agent, data, onUnauthorized }: { agent: ConsoleAgent; data: AgentsResponse; onUnauthorized: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [canContinue, setCanContinue] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const conv = useRef<string | undefined>(undefined);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const patchLast = (f: (t: Turn) => Turn) =>
    setTurns((ts) => {
      const i = ts.length - 1;
      if (i < 0 || ts[i].role !== "assistant") return ts;
      const next = ts.slice();
      next[i] = f(ts[i]);
      return next;
    });

  const run = async (message?: string) => {
    if (busy) return;
    setError(null);
    setCanContinue(false);
    const ctl = new AbortController();
    abortRef.current = ctl;
    setBusy(true);
    setStatus("Sending…");
    setTurns((ts) => [
      ...ts,
      ...(message ? [{ id: ++turnSeq, role: "user" as const, text: message, activities: [], proposals: [] }] : []),
      { id: ++turnSeq, role: "assistant" as const, text: "", activities: [], proposals: [] },
    ]);
    try {
      const events = chat(
        message ? { agent: agent.name, conversationId: conv.current, message } : { agent: agent.name, conversationId: conv.current, continue: true },
        ctl.signal,
      );
      for await (const ev of events) {
        switch (ev.type) {
          case "start":
            conv.current = ev.conversationId;
            setStatus("Thinking…");
            break;
          case "thinking":
            setStatus("Thinking…");
            break;
          case "text":
            setStatus("Writing…");
            patchLast((t) => ({ ...t, text: t.text + ev.t }));
            break;
          case "activity":
            setStatus(ev.text);
            patchLast((t) => ({ ...t, activities: [...t.activities, ev.text].slice(-30) }));
            break;
          case "proposal":
            patchLast((t) => ({ ...t, proposals: [...t.proposals, ev.proposal] }));
            break;
          case "continue":
            conv.current = ev.conversationId;
            setCanContinue(true);
            patchLast((t) => ({ ...t, note: "Paused at the time limit for one turn. Press Continue to let the agent carry on." }));
            break;
          case "error":
            setError(ev.message ?? "Something went wrong.");
            break;
          case "done":
            if (ev.stop === "max_tokens") patchLast((t) => ({ ...t, note: "The reply hit its length limit." }));
            break;
        }
      }
    } catch (e) {
      if (ctl.signal.aborted) {
        patchLast((t) => ({ ...t, note: "Stopped." }));
      } else if (e instanceof ApiError && e.status === 401) {
        onUnauthorized();
        return;
      } else if (e instanceof ApiError && e.status === 429) {
        setError("Too many messages. Wait a minute and try again.");
      } else if (e instanceof ApiError && e.status === 503) {
        setError(e.message && e.message !== e.code ? e.message : "Chat is unavailable on this deploy.");
      } else {
        setError("The connection dropped. Your conversation is saved; send again or press Continue.");
        if (conv.current) setCanContinue(true);
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
      setStatus("");
      setTurns((ts) => ts.filter((t) => !(t.role === "assistant" && !t.text && !t.activities.length && !t.proposals.length && !t.note)));
    }
  };

  const submit = (e: Event) => {
    e.preventDefault();
    const m = input.trim();
    if (!m || busy) return;
    setInput("");
    void run(m);
  };

  const updateProposal = (s: ProposalSummary) =>
    setTurns((ts) => ts.map((t) => ({ ...t, proposals: t.proposals.map((p) => (p.id === s.id ? s : p)) })));

  return (
    <section class="stack console-chat" aria-labelledby="chat-h">
      <div class="stack-sm stack">
        <ViewHeading title={agent.name} docTitle={`${agent.name} · Agent Console`} />
        <p class="row text-sm text-secondary">
          <span class="badge console-model" title={agent.modelId}>{agent.model}</span>
          <span>{agent.personality}</span>
        </p>
        <h2 id="chat-h" class="visually-hidden">Conversation</h2>
      </div>
      <ol class="list-plain stack console-transcript" aria-label="Messages">
        {turns.length === 0 ? (
          <li class="text-secondary">Ask {agent.name} something. It can read the repository and propose changes; nothing is committed until you approve it.</li>
        ) : null}
        {turns.map((t) => (
          <li key={t.id} class={`console-msg console-msg-${t.role}`}>
            <span class="visually-hidden">{t.role === "user" ? "You:" : `${agent.name}:`}</span>
            {t.text ? <div class="console-text">{t.text}</div> : null}
            {t.activities.length ? (
              <ul class="list-plain console-activity text-sm text-secondary" aria-label="Agent activity">
                {t.activities.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            ) : null}
            {t.proposals.map((p) => (
              <ProposalCard key={p.id} summary={p} branch={data.branch} onChange={updateProposal} onUnauthorized={onUnauthorized} />
            ))}
            {t.note ? <p class="text-sm text-secondary">{t.note}</p> : null}
          </li>
        ))}
      </ol>
      <p role="status" class="text-sm text-secondary console-status-line">{status}</p>
      {error ? <p role="alert" class="field-error">{error}</p> : null}
      <form class="stack-sm stack" onSubmit={submit}>
        <div class="field">
          <label for="console-input">Message to {agent.name}</label>
          <textarea
            ref={inputRef}
            id="console-input"
            class="input console-input"
            rows={3}
            maxLength={8000}
            value={input}
            disabled={!data.chatEnabled}
            onInput={(e) => setInput((e.target as HTMLTextAreaElement).value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(e);
            }}
          />
          <p class="field-hint">Ctrl or Cmd + Enter to send.</p>
        </div>
        <div class="row">
          {busy ? (
            <button type="button" class="btn btn-secondary" onClick={() => abortRef.current?.abort()}>Stop</button>
          ) : (
            <button type="submit" class="btn btn-primary" disabled={!data.chatEnabled || !input.trim()}>Send</button>
          )}
          {canContinue && !busy ? (
            <button type="button" class="btn btn-secondary" onClick={() => void run()}>Continue</button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
