import type { SpanCandidate } from "../lib/schemas";
import { SPAN_CATEGORY_LABELS } from "../lib/schemas";

interface Props {
  rawText: string;
  spans: SpanCandidate[];
  onToggle: (id: string) => void;
  onReset: () => void;
}

export function FindingsPanel({ rawText, spans, onToggle, onReset }: Props) {
  const active = spans.filter((s) => s.redact);
  const hasSecret = active.some((s) => s.category === "ID_SECRET" || s.category === "CARD");
  const heat = Math.min(3, active.length === 0 ? 0 : hasSecret ? 3 : active.length > 2 ? 2 : 1);

  return (
    <section className="panel" aria-labelledby="findings-heading">
      <div className="findings-head">
        <h3 id="findings-heading">Privacy scan <span className="count-pill">{active.length} to redact</span></h3>
        <span className="risk-meter" aria-label={`Exposure meter ${heat} of 3`}>
          Exposure
          <span className="risk-dots" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <i key={i} className={i < heat ? (heat === 3 ? "on hot" : "on") : ""} />
            ))}
          </span>
        </span>
      </div>
      <p className="empty-note" style={{ marginTop: 0 }}>
        Scanning runs entirely in this tab, the moment you type or paste. Nothing is sent anywhere
        yet — toggle any finding off only if you are certain it is not sensitive.
      </p>

      {!rawText && (
        <p className="empty-note">Paste a brief on the left, or load a synthetic sample, to see findings appear here.</p>
      )}

      {rawText && spans.length === 0 && (
        <div className="clean-note" role="status">
          <span aria-hidden="true">✓</span>
          <span>No emails, phone numbers, cards or secrets detected. The text is cleared to send for analysis as-is.</span>
        </div>
      )}

      {spans.length > 0 && (
        <>
          <ul className="finding-list">
            {spans.map((span) => (
              <li key={span.id} className={span.redact ? "finding-item" : "finding-item off"}>
                <div className="finding-main">
                  <span className={`cat-chip cat-${span.category}`}>{SPAN_CATEGORY_LABELS[span.category]}</span>
                  <span className="finding-value">{rawText.slice(span.start, span.end)}</span>
                  <span className="finding-meta">{span.reason}</span>
                </div>
                <button
                  type="button"
                  className={span.redact ? "toggle on" : "toggle"}
                  aria-pressed={span.redact}
                  aria-label={`${span.redact ? "Will redact" : "Kept in text"}: ${SPAN_CATEGORY_LABELS[span.category]} finding`}
                  onClick={() => onToggle(span.id)}
                >
                  {span.redact ? "Redact" : "Keep"}
                </button>
              </li>
            ))}
          </ul>
          <div style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onReset}>
              Redact everything again
            </button>
          </div>
        </>
      )}
    </section>
  );
}
