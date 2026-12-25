import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import BudgetDisplay from '@/components/BudgetDisplay';

vi.mock('@/components/CurrencyDisplay', () => ({
  default: ({ amount, currency }: { amount: number; currency: string }) => (
    <span data-testid="currency-display">{currency} {amount}</span>
  ),
}));

describe('BudgetDisplay', () => {
  it.each([[null], [undefined], [''], ['abc'], [NaN]])('shows "Por cotizar" for %s', (value) => {
    render(<BudgetDisplay budget={value} />);
    expect(screen.getByText('Por cotizar')).toBeInTheDocument();
    expect(screen.queryByTestId('currency-display')).not.toBeInTheDocument();
  });

  it('supports a custom empty label', () => {
    render(<BudgetDisplay budget={null} emptyLabel="Sin cotización" />);
    expect(screen.getByText('Sin cotización')).toBeInTheDocument();
  });

  it('renders the currency for a numeric string', () => {
    render(<BudgetDisplay budget="500000.00" currency="COP" />);
    expect(screen.getByTestId('currency-display')).toHaveTextContent('COP 500000');
  });
});
