'use client';

export type BudgetMode = 'quote' | 'estimate';

interface BudgetFieldsProps {
  mode: BudgetMode;
  onModeChange: (mode: BudgetMode) => void;
  /** Valor formateado (ej: "500.000"). */
  display: string;
  onDisplayChange: (raw: string) => void;
  error?: string;
  idPrefix?: string;
}

/** Selector "Presupuesto": recibir cotizaciones (sin monto) o valor estimado. */
export default function BudgetFields({
  mode,
  onModeChange,
  display,
  onDisplayChange,
  error,
  idPrefix = 'budget',
}: BudgetFieldsProps): React.JSX.Element {
  return (
    <fieldset>
      <legend className="block text-sm font-medium text-gray-700 mb-2">Presupuesto</legend>
      <div className="space-y-2">
        <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
          <input
            type="radio"
            name={`${idPrefix}-mode`}
            checked={mode === 'quote'}
            onChange={() => onModeChange('quote')}
            className="mt-0.5 h-4 w-4 border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          <span>
            Prefiero recibir cotizaciones
            {mode === 'quote' && (
              <span className="block text-xs text-gray-500 mt-0.5">
                Los contratistas te enviarán su cotización al postularse.
              </span>
            )}
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
          <input
            type="radio"
            name={`${idPrefix}-mode`}
            checked={mode === 'estimate'}
            onChange={() => onModeChange('estimate')}
            className="mt-0.5 h-4 w-4 border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          <span>Tengo un valor estimado</span>
        </label>
      </div>

      {mode === 'estimate' && (
        <div className="relative mt-3">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">$</span>
          <input
            type="text"
            inputMode="numeric"
            id={idPrefix}
            aria-label="Valor estimado (COP)"
            value={display}
            onChange={(e) => onDisplayChange(e.target.value)}
            placeholder="500.000"
            className="w-full pl-8 pr-16 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">COP</span>
        </div>
      )}
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </fieldset>
  );
}
