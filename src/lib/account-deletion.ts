// src/lib/account-deletion.ts
// Server-side logic for self-service account deletion (anonymization / soft delete).
import crypto from 'crypto';
import type { PoolClient } from 'pg';
import { closePendingApplications, type ClosedApplicationNotice } from '@/lib/application-closing';

/** Anything with a pg-style `query` (a PoolClient inside a transaction). */
export type DeletionDbClient = Pick<PoolClient, 'query'>;

export const DELETION_TOKEN_TTL_MINUTES = 60;
const MAX_TITLES_IN_REASON = 3;

export function generateDeletionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashDeletionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Thrown inside the caller's transaction so it can ROLLBACK (token stays unconsumed). */
export class AccountDeletionBlockedError extends Error {
  constructor(public readonly blockers: string[]) {
    super('Account deletion blocked');
    this.name = 'AccountDeletionBlockedError';
  }
}

/** Thrown when the account can't be anonymized (admin, missing or already deleted). */
export class AccountDeletionNotAllowedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountDeletionNotAllowedError';
  }
}

function formatTitles(titles: string[]): string {
  const shown = titles.slice(0, MAX_TITLES_IN_REASON).map((t) => `"${t}"`);
  const extra = titles.length - shown.length;
  return extra > 0 ? `${shown.join(', ')} y ${extra} más` : shown.join(', ');
}

export async function getDeletionBlockers(client: DeletionDbClient, userId: number): Promise<string[]> {
  const blockers: string[] = [];

  const owned = await client.query<{ title: string }>(
    `SELECT title FROM projects WHERE employer_id = $1 AND status = 'in_progress' ORDER BY id`,
    [userId]
  );
  if (owned.rows.length > 0) {
    blockers.push(
      `Tienes un proyecto en ejecución (${formatTitles(owned.rows.map((r) => r.title))}): finalízalo o cancélalo primero.`
    );
  }

  const hired = await client.query<{ title: string }>(
    `SELECT p.title FROM applications a JOIN projects p ON p.id = a.project_id
     WHERE a.freelancer_id = $1 AND a.status = 'accepted' ORDER BY a.id`,
    [userId]
  );
  if (hired.rows.length > 0) {
    blockers.push(
      `Fuiste seleccionado en un proyecto en ejecución (${formatTitles(hired.rows.map((r) => r.title))}): pide que lo finalicen primero.`
    );
  }

  return blockers;
}

/**
 * Anonymizes a user. MUST run inside the caller's transaction (BEGIN already issued);
 * the caller commits or rolls back. Throws AccountDeletionNotAllowedError for admins /
 * missing / already deleted accounts and AccountDeletionBlockedError when there are
 * in-progress engagements. Returns the notices to send AFTER COMMIT (applicants of the
 * owner's cancelled projects).
 */
export async function anonymizeUser(client: DeletionDbClient, userId: number): Promise<ClosedApplicationNotice[]> {
  const userResult = await client.query<{ email: string; role: string | null; deleted_at: Date | null }>(
    'SELECT email, role, deleted_at FROM users WHERE id = $1 FOR UPDATE',
    [userId]
  );
  const user = userResult.rows[0];
  if (!user) throw new AccountDeletionNotAllowedError('Usuario no encontrado');
  if (user.role === 'admin') throw new AccountDeletionNotAllowedError('Las cuentas de administrador no se pueden eliminar');
  if (user.deleted_at) throw new AccountDeletionNotAllowedError('La cuenta ya fue eliminada');

  // Lock the rows a concurrent "select contractor" could change, then re-check blockers
  // so a hire that committed just before us is seen.
  await client.query('SELECT id FROM projects WHERE employer_id = $1 FOR UPDATE', [userId]);
  await client.query('SELECT id FROM applications WHERE freelancer_id = $1 FOR UPDATE', [userId]);

  const blockers = await getDeletionBlockers(client, userId);
  if (blockers.length > 0) throw new AccountDeletionBlockedError(blockers);

  const originalEmail = user.email;

  await client.query(
    `UPDATE users SET
       name = 'Usuario eliminado',
       email = $2,
       image = NULL, bio = NULL, phone = NULL, phone_consent_at = NULL,
       department_code = NULL, municipality_code = NULL, password_hash = NULL,
       email_verified = false, deleted_at = NOW()
     WHERE id = $1`,
    [userId, `eliminado-${userId}@deleted.invalid`]
  );

  await client.query('DELETE FROM user_categories WHERE user_id = $1', [userId]);
  await client.query('DELETE FROM user_skills WHERE user_id = $1', [userId]);
  await client.query('DELETE FROM email_verification_tokens WHERE user_id = $1', [userId]);
  await client.query('DELETE FROM magic_link_tokens WHERE email = $1', [originalEmail]);
  await client.query('DELETE FROM account_deletion_tokens WHERE user_id = $1', [userId]);

  const cancelled = await client.query<{ id: number }>(
    `UPDATE projects SET status = 'cancelled', updated_at = NOW()
     WHERE employer_id = $1 AND status = 'open'
     RETURNING id`,
    [userId]
  );
  await client.query(`DELETE FROM applications WHERE freelancer_id = $1 AND status = 'pending'`, [userId]);

  // Applicants to the cancelled projects: close their applications; the caller emails them after COMMIT.
  return closePendingApplications(client, cancelled.rows.map((r) => r.id));
}
