import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, Pressable } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { supabase } from '@/lib/supabase';
import type { DashboardWidget } from '@/types/database';
import type { Budget, BudgetCategory } from '@/types/database';

type Colors = Record<string, string>;

export default function BudgetProgressWidget({
  widget,
  userId,
  colors,
  currency,
  onRemove,
}: {
  widget: DashboardWidget;
  userId: string;
  colors: Colors;
  currency: string;
  onRemove?: () => void;
}) {
  const [budget, setBudget] = useState<Budget | null>(null);
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const config = (widget.config as { budget_id?: string }) ?? {};

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (config.budget_id) {
        const { data: b } = await supabase.from('budgets').select('*').eq('id', config.budget_id).eq('user_id', userId).single();
        const budget = b as Budget | null;
        if (!cancelled) setBudget(budget ?? null);
        if (budget && !cancelled) {
          const { data: cats } = await supabase.from('budget_categories').select('*').eq('budget_id', budget.id);
          if (!cancelled) setCategories((cats ?? []) as BudgetCategory[]);
        }
      } else {
        const { data: budgets } = await supabase
          .from('budgets')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1);
        const b = (budgets?.[0] as Budget | undefined) ?? null;
        if (!cancelled) setBudget(b ?? null);
        if (b?.id && !cancelled) {
          const { data: cats } = await supabase.from('budget_categories').select('*').eq('budget_id', b.id);
          if (!cancelled) setCategories((cats ?? []) as BudgetCategory[]);
        }
      }
    })().finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, config.budget_id]);

  if (loading) {
    return (
      <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Budget progress</Text>
          {onRemove && (
            <Pressable onPress={onRemove} hitSlop={8}>
              <SymbolView name={{ ios: 'xmark.circle.fill', android: 'close', web: 'close' }} tintColor={colors.textSecondary} size={20} />
            </Pressable>
          )}
        </View>
        <ActivityIndicator color={colors.tint} style={styles.loader} />
      </View>
    );
  }

  if (!budget) {
    return (
      <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Budget progress</Text>
          {onRemove && (
            <Pressable onPress={onRemove} hitSlop={8}>
              <SymbolView name={{ ios: 'xmark.circle.fill', android: 'close', web: 'close' }} tintColor={colors.textSecondary} size={20} />
            </Pressable>
          )}
        </View>
        <Text style={[styles.empty, { color: colors.textSecondary }]}>No budget yet. Create one in the Budget tab.</Text>
      </View>
    );
  }

  const totalSpent = categories.reduce((s, c) => s + c.spent_amount, 0);
  const totalPlanned = budget.total_amount;
  const pct = totalPlanned > 0 ? (totalSpent / totalPlanned) * 100 : 0;
  const over = totalSpent > totalPlanned;

  return (
    <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>{budget.name}</Text>
        {onRemove && (
          <Pressable onPress={onRemove} hitSlop={8}>
            <SymbolView name={{ ios: 'xmark.circle.fill', android: 'close', web: 'close' }} tintColor={colors.textSecondary} size={20} />
          </Pressable>
        )}
      </View>
      <View style={[styles.barBg, { backgroundColor: colors.border }]}>
        <View
          style={[
            styles.barFill,
            {
              width: `${Math.min(pct, 100)}%`,
              backgroundColor: over ? colors.negative : colors.tint,
            },
          ]}
        />
      </View>
      <Text style={[styles.summary, { color: colors.textSecondary }]}>
        {currency} {totalSpent.toLocaleString()} / {totalPlanned.toLocaleString()} ({pct.toFixed(0)}%)
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { fontSize: 17, fontWeight: '600' },
  loader: { marginVertical: 16 },
  empty: { fontSize: 14 },
  barBg: { height: 10, borderRadius: 5, overflow: 'hidden', marginBottom: 8 },
  barFill: { height: '100%', borderRadius: 5 },
  summary: { fontSize: 14 },
});
