import Link from 'next/link';
import Header from '@/components/Header';
import GuestApplicationConfirm from '@/components/GuestApplicationConfirm';
import { pool } from '@/lib/db';
import { hashGuestToken } from '@/lib/guest-applications';
import { formatCOP } from '@/lib/currency';

interface ConfirmPageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

interface PendingRow {
  email: string;
  proposal: string;
  bid: string | null;
  project_id: number;
  project_title: string;
  project_status: string;
  used_at: Date | null;
  expires_at: Date;
}

export default async function ConfirmGuestApplicationPage({ searchParams }: ConfirmPageProps): Promise<React.ReactElement> {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : '';

  // Read-only on purpose: email scanners prefetch links, so GET must never consume the token.
  let row: PendingRow | null = null;
  if (token && token.length <= 128) {
    const result = await pool.query<PendingRow>(
      `SELECT g.email, g.proposal, g.bid, g.project_id, p.title AS project_title, p.status AS project_status,
              g.used_at, g.expires_at
       FROM guest_applications g
       JOIN projects p ON p.id = g.project_id
       WHERE g.token_hash = $1`,
      [hashGuestToken(token)]
    );
    row = result.rows[0] ?? null;
  }

  const valid = row !== null && row.used_at === null && new Date(row.expires_at) > new Date();

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <main className="max-w-xl mx-auto px-4 py-10">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          {valid && row ? (
            <>
              <h1 className="text-xl font-bold text-gray-900 mb-1">Confirma tu postulación</h1>
              <p className="text-sm text-gray-500 mb-5">
                Revisa los datos y confirma. Si no tienes cuenta, se creará con el correo {row.email}.
              </p>
              <div className="p-4 bg-gray-50 rounded-xl mb-5 space-y-2">
                <p className="text-sm font-medium text-gray-900">{row.project_title}</p>
                <p className="text-sm text-gray-600 line-clamp-4 whitespace-pre-wrap">{row.proposal}</p>
                <p className="text-sm font-medium text-blue-600">
                  {row.bid ? `Oferta: ${formatCOP(parseFloat(row.bid))}` : 'Sin cotización'}
                </p>
                <p className="text-xs text-gray-500">Correo: {row.email}</p>
              </div>
              <GuestApplicationConfirm token={token} projectId={row.project_id} />
            </>
          ) : (
            <div className="text-center py-4">
              <h1 className="text-lg font-semibold text-gray-900 mb-1">Enlace no válido</h1>
              <p className="text-sm text-gray-500 mb-4">El enlace es inválido, ya fue usado o venció.</p>
              <Link
                href={row ? `/projects/${row.project_id}` : '/projects'}
                className="text-sm font-medium text-blue-600 hover:underline"
              >
                {row ? 'Ver el proyecto' : 'Ver proyectos'}
              </Link>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
