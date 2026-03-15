/**
 * Shared report view: read-only snapshot for advisors (opened via share link).
 */
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, useColorScheme } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import PieChartView from '@/components/PieChartView';
import Colors from '@/constants/Colors';

const CHART_COLORS = ['#0D9488', '#7C3AED', '#2563EB', '#D97706', '#059669', '#DC2626'];

type ReportSnapshot = {
  categoryData: { name: string; spent: number }[];
  incomeVsExpense: { month: string; income: number; expense: number }[];
  accounts: { name: string; balance: number; currency: string }[];
  currency: string;
  period: string;
};

export default function ReportShareScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme ?? 'light'];
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ReportSnapshot | null>(null);

  useEffect(() => {
    if (!token) {
      setError('Invalid link');
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const { data: result, error: rpcError } = await (supabase as any).rpc('get_shared_report', {
          token_input: token,
        });
        if (rpcError || !result?.valid) {
          setError('Link expired or invalid');
          setLoading(false);
          return;
        }
        setData({
          categoryData: result.categoryData ?? [],
          incomeVsExpense: result.incomeVsExpense ?? [],
          accounts: result.accounts ?? [],
          currency: result.currency ?? 'USD',
          period: result.period ?? 'Report',
        });
      } catch {
        setError('Failed to load report');
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>Loading report…</Text>
      </View>
    );
  }

  if (error || !data) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.errorText, { color: colors.text }]}>{error}</Text>
      </View>
    );
  }

  const totalBalance = data.accounts.reduce((s, a) => s + a.balance, 0);

  return (
    <ScrollView style={[styles.scroll, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      <Text style={[styles.title, { color: colors.text }]}>Financial Report (Shared)</Text>
      <Text style={[styles.period, { color: colors.textSecondary }]}>{data.period}</Text>

      {data.categoryData.length > 0 && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Spending by category</Text>
          <PieChartView
            data={data.categoryData.map((c, i) => ({ value: c.spent, color: CHART_COLORS[i % CHART_COLORS.length] }))}
            size={140}
          />
          <View style={styles.barList}>
            {data.categoryData.map((c, i) => (
              <View key={c.name} style={[styles.barRow, { borderBottomColor: colors.border }]}>
                <View style={[styles.barDot, { backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }]} />
                <Text style={[styles.barLabel, { color: colors.text }]}>{c.name}</Text>
                <Text style={[styles.barValue, { color: colors.text }]}>{data.currency} {c.spent.toLocaleString()}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {data.incomeVsExpense.length > 0 && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Income vs expense</Text>
          <View style={styles.barList}>
            {data.incomeVsExpense.map((d) => (
              <View key={d.month} style={[styles.barRow, { borderBottomColor: colors.border }]}>
                <Text style={[styles.barLabel, { color: colors.text }]}>{d.month}</Text>
                <Text style={[styles.barValue, { color: colors.positive }]}>{data.currency} {d.income.toLocaleString()}</Text>
                <Text style={[styles.barValue, { color: colors.negative }]}>{data.currency} {d.expense.toLocaleString()}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {data.accounts.length > 0 && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Account balances</Text>
          <Text style={[styles.totalLine, { color: colors.textSecondary }]}>Total: {data.currency} {totalBalance.toLocaleString()}</Text>
          <View style={styles.barList}>
            {data.accounts.map((a, i) => (
              <View key={a.name} style={[styles.barRow, { borderBottomColor: colors.border }]}>
                <View style={[styles.barDot, { backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }]} />
                <Text style={[styles.barLabel, { color: colors.text }]}>{a.name}</Text>
                <Text style={[styles.barValue, { color: colors.text }]}>{a.currency} {a.balance.toLocaleString()}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      <Text style={[styles.footer, { color: colors.textSecondary }]}>Shared read-only report • AI Financial Manager</Text>
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { fontSize: 14 },
  errorText: { fontSize: 16 },
  scroll: { flex: 1 },
  content: { padding: 24 },
  title: { fontSize: 22, fontWeight: '800', marginBottom: 4 },
  period: { fontSize: 14, marginBottom: 20 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 16 },
  cardTitle: { fontSize: 17, fontWeight: '700', marginBottom: 12 },
  barList: { gap: 4 },
  barRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, gap: 10 },
  barDot: { width: 10, height: 10, borderRadius: 5 },
  barLabel: { flex: 1, fontSize: 14 },
  barValue: { fontSize: 14, fontWeight: '600' },
  totalLine: { fontSize: 14, marginBottom: 12 },
  footer: { fontSize: 12, marginTop: 16 },
});
