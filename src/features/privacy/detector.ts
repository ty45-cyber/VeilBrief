import type { SpanCandidate, SpanCategory } from "../../lib/schemas";

interface Rule {
  re: RegExp;
  cat: SpanCategory;
  reason: string;
  /** Lower wins when two rules claim the same characters. */
  priority: number;
  validate?: (value: string) => boolean;
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/** Luhn check — keeps everyday numbers from being flagged as cards. */
function luhnValid(value: string): boolean {
  const digits = digitsOnly(value);
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

const RULES: Rule[] = [
  {
    // Labeled credentials first: "password: hunter2", "api_key = abc123…"
    re: /\b(?:password|passwd|api[_ -]?key|secret|access[_ -]?token)\s*[:=]\s*[^\s,;]+/gi,
    cat: "ID_SECRET",
    reason: "Labeled credential (password / key / token)",
    priority: 0,
  },
  {
    re: /\b(?:sk-[A-Za-z0-9_\-]{8,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9\-]{10,}|AKIA[A-Z0-9]{16})\b/g,
    cat: "ID_SECRET",
    reason: "Known API token / key format",
    priority: 0,
  },
  {
    re: /\bBearer\s+[A-Za-z0-9._\-]{16,}/g,
    cat: "ID_SECRET",
    reason: "Bearer token",
    priority: 0,
  },
  {
    re: /\b\d{3}-\d{2}-\d{4}\b/g,
    cat: "ID_SECRET",
    reason: "Government-ID-like number (NNN-NN-NNNN)",
    priority: 1,
  },
  {
    re: /\b(?:\d{4}[ -]){3}\d{4}\b|\b\d{13,19}\b/g,
    cat: "CARD",
    reason: "Card-like number (passes checksum)",
    priority: 2,
    validate: luhnValid,
  },
  {
    re: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    cat: "EMAIL",
    reason: "Email address pattern",
    priority: 3,
  },
  {
    re: /\+?\d[\d\s\-().]{6,}\d/g,
    cat: "PHONE",
    reason: "Phone-like number sequence",
    priority: 4,
    validate: (value) => {
      const n = digitsOnly(value).length;
      return n >= 10 && n <= 15;
    },
  },
];

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Detect sensitive spans locally. Overlapping matches are resolved by rule
 * priority (secrets > cards > email > phone) so a card number is never
 * half-reported as a phone number, and duplicates never reach the redactor.
 */
export function detectSensitiveSpans(text: string): SpanCandidate[] {
  const found: (SpanCandidate & { priority: number })[] = [];
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.re.exec(text)) !== null) {
      if (m[0].length === 0) {
        rule.re.lastIndex++;
        continue;
      }
      if (rule.validate && !rule.validate(m[0])) continue;
      found.push({
        id: "",
        start: m.index,
        end: m.index + m[0].length,
        category: rule.cat,
        reason: rule.reason,
        redact: true,
        priority: rule.priority,
      });
    }
  }

  const accepted: (SpanCandidate & { priority: number })[] = [];
  const byPriority = [...found].sort(
    (a, b) => a.priority - b.priority || a.start - b.start || b.end - a.end,
  );
  for (const span of byPriority) {
    if (!accepted.some((s) => overlaps(s.start, s.end, span.start, span.end))) {
      accepted.push(span);
    }
  }

  return accepted
    .sort((a, b) => a.start - b.start)
    .map((span, i) => ({
      id: `span_${i + 1}`,
      start: span.start,
      end: span.end,
      category: span.category,
      reason: span.reason,
      redact: span.redact,
    }));
}
