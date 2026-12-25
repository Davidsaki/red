import CurrencyDisplay from '@/components/CurrencyDisplay';
import { parseBudget } from '@/lib/budget';

interface BudgetDisplayProps {
  budget: unknown;
  currency?: string | null;
  /** Texto cuando no hay valor. */
  emptyLabel?: string;
  className?: string;
}

export default function BudgetDisplay({
  budget,
  currency,
  emptyLabel = 'Por cotizar',
  className = '',
}: BudgetDisplayProps): React.JSX.Element {
  const amount = parseBudget(budget);
  if (amount === null) {
    return (
      <span
        className={`inline-block rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600 ${className}`}
      >
        {emptyLabel}
      </span>
    );
  }
  return (
    <CurrencyDisplay amount={amount} currency={currency === 'USD' ? 'USD' : 'COP'} />
  );
}
