import type { SpanCandidate, SpanCategory } from "../../lib/schemas";

/**
 * Replace redacted spans with stable tokens such as [EMAIL_1].
 * The same original value always gets the same token, so an address used
 * three times stays one coherent placeholder for the AI — and the mapping
 * back to raw values never leaves the browser.
 */
export function applyRedactions(rawText: string, spans: SpanCandidate[]) {
  const tokenByValue = new Map<string, string>();
  const counts: Partial<Record<SpanCategory, number>> = {};
  const redactionMap: Record<string, string> = {};

  const active = spans
    .filter((s) => s.redact && s.start >= 0 && s.end <= rawText.length && s.end > s.start)
    .sort((a, b) => a.start - b.start);

  let cursor = 0;
  let sanitizedText = "";
  let replaced = 0;
  for (const s of active) {
    if (s.start < cursor) continue; // overlapping span — first valid one wins
    const rawValue = rawText.slice(s.start, s.end);
    let token = tokenByValue.get(rawValue);
    if (!token) {
      const n = (counts[s.category] ?? 0) + 1;
      counts[s.category] = n;
      token = `[${s.category}_${n}]`;
      tokenByValue.set(rawValue, token);
      redactionMap[token] = rawValue;
    }
    sanitizedText += rawText.slice(cursor, s.start) + token;
    cursor = s.end;
    replaced++;
  }
  sanitizedText += rawText.slice(cursor);
  return { sanitizedText, redactionMap, counts, replaced };
}

export const TOKEN_RE = /\[(EMAIL|PHONE|CARD|ID_SECRET)_\d+\]/g;

/** Swap tokens back to originals — for local display/copy only, never sent anywhere. */
export function rehydrateTokens(text: string, redactionMap: Record<string, string>): string {
  return text.replace(TOKEN_RE, (token) => redactionMap[token] ?? token);
}
