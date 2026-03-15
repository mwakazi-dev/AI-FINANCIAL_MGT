/**
 * Goals: yearly, quarterly, weekly. Add, complete, update, delete.
 * Progress bars, countdown, savings plans, milestones, reminders.
 * Akili can also create and manage goals from chat.
 */
import React, { useCallback, useState, useEffect } from 'react';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  StyleSheet, ScrollView, View, Text, Pressable, Modal, TextInput,
  SafeAreaView, Alert, ActivityIndicator, RefreshControl, Switch,
} from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { SymbolView } from 'expo-symbols';
import {
  listGoals,
  createGoal,
  updateGoal,
  completeGoal,
  reactivateGoal,
  deleteGoal,
  addGoalProgress,
  celebrateMilestone,
  goalProgressPct,
  daysUntilDue,
  monthsToGoal,
  getNextMilestone,
  periodValueYearly,
  periodValueQuarterly,
  periodValueMonthly,
  periodValueWeekly,
  periodValueDaily,
  periodLabel,
  type GoalPeriodType,
  type GoalCategory,
} from '@/lib/goals';
import type { Goal } from '@/types/database';
import type { BankAccount } from '@/types/database';
import type { Budget } from '@/types/database';
import { supabase } from '@/lib/supabase';

const PERIOD_OPTIONS: { type: GoalPeriodType; getValue: () => string }[] = [
  { type: 'yearly', getValue: periodValueYearly },
  { type: 'quarterly', getValue: periodValueQuarterly },
  { type: 'monthly', getValue: periodValueMonthly },
  { type: 'weekly', getValue: periodValueWeekly },
  { type: 'daily', getValue: periodValueDaily },
];

const CATEGORIES: { value: GoalCategory; labelKey: string; emoji: string }[] = [
  { value: 'financial', labelKey: 'goals_category_financial', emoji: '💰' },
  { value: 'health', labelKey: 'goals_category_health', emoji: '🏃' },
  { value: 'personal', labelKey: 'goals_category_personal', emoji: '🌱' },
  { value: 'career', labelKey: 'goals_category_career', emoji: '💼' },
  { value: 'learning', labelKey: 'goals_category_learning', emoji: '📚' },
  { value: 'other', labelKey: 'goals_category_other', emoji: '✨' },
];

export default function GoalsScreen() {
  const colors = Colors[useColorScheme()];
  const { user } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filterPeriod, setFilterPeriod] = useState<GoalPeriodType | 'all'>('all');
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formPeriodType, setFormPeriodType] = useState<GoalPeriodType>('yearly');
  const [formCategory, setFormCategory] = useState<GoalCategory | null>(null);
  const [formTargetAmount, setFormTargetAmount] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formBankAccountId, setFormBankAccountId] = useState<string | null>(null);
  const [formBudgetId, setFormBudgetId] = useState<string | null>(null);
  const [formMonthlySavingsTarget, setFormMonthlySavingsTarget] = useState('');
  const [formReminderEnabled, setFormReminderEnabled] = useState(false);
  const [formReminderDaysBefore, setFormReminderDaysBefore] = useState('1');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [addSavingsGoal, setAddSavingsGoal] = useState<Goal | null>(null);
  const [addSavingsAmount, setAddSavingsAmount] = useState('');
  const [milestoneGoal, setMilestoneGoal] = useState<Goal | null>(null);
  const [milestonePct, setMilestonePct] = useState<number | null>(null);

  const loadGoals = useCallback(async () => {
    if (!user?.id) return;
    const list = await listGoals(user.id);
    setGoals(list);
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      loadGoals().finally(() => setLoading(false));
    }, [loadGoals])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadGoals();
    setRefreshing(false);
  }, [loadGoals]);

  const filteredGoals = filterPeriod === 'all'
    ? goals
    : goals.filter((g) => g.period_type === filterPeriod);
  const activeGoals = filteredGoals.filter((g) => g.status === 'active');
  const completedGoals = filteredGoals.filter((g) => g.status === 'completed');

  useEffect(() => {
    if (addModalVisible && user?.id) {
      Promise.all([
        (supabase as any).from('bank_accounts').select('id, name').eq('user_id', user.id).order('created_at'),
        (supabase as any).from('budgets').select('id, name').eq('user_id', user.id).order('created_at'),
      ]).then(([accRes, budRes]) => {
        setAccounts((accRes?.data ?? []) as BankAccount[]);
        setBudgets((budRes?.data ?? []) as Budget[]);
      });
    }
  }, [addModalVisible, user?.id]);

  const openAdd = () => {
    setEditingGoal(null);
    setFormTitle('');
    setFormDescription('');
    setFormPeriodType('yearly');
    setFormCategory(null);
    setFormTargetAmount('');
    setFormDueDate('');
    setFormBankAccountId(null);
    setFormBudgetId(null);
    setFormMonthlySavingsTarget('');
    setFormReminderEnabled(false);
    setFormReminderDaysBefore('1');
    setError(null);
    setAddModalVisible(true);
  };

  const openEdit = (goal: Goal) => {
    setEditingGoal(goal);
    setFormTitle(goal.title);
    setFormDescription(goal.description ?? '');
    setFormPeriodType(goal.period_type);
    setFormCategory(goal.category);
    setFormTargetAmount(goal.target_amount != null ? String(goal.target_amount) : '');
    setFormDueDate(goal.due_date ?? '');
    setFormBankAccountId(goal.bank_account_id ?? null);
    setFormBudgetId(goal.budget_id ?? null);
    setFormMonthlySavingsTarget(goal.monthly_savings_target != null ? String(goal.monthly_savings_target) : '');
    setFormReminderEnabled(goal.reminder_enabled ?? false);
    setFormReminderDaysBefore(String(goal.reminder_days_before ?? 1));
    setError(null);
    setAddModalVisible(true);
  };

  const getPeriodValue = () => {
    if (formPeriodType === 'yearly') return periodValueYearly();
    if (formPeriodType === 'quarterly') return periodValueQuarterly();
    if (formPeriodType === 'monthly') return periodValueMonthly();
    if (formPeriodType === 'weekly') return periodValueWeekly();
    return periodValueDaily();
  };

  const saveGoal = async () => {
    const title = formTitle.trim();
    if (!title) {
      setError(t('goals_error_title'));
      return;
    }
    if (!user?.id) return;
    setSaving(true);
    setError(null);
    if (editingGoal) {
      const { error: err } = await updateGoal(user.id, editingGoal.id, {
        title,
        description: formDescription.trim() || null,
        category: formCategory,
        target_amount: formTargetAmount ? parseFloat(formTargetAmount) : null,
        due_date: formDueDate.trim() || null,
        bank_account_id: formBankAccountId,
        budget_id: formBudgetId,
        monthly_savings_target: formMonthlySavingsTarget ? parseFloat(formMonthlySavingsTarget) : null,
        reminder_enabled: formReminderEnabled,
        reminder_days_before: parseInt(formReminderDaysBefore, 10) || 1,
      });
      setSaving(false);
      if (err) setError(err);
      else {
        setAddModalVisible(false);
        loadGoals();
      }
    } else {
      const periodValue = getPeriodValue();
      const { goal, error: err } = await createGoal(user.id, {
        title,
        description: formDescription.trim() || null,
        period_type: formPeriodType,
        period_value: periodValue,
        category: formCategory,
        target_amount: formTargetAmount ? parseFloat(formTargetAmount) : null,
        currency: formTargetAmount ? 'USD' : null,
        due_date: formDueDate.trim() || null,
        bank_account_id: formBankAccountId,
        budget_id: formBudgetId,
        monthly_savings_target: formMonthlySavingsTarget ? parseFloat(formMonthlySavingsTarget) : null,
        reminder_enabled: formReminderEnabled,
        reminder_days_before: parseInt(formReminderDaysBefore, 10) || 1,
      });
      setSaving(false);
      if (err) setError(err);
      else if (goal) {
        setAddModalVisible(false);
        loadGoals();
      }
    }
  };

  const handleComplete = (goal: Goal) => {
    if (!user?.id) return;
    completeGoal(user.id, goal.id).then(({ success }) => success && loadGoals());
  };

  const handleReactivate = (goal: Goal) => {
    if (!user?.id) return;
    reactivateGoal(user.id, goal.id).then(({ success }) => success && loadGoals());
  };

  const handleDelete = (goal: Goal) => {
    Alert.alert(
      t('goals_delete_confirm_title'),
      `${goal.title}\n\n${t('goals_delete_confirm_message')}`,
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('delete'),
          style: 'destructive',
          onPress: () => {
            if (!user?.id) return;
            deleteGoal(user.id, goal.id).then(({ success }) => success && loadGoals());
          },
        },
      ]
    );
  };

  if (loading && goals.length === 0) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.tint]} />}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {t('goals_subtitle')}
        </Text>

        <View style={styles.chipRow}>
          <Pressable
            style={[styles.chip, filterPeriod === 'all' && { backgroundColor: colors.tint }, { borderColor: colors.border }]}
            onPress={() => setFilterPeriod('all')}
          >
            <Text style={[styles.chipText, { color: filterPeriod === 'all' ? '#fff' : colors.text }]}>{t('goals_filter_all')}</Text>
          </Pressable>
          {PERIOD_OPTIONS.map((opt) => (
            <Pressable
              key={opt.type}
              style={[styles.chip, filterPeriod === opt.type && { backgroundColor: colors.tint }, { borderColor: colors.border }]}
              onPress={() => setFilterPeriod(opt.type)}
            >
              <Text style={[styles.chipText, { color: filterPeriod === opt.type ? '#fff' : colors.text }]}>{t(`goals_period_${opt.type}`)}</Text>
            </Pressable>
          ))}
        </View>

        {filteredGoals.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={styles.emptyEmoji}>🎯</Text>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('goals_empty_title')}</Text>
            <Text style={[styles.emptyHint, { color: colors.textSecondary }]}>{t('goals_empty_hint')}</Text>
            <Pressable style={[styles.emptyBtn, { backgroundColor: colors.tint }]} onPress={openAdd}>
              <Text style={styles.emptyBtnText}>{t('goals_add_first')}</Text>
            </Pressable>
            <Pressable style={styles.akiliHint} onPress={() => router.push('/(tabs)/chat')}>
              <Text style={[styles.akiliHintText, { color: colors.tint }]}>{t('goals_ask_akili')}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {activeGoals.length > 0 && (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('goals_active')}</Text>
                {activeGoals.map((goal) => (
                  <GoalCard
                    key={goal.id}
                    goal={goal}
                    colors={colors}
                    periodLabel={periodLabel(goal.period_type, goal.period_value)}
                    t={t}
                    onComplete={() => handleComplete(goal)}
                    onDelete={() => handleDelete(goal)}
                    onEdit={() => openEdit(goal)}
                    onAddSavings={() => setAddSavingsGoal(goal)}
                  />
                ))}
              </View>
            )}
            {completedGoals.length > 0 && (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('goals_completed')} ✓</Text>
                {completedGoals.map((goal) => (
                  <GoalCard
                    key={goal.id}
                    goal={goal}
                    colors={colors}
                    periodLabel={periodLabel(goal.period_type, goal.period_value)}
                    t={t}
                    onComplete={() => {}}
                    onReactivate={() => handleReactivate(goal)}
                    onDelete={() => handleDelete(goal)}
                    onEdit={() => openEdit(goal)}
                    completed
                  />
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      <Pressable style={[styles.fab, { backgroundColor: colors.tint }]} onPress={openAdd}>
        <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} tintColor="#fff" size={26} />
      </Pressable>

      <Modal visible={addModalVisible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setAddModalVisible(false)}>
        <SafeAreaView style={[styles.modal, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingGoal ? t('goals_edit') : t('goals_add')}
            </Text>
            <Pressable onPress={() => setAddModalVisible(false)}>
              <Text style={[styles.modalCancel, { color: colors.textSecondary }]}>{t('cancel')}</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t('goals_title_label')} *</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder={t('goals_title_placeholder')}
              placeholderTextColor={colors.textSecondary}
              value={formTitle}
              onChangeText={setFormTitle}
            />
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t('goals_description')}</Text>
            <TextInput
              style={[styles.input, styles.inputMultiline, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder={t('goals_description_placeholder')}
              placeholderTextColor={colors.textSecondary}
              value={formDescription}
              onChangeText={setFormDescription}
              multiline
              numberOfLines={2}
            />
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t('goals_due_date')}</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textSecondary}
              value={formDueDate}
              onChangeText={setFormDueDate}
            />
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t('goals_link_account')}</Text>
            <View style={styles.pickerRow}>
              <Pressable
                style={[styles.pickerChip, !formBankAccountId && { backgroundColor: colors.tint, borderColor: colors.tint }, { borderColor: colors.border }]}
                onPress={() => setFormBankAccountId(null)}
              >
                <Text style={[styles.pickerChipText, { color: !formBankAccountId ? '#fff' : colors.text }]}>{t('goals_no_link')}</Text>
              </Pressable>
              {accounts.map((acc) => (
                <Pressable
                  key={acc.id}
                  style={[styles.pickerChip, formBankAccountId === acc.id && { backgroundColor: colors.tint, borderColor: colors.tint }, { borderColor: colors.border }]}
                  onPress={() => setFormBankAccountId(acc.id)}
                >
                  <Text style={[styles.pickerChipText, { color: formBankAccountId === acc.id ? '#fff' : colors.text }]} numberOfLines={1}>{acc.name}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t('goals_link_budget')}</Text>
            <View style={styles.pickerRow}>
              <Pressable
                style={[styles.pickerChip, !formBudgetId && { backgroundColor: colors.tint, borderColor: colors.tint }, { borderColor: colors.border }]}
                onPress={() => setFormBudgetId(null)}
              >
                <Text style={[styles.pickerChipText, { color: !formBudgetId ? '#fff' : colors.text }]}>{t('goals_no_link')}</Text>
              </Pressable>
              {budgets.map((b) => (
                <Pressable
                  key={b.id}
                  style={[styles.pickerChip, formBudgetId === b.id && { backgroundColor: colors.tint, borderColor: colors.tint }, { borderColor: colors.border }]}
                  onPress={() => setFormBudgetId(b.id)}
                >
                  <Text style={[styles.pickerChipText, { color: formBudgetId === b.id ? '#fff' : colors.text }]} numberOfLines={1}>{b.name}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t('goals_monthly_savings')}</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder={t('goals_monthly_savings_hint')}
              placeholderTextColor={colors.textSecondary}
              value={formMonthlySavingsTarget}
              onChangeText={setFormMonthlySavingsTarget}
              keyboardType="decimal-pad"
            />
            <View style={[styles.reminderRow, { borderColor: colors.border }]}>
              <Text style={[styles.reminderLabel, { color: colors.text }]}>{t('goals_reminder_enabled')}</Text>
              <Switch value={formReminderEnabled} onValueChange={setFormReminderEnabled} trackColor={{ false: colors.border, true: colors.tint + '80' }} thumbColor={formReminderEnabled ? colors.tint : '#f4f3f4'} />
            </View>
            {formReminderEnabled && (
              <>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t('goals_reminder_days')}</Text>
                <TextInput
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                  placeholder="1"
                  placeholderTextColor={colors.textSecondary}
                  value={formReminderDaysBefore}
                  onChangeText={setFormReminderDaysBefore}
                  keyboardType="number-pad"
                />
              </>
            )}
            {!editingGoal && (
              <>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t('goals_period_type')}</Text>
                <View style={styles.periodRow}>
                  {PERIOD_OPTIONS.map((opt) => (
                    <Pressable
                      key={opt.type}
                      style={[styles.periodChip, formPeriodType === opt.type && { backgroundColor: colors.tint }, { borderColor: colors.border }]}
                      onPress={() => setFormPeriodType(opt.type)}
                    >
                      <Text style={[styles.periodChipText, { color: formPeriodType === opt.type ? '#fff' : colors.text }]}>{t(`goals_period_${opt.type}`)}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t('goals_category')}</Text>
                <View style={styles.categoryWrap}>
                  {CATEGORIES.map((c) => (
                    <Pressable
                      key={c.value}
                      style={[styles.categoryChip, formCategory === c.value && { backgroundColor: colors.tintMuted ?? colors.tint + '30', borderColor: colors.tint }, { borderColor: colors.border }]}
                      onPress={() => setFormCategory(formCategory === c.value ? null : c.value)}
                    >
                      <Text style={styles.categoryEmoji}>{c.emoji}</Text>
                      <Text style={[styles.categoryText, { color: colors.text }]} numberOfLines={1}>{t(c.labelKey)}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t('goals_target_amount')}</Text>
                <TextInput
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                  placeholder="0"
                  placeholderTextColor={colors.textSecondary}
                  value={formTargetAmount}
                  onChangeText={setFormTargetAmount}
                  keyboardType="decimal-pad"
                />
              </>
            )}
            {error ? <Text style={styles.formError}>{error}</Text> : null}
          </ScrollView>
          <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
            <Pressable style={[styles.saveBtn, { backgroundColor: saving ? colors.border : colors.tint }]} onPress={saveGoal} disabled={saving}>
              <Text style={styles.saveBtnText}>{saving ? t('saving') : t('save')}</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>

      <Modal visible={!!addSavingsGoal} animationType="slide" transparent onRequestClose={() => setAddSavingsGoal(null)}>
        <Pressable style={styles.overlay} onPress={() => setAddSavingsGoal(null)}>
          <Pressable style={[styles.addSavingsModal, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={(e) => e.stopPropagation()}>
            <Text style={[styles.addSavingsTitle, { color: colors.text }]}>{addSavingsGoal?.title}</Text>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t('goals_add_savings')}</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
              placeholder="0"
              placeholderTextColor={colors.textSecondary}
              value={addSavingsAmount}
              onChangeText={setAddSavingsAmount}
              keyboardType="decimal-pad"
            />
            <View style={styles.addSavingsRow}>
              <Pressable style={[styles.addSavingsBtn, { backgroundColor: colors.border }]} onPress={() => setAddSavingsGoal(null)}>
                <Text style={[styles.addSavingsBtnText, { color: colors.text }]}>{t('cancel')}</Text>
              </Pressable>
              <Pressable
                style={[styles.addSavingsBtn, { backgroundColor: colors.tint }]}
                onPress={async () => {
                  const amt = parseFloat(addSavingsAmount);
                  if (!addSavingsGoal || !user?.id || !amt || amt <= 0) return;
                  const { success, error: err } = await addGoalProgress(user.id, addSavingsGoal.id, amt);
                  setAddSavingsGoal(null);
                  setAddSavingsAmount('');
                  if (success) {
                    const updated = await listGoals(user.id);
                    const g = updated.find((x) => x.id === addSavingsGoal.id);
                    if (g) {
                      const next = getNextMilestone(g);
                      if (next) {
                        setMilestoneGoal(g);
                        setMilestonePct(next);
                      }
                    }
                    loadGoals();
                  } else if (err) Alert.alert(t('error'), err);
                }}
              >
                <Text style={styles.addSavingsBtnText}>{t('add')}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={!!milestoneGoal && milestonePct != null} animationType="fade" transparent onRequestClose={() => { setMilestoneGoal(null); setMilestonePct(null); }}>
        <Pressable style={styles.overlay} onPress={() => { setMilestoneGoal(null); setMilestonePct(null); }}>
          <Pressable style={[styles.milestoneModal, { backgroundColor: colors.card, borderColor: colors.tint }]} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.milestoneEmoji}>{milestonePct === 100 ? '🏆' : milestonePct === 75 ? '🔥' : milestonePct === 50 ? '🎉' : '🎯'}</Text>
            <Text style={[styles.milestoneTitle, { color: colors.text }]}>{t('goals_milestone_celebrate')}</Text>
            <Text style={[styles.milestoneSubtitle, { color: colors.textSecondary }]}>
              {milestonePct === 25 && (t('goals_milestone_25') ?? '25% reached!')}
              {milestonePct === 50 && t('goals_milestone_50')}
              {milestonePct === 75 && t('goals_milestone_75')}
              {milestonePct === 100 && t('goals_milestone_100')}
            </Text>
            <Pressable
              style={[styles.milestoneBtn, { backgroundColor: colors.tint }]}
              onPress={async () => {
                if (!milestoneGoal || !user?.id || milestonePct == null) return;
                await celebrateMilestone(user.id, milestoneGoal.id, milestonePct);
                setMilestoneGoal(null);
                setMilestonePct(null);
                loadGoals();
              }}
            >
              <Text style={styles.milestoneBtnText}>{t('done')}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function GoalCard({
  goal,
  colors,
  periodLabel: periodLabelStr,
  t,
  onComplete,
  onReactivate,
  onDelete,
  onEdit,
  onAddSavings,
  completed = false,
}: {
  goal: Goal;
  colors: Record<string, string>;
  periodLabel: string;
  t: (key: string) => string;
  onComplete: () => void;
  onReactivate?: () => void;
  onDelete: () => void;
  onEdit: () => void;
  onAddSavings?: () => void;
  completed?: boolean;
}) {
  const categoryEmoji = CATEGORIES.find((c) => c.value === goal.category)?.emoji ?? '✨';
  const pct = goalProgressPct(goal);
  const days = daysUntilDue(goal.due_date);
  const monthsLeft = monthsToGoal(goal);
  const cur = Number(goal.current_amount ?? 0);
  const target = goal.target_amount;

  return (
    <Pressable
      style={[styles.goalCard, { backgroundColor: colors.card, borderColor: colors.border }, completed && styles.goalCardCompleted]}
      onPress={onEdit}
    >
      <View style={styles.goalRow}>
        {!completed && (
          <Pressable onPress={onComplete} style={[styles.checkWrap, { borderColor: colors.tint }]}>
            <Text style={[styles.checkEmpty, { color: colors.tint }]}>○</Text>
          </Pressable>
        )}
        {completed && onReactivate && (
          <Pressable onPress={(e) => { e.stopPropagation(); onReactivate(); }} style={[styles.checkDone, { backgroundColor: colors.positive ?? '#22c55e' }]}>
            <Text style={styles.checkDoneText}>✓</Text>
          </Pressable>
        )}
        <View style={styles.goalBody}>
          <Text style={[styles.goalTitle, { color: colors.text }, completed && styles.goalTitleStrike]} numberOfLines={2}>{goal.title}</Text>
          <View style={styles.goalMeta}>
            <Text style={[styles.goalPeriod, { color: colors.textSecondary }]}>{categoryEmoji} {periodLabelStr}</Text>
            {target != null && (
              <Text style={[styles.goalAmount, { color: colors.tint }]}>{goal.currency ?? 'USD'} {Number(target).toLocaleString()}</Text>
            )}
          </View>
          {!completed && target != null && target > 0 && (
            <View style={styles.goalProgressWrap}>
              <View style={[styles.progressBar, { backgroundColor: colors.border }]}>
                <View style={[styles.progressFill, { backgroundColor: colors.tint, width: `${Math.min(100, pct ?? 0)}%` }]} />
              </View>
              <View style={styles.goalProgressMeta}>
                <Text style={[styles.goalSaved, { color: colors.textSecondary }]}>
                  {t('goals_saved_amount')}: {goal.currency ?? 'USD'} {cur.toLocaleString()} ({pct ?? 0}%)
                </Text>
                {days != null && <Text style={[styles.goalCountdown, { color: days < 0 ? '#ef4444' : colors.textSecondary }]}>{t('goals_countdown')}: {days}</Text>}
                {goal.monthly_savings_target != null && goal.monthly_savings_target > 0 && (
                  <Text style={[styles.goalMonthly, { color: colors.tint }]}>{goal.currency ?? 'USD'} {Number(goal.monthly_savings_target).toLocaleString()}/mo</Text>
                )}
              </View>
              {onAddSavings && (
                <Pressable style={[styles.addSavingsChip, { backgroundColor: colors.tint }]} onPress={(e) => { e.stopPropagation(); onAddSavings(); }}>
                  <Text style={styles.addSavingsChipText}>{t('goals_add_savings')}</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
        <Pressable onPress={(e) => { e.stopPropagation(); onDelete(); }} style={styles.deleteBtn} hitSlop={12}>
          <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={colors.textSecondary} size={20} />
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: 20, paddingBottom: 100 },
  subtitle: { fontSize: 14, marginBottom: 16 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 24 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  chipText: { fontSize: 14, fontWeight: '600' },
  emptyCard: {
    borderRadius: 20, borderWidth: 1, padding: 32, alignItems: 'center',
  },
  emptyEmoji: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  emptyHint: { fontSize: 14, textAlign: 'center', marginBottom: 20 },
  emptyBtn: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: 14, marginBottom: 12 },
  emptyBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  akiliHint: { paddingVertical: 8 },
  akiliHintText: { fontSize: 14, fontWeight: '600' },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 10 },
  goalCard: { borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 10 },
  goalCardCompleted: { opacity: 0.85 },
  goalRow: { flexDirection: 'row', alignItems: 'center' },
  checkWrap: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, marginRight: 12, alignItems: 'center', justifyContent: 'center' },
  checkDone: { width: 26, height: 26, borderRadius: 13, marginRight: 12, alignItems: 'center', justifyContent: 'center' },
  checkDoneText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  checkEmpty: { fontSize: 16, fontWeight: '700' },
  goalBody: { flex: 1, minWidth: 0 },
  goalTitle: { fontSize: 16, fontWeight: '700' },
  goalTitleStrike: { textDecorationLine: 'line-through', opacity: 0.8 },
  goalMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  goalPeriod: { fontSize: 13 },
  goalAmount: { fontSize: 13, fontWeight: '600' },
  goalProgressWrap: { marginTop: 10 },
  goalProgressMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 6 },
  goalSaved: { fontSize: 12 },
  goalCountdown: { fontSize: 12 },
  goalMonthly: { fontSize: 12, fontWeight: '600' },
  deleteBtn: { padding: 8 },
  fab: {
    position: 'absolute', bottom: 24, right: 20, width: 56, height: 56, borderRadius: 28,
    alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 8,
  },
  modal: { flex: 1 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1 },
  modalTitle: { fontSize: 18, fontWeight: '700' },
  modalCancel: { fontSize: 16 },
  modalBody: { flex: 1, padding: 20 },
  fieldLabel: { fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 12 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  inputMultiline: { minHeight: 72, textAlignVertical: 'top' },
  periodRow: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  periodChip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  periodChipText: { fontSize: 14, fontWeight: '600' },
  categoryWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1 },
  categoryEmoji: { fontSize: 16 },
  categoryText: { fontSize: 13, fontWeight: '600', maxWidth: 80 },
  formError: { color: '#ef4444', marginTop: 12, fontSize: 14 },
  modalFooter: { padding: 20, borderTopWidth: 1 },
  saveBtn: { borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  pickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pickerChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  pickerChipText: { fontSize: 13, fontWeight: '600' },
  reminderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, marginTop: 12 },
  reminderLabel: { fontSize: 14, fontWeight: '600' },
  goalProgressWrap: { marginTop: 10 },
  progressBar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  goalProgressMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  goalSaved: { fontSize: 12 },
  goalCountdown: { fontSize: 12 },
  goalMonthly: { fontSize: 12, fontWeight: '600' },
  addSavingsChip: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, marginTop: 8 },
  addSavingsChipText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  addSavingsModal: { width: '100%', maxWidth: 340, borderRadius: 20, padding: 24, borderWidth: 1 },
  addSavingsTitle: { fontSize: 18, fontWeight: '700', marginBottom: 16 },
  addSavingsRow: { flexDirection: 'row', gap: 12, marginTop: 20 },
  addSavingsBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  addSavingsBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  milestoneModal: { width: '100%', maxWidth: 300, borderRadius: 20, padding: 28, borderWidth: 2, alignItems: 'center' },
  milestoneEmoji: { fontSize: 56, marginBottom: 12 },
  milestoneTitle: { fontSize: 20, fontWeight: '700', marginBottom: 6 },
  milestoneSubtitle: { fontSize: 15, marginBottom: 20, textAlign: 'center' },
  milestoneBtn: { paddingHorizontal: 24, paddingVertical: 14, borderRadius: 12 },
  milestoneBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
