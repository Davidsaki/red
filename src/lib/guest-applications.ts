// src/lib/guest-applications.ts
import crypto from 'crypto';

export const GUEST_APPLICATION_TTL_MS = 24 * 60 * 60 * 1000;

export type GuestApplicationOutcome = 'sent' | 'already_applied' | 'own_project' | 'project_closed';

export const GUEST_APPLICATION_OUTCOMES: readonly GuestApplicationOutcome[] = [
  'sent',
  'already_applied',
  'own_project',
  'project_closed',
];

export function isGuestApplicationOutcome(value: unknown): value is GuestApplicationOutcome {
  return typeof value === 'string' && (GUEST_APPLICATION_OUTCOMES as readonly string[]).includes(value);
}

/** SHA-256 hex of the raw token; only the hash is ever stored. */
export function hashGuestToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
