import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, Pressable } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { supabase } from '@/lib/supabase';
import type { DashboardWidget } from '@/types/database';
import type { Transaction } from '@/types/database';

type Colors = Record<string, string>;

export default function RecentTransactionsWidget({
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
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const config = (widget.config as { limit?: number }) ?? {};
  const limit = config.limit ?? 10;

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
      {transactions.map((t) => {
        const isIncome = t.type === 'income';
        return (
          <View key={t.id} style={[styles.row, { borderBottomColor: colors.border }]}>
            <Text style={[styles.note, { color: colors.text }]} numberOfLines={1}>
              {t.note || (isIncome ? 'Income' : 'Expense')}
            </Text>
            <Text style={[styles.amount, { color: isIncome ? colors.positive : colors.negative }]}>
              {isIncome ? '+' : '-'}{currency} {Math.abs(t.amount).toLocaleString()}
            </Text>
            <Text style={[styles.date, { color: colors.textSecondary }]}>{t.date}</Text>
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
  title: { fontSize: 17, fontWeight: '600' },
  loader: { marginVertical: 16 },
  empty: { fontSize: 14 },
  row: { paddingVertical: 10, borderBottomWidth: 1 },
  note: { fontSize: 14 },
  amount: { fontSize: 15, fontWeight: '600', marginTop: 2 },
  date: { fontSize: 12, marginTop: 2 },
});
