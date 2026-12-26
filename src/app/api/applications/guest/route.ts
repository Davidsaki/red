// src/app/api/applications/guest/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { sql, pool } from '@/lib/db';
import { generateToken, validateTurnstile } from '@/lib/tokens';
import { sendGuestApplicationConfirmEmail } from '@/lib/email';
import { getClientIp, isRateLimited } from '@/lib/rate-limit';
import { guestApplicationSchema } from '@/lib/validations';
import { GUEST_APPLICATION_TTL_MS, hashGuestToken } from '@/lib/guest-applications';

// POST — public: stores a pending application and emails a confirmation link.
// Deliberately does not reveal whether the email has an account, nor check own-project /
// duplicates (that would allow enumeration); those are resolved at confirmation time.
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json().catch(() => null);
    const validation = guestApplicationSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.issues[0].message }, { status: 400 });
    }

    const { project_id, proposal, bid, name, email, cfToken } = validation.data;

    if (await isRateLimited(`guest-apply:ip:${getClientIp(request)}`, `guest-apply:email:${email}`)) {
      return NextResponse.json({ error: 'Demasiados intentos. Intenta de nuevo más tarde.' }, { status: 429 });
    }

    // A missing token must be rejected, not skipped, otherwise bots bypass verification.
    if (process.env.NODE_ENV === 'production') {
      if (!cfToken) {
        return NextResponse.json({ error: 'Verificación de seguridad requerida' }, { status: 400 });
      }
      const valid = await validateTurnstile(cfToken);
      if (!valid) {
        return NextResponse.json({ error: 'Verificación fallida. Intenta de nuevo.' }, { status: 400 });
      }
    }

    const projectResult = await sql`SELECT id, title, status FROM projects WHERE id = ${project_id}`;
    if (projectResult.rows.length === 0) {
      return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 });
    }
    const project = projectResult.rows[0];
    if (project.status !== 'open') {
      return NextResponse.json({ error: 'Este proyecto no está abierto para postulaciones' }, { status: 400 });
    }

    const token = generateToken();
    const expiresAt = new Date(Date.now() + GUEST_APPLICATION_TTL_MS);
    await pool.query(
      `INSERT INTO guest_applications (token_hash, email, name, project_id, proposal, bid, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [hashGuestToken(token), email, name, project_id, proposal, bid ?? null, expiresAt]
    );

    await sendGuestApplicationConfirmEmail(email, token, project.title);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Guest application error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
