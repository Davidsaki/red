'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import ApplyModal, { type ApplyExternalResult } from './ApplyModal';
import EditProjectModal from './EditProjectModal';
import ProjectCloseButton from './ProjectCloseButton';
import ProjectDeleteButton from './ProjectDeleteButton';
import Modal from './Modal';
import ProjectExecutionActions, { type FinishedApplication } from './ProjectExecutionActions';
import ReviewModal from './ReviewModal';
import StarsDisplay from './StarsDisplay';
import { applicationStatusStyle, applicationRejectedReason } from '@/lib/status';
import { parseBudget } from '@/lib/budget';
import { clearApplyDraft, readApplyDraft } from '@/lib/apply-draft';

interface UserApplication {
  id: number;
  proposal: string;
  bid: string | null;
  status: string;
  created_at: string;
  review_rating?: number | null;
  review_comment?: string | null;
}

interface ProjectActionsProps {
  project: {
    id: number;
    title: string;
    description: string;
    category: string;
    budget: string | null;
    budget_currency: string;
    skills_required: string[];
    status: string;
    work_mode?: string | null;
    department_code?: string | null;
    municipality_code?: string | null;
  };
  isOwner: boolean;
  hasFinishedApplications?: boolean;
  isAuthenticated: boolean;
  hasApplied: boolean;
  userApplication?: UserApplication | null;
  /** `?postular=1`: open the apply form on load (or submit a saved draft after login). */
  openApplyOnLoad?: boolean;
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

export default function ProjectActions({ project, isOwner, hasFinishedApplications, isAuthenticated, hasApplied, userApplication, openApplyOnLoad = false }: ProjectActionsProps) {
  const router = useRouter();
  const [showApply, setShowApply] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showEditApp, setShowEditApp] = useState(false);
  const [isDeletingApp, setIsDeletingApp] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<FinishedApplication | null>(null);
  const [draftResult, setDraftResult] = useState<ApplyExternalResult | null>(null);
  const draftHandled = useRef(false);

  // Restores an application drafted before logging in (Google / password) and submits it once.
  // Without a draft, `?postular=1` (e.g. the "Sé el primero en postularte" chip) just opens the form.
  useEffect(() => {
    if (draftHandled.current) return;
    const canApply = !isOwner && !hasApplied && project.status === 'open';
    const draft = isAuthenticated ? readApplyDraft(project.id) : null;

    if (!draft) {
      if (!openApplyOnLoad) return;
      draftHandled.current = true;
      // Drop the param so a reload or closing the modal doesn't reopen it.
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('postular');
        window.history.replaceState(window.history.state, '', url.toString());
      } catch {
        // ignore
      }
      if (canApply) setShowApply(true);
      return;
    }

    draftHandled.current = true;
    clearApplyDraft();

    if (!canApply) return;

    void (async () => {
      let result: ApplyExternalResult;
      try {
        const res = await fetch('/api/applications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project_id: project.id,
            proposal: draft.proposal,
            bid: draft.bid ?? undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          result = { type: 'success' };
        } else {
          result = {
            type: 'error',
            message: typeof data.error === 'string' ? data.error : 'No pudimos enviar tu postulación. Inténtalo de nuevo.',
          };
        }
      } catch {
        result = { type: 'error', message: 'No pudimos enviar tu postulación. Inténtalo de nuevo.' };
      }
      setDraftResult(result);
      setShowApply(true);
      if (result.type === 'success') router.refresh();
    })();
  }, [isAuthenticated, isOwner, hasApplied, openApplyOnLoad, project.id, project.status, router]);

  // Edit application state
  const [editProposal, setEditProposal] = useState(userApplication?.proposal || '');
  const [editBidDisplay, setEditBidDisplay] = useState(
    userApplication?.bid ? formatCOPInput(parseFloat(userApplication.bid)) : ''
  );
  const [editBidValue, setEditBidValue] = useState<number | undefined>(
    userApplication?.bid ? parseFloat(userApplication.bid) : undefined
  );
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  function handleEditBidChange(e: React.ChangeEvent<HTMLInputElement>): void {
    const numericValue = parseCOPInput(e.target.value);
    setEditBidDisplay(formatCOPInput(numericValue));
    setEditBidValue(numericValue > 0 ? numericValue : undefined);
  }

  function openEditApp(): void {
    setEditProposal(userApplication?.proposal || '');
    setEditBidDisplay(userApplication?.bid ? formatCOPInput(parseFloat(userApplication.bid)) : '');
    setEditBidValue(userApplication?.bid ? parseFloat(userApplication.bid) : undefined);
    setEditError(null);
    setShowEditApp(true);
  }

  async function saveEditApp(): Promise<void> {
    if (!userApplication) return;
    setEditSubmitting(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/applications/${userApplication.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposal: editProposal, bid: editBidValue }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Error al actualizar');
      setShowEditApp(false);
      router.refresh();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Error al actualizar');
    } finally {
      setEditSubmitting(false);
    }
  }

  async function deleteApp(): Promise<void> {
    if (!userApplication) return;
    if (!confirm('¿Eliminar tu postulación a este proyecto?')) return;
    setIsDeletingApp(true);
    try {
      const res = await fetch(`/api/applications/${userApplication.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        alert(typeof data.error === 'string' ? data.error : 'Error al eliminar');
        return;
      }
      router.refresh();
    } catch {
      alert('Error al eliminar postulación');
    } finally {
      setIsDeletingApp(false);
    }
  }

  return (
    <>
      {isAuthenticated && !isOwner && project.status === 'open' && !hasApplied && (
        <div className="pt-5 border-t border-gray-100">
          <button
            type="button"
            onClick={() => setShowApply(true)}
            className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 active:scale-[0.98] transition-all"
          >
            Postularme a este proyecto
          </button>
        </div>
      )}

      {/* Already applied — show application summary with edit/delete */}
      {isAuthenticated && hasApplied && userApplication && (
        <div className="pt-5 border-t border-gray-100">
          <div className="p-4 bg-green-50/50 rounded-xl border border-green-100">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-full bg-green-100 flex items-center justify-center shrink-0">
                  <svg className="w-3 h-3 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <span className="text-sm font-medium text-green-700">Tu postulación</span>
              </div>
              <div className="flex items-center gap-2">
                {applicationRejectedReason(userApplication.status, project.status) && (
                  <span className="text-xs text-gray-500">{applicationRejectedReason(userApplication.status, project.status)}</span>
                )}
                <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${applicationStatusStyle(userApplication.status).badge}`}>
                  {applicationStatusStyle(userApplication.status).label}
                </span>
              </div>
            </div>

            {userApplication.status === 'accepted' && (
              <div className="mb-3 p-3 bg-green-100 border border-green-200 rounded-lg">
                <p className="text-sm font-semibold text-green-800">¡Te seleccionaron!</p>
                <p className="text-xs text-green-700 mt-0.5">El contratante se pondrá en contacto contigo.</p>
              </div>
            )}

            {userApplication.status === 'finished' && (
              <div className="mb-3 p-3 bg-white border border-blue-100 rounded-lg">
                {userApplication.review_rating ? (
                  <>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Calificación recibida</p>
                    <StarsDisplay rating={userApplication.review_rating} />
                    {userApplication.review_comment && (
                      <p className="text-sm text-gray-600 whitespace-pre-wrap mt-1">{userApplication.review_comment}</p>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-gray-400">Sin calificar todavía</p>
                )}
              </div>
            )}

            <p className="text-sm text-gray-600 line-clamp-3 mb-2">{userApplication.proposal}</p>

            {userApplication.bid && (
              <p className="text-sm font-medium text-blue-600 mb-3">
                Oferta: {formatCOP(parseFloat(userApplication.bid))}
              </p>
            )}

            {userApplication.status === 'pending' && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={openEditApp}
                  className="px-3 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={deleteApp}
                  disabled={isDeletingApp}
                  className="px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-50 transition-colors"
                >
                  {isDeletingApp ? 'Eliminando...' : 'Eliminar'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Not authenticated */}
      {!isAuthenticated && project.status === 'open' && (
        <div className="pt-5 border-t border-gray-100">
          <button
            type="button"
            onClick={() => setShowApply(true)}
            className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 active:scale-[0.98] transition-all"
          >
            Postularme a este proyecto
          </button>
        </div>
      )}

      {/* Owner actions */}
      {isOwner && (
        <div className="pt-5 border-t border-gray-100">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowEdit(true)}
              className="px-4 py-2 text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-xl transition-colors"
            >
              Editar
            </button>
            {project.status === 'in_progress' && (
              <ProjectExecutionActions projectId={project.id} onFinished={setReviewTarget} />
            )}
            {project.status === 'open' && (
              <ProjectCloseButton projectId={project.id} />
            )}
            {project.status !== 'in_progress' && !hasFinishedApplications && (
              <ProjectDeleteButton projectId={project.id} />
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      {reviewTarget && (
        <ReviewModal
          isOpen
          onClose={() => setReviewTarget(null)}
          applicationId={reviewTarget.id}
          contractorName={reviewTarget.freelancerName}
        />
      )}

      <ApplyModal
        isOpen={showApply}
        onClose={() => setShowApply(false)}
        projectId={project.id}
        projectTitle={project.title}
        projectBudget={parseBudget(project.budget)}
        projectCurrency={project.budget_currency || 'COP'}
        projectDescription={project.description}
        guest={!isAuthenticated}
        externalResult={draftResult}
      />

      <EditProjectModal
        isOpen={showEdit}
        onClose={() => setShowEdit(false)}
        project={project}
      />

      {/* Edit application modal */}
      <Modal isOpen={showEditApp} onClose={() => setShowEditApp(false)} title="Editar postulación">
        <div className="space-y-4">
          {editError && (
            <div className="p-3 bg-red-50 border border-red-100 rounded-xl">
              <p className="text-sm text-red-700">{editError}</p>
            </div>
          )}

          <div>
            <label htmlFor="editAppProposal" className="block text-sm font-medium text-gray-700 mb-1.5">
              Tu Propuesta
            </label>
            <textarea
              id="editAppProposal"
              value={editProposal}
              onChange={(e) => setEditProposal(e.target.value)}
              rows={5}
              placeholder="Incluye tus datos de contacto: teléfono, WhatsApp, email u otro medio."
              className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none transition-shadow"
            />
            <p className={`mt-1 text-xs ${editProposal.length >= 20 ? 'text-green-600' : 'text-gray-400'}`}>
              {editProposal.length}/20 caracteres mínimo
            </p>
          </div>

          <div>
            <label htmlFor="editAppBid" className="block text-sm font-medium text-gray-700 mb-1.5">
              {parseBudget(project.budget) === null ? 'Tu cotización (COP)' : 'Oferta (COP)'} — opcional
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
              <input
                id="editAppBid"
                type="text"
                inputMode="numeric"
                value={editBidDisplay}
                onChange={handleEditBidChange}
                placeholder="Escribe cuánto cobrarías"
                className="w-full pl-8 pr-14 py-2.5 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs">COP</span>
            </div>
            {parseBudget(project.budget) === null && (
              <p className="mt-1 text-xs text-gray-400">
                El cliente no puso presupuesto: este es el valor que cobrarías tú. Si depende de materiales u otros factores, explícalo en tu propuesta.
              </p>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={saveEditApp}
              disabled={editSubmitting || editProposal.length < 20}
              className="flex-1 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed transition-colors"
            >
              {editSubmitting ? 'Guardando...' : 'Guardar Cambios'}
            </button>
            <button
              type="button"
              onClick={() => setShowEditApp(false)}
              className="px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
