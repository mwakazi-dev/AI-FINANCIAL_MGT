/**
 * Reports: dashboard with charts, graphs, and import/export.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet, ScrollView, View, Text, Pressable, ActivityIndicator,
  Alert, Share, Dimensions,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';
import { addAccountTransaction } from '@/lib/accountTransactions';
import { checkTransactionLimit } from '@/lib/subscription';
import type { BankAccount } from '@/types/database';

const CHART_COLORS = ['#0D9488', '#7C3AED', '#2563EB', '#D97706', '#059669', '#DC2626', '#4F46E5', '#0891B2'];
const screenWidth = Dimensions.get('window').width - 48;

export default function ReportsScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile } = useAuth();
  const { t } = useLanguage();
  const currency = profile?.currency ?? 'USD';

  const [loading, setLoading] = useState(true);
  const [categoryData, setCategoryData] = useState<{ name: string; spent: number }[]>([]);
  const [incomeVsExpense, setIncomeVsExpense] = useState<{ month: string; income: number; expense: number }[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [exporting, setExporting] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const loadData = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const [budgetsRes, txRes, accRes] = await Promise.all([
        supabase.from('budgets').select('id').eq('user_id', user.id).order('created_at', { ascending: false }).limit(1),
        (supabase as any).from('account_transactions').select('transaction_date, type, amount').eq('user_id', user.id).order('transaction_date', { ascending: false }).limit(500),
        (supabase as any).from('bank_accounts').select('*').eq('user_id', user.id),
      ]);
      const budgetId = (budgetsRes.data?.[0] as { id: string } | undefined)?.id;
      const transactions = (txRes.data ?? []) as { transaction_date: string; type: string; amount: number }[];
      const accList = (accRes.data ?? []) as BankAccount[];
      setAccounts(accList);

      if (budgetId) {
        const { data: cats } = await supabase.from('budget_categories').select('name, spent_amount').eq('budget_id', budgetId);
        const list = (cats ?? []).map((c: { name: string; spent_amount: number }) => ({ name: c.name, spent: Number(c.spent_amount) || 0 })).filter((c) => c.spent > 0);
        setCategoryData(list);
      } else {
        setCategoryData([]);
      }

      const byMonth: Record<string, { income: number; expense: number }> = {};
      transactions.forEach((tx) => {
        const month = tx.transaction_date?.slice(0, 7) ?? '';
        if (!month) return;
        if (!byMonth[month]) byMonth[month] = { income: 0, expense: 0 };
        const amt = Number(tx.amount) || 0;
        if (tx.type === 'deposit') byMonth[month].income += amt;
        else if (tx.type === 'withdrawal') byMonth[month].expense += amt;
      });
      const sorted = Object.entries(byMonth)
        .sort(([a], [b]) => b.localeCompare(a))
        .slice(0, 6)
        .reverse()
        .map(([month, v]) => ({ month: month.slice(5) + '/' + month.slice(2, 4), income: v.income, expense: v.expense }));
      setIncomeVsExpense(sorted);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const shareCsv = async (filename: string, csv: string) => {
    setExporting(filename);
    try {
      const path = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(path, csv, { encoding: 'utf8' });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(path, { mimeType: 'text/csv', dialogTitle: t('reports_export') });
      } else {
        await Share.share({ message: csv, title: filename });
      }
    } catch (e) {
      Alert.alert(t('error'), e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExporting(null);
    }
  };

  const exportTransactions = async () => {
    if (!user?.id) return;
    const { data: txData } = await (supabase as any).from('account_transactions').select('transaction_date, type, amount, note, bank_account_id').eq('user_id', user.id).order('transaction_date', { ascending: false });
    const rows = (txData ?? []) as { transaction_date: string; type: string; amount: number; note: string | null; bank_account_id: string }[];
    const accMap = new Map(accounts.map((a) => [a.id, a.name]));
    const header = 'Date,Type,Amount,Account,Note\n';
    const body = rows.map((r) => `${r.transaction_date},${r.type},${r.amount},"${accMap.get(r.bank_account_id) ?? ''}","${(r.note ?? '').replace(/"/g, '""')}"`).join('\n');
    await shareCsv(`transactions_${new Date().toISOString().slice(0, 10)}.csv`, header + body);
  };

  const exportBudgets = async () => {
    if (!user?.id) return;
    const { data: budgets } = await supabase.from('budgets').select('id, name, period, total_amount, start_date, end_date').eq('user_id', user.id);
    const budgetIds = (budgets ?? []).map((b: { id: string }) => b.id).filter(Boolean);
    const { data: categories } = await supabase.from('budget_categories').select('budget_id, name, planned_amount, spent_amount').in('budget_id', budgetIds);
    const budgetList = (budgets ?? []) as { id: string; name: string; period: string; total_amount: number; start_date: string; end_date: string | null }[];
    const catList = (categories ?? []) as { budget_id: string; name: string; planned_amount: number; spent_amount: number }[];
    const header = 'Budget,Period,Total,Start,End,Category,Planned,Spent\n';
    const body = budgetList.flatMap((b) => {
      const cats = catList.filter((c) => c.budget_id === b.id);
      if (cats.length === 0) return [`"${b.name}",${b.period},${b.total_amount},${b.start_date},${b.end_date ?? ''},,,"`];
      return cats.map((c) => `"${b.name}",${b.period},${b.total_amount},${b.start_date},${b.end_date ?? ''},${c.name},${c.planned_amount},${c.spent_amount}`);
    }).join('\n');
    await shareCsv(`budgets_${new Date().toISOString().slice(0, 10)}.csv`, header + body);
  };

  const exportAccounts = async () => {
    const header = 'Name,Type,Balance,Currency\n';
    const body = accounts.map((a) => `"${a.name}",${a.account_type ?? ''},${a.balance},${a.currency}`).join('\n');
    await shareCsv(`accounts_${new Date().toISOString().slice(0, 10)}.csv`, header + body);
  };

  const importTransactions = async () => {
    if (!user?.id || accounts.length === 0) {
      Alert.alert(t('error'), t('reports_import_no_account'));
      return;
    }
    const limit = await checkTransactionLimit(user.id);
    if (!limit.allowed) {
      Alert.alert(t('error'), t('limit_reached'));
      return;
    }
    const pick = await DocumentPicker.getDocumentAsync({ type: 'text/csv', copyToCacheDirectory: true });
    if (pick.canceled) return;
    setImporting(true);
    try {
      const content = await FileSystem.readAsStringAsync(pick.assets[0].uri, { encoding: 'utf8' });
      const lines = content.split(/\r?\n/).filter((l) => l.trim());
      const headerParts = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
      const dateIdx = headerParts.findIndex((h) => h === 'date');
      const typeIdx = headerParts.findIndex((h) => h === 'type');
      const amountIdx = headerParts.findIndex((h) => h === 'amount');
      const accountIdx = headerParts.findIndex((h) => h.includes('account'));
      const noteIdx = headerParts.findIndex((h) => h === 'note');
      const dIdx = dateIdx >= 0 ? dateIdx : 0;
      const tIdx = typeIdx >= 0 ? typeIdx : 1;
      const aIdx = amountIdx >= 0 ? amountIdx : 2;
      const accIdx = accountIdx >= 0 ? accountIdx : -1;
      const nIdx = noteIdx >= 0 ? noteIdx : -1;
      const defaultAccountId = accounts[0].id;
      let imported = 0;
      for (let i = 1; i < lines.length; i++) {
        const parts = parseCsvLine(lines[i]);
        const date = parts[dIdx]?.trim().slice(0, 10) || new Date().toISOString().slice(0, 10);
        const typeRaw = parts[tIdx]?.trim().toLowerCase() || 'deposit';
        const type = typeRaw.includes('withdraw') ? 'withdrawal' : (typeRaw.includes('transfer') ? 'transfer' : 'deposit');
        const amount = parseFloat(parts[aIdx]?.replace(/[^0-9.-]/g, '') || '0');
        if (amount <= 0) continue;
        let accountId = defaultAccountId;
        if (accIdx >= 0 && parts[accIdx]) {
          const name = parts[accIdx].trim();
          const acc = accounts.find((a) => a.name.toLowerCase().includes(name.toLowerCase()));
          if (acc) accountId = acc.id;
        }
        const note = nIdx >= 0 ? parts[nIdx]?.trim() ?? null : null;
        const res = await addAccountTransaction(user.id, { bank_account_id: accountId, type, amount, note, transaction_date: date });
        if (res.success) imported++;
      }
      Alert.alert(t('reports_import'), t('reports_import_done').replace('{n}', String(imported)));
      loadData();
    } catch (e) {
      Alert.alert(t('error'), e instanceof Error ? e.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>{t('loading')}</Text>
      </View>
    );
  }

  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);
  const pieData = categoryData.map((c, i) => ({ name: c.name, population: c.spent, color: CHART_COLORS[i % CHART_COLORS.length], legendFontColor: colors.text }));

  return (
    <ScrollView style={[styles.scroll, { backgroundColor: colors.background }]} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={[styles.title, { color: colors.text }]}>{t('reports_title')}</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('reports_subtitle')}</Text>

      {/* Chart: Spending by category (Pie) */}
      {categoryData.length > 0 && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{t('reports_spending_by_category')}</Text>
          <View style={styles.chartWrap}>
            {(() => {
              try {
                const { PieChart } = require('react-native-chart-kit');
                return (
                  <PieChart
                    data={pieData}
                    width={screenWidth}
                    height={200}
                    chartConfig={{ color: (opacity: number) => `rgba(13, 148, 136, ${opacity})`, labelColor: () => colors.textSecondary }}
                    accessor="population"
                    backgroundColor="transparent"
                    paddingLeft="0"
                    absolute
                  />
                );
              } catch {
                return (
                  <View style={styles.barList}>
                    {categoryData.map((c, i) => (
                      <View key={c.name} style={[styles.barRow, { borderBottomColor: colors.border }]}>
                        <View style={[styles.barDot, { backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }]} />
                        <Text style={[styles.barLabel, { color: colors.text }]}>{c.name}</Text>
                        <Text style={[styles.barValue, { color: colors.text }]}>{currency} {c.spent.toLocaleString()}</Text>
                      </View>
                    ))}
                  </View>
                );
              }
            })()}
          </View>
        </View>
      )}

      {/* Chart: Income vs Expense (Bar) */}
      {incomeVsExpense.length > 0 && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{t('reports_income_vs_expense')}</Text>
          <View style={styles.chartWrap}>
            {(() => {
              try {
                const { BarChart } = require('react-native-chart-kit');
                const barData = {
                  labels: incomeVsExpense.map((d) => d.month),
                  datasets: [
                    { data: incomeVsExpense.map((d) => d.income), color: () => '#059669' },
                    { data: incomeVsExpense.map((d) => d.expense), color: () => '#DC2626' },
                  ],
                  legend: [t('reports_income'), t('reports_expense')],
                };
                return (
                  <BarChart
                    data={barData}
                    width={screenWidth}
                    height={220}
                    chartConfig={{
                      backgroundColor: 'transparent',
                      decimalPlaces: 0,
                      color: (opacity: number) => `rgba(13, 148, 136, ${opacity})`,
                      labelColor: () => colors.textSecondary,
                    }}
                    style={{ borderRadius: 8 }}
                    showValuesOnTopOfBars
                    withInnerLines={false}
                  />
                );
              } catch {
                return (
                  <View style={styles.barList}>
                    {incomeVsExpense.map((d) => (
                      <View key={d.month} style={[styles.barRow, { borderBottomColor: colors.border }]}>
                        <Text style={[styles.barLabel, { color: colors.text }]}>{d.month}</Text>
                        <Text style={[styles.barValue, { color: colors.positive }]}>{currency} {d.income.toLocaleString()}</Text>
                        <Text style={[styles.barValue, { color: colors.negative }]}>{currency} {d.expense.toLocaleString()}</Text>
                      </View>
                    ))}
                  </View>
                );
              }
            })()}
          </View>
        </View>
      )}

      {/* Chart: Account balances (Bar) */}
      {accounts.length > 0 && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{t('reports_account_balances')}</Text>
          <Text style={[styles.totalLine, { color: colors.textSecondary }]}>{t('home_total_balance')}: {currency} {totalBalance.toLocaleString()}</Text>
          <View style={styles.barList}>
            {accounts.map((a, i) => (
              <View key={a.id} style={[styles.barRow, { borderBottomColor: colors.border }]}>
                <View style={[styles.barDot, { backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }]} />
                <Text style={[styles.barLabel, { color: colors.text }]}>{a.name}</Text>
                <Text style={[styles.barValue, { color: colors.text }]}>{a.currency} {Number(a.balance).toLocaleString()}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Export */}
      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('reports_export')}</Text>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Pressable style={[styles.actionBtn, { borderColor: colors.border }]} onPress={exportTransactions} disabled={!!exporting}>
          <Text style={[styles.actionLabel, { color: colors.text }]}>{t('reports_export_transactions')}</Text>
          {exporting === 'transactions' ? <ActivityIndicator size="small" color={colors.tint} /> : <Text style={{ color: colors.tint, fontSize: 18 }}>↗</Text>}
        </Pressable>
        <Pressable style={[styles.actionBtn, { borderColor: colors.border }]} onPress={exportBudgets} disabled={!!exporting}>
          <Text style={[styles.actionLabel, { color: colors.text }]}>{t('reports_export_budgets')}</Text>
          {exporting === 'budgets' ? <ActivityIndicator size="small" color={colors.tint} /> : <Text style={{ color: colors.tint, fontSize: 18 }}>↗</Text>}
        </Pressable>
        <Pressable style={[styles.actionBtn, { borderBottomWidth: 0, borderColor: colors.border }]} onPress={exportAccounts} disabled={!!exporting}>
          <Text style={[styles.actionLabel, { color: colors.text }]}>{t('reports_export_accounts')}</Text>
          {exporting === 'accounts' ? <ActivityIndicator size="small" color={colors.tint} /> : <Text style={{ color: colors.tint, fontSize: 18 }}>↗</Text>}
        </Pressable>
      </View>

      {/* Import */}
      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('reports_import')}</Text>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Pressable style={[styles.actionBtn, { borderBottomWidth: 0, borderColor: colors.border }]} onPress={importTransactions} disabled={importing}>
          <Text style={[styles.actionLabel, { color: colors.text }]}>{t('reports_import_transactions')}</Text>
          {importing ? <ActivityIndicator size="small" color={colors.tint} /> : <Text style={{ color: colors.tint, fontSize: 18 }}>↓</Text>}
        </Pressable>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('reports_import_hint')}</Text>
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if ((c === ',' && !inQuotes) || c === '\n') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur.trim());
  return out;
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 24, paddingTop: 16 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { fontSize: 14 },
  title: { fontSize: 24, fontWeight: '800', marginBottom: 4 },
  subtitle: { fontSize: 14, marginBottom: 20 },
  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10, marginTop: 8 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 16 },
  cardTitle: { fontSize: 17, fontWeight: '700', marginBottom: 12 },
  chartWrap: { marginVertical: 8 },
  barList: { gap: 4 },
  barRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, gap: 10 },
  barDot: { width: 10, height: 10, borderRadius: 5 },
  barLabel: { flex: 1, fontSize: 14 },
  barValue: { fontSize: 14, fontWeight: '600' },
  totalLine: { fontSize: 14, marginBottom: 12 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1 },
  actionLabel: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 12, marginTop: 10 },
});
