/**
 * Budget templates for one-tap setup (e.g. 50/30/20).
 * Each template defines category names and their share of total income.
 */
export type BudgetTemplate = {
  id: string;
  name: string;
  description: string;
  /** Categories as { name, pct } where pct is 0–1 */
  categories: { name: string; pct: number; icon?: string }[];
};

export const BUDGET_TEMPLATES: BudgetTemplate[] = [
  {
    id: '50-30-20',
    name: '50/30/20',
    description: 'Needs 50%, Wants 30%, Savings 20%',
    categories: [
      { name: 'Needs (rent, utilities, groceries)', pct: 0.5, icon: '🏠' },
      { name: 'Wants (dining, entertainment, shopping)', pct: 0.3, icon: '🎯' },
      { name: 'Savings & debt payoff', pct: 0.2, icon: '💰' },
    ],
  },
  {
    id: '60-20-20',
    name: '60/20/20',
    description: 'Expenses 60%, Savings 20%, Debt 20%',
    categories: [
      { name: 'Living expenses', pct: 0.6, icon: '🏠' },
      { name: 'Savings', pct: 0.2, icon: '💰' },
      { name: 'Debt repayment', pct: 0.2, icon: '📋' },
    ],
  },
  {
    id: '70-20-10',
    name: '70/20/10',
    description: 'Spending 70%, Savings 20%, Charity 10%',
    categories: [
      { name: 'Spending', pct: 0.7, icon: '🛒' },
      { name: 'Savings', pct: 0.2, icon: '💰' },
      { name: 'Charity / giving', pct: 0.1, icon: '❤️' },
    ],
  },
  {
    id: 'envelope',
    name: 'Envelope method',
    description: 'Classic cash envelopes, detailed categories',
    categories: [
      { name: 'Housing', pct: 0.25, icon: '🏠' },
      { name: 'Groceries', pct: 0.12, icon: '🛒' },
      { name: 'Transport', pct: 0.1, icon: '🚗' },
      { name: 'Utilities', pct: 0.05, icon: '💡' },
      { name: 'Dining out', pct: 0.05, icon: '🍽️' },
      { name: 'Entertainment', pct: 0.05, icon: '🎬' },
      { name: 'Health', pct: 0.05, icon: '💊' },
      { name: 'Personal care', pct: 0.03, icon: '🧴' },
      { name: 'Savings', pct: 0.2, icon: '💰' },
      { name: 'Miscellaneous', pct: 0.1, icon: '🎯' },
    ],
  },
  {
    id: 'zero-based',
    name: 'Zero-based',
    description: 'Every dollar assigned to a job',
    categories: [
      { name: 'Fixed costs (rent, insurance)', pct: 0.35, icon: '📌' },
      { name: 'Variable (groceries, utilities)', pct: 0.2, icon: '📊' },
      { name: 'Lifestyle (dining, travel)', pct: 0.15, icon: '✈️' },
      { name: 'Savings', pct: 0.2, icon: '💰' },
      { name: 'Debt & goals', pct: 0.1, icon: '🎯' },
    ],
  },
];

/** Convert a template to budget categories with planned_amounts based on totalAmount */
export function applyTemplate(
  template: BudgetTemplate,
  totalAmount: number
): { name: string; planned_amount: number; icon?: string }[] {
  return template.categories.map((c) => ({
    name: c.name,
    planned_amount: Math.round(totalAmount * c.pct),
    icon: c.icon,
  }));
}
