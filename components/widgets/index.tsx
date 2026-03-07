import React from 'react';
import type { DashboardWidget } from '@/types/database';
import type { WidgetKind } from '@/lib/dashboard';
import SpendingByCategoryWidget from './SpendingByCategoryWidget';
import BudgetProgressWidget from './BudgetProgressWidget';
import IncomeVsExpenseWidget from './IncomeVsExpenseWidget';
import RecentTransactionsWidget from './RecentTransactionsWidget';

type Colors = Record<string, string>;

export function DashboardWidgetRenderer({
  widget,
  userId,
  colors,
  currency,
  monthlyIncome,
  onRemove,
}: {
  widget: DashboardWidget;
  userId: string;
  colors: Colors;
  currency: string;
  monthlyIncome: number;
  onRemove?: (id: string) => void;
}) {
  const kind = widget.kind as WidgetKind;
  const handleRemove = onRemove ? () => onRemove(widget.id) : undefined;

  switch (kind) {
    case 'spending_by_category':
      return (
        <SpendingByCategoryWidget
          widget={widget}
          userId={userId}
          colors={colors}
          currency={currency}
          onRemove={handleRemove}
        />
      );
    case 'budget_progress':
      return (
        <BudgetProgressWidget
          widget={widget}
          userId={userId}
          colors={colors}
          currency={currency}
          onRemove={handleRemove}
        />
      );
    case 'income_vs_expense':
      return (
        <IncomeVsExpenseWidget
          widget={widget}
          userId={userId}
          colors={colors}
          currency={currency}
          monthlyIncome={monthlyIncome}
          onRemove={handleRemove}
        />
      );
    case 'recent_transactions':
      return (
        <RecentTransactionsWidget
          widget={widget}
          userId={userId}
          colors={colors}
          currency={currency}
          onRemove={handleRemove}
        />
      );
    default:
      return null;
  }
}
