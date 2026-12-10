import { describe, expect, it } from "vitest";
import { detectSensitiveSpans } from "./detector";
import { applyRedactions, rehydrateTokens } from "./redactor";

describe("detectSensitiveSpans", () => {
  it("finds email, phone and token in the portal sample", () => {
    const text =
      "Reach Jordan at jordan.vance@example.test or +1-555-019-2834. Token: sk-demo-placeholder-9988776655443322";
    const spans = detectSensitiveSpans(text);
    const cats = spans.map((s) => s.category);
    expect(cats).toContain("EMAIL");
    expect(cats).toContain("PHONE");
    expect(cats).toContain("ID_SECRET");
    for (const s of spans) {
      expect(text.slice(s.start, s.end).length).toBeGreaterThan(0);
    }
  });

  it("flags a checksum-valid card as CARD, not PHONE, with no overlap", () => {
    const text = "Card on file: 4111 1111 1111 1111 for renewals.";
    const spans = detectSensitiveSpans(text);
    expect(spans).toHaveLength(1);
    expect(spans[0].category).toBe("CARD");
  });

  it("flags labeled credentials", () => {
    const spans = detectSensitiveSpans("Internal password: swordfish-42 do not share");
    expect(spans.some((s) => s.category === "ID_SECRET")).toBe(true);
  });

  it("returns no spans for clean text", () => {
    expect(detectSensitiveSpans("Please send the scope outline this week.")).toEqual([]);
  });

  it("never returns overlapping spans", () => {
    const text = "Call 4111 1111 1111 1111 or email a@b.example.test about sk-1234567890abcdef";
    const spans = detectSensitiveSpans(text);
    for (let i = 1; i < spans.length; i++) {
      expect(spans[i].start).toBeGreaterThanOrEqual(spans[i - 1].end);
    }
  });
});

describe("applyRedactions", () => {
  it("replaces values with stable tokens and reuses tokens for repeats", () => {
    const text = "Mail a@b.example.test, again a@b.example.test, or call +1-555-019-2834.";
    const { sanitizedText, redactionMap } = applyRedactions(text, detectSensitiveSpans(text));
    expect(sanitizedText).toBe("Mail [EMAIL_1], again [EMAIL_1], or call [PHONE_1].");
    expect(redactionMap["[EMAIL_1]"]).toBe("a@b.example.test");
  });

  it("rehydrates tokens locally", () => {
    const text = "Mail a@b.example.test";
    const { sanitizedText, redactionMap } = applyRedactions(text, detectSensitiveSpans(text));
    expect(rehydrateTokens(sanitizedText, redactionMap)).toBe(text);
  });

  it("keeps toggled-off findings in the text", () => {
    const text = "Mail a@b.example.test";
    const spans = detectSensitiveSpans(text).map((s) => ({ ...s, redact: false }));
    const { sanitizedText } = applyRedactions(text, spans);
    expect(sanitizedText).toBe(text);
  });
});
