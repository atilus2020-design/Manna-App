// One agent proposal: rationale, files, escaped unified diffs with risk highlights, Approve (two-step, with the
// console password as step-up), Reject, Copy patch (docs/05 §2). Diffs are rendered as text nodes only — never as
// HTML — and invisible/bidi control characters are shown as visible ⟦U+XXXX⟧ markers.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { ApiError, approveProposal, getProposal, rejectProposal, type ProposalDetail, type ProposalFile, type ProposalSummary } from "./api";
import { diffLines, isExecutablePath, riskOf, toHunks, toPatch, visible } from "./diff";

const STATUS_LABEL: Record<string, string> = {
  proposed: "Waiting for review",
  committing: "Committing…",
  committed: "Committed",
  conflict: "Conflict",
  rejected: "Rejected",
  invalid: "Failed checks",
};

export function StatusBadge({ status }: { status: string }) {
  return <span class={`badge console-status console-status-${status}`}>{STATUS_LABEL[status] ?? status}</span>;
}

function FileDiff({ file }: { file: ProposalFile }) {
  const { hunks, added, removed, risky } = useMemo(() => {
    const after = file.action === "delete" ? "" : (file.content ?? "");
    const ops = diffLines(file.before ?? "", after);
    const hunks = toHunks(ops);
    let added = 0, removed = 0, risky = 0;
    for (const o of ops) {
      if (o.t === "+") { added++; if (riskOf(o.text)) risky++; }
      else if (o.t === "-") removed++;
    }
    return { hunks, added, removed, risky };
  }, [file]);
  const actionLabel = file.action === "create" ? "new file" : file.action === "delete" ? "deleted" : "modified";
  return (
    <details class="console-file" open={hunks.length > 0 && added + removed <= 400}>
      <summary>
        <code class="console-path">{file.path}</code>{" "}
        <span class="text-sm text-secondary">
          {actionLabel}, +{added} −{removed}
          {risky ? `, ${risky} line${risky === 1 ? "" : "s"} to check` : ""}
        </span>
      </summary>
      {hunks.length === 0 ? (
        <p class="text-sm text-secondary">No line changes.</p>
      ) : (
        <pre class="console-diff" aria-label={`Diff of ${file.path}`} tabIndex={0}>
          {hunks.map((h, hi) => (
            <span key={hi}>
              <span class="diff-hunk">{h.header + "\n"}</span>
              {h.lines.map((l, li) => {
                const risk = l.t === "+" ? riskOf(l.text) : null;
                const cls = l.t === "+" ? "diff-add" : l.t === "-" ? "diff-del" : "diff-ctx";
                return (
                  <span key={li} class={`diff-line ${cls}${risk ? " diff-risk" : ""}`}>
                    {l.t + visible(l.text)}
                    {risk ? <span class="diff-flag">{`  [check: ${risk}]`}</span> : null}
                    {"\n"}
                  </span>
                );
              })}
            </span>
          ))}
        </pre>
      )}
    </details>
  );
}

interface Props {
  summary: ProposalSummary;
  branch: string | null;
  onChange: (s: ProposalSummary) => void;
  onUnauthorized: () => void;
  defaultOpen?: boolean;
}

export function ProposalCard({ summary, branch, onChange, onUnauthorized, defaultOpen = false }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const [detail, setDetail] = useState<ProposalDetail | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string; href?: string } | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const titleId = `proposal-${summary.id}`;
  const pwId = `approve-password-${summary.id}`;
  const pwErrId = `approve-password-error-${summary.id}`;
  const warnId = `proposal-warning-${summary.id}`;
  const executable = summary.files.filter((f) => isExecutablePath(f.path)).map((f) => f.path);

  useEffect(() => {
    if (!open || detail) return;
    let live = true;
    getProposal(summary.id)
      .then((d) => live && setDetail(d))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) onUnauthorized();
        else if (live) setLoadErr("Couldn't load this proposal.");
      });
    return () => {
      live = false;
    };
  }, [open, summary.id, detail]);

  useEffect(() => {
    if (confirming) passwordRef.current?.focus();
    else {
      setPassword("");
      setPwErr(null);
    }
  }, [confirming]);

  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) return onUnauthorized();
    const text = e instanceof ApiError ? (e.message || e.code) : "Something went wrong.";
    setMsg({ kind: "error", text: e instanceof ApiError && e.status === 429 ? "Too many approvals. Wait a minute and try again." : text });
  };

  const approve = async (ev?: Event) => {
    ev?.preventDefault();
    if (!detail || busy) return;
    if (!password) {
      setPwErr("Enter the console password to approve.");
      passwordRef.current?.focus();
      return;
    }
    const pw = password;
    setPassword(""); // never keep the password in state longer than one request
    setBusy(true);
    setMsg(null);
    setPwErr(null);
    let close = true;
    try {
      const r = await approveProposal(summary.id, detail.contentHash, pw);
      onChange({ ...summary, status: "committed", commitSha: r.commitSha });
      const text = r.alreadyCommitted ? "Already committed." : `Committed ${r.commitSha?.slice(0, 7) ?? ""}. Netlify will redeploy.`;
      setMsg({ kind: r.warning ? "error" : "ok", text: r.warning ? `${text} ${r.warning}` : text, href: r.commitUrl?.startsWith("https://github.com/") ? r.commitUrl : undefined });
    } catch (e) {
      if (e instanceof ApiError && (e.code === "invalid_password" || e.code === "password_required")) {
        // Wrong step-up password: stay in the confirm step (it is not a lost session).
        close = false;
        setPwErr(e.code === "invalid_password" ? "That password isn't right. Nothing was committed." : "Enter the console password to approve.");
        passwordRef.current?.focus();
        return;
      }
      if (e instanceof ApiError && e.code === "locked") {
        setMsg({ kind: "error", text: "Too many password attempts. Approving is locked for a while; nothing was committed." });
        return;
      }
      if (e instanceof ApiError && e.code === "changed") setDetail(null);
      if (e instanceof ApiError && (e.code === "conflict" || e.code === "invalid")) {
        onChange({ ...summary, status: e.code, error: e.message });
      }
      fail(e);
    } finally {
      setBusy(false);
      if (close) setConfirming(false);
    }
  };

  const reject = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await rejectProposal(summary.id);
      onChange({ ...summary, status: "rejected" });
      setMsg({ kind: "ok", text: "Rejected." });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!detail) return;
    try {
      await navigator.clipboard.writeText(toPatch(detail.files));
      setMsg({ kind: "ok", text: "Patch copied." });
    } catch {
      setMsg({ kind: "error", text: "Couldn't copy. Select the diff text instead." });
    }
  };

  const n = summary.files.length;
  const pending = summary.status === "proposed";
  return (
    <article class="card stack console-proposal" aria-labelledby={titleId}>
      <div class="row row-between">
        <h3 id={titleId} class="h3">{visible(summary.title)}</h3>
        <StatusBadge status={summary.status} />
      </div>
      <p class="text-sm text-secondary">
        From {summary.agent} · {n} file{n === 1 ? "" : "s"}: {summary.files.map((f) => f.path).join(", ")}
      </p>
      {summary.error ? <p class="text-sm" role="note">{visible(summary.error)}</p> : null}
      {executable.length ? (
        <div id={warnId} class="console-warning" role="note">
          <p><strong>This proposal changes code that runs.</strong></p>
          <p class="text-sm">
            {executable.join(", ")} {executable.length === 1 ? "is" : "are"} app or test code. Code from a proposal can
            do anything this site can, including in this console. Read every changed line before you approve.
          </p>
        </div>
      ) : null}
      <div class="row">
        <button type="button" class="btn btn-secondary" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Hide changes" : "Review changes"}
        </button>
      </div>
      {open ? (
        detail ? (
          <div class="stack">
            <div class="console-rationale">
              <h4 class="text-sm">Why</h4>
              <p>{visible(detail.rationale)}</p>
            </div>
            <p class="text-sm text-secondary">
              Based on <code>{detail.baseSha.slice(0, 7)}</code> of {detail.repo} ({detail.branch}).
            </p>
            {detail.files.map((f) => <FileDiff key={f.path} file={f} />)}
            <div class="row">
              <button type="button" class="btn btn-secondary" onClick={copy}>Copy patch</button>
            </div>
          </div>
        ) : loadErr ? (
          <p role="alert">{loadErr}</p>
        ) : (
          <p role="status" class="text-secondary">Loading changes…</p>
        )
      ) : null}
      {pending ? (
        confirming ? (
          <form class="console-confirm stack-sm stack" aria-label="Confirm commit" onSubmit={approve} noValidate>
            <p><strong>Commit {n} file{n === 1 ? "" : "s"} to {branch ?? "the branch"} and redeploy?</strong></p>
            {executable.length ? <p class="text-sm">It changes code that runs: {executable.join(", ")}.</p> : null}
            <div class="field">
              <label for={pwId}>Console password (required to approve)</label>
              <input
                ref={passwordRef}
                id={pwId}
                class="input"
                type="password"
                autoComplete="current-password"
                value={password}
                disabled={busy}
                onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
                aria-invalid={pwErr ? "true" : undefined}
                aria-describedby={pwErr ? pwErrId : undefined}
              />
              {pwErr ? <p id={pwErrId} class="console-confirm-error" role="alert">{pwErr}</p> : null}
            </div>
            <div class="row">
              <button type="submit" class="btn btn-primary" disabled={busy}>
                {busy ? "Committing…" : "Commit and redeploy"}
              </button>
              <button type="button" class="btn btn-secondary" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
            </div>
          </form>
        ) : (
          <div class="row">
            {detail ? (
              <button type="button" class="btn btn-primary" disabled={busy} onClick={() => setConfirming(true)}>Approve…</button>
            ) : (
              <span class="text-sm text-secondary">Review the changes to approve.</span>
            )}
            <button type="button" class="btn btn-danger" disabled={busy} onClick={reject}>Reject</button>
          </div>
        )
      ) : null}
      <div aria-live="polite">
        {msg ? (
          <p class={msg.kind === "error" ? "field-error" : "text-sm"} role={msg.kind === "error" ? "alert" : undefined}>
            {msg.text}{" "}
            {msg.href ? <a href={msg.href} target="_blank" rel="noopener noreferrer">View commit</a> : null}
          </p>
        ) : null}
      </div>
    </article>
  );
}
