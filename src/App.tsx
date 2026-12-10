import { useEffect, useMemo, useState } from "react";
import { detectSensitiveSpans } from "./features/privacy/detector";
import { applyRedactions, TOKEN_RE } from "./features/privacy/redactor";
import { analyzeLocally, normalizeAnalysis } from "./lib/localAnalysis";
import { SAMPLES } from "./lib/sample";
import type { BriefAnalysis, EngineInfo, SavedBrief, SourceType, SpanCandidate } from "./lib/schemas";
import { loadSavedBriefs, newId, removeSavedBrief, upsertSavedBrief } from "./lib/storage";
import { FindingsPanel } from "./components/FindingsPanel";
import { AnalysisResults } from "./components/AnalysisResults";
import { HistoryPanel } from "./components/HistoryPanel";

const MAX_CHARS = 12000;

function HighlightedPreview({ text }: { text: string }) {
  if (!text.trim()) {
    return <p className="sanitized-preview"><span className="empty">Your sanitized text will appear here — redacted values become tokens like [EMAIL_1]. The AI only ever sees this version.</span></p>;
  }
  const parts = text.split(TOKEN_RE);
  const tokens = text.match(new RegExp(TOKEN_RE.source, "g")) ?? [];
  let t = 0;
  return (
    <p className="sanitized-preview" aria-label="Sanitized preview">
      {parts.map((part, i) => {
        // split() with one capture group interleaves token text at odd indexes
        if (i % 2 === 1) {
          const token = tokens[t++] ?? part;
          const cat = token.match(/^\[(.+)_/)?.[1] ?? "EMAIL";
          return (
            <mark key={i} className={`tok tok-${cat}`}>{token}</mark>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </p>
  );
}

export default function App() {
  const [rawText, setRawText] = useState("");
  const [spans, setSpans] = useState<SpanCandidate[]>([]);
  const [title, setTitle] = useState("");
  const [sourceType, setSourceType] = useState<SourceType>("client_request");
  const [analysis, setAnalysis] = useState<BriefAnalysis | null>(null);
  const [engine, setEngine] = useState<EngineInfo | null>(null);
  const [status, setStatus] = useState("Ready — paste a brief or load a synthetic sample to begin.");
  const [busy, setBusy] = useState(false);
  const [savedItems, setSavedItems] = useState<SavedBrief[]>([]);
  const [previewOverride, setPreviewOverride] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);

  // Anonymous Netlify session (also mirrors to Netlify DB when deployed there).
  useEffect(() => {
    setSavedItems(loadSavedBriefs());
    fetch("/api/session", { credentials: "same-origin" }).catch(() => {
      /* local-only mode: persistence falls back to this browser */
    });
  }, []);

  // Re-scan instantly on every keystroke — redaction can never be forgotten.
  useEffect(() => {
    setSpans(detectSensitiveSpans(rawText));
  }, [rawText]);

  const { sanitizedText, redactionMap } = useMemo(() => {
    if (previewOverride !== null) return { sanitizedText: previewOverride, redactionMap: {} as Record<string, string> };
    return applyRedactions(rawText, spans);
  }, [rawText, spans, previewOverride]);

  const wordCount = rawText.trim() ? rawText.trim().split(/\s+/).length : 0;
  const redactCount = spans.filter((s) => s.redact).length;

  function loadSample(id: string) {
    const sample = SAMPLES.find((s) => s.id === id);
    if (!sample) return;
    setPreviewOverride(null);
    setAnalysis(null);
    setEngine(null);
    setTitle(sample.title);
    setSourceType(sample.sourceType);
    setRawText(sample.text);
    setStatus(`Loaded synthetic sample “${sample.title}”. Scan results appear automatically — try toggling a finding off.`);
  }

  function toggleSpan(id: string) {
    setSpans((prev) => prev.map((s) => (s.id === id ? { ...s, redact: !s.redact } : s)));
  }

  function resetSpans() {
    setSpans((prev) => prev.map((s) => ({ ...s, redact: true })));
  }

  function clearWorkspace() {
    setRawText("");
    setPreviewOverride(null);
    setAnalysis(null);
    setEngine(null);
    setTitle("");
    setStatus("Workspace cleared. The original text was only ever in this tab.");
  }

  async function runAnalysis() {
    const text = sanitizedText.trim();
    if (!text) {
      setStatus("Nothing to analyze — add text first.");
      return;
    }
    setBusy(true);
    setStatus("Sending only the sanitized preview for analysis…");
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ sanitizedText: text, sourceType }),
      });
      const data = (await res.json().catch(() => null)) as
        | { analysis?: unknown; engine?: string; notice?: string; error?: string }
        | null;
      if (!res.ok || !data?.analysis) {
        throw new Error(data?.error || `Analysis endpoint returned ${res.status}`);
      }
      setAnalysis(normalizeAnalysis(data.analysis));
      const isAi = data.engine === "ai";
      setEngine({
        engine: isAi ? "ai" : "local",
        notice: data.notice || (isAi ? "AI analysis (sanitized text only)." : "Built-in local engine."),
      });
      setStatus(
        isAi
          ? "Analysis ready — review the tasks before accepting any of them."
          : "Analysis ready from the built-in local engine (no AI key configured).",
      );
    } catch {
      // Plain `vite dev`, no key, or functions unreachable: the demo never dead-ends.
      setAnalysis(analyzeLocally(text, sourceType));
      setEngine({
        engine: "local",
        notice:
          "Functions/AI unavailable in this environment — used the built-in local engine. On Netlify, add OPENAI_API_KEY for AI analysis.",
      });
      setStatus("Analysis ready from the built-in local engine. Deploy on Netlify with an AI key for model-powered briefs.");
    } finally {
      setBusy(false);
    }
  }

  async function saveBrief() {
    if (!analysis) return;
    setSaveBusy(true);
    const brief: SavedBrief = {
      id: newId(),
      serverId: null,
      title: title.trim() || analysis.summary.text.slice(0, 60) || "Untitled brief",
      sourceType,
      createdAt: new Date().toISOString(),
      sanitizedText,
      analysis,
      engine: engine?.engine ?? "local",
    };
    setSavedItems(upsertSavedBrief(brief));
    setStatus("Saved in this browser (sanitized text only).");

    try {
      await fetch("/api/session", { credentials: "same-origin" });
      const res = await fetch("/api/work-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          title: brief.title,
          sourceType: brief.sourceType,
          sanitizedText: brief.sanitizedText,
          analysis: brief.analysis,
        }),
      });
      const data = (await res.json().catch(() => null)) as { id?: string; backend?: string } | null;
      if (res.ok && data?.id) {
        const backend = data.backend === "blobs" ? "blobs" : "database";
        const synced: SavedBrief = { ...brief, serverId: data.id, backend };
        setSavedItems(upsertSavedBrief(synced));
        setStatus(
          backend === "blobs"
            ? "Saved server-side in Netlify Blobs and this browser (sanitized text only)."
            : "Saved to Netlify DB and this browser (sanitized text only).",
        );
      }
    } catch {
      /* stays browser-only — that is the designed fallback */
    } finally {
      setSaveBusy(false);
    }
  }

  function loadBrief(item: SavedBrief) {
    setPreviewOverride(item.sanitizedText);
    setRawText("");
    setTitle(item.title);
    setSourceType(item.sourceType);
    setAnalysis(item.analysis);
    setEngine({
      engine: item.engine,
      notice: "Loaded from saved briefs — the original text was never stored, so contacts stay as placeholders.",
    });
    setStatus(`Opened “${item.title}”. This is the sanitized copy; the raw original was never saved.`);
    document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function deleteBrief(item: SavedBrief) {
    setSavedItems(removeSavedBrief(item.id));
    setStatus(`Deleted “${item.title}”.`);
    if (item.serverId) {
      try {
        await fetch(`/api/work-items/${encodeURIComponent(item.serverId)}`, {
          method: "DELETE",
          credentials: "same-origin",
        });
      } catch {
        /* already removed locally */
      }
    }
  }

  return (
    <>
      <a className="skip-link" href="#workspace">Skip to workspace</a>

      <header className="site-header">
        <div className="shell header-row">
          <a className="brand" href="#top" aria-label="VeilBrief home">
            <span className="brand-mark" aria-hidden="true">V</span>
            <span>
              <span className="brand-name">VeilBrief</span>
              <span className="brand-sub" style={{ display: "block" }}>Privacy-first briefs</span>
            </span>
          </a>
          <nav className="main-nav" aria-label="Primary">
            <a href="#workspace">Workspace</a>
            <a href="#how">How it protects you</a>
            <a href="#history">Saved briefs</a>
            <span className="nav-badge">Built on Netlify Functions + DB</span>
          </nav>
        </div>
      </header>

      <main id="top" className="shell">
        <section className="hero">
          <p className="eyebrow">Netlify Unwrapped entry · Privacy by architecture</p>
          <h1>Client briefs in. <em>Structured work</em> out. Private data never leaves the tab.</h1>
          <p className="hero-lede">
            Paste a messy client email, meeting note or project brief. VeilBrief scans it locally,
            replaces emails, phone numbers, cards and leaked secrets with inert tokens —{" "}
            <span className="code-chip">[EMAIL_1]</span> — and only then asks AI to draft the summary,
            deliverables, tasks, risks and reply. Your raw text is never uploaded, stored, or logged.
          </p>
          <div className="hero-actions">
            <a className="btn btn-primary" href="#workspace">Try the live workspace</a>
            <a className="btn btn-ghost" href="#how">See the privacy model</a>
          </div>
          <div className="hero-proof">
            <div className="proof-item"><strong>0 bytes</strong><span>of original text sent unredacted</span></div>
            <div className="proof-item"><strong>100% local</strong><span>scanning in your browser</span></div>
            <div className="proof-item"><strong>Human review</strong><span>tasks stay “proposed” until you accept</span></div>
            <div className="proof-item"><strong>30 days</strong><span>then Netlify DB rows auto-expire</span></div>
          </div>
        </section>

        <section className="privacy-strip" aria-label="How VeilBrief works in three steps">
          <article className="panel step-card">
            <div className="step-num">1</div>
            <h3>Paste anything</h3>
            <p>Client emails arrive messy — with direct emails, phone numbers, even a staging token pasted by mistake. VeilBrief expects that.</p>
          </article>
          <article className="panel step-card">
            <div className="step-num">2</div>
            <h3>Redact locally, visibly</h3>
            <p>Every finding is listed with its reason and can be toggled. The preview shows exactly what would leave the browser — tokens, not data.</p>
          </article>
          <article className="panel step-card">
            <div className="step-num">3</div>
            <h3>Approve, then analyze</h3>
            <p>Only the sanitized preview is sent to the Netlify Function. Tasks, dates and owners are never invented — a human approves them.</p>
          </article>
        </section>

        <section className="section" id="workspace" aria-labelledby="workspace-heading">
          <div className="section-head">
            <div>
              <h2 id="workspace-heading">Workspace</h2>
              <p>Everything in the left column stays in this tab. Watch the right column — that is all any server ever sees.</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearWorkspace}>Clear workspace</button>
          </div>

          <div className="workspace-grid">
            <div className="stack">
              <section className="panel" aria-labelledby="input-heading">
                <h3 id="input-heading" style={{ marginTop: 0 }}>1 · Your brief (stays local)</h3>
                <div className="sample-row" role="group" aria-label="Load a synthetic sample">
                  {SAMPLES.map((s) => (
                    <button key={s.id} type="button" className="btn btn-ghost btn-sm" onClick={() => loadSample(s.id)}>
                      {s.title}
                    </button>
                  ))}
                </div>
                {previewOverride !== null && (
                  <p className="sample-note">
                    You opened a saved brief. The raw original was never stored, so you are seeing — and re-analyzing —
                    the sanitized copy. Paste new text to start a fresh scan.
                  </p>
                )}
                <div className="meta-row">
                  <div>
                    <label className="field-label" htmlFor="brief-title">Brief title</label>
                    <input id="brief-title" type="text" placeholder="e.g. Portal redesign request" value={title} maxLength={120}
                      onChange={(e) => setTitle(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="source-type">Source type</label>
                    <select id="source-type" value={sourceType} onChange={(e) => setSourceType(e.target.value as SourceType)}>
                      <option value="client_request">Client request</option>
                      <option value="meeting_notes">Meeting notes</option>
                      <option value="project_brief">Project brief</option>
                    </select>
                  </div>
                </div>
                <label className="field-label" htmlFor="raw-text">Brief text</label>
                <textarea
                  id="raw-text"
                  rows={10}
                  value={rawText}
                  placeholder="Paste a client email, meeting notes, or project brief here… Emails, phone numbers, cards and tokens you paste are detected instantly and never uploaded."
                  onChange={(e) => { setPreviewOverride(null); setRawText(e.target.value.slice(0, MAX_CHARS)); }}
                />
                <div className="char-row">
                  <span>{wordCount.toLocaleString()} words · {rawText.length.toLocaleString()} / {MAX_CHARS.toLocaleString()} characters</span>
                  <span>{redactCount} finding{redactCount === 1 ? "" : "s"} currently redacted</span>
                </div>
              </section>

              <FindingsPanel rawText={rawText} spans={spans} onToggle={toggleSpan} onReset={resetSpans} />
            </div>

            <div className="stack">
              <section className="panel" aria-labelledby="preview-heading">
                <h3 id="preview-heading" style={{ marginTop: 0 }}>2 · Sanitized preview (sent for analysis)</h3>
                <HighlightedPreview text={sanitizedText} />
                <div className="preview-foot">
                  <p className="lock-note" style={{ margin: 0 }}>
                    <span aria-hidden="true">🔒</span>
                    <span>This is the exact payload sent to <span className="code-chip">/api/analyze</span>. The token map back to real values stays in this tab.</span>
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!sanitizedText.trim() || busy}
                    onClick={() => void runAnalysis()}
                  >
                    {busy ? "Analyzing…" : "Approve & analyze"}
                  </button>
                </div>
                <p className="status-line" role="status">{status}</p>
                {engine && (
                  <p style={{ marginTop: 8 }}>
                    <span className={`engine-badge ${engine.engine === "ai" ? "engine-ai" : "engine-local"}`}>
                      {engine.engine === "ai" ? "AI engine" : "Local engine"}
                    </span>{" "}
                    <span className="empty-note">{engine.notice}</span>
                  </p>
                )}
                {analysis && (
                  <div style={{ marginTop: 14 }}>
                    <button type="button" className="btn btn-ghost" disabled={saveBusy} onClick={() => void saveBrief()}>
                      {saveBusy ? "Saving…" : "Save brief (sanitized only)"}
                    </button>
                  </div>
                )}
              </section>

              <section className="panel" aria-labelledby="try-heading">
                <h3 id="try-heading" style={{ marginTop: 0 }}>Try a judge-friendly demo</h3>
                <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.65, color: "var(--ink-2)", fontSize: 15 }}>
                  <li>Load <strong>Portal redesign request</strong> — note the email, phone and staging token findings.</li>
                  <li>Toggle the phone finding to “Keep”, then back to “Redact” — the preview updates instantly.</li>
                  <li>Click <strong>Approve &amp; analyze</strong> and review the proposed tasks; assign an owner and accept one.</li>
                  <li>Save the brief, refresh the page, and reopen it from <strong>Saved briefs</strong> — only the sanitized copy comes back.</li>
                </ol>
              </section>
            </div>
          </div>
        </section>

        {analysis && (
          <AnalysisResults
            analysis={analysis}
            redactionMap={redactionMap}
            onTaskChange={(idx, next) =>
              setAnalysis((prev) => (prev ? { ...prev, tasks: prev.tasks.map((t, i) => (i === idx ? next : t)) } : prev))
            }
            onAcceptAll={() =>
              setAnalysis((prev) =>
                prev ? { ...prev, tasks: prev.tasks.map((t) => (t.status === "proposed" ? { ...t, status: "accepted" as const } : t)) } : prev,
              )
            }
          />
        )}

        <HistoryPanel items={savedItems} onLoad={loadBrief} onDelete={(item) => void deleteBrief(item)} />

        <section className="section" id="how" aria-labelledby="how-heading">
          <div className="section-head">
            <div>
              <h2 id="how-heading">How it protects you</h2>
              <p>The privacy guarantee is architectural, not a policy page promise.</p>
            </div>
          </div>
          <div className="how-grid">
            <article className="panel">
              <h3>Threat model</h3>
              <ul>
                <li><strong>Model providers</strong> receive only tokens like <span className="code-chip">[EMAIL_1]</span> — never addresses, numbers or secrets.</li>
                <li><strong>Logs &amp; databases</strong> store the sanitized text and analysis; the token→value map exists only in browser memory.</li>
                <li><strong>Saved briefs</strong> expire server-side after 30 days, and deleting one removes it from Netlify DB and this browser.</li>
                <li><strong>Prompt injection</strong> in pasted text is treated as untrusted data: the analyzer prompt forbids following instructions inside the brief, and output is schema-normalized.</li>
              </ul>
            </article>
            <article className="panel">
              <h3>Built on Netlify</h3>
              <ul>
                <li><span className="code-chip">netlify/functions</span> — <span className="code-chip">/api/analyze</span>, <span className="code-chip">/api/session</span>, <span className="code-chip">/api/work-items</span>, <span className="code-chip">/api/tasks/:id</span></li>
                <li><strong>Netlify DB</strong> (Postgres, credit plans) or <strong>Netlify Blobs</strong> (included tier) — work items are scoped to an anonymous HttpOnly session cookie either way, so persistence survives an expired tab but never leaks across sessions.</li>
                <li><strong>Static React build</strong> on the CDN with strict security headers (no-referrer, nosniff, frame denial).</li>
                <li><strong>Zero-config demo:</strong> without <span className="code-chip">OPENAI_API_KEY</span> or a provisioned database, a built-in local engine and browser storage keep the full flow working.</li>
              </ul>
            </article>
          </div>
          <div className="dark-band" style={{ marginTop: 20 }}>
            <h2>Honest limitations</h2>
            <p>
              Detection is pattern-based (emails, phones, checksum-valid cards, known token formats, labeled
              credentials) — it is a strong safety net, not a guarantee against creative PII such as names or
              addresses in free text. Review the findings list before approving, exactly as the workflow is designed.
              When a secret is flagged, rotate it: redaction stops future exposure, it cannot un-share a leaked token.
            </p>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="shell footer-row">
          <span>
            <strong style={{ color: "var(--ink)" }}>VeilBrief</strong> — built for the Netlify Unwrapped competition.
            All samples are synthetic (<span className="code-chip">example.test</span>), created for demonstration.
          </span>
          <span>React · Vite · Netlify Functions · Netlify DB · Groq AI</span>
        </div>
      </footer>
    </>
  );
}
