'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { isGuestApplicationOutcome } from '@/lib/guest-applications';

interface GuestApplicationConfirmProps {
  token: string;
  projectId: number;
}

export default function GuestApplicationConfirm({ token, projectId }: GuestApplicationConfirmProps): React.ReactElement {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  async function handleConfirm(): Promise<void> {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/applications/guest/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(typeof data.error === 'string' ? data.error : 'No pudimos confirmar tu postulación. Intenta de nuevo.');
        setLoading(false);
        return;
      }

      const outcome = isGuestApplicationOutcome(data.outcome) ? data.outcome : 'sent';
      const targetProject = typeof data.projectId === 'number' ? data.projectId : projectId;

      let signedIn = false;
      try {
        const result = await signIn('magic-link', { magicToken: data.magicToken, redirect: false });
        signedIn = !result?.error;
      } catch {
        signedIn = false;
      }

      if (!signedIn) {
        // The application was processed; only the automatic login failed.
        setNeedsLogin(true);
        setLoading(false);
        return;
      }
      router.replace(`/projects/${targetProject}?postulacion=${outcome}`);
    } catch {
      setError('No pudimos confirmar tu postulación. Intenta de nuevo.');
      setLoading(false);
    }
  }

  if (needsLogin) {
    return (
      <div className="p-3 bg-amber-50 border border-amber-100 rounded-xl text-sm text-amber-800">
        Tu correo quedó confirmado, pero no pudimos iniciar tu sesión automáticamente. Inicia sesión con este correo para
        ver tu postulación.{' '}
        <a href={`/login?callbackUrl=${encodeURIComponent(`/projects/${projectId}`)}`} className="font-medium underline">
          Iniciar sesión
        </a>
      </div>
    );
  }

  return (
    <div>
      {error && (
        <div className="mb-3 p-3 bg-red-50 border border-red-100 rounded-xl">
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}
      <button
        type="button"
        onClick={handleConfirm}
        disabled={loading}
        className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed transition-colors"
      >
        {loading ? 'Enviando...' : 'Confirmar y enviar postulación'}
      </button>
    </div>
  );
}
