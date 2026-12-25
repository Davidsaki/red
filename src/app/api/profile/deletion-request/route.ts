import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { sql } from '@/lib/db';
import { isRateLimited } from '@/lib/rate-limit';
import { getAdminEmails, sendAccountDeletionRequestEmail } from '@/lib/email';

export async function POST(): Promise<NextResponse> {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const userResult = await sql`SELECT id, name, email, role FROM users WHERE email = ${session.user.email}`;
    if (userResult.rows.length === 0) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }
    const user = userResult.rows[0] as { id: number; name: string | null; email: string; role: string | null };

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

    const admins = getAdminEmails();
    if (admins.length === 0) {
      console.error('Deletion request: no admin email configured (ADMIN_EMAILS / ADMIN_EMAIL)');
      return NextResponse.json(
        { success: false, error: 'No pudimos enviar tu solicitud. Intenta de nuevo más tarde.' },
        { status: 500 }
      );
    }

    try {
      await sendAccountDeletionRequestEmail(admins, { id: user.id, name: user.name, email: user.email });
    } catch (error) {
      console.error('Deletion request: failed to send email:', error);
      return NextResponse.json(
        { success: false, error: 'No pudimos enviar tu solicitud. Intenta de nuevo más tarde.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error processing deletion request:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
