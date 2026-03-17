import { supabase } from '@/lib/supabase';
import type { DashboardWidget } from '@/types/database';

export type WidgetKind =
  | 'spending_by_category'
  | 'budget_progress'
  | 'income_vs_expense'
  | 'recent_transactions';

export type WidgetDisplayType = 'bar' | 'pie' | 'list' | 'ring' | 'compact';

export type WidgetConfig = {
  spending_by_category?: { budget_id?: string; display?: WidgetDisplayType };
  budget_progress?: { budget_id?: string; display?: WidgetDisplayType };
  income_vs_expense?: { display?: WidgetDisplayType };
  recent_transactions?: { limit?: number; display?: 'list' | 'compact' };
};

const WIDGET_TITLES: Record<WidgetKind, string> = {
  spending_by_category: 'Spending by category',
  budget_progress: 'Budget progress',
  income_vs_expense: 'Income vs expenses',
  recent_transactions: 'Recent transactions',
};

export function getWidgetTitle(kind: WidgetKind): string {
  return WIDGET_TITLES[kind];
}

export async function listWidgets(userId: string): Promise<DashboardWidget[]> {
  const { data, error } = await supabase
    .from('dashboard_widgets')
    .select('*')
    .eq('user_id', userId)
    .order('order_index', { ascending: true });
  if (error) return [];
  return (data ?? []) as DashboardWidget[];
}

export async function createWidget(
  userId: string,
  kind: WidgetKind,
  config: WidgetConfig[WidgetKind] = {}
): Promise<DashboardWidget | null> {
  const { data: duplicate } = await supabase
    .from('dashboard_widgets')
    .select('id')
    .eq('user_id', userId)
    .eq('kind', kind)
    .maybeSingle();
  if (duplicate) return null;

  const { data: orderRow } = await supabase
    .from('dashboard_widgets')
    .select('order_index')
    .eq('user_id', userId)
    .order('order_index', { ascending: false })
    .limit(1)
    .maybeSingle();
  const lastOrder = orderRow != null ? (orderRow as { order_index: number }).order_index : undefined;
  const nextOrder = typeof lastOrder === 'number' ? lastOrder + 1 : 0;

  const { data, error } = await (supabase.from('dashboard_widgets') as any)
    .insert({
      user_id: userId,
      kind,
      config: config ?? {},
      order_index: nextOrder,
    })
    .select('*')
    .single();
  if (error) return null;
  return data as DashboardWidget;
}

export async function deleteWidget(widgetId: string): Promise<boolean> {
  const { error } = await supabase.from('dashboard_widgets').delete().eq('id', widgetId);
  return !error;
}

export async function updateWidgetConfig(
  userId: string,
  widgetId: string,
  config: Record<string, unknown>
): Promise<boolean> {
  const { error } = await supabase
    .from('dashboard_widgets')
    .update({ config })
    .eq('id', widgetId)
    .eq('user_id', userId);
  return !error;
}

/**
 * Reorder widgets by updating order_index. widgetIds should be in desired order.
 */
export async function reorderWidgets(userId: string, widgetIds: string[]): Promise<boolean> {
  if (widgetIds.length === 0) return true;
  const updates = widgetIds.map((id, i) => ({
    id,
    order_index: i,
  }));
  const promises = updates.map(({ id, order_index }) =>
    supabase.from('dashboard_widgets').update({ order_index }).eq('id', id).eq('user_id', userId)
  );
  const results = await Promise.all(promises);
  return results.every((r) => !r.error);
}

/**
 * Parse user message for "add widget" intent. Returns kind + config if matched.
 */
export function parseAddWidgetIntent(message: string): { kind: WidgetKind; config: WidgetConfig[WidgetKind] } | null {
  const lower = message.toLowerCase().trim();
  if (lower.includes('spending by category') ||
      (lower.includes('show') && lower.includes('spending')) ||
      (lower.includes('spending') && (lower.includes('breakdown') || lower.includes('category')))) {
    return { kind: 'spending_by_category', config: {} };
  }
  if (lower.includes('budget progress') || lower.includes('budget breakdown') ||
      (lower.includes('budget') && (lower.includes('how') || lower.includes('doing')))) {
    return { kind: 'budget_progress', config: {} };
  }
  if (lower.includes('income') && (lower.includes('expense') || lower.includes('expenses')) ||
      lower.includes('income vs expense') || lower.includes('net worth') ||
      (lower.includes('summary') && (lower.includes('income') || lower.includes('expense')))) {
    return { kind: 'income_vs_expense', config: {} };
  }
  if (lower.includes('recent transaction') || lower.includes('latest transaction') ||
      lower.includes('last transaction')) {
    const limit = 10;
    return { kind: 'recent_transactions', config: { limit } };
  }
  if (lower.includes('add') && (lower.includes('widget') || lower.includes('dashboard'))) {
    if (lower.includes('spending')) return { kind: 'spending_by_category', config: {} };
    if (lower.includes('budget')) return { kind: 'budget_progress', config: {} };
    if (lower.includes('income') || lower.includes('expense')) return { kind: 'income_vs_expense', config: {} };
    if (lower.includes('transaction')) return { kind: 'recent_transactions', config: { limit: 10 } };
    // "Add another widget" / "Add dashboard widget" — default to recent_transactions (bypasses AI, avoids history influence)
    return { kind: 'recent_transactions', config: { limit: 10 } };
  }
  return null;
}
