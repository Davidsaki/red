// src/lib/email.ts
import { Resend } from 'resend';

// Lazy init so build doesn't fail without RESEND_API_KEY
let _resend: Resend | null = null;
function getResend(): Resend {
  if (!_resend) _resend = new Resend(process.env.RESEND_API_KEY ?? 'placeholder');
  return _resend;
}

const FROM = process.env.EMAIL_FROM ?? 'RED <onboarding@resend.dev>';
const BASE_URL = process.env.NEXTAUTH_URL ?? 'http://localhost:3000';

export async function sendVerificationEmail(email: string, token: string): Promise<void> {
  const url = `${BASE_URL}/api/auth/verify-email?token=${token}`;
  await getResend().emails.send({
    from: FROM,
    to: email,
    subject: 'Confirma tu email — Red de Contratistas',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px">
        <h2 style="color:#111827">Confirma tu cuenta</h2>
        <p style="color:#6b7280">Haz clic en el botón para activar tu cuenta en Red de Contratistas. El enlace expira en 24 horas.</p>
        <a href="${url}" style="display:inline-block;margin-top:16px;padding:12px 24px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">
          Confirmar email
        </a>
        <p style="margin-top:24px;color:#9ca3af;font-size:12px">Si no creaste esta cuenta puedes ignorar este mensaje.</p>
      </div>
    `,
  });
}

export async function sendMagicLink(email: string, token: string): Promise<void> {
  const url = `${BASE_URL}/api/auth/magic-link?token=${token}`;
  await getResend().emails.send({
    from: FROM,
    to: email,
    subject: 'Tu enlace de acceso — Red de Contratistas',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px">
        <h2 style="color:#111827">Accede a tu cuenta</h2>
        <p style="color:#6b7280">Haz clic en el botón para entrar. El enlace expira en 15 minutos y solo funciona una vez.</p>
        <a href="${url}" style="display:inline-block;margin-top:16px;padding:12px 24px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">
          Entrar a RED
        </a>
        <p style="margin-top:24px;color:#9ca3af;font-size:12px">Si no solicitaste este enlace puedes ignorar este mensaje.</p>
      </div>
    `,
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendContractorSelectedEmail(
  email: string,
  projectId: number,
  projectTitle: string
): Promise<void> {
  const url = `${BASE_URL}/projects/${projectId}`;
  const { error } = await getResend().emails.send({
    from: FROM,
    to: email,
    subject: 'Te seleccionaron para un proyecto — Red de Contratistas',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px">
        <h2 style="color:#111827">¡Te seleccionaron!</h2>
        <p style="color:#6b7280">Te seleccionaron para el proyecto <strong>${escapeHtml(projectTitle)}</strong>. El contratante se pondrá en contacto contigo.</p>
        <a href="${url}" style="display:inline-block;margin-top:16px;padding:12px 24px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">
          Ver proyecto
        </a>
        <p style="margin-top:24px;color:#9ca3af;font-size:12px">Recibes este mensaje porque te postulaste a un proyecto en Red de Contratistas.</p>
      </div>
    `,
  });
  if (error) {
    throw new Error(`Resend: ${error.message}`);
  }
}

export interface ApplicationClosedEmailData {
  email: string;
  projectTitle: string;
  reason: 'cancelled' | 'closed' | 'completed';
}

const APPLICATION_CLOSED_TEXT: Record<ApplicationClosedEmailData['reason'], (title: string) => string> = {
  cancelled: (t) => `El proyecto «${t}» fue cancelado por quien lo publicó.`,
  closed: (t) => `El proyecto «${t}» se cerró sin seleccionar contratista.`,
  completed: (t) => `El proyecto «${t}» se completó con otro contratista.`,
};

export async function sendApplicationClosedEmail(data: ApplicationClosedEmailData): Promise<void> {
  const url = `${BASE_URL}/projects`;
  const title = escapeHtml(data.projectTitle);
  const { error } = await getResend().emails.send({
    from: FROM,
    to: data.email,
    subject: `Actualización sobre tu postulación a «${data.projectTitle.replace(/[\r\n]+/g, ' ')}»`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px">
        <h2 style="color:#111827">Actualización sobre tu postulación</h2>
        <p style="color:#6b7280">${APPLICATION_CLOSED_TEXT[data.reason](title)}</p>
        <p style="color:#6b7280">Gracias por postularte. Hay más proyectos esperándote:</p>
        <a href="${url}" style="display:inline-block;margin-top:16px;padding:12px 24px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">
          Ver proyectos
        </a>
        <p style="margin-top:24px;color:#9ca3af;font-size:12px">Recibes este mensaje porque te postulaste a un proyecto en Red de Contratistas.</p>
      </div>
    `,
  });
  if (error) {
    throw new Error(`Resend: ${error.message}`);
  }
}

/** Admins from ADMIN_EMAILS (comma-separated) plus legacy ADMIN_EMAIL. */
export function getAdminEmails(): string[] {
  const emails = [
    ...(process.env.ADMIN_EMAILS ?? '').split(','),
    process.env.ADMIN_EMAIL ?? '',
  ]
    .map((e) => e.trim())
    .filter(Boolean);
  return [...new Set(emails)];
}

export async function sendAccountDeletionConfirmEmail(email: string, token: string): Promise<void> {
  const url = `${BASE_URL}/cuenta/eliminar?token=${encodeURIComponent(token)}`;
  const { error } = await getResend().emails.send({
    from: FROM,
    to: email,
    subject: 'Confirma la eliminación de tu cuenta — Red de Contratistas',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px">
        <h2 style="color:#111827">Confirma la eliminación de tu cuenta</h2>
        <p style="color:#6b7280">Pediste eliminar tu cuenta en Red de Contratistas. Al confirmar:</p>
        <ul style="color:#6b7280">
          <li>Se borrarán tus datos personales (nombre, foto, teléfono, ubicación y oficios).</li>
          <li>Tus proyectos abiertos se cancelarán y tus postulaciones en evaluación se retirarán.</li>
          <li>Las calificaciones se conservan como "Usuario eliminado".</li>
          <li>Este correo quedará libre para registrarte de nuevo.</li>
        </ul>
        <p style="color:#6b7280">Esta acción no se puede deshacer. El enlace vence en 1 hora y solo funciona una vez.</p>
        <a href="${url}" style="display:inline-block;margin-top:16px;padding:12px 24px;background:#dc2626;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">
          Continuar con la eliminación
        </a>
        <p style="margin-top:24px;color:#9ca3af;font-size:12px">Si no fuiste tú, ignora este correo: tu cuenta seguirá igual.</p>
      </div>
    `,
  });
  if (error) {
    throw new Error(`Resend: ${error.message}`);
  }
}

/** Informational only: no personal data, just the id and the date. */
export async function sendAccountDeletedAdminEmail(adminEmails: string[], userId: number, deletedAt: Date): Promise<void> {
  const { error } = await getResend().emails.send({
    from: FROM,
    to: adminEmails,
    subject: 'Cuenta eliminada — Red de Contratistas',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px">
        <h2 style="color:#111827">Una cuenta fue eliminada</h2>
        <p style="color:#6b7280">Un usuario eliminó su cuenta (anonimización completada).</p>
        <ul style="color:#111827">
          <li>ID: ${userId}</li>
          <li>Fecha: ${escapeHtml(deletedAt.toISOString())}</li>
        </ul>
      </div>
    `,
  });
  if (error) {
    throw new Error(`Resend: ${error.message}`);
  }
}

export async function sendGuestApplicationConfirmEmail(
  email: string,
  token: string,
  projectTitle: string
): Promise<void> {
  const url = `${BASE_URL}/postulacion/confirmar?token=${encodeURIComponent(token)}`;
  const { error } = await getResend().emails.send({
    from: FROM,
    to: email,
    subject: `Confirma tu postulación a «${projectTitle.replace(/[\r\n]+/g, ' ')}» — Red de Contratistas`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px">
        <h2 style="color:#111827">Confirma tu postulación</h2>
        <p style="color:#6b7280">Te postulaste al proyecto <strong>${escapeHtml(projectTitle)}</strong>.</p>
        <p style="color:#6b7280">Confirma tu correo para enviar tu postulación. Si no tienes cuenta, se creará con este correo. El enlace vence en 24 horas.</p>
        <a href="${url}" style="display:inline-block;margin-top:16px;padding:12px 24px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">
          Confirmar postulación
        </a>
        <p style="margin-top:24px;color:#9ca3af;font-size:12px">Si no fuiste tú, puedes ignorar este mensaje.</p>
      </div>
    `,
  });
  if (error) {
    throw new Error(`Resend: ${error.message}`);
  }
}
