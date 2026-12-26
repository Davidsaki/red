import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { sql, pool } from '@/lib/db';
import { isRateLimited } from '@/lib/rate-limit';
import { sendAccountDeletionConfirmEmail } from '@/lib/email';
import {
  DELETION_TOKEN_TTL_MINUTES,
  generateDeletionToken,
  getDeletionBlockers,
  hashDeletionToken,
} from '@/lib/account-deletion';

export async function POST(): Promise<NextResponse> {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const userResult = await sql`SELECT id, email, role FROM users WHERE email = ${session.user.email} AND deleted_at IS NULL`;
    if (userResult.rows.length === 0) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }
    const user = userResult.rows[0] as { id: number; email: string; role: string | null };

    // Admin accounts can't be removed through the self-service flow: losing the
    // last admin would lock everyone out of the admin panel.
    if (user.role === 'admin') {
      return NextResponse.json(
        { success: false, error: 'Las cuentas de administrador no se pueden eliminar desde aquí.' },
        { status: 403 }
      );
    }

    if (await isRateLimited(`deletion:user:${user.id}`)) {
      return NextResponse.json(
        { success: false, error: 'Demasiados intentos. Intenta de nuevo más tarde.' },
        { status: 429 }
      );
    }

    const blockers = await getDeletionBlockers(pool, user.id);
    if (blockers.length > 0) {
      return NextResponse.json(
        { success: false, error: 'No puedes eliminar tu cuenta todavía.', blockers },
        { status: 409 }
      );
    }

    const token = generateDeletionToken();
    try {
      await pool.query(
        `INSERT INTO account_deletion_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, NOW() + ($3 || ' minutes')::interval)`,
        [user.id, hashDeletionToken(token), String(DELETION_TOKEN_TTL_MINUTES)]
      );
      await sendAccountDeletionConfirmEmail(user.email, token);
    } catch (error) {
      console.error('Deletion request: failed to create token or send email:', error);
      return NextResponse.json(
        { success: false, error: 'No pudimos enviar el correo de confirmación. Intenta de nuevo más tarde.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error processing deletion request:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
