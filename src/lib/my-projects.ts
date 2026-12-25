export const MY_PROJECTS_PAGE_SIZE = 20;

export type MyProjectsEstado = 'todos' | 'open' | 'in_progress' | 'completed' | 'closed' | 'cancelled';

export interface MyProjectsTab {
  key: MyProjectsEstado;
  label: string;
}

export const MY_PROJECTS_TABS: MyProjectsTab[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'open', label: 'Abiertos' },
  { key: 'in_progress', label: 'En curso' },
  { key: 'completed', label: 'Finalizados' },
  { key: 'closed', label: 'Cerrados' },
  { key: 'cancelled', label: 'Cancelados' },
];

export function parseEstado(value: unknown): MyProjectsEstado {
  const v = Array.isArray(value) ? value[0] : value;
  const found = MY_PROJECTS_TABS.find((t) => t.key === v);
  return found ? found.key : 'todos';
}

export function parsePagina(value: unknown): number {
  const v = Array.isArray(value) ? value[0] : value;
  if (typeof v !== 'string' || !/^\d+$/.test(v)) return 1;
  const n = Number(v);
  return Number.isSafeInteger(n) && n >= 1 ? n : 1;
}

export function buildMyProjectsHref(estado: MyProjectsEstado, pagina: number): string {
  const params = new URLSearchParams();
  if (estado !== 'todos') params.set('estado', estado);
  if (pagina > 1) params.set('pagina', String(pagina));
  const qs = params.toString();
  return qs ? `/dashboard/projects?${qs}` : '/dashboard/projects';
}
