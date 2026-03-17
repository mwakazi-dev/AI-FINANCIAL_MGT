import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, Pressable } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { supabase } from '@/lib/supabase';
import type { DashboardWidget } from '@/types/database';
import type { WidgetDisplayType } from '@/lib/dashboard';
import ChartPie from './ChartPie';

type Colors = Record<string, string>;

const DISPLAY_OPTIONS: { value: WidgetDisplayType; label: string; icon: string }[] = [
  { value: 'bar', label: 'Bar', icon: '▬' },
  { value: 'pie', label: 'Pie', icon: '◐' },
  { value: 'compact', label: 'Compact', icon: '≡' },
];

export default function IncomeVsExpenseWidget({
  widget,
  userId,
  colors,
  currency,
  monthlyIncome,
  onRemove,
  onUpdateConfig,
}: {
  widget: DashboardWidget;
  userId: string;
  colors: Colors;
  currency: string;
  monthlyIncome: number;
  onRemove?: () => void;
  onUpdateConfig?: (config: Record<string, unknown>) => void;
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

      // Account transactions (Accounts tab): deposits = income, withdrawals = expense
      const { data: acctTx } = await supabase
        .from('account_transactions')
        .select('type, amount')
        .eq('user_id', userId)
        .gte('transaction_date', start)
        .lte('transaction_date', end);
      const acctRows = (acctTx ?? []) as { type: string; amount: number }[];
      let acctInc = 0;
      let acctExp = 0;
      acctRows.forEach((r) => {
        if (r.type === 'deposit') acctInc += r.amount;
        else if (r.type === 'withdrawal') acctExp += r.amount;
        // transfer: no net change to income/expense
      });

      // Legacy transactions table (if any)
      const { data: legInc } = await supabase
        .from('transactions')
        .select('amount')
        .eq('user_id', userId)
        .eq('type', 'income')
        .gte('date', start)
        .lte('date', end);
      const { data: legExp } = await supabase
        .from('transactions')
        .select('amount')
        .eq('user_id', userId)
        .eq('type', 'expense')
        .gte('date', start)
        .lte('date', end);
      const legSumInc = (legInc ?? []).reduce((s, r) => s + (r as { amount: number }).amount, 0);
      const legSumExp = (legExp ?? []).reduce((s, r) => s + (r as { amount: number }).amount, 0);

      if (!cancelled) {
        setIncome(acctInc + legSumInc);
        setExpense(acctExp + legSumExp);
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
  const config = (widget.config as { display?: WidgetDisplayType }) ?? {};
  const display = config.display ?? 'bar';
  const total = displayIncome + expense || 1;
  const incomePct = total > 0 ? (displayIncome / total) * 100 : 0;
  const expensePct = total > 0 ? (expense / total) * 100 : 0;

  const cycleDisplay = () => {
    const idx = DISPLAY_OPTIONS.findIndex((d) => d.value === display);
    const next = DISPLAY_OPTIONS[(idx + 1) % DISPLAY_OPTIONS.length];
    onUpdateConfig?.({ ...config, display: next.value });
  };

  const pieData = [
    { label: 'Income', value: displayIncome, color: colors.positive },
    { label: 'Expenses', value: expense, color: colors.negative },
  ].filter((d) => d.value > 0);

  return (
    <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Income vs expenses</Text>
        <View style={styles.headerActions}>
          {onUpdateConfig && (
            <Pressable onPress={cycleDisplay} hitSlop={8} style={[styles.displayBtn, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.displayBtnText, { color: colors.textSecondary }]}>
                {DISPLAY_OPTIONS.find((d) => d.value === display)?.icon ?? '▬'}
              </Text>
            </Pressable>
          )}
          {onRemove && (
            <Pressable onPress={onRemove} hitSlop={8}>
              <SymbolView name={{ ios: 'xmark.circle.fill', android: 'close', web: 'close' }} tintColor={colors.textSecondary} size={20} />
            </Pressable>
          )}
        </View>
      </View>
      {display === 'pie' && (pieData.length > 0 ? (
        <>
          <ChartPie data={pieData} size={100} showLabels={true} textColor={colors.text} />
          <View style={[styles.netRow, { borderTopColor: colors.border, marginTop: 12 }]}>
            <Text style={[styles.netLabel, { color: colors.text }]}>Net</Text>
            <Text style={[styles.netAmount, { color: isNegative ? colors.negative : colors.positive }]}>
              {currency} {net.toLocaleString()}
            </Text>
          </View>
        </>
      ) : (
        <View style={[styles.netRow, { borderTopColor: colors.border }]}>
          <Text style={[styles.netLabel, { color: colors.text }]}>Net</Text>
          <Text style={[styles.netAmount, { color: isNegative ? colors.negative : colors.positive }]}>
            {currency} {net.toLocaleString()}
          </Text>
        </View>
      ))}
      {display === 'bar' && (
        <>
          <View style={styles.row}>
            <View style={styles.half}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Income</Text>
              <Text style={[styles.amount, { color: colors.positive }]}>
                {currency} {(displayIncome || 0).toLocaleString()}
              </Text>
              <View style={[styles.miniBarBg, { backgroundColor: colors.border }]}>
                <View style={[styles.miniBarFill, { width: `${Math.min(incomePct, 100)}%`, backgroundColor: colors.positive }]} />
              </View>
            </View>
            <View style={styles.half}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Expenses</Text>
              <Text style={[styles.amount, { color: colors.negative }]}>
                {currency} {expense.toLocaleString()}
              </Text>
              <View style={[styles.miniBarBg, { backgroundColor: colors.border }]}>
                <View style={[styles.miniBarFill, { width: `${Math.min(expensePct, 100)}%`, backgroundColor: colors.negative }]} />
              </View>
            </View>
          </View>
          <View style={[styles.netRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.netLabel, { color: colors.text }]}>Net</Text>
            <Text style={[styles.netAmount, { color: isNegative ? colors.negative : colors.positive }]}>
              {currency} {net.toLocaleString()}
            </Text>
          </View>
        </>
      )}
      {display === 'compact' && (
        <View style={styles.compactRow}>
          <Text style={[styles.compactLabel, { color: colors.positive }]}>↑ {currency} {(displayIncome || 0).toLocaleString()}</Text>
          <Text style={[styles.compactLabel, { color: colors.negative }]}>↓ {currency} {expense.toLocaleString()}</Text>
          <Text style={[styles.compactNet, { color: isNegative ? colors.negative : colors.positive }]}>
            Net: {currency} {net.toLocaleString()}
          </Text>
        </View>
      )}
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
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  displayBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  displayBtnText: { fontSize: 16, fontWeight: '600' },
  title: { fontSize: 17, fontWeight: '600' },
  loader: { marginVertical: 16 },
  row: { flexDirection: 'row', gap: 16 },
  half: { flex: 1 },
  label: { fontSize: 12, marginBottom: 4 },
  amount: { fontSize: 18, fontWeight: '700' },
  netRow: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  netLabel: { fontSize: 15, fontWeight: '600' },
  netAmount: { fontSize: 16, fontWeight: '700' },
  miniBarBg: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 6 },
  miniBarFill: { height: '100%', borderRadius: 3 },
  compactRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 },
  compactLabel: { fontSize: 14, fontWeight: '600' },
  compactNet: { fontSize: 15, fontWeight: '700', width: '100%', marginTop: 4 },
});
