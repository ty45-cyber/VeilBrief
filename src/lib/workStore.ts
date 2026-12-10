import { getStore } from "@netlify/blobs";
import type { BriefAnalysis, SourceType } from "./schemas";

/**
 * Netlify Blobs persistence for saved briefs.
 *
 * Used when Netlify Database is unavailable (it requires a credit-based
 * plan). Records are keyed by anonymous session id, so one browser can
 * never enumerate another session's briefs. Only sanitized text and the
 * analysis are stored — never the raw original.
 */
export interface BlobBriefRecord {
  id: string;
  sessionId: string;
  title: string;
  sourceType: SourceType;
  sanitizedText: string;
  analysis: BriefAnalysis;
  createdAt: string;
  updatedAt: string;
  backend: "blobs";
}

const STORE_NAME = "veilbrief-work-items";

function store() {
  // Strong consistency: briefs are read back immediately after save/delete,
  // where default eventual consistency can resurrect a just-deleted record.
  return getStore(STORE_NAME, { consistency: "strong" });
}

function keyFor(sessionId: string, id: string): string {
  return `${sessionId}/${id}`;
}

export async function blobsSave(record: BlobBriefRecord): Promise<void> {
  await store().setJSON(keyFor(record.sessionId, record.id), record);
}

export async function blobsGet(sessionId: string, id: string): Promise<BlobBriefRecord | null> {
  const data = (await store().get(keyFor(sessionId, id), { type: "json" })) as BlobBriefRecord | null;
  return data ?? null;
}

export async function blobsList(sessionId: string): Promise<BlobBriefRecord[]> {
  const listed = await store().list({ prefix: `${sessionId}/` });
  const records = await Promise.all(
    listed.blobs.map((b) => store().get(b.key, { type: "json" }) as Promise<BlobBriefRecord | null>),
  );
  return records
    .filter((r): r is BlobBriefRecord => !!r && r.sessionId === sessionId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 50);
}

export async function blobsUpdate(
  sessionId: string,
  id: string,
  patch: { title?: string; replyDraftBody?: string },
): Promise<BlobBriefRecord | null> {
  const existing = await blobsGet(sessionId, id);
  if (!existing) return null;
  const next: BlobBriefRecord = {
    ...existing,
    title: patch.title?.trim() ? patch.title.trim().slice(0, 120) : existing.title,
    analysis:
      patch.replyDraftBody !== undefined
        ? { ...existing.analysis, reply_draft: { ...existing.analysis.reply_draft, body: patch.replyDraftBody.slice(0, 4000) } }
        : existing.analysis,
    updatedAt: new Date().toISOString(),
  };
  await blobsSave(next);
  return next;
}

export async function blobsDelete(sessionId: string, id: string): Promise<boolean> {
  const existing = await blobsGet(sessionId, id);
  if (!existing) return false;
  await store().delete(keyFor(sessionId, id));
  return true;
}

/** Shape shared with the Netlify DB list response. */
export function toListItem(r: BlobBriefRecord) {
  return {
    id: r.id,
    title: r.title,
    source_type: r.sourceType,
    updated_at: r.updatedAt,
    backend: "blobs" as const,
  };
}
