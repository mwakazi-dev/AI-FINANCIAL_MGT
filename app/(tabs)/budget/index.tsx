import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, Alert, View, Text, Modal, SafeAreaView, Share,
  KeyboardAvoidingView, Keyboard, Platform,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTourTarget } from '@/contexts/TourContext';
import { supabase, ensureSession } from '@/lib/supabase';
import { getBudgetInsights, type BudgetInsight } from '@/lib/ai';
import { checkBudgetLimit } from '@/lib/subscription';
import { BUDGET_TEMPLATES, applyTemplate } from '@/lib/budgetTemplates';
import { getPreviousBudgetRollover, getSmartCategorySuggestions, type SuggestedCategory } from '@/lib/smartCategories';
import { listBills, createBill, deleteBill, markBillAsPaid, revertBillPaid, formatBillDueDate, type Bill, type BillRecurrence } from '@/lib/bills';
import {
  checkRecognitionAvailable,
  useSpeechRecognitionEvent,
  requestSpeechPermissions,
  startSpeechRecognition,
  stopSpeechRecognition,
} from '@/lib/speechRecognition';
import { parseVoiceBudgetInput } from '@/lib/voiceBudgetParser';
import { getShareLink } from '@/lib/budgetShare';
import UpgradeModal from '@/components/UpgradeModal';
import type { Budget as BudgetType, BudgetCategory, BankAccount } from '@/types/database';

export default function BudgetScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile, session } = useAuth();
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
  const [showEditBudget, setShowEditBudget] = useState(false);
  const [editBudgetName, setEditBudgetName] = useState('');
  const [editBudgetAmount, setEditBudgetAmount] = useState('');
  const [editBudgetPeriod, setEditBudgetPeriod] = useState<'monthly' | 'weekly'>('monthly');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatAmount, setEditCatAmount] = useState('');
  const [prevMonthSavings, setPrevMonthSavings] = useState<{ planned: number; spent: number; name: string } | null>(null);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [creatingFromTemplate, setCreatingFromTemplate] = useState(false);
  const [suggestedCategories, setSuggestedCategories] = useState<SuggestedCategory[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [showAddBill, setShowAddBill] = useState(false);
  const [showBillsCalendar, setShowBillsCalendar] = useState(false);
  const [calendarSelectedDate, setCalendarSelectedDate] = useState<string | null>(null);
  const [markingDueSoon, setMarkingDueSoon] = useState(false);
  const [billFormName, setBillFormName] = useState('');
  const [billFormAmount, setBillFormAmount] = useState('');
  const [billFormDueDate, setBillFormDueDate] = useState('');
  const [billFormRecurrence, setBillFormRecurrence] = useState<BillRecurrence>('monthly');
  const [voiceRecognizing, setVoiceRecognizing] = useState(false);
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const voiceSessionRef = useRef(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [addingBill, setAddingBill] = useState(false);

  const { t } = useLanguage();

  useEffect(() => {
    checkRecognitionAvailable().then(setVoiceAvailable);
  }, []);

  useSpeechRecognitionEvent('start', () => setVoiceRecognizing(true));
  useSpeechRecognitionEvent('end', () => {
    setVoiceRecognizing(false);
    voiceSessionRef.current = false;
  });
  useSpeechRecognitionEvent('result', (event) => {
    if (!voiceSessionRef.current || !event.isFinal) return;
    const transcript = (event.results as { transcript?: string }[])?.[0]?.transcript ?? '';
    const parsed = parseVoiceBudgetInput(transcript);
    if (parsed) {
      setNewCategoryName(parsed.category);
      setNewCategoryAmount(String(parsed.amount));
    }
  });

  const income = profile?.monthly_income ?? 0;
  const currency = profile?.currency ?? 'USD';

  const loadBudgets = useCallback(async () => {
    if (!user?.id) return;
    const { data } = await supabase
      .from('budgets').select('*')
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

  const loadBills = useCallback(async () => {
    if (!user?.id) return;
    const all = await listBills(user.id);
    const sel = budgets.find((b) => b.id === selectedBudgetId);
    if (sel?.start_date) {
      const start = sel.start_date;
      let end = sel.end_date ?? '';
      if (!end) {
        const [y, m] = start.split('-').map(Number);
        const lastDay = new Date(y, m, 0).getDate();
        end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      }
      setBills(all.filter((b) => b.due_date >= start && b.due_date <= end));
    } else {
      setBills(all);
    }
  }, [user?.id, budgets, selectedBudgetId]);

  const startVoiceInput = useCallback(async () => {
    if (!voiceAvailable) {
      Alert.alert(t('error'), t('voice_not_available') ?? 'Voice input is not available on this device.');
      return;
    }
    const result = await requestSpeechPermissions();
    if (!result.granted) {
      Alert.alert(t('error'), t('voice_permission_denied') ?? 'Microphone permission is required for voice input.');
      return;
    }
    voiceSessionRef.current = true;
    try {
      await startSpeechRecognition({ lang: 'en-US', interimResults: false, continuous: false });
    } catch (e) {
      voiceSessionRef.current = false;
      Alert.alert(t('error'), (e as Error).message);
    }
  }, [voiceAvailable, t]);

  const stopVoiceInput = useCallback(() => {
    stopSpeechRecognition();
  }, []);

  useFocusEffect(useCallback(() => {
    loadBudgets();
    loadAccounts();
    loadBills();
  }, [loadBudgets, loadAccounts, loadBills]));
  useEffect(() => { loadCategories(); }, [loadCategories]);
  useEffect(() => { loadBills(); }, [loadBills]);
  useEffect(() => { loadPreviousMonthSavings(); }, [loadPreviousMonthSavings]);

  useEffect(() => {
    if (!showAddCategory || !user?.id) { setSuggestedCategories([]); return; }
    const total = selectedBudget?.total_amount ?? income ?? 0;
    getSmartCategorySuggestions(user.id, total, 8).then(setSuggestedCategories);
  }, [showAddCategory, user?.id, selectedBudget?.total_amount, income]);

  const linkBudgetToAccount = async (accountId: string | null) => {
    if (!selectedBudgetId || !user?.id) return;
    const { error } = await (supabase.from('budgets') as any)
      .update({ bank_account_id: accountId }).eq('id', selectedBudgetId).eq('user_id', user.id);
    if (error) Alert.alert(t('error'), error.message);
    else { loadBudgets(); setShowAccountPicker(false); }
  };

  const deleteBudget = () => {
    if (!selectedBudget || !user?.id || selectedBudget.user_id !== user.id) return;
    Alert.alert(
      t('budget_delete_title') ?? 'Delete budget',
      (t('budget_delete_confirm') ?? 'Delete "{name}"? Categories and spending data will be removed.').replace('{name}', selectedBudget.name),
      [
        { text: t('cancel'), style: 'cancel' },
        { text: t('delete'), style: 'destructive', onPress: async () => {
          await (supabase as any).from('budget_categories').delete().eq('budget_id', selectedBudget.id);
          const { error } = await (supabase as any).from('budgets').delete().eq('id', selectedBudget.id);
          if (error) Alert.alert(t('error'), error.message);
          else {
            setShowEditBudget(false);
            setSelectedBudgetId((prev) => {
              const remaining = budgets.filter((b) => b.id !== selectedBudget.id);
              return prev === selectedBudget.id ? (remaining[0]?.id ?? null) : prev;
            });
            loadBudgets();
            loadBills();
          }
        }},
      ]
    );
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

  const openEditBudget = (budget?: BudgetType) => {
    const toEdit = budget ?? selectedBudget;
    if (!toEdit) return;
    if (budget) setSelectedBudgetId(budget.id);
    setEditBudgetName(toEdit.name ?? '');
    setEditBudgetAmount(String(toEdit.total_amount ?? 0));
    setEditBudgetPeriod(toEdit.period ?? 'monthly');
    setShowEditBudget(true);
  };

  const updateBudget = async () => {
    if (!selectedBudgetId || !user?.id) return;
    const amount = parseFloat(editBudgetAmount);
    if (!editBudgetName.trim()) return;
    if (isNaN(amount) || amount < 0) return;
    const { error } = await (supabase.from('budgets') as any)
      .update({ name: editBudgetName.trim(), total_amount: amount, period: editBudgetPeriod, updated_at: new Date().toISOString() })
      .eq('id', selectedBudgetId).eq('user_id', user.id);
    if (error) Alert.alert(t('error'), error.message);
    else { setShowEditBudget(false); loadBudgets(); }
  };

  const openEditCategory = (cat: BudgetCategory) => {
    setEditingCategoryId(cat.id);
    setEditCatName(cat.name);
    setEditCatAmount(String(cat.planned_amount));
  };

  const updateCategory = async () => {
    if (!editingCategoryId) return;
    const amount = parseFloat(editCatAmount);
    if (!editCatName.trim()) return;
    if (isNaN(amount) || amount < 0) return;
    const { error } = await (supabase.from('budget_categories') as any)
      .update({ name: editCatName.trim(), planned_amount: amount, updated_at: new Date().toISOString() })
      .eq('id', editingCategoryId);
    if (error) Alert.alert(t('error'), error.message);
    else { setEditingCategoryId(null); loadCategories(); }
  };

  const deleteCategory = (cat: BudgetCategory) => {
    Alert.alert(
      t('budget_cat_delete_title') ?? 'Delete category',
      t('budget_cat_delete_message') ?? `Delete "${cat.name}"? Spent amount (${currency} ${Number(cat.spent_amount).toLocaleString()}) will be removed from tracking.`,
      [
        { text: t('cancel') ?? 'Cancel', style: 'cancel' },
        { text: t('delete') ?? 'Delete', style: 'destructive', onPress: async () => {
          const { error } = await (supabase.from('budget_categories') as any).delete().eq('id', cat.id);
          if (error) Alert.alert(t('error'), error.message);
          else { setEditingCategoryId(null); loadCategories(); loadBudgets(); }
        }},
      ]
    );
  };

  const createBudget = async () => {
    if (!user?.id) return;
    await ensureSession(session);
    const limit = await checkBudgetLimit(user.id);
    if (!limit.allowed) {
      setShowUpgrade(true);
      return;
    }
    const start = new Date();
    const startStr = start.toISOString().slice(0, 10);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    const endStr = end.toISOString().slice(0, 10);

    // Free tier: one budget per month. Premium: allow multiple per month.
    if (limit.tier === 'free') {
      const alreadyExists = budgets.some(
        (b) => b.start_date === startStr || (b.start_date && b.end_date && b.start_date <= startStr && b.end_date >= startStr)
      );
      if (alreadyExists) {
        Alert.alert(
          t('budget_duplicate_title') ?? 'Budget exists',
          t('budget_duplicate_message') ?? 'You already have a budget for this month. Use the tabs above to switch between budgets, or add categories to the current one.',
          [{ text: 'OK' }]
        );
        return;
      }
    }

    const monthYear = start.toLocaleString('default', { month: 'long', year: 'numeric' });
    const sameMonthCount = budgets.filter(
      (b) => b.start_date === startStr || (b.start_date && b.end_date && b.start_date <= startStr && b.end_date >= startStr)
    ).length;
    const budgetName = sameMonthCount > 0 ? `${monthYear} Budget (${sameMonthCount + 1})` : `${monthYear} Budget`;

    const { data, error } = await supabase.rpc('create_budget', {
      p_name: budgetName,
      p_period: 'monthly',
      p_total_amount: income || 0,
      p_start_date: startStr,
      p_end_date: endStr,
      p_categories: [],
    });
    const res = data as { ok?: boolean; error?: string } | null;
    if (error || !res?.ok) Alert.alert('Error', res?.error ?? error?.message ?? 'Failed to create budget');
    else loadBudgets();
  };

  const openTemplatePicker = async () => {
    if (!user?.id) return;
    const limit = await checkBudgetLimit(user.id);
    if (!limit.allowed) {
      setShowUpgrade(true);
      return;
    }
    // Only block duplicate same-month budget for free tier; premium can have multiple
    if (limit.tier === 'free') {
      const start = new Date();
      const startStr = start.toISOString().slice(0, 10);
      const alreadyExists = budgets.some(
        (b) => b.start_date === startStr || (b.start_date && b.end_date && b.start_date <= startStr && b.end_date >= startStr)
      );
      if (alreadyExists) {
        Alert.alert(
          t('budget_duplicate_title') ?? 'Budget exists',
          t('budget_duplicate_message') ?? 'You already have a budget for this month.',
          [{ text: 'OK' }]
        );
        return;
      }
    }
    setShowTemplatePicker(true);
  };

  const createBudgetFromTemplate = async (templateId: string, includeRollover: boolean) => {
    if (!user?.id) return;
    await ensureSession(session);
    const template = BUDGET_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return;
    setCreatingFromTemplate(true);
    setShowTemplatePicker(false);
    const start = new Date();
    const startStr = start.toISOString().slice(0, 10);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    const endStr = end.toISOString().slice(0, 10);
    const totalAmount = income || 0;
    let cats = applyTemplate(template, totalAmount);
    if (includeRollover && totalAmount > 0) {
      const rollover = await getPreviousBudgetRollover(user.id, startStr);
      for (const r of rollover) {
        const idx = cats.findIndex((c) => c.name.toLowerCase().includes(r.name.toLowerCase()) || r.name.toLowerCase().includes(c.name.toLowerCase()));
        if (idx >= 0) cats[idx].planned_amount += r.unspent;
        else cats.push({ name: r.name, planned_amount: r.unspent });
      }
    }
    const monthYear = start.toLocaleString('default', { month: 'long', year: 'numeric' });
    const budgetName = includeRollover
      ? `${monthYear} - ${template.name} (Rollover)`
      : `${monthYear} - ${template.name}`;
    const { data: rpcData, error: rpcError } = await supabase.rpc('create_budget', {
      p_name: budgetName,
      p_period: 'monthly',
      p_total_amount: totalAmount,
      p_start_date: startStr,
      p_end_date: endStr,
      p_categories: cats.map((c) => ({ name: c.name, planned_amount: c.planned_amount, icon: c.icon ?? null })),
    });
    const res = rpcData as { ok?: boolean; id?: string; error?: string } | null;
    if (rpcError || !res?.ok) {
      Alert.alert('Error', res?.error ?? rpcError?.message ?? 'Failed to create budget');
      setCreatingFromTemplate(false);
      return;
    }
    setCreatingFromTemplate(false);
    loadBudgets();
  };

  const selectedBudget = budgets.find((b) => b.id === selectedBudgetId);
  const isOwner = !!(selectedBudget && user?.id && selectedBudget.user_id === user.id);
  const totalPlanned = categories.reduce((s, c) => s + c.planned_amount, 0);
  const totalSpent = categories.reduce((s, c) => s + c.spent_amount, 0);
  const remaining = totalPlanned - totalSpent;
  const spentPercent = totalPlanned > 0 ? Math.min(totalSpent / totalPlanned, 1) : 0;
  const unpaidBills = bills.filter((b) => b.last_paid_budget_id !== selectedBudget?.id);
  const billsDueTotal = unpaidBills.reduce((s, b) => s + Number(b.amount), 0);
  const availableAfterBills = Math.max(0, remaining - billsDueTotal);
  const todayIso = new Date().toISOString().slice(0, 10);
  const soonDays = 3;
  const soonDueBills = unpaidBills.filter((b) => {
    const d = new Date(b.due_date);
    d.setHours(0, 0, 0, 0);
    const t = new Date(todayIso);
    t.setHours(0, 0, 0, 0);
    const diff = Math.ceil((d.getTime() - t.getTime()) / (24 * 60 * 60 * 1000));
    return diff >= 0 && diff <= soonDays;
  });

  const linkedAccountName = selectedBudget?.bank_account_id
    ? accounts.find((a) => a.id === selectedBudget.bank_account_id)?.name ?? null
    : null;

  const recentActivityBills = bills
    .slice()
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .slice(0, 4);

  const monthCursor = selectedBudget?.start_date ? new Date(selectedBudget.start_date) : new Date();
  const monthYear = monthCursor.getFullYear();
  const monthMonth = monthCursor.getMonth(); // 0-11
  const monthDaysInMonth = new Date(monthYear, monthMonth + 1, 0).getDate();
  const monthFirstDow = new Date(monthYear, monthMonth, 1).getDay(); // 0=Sun
  const calendarIsoForDay = (dayNum: number) =>
    `${monthYear}-${String(monthMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;

  const markDueSoonBillsPaid = useCallback(async () => {
    if (!isOwner || !user?.id || !selectedBudget?.id) return;
    if (soonDueBills.length === 0) return;
    setMarkingDueSoon(true);
    try {
      const opts = {
        budgetId: selectedBudget.id,
        budgetStartDate: selectedBudget.start_date,
        budgetEndDate: selectedBudget.end_date ?? selectedBudget.start_date,
      };
      for (const b of soonDueBills) {
        const { ok } = await markBillAsPaid(user.id, b.id, opts);
        if (!ok) {
          // Stop early if something failed; user can retry.
          break;
        }
      }
      loadBills();
      loadCategories();
    } catch (e) {
      Alert.alert(t('error') ?? 'Error', (e as Error).message ?? 'Failed to mark bills.');
    } finally {
      setMarkingDueSoon(false);
    }
  }, [isOwner, selectedBudget?.id, selectedBudget?.start_date, selectedBudget?.end_date, user?.id, soonDueBills, loadBills, loadCategories, t]);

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
        <Pressable
          style={({ pressed }) => [styles.newBtn, { backgroundColor: colors.tint, opacity: pressed ? 0.9 : 1 }]}
          onPress={openTemplatePicker}>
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
          <Pressable
            style={({ pressed }) => [styles.primaryBtn, { backgroundColor: colors.tint, opacity: pressed ? 0.9 : 1 }]}
            onPress={openTemplatePicker}>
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
                  onPress={() => setSelectedBudgetId(b.id)}
                  onLongPress={() => { if (isOwner) openEditBudget(b); }}
                  delayLongPress={400}>
                  <Text style={[styles.budgetChipText, { color: sel ? '#fff' : colors.text }]} numberOfLines={1} ellipsizeMode="tail">
                    {b.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {selectedBudget && (
            <>
              {selectedBudget.user_id !== user?.id && (
                <View
                  style={[
                    styles.sharedNotice,
                    { backgroundColor: colors.tintMuted + '20', borderColor: colors.tint },
                  ]}
                >
                  <Text style={{ color: colors.tint, fontWeight: '700' }}>{t('budget_shared_view_only')}</Text>
                </View>
              )}
              {!isOwner && (
                <View style={[styles.activityFeed, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.activityTitle, { color: colors.text }]}>Recent activity</Text>
                  {linkedAccountName && (
                    <Text style={[styles.activityItem, { color: colors.textSecondary }]}>
                      Budget linked to {linkedAccountName}
                    </Text>
                  )}
                  {recentActivityBills.length > 0 ? recentActivityBills.map((b) => {
                    const paidForThisPeriod = !!selectedBudget && b.last_paid_budget_id === selectedBudget.id && !!b.last_paid_at;
                    const whenIso = paidForThisPeriod ? b.last_paid_at : b.created_at;
                    const when = whenIso ? new Date(whenIso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
                    const label = paidForThisPeriod ? `✓ ${b.name} paid` : `+ ${b.name} added`;
                    return (
                      <Text key={b.id} style={[styles.activityItem, { color: colors.textSecondary }]}>
                        {label}{when ? ` · ${when}` : ''}
                      </Text>
                    );
                  }) : (
                    <Text style={[styles.activityItem, { color: colors.textSecondary }]}>No activity yet.</Text>
                  )}
                </View>
              )}
              {/* Summary ring card */}
              <View style={[styles.summaryCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.summaryTop}>
                  <View style={styles.summaryLeft}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>{t('budget_total')}</Text>
                      {isOwner && (
                        <Pressable onPress={openEditBudget} hitSlop={8} style={[styles.editIconBtn, { backgroundColor: colors.tint + '20' }]}>
                          <Text style={{ fontSize: 14 }}>✏️</Text>
                        </Pressable>
                      )}
                      {selectedBudget.user_id === user?.id && (
                        <Pressable
                          hitSlop={8}
                          style={[styles.editIconBtn, { backgroundColor: colors.tint + '20' }]}
                          onPress={async () => {
                            const link = await getShareLink(selectedBudget.id);
                            if (link) {
                              setShareLink(link.link);
                              setShowShareModal(true);
                            } else {
                              Alert.alert(t('error'), t('budget_share_error') ?? 'Could not get share link');
                            }
                          }}>
                          <Text style={{ fontSize: 14 }}>🔗</Text>
                        </Pressable>
                      )}
                    </View>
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
                {unpaidBills.length > 0 && (
                  <View style={[styles.prevMonthRow, { borderTopColor: colors.border }]}>
                    <Text style={[styles.prevMonthLabel, { color: colors.textSecondary }]}>{t('bills_due_this_period')}</Text>
                    <Text style={[styles.prevMonthVal, { color: colors.text }]}>
                      {currency} {billsDueTotal.toLocaleString()} ({unpaidBills.length})
                    </Text>
                  </View>
                )}
                {unpaidBills.length > 0 && (
                  <Text style={{ marginTop: 6, marginLeft: 20, marginRight: 20, color: colors.textSecondary, fontSize: 12 }}>
                    {t('budget_committed_spending_hint')}
                  </Text>
                )}
                {unpaidBills.length > 0 && (
                  <View style={[styles.prevMonthRow, { borderTopColor: colors.border }]}>
                    <Text style={[styles.prevMonthLabel, { color: colors.textSecondary }]}>{t('budget_available_after_bills')}</Text>
                    <Text style={[styles.prevMonthVal, { color: colors.positive }]}>
                      {currency} {availableAfterBills.toLocaleString()}
                    </Text>
                  </View>
                )}
                {unpaidBills.length > 0 && (
                  <Text style={{ marginTop: 6, marginLeft: 20, marginRight: 20, color: colors.textSecondary, fontSize: 12 }}>
                    Remaining = Planned - Spent; Committed bills = unpaid due this period.
                  </Text>
                )}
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
                <View style={[styles.linkedAccountRow, { borderTopColor: colors.border }]}>
                  <Pressable
                    style={{ flex: 1 }}
                    onPress={() => { if (isOwner) setShowAccountPicker(true); }}
                    disabled={!isOwner}
                  >
                    <Text style={[styles.linkedAccountLabel, { color: colors.textSecondary }]}>{t('budget_linked_account')}</Text>
                    <Text style={[styles.linkedAccountValue, { color: colors.tint }]} numberOfLines={1} ellipsizeMode="tail">
                      {selectedBudget.bank_account_id
                        ? (accounts.find((a) => a.id === selectedBudget.bank_account_id)?.name ?? t('budget_no_account'))
                        : t('budget_no_account')}
                    </Text>
                  </Pressable>
                  {isOwner && selectedBudget.bank_account_id && (
                    <Pressable onPress={() => linkBudgetToAccount(null)} hitSlop={10} style={styles.unlinkBtn}>
                      <Text style={[styles.unlinkBtnText, { color: colors.negative }]}>Unlink</Text>
                    </Pressable>
                  )}
                </View>
              </View>

              {/* Upcoming bills */}
              <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>🔔 {t('bills_upcoming')}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Pressable onPress={() => { setCalendarSelectedDate(soonDueBills[0]?.due_date ?? todayIso); setShowBillsCalendar(true); }}>
                      <Text style={[styles.sectionAction, { color: colors.tint }]}>📅 Calendar</Text>
                    </Pressable>
                    {isOwner && soonDueBills.length > 0 && (
                      <Pressable
                        onPress={markDueSoonBillsPaid}
                        disabled={markingDueSoon}
                        hitSlop={8}
                        style={{ opacity: markingDueSoon ? 0.7 : 1 }}
                      >
                        <Text style={[styles.sectionAction, { color: colors.tint }]}>
                          {markingDueSoon ? '…' : `✓ Mark due in 3 days`}
                        </Text>
                      </Pressable>
                    )}
                    {isOwner && (
                      <Pressable onPress={() => {
                        const defaultDue = selectedBudget?.start_date ?? new Date().toISOString().slice(0, 10);
                        setBillFormName(''); setBillFormAmount(''); setBillFormDueDate(defaultDue); setBillFormRecurrence('monthly');
                        setShowAddBill(true);
                      }}>
                        <Text style={[styles.sectionAction, { color: colors.tint }]}>+ {t('bills_add')}</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
                {isOwner && soonDueBills.length > 0 && (
                  <Pressable
                    onPress={markDueSoonBillsPaid}
                    disabled={markingDueSoon}
                    style={({ pressed }) => [
                      styles.reminderBanner,
                      {
                        backgroundColor: colors.tintMuted + '15',
                        borderColor: colors.tintMuted + '40',
                        opacity: markingDueSoon ? 0.7 : pressed ? 0.95 : 1,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.tint, fontWeight: '800' }}>
                      3 days left for {soonDueBills[0].name}
                    </Text>
                    <Text style={{ color: colors.textSecondary, marginTop: 2 }}>
                      Want me to mark {soonDueBills.length} bill(s) as paid?
                    </Text>
                  </Pressable>
                )}
                {bills.length === 0 ? (
                  <View>
                    <Text style={[styles.emptyCats, { color: colors.textSecondary }]}>{t('bills_empty')}</Text>
                    <Text style={[styles.emptyCats, { color: colors.textSecondary, fontSize: 13, marginTop: 4 }]}>
                      Add bill → link account → record withdrawals (Akili can guide you)
                    </Text>
                  </View>
                ) : (
                  bills.map((bill) => (
                    <View key={bill.id} style={[styles.catRow, { borderBottomColor: colors.border }]}>
                      <View style={styles.catTop}>
                        <View style={styles.catNameWrap}>
                          <Text style={[styles.catName, { color: colors.text }]} numberOfLines={1}>{bill.name}</Text>
                          <Text style={[styles.catPct, { color: colors.textSecondary }]}>{formatBillDueDate(bill.due_date)}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Text style={[styles.catAmounts, { color: colors.text }]}>{bill.currency} {Number(bill.amount).toLocaleString()}</Text>
                          {bill.last_paid_budget_id === selectedBudget?.id ? (
                            <Pressable
                              onPress={async () => {
                                if (!isOwner) return;
                                const opts = selectedBudget ? {
                                  budgetId: selectedBudget.id,
                                  budgetStartDate: selectedBudget.start_date,
                                  budgetEndDate: selectedBudget.end_date ?? selectedBudget.start_date,
                                } : undefined;
                                const { ok, error } = await revertBillPaid(user!.id, bill.id, opts);
                                if (ok) {
                                  loadBills();
                                  loadCategories();
                                } else if (error) Alert.alert(t('error'), error);
                              }}
                              disabled={!isOwner}
                              hitSlop={8}
                              style={[styles.billMarkPaidBtn, { backgroundColor: (colors.textSecondary || '#888') + '30', opacity: isOwner ? 1 : 0.6 }]}
                              accessibilityLabel={t('bills_revert_paid')}>
                              <Text style={{ fontSize: 14, color: colors.textSecondary, fontWeight: '600' }}>↩</Text>
                            </Pressable>
                          ) : (
                            <Pressable
                              onPress={async () => {
                                if (!isOwner) return;
                                const opts = selectedBudget ? {
                                  budgetId: selectedBudget.id,
                                  budgetStartDate: selectedBudget.start_date,
                                  budgetEndDate: selectedBudget.end_date ?? selectedBudget.start_date,
                                } : undefined;
                                const { ok, error } = await markBillAsPaid(user!.id, bill.id, opts);
                                if (ok) {
                                  loadBills();
                                  loadCategories();
                                } else if (error) Alert.alert(t('error'), error);
                              }}
                              disabled={!isOwner}
                              hitSlop={8}
                              style={[styles.billMarkPaidBtn, { backgroundColor: colors.tint + '20', opacity: isOwner ? 1 : 0.6 }]}
                              accessibilityLabel={t('bills_mark_paid')}>
                              <Text style={{ fontSize: 14, color: colors.tint, fontWeight: '700' }}>✓</Text>
                            </Pressable>
                          )}
                          <Pressable disabled={!isOwner} onPress={() => Alert.alert(t('delete'), `${t('bills_upcoming')}: ${bill.name}`, [
                            { text: t('cancel'), style: 'cancel' },
                            { text: t('delete'), style: 'destructive', onPress: async () => {
                              const ok = await deleteBill(user!.id, bill.id);
                              if (ok) loadBills();
                            }},
                          ])} hitSlop={8}>
                            <Text style={{ fontSize: 14 }}>🗑️</Text>
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  ))
                )}
              </View>

              {/* Bills calendar modal */}
              <Modal visible={showBillsCalendar} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowBillsCalendar(false)}>
                <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={0}>
                  <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background }]}>
                    <View style={[styles.pickerHeader, { borderBottomColor: colors.border }]}>
                      <Text style={[styles.pickerTitle, { color: colors.text }]}>📅 Bills calendar</Text>
                      <Pressable onPress={() => setShowBillsCalendar(false)}>
                        <Text style={[styles.pickerDone, { color: colors.tint }]}>{t('done')}</Text>
                      </Pressable>
                    </View>
                    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingBottom: 100 }} keyboardShouldPersistTaps="always" showsVerticalScrollIndicator={false}>
                      <Text style={[styles.sectionHeader, { color: colors.textSecondary, marginBottom: 12 }]}>
                        {selectedBudget ? `${new Date(selectedBudget.start_date).toLocaleString(undefined, { month: 'long', year: 'numeric' })}` : 'This month'}
                      </Text>

                      {/* Weekday headers */}
                      <View style={styles.calendarWeekdayRow}>
                        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                          <Text key={d} style={[styles.calendarWeekday, { color: colors.textSecondary }]}>{d}</Text>
                        ))}
                      </View>

                      {/* Month grid */}
                      <View style={styles.calendarGrid}>
                        {Array.from({ length: 42 }).map((_, i) => {
                          const dayNum = i - monthFirstDow + 1;
                          const iso = dayNum >= 1 && dayNum <= monthDaysInMonth ? calendarIsoForDay(dayNum) : null;
                          const dayBills = iso ? bills.filter((b) => b.due_date === iso) : [];
                          const unpaidCount = iso ? dayBills.filter((b) => b.last_paid_budget_id !== selectedBudget?.id).length : 0;
                          const hasAny = dayBills.length > 0;
                          const selected = iso && calendarSelectedDate === iso;

                          return (
                            <Pressable
                              key={i}
                              disabled={!iso}
                              onPress={() => setCalendarSelectedDate(iso)}
                              style={[
                                styles.calendarCell,
                                selected && { borderColor: colors.tint },
                                hasAny && !selected && { borderColor: colors.border },
                                !hasAny && { opacity: 0.5 },
                              ]}
                            >
                              <Text style={[styles.calendarCellDay, { color: selected ? colors.tint : colors.textSecondary }]}>
                                {dayNum >= 1 && dayNum <= monthDaysInMonth ? String(dayNum) : ''}
                              </Text>
                              {hasAny && (
                                <Text style={[styles.calendarCellBadge, { color: unpaidCount > 0 ? colors.negative : colors.positive }]}>
                                  {unpaidCount > 0 ? `!${dayBills.length}` : dayBills.length}
                                </Text>
                              )}
                            </Pressable>
                          );
                        })}
                      </View>

                      {/* Bills for selected day */}
                      {calendarSelectedDate && (
                        <View style={{ marginTop: 16 }}>
                          <Text style={[styles.calendarDayTitle, { color: colors.text }]}>
                            Bills on {calendarSelectedDate}
                          </Text>
                          {(() => {
                            const dayBills = bills.filter((b) => b.due_date === calendarSelectedDate);
                            if (dayBills.length === 0) {
                              return <Text style={[styles.calendarEmpty, { color: colors.textSecondary, marginTop: 6 }]}>No bills due.</Text>;
                            }
                            return (
                              <View style={{ marginTop: 10 }}>
                                {dayBills.map((bill) => (
                                  <View key={bill.id} style={[styles.calendarBillRow, { borderBottomColor: colors.border }]}>
                                    <View style={{ flex: 1 }}>
                                      <Text style={[styles.calendarBillName, { color: colors.text }]} numberOfLines={1}>{bill.name}</Text>
                                      <Text style={[styles.calendarBillMeta, { color: colors.textSecondary }]}>{bill.currency} {Number(bill.amount).toLocaleString()}</Text>
                                    </View>
                                    {bill.last_paid_budget_id === selectedBudget?.id ? (
                                      <Pressable
                                        disabled={!isOwner}
                                        onPress={async () => {
                                          if (!isOwner) return;
                                          const opts = selectedBudget ? {
                                            budgetId: selectedBudget.id,
                                            budgetStartDate: selectedBudget.start_date,
                                            budgetEndDate: selectedBudget.end_date ?? selectedBudget.start_date,
                                          } : undefined;
                                          const { ok, error } = await revertBillPaid(user!.id, bill.id, opts);
                                          if (ok) { loadBills(); loadCategories(); }
                                          else if (error) Alert.alert(t('error'), error);
                                        }}
                                        hitSlop={8}
                                        style={[styles.calendarBillActionBtn, { borderColor: colors.border, opacity: isOwner ? 1 : 0.6 }]}
                                      >
                                        <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>↩</Text>
                                      </Pressable>
                                    ) : (
                                      <Pressable
                                        disabled={!isOwner}
                                        onPress={async () => {
                                          if (!isOwner) return;
                                          const opts = selectedBudget ? {
                                            budgetId: selectedBudget.id,
                                            budgetStartDate: selectedBudget.start_date,
                                            budgetEndDate: selectedBudget.end_date ?? selectedBudget.start_date,
                                          } : undefined;
                                          const { ok, error } = await markBillAsPaid(user!.id, bill.id, opts);
                                          if (ok) { loadBills(); loadCategories(); }
                                          else if (error) Alert.alert(t('error'), error);
                                        }}
                                        hitSlop={8}
                                        style={[styles.calendarBillActionBtn, { backgroundColor: colors.tint + '20', borderColor: colors.tintMuted, opacity: isOwner ? 1 : 0.6 }]}
                                      >
                                        <Text style={{ color: colors.tint, fontWeight: '800' }}>✓</Text>
                                      </Pressable>
                                    )}
                                  </View>
                                ))}
                              </View>
                            );
                          })()}
                        </View>
                      )}
                    </ScrollView>
                  </SafeAreaView>
                </KeyboardAvoidingView>
              </Modal>

              {/* Add bill modal */}
              <Modal visible={showAddBill} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowAddBill(false)}>
                <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={0}>
                <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background }]}>
                  <View style={[styles.pickerHeader, { borderBottomColor: colors.border }]}>
                    <Text style={[styles.pickerTitle, { color: colors.text }]}>{t('bills_add')}</Text>
                    <Pressable onPress={() => setShowAddBill(false)}>
                      <Text style={[styles.pickerDone, { color: colors.tint }]}>{t('done')}</Text>
                    </Pressable>
                  </View>
                  <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingBottom: 100 }} keyboardShouldPersistTaps="always" showsVerticalScrollIndicator={false}>
                    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>{t('bills_name')}</Text>
                    <TextInput
                      style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card, marginBottom: 16 }]}
                      placeholder="e.g. Rent"
                      placeholderTextColor={colors.textSecondary}
                      value={billFormName}
                      onChangeText={setBillFormName}
                    />
                    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>{t('bills_amount')} ({currency})</Text>
                    <TextInput
                      style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card, marginBottom: 16 }]}
                      placeholder="0"
                      placeholderTextColor={colors.textSecondary}
                      value={billFormAmount}
                      onChangeText={setBillFormAmount}
                      keyboardType="decimal-pad"
                    />
                    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>{t('bills_due_date')} (YYYY-MM-DD)</Text>
                    <TextInput
                      style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card, marginBottom: 16 }]}
                      placeholder="2025-03-20"
                      placeholderTextColor={colors.textSecondary}
                      value={billFormDueDate}
                      onChangeText={setBillFormDueDate}
                    />
                    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>{t('bills_recurrence')}</Text>
                    <View style={{ flexDirection: 'row', gap: 10, marginBottom: 24, flexWrap: 'wrap' }}>
                      {(['none', 'monthly', 'yearly'] as BillRecurrence[]).map((r) => (
                        <Pressable
                          key={r}
                          style={[
                            styles.periodChip,
                            { backgroundColor: billFormRecurrence === r ? colors.tint : colors.card, borderColor: billFormRecurrence === r ? colors.tint : colors.border },
                          ]}
                          onPress={() => setBillFormRecurrence(r)}>
                          <Text style={{ color: billFormRecurrence === r ? '#fff' : colors.text, fontWeight: '600' }}>
                            {r === 'none' ? t('bills_recurrence_none') : r === 'monthly' ? t('bills_recurrence_monthly') : t('bills_recurrence_yearly')}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>
                  <View style={{ padding: 20, paddingBottom: 34, backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.border }}>
                    <Pressable
                      style={[styles.primaryBtn, { backgroundColor: colors.tint, opacity: addingBill ? 0.7 : 1 }]}
                      disabled={addingBill}
                      onPress={async () => {
                        Keyboard.dismiss();
                        if (!user?.id) {
                          Alert.alert(t('error'), 'Please sign in to add a bill.');
                          return;
                        }
                        if (!billFormName.trim()) {
                          Alert.alert(t('error'), 'Enter a bill name.');
                          return;
                        }
                        if (!billFormAmount.trim()) {
                          Alert.alert(t('error'), 'Enter an amount.');
                          return;
                        }
                        const rawAmount = billFormAmount.replace(/[,\s]/g, '');
                        const amount = parseFloat(rawAmount);
                        if (isNaN(amount) || amount <= 0) {
                          Alert.alert(t('error'), 'Enter a valid amount (e.g. 30000 or 1,500).');
                          return;
                        }
                        const dueDate = billFormDueDate.trim();
                        if (!dueDate) {
                          Alert.alert(t('error'), 'Enter a due date (YYYY-MM-DD).');
                          return;
                        }
                        const dateMatch = /^\d{4}-\d{2}-\d{2}$/.test(dueDate);
                        if (!dateMatch) {
                          Alert.alert(t('error'), 'Due date must be YYYY-MM-DD (e.g. 2025-03-20).');
                          return;
                        }
                        setAddingBill(true);
                        try {
                          const { error } = await createBill(user.id, {
                            name: billFormName.trim(),
                            amount,
                            currency,
                            due_date: dueDate,
                            recurrence: billFormRecurrence,
                          });
                          if (error) {
                            Alert.alert(t('error'), error);
                          } else {
                            setShowAddBill(false);
                            setBillFormName('');
                            setBillFormAmount('');
                            setBillFormDueDate('');
                            setBillFormRecurrence('monthly');
                            loadBills();
                          }
                        } catch (err) {
                          const msg = err instanceof Error ? err.message : String(err);
                          Alert.alert(t('error'), msg);
                        } finally {
                          setAddingBill(false);
                        }
                      }}>
                      <Text style={styles.primaryBtnText}>{addingBill ? 'Adding…' : t('bills_add')}</Text>
                    </Pressable>
                  </View>
                </SafeAreaView>
                </KeyboardAvoidingView>
              </Modal>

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

              {/* Edit budget modal */}
              <Modal visible={showEditBudget} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowEditBudget(false)}>
                <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background, flex: 1 }]}>
                  <View style={[styles.pickerHeader, { borderBottomColor: colors.border }]}>
                    <Text style={[styles.pickerTitle, { color: colors.text }]}>{t('budget_edit') ?? 'Edit budget'}</Text>
                    <Pressable onPress={() => setShowEditBudget(false)}>
                      <Text style={[styles.pickerDone, { color: colors.tint }]}>{t('done')}</Text>
                    </Pressable>
                  </View>
                  <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
                    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>{t('budget_name')}</Text>
                    <TextInput
                      style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card, marginBottom: 16 }]}
                      placeholder={t('budget_name')}
                      placeholderTextColor={colors.textSecondary}
                      value={editBudgetName}
                      onChangeText={setEditBudgetName}
                    />
                    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>{t('budget_amount')}</Text>
                    <TextInput
                      style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card, marginBottom: 16 }]}
                      placeholder={`${currency} 0`}
                      placeholderTextColor={colors.textSecondary}
                      value={editBudgetAmount}
                      onChangeText={setEditBudgetAmount}
                      keyboardType="decimal-pad"
                    />
                    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>{t('budget_period')}</Text>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      {(['monthly', 'weekly'] as const).map((p) => (
                        <Pressable
                          key={p}
                          style={[
                            styles.periodChip,
                            { backgroundColor: editBudgetPeriod === p ? colors.tint : colors.card, borderColor: editBudgetPeriod === p ? colors.tint : colors.border },
                          ]}
                          onPress={() => setEditBudgetPeriod(p)}>
                          <Text style={{ color: editBudgetPeriod === p ? '#fff' : colors.text, fontWeight: '600' }}>
                            {p === 'monthly' ? t('budget_monthly') : t('budget_weekly')}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>
                  <View style={{ paddingHorizontal: 20, paddingBottom: 20, paddingTop: 12, justifyContent: 'flex-end' }}>
                    <Pressable style={[styles.primaryBtn, { backgroundColor: colors.tint }]} onPress={updateBudget}>
                      <Text style={styles.primaryBtnText}>{t('budget_save') ?? 'Save'}</Text>
                    </Pressable>
                    {selectedBudget?.user_id === user?.id && (
                      <Pressable
                        style={[styles.primaryBtn, { backgroundColor: colors.negative, marginTop: 12 }]}
                        onPress={deleteBudget}>
                        <Text style={styles.primaryBtnText}>{t('budget_delete_btn') ?? 'Delete budget'}</Text>
                      </Pressable>
                    )}
                  </View>
                </SafeAreaView>
              </Modal>

              {/* Share budget modal */}
              <Modal visible={showShareModal} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowShareModal(false)}>
                <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background }]}>
                  <View style={[styles.pickerHeader, { borderBottomColor: colors.border }]}>
                    <Text style={[styles.pickerTitle, { color: colors.text }]}>{t('budget_share_title') ?? 'Share budget'}</Text>
                    <Pressable onPress={() => setShowShareModal(false)}>
                      <Text style={[styles.pickerDone, { color: colors.tint }]}>{t('done')}</Text>
                    </Pressable>
                  </View>
                  <View style={{ padding: 20 }}>
                    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>{t('budget_share_hint') ?? 'Send this link to invite household members:'}</Text>
                    {shareLink && (
                      <TextInput
                        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card, marginBottom: 16 }]}
                        value={shareLink}
                        editable={false}
                        selectTextOnFocus
                      />
                    )}
                    <Pressable
                      style={[styles.primaryBtn, { backgroundColor: colors.tint }]}
                      onPress={() => shareLink && Share.share({ message: shareLink, title: t('budget_share_title') ?? 'Share budget' })}>
                      <Text style={styles.primaryBtnText}>{t('budget_share_btn') ?? 'Share link'}</Text>
                    </Pressable>
                  </View>
                </SafeAreaView>
              </Modal>

              {/* Categories */}
              <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('budget_categories')}</Text>
                  <Pressable onPress={() => { if (isOwner) setShowAddCategory((v) => !v); }} disabled={!isOwner}>
                    <Text style={[styles.sectionAction, { color: colors.tint }]}>
                      {showAddCategory ? t('cancel') : `+ ${t('add')}`}
                    </Text>
                  </Pressable>
                </View>

                {isOwner && showAddCategory && (
                  <View style={[styles.addCatForm, { backgroundColor: colors.background, borderRadius: 12, padding: 14, marginBottom: 16 }]}>
                    {suggestedCategories.length > 0 && (
                      <View style={{ marginBottom: 12 }}>
                        <Text style={[styles.sectionHeader, { color: colors.textSecondary, marginBottom: 8 }]}>Suggested from past spending</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                          {suggestedCategories.map((s) => (
                            <Pressable
                              key={s.name}
                              style={[styles.periodChip, { backgroundColor: colors.card, borderColor: colors.border }]}
                              onPress={() => { setNewCategoryName(s.name); setNewCategoryAmount(String(s.suggestedAmount)); }}>
                              <Text style={[styles.periodChipText, { color: colors.text }]} numberOfLines={1}>
                                {s.name} — {currency} {s.suggestedAmount.toLocaleString()}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    )}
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
                    {voiceAvailable && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                        <Pressable
                          style={[styles.primaryBtn, { flex: 1, backgroundColor: voiceRecognizing ? colors.negative : colors.tint }]}
                          onPress={voiceRecognizing ? stopVoiceInput : startVoiceInput}>
                          <Text style={styles.primaryBtnText}>{voiceRecognizing ? '⏹ Stop' : '🎤 ' + (t('voice_add_hint') ?? 'Voice input')}</Text>
                        </Pressable>
                      </View>
                    )}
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
                    const isEditing = editingCategoryId === c.id;
                    return (
                      <View key={c.id} style={[styles.catRow, { borderBottomColor: colors.border }]}>
                        {isEditing ? (
                          <View style={[styles.addCatForm, { marginBottom: 12 }]}>
                            <TextInput
                              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                              placeholder={t('budget_cat_name')}
                              placeholderTextColor={colors.textSecondary}
                              value={editCatName}
                              onChangeText={setEditCatName}
                            />
                            <TextInput
                              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                              placeholder={`${t('budget_cat_amount')} (${currency})`}
                              placeholderTextColor={colors.textSecondary}
                              value={editCatAmount}
                              onChangeText={setEditCatAmount}
                              keyboardType="decimal-pad"
                            />
                            <View style={{ flexDirection: 'row', gap: 10 }}>
                              <Pressable style={[styles.primaryBtn, { flex: 1, backgroundColor: colors.tint }]} onPress={updateCategory}>
                                <Text style={styles.primaryBtnText}>{t('budget_save') ?? 'Save'}</Text>
                              </Pressable>
                              <Pressable
                                style={[styles.primaryBtn, { flex: 1, backgroundColor: colors.negative, opacity: isOwner ? 1 : 0.6 }]}
                                onPress={() => { if (isOwner) deleteCategory(c); }}
                                disabled={!isOwner}
                              >
                                <Text style={styles.primaryBtnText}>{t('delete')}</Text>
                              </Pressable>
                              <Pressable style={[styles.primaryBtn, { flex: 1, backgroundColor: colors.textSecondary }]} onPress={() => setEditingCategoryId(null)}>
                                <Text style={styles.primaryBtnText}>{t('cancel')}</Text>
                              </Pressable>
                            </View>
                          </View>
                        ) : (
                          <>
                            <View style={styles.catTop}>
                              <Pressable
                                onPress={() => { if (isOwner) openEditCategory(c); }}
                                disabled={!isOwner}
                                style={styles.catNameWrap}>
                                <Text style={[styles.catName, { color: colors.text }]} numberOfLines={2} ellipsizeMode="tail">
                                  {c.name}
                                </Text>
                              </Pressable>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Text style={[styles.catAmounts, { color: colors.textSecondary }]} numberOfLines={1} ellipsizeMode="tail">
                                  <Text style={{ color: colors.text, fontWeight: '600' }}>
                                    {currency} {Number(c.spent_amount).toLocaleString()}
                                  </Text>
                                  {' / '}{currency} {Number(c.planned_amount).toLocaleString()}
                                </Text>
                                <Pressable onPress={() => { if (isOwner) openEditCategory(c); }} hitSlop={8} disabled={!isOwner}>
                                  <Text style={{ fontSize: 14 }}>✏️</Text>
                                </Pressable>
                              </View>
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
                          </>
                        )}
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

    {/* Template picker modal */}
    <Modal visible={showTemplatePicker} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowTemplatePicker(false)}>
      <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background }]}>
        <View style={[styles.pickerHeader, { borderBottomColor: colors.border }]}>
          <Text style={[styles.pickerTitle, { color: colors.text }]}>Choose a template</Text>
          <Pressable onPress={() => setShowTemplatePicker(false)}>
            <Text style={[styles.pickerDone, { color: colors.tint }]}>{t('cancel')}</Text>
          </Pressable>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20 }} showsVerticalScrollIndicator={false}>
          <Text style={[styles.sectionHeader, { color: colors.textSecondary, marginBottom: 16 }]}>
            One-tap budget setup based on your income ({currency} {income.toLocaleString()})
          </Text>
          {BUDGET_TEMPLATES.map((template) => (
            <Pressable
              key={template.id}
              style={[styles.templateCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => createBudgetFromTemplate(template.id, false)}>
              <Text style={[styles.templateName, { color: colors.text }]}>{template.name}</Text>
              <Text style={[styles.templateDesc, { color: colors.textSecondary }]}>{template.description}</Text>
            </Pressable>
          ))}
          <Text style={[styles.sectionHeader, { color: colors.textSecondary, marginTop: 24, marginBottom: 12 }]}>
            With rollover from last month
          </Text>
          {BUDGET_TEMPLATES.map((template) => (
            <Pressable
              key={`${template.id}-rollover`}
              style={[styles.templateCard, { backgroundColor: colors.card, borderColor: colors.tint }]}
              onPress={() => createBudgetFromTemplate(template.id, true)}>
              <Text style={[styles.templateName, { color: colors.text }]}>{template.name} + Rollover</Text>
              <Text style={[styles.templateDesc, { color: colors.textSecondary }]}>Include unspent amounts from last month</Text>
            </Pressable>
          ))}
          <Pressable style={[styles.primaryBtn, { backgroundColor: colors.border, marginTop: 24 }]} onPress={() => { setShowTemplatePicker(false); createBudget(); }}>
            <Text style={[styles.primaryBtnText, { color: colors.text }]}>Start from scratch</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>

    {creatingFromTemplate && (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={colors.tint} />
      </View>
    )}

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
  newBtn: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 22 },
  newBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },

  emptyCard: {
    margin: 20, borderRadius: 24, borderWidth: 1,
    padding: 32, alignItems: 'center', gap: 12,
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
  sharedNotice: {
    marginHorizontal: 20,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  activityFeed: {
    marginHorizontal: 20,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  activityTitle: { fontSize: 15, fontWeight: '900', marginBottom: 8 },
  activityItem: { fontSize: 13, lineHeight: 20, marginBottom: 4 },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, gap: 12 },
  summaryLeft: { flex: 1, minWidth: 0 },
  summaryLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  editIconBtn: { padding: 6, borderRadius: 8 },
  periodChip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  summaryTotal: { fontSize: 22, fontWeight: '800', maxWidth: '100%' },
  editIconBtn: { padding: 6, borderRadius: 8 },
  periodChip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  labelText: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  editIconBtn: { padding: 6, borderRadius: 8 },
  periodChip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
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
  unlinkBtn: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', alignItems: 'center', justifyContent: 'center', marginLeft: 10 },
  unlinkBtnText: { fontSize: 12, fontWeight: '900' },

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

  editIconBtn: { padding: 6, borderRadius: 8 },
  periodChip: { flex: 1, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, borderWidth: 1, alignItems: 'center' },

  section: { marginHorizontal: 20, borderRadius: 20, borderWidth: 1, padding: 20, marginBottom: 16, overflow: 'hidden' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  sectionTitle: { fontSize: 17, fontWeight: '700', flex: 1, minWidth: 0 },
  sectionAction: { fontSize: 15, fontWeight: '600', flexShrink: 0 },

  addCatForm: { gap: 10 },
  input: {
    borderWidth: 1, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15,
  },
  primaryBtn: { borderRadius: 14, paddingVertical: 14, paddingHorizontal: 28, alignItems: 'center' },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },

  emptyCats: { fontSize: 14, textAlign: 'center', paddingVertical: 16 },

  reminderBanner: { padding: 12, borderRadius: 14, borderWidth: 1, marginTop: 10, marginBottom: 12 },

  catRow: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, minWidth: 0 },
  catTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, minWidth: 0 },
  billMarkPaidBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },

  // Bills calendar
  calendarWeekdayRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8, paddingHorizontal: 2 },
  calendarWeekday: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '800' },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calendarCell: { width: '14.28%', aspectRatio: 1, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 6, paddingHorizontal: 2, paddingVertical: 2 },
  calendarCellDay: { fontSize: 11, fontWeight: '800' },
  calendarCellBadge: { fontSize: 10, fontWeight: '900', marginTop: 2 },
  calendarDayTitle: { fontSize: 14, fontWeight: '900', marginBottom: 6 },
  calendarEmpty: { fontSize: 13, fontWeight: '600' },
  calendarBillRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  calendarBillName: { fontSize: 14, fontWeight: '800' },
  calendarBillMeta: { fontSize: 12, marginTop: 2 },
  calendarBillActionBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  catNameWrap: { flex: 1, minWidth: 0 },
  catName: { fontSize: 15, fontWeight: '600' },
  catAmounts: { fontSize: 12, flexShrink: 0, maxWidth: '48%' },
  catPct: { fontSize: 11, marginTop: 4, textAlign: 'right' },

  editIconBtn: { padding: 6, borderRadius: 8 },
  periodChip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  periodChipText: { fontSize: 14, fontWeight: '600' },

  insightSummary: { fontSize: 14, lineHeight: 22, marginBottom: 12 },
  riskBadge: { borderRadius: 10, padding: 10, marginBottom: 12 },
  riskBadgeText: { fontSize: 13, fontWeight: '600' },
  suggestionRow: { borderLeftWidth: 3, paddingLeft: 12, marginBottom: 10 },
  suggestionText: { fontSize: 13, lineHeight: 20 },

  templateCard: { borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 12 },
  templateName: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  templateDesc: { fontSize: 13, lineHeight: 18 },
});
