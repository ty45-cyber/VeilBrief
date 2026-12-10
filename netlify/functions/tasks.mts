import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";

const ALLOWED = new Set(["proposed", "accepted", "in_progress", "done", "dismissed"]);
const PRIORITIES = new Set(["low", "medium", "high"]);
const readSid = (r: Request) =>
  (r.headers.get("cookie") || "").match(/vb_session=([a-f0-9-]{36})/)?.[1] ?? null;

export default async (req: Request, context: Context) => {
  const sid = readSid(req);
  const id = context.params?.id || "";
  if (!sid) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let db: ReturnType<typeof getDatabase>;
  try {
    db = getDatabase();
  } catch {
    return Response.json({ error: "Database unavailable" }, { status: 503 });
  }

  try {
    if (req.method === "PATCH") {
      const b = await req.json().catch(() => ({}));
      const status = ALLOWED.has(b?.status) ? b.status : "proposed";
      const priority = PRIORITIES.has(b?.priority) ? b.priority : "medium";
      const title = String(b?.title || "").trim().slice(0, 160);
      const description = typeof b?.description === "string" ? b.description.slice(0, 600) : null;
      const dueDate = b?.due_date ? String(b.due_date).slice(0, 40) : null;
      const owner = b?.owner ? String(b.owner).slice(0, 80) : null;
      const rows = await db.sql`
        UPDATE tasks SET title = COALESCE(NULLIF(${title}, ''), title),
          description = COALESCE(${description}, description),
          priority = ${priority},
          status = ${status}, due_date = ${dueDate}, owner = ${owner}
        WHERE id = ${id} AND session_id = ${sid} RETURNING id
      `;
      return rows.length ? Response.json({ ok: true }) : Response.json({ error: "Not found" }, { status: 404 });
    }
    if (req.method === "DELETE") {
      const rows = await db.sql`UPDATE tasks SET status = 'dismissed' WHERE id = ${id} AND session_id = ${sid} RETURNING id`;
      return rows.length ? Response.json({ dismissed: true }) : Response.json({ error: "Not found" }, { status: 404 });
    }
    return new Response("Method Not Allowed", { status: 405 });
  } catch (err) {
    console.error("tasks:", err instanceof Error ? err.message : err);
    return Response.json({ error: "Database unavailable" }, { status: 503 });
  }
};

export const config: Config = { path: "/api/tasks/:id" };
