import { describe, expect, it } from "vitest";
import { analyzeLocally, normalizeAnalysis } from "./localAnalysis";
import { SAMPLES } from "./sample";

describe("analyzeLocally", () => {
  it("produces a complete brief from sample 1 without inventing owners", () => {
    const a = analyzeLocally(SAMPLES[0].text, "client_request");
    expect(a.summary.text.length).toBeGreaterThan(10);
    expect(a.tasks.length).toBeGreaterThan(0);
    expect(a.tasks.every((t) => t.status === "proposed")).toBe(true);
    expect(a.tasks.every((t) => t.owner === null)).toBe(true);
    expect(a.reply_draft.body.length).toBeGreaterThan(20);
  });

  it("captures only explicit ISO dates", () => {
    const a = analyzeLocally(SAMPLES[1].text, "project_brief");
    const dated = a.tasks.filter((t) => t.due_date);
    expect(dated.every((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.due_date as string))).toBe(true);
    expect(a.tasks.some((t) => t.due_date === "2026-09-30")).toBe(true);
  });

  it("flags vague scope and missing owner in meeting notes", () => {
    const a = analyzeLocally(SAMPLES[2].text, "meeting_notes");
    expect(a.risks.map((r) => r.risk).join(" ")).toMatch(/scope|timeline/i);
    expect(a.open_questions.map((q) => q.question).join(" ")).toMatch(/own/i);
  });
});

describe("normalizeAnalysis", () => {
  it("repairs empty/garbage model output into the contract shape", () => {
    const a = normalizeAnalysis({ nonsense: true });
    expect(a.summary.text).toBeTruthy();
    expect(Array.isArray(a.tasks)).toBe(true);
    expect(a.reply_draft.body).toBeTruthy();
  });

  it("clamps invalid task status and priority from model output", () => {
    const a = normalizeAnalysis({
      summary: { text: "x", key_points: [] },
      tasks: [{ title: "T", status: "bogus", priority: "urgent!!" }],
      reply_draft: { body: "hi" },
    });
    expect(a.tasks[0].status).toBe("proposed");
    expect(a.tasks[0].priority).toBe("medium");
  });
});
