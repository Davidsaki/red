// src/lib/apply-draft.ts
// Client-side draft of an application, kept in localStorage while a visitor logs in
// (Google / password) and returns to the project page.

export const APPLY_DRAFT_KEY = 'red:apply-draft';
export const APPLY_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MIN_DRAFT_PROPOSAL_LENGTH = 20;

export interface ApplyDraft {
  projectId: number;
  proposal: string;
  bid: number | null;
  savedAt: number;
}

export function saveApplyDraft(draft: Omit<ApplyDraft, 'savedAt'>): void {
  try {
    localStorage.setItem(APPLY_DRAFT_KEY, JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    // Storage unavailable (private mode, blocked): the user simply retypes after login.
  }
}

export function clearApplyDraft(): void {
  try {
    localStorage.removeItem(APPLY_DRAFT_KEY);
  } catch {
    // ignore
  }
}

/** Returns the stored draft for this project if it is valid and newer than 24h; otherwise null. */
export function readApplyDraft(projectId: number): ApplyDraft | null {
  try {
    const raw = localStorage.getItem(APPLY_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ApplyDraft> | null;
    if (
      !parsed ||
      parsed.projectId !== projectId ||
      typeof parsed.proposal !== 'string' ||
      // Too short to pass applicationSchema: don't auto-submit a draft that would just fail.
      parsed.proposal.length < MIN_DRAFT_PROPOSAL_LENGTH ||
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > APPLY_DRAFT_MAX_AGE_MS
    ) {
      return null;
    }
    const bid = typeof parsed.bid === 'number' && parsed.bid > 0 ? parsed.bid : null;
    return { projectId, proposal: parsed.proposal, bid, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}
