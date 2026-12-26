export interface StatusStyle {
  label: string;
  badge: string;
  dot: string;
}

export const PROJECT_STATUS: Record<string, StatusStyle> = {
  open: { label: 'Abierto', badge: 'bg-green-50 text-green-700', dot: 'bg-green-500' },
  in_progress: { label: 'En ejecución', badge: 'bg-indigo-50 text-indigo-700', dot: 'bg-indigo-500' },
  completed: { label: 'Completado', badge: 'bg-blue-50 text-blue-700', dot: 'bg-blue-500' },
  closed: { label: 'Cerrado', badge: 'bg-yellow-50 text-yellow-700', dot: 'bg-yellow-500' },
  cancelled: { label: 'Cancelado', badge: 'bg-gray-100 text-gray-600', dot: 'bg-gray-400' },
};

export const APPLICATION_STATUS: Record<string, StatusStyle> = {
  // "Pendiente" in yellow read as "something is missing on my side"; nothing is — the owner decides.
  pending: { label: 'En evaluación', badge: 'bg-sky-50 text-sky-700', dot: 'bg-sky-500' },
  accepted: { label: 'Seleccionada', badge: 'bg-green-100 text-green-700', dot: 'bg-green-500' },
  finished: { label: 'Trabajo finalizado', badge: 'bg-blue-50 text-blue-700', dot: 'bg-blue-500' },
  rejected: { label: 'No seleccionada', badge: 'bg-gray-100 text-gray-600', dot: 'bg-gray-400' },
};

/** "1 postulación" / "3 postulaciones". Public: only the count is shown, never other applicants' proposals. */
export function applicationCountLabel(count: number): string {
  return `${count} postulaci${count === 1 ? 'ón' : 'ones'}`;
}

const FALLBACK: StatusStyle = { label: '', badge: 'bg-gray-100 text-gray-600', dot: 'bg-gray-400' };

export function projectStatusStyle(status: string): StatusStyle {
  return PROJECT_STATUS[status] ?? { ...FALLBACK, label: status };
}

export function applicationStatusStyle(status: string): StatusStyle {
  return APPLICATION_STATUS[status] ?? { ...FALLBACK, label: status };
}

const REJECTED_REASON: Record<string, string> = {
  cancelled: 'Proyecto cancelado',
  closed: 'Proyecto cerrado',
  completed: 'Se eligió a otro contratista',
};

/** Small explanation shown next to a 'rejected' application badge, from the project's status. */
export function applicationRejectedReason(applicationStatus: string, projectStatus: string | null | undefined): string | null {
  if (applicationStatus !== 'rejected' || !projectStatus) return null;
  return REJECTED_REASON[projectStatus] ?? null;
}
