// src/app/api/applications/guest/confirm/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { pool } from '@/lib/db';
import { createMagicLinkToken } from '@/lib/tokens';
import { getClientIp, isRateLimited } from '@/lib/rate-limit';
import { hashGuestToken, type GuestApplicationOutcome } from '@/lib/guest-applications';

const confirmSchema = z.object({
  token: z.string().min(1, 'Token requerido').max(128, 'Token inválido'),
});

interface ClaimedGuestApplication {
  email: string;
  name: string;
  project_id: number;
  proposal: string;
  bid: string | null;
}

const INVALID_LINK = 'El enlace es inválido, ya fue usado o venció.';

// POST — public: the emailed link was clicked and the button pressed. Creates/verifies the
// account (the click proves email ownership) and submits the pending application.
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json().catch(() => null);
    const validation = confirmSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.issues[0].message }, { status: 400 });
    }

    if (await isRateLimited(`guest-confirm:ip:${getClientIp(request)}`)) {
      return NextResponse.json({ error: 'Demasiados intentos. Intenta de nuevo más tarde.' }, { status: 429 });
    }

    const tokenHash = hashGuestToken(validation.data.token);
    const client = await pool.connect();
    let outcome: GuestApplicationOutcome;
    let email: string;
    let projectId: number;

    try {
      await client.query('BEGIN');

      // Atomic single-use claim.
      const claim = await client.query<ClaimedGuestApplication>(
        `UPDATE guest_applications SET used_at = NOW()
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
         RETURNING email, name, project_id, proposal, bid`,
        [tokenHash]
      );
      if (claim.rows.length === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json({ error: INVALID_LINK }, { status: 400 });
      }
      const pending = claim.rows[0];
      email = pending.email;
      projectId = pending.project_id;

      // Find or create the account. Clicking the link proves ownership of the email.
      let userId: number;
      const existing = await client.query<{ id: number; email: string }>(
        // Case-insensitive: older accounts may have been registered with mixed-case emails.
        `SELECT id, email FROM users WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL
         ORDER BY id LIMIT 1 FOR UPDATE`,
        [email]
      );
      if (existing.rows.length > 0) {
        userId = existing.rows[0].id;
        // Magic-link login matches users.email exactly, so use the stored spelling.
        email = existing.rows[0].email;
        await client.query(`UPDATE users SET email_verified = true WHERE id = $1`, [userId]);
      } else {
        const created = await client.query<{ id: number }>(
          `INSERT INTO users (email, name, subscription_tier, email_verified)
           VALUES ($1, $2, 'free', true)
           RETURNING id`,
          [email, pending.name]
        );
        userId = created.rows[0].id;
      }

      const projectResult = await client.query<{ status: string; employer_id: number | null }>(
        `SELECT status, employer_id FROM projects WHERE id = $1 FOR UPDATE`,
        [projectId]
      );
      const project = projectResult.rows[0];

      if (!project || project.status !== 'open') {
        outcome = 'project_closed';
      } else if (project.employer_id === userId) {
        outcome = 'own_project';
      } else {
        const inserted = await client.query<{ id: number }>(
          `INSERT INTO applications (project_id, freelancer_id, proposal, bid, status)
           VALUES ($1, $2, $3, $4, 'pending')
           ON CONFLICT (project_id, freelancer_id) DO NOTHING
           RETURNING id`,
          [projectId, userId, pending.proposal, pending.bid]
        );
        outcome = inserted.rows.length > 0 ? 'sent' : 'already_applied';
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    const magicToken = await createMagicLinkToken(email);
    return NextResponse.json({ success: true, outcome, projectId, magicToken });
  } catch (error) {
    console.error('Guest application confirm error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
