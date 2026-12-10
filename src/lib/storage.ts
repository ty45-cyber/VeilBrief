import type { SavedBrief } from "./schemas";

const KEY = "veilbrief.saved.v1";
const MAX_ITEMS = 24;

export function loadSavedBriefs(): SavedBrief[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedBrief[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function storeSavedBriefs(items: SavedBrief[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    // Storage full/blocked — the brief still lives in the active session.
  }
}

export function upsertSavedBrief(item: SavedBrief): SavedBrief[] {
  const next = [item, ...loadSavedBriefs().filter((b) => b.id !== item.id)];
  storeSavedBriefs(next);
  return next;
}

export function removeSavedBrief(id: string): SavedBrief[] {
  const next = loadSavedBriefs().filter((b) => b.id !== id);
  storeSavedBriefs(next);
  return next;
}

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `vb_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
