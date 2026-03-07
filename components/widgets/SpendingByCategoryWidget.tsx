import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, Pressable } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { supabase } from '@/lib/supabase';
import type { DashboardWidget } from '@/types/database';
import type { BudgetCategory } from '@/types/database';

type Colors = Record<string, string>;

export default function SpendingByCategoryWidget({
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
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const config = (widget.config as { budget_id?: string }) ?? {};

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: budgets } = await supabase
        .from('budgets')
        .select('id')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1);
      const budgetId = config.budget_id ?? (budgets?.[0] as { id: string } | undefined)?.id;
      if (!budgetId) {
        if (!cancelled) setCategories([]);
        return;
      }
      const { data } = await supabase
        .from('budget_categories')
        .select('*')
        .eq('budget_id', budgetId)
        .order('spent_amount', { ascending: false });
      if (!cancelled) setCategories((data ?? []) as BudgetCategory[]);
    })().finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, config.budget_id]);

  if (loading) {
    return (
      <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Spending by category</Text>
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

  if (!categories.length) {
    return (
      <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Spending by category</Text>
          {onRemove && (
            <Pressable onPress={onRemove} hitSlop={8}>
              <SymbolView name={{ ios: 'xmark.circle.fill', android: 'close', web: 'close' }} tintColor={colors.textSecondary} size={20} />
            </Pressable>
          )}
        </View>
        <Text style={[styles.empty, { color: colors.textSecondary }]}>No categories yet. Create a budget first.</Text>
      </View>
    );
  }

  const totalSpent = categories.reduce((s, c) => s + c.spent_amount, 0);
  const totalPlanned = categories.reduce((s, c) => s + c.planned_amount, 0);

  return (
    <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Spending by category</Text>
        {onRemove && (
          <Pressable onPress={onRemove} hitSlop={8}>
            <SymbolView name={{ ios: 'xmark.circle.fill', android: 'close', web: 'close' }} tintColor={colors.textSecondary} size={20} />
          </Pressable>
        )}
      </View>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        {currency} {totalSpent.toLocaleString()} of {totalPlanned.toLocaleString()} planned
      </Text>
      {categories.map((c) => {
        const pct = c.planned_amount > 0 ? (c.spent_amount / c.planned_amount) * 100 : 0;
        const over = c.spent_amount > c.planned_amount;
        return (
          <View key={c.id} style={[styles.row, { borderBottomColor: colors.border }]}>
            <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>{c.name}</Text>
            <Text style={[styles.amount, { color: over ? colors.negative : colors.text }]}>
              {currency} {c.spent_amount.toLocaleString()}
            </Text>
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
          </View>
        );
      })}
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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { fontSize: 17, fontWeight: '600' },
  loader: { marginVertical: 16 },
  empty: { fontSize: 14 },
  subtitle: { fontSize: 13, marginBottom: 12 },
  row: { marginBottom: 10, paddingBottom: 10, borderBottomWidth: 1 },
  label: { fontSize: 14, marginBottom: 4 },
  amount: { fontSize: 14, fontWeight: '600', marginBottom: 6 },
  barBg: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
});
