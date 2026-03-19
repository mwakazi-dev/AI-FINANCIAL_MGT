/**
 * Reports: dashboard with charts, date filters, comparison, projections, PDF export, share link, category deep-dive.
 */
import React, { useCallback, useRef, useState } from 'react';
import {
  StyleSheet, ScrollView, View, Text, Pressable, ActivityIndicator,
  Alert, Share, Modal,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTourTarget } from '@/contexts/TourContext';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import PieChartView from '@/components/PieChartView';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';
import { addAccountTransaction } from '@/lib/accountTransactions';
import { checkTransactionLimit } from '@/lib/subscription';
import {
  loadReportsData,
  loadCategoryTransactions,
  getDateRangeForPreset,
  type DateRangePreset,
  type CategoryData,
} from '@/lib/reportsData';
import { getReportShareLink } from '@/lib/reportShare';
import type { BankAccount } from '@/types/database';

const CHART_COLORS = ['#0D9488', '#7C3AED', '#2563EB', '#D97706', '#059669', '#DC2626', '#4F46E5', '#0891B2'];

const DATE_PRESETS: { key: DateRangePreset; label: string }[] = [
  { key: '30d', label: '30 days' },
  { key: '3m', label: '3 months' },
  { key: '6m', label: '6 months' },
  { key: '1y', label: '1 year' },
];

export default function ReportsScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile } = useAuth();
  const { t } = useLanguage();
  const currency = profile?.currency ?? 'USD';

  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState<DateRangePreset>('3m');
  const [compareWithPrevious, setCompareWithPrevious] = useState(false);
  const [categoryData, setCategoryData] = useState<CategoryData[]>([]);
  const [incomeVsExpense, setIncomeVsExpense] = useState<{ month: string; income: number; expense: number }[]>([]);
  const [prevIncomeVsExpense, setPrevIncomeVsExpense] = useState<{ month: string; income: number; expense: number }[] | null>(null);
  const [projections, setProjections] = useState<{ month: string; projectedIncome: number; projectedExpense: number }[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [exporting, setExporting] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [deepDiveCategory, setDeepDiveCategory] = useState<CategoryData | null>(null);
  const [deepDiveTx, setDeepDiveTx] = useState<{ date: string; amount: number; note: string | null; accountName: string }[]>([]);
  const [deepDiveLoading, setDeepDiveLoading] = useState(false);

  const loadData = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const data = await loadReportsData(user.id, { dateRange, compareWithPrevious });
      setCategoryData(data.categoryData);
      setIncomeVsExpense(data.incomeVsExpense);
      setPrevIncomeVsExpense(data.prevIncomeVsExpense);
      setProjections(data.projections);
      setAccounts(data.accounts);
    } finally {
      setLoading(false);
    }
  }, [user?.id, dateRange, compareWithPrevious]);

  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const shareCsv = async (filename: string, csv: string, exportKey?: string) => {
    if (exportKey) setExporting(exportKey);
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
    const { start, end } = getDateRangeForPreset(dateRange);
    const { data: txData } = await (supabase as any)
      .from('account_transactions')
      .select('transaction_date, type, amount, note, bank_account_id, budget_category_id')
      .eq('user_id', user.id)
      .gte('transaction_date', start)
      .lte('transaction_date', end)
      .order('transaction_date', { ascending: false });
    const rows = (txData ?? []) as { transaction_date: string; type: string; amount: number; note: string | null; bank_account_id: string; budget_category_id: string | null }[];
    const accMap = new Map(accounts.map((a) => [a.id, a.name]));
    const budgetCatIds = [...new Set(rows.map((r) => r.budget_category_id).filter(Boolean))] as string[];
    const { data: catRows } = budgetCatIds.length > 0
      ? await supabase.from('budget_categories').select('id, name, budget_id').in('id', budgetCatIds)
      : { data: [] as any[] };
    const catList = (catRows ?? []) as { id: string; name: string; budget_id: string }[];
    const budgetIds = [...new Set(catList.map((c) => c.budget_id))] as string[];
    const { data: budgetRows } = budgetIds.length > 0
      ? await supabase.from('budgets').select('id, name').in('id', budgetIds)
      : { data: [] as any[] };
    const budgetList = (budgetRows ?? []) as { id: string; name: string }[];
    const catMap = new Map(catList.map((c) => [c.id, c]));
    const budgetMap = new Map(budgetList.map((b) => [b.id, b.name]));

    const header = 'Date,Type,Amount,Account,Budget,BudgetCategory,Note\n';
    const body = rows.map((r) => {
      const cat = r.budget_category_id ? catMap.get(r.budget_category_id) : undefined;
      const budgetName = cat ? (budgetMap.get(cat.budget_id) ?? '') : '';
      const catName = cat ? (cat.name ?? '') : '';
      const accountName = accMap.get(r.bank_account_id) ?? '';
      const note = (r.note ?? '').replace(/"/g, '""');
      return `${r.transaction_date},${r.type},${r.amount},"${accountName}","${budgetName}","${catName}","${note}"`;
    }).join('\n');
    await shareCsv(`transactions_${new Date().toISOString().slice(0, 10)}.csv`, header + body, 'transactions');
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
    await shareCsv(`budgets_${new Date().toISOString().slice(0, 10)}.csv`, header + body, 'budgets');
  };

  const exportAccounts = async () => {
    const header = 'Name,Type,Balance,Currency\n';
    const body = accounts.map((a) => `"${a.name}",${a.account_type ?? ''},${a.balance},${a.currency}`).join('\n');
    await shareCsv(`accounts_${new Date().toISOString().slice(0, 10)}.csv`, header + body, 'accounts');
  };

  const exportPdf = async () => {
    if (!user?.id) return;
    setPdfExporting(true);
    try {
      const { start, end } = getDateRangeForPreset(dateRange);
      const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Financial Report</title>
  <style>
    body { font-family: -apple-system, sans-serif; padding: 24px; color: #333; }
    h1 { font-size: 24px; margin-bottom: 8px; }
    .meta { color: #666; font-size: 14px; margin-bottom: 24px; }
    .card { border: 1px solid #ddd; border-radius: 12px; padding: 16px; margin-bottom: 16px; }
    .cardTitle { font-size: 17px; font-weight: 700; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 8px; text-align: left; border-bottom: 1px solid #eee; }
    .positive { color: #059669; }
    .negative { color: #dc2626; }
    .footer { margin-top: 24px; font-size: 12px; color: #999; }
  </style>
</head>
<body>
  <h1>Financial Report</h1>
  <div class="meta">Period: ${start} to ${end} • Generated ${new Date().toLocaleDateString()}</div>

  <div class="card">
    <div class="cardTitle">Spending by category</div>
    <table>
      ${categoryData.map((c, i) => `<tr><td style="color:${CHART_COLORS[i % CHART_COLORS.length]}">●</td><td>${c.name}</td><td>${currency} ${c.spent.toLocaleString()}</td></tr>`).join('')}
    </table>
  </div>

  <div class="card">
    <div class="cardTitle">Income vs expense</div>
    <table>
      <tr><th>Month</th><th class="positive">Income</th><th class="negative">Expense</th></tr>
      ${incomeVsExpense.map((d) => `<tr><td>${d.month}</td><td class="positive">${currency} ${d.income.toLocaleString()}</td><td class="negative">${currency} ${d.expense.toLocaleString()}</td></tr>`).join('')}
    </table>
  </div>

  ${projections.length > 0 ? `
  <div class="card">
    <div class="cardTitle">Projected (next 3 months)</div>
    <table>
      ${projections.map((p) => `<tr><td>${p.month}</td><td class="positive">${currency} ${p.projectedIncome.toLocaleString()}</td><td class="negative">${currency} ${p.projectedExpense.toLocaleString()}</td></tr>`).join('')}
    </table>
  </div>
  ` : ''}

  <div class="card">
    <div class="cardTitle">Account balances</div>
    <table>
      ${accounts.map((a) => `<tr><td>${a.name}</td><td>${a.currency} ${Number(a.balance).toLocaleString()}</td></tr>`).join('')}
      <tr><td><strong>Total</strong></td><td>${currency} ${accounts.reduce((s, a) => s + a.balance, 0).toLocaleString()}</td></tr>
    </table>
  </div>

  <div class="footer">Generated by AI Financial Manager</div>
</body>
</html>`;
      const { uri } = await Print.printToFileAsync({ html });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: t('reports_export_pdf') });
      } else {
        await Share.share({ message: uri, title: 'report.pdf' });
      }
    } catch (e) {
      Alert.alert(t('error'), e instanceof Error ? e.message : 'PDF export failed');
    } finally {
      setPdfExporting(false);
    }
  };

  const handleShareWithAdvisor = async () => {
    if (!user?.id) return;
    setShareLoading(true);
    try {
      const result = await getReportShareLink(user.id);
      if (result) {
        setShareLink(result.link);
        await Share.share({ message: result.link, title: t('reports_share_advisor') });
      } else {
        Alert.alert(t('error'), t('reports_share_error'));
      }
    } catch (e) {
      Alert.alert(t('error'), e instanceof Error ? e.message : 'Share failed');
    } finally {
      setShareLoading(false);
    }
  };

  const openCategoryDeepDive = async (cat: CategoryData) => {
    if (!user?.id) return;
    setDeepDiveCategory(cat);
    setDeepDiveLoading(true);
    try {
      const { start, end } = getDateRangeForPreset(dateRange);
      const tx = await loadCategoryTransactions(user.id, cat.id, start, end);
      setDeepDiveTx(tx);
    } catch {
      setDeepDiveTx([]);
    } finally {
      setDeepDiveLoading(false);
    }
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

  const tourRef = useRef<View>(null);
  useTourTarget('reports', tourRef as any);

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>{t('loading')}</Text>
      </View>
    );
  }

  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);

  return (
    <View ref={tourRef} style={styles.container}>
      <ScrollView style={[styles.scroll, { backgroundColor: colors.background }]} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: colors.text }]}>{t('reports_title')}</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('reports_subtitle')}</Text>

        {/* Date range filters */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{t('reports_date_range')}</Text>
          <View style={styles.chipRow}>
            {DATE_PRESETS.map((p) => (
              <Pressable
                key={p.key}
                style={[styles.chip, { backgroundColor: dateRange === p.key ? colors.tint : colors.background, borderColor: colors.border }]}
                onPress={() => setDateRange(p.key)}>
                <Text style={[styles.chipText, { color: dateRange === p.key ? '#fff' : colors.text }]}>{p.label}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            style={[styles.compareToggle, { borderColor: colors.border }]}
            onPress={() => setCompareWithPrevious(!compareWithPrevious)}>
            <Text style={[styles.compareToggleText, { color: colors.text }]}>
              {compareWithPrevious ? '✓ ' : ''}{t('reports_compare_previous')}
            </Text>
          </Pressable>
        </View>

        {/* Spending by category – pie chart + legend (tappable for deep-dive) */}
        {categoryData.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{t('reports_spending_by_category')}</Text>
            <View style={styles.chartWrap}>
              <PieChartView
                data={categoryData.map((c, i) => ({ value: c.spent, color: CHART_COLORS[i % CHART_COLORS.length] }))}
                size={160}
              />
              <View style={[styles.barList, { marginTop: 12 }]}>
                {categoryData.map((c, i) => (
                  <Pressable
                    key={c.id}
                    style={[styles.barRow, { borderBottomColor: colors.border }]}
                    onPress={() => openCategoryDeepDive(c)}>
                    <View style={[styles.barDot, { backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }]} />
                    <Text style={[styles.barLabel, { color: colors.text }]}>{c.name}</Text>
                    <Text style={[styles.barValue, { color: colors.text }]}>{currency} {c.spent.toLocaleString()}</Text>
                    <Text style={{ color: colors.tint, fontSize: 14 }}>›</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        )}

        {/* Income vs expense by month (+ comparison) */}
        {incomeVsExpense.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{t('reports_income_vs_expense')}</Text>
            {compareWithPrevious && prevIncomeVsExpense && prevIncomeVsExpense.length > 0 && (
              <Text style={[styles.compareLabel, { color: colors.textSecondary }]}>{t('reports_previous_period')}</Text>
            )}
            <View style={styles.chartWrap}>
              <View style={styles.barList}>
                {incomeVsExpense.map((d) => (
                  <View key={d.month} style={[styles.barRow, { borderBottomColor: colors.border }]}>
                    <Text style={[styles.barLabel, { color: colors.text }]}>{d.month}</Text>
                    <Text style={[styles.barValue, { color: colors.positive }]}>{currency} {d.income.toLocaleString()}</Text>
                    <Text style={[styles.barValue, { color: colors.negative }]}>{currency} {d.expense.toLocaleString()}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        )}

        {/* Projections (next 3 months) */}
        {projections.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{t('reports_projections')}</Text>
            <View style={styles.barList}>
              {projections.map((p) => (
                <View key={p.month} style={[styles.barRow, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.barLabel, { color: colors.text }]}>{p.month}</Text>
                  <Text style={[styles.barValue, { color: colors.positive }]}>~{currency} {p.projectedIncome.toLocaleString()}</Text>
                  <Text style={[styles.barValue, { color: colors.negative }]}>~{currency} {p.projectedExpense.toLocaleString()}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Account balances */}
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

        {/* Export + PDF + Share */}
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('reports_export')}</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Pressable style={[styles.actionBtn, { borderColor: colors.border }]} onPress={exportPdf} disabled={!!pdfExporting}>
            <Text style={[styles.actionLabel, { color: colors.text }]}>{t('reports_export_pdf')}</Text>
            {pdfExporting ? <ActivityIndicator size="small" color={colors.tint} /> : <Text style={{ color: colors.tint, fontSize: 18 }}>📄</Text>}
          </Pressable>
          <Pressable style={[styles.actionBtn, { borderColor: colors.border }]} onPress={exportTransactions} disabled={!!exporting}>
            <Text style={[styles.actionLabel, { color: colors.text }]}>{t('reports_export_transactions')}</Text>
            {exporting ? <ActivityIndicator size="small" color={colors.tint} /> : <Text style={{ color: colors.tint, fontSize: 18 }}>↗</Text>}
          </Pressable>
          <Pressable style={[styles.actionBtn, { borderColor: colors.border }]} onPress={exportBudgets} disabled={!!exporting}>
            <Text style={[styles.actionLabel, { color: colors.text }]}>{t('reports_export_budgets')}</Text>
            {exporting ? <ActivityIndicator size="small" color={colors.tint} /> : <Text style={{ color: colors.tint, fontSize: 18 }}>↗</Text>}
          </Pressable>
          <Pressable style={[styles.actionBtn, { borderColor: colors.border }]} onPress={exportAccounts} disabled={!!exporting}>
            <Text style={[styles.actionLabel, { color: colors.text }]}>{t('reports_export_accounts')}</Text>
            {exporting ? <ActivityIndicator size="small" color={colors.tint} /> : <Text style={{ color: colors.tint, fontSize: 18 }}>↗</Text>}
          </Pressable>
          <Pressable style={[styles.actionBtn, { borderBottomWidth: 0, borderColor: colors.border }]} onPress={handleShareWithAdvisor} disabled={shareLoading}>
            <Text style={[styles.actionLabel, { color: colors.text }]}>{t('reports_share_advisor')}</Text>
            {shareLoading ? <ActivityIndicator size="small" color={colors.tint} /> : <Text style={{ color: colors.tint, fontSize: 18 }}>🔗</Text>}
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

      {/* Category deep-dive modal */}
      <Modal visible={!!deepDiveCategory} animationType="slide" transparent>
        <Pressable style={styles.modalOverlay} onPress={() => setDeepDiveCategory(null)}>
          <Pressable style={[styles.deepDiveModal, { backgroundColor: colors.background }]} onPress={(e) => e.stopPropagation()}>
            <Text style={[styles.deepDiveTitle, { color: colors.text }]}>
              {deepDiveCategory?.name} {t('reports_deep_dive')}
            </Text>
            {deepDiveLoading ? (
              <ActivityIndicator color={colors.tint} style={{ marginVertical: 24 }} />
            ) : deepDiveTx.length === 0 ? (
              <Text style={[styles.deepDiveEmpty, { color: colors.textSecondary }]}>{t('reports_no_transactions')}</Text>
            ) : (
              <ScrollView style={styles.deepDiveList}>
                {deepDiveTx.map((tx, i) => (
                  <View key={i} style={[styles.deepDiveRow, { borderBottomColor: colors.border }]}>
                    <Text style={[styles.deepDiveDate, { color: colors.textSecondary }]}>{tx.date}</Text>
                    <Text style={[styles.deepDiveAmount, { color: colors.negative }]}>{currency} {tx.amount.toLocaleString()}</Text>
                    {tx.accountName ? <Text style={[styles.deepDiveAccount, { color: colors.textSecondary }]}>{tx.accountName}</Text> : null}
                    {tx.note ? <Text style={[styles.deepDiveNote, { color: colors.text }]} numberOfLines={2}>{tx.note}</Text> : null}
                  </View>
                ))}
              </ScrollView>
            )}
            <Pressable style={[styles.deepDiveClose, { backgroundColor: colors.tint }]} onPress={() => setDeepDiveCategory(null)}>
              <Text style={styles.deepDiveCloseText}>{t('close')}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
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
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: { padding: 24, paddingTop: 16 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { fontSize: 14 },
  title: { fontSize: 24, fontWeight: '800', marginBottom: 4 },
  subtitle: { fontSize: 14, marginBottom: 20 },
  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10, marginTop: 8 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 16 },
  cardTitle: { fontSize: 17, fontWeight: '700', marginBottom: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, borderWidth: 1 },
  chipText: { fontSize: 14, fontWeight: '600' },
  compareToggle: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1 },
  compareToggleText: { fontSize: 14 },
  compareLabel: { fontSize: 12, marginBottom: 8 },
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
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  deepDiveModal: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, maxHeight: '70%' },
  deepDiveTitle: { fontSize: 18, fontWeight: '700', marginBottom: 16 },
  deepDiveList: { maxHeight: 300 },
  deepDiveRow: { paddingVertical: 12, borderBottomWidth: 1 },
  deepDiveDate: { fontSize: 13 },
  deepDiveAmount: { fontSize: 15, fontWeight: '700' },
  deepDiveAccount: { fontSize: 12, marginTop: 2 },
  deepDiveNote: { fontSize: 13, marginTop: 2 },
  deepDiveEmpty: { fontSize: 14, marginVertical: 24 },
  deepDiveClose: { marginTop: 16, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  deepDiveCloseText: { color: '#fff', fontWeight: '700' },
});
