// src/lib/application-closing.ts
// Closes pending applications when their project reaches a terminal status
// (cancelled / closed / completed) and tells the applicants.
import type { PoolClient } from 'pg';
import { sendApplicationClosedEmail } from '@/lib/email';

/** Anything with a pg-style `query` (a PoolClient inside a transaction). */
export type ClosingDbClient = Pick<PoolClient, 'query'>;

export type ClosedApplicationReason = 'cancelled' | 'closed' | 'completed';

export interface ClosedApplicationNotice {
  email: string;
  name: string | null;
  projectId: number;
  projectTitle: string;
  reason: ClosedApplicationReason;
}

interface ClosedRow {
  email: string;
  name: string | null;
  project_id: number;
  title: string;
  status: string;
}

function isReason(status: string): status is ClosedApplicationReason {
  return status === 'cancelled' || status === 'closed' || status === 'completed';
}

/**
 * Marks every 'pending' application of the given projects as 'rejected'.
 * MUST run inside the caller's transaction, AFTER the project status was updated
 * (the reason is read from the project's new status). Returns notices for the
 * applicants that still have an account; send them after COMMIT.
 */
export async function closePendingApplications(
  client: ClosingDbClient,
  projectIds: number[]
): Promise<ClosedApplicationNotice[]> {
  if (projectIds.length === 0) return [];

  const result = await client.query<ClosedRow>(
    `WITH closed AS (
       UPDATE applications SET status = 'rejected'
       WHERE project_id = ANY($1::int[]) AND status = 'pending'
       RETURNING freelancer_id, project_id
     )
     SELECT u.email, u.name, c.project_id, p.title, p.status
     FROM closed c
     JOIN users u ON u.id = c.freelancer_id AND u.deleted_at IS NULL
     JOIN projects p ON p.id = c.project_id`,
    [projectIds]
  );

  const notices: ClosedApplicationNotice[] = [];
  for (const row of result.rows) {
    if (!isReason(row.status)) continue;
    notices.push({
      email: row.email,
      name: row.name,
      projectId: row.project_id,
      projectTitle: row.title,
      reason: row.status,
    });
  }
  return notices;
}

/**
 * For a project that is about to be DELETED (its applications go with it): returns the
 * notices for its pending, non-deleted applicants with reason 'cancelled'. Read-only;
 * call it inside the transaction before the DELETE.
 */
export async function getPendingApplicantNotices(
  client: ClosingDbClient,
  projectId: number
): Promise<ClosedApplicationNotice[]> {
  const result = await client.query<{ email: string; name: string | null; title: string }>(
    `SELECT u.email, u.name, p.title
     FROM applications a
     JOIN users u ON u.id = a.freelancer_id AND u.deleted_at IS NULL
     JOIN projects p ON p.id = a.project_id
     WHERE a.project_id = $1 AND a.status = 'pending'`,
    [projectId]
  );
  return result.rows.map((row) => ({
    email: row.email,
    name: row.name,
    projectId,
    projectTitle: row.title,
    reason: 'cancelled' as const,
  }));
}

/** Call AFTER COMMIT. Never throws: failures are logged and swallowed. */
export async function notifyClosedApplications(notices: ClosedApplicationNotice[]): Promise<void> {
  if (notices.length === 0) return;
  try {
    const results = await Promise.allSettled(notices.map((n) => sendApplicationClosedEmail(n)));
    results.forEach((r, i) => {
      if (r.status === 'rejected') {
        console.error(
          `Failed to send application-closed email for project ${notices[i].projectId}:`,
          r.reason
        );
      }
    });
  } catch (error) {
    console.error('Failed to notify closed applications:', error);
  }
}
