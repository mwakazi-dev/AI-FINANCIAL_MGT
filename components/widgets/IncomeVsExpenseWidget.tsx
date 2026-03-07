import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, Pressable } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { supabase } from '@/lib/supabase';
import type { DashboardWidget } from '@/types/database';
import type { Profile } from '@/types/database';

type Colors = Record<string, string>;

export default function IncomeVsExpenseWidget({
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
  onRemove?: () => void;
}) {
  const [income, setIncome] = useState(0);
  const [expense, setExpense] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
      const { data: inc } = await supabase
        .from('transactions')
        .select('amount')
        .eq('user_id', userId)
        .eq('type', 'income')
        .gte('date', start)
        .lte('date', end);
      const { data: exp } = await supabase
        .from('transactions')
        .select('amount')
        .eq('user_id', userId)
        .eq('type', 'expense')
        .gte('date', start)
        .lte('date', end);
      const sumInc = (inc ?? []).reduce((s, r) => s + (r as { amount: number }).amount, 0);
      const sumExp = (exp ?? []).reduce((s, r) => s + (r as { amount: number }).amount, 0);
      if (!cancelled) {
        setIncome(sumInc);
        setExpense(sumExp);
      }
    })().finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId]);

  if (loading) {
    return (
      <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Income vs expenses</Text>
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

  const displayIncome = income > 0 ? income : monthlyIncome;
  const net = displayIncome - expense;
  const isNegative = net < 0;

  return (
    <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Income vs expenses</Text>
        {onRemove && (
          <Pressable onPress={onRemove} hitSlop={8}>
            <SymbolView name={{ ios: 'xmark.circle.fill', android: 'close', web: 'close' }} tintColor={colors.textSecondary} size={20} />
          </Pressable>
        )}
      </View>
      <View style={styles.row}>
        <View style={styles.half}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Income (this month)</Text>
          <Text style={[styles.amount, { color: colors.positive }]}>
            {currency} {(displayIncome || 0).toLocaleString()}
          </Text>
        </View>
        <View style={styles.half}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Expenses</Text>
          <Text style={[styles.amount, { color: colors.negative }]}>
            {currency} {expense.toLocaleString()}
          </Text>
        </View>
      </View>
      <View style={[styles.netRow, { borderTopColor: colors.border }]}>
        <Text style={[styles.netLabel, { color: colors.text }]}>Net</Text>
        <Text style={[styles.netAmount, { color: isNegative ? colors.negative : colors.positive }]}>
          {currency} {net.toLocaleString()}
        </Text>
      </View>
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
  row: { flexDirection: 'row', gap: 16 },
  half: { flex: 1 },
  label: { fontSize: 12, marginBottom: 4 },
  amount: { fontSize: 18, fontWeight: '700' },
  netRow: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  netLabel: { fontSize: 15, fontWeight: '600' },
  netAmount: { fontSize: 16, fontWeight: '700' },
});
