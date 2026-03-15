import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, Alert, View, Text, Modal, SafeAreaView,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTourTarget } from '@/contexts/TourContext';
import { supabase } from '@/lib/supabase';
import { getBudgetInsights, type BudgetInsight } from '@/lib/ai';
import { checkBudgetLimit } from '@/lib/subscription';
import UpgradeModal from '@/components/UpgradeModal';
import type { Budget as BudgetType, BudgetCategory, BankAccount } from '@/types/database';

export default function BudgetScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile } = useAuth();
  const [budgets, setBudgets] = useState<BudgetType[]>([]);
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [selectedBudgetId, setSelectedBudgetId] = useState<string | null>(null);
  const [insight, setInsight] = useState<BudgetInsight | null>(null);
  const [loadingInsight, setLoadingInsight] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryAmount, setNewCategoryAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [showAccountPicker, setShowAccountPicker] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [prevMonthSavings, setPrevMonthSavings] = useState<{ planned: number; spent: number; name: string } | null>(null);

  const { t } = useLanguage();
  const income = profile?.monthly_income ?? 0;
  const currency = profile?.currency ?? 'USD';

  const loadBudgets = useCallback(async () => {
    if (!user?.id) return;
    const { data } = await supabase
      .from('budgets').select('*').eq('user_id', user.id)
      .order('created_at', { ascending: false });
    const list = (data ?? []) as BudgetType[];
    setBudgets(list);
    setSelectedBudgetId((prev) => prev ?? list[0]?.id ?? null);
    setLoading(false);
  }, [user?.id]);

  const loadAccounts = useCallback(async () => {
    if (!user?.id) return;
    const { data } = await (supabase as any).from('bank_accounts').select('*').eq('user_id', user.id).order('created_at', { ascending: true });
    setAccounts((data ?? []) as BankAccount[]);
  }, [user?.id]);

  const loadCategories = useCallback(async () => {
    if (!selectedBudgetId) { setCategories([]); return; }
    const { data } = await supabase.from('budget_categories').select('*')
      .eq('budget_id', selectedBudgetId).order('planned_amount', { ascending: false });
    setCategories(data ?? []);
  }, [selectedBudgetId]);

  /** Load previous month's budget to show savings (planned - spent) */
  const loadPreviousMonthSavings = useCallback(async () => {
    if (!selectedBudgetId || !user?.id) { setPrevMonthSavings(null); return; }
    const sel = budgets.find((b) => b.id === selectedBudgetId);
    if (!sel?.start_date) { setPrevMonthSavings(null); return; }
    const { data: prevBudgets } = await (supabase as any)
      .from('budgets')
      .select('id, name')
      .eq('user_id', user.id)
      .lt('end_date', sel.start_date)
      .order('end_date', { ascending: false })
      .limit(1);
    const prev = (prevBudgets ?? [])[0] as { id: string; name: string } | undefined;
    if (!prev) { setPrevMonthSavings(null); return; }
    const { data: prevCats } = await supabase.from('budget_categories').select('planned_amount, spent_amount').eq('budget_id', prev.id);
    const planned = (prevCats ?? []).reduce((s: number, c: { planned_amount: number }) => s + c.planned_amount, 0);
    const spent = (prevCats ?? []).reduce((s: number, c: { spent_amount: number }) => s + c.spent_amount, 0);
    setPrevMonthSavings({ planned, spent, name: prev.name });
  }, [selectedBudgetId, user?.id, budgets]);

  useFocusEffect(useCallback(() => { loadBudgets(); loadAccounts(); }, [loadBudgets, loadAccounts]));
  useEffect(() => { loadCategories(); }, [loadCategories]);
  useEffect(() => { loadPreviousMonthSavings(); }, [loadPreviousMonthSavings]);

  const linkBudgetToAccount = async (accountId: string | null) => {
    if (!selectedBudgetId || !user?.id) return;
    const { error } = await (supabase.from('budgets') as any)
      .update({ bank_account_id: accountId }).eq('id', selectedBudgetId).eq('user_id', user.id);
    if (error) Alert.alert(t('error'), error.message);
    else { loadBudgets(); setShowAccountPicker(false); }
  };

  const requestInsight = async () => {
    const cats = categories.map((c) => ({ name: c.name, planned: c.planned_amount, spent: c.spent_amount }));
    if (!cats.length) {
      setInsight({ summary: 'Add categories to get AI-powered insights.', suggestions: [] });
      return;
    }
    setLoadingInsight(true);
    try {
      setInsight(await getBudgetInsights(income, cats, currency));
    } catch {
      setInsight({ summary: 'Unable to load insights. Try again.', suggestions: [] });
    } finally { setLoadingInsight(false); }
  };

  const addCategory = async () => {
    if (!selectedBudgetId || !newCategoryName.trim() || !newCategoryAmount.trim()) return;
    const amount = parseFloat(newCategoryAmount);
    if (isNaN(amount) || amount <= 0) return;
    const { error } = await (supabase.from('budget_categories') as any).insert({
      budget_id: selectedBudgetId, name: newCategoryName.trim(),
      planned_amount: amount, spent_amount: 0,
    });
    if (error) Alert.alert('Error', error.message);
    else {
      setNewCategoryName(''); setNewCategoryAmount('');
      setShowAddCategory(false); loadCategories();
    }
  };

  const createBudget = async () => {
    if (!user?.id) return;
    const limit = await checkBudgetLimit(user.id);
    if (!limit.allowed) {
      setShowUpgrade(true);
      return;
    }
    const start = new Date();
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    const { error } = await (supabase.from('budgets') as any).insert({
      user_id: user.id,
      name: `${start.toLocaleString('default', { month: 'long', year: 'numeric' })} Budget`,
      period: 'monthly', total_amount: income || 0,
      start_date: start.toISOString().slice(0, 10),
      end_date: end.toISOString().slice(0, 10),
    });
    if (error) Alert.alert('Error', error.message);
    else loadBudgets();
  };

  const selectedBudget = budgets.find((b) => b.id === selectedBudgetId);
  const totalPlanned = categories.reduce((s, c) => s + c.planned_amount, 0);
  const totalSpent = categories.reduce((s, c) => s + c.spent_amount, 0);
  const remaining = totalPlanned - totalSpent;
  const spentPercent = totalPlanned > 0 ? Math.min(totalSpent / totalPlanned, 1) : 0;

  const tourRef = useRef<View>(null);
  useTourTarget('budget', tourRef as any);

  if (loading) return (
    <View style={[styles.centered, { backgroundColor: colors.background }]}>
      <ActivityIndicator size="large" color={colors.tint} />
    </View>
  );

  return (
    <View ref={tourRef} style={styles.container}>
    <ScrollView style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

      {/* ── Header ── */}
      <View style={styles.pageHeader}>
        <Text style={[styles.pageTitle, { color: colors.text }]}>{t('budget_title')}</Text>
        <Pressable style={[styles.newBtn, { backgroundColor: colors.tint }]} onPress={createBudget}>
          <Text style={styles.newBtnText}>+ {t('add')}</Text>
        </Pressable>
      </View>

      {!budgets.length ? (
        <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={styles.emptyEmoji}>📊</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('budget_empty_title')}</Text>
          <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
            {t('budget_empty_sub')}
          </Text>
          <Pressable style={[styles.primaryBtn, { backgroundColor: colors.tint }]} onPress={createBudget}>
            <Text style={styles.primaryBtnText}>{t('budget_add')}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {/* Budget selector */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.budgetChipRow}>
            {budgets.map((b) => {
              const sel = b.id === selectedBudgetId;
              return (
                <Pressable key={b.id}
                  style={[styles.budgetChip, {
                    backgroundColor: sel ? colors.tint : colors.card,
                    borderColor: sel ? colors.tint : colors.border,
                  }]}
                  onPress={() => setSelectedBudgetId(b.id)}>
                  <Text style={[styles.budgetChipText, { color: sel ? '#fff' : colors.text }]} numberOfLines={1} ellipsizeMode="tail">
                    {b.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {selectedBudget && (
            <>
              {/* Summary ring card */}
              <View style={[styles.summaryCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.summaryTop}>
                  <View style={styles.summaryLeft}>
                    <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>{t('budget_total')}</Text>
                    <Text style={[styles.summaryTotal, { color: colors.text }]} numberOfLines={1} ellipsizeMode="tail">
                      {currency} {Number(selectedBudget.total_amount).toLocaleString()}
                    </Text>
                  </View>
                  <View style={styles.summaryRight}>
                    <View style={styles.summaryStatItem}>
                      <Text style={[styles.summaryStatVal, { color: colors.negative }]} numberOfLines={1} ellipsizeMode="tail">
                        {currency} {totalSpent.toLocaleString()}
                      </Text>
                      <Text style={[styles.summaryStatLabel, { color: colors.textSecondary }]}>{t('budget_spent')}</Text>
                    </View>
                    <View style={styles.summaryStatItem}>
                      <Text style={[styles.summaryStatVal, { color: colors.positive }]} numberOfLines={1} ellipsizeMode="tail">
                        {currency} {remaining.toLocaleString()}
                      </Text>
                      <Text style={[styles.summaryStatLabel, { color: colors.textSecondary }]}>{t('budget_remaining')}</Text>
                    </View>
                  </View>
                </View>
                {/* Overall progress bar */}
                <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
                  <View style={[styles.progressFill, {
                    width: `${spentPercent * 100}%` as any,
                    backgroundColor: spentPercent > 0.9 ? colors.negative : spentPercent > 0.7 ? colors.warning : colors.tint,
                  }]} />
                </View>
                <Text style={[styles.progressLabel, { color: colors.textSecondary }]}>
                  {(spentPercent * 100).toFixed(0)}% of budget used
                </Text>
                {prevMonthSavings && (
                  <View style={[styles.prevMonthRow, { borderTopColor: colors.border }]}>
                    <Text style={[styles.prevMonthLabel, { color: colors.textSecondary }]}>Last month</Text>
                    {prevMonthSavings.planned - prevMonthSavings.spent >= 0 ? (
                      <Text style={[styles.prevMonthVal, { color: colors.positive }]}>
                        You saved {currency} {(prevMonthSavings.planned - prevMonthSavings.spent).toLocaleString()}
                      </Text>
                    ) : (
                      <Text style={[styles.prevMonthVal, { color: colors.negative }]}>
                        You overspent by {currency} {Math.abs(prevMonthSavings.planned - prevMonthSavings.spent).toLocaleString()}
                      </Text>
                    )}
                  </View>
                )}
                <Pressable
                  style={[styles.linkedAccountRow, { borderTopColor: colors.border }]}
                  onPress={() => setShowAccountPicker(true)}>
                  <Text style={[styles.linkedAccountLabel, { color: colors.textSecondary }]}>{t('budget_linked_account')}</Text>
                  <Text style={[styles.linkedAccountValue, { color: colors.tint }]} numberOfLines={1} ellipsizeMode="tail">
                    {selectedBudget.bank_account_id
                      ? (accounts.find((a) => a.id === selectedBudget.bank_account_id)?.name ?? t('budget_no_account'))
                      : t('budget_no_account')}
                  </Text>
                  <Text style={[styles.linkedAccountChevron, { color: colors.textSecondary }]}>›</Text>
                </Pressable>
              </View>

              {/* Account picker modal */}
              <Modal visible={showAccountPicker} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowAccountPicker(false)}>
                <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background }]}>
                  <View style={[styles.pickerHeader, { borderBottomColor: colors.border }]}>
                    <Text style={[styles.pickerTitle, { color: colors.text }]}>{t('budget_link_account')}</Text>
                    <Pressable onPress={() => setShowAccountPicker(false)}>
                      <Text style={[styles.pickerDone, { color: colors.tint }]}>{t('done')}</Text>
                    </Pressable>
                  </View>
                  <Pressable
                    style={[styles.pickerRow, { borderBottomColor: colors.border }, !selectedBudget?.bank_account_id && { backgroundColor: colors.tint + '12' }]}
                    onPress={() => linkBudgetToAccount(null)}>
                    <Text style={[styles.pickerRowText, { color: colors.text }]}>{t('budget_no_account')}</Text>
                    {!selectedBudget?.bank_account_id && <Text style={[styles.pickerCheck, { color: colors.tint }]}>✓</Text>}
                  </Pressable>
                  {accounts.map((acc) => {
                    const sel = selectedBudget?.bank_account_id === acc.id;
                    return (
                      <Pressable
                        key={acc.id}
                        style={[styles.pickerRow, { borderBottomColor: colors.border }, sel && { backgroundColor: colors.tint + '12' }]}
                        onPress={() => linkBudgetToAccount(acc.id)}>
                        <Text style={[styles.pickerRowText, { color: colors.text }]}>{acc.name}</Text>
                        <Text style={[styles.pickerRowSub, { color: colors.textSecondary }]}>{acc.currency} {Number(acc.balance).toLocaleString()}</Text>
                        {sel && <Text style={[styles.pickerCheck, { color: colors.tint }]}>✓</Text>}
                      </Pressable>
                    );
                  })}
                </SafeAreaView>
              </Modal>

              {/* Categories */}
              <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('budget_categories')}</Text>
                  <Pressable onPress={() => setShowAddCategory((v) => !v)}>
                    <Text style={[styles.sectionAction, { color: colors.tint }]}>
                      {showAddCategory ? t('cancel') : `+ ${t('add')}`}
                    </Text>
                  </Pressable>
                </View>

                {showAddCategory && (
                  <View style={[styles.addCatForm, { backgroundColor: colors.background, borderRadius: 12, padding: 14, marginBottom: 16 }]}>
                    <TextInput
                      style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                      placeholder={t('budget_cat_name')}
                      placeholderTextColor={colors.textSecondary}
                      value={newCategoryName} onChangeText={setNewCategoryName}
                    />
                    <TextInput
                      style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                      placeholder={`${t('budget_cat_amount')} (${currency})`}
                      placeholderTextColor={colors.textSecondary}
                      value={newCategoryAmount} onChangeText={setNewCategoryAmount}
                      keyboardType="decimal-pad"
                    />
                    <Pressable style={[styles.primaryBtn, { backgroundColor: colors.tint }]} onPress={addCategory}>
                      <Text style={styles.primaryBtnText}>{t('budget_add_cat')}</Text>
                    </Pressable>
                  </View>
                )}

                {categories.length === 0 ? (
                  <Text style={[styles.emptyCats, { color: colors.textSecondary }]}>
                    No categories yet. Tap "+ Add" to create one.
                  </Text>
                ) : (
                  categories.map((c) => {
                    const pct = c.planned_amount > 0 ? Math.min(c.spent_amount / c.planned_amount, 1) : 0;
                    const barColor = pct > 0.9 ? colors.negative : pct > 0.7 ? colors.warning : colors.tint;
                    return (
                      <View key={c.id} style={[styles.catRow, { borderBottomColor: colors.border }]}>
                        <View style={styles.catTop}>
                          <View style={styles.catNameWrap}>
                            <Text style={[styles.catName, { color: colors.text }]} numberOfLines={2} ellipsizeMode="tail">
                              {c.name}
                            </Text>
                          </View>
                          <Text style={[styles.catAmounts, { color: colors.textSecondary }]} numberOfLines={1} ellipsizeMode="tail">
                            <Text style={{ color: colors.text, fontWeight: '600' }}>
                              {currency} {Number(c.spent_amount).toLocaleString()}
                            </Text>
                            {' / '}{currency} {Number(c.planned_amount).toLocaleString()}
                          </Text>
                        </View>
                        <View style={[styles.progressTrack, { backgroundColor: colors.border, marginTop: 8 }]}>
                          <View style={[styles.progressFill, {
                            width: `${pct * 100}%` as any,
                            backgroundColor: barColor,
                          }]} />
                        </View>
                        <Text style={[styles.catPct, { color: colors.textSecondary }]}>
                          {(pct * 100).toFixed(0)}%
                        </Text>
                      </View>
                    );
                  })
                )}
              </View>

              {/* AI Insights */}
              <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>✨ {t('budget_insight')}</Text>
                </View>
                {loadingInsight ? (
                  <ActivityIndicator color={colors.tint} style={{ marginVertical: 16 }} />
                ) : insight ? (
                  <View>
                    <Text style={[styles.insightSummary, { color: colors.text }]}>{insight.summary}</Text>
                    {insight.riskNote && (
                      <View style={[styles.riskBadge, { backgroundColor: colors.negativeMuted }]}>
                        <Text style={[styles.riskBadgeText, { color: colors.negative }]}>⚠ {insight.riskNote}</Text>
                      </View>
                    )}
                    {insight.suggestions.map((s, i) => (
                      <View key={i} style={[styles.suggestionRow, { borderLeftColor: colors.tint }]}>
                        <Text style={[styles.suggestionText, { color: colors.textSecondary }]}>{s}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                <Pressable style={[styles.primaryBtn, { backgroundColor: colors.tint, marginTop: 12 }]} onPress={requestInsight}>
                  <Text style={styles.primaryBtnText}>{insight ? '↻ Refresh insights' : 'Get AI insights'}</Text>
                </Pressable>
              </View>
            </>
          )}
        </>
      )}
    </ScrollView>
    <UpgradeModal visible={showUpgrade} onClose={() => setShowUpgrade(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: { paddingBottom: 48 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  pageHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16,
  },
  pageTitle: { fontSize: 28, fontWeight: '800' },
  newBtn: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20 },
  newBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },

  emptyCard: {
    margin: 20, borderRadius: 24, borderWidth: 1,
    padding: 32, alignItems: 'center', gap: 8,
  },
  emptyEmoji: { fontSize: 40, marginBottom: 8 },
  emptyTitle: { fontSize: 20, fontWeight: '700' },
  emptySubtitle: { fontSize: 14, textAlign: 'center', lineHeight: 22 },

  budgetChipRow: { paddingHorizontal: 20, paddingBottom: 16, gap: 10 },
  budgetChip: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1.5, maxWidth: 220 },
  budgetChipText: { fontSize: 14, fontWeight: '600' },

  summaryCard: {
    marginHorizontal: 20, borderRadius: 20, borderWidth: 1, padding: 20, marginBottom: 16,
    overflow: 'hidden',
  },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, gap: 12 },
  summaryLeft: { flex: 1, minWidth: 0 },
  summaryLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  summaryTotal: { fontSize: 22, fontWeight: '800', maxWidth: '100%' },
  summaryRight: { flexDirection: 'row', gap: 12, flexShrink: 1, minWidth: 0, justifyContent: 'flex-end' },
  summaryStatItem: { alignItems: 'flex-end', minWidth: 0, maxWidth: '50%' },
  summaryStatVal: { fontSize: 14, fontWeight: '700' },
  summaryStatLabel: { fontSize: 11, marginTop: 2 },

  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4 },
  progressLabel: { fontSize: 12, marginTop: 6, textAlign: 'right' },

  linkedAccountRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: 16, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth,
    minWidth: 0,
  },
  linkedAccountLabel: { fontSize: 13, fontWeight: '600', flexShrink: 0 },
  linkedAccountValue: { fontSize: 15, fontWeight: '700', flex: 1, textAlign: 'right', marginHorizontal: 8, minWidth: 0 },
  linkedAccountChevron: { fontSize: 20, fontWeight: '300', flexShrink: 0 },

  prevMonthRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: 16, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth,
    minWidth: 0,
  },
  prevMonthLabel: { fontSize: 13, fontWeight: '600', flexShrink: 0 },
  prevMonthVal: { fontSize: 14, fontWeight: '700', flex: 1, textAlign: 'right', marginLeft: 8 },

  pickerContainer: { flex: 1 },
  pickerHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1,
  },
  pickerTitle: { fontSize: 18, fontWeight: '700' },
  pickerDone: { fontSize: 16, fontWeight: '600' },
  pickerRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pickerRowText: { fontSize: 16, fontWeight: '600', flex: 1 },
  pickerRowSub: { fontSize: 13, marginLeft: 8 },
  pickerCheck: { fontSize: 18, fontWeight: '700' },

  section: { marginHorizontal: 20, borderRadius: 20, borderWidth: 1, padding: 20, marginBottom: 16, overflow: 'hidden' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  sectionTitle: { fontSize: 17, fontWeight: '700', flex: 1, minWidth: 0 },
  sectionAction: { fontSize: 15, fontWeight: '600', flexShrink: 0 },

  addCatForm: { gap: 10 },
  input: {
    borderWidth: 1, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15,
  },
  primaryBtn: { borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },

  emptyCats: { fontSize: 14, textAlign: 'center', paddingVertical: 16 },

  catRow: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, minWidth: 0 },
  catTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, minWidth: 0 },
  catNameWrap: { flex: 1, minWidth: 0 },
  catName: { fontSize: 15, fontWeight: '600' },
  catAmounts: { fontSize: 12, flexShrink: 0, maxWidth: '48%' },
  catPct: { fontSize: 11, marginTop: 4, textAlign: 'right' },

  insightSummary: { fontSize: 14, lineHeight: 22, marginBottom: 12 },
  riskBadge: { borderRadius: 10, padding: 10, marginBottom: 12 },
  riskBadgeText: { fontSize: 13, fontWeight: '600' },
  suggestionRow: { borderLeftWidth: 3, paddingLeft: 12, marginBottom: 10 },
  suggestionText: { fontSize: 13, lineHeight: 20 },
});
