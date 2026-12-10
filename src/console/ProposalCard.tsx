// One agent proposal: rationale, files, escaped unified diffs with risk highlights, Approve (two-step), Reject,
// Copy patch (docs/05 §2). Diffs are rendered as text nodes only — never as HTML.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { ApiError, approveProposal, getProposal, rejectProposal, type ProposalDetail, type ProposalFile, type ProposalSummary } from "./api";
import { diffLines, riskOf, toHunks, toPatch } from "./diff";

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
                    {l.t + l.text}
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
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string; href?: string } | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const titleId = `proposal-${summary.id}`;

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
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) return onUnauthorized();
    const text = e instanceof ApiError ? (e.message || e.code) : "Something went wrong.";
    setMsg({ kind: "error", text: e instanceof ApiError && e.status === 429 ? "Too many approvals. Wait a minute and try again." : text });
  };

  const approve = async () => {
    if (!detail) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await approveProposal(summary.id, detail.contentHash);
      onChange({ ...summary, status: "committed", commitSha: r.commitSha });
      setMsg({ kind: "ok", text: r.alreadyCommitted ? "Already committed." : `Committed ${r.commitSha?.slice(0, 7) ?? ""}. Netlify will redeploy.`, href: r.commitUrl?.startsWith("https://github.com/") ? r.commitUrl : undefined });
    } catch (e) {
      if (e instanceof ApiError && e.code === "changed") setDetail(null);
      if (e instanceof ApiError && (e.code === "conflict" || e.code === "invalid")) {
        onChange({ ...summary, status: e.code, error: e.message });
      }
      fail(e);
    } finally {
      setBusy(false);
      setConfirming(false);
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
        <h3 id={titleId} class="h3">{summary.title}</h3>
        <StatusBadge status={summary.status} />
      </div>
      <p class="text-sm text-secondary">
        From {summary.agent} · {n} file{n === 1 ? "" : "s"}: {summary.files.map((f) => f.path).join(", ")}
      </p>
      {summary.error ? <p class="text-sm" role="note">{summary.error}</p> : null}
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
              <p>{detail.rationale}</p>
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
          <div class="console-confirm stack-sm stack" role="group" aria-label="Confirm commit">
            <p><strong>Commit {n} file{n === 1 ? "" : "s"} to {branch ?? "the branch"} and redeploy?</strong></p>
            <div class="row">
              <button ref={confirmRef} type="button" class="btn btn-primary" disabled={busy} onClick={approve}>
                {busy ? "Committing…" : "Commit and redeploy"}
              </button>
              <button type="button" class="btn btn-secondary" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
            </div>
          </div>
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
