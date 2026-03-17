import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, Pressable } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { supabase } from '@/lib/supabase';
import type { DashboardWidget } from '@/types/database';
import type { Transaction } from '@/types/database';

type Colors = Record<string, string>;

const DISPLAY_OPTIONS = [
  { value: 'list' as const, icon: '≡' },
  { value: 'compact' as const, icon: '▬' },
];

export default function RecentTransactionsWidget({
  widget,
  userId,
  colors,
  currency,
  onRemove,
  onUpdateConfig,
}: {
  widget: DashboardWidget;
  userId: string;
  colors: Colors;
  currency: string;
  onRemove?: () => void;
  onUpdateConfig?: (config: Record<string, unknown>) => void;
}) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const config = (widget.config as { limit?: number; display?: 'list' | 'compact' }) ?? {};
  const limit = config.limit ?? 10;
  const display = config.display ?? 'list';

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(limit);
      if (!cancelled) setTransactions((data ?? []) as Transaction[]);
    })().finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, limit]);

  if (loading) {
    return (
      <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Recent transactions</Text>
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

  if (!transactions.length) {
    return (
      <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Recent transactions</Text>
          {onRemove && (
            <Pressable onPress={onRemove} hitSlop={8}>
              <SymbolView name={{ ios: 'xmark.circle.fill', android: 'close', web: 'close' }} tintColor={colors.textSecondary} size={20} />
            </Pressable>
          )}
        </View>
        <Text style={[styles.empty, { color: colors.textSecondary }]}>No transactions yet.</Text>
      </View>
    );
  }

  const cycleDisplay = () => {
    const idx = DISPLAY_OPTIONS.findIndex((d) => d.value === display);
    const next = DISPLAY_OPTIONS[(idx + 1) % DISPLAY_OPTIONS.length];
    onUpdateConfig?.({ ...config, display: next.value });
  };

  return (
    <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Recent transactions</Text>
        <View style={styles.headerActions}>
          {onUpdateConfig && (
            <Pressable onPress={cycleDisplay} hitSlop={8} style={[styles.displayBtn, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.displayBtnText, { color: colors.textSecondary }]}>
                {DISPLAY_OPTIONS.find((d) => d.value === display)?.icon ?? '≡'}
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
      {transactions.map((t) => {
        const isIncome = t.type === 'income';
        return (
          <View key={t.id} style={[display === 'compact' ? styles.compactRow : styles.row, { borderBottomColor: colors.border }]}>
            <View style={display === 'compact' ? { flex: 1, minWidth: 0 } : undefined}>
              <Text style={[styles.note, { color: colors.text }]} numberOfLines={1}>
                {t.note || (isIncome ? 'Income' : 'Expense')}
              </Text>
              {display === 'list' && (
                <Text style={[styles.date, { color: colors.textSecondary }]}>{t.date}</Text>
              )}
            </View>
            <Text style={[styles.amount, { color: isIncome ? colors.positive : colors.negative }, display === 'compact' && { marginLeft: 8 }]}>
              {isIncome ? '+' : '-'}{currency} {Math.abs(t.amount).toLocaleString()}
            </Text>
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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  displayBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  displayBtnText: { fontSize: 16, fontWeight: '600' },
  title: { fontSize: 17, fontWeight: '600' },
  loader: { marginVertical: 16 },
  empty: { fontSize: 14 },
  row: { paddingVertical: 10, borderBottomWidth: 1 },
  compactRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1 },
  note: { fontSize: 14 },
  amount: { fontSize: 15, fontWeight: '600', marginTop: 2 },
  date: { fontSize: 12, marginTop: 2 },
});
