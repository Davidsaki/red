'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import Modal from './Modal';
import { saveApplyDraft } from '@/lib/apply-draft';

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';

export interface ApplyExternalResult {
  type: 'success' | 'error';
  message?: string;
}

interface ApplyModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: number;
  projectTitle: string;
  projectBudget: number | null;
  projectCurrency: string;
  /** Shown in a collapsible so the applicant can re-read it without leaving the form. */
  projectDescription?: string | null;
  /** Visitor without a session: shows name/email + Google options instead of posting directly. */
  guest?: boolean;
  /** Result of an application submitted outside the form (restored login draft). */
  externalResult?: ApplyExternalResult | null;
}

function formatCOP(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function parseCOPInput(formatted: string): number {
  const cleaned = formatted.replace(/\D/g, '');
  return cleaned ? parseInt(cleaned, 10) : 0;
}

function formatCOPInput(value: number | string): string {
  const num = typeof value === 'string' ? parseInt(value.replace(/\D/g, ''), 10) : value;
  if (isNaN(num) || num === 0) return '';
  return new Intl.NumberFormat('es-CO').format(num);
}

export default function ApplyModal({
  isOpen,
  onClose,
  projectId,
  projectTitle,
  projectBudget,
  projectCurrency,
  projectDescription = null,
  guest = false,
  externalResult = null,
}: ApplyModalProps) {
  const router = useRouter();
  const [proposal, setProposal] = useState('');
  const [customBid, setCustomBid] = useState(false);
  const hasBudget = projectBudget !== null;
  const [bidDisplay, setBidDisplay] = useState(hasBudget ? formatCOPInput(projectBudget) : '');
  const [bidValue, setBidValue] = useState<number>(projectBudget ?? 0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const cfTokenRef = useRef('');
  const turnstileRef = useRef<TurnstileInstance>(undefined);
  const [dismissedExternal, setDismissedExternal] = useState<ApplyExternalResult | null>(null);
  const external = externalResult && externalResult !== dismissedExternal ? externalResult : null;

  const loginCallback = `/projects/${projectId}?postular=1`;
  const loginHref = `/login?callbackUrl=${encodeURIComponent(loginCallback)}`;

  function persistDraft(): void {
    saveApplyDraft({ projectId, proposal, bid: bidValue > 0 ? bidValue : null });
  }

  function handleGoogle(): void {
    persistDraft();
    void signIn('google', { callbackUrl: loginCallback });
  }

  function handleBidChange(e: React.ChangeEvent<HTMLInputElement>): void {
    const raw = e.target.value;
    const numericValue = parseCOPInput(raw);
    setBidDisplay(formatCOPInput(numericValue));
    setBidValue(numericValue);
  }

  function handleToggleBid(checked: boolean): void {
    setCustomBid(checked);
    if (!checked) {
      setBidValue(projectBudget ?? 0);
      setBidDisplay(hasBudget ? formatCOPInput(projectBudget) : '');
    }
  }

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch(guest ? '/api/applications/guest' : '/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: projectId,
          proposal,
          bid: bidValue > 0 ? bidValue : undefined,
          ...(guest ? { name: guestName, email: guestEmail, cfToken: cfTokenRef.current } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Error al enviar postulación');
      }

      if (guest) {
        setSentTo(guestEmail.trim());
      }
      setSuccess(true);
      if (!guest) router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al enviar postulación');
    } finally {
      setIsSubmitting(false);
      if (guest) {
        // Turnstile tokens are single-use: reset after every attempt.
        turnstileRef.current?.reset();
        cfTokenRef.current = '';
      }
    }
  }

  function handleClose(): void {
    setProposal('');
    setCustomBid(false);
    setBidValue(projectBudget ?? 0);
    setBidDisplay(hasBudget ? formatCOPInput(projectBudget) : '');
    setError(null);
    setSuccess(false);
    setSentTo(null);
    if (externalResult) setDismissedExternal(externalResult);
    onClose();
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Postularme al proyecto">
      {external ? (
        <div className="text-center py-6">
          {external.type === 'success' ? (
            <>
              <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
                <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-1">Postulación enviada</h3>
              <p className="text-sm text-gray-500 mb-4">Tu propuesta fue enviada exitosamente.</p>
            </>
          ) : (
            <div className="mb-4 p-3 bg-red-50 border border-red-100 rounded-xl">
              <p className="text-sm text-red-700">{external.message ?? 'No pudimos enviar tu postulación.'}</p>
            </div>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
          >
            Cerrar
          </button>
        </div>
      ) : success && guest ? (
        <div className="text-center py-6">
          <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
            <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-1">Revisa tu correo</h3>
          <p className="text-sm text-gray-500 mb-4">
            Te enviamos un correo a {sentTo}. Ábrelo para confirmar tu postulación.
          </p>
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
          >
            Cerrar
          </button>
        </div>
      ) : success ? (
        <div className="text-center py-6">
          <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
            <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-1">Postulación enviada</h3>
          <p className="text-sm text-gray-500 mb-4">Tu propuesta fue enviada exitosamente.</p>
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
          >
            Cerrar
          </button>
        </div>
      ) : (
        <>
          {/* Project context */}
          <div className="mb-4 p-3 bg-gray-50 rounded-xl">
            <p className="text-sm font-medium text-gray-900">{projectTitle}</p>
            <p className="text-xs text-gray-500 mt-0.5">
              {hasBudget
                ? `Presupuesto: ${formatCOP(projectBudget)} ${projectCurrency}`
                : 'Presupuesto: Por cotizar'}
            </p>
            {projectDescription && (
              <details className="group mt-2">
                <summary className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                  <svg className="w-3.5 h-3.5 transition-transform group-open:rotate-90" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                  <span className="group-open:hidden">Ver descripción del proyecto</span>
                  <span className="hidden group-open:inline">Ocultar descripción</span>
                </summary>
                <p className="mt-2 max-h-48 overflow-y-auto text-sm text-gray-600 whitespace-pre-wrap">
                  {projectDescription}
                </p>
              </details>
            )}
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-100 rounded-xl">
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Proposal */}
            <div>
              <label htmlFor="proposal" className="block text-sm font-medium text-gray-700 mb-1.5">
                Tu Propuesta
              </label>
              <textarea
                id="proposal"
                value={proposal}
                onChange={(e) => setProposal(e.target.value)}
                rows={5}
                placeholder={"Describe tu experiencia, cómo abordarías el proyecto, y por qué eres la persona indicada.\n\nIncluye tus datos de contacto: teléfono, WhatsApp, email u otro medio por el que te puedan contactar."}
                className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none transition-shadow"
              />
              <p className={`mt-1 text-xs ${proposal.length >= 20 ? 'text-green-600' : 'text-gray-400'}`}>
                {proposal.length}/20 caracteres mínimo
              </p>
            </div>

            {/* Bid with checkbox */}
            <div>
              {hasBudget ? (
                <div className="flex items-center gap-2 mb-2">
                  <input
                    type="checkbox"
                    id="customBid"
                    checked={customBid}
                    onChange={(e) => handleToggleBid(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <label htmlFor="customBid" className="text-sm font-medium text-gray-700">
                    Modificar oferta
                  </label>
                </div>
              ) : (
                <label htmlFor="bidInput" className="block text-sm font-medium text-gray-700 mb-1.5">
                  Tu cotización (COP) — opcional
                </label>
              )}

              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                <input
                  type="text"
                  inputMode="numeric"
                  id="bidInput"
                  value={bidDisplay}
                  onChange={handleBidChange}
                  placeholder={hasBudget ? undefined : 'Escribe cuánto cobrarías'}
                  disabled={hasBudget && !customBid}
                  className={`w-full pl-8 pr-14 py-2.5 border border-gray-200 rounded-xl text-sm transition-all ${
                    customBid || !hasBudget
                      ? 'bg-white focus:ring-2 focus:ring-blue-500 focus:border-transparent'
                      : 'bg-gray-50 text-gray-500 cursor-not-allowed'
                  }`}
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs">COP</span>
              </div>
              {hasBudget && !customBid && (
                <p className="mt-1 text-xs text-gray-400">
                  Oferta igual al presupuesto del proyecto
                </p>
              )}
              {!hasBudget && (
                <p className="mt-1 text-xs text-gray-400">
                  El cliente no puso presupuesto: este es el valor que cobrarías tú. Si depende de materiales u otros factores, explícalo en tu propuesta.
                </p>
              )}
            </div>

            {guest && (
              <>
                <button
                  type="button"
                  onClick={handleGoogle}
                  // Same rule as the submit button: an incomplete draft would be rejected after login.
                  disabled={proposal.length < 20}
                  title={proposal.length < 20 ? 'Escribe tu propuesta primero (mínimo 20 caracteres)' : undefined}
                  className="w-full flex items-center justify-center gap-3 py-2.5 px-4 border border-gray-300 rounded-xl text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  Continuar con Google y postularme
                </button>

                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-gray-200" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="px-2 bg-white text-gray-400">o con tu correo</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="guestName" className="block text-sm font-medium text-gray-700 mb-1.5">Nombre *</label>
                    <input
                      id="guestName"
                      type="text"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      maxLength={100}
                      autoComplete="name"
                      className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                    />
                  </div>
                  <div>
                    <label htmlFor="guestEmail" className="block text-sm font-medium text-gray-700 mb-1.5">Correo *</label>
                    <input
                      id="guestEmail"
                      type="email"
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      maxLength={255}
                      autoComplete="email"
                      className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                    />
                  </div>
                </div>

                <Turnstile
                  ref={turnstileRef}
                  siteKey={SITE_KEY}
                  onSuccess={(token) => { cfTokenRef.current = token; }}
                />
              </>
            )}

            {/* Actions */}
            <div className="flex gap-3 pt-2">
              <button
                type="submit"
                disabled={isSubmitting || proposal.length < 20 || (guest && (guestName.trim().length < 2 || !guestEmail.includes('@')))}
                className="flex-1 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed transition-colors"
              >
                {isSubmitting ? 'Enviando...' : guest ? 'Postularme' : 'Enviar postulación'}
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
              >
                Cancelar
              </button>
            </div>
          </form>

          {guest && (
            <p className="mt-4 text-center text-xs text-gray-500">
              ¿Ya tienes cuenta con contraseña?{' '}
              <a href={loginHref} onClick={persistDraft} className="font-medium text-blue-600 hover:underline">
                Inicia sesión
              </a>
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
