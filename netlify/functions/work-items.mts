import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { normalizeAnalysis } from "../../src/lib/localAnalysis";
import { blobsList, blobsSave, toListItem } from "../../src/lib/workStore";
import type { SourceType } from "../../src/lib/schemas";

function readSession(req: Request): string | null {
  const m = (req.headers.get("cookie") || "").match(/vb_session=([a-f0-9-]{36})/);
  return m?.[1] ?? null;
}

function persistenceUnavailable() {
  return Response.json(
    { error: "Persistence unavailable — Netlify DB needs a credit-based plan and Blobs could not be reached; continuing in local mode." },
    { status: 503 },
  );
}

const SOURCE_TYPES: SourceType[] = ["client_request", "meeting_notes", "project_brief"];

export default async (req: Request, _context: Context) => {
  const sessionId = readSession(req);
  if (!sessionId) return Response.json({ error: "Missing session" }, { status: 401 });

  if (req.method === "GET") {
    try {
      const db = getDatabase();
      const rows = await db.sql`
        SELECT id, title, source_type, updated_at FROM work_items
        WHERE session_id = ${sessionId} ORDER BY updated_at DESC LIMIT 50
      `;
      return Response.json({ items: rows, backend: "database" });
    } catch {
      try {
        const records = await blobsList(sessionId);
        return Response.json({ items: records.map(toListItem), backend: "blobs" });
      } catch (err) {
        console.error("work-items GET:", err instanceof Error ? err.message : err);
        return persistenceUnavailable();
      }
    }
  }

  if (req.method === "POST") {
    const b = await req.json().catch(() => null);
    if (!b?.analysis) return Response.json({ error: "analysis is required" }, { status: 400 });
    const analysis = normalizeAnalysis(b.analysis);
    const sourceType: SourceType = SOURCE_TYPES.includes(b.sourceType) ? b.sourceType : "client_request";
    const title = String(b.title || "Untitled Brief").slice(0, 120);
    const sanitizedText = String(b.sanitizedText || "").slice(0, 12000);

    try {
      const db = getDatabase();
      const rows = await db.sql`
        INSERT INTO work_items
          (session_id, title, source_type, sanitized_source, summary_json,
           deliverables_json, questions_json, risks_json, reply_draft)
        VALUES
          (${sessionId}, ${title}, ${sourceType}, ${sanitizedText},
           ${JSON.stringify(analysis.summary)}, ${JSON.stringify(analysis.deliverables)},
           ${JSON.stringify(analysis.open_questions)}, ${JSON.stringify(analysis.risks)},
           ${String(analysis.reply_draft.body || "").slice(0, 4000)})
        RETURNING id
      `;
      const workItemId = rows[0]?.id as string | undefined;
      if (!workItemId) throw new Error("insert returned no id");
      for (const task of analysis.tasks) {
        await db.sql`
          INSERT INTO tasks
            (work_item_id, session_id, title, description, priority, due_date, owner, status, source_evidence)
          VALUES
            (${workItemId}, ${sessionId}, ${task.title.slice(0, 160)},
             ${task.description.slice(0, 600)}, ${task.priority},
             ${task.due_date}, ${task.owner}, ${task.status}, ${task.source_evidence.slice(0, 400)})
        `;
      }
      return Response.json({ id: workItemId, backend: "database" }, { status: 201 });
    } catch (dbErr) {
      // Netlify DB requires a credit-based plan; on free-plan sites the
      // throw above lands here and Blobs (included) takes over seamlessly.
      try {
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        await blobsSave({
          id,
          sessionId,
          title,
          sourceType,
          sanitizedText,
          analysis,
          createdAt: now,
          updatedAt: now,
          backend: "blobs",
        });
        return Response.json({ id, backend: "blobs" }, { status: 201 });
      } catch (err) {
        console.error("work-items POST db+blobs:", dbErr instanceof Error ? dbErr.message : dbErr, "|", err instanceof Error ? err.message : err);
        return persistenceUnavailable();
      }
    }
  }

  return new Response("Method Not Allowed", { status: 405 });
};

export const config: Config = { path: "/api/work-items" };
