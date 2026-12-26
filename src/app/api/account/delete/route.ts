import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { pool } from '@/lib/db';
import { getClientIp, isRateLimited } from '@/lib/rate-limit';
import { getAdminEmails, sendAccountDeletedAdminEmail } from '@/lib/email';
import {
  AccountDeletionBlockedError,
  AccountDeletionNotAllowedError,
  anonymizeUser,
  hashDeletionToken,
} from '@/lib/account-deletion';
import { notifyClosedApplications, type ClosedApplicationNotice } from '@/lib/application-closing';

const schema = z.object({ token: z.string().min(1, 'Token requerido').max(200) });

const INVALID_LINK = 'El enlace no es válido o ya venció';

// The token (emailed to the account owner) is the authorization, like a magic link,
// so this route is public and does not require a session.
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const validation = schema.safeParse(await request.json().catch(() => null));
    if (!validation.success) {
      return NextResponse.json({ success: false, error: INVALID_LINK }, { status: 400 });
    }

    if (await isRateLimited(`account-delete:ip:${getClientIp(request)}`)) {
      return NextResponse.json(
        { success: false, error: 'Demasiados intentos. Intenta de nuevo más tarde.' },
        { status: 429 }
      );
    }

    const tokenHash = hashDeletionToken(validation.data.token);
    const client = await pool.connect();
    let userId: number;
    let notices: ClosedApplicationNotice[] = [];
    try {
      await client.query('BEGIN');

      // Atomic single-use claim.
      const claim = await client.query<{ user_id: number }>(
        `UPDATE account_deletion_tokens SET used_at = NOW()
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
         RETURNING user_id`,
        [tokenHash]
      );
      if (claim.rows.length === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json({ success: false, error: INVALID_LINK }, { status: 400 });
      }
      userId = claim.rows[0].user_id;

      try {
        notices = await anonymizeUser(client, userId);
      } catch (error) {
        await client.query('ROLLBACK');
        if (error instanceof AccountDeletionBlockedError) {
          return NextResponse.json(
            { success: false, error: 'No puedes eliminar tu cuenta todavía.', blockers: error.blockers },
            { status: 409 }
          );
        }
        if (error instanceof AccountDeletionNotAllowedError) {
          return NextResponse.json({ success: false, error: INVALID_LINK }, { status: 400 });
        }
        throw error;
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    await notifyClosedApplications(notices);

    try {
      const admins = getAdminEmails();
      if (admins.length > 0) await sendAccountDeletedAdminEmail(admins, userId, new Date());
    } catch (error) {
      console.error('Account deletion: failed to notify admins:', error);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting account:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
