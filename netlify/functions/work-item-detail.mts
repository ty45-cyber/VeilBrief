import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { blobsDelete, blobsGet, blobsUpdate } from "../../src/lib/workStore";

const readSid = (r: Request) =>
  (r.headers.get("cookie") || "").match(/vb_session=([a-f0-9-]{36})/)?.[1] ?? null;

function unavailable() {
  return Response.json({ error: "Persistence unavailable" }, { status: 503 });
}

export default async (req: Request, context: Context) => {
  const sid = readSid(req);
  const id = context.params?.id || "";
  if (!sid) return Response.json({ error: "Unauthorized" }, { status: 401 });

  if (req.method === "GET") {
    try {
      const db = getDatabase();
      const items = await db.sql`SELECT * FROM work_items WHERE id = ${id} AND session_id = ${sid}`;
      if (items.length) {
        const tasks = await db.sql`SELECT * FROM tasks WHERE work_item_id = ${id} AND session_id = ${sid}`;
        return Response.json({ item: items[0], tasks, backend: "database" });
      }
    } catch {
      /* DB unavailable (e.g. free plan) — fall through to Blobs */
    }
    try {
      const record = await blobsGet(sid, id);
      if (!record) return Response.json({ error: "Not found" }, { status: 404 });
      return Response.json({
        item: {
          id: record.id,
          title: record.title,
          source_type: record.sourceType,
          sanitized_source: record.sanitizedText,
          summary_json: record.analysis.summary,
          deliverables_json: record.analysis.deliverables,
          questions_json: record.analysis.open_questions,
          risks_json: record.analysis.risks,
          reply_draft: record.analysis.reply_draft.body,
          created_at: record.createdAt,
          updated_at: record.updatedAt,
        },
        tasks: record.analysis.tasks,
        backend: "blobs",
      });
    } catch (err) {
      console.error("work-item-detail GET:", err instanceof Error ? err.message : err);
      return unavailable();
    }
  }

  if (req.method === "PATCH") {
    const b = await req.json().catch(() => ({}));
    const title = String(b?.title ?? "").trim().slice(0, 120);
    const replyDraft = String(b?.reply_draft ?? "").slice(0, 4000);
    try {
      const db = getDatabase();
      const rows = await db.sql`
        UPDATE work_items SET title = COALESCE(NULLIF(${title}, ''), title),
          reply_draft = ${replyDraft}, updated_at = NOW()
        WHERE id = ${id} AND session_id = ${sid} RETURNING id
      `;
      if (rows.length) return Response.json({ ok: true, backend: "database" });
    } catch {
      /* fall through to Blobs */
    }
    try {
      const updated = await blobsUpdate(sid, id, { title: title || undefined, replyDraftBody: replyDraft });
      if (!updated) return Response.json({ error: "Not found" }, { status: 404 });
      return Response.json({ ok: true, backend: "blobs" });
    } catch (err) {
      console.error("work-item-detail PATCH:", err instanceof Error ? err.message : err);
      return unavailable();
    }
  }

  if (req.method === "DELETE") {
    try {
      const db = getDatabase();
      const rows = await db.sql`DELETE FROM work_items WHERE id = ${id} AND session_id = ${sid} RETURNING id`;
      if (rows.length) return Response.json({ deleted: true, backend: "database" });
    } catch {
      /* fall through to Blobs */
    }
    try {
      const deleted = await blobsDelete(sid, id);
      if (!deleted) return Response.json({ error: "Not found" }, { status: 404 });
      return Response.json({ deleted: true, backend: "blobs" });
    } catch (err) {
      console.error("work-item-detail DELETE:", err instanceof Error ? err.message : err);
      return unavailable();
    }
  }

  return new Response("Method Not Allowed", { status: 405 });
};

export const config: Config = { path: "/api/work-items/:id" };
