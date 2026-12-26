'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { DELETION_EFFECTS } from '@/lib/account-deletion-copy';

export default function DeleteAccountConfirm(): React.ReactElement {
  const token = useSearchParams().get('token');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockers, setBlockers] = useState<string[]>([]);

  async function handleDelete(): Promise<void> {
    if (!token) return;
    setLoading(true);
    setError(null);
    setBlockers([]);
    try {
      const res = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        // Clears the session cookie if there is one, then lands on the home notice.
        await signOut({ callbackUrl: '/?cuenta=eliminada' });
        return;
      }
      setError(data.error || 'No pudimos eliminar tu cuenta. Intenta de nuevo.');
      if (Array.isArray(data.blockers)) setBlockers(data.blockers);
    } catch {
      setError('No pudimos eliminar tu cuenta. Intenta de nuevo.');
    }
    setLoading(false);
  }

  if (!token) {
    return (
      <div className="bg-white rounded-lg shadow p-6 space-y-3">
        <h1 className="text-xl font-semibold text-gray-900">Enlace no válido</h1>
        <p className="text-sm text-gray-600">El enlace no es válido o ya venció. Pide uno nuevo desde tu perfil.</p>
        <Link href="/dashboard/perfil" className="text-sm text-blue-600 hover:underline">
          Ir a mi perfil
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg shadow p-6 space-y-4">
      <h1 className="text-xl font-semibold text-gray-900">Eliminar mi cuenta</h1>
      <p className="text-sm text-gray-600">Al confirmar, esto es lo que pasará. No se puede deshacer:</p>
      <ul className="list-disc pl-5 space-y-1 text-sm text-gray-700">
        {DELETION_EFFECTS.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
      {error && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <p>{error}</p>
          {blockers.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="flex items-center justify-end gap-3 pt-2">
        <Link href="/dashboard/perfil" className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50">
          Cancelar
        </Link>
        <button
          type="button"
          disabled={loading}
          onClick={handleDelete}
          className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-50"
        >
          {loading ? 'Eliminando...' : 'Sí, eliminar mi cuenta'}
        </button>
      </div>
    </div>
  );
}
