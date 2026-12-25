// src/lib/budget.ts

/**
 * Convierte un valor de presupuesto/cotización (string de pg decimal, number, null...)
 * en un número finito, o null si no hay valor ("Por cotizar").
 */
export function parseBudget(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}
