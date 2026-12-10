import type { BriefAnalysis, SourceType, TaskItem, TaskStatus } from "./schemas";

/**
 * Deterministic, dependency-free extraction used when no AI key / network
 * is available. It never invents dates or owners: fields stay null unless
 * the text states them explicitly. The same normalizer repairs AI output.
 */

const TASK_STATUSES: TaskStatus[] = ["proposed", "accepted", "in_progress", "done", "dismissed"];
const PRIORITIES = ["low", "medium", "high"] as const;

function asString(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function asArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

function normalizeTask(raw: unknown, index: number): TaskItem {
  const t = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const title = asString(t.title, `Task ${index + 1}`).trim().slice(0, 160) || `Task ${index + 1}`;
  const priority = PRIORITIES.includes(t.priority as TaskItem["priority"])
    ? (t.priority as TaskItem["priority"])
    : "medium";
  const status = TASK_STATUSES.includes(t.status as TaskStatus)
    ? (t.status as TaskStatus)
    : "proposed";
  return {
    title,
    description: asString(t.description).trim().slice(0, 600),
    priority,
    due_date: t.due_date ? String(t.due_date).slice(0, 40) : null,
    owner: t.owner ? String(t.owner).slice(0, 80) : null,
    status,
    source_evidence: asString(t.source_evidence).trim().slice(0, 400),
  };
}

/** Coerce arbitrary model output into the BriefAnalysis contract. */
export function normalizeAnalysis(raw: unknown): BriefAnalysis {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const summary = (r.summary && typeof r.summary === "object" ? r.summary : {}) as Record<
    string,
    unknown
  >;
  const reply = (r.reply_draft && typeof r.reply_draft === "object" ? r.reply_draft : {}) as Record<
    string,
    unknown
  >;
  return {
    summary: {
      text: asString(summary.text, "No summary was produced for this brief.").trim(),
      key_points: asArray<unknown>(summary.key_points)
        .map((x) => asString(x).trim())
        .filter(Boolean)
        .slice(0, 8),
    },
    deliverables: asArray<Record<string, unknown>>(r.deliverables)
      .map((d) => ({
        title: asString(d?.title, "Deliverable").trim().slice(0, 160),
        description: asString(d?.description).trim().slice(0, 600),
        source_evidence: asString(d?.source_evidence).trim().slice(0, 400),
      }))
      .filter((d) => d.title)
      .slice(0, 12),
    tasks: asArray<unknown>(r.tasks).map(normalizeTask).slice(0, 30),
    open_questions: asArray<Record<string, unknown>>(r.open_questions)
      .map((q) => ({
        question: asString(q?.question).trim().slice(0, 300),
        why_it_matters: asString(q?.why_it_matters).trim().slice(0, 400),
      }))
      .filter((q) => q.question)
      .slice(0, 12),
    risks: asArray<Record<string, unknown>>(r.risks)
      .map((x) => ({
        risk: asString(x?.risk).trim().slice(0, 300),
        rationale: asString(x?.rationale).trim().slice(0, 500),
        suggested_follow_up: asString(x?.suggested_follow_up).trim().slice(0, 400),
      }))
      .filter((x) => x.risk)
      .slice(0, 12),
    reply_draft: {
      subject_optional: asString(reply.subject_optional).trim().slice(0, 160) || undefined,
      body: asString(reply.body, "Thanks for sharing this — see summary above.").trim().slice(0, 4000),
      tone: asString(reply.tone, "professional").trim().slice(0, 60),
    },
  };
}

const ACTION_RE =
  /\b(please|need|needs|must|ship|deliver|submit|provide|build|create|audit|confirm|propose|write up|prepare|review|fix|launch|import|set up|send|schedule)\b/i;
const ISO_DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/;
const VAGUE_RE = /\b(maybe|possibly|probably|something like|sometime|at some point|soon|unclear)\b/i;

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12 && !/^SYNTHETIC SAMPLE/i.test(s));
}

function cleanTitle(sentence: string): string {
  let t = sentence
    .replace(/^hi\b[^.!?]*?,\s*/i, "")
    .replace(/^please\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.length > 96 ? `${t.slice(0, 93).trimEnd()}…` : t;
}

export function analyzeLocally(sanitizedText: string, sourceType: SourceType = "client_request"): BriefAnalysis {
  const sentences = splitSentences(sanitizedText);
  const actionSentences = sentences.filter((s) => ACTION_RE.test(s));
  const dateMatch = sanitizedText.match(ISO_DATE_RE);
  const hasToken = /\[(EMAIL|PHONE|CARD|ID_SECRET)_\d+\]/.test(sanitizedText);

  const keyPoints = actionSentences.slice(0, 5).map((s) => s.replace(/\.$/, ""));
  const summaryText =
    sentences[0]?.replace(/\.$/, "") ||
    "No readable sentences were found in the supplied text.";

  const deliverableSentences = sentences.filter((s) =>
    /\b(deliverable|deliver|ship|submit|provide|outline|proposal|report|design|build|launch|import)\b/i.test(s),
  );
  const deliverables = (deliverableSentences.length ? deliverableSentences : actionSentences)
    .slice(0, 6)
    .map((s) => ({
      title: cleanTitle(s).replace(/\.$/, ""),
      description: "",
      source_evidence: s,
    }));

  const tasks: TaskItem[] = actionSentences.slice(0, 10).map((s) => {
    const urgent = /\b(this week|urgent|asap|hard deadline|by\s+\d{4}-\d{2}-\d{2})\b/i.test(s);
    const explicitDate = s.match(ISO_DATE_RE)?.[0] ?? null;
    return {
      title: cleanTitle(s).replace(/\.$/, ""),
      description: s,
      priority: urgent ? "high" : "medium",
      due_date: explicitDate,
      owner: null, // never guessed — a human assigns owners in review
      status: "proposed" as TaskStatus,
      source_evidence: s,
    };
  });

  const openQuestions: BriefAnalysis["open_questions"] = [];
  for (const s of sentences.filter((x) => x.includes("?")).slice(0, 3)) {
    openQuestions.push({ question: s, why_it_matters: "Asked explicitly in the source text." });
  }
  if (!dateMatch && !/\b(this week|by friday)\b/i.test(sanitizedText)) {
    openQuestions.push({
      question: "Is there a hard deadline for this work?",
      why_it_matters: "No explicit date was found, so scheduling cannot be committed yet.",
    });
  }
  if (!/\b(?:owns|owner|owned by)\b|\bwill (?:lead|own|handle)\b|\bis responsible\b/i.test(sanitizedText)) {
    openQuestions.push({
      question: "Who owns this work on your side?",
      why_it_matters: "No owner is named in the text; tasks need a human owner before they are accepted.",
    });
  }
  if (/\bbudget\b/i.test(sanitizedText) && !/\$\s?\d|£\s?\d|€\s?\d|\d+\s?(k|usd|eur|gbp)\b/i.test(sanitizedText)) {
    openQuestions.push({
      question: "What budget range should we plan against?",
      why_it_matters: "Budget is mentioned without figures, so scope cannot be sized reliably.",
    });
  }

  const risks: BriefAnalysis["risks"] = [];
  if (VAGUE_RE.test(sanitizedText)) {
    risks.push({
      risk: "Scope is under-specified",
      rationale: "The text uses vague language (maybe / possibly / something like) without measurable outcomes.",
      suggested_follow_up: "Confirm concrete deliverables, exclusions and acceptance criteria before estimating.",
    });
  }
  if (!dateMatch) {
    risks.push({
      risk: "No committed timeline",
      rationale: "No explicit calendar date appears in the brief.",
      suggested_follow_up: "Agree a target date and milestones in writing before scheduling.",
    });
  }
  if (hasToken) {
    risks.push({
      risk: "Sensitive data was present in the source",
      rationale: "Redacted placeholders ([EMAIL_1], [ID_SECRET_1], …) show contact details or secrets were in the original text.",
      suggested_follow_up: "Confirm nothing sensitive is shared in future briefs; rotate any exposed token.",
    });
  }

  const firstTask = tasks[0]?.title.replace(/\.$/, "").toLowerCase();
  const greeting = sourceType === "meeting_notes" ? "Thanks for the call notes." : "Thanks for sending this over.";
  const body = [
    greeting,
    "",
    `Here's what we understood: ${summaryText.charAt(0).toLowerCase()}${summaryText.slice(1)}.`,
    firstTask ? `Our first step would be to ${firstTask}.` : "Our first step would be to confirm scope with you.",
    openQuestions[0] ? `One quick question: ${openQuestions[0].question}` : "No open questions from our side right now.",
    "",
    "Happy to jump on a short call to confirm next steps.",
  ].join("\n");

  return normalizeAnalysis({
    summary: { text: sentences.slice(0, 2).join(" "), key_points: keyPoints },
    deliverables,
    tasks,
    open_questions: openQuestions.slice(0, 6),
    risks: risks.slice(0, 6),
    reply_draft: {
      subject_optional: "Re: next steps",
      body,
      tone: sourceType === "meeting_notes" ? "collegial" : "professional",
    },
  });
}
