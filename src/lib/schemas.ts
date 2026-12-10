export type SourceType = "client_request" | "meeting_notes" | "project_brief";
export type TaskStatus = "proposed" | "accepted" | "in_progress" | "done" | "dismissed";
export type SpanCategory = "EMAIL" | "PHONE" | "CARD" | "ID_SECRET";

export interface SpanCandidate {
  id: string;
  start: number;
  end: number;
  category: SpanCategory;
  reason: string;
  redact: boolean;
}

export interface TaskItem {
  title: string;
  description: string;
  priority: "low" | "medium" | "high";
  due_date: string | null;
  owner: string | null;
  status: TaskStatus;
  source_evidence: string;
}

export interface BriefAnalysis {
  summary: { text: string; key_points: string[] };
  deliverables: { title: string; description: string; source_evidence: string }[];
  tasks: TaskItem[];
  open_questions: { question: string; why_it_matters: string }[];
  risks: { risk: string; rationale: string; suggested_follow_up: string }[];
  reply_draft: { subject_optional?: string; body: string; tone: string };
}

export interface EngineInfo {
  engine: "ai" | "local";
  notice: string;
}

/** A saved brief. Stores the SANITIZED text only — never the raw original. */
export interface SavedBrief {
  id: string;
  serverId: string | null;
  /** Which server backend holds the copy, when synced. */
  backend?: "database" | "blobs" | null;
  title: string;
  sourceType: SourceType;
  createdAt: string;
  sanitizedText: string;
  analysis: BriefAnalysis;
  engine: EngineInfo["engine"];
}

export const SPAN_CATEGORY_LABELS: Record<SpanCategory, string> = {
  EMAIL: "Email address",
  PHONE: "Phone number",
  CARD: "Card number",
  ID_SECRET: "Token / secret / ID",
};
