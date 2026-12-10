import type { SavedBrief } from "../lib/schemas";

interface Props {
  items: SavedBrief[];
  onLoad: (item: SavedBrief) => void;
  onDelete: (item: SavedBrief) => void;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function HistoryPanel({ items, onLoad, onDelete }: Props) {
  return (
    <section className="section" id="history" aria-labelledby="history-heading">
      <div className="section-head">
        <div>
          <h2 id="history-heading">Saved briefs</h2>
          <p>Only the sanitized text and the analysis are stored — the original you pasted is never kept. On Netlify, briefs also persist server-side per anonymous session.</p>
        </div>
      </div>
      {items.length === 0 ? (
        <div className="panel">
          <p className="empty-note" style={{ margin: 0 }}>
            No saved briefs yet. Run an analysis above and choose “Save brief” — it will appear here and survive a page refresh.
          </p>
        </div>
      ) : (
        <ul className="history-list">
          {items.map((item) => (
            <li key={item.id} className="history-item">
              <div>
                <h4>{item.title}</h4>
                <div className="history-meta">
                  <span className={`engine-badge ${item.engine === "ai" ? "engine-ai" : "engine-local"}`}>
                    {item.engine === "ai" ? "AI analysis" : "Local engine"}
                  </span>{" "}
                  {item.serverId ? (item.backend === "blobs" ? "· Netlify Blobs" : "· Netlify DB") : "· this browser"} · {item.analysis.tasks.filter((t) => t.status !== "dismissed").length} tasks · saved {formatDate(item.createdAt)} · sanitized before saving
                </div>
              </div>
              <div className="history-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onLoad(item)}>
                  Open brief
                </button>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => onDelete(item)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
