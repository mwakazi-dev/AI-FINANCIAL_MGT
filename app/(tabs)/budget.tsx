import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { View, Text } from '@/components/Themed';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { getBudgetInsights, type BudgetInsight } from '@/lib/ai';
import type { Budget as BudgetType, BudgetCategory } from '@/types/database';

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

  const income = profile?.monthly_income ?? 0;
  const currency = profile?.currency ?? 'USD';

  const loadBudgets = useCallback(async () => {
    if (!user?.id) return;
    const { data } = await supabase
      .from('budgets')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    const list = (data ?? []) as BudgetType[];
    setBudgets(list);
    // Use functional update so we only auto-select the first budget once;
    // subsequent loads (from useFocusEffect) keep the current selection.
    setSelectedBudgetId((prev) => prev ?? list[0]?.id ?? null);
    setLoading(false);
  }, [user?.id]);

  const loadCategories = useCallback(async () => {
    if (!selectedBudgetId) {
      setCategories([]);
      return;
    }
    const { data } = await supabase
      .from('budget_categories')
      .select('*')
      .eq('budget_id', selectedBudgetId)
      .order('planned_amount', { ascending: false });
    setCategories(data ?? []);
  }, [selectedBudgetId]);

  // Reload every time the tab comes into focus so budgets created
  // from the AI chat (or anywhere else) appear immediately.
  useFocusEffect(useCallback(() => {
    loadBudgets();
  }, [loadBudgets]));

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const requestInsight = async () => {
    const cats = categories.map((c) => ({
      name: c.name,
      planned: c.planned_amount,
      spent: c.spent_amount,
    }));
    if (!cats.length) {
      setInsight({
        summary: 'Add categories and amounts to get AI-powered budget insights.',
        suggestions: [
          'Create a budget first (e.g. "March 2025") and add categories like Food, Transport, Savings.',
          'Update spent amounts as you track expenses.',
          'Set your monthly income in profile for better advice.',
        ],
      });
      return;
    }
    setLoadingInsight(true);
    try {
      const result = await getBudgetInsights(income, cats, currency);
      setInsight(result);
    } catch (e) {
      setInsight({
        summary: 'Unable to load AI insights. Check your API key or try again.',
        suggestions: [],
      });
    } finally {
      setLoadingInsight(false);
    }
  };

  const addCategory = async () => {
    if (!selectedBudgetId || !newCategoryName.trim() || !newCategoryAmount.trim()) return;
    const amount = parseFloat(newCategoryAmount);
    if (isNaN(amount) || amount <= 0) return;
    const { error } = await (supabase.from('budget_categories') as any).insert({
      budget_id: selectedBudgetId,
      name: newCategoryName.trim(),
      planned_amount: amount,
      spent_amount: 0,
    });
    if (error) Alert.alert('Error', error.message);
    else {
      setNewCategoryName('');
      setNewCategoryAmount('');
      loadCategories();
    }
  };

  const createBudget = async () => {
    if (!user?.id) return;
    const start = new Date();
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    const { error } = await (supabase.from('budgets') as any).insert({
      user_id: user.id,
      name: `Budget ${start.toLocaleString('default', { month: 'long', year: 'numeric' })}`,
      period: 'monthly',
      total_amount: income || 0,
      start_date: start.toISOString().slice(0, 10),
      end_date: end.toISOString().slice(0, 10),
    });
    if (error) Alert.alert('Error', error.message);
    else loadBudgets();
  };

  const selectedBudget = budgets.find((b) => b.id === selectedBudgetId);

  if (loading && !budgets.length) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}>
      {!budgets.length ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>No budget yet</Text>
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            Create a monthly budget to track spending and get AI insights.
          </Text>
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: colors.tint }]}
            onPress={createBudget}>
            <Text style={styles.primaryBtnText}>Create first budget</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Current budget</Text>
            {budgets.map((b) => (
              <Pressable
                key={b.id}
                style={[
                  styles.budgetChip,
                  {
                    backgroundColor: selectedBudgetId === b.id ? colors.tint + '25' : colors.background,
                    borderColor: colors.border,
                  },
                ]}
                onPress={() => setSelectedBudgetId(b.id)}>
                <Text style={[styles.budgetChipText, { color: colors.text }]}>{b.name}</Text>
              </Pressable>
            ))}
            <Pressable style={[styles.secondaryBtn, { borderColor: colors.tint }]} onPress={createBudget}>
              <Text style={[styles.secondaryBtnText, { color: colors.tint }]}>+ New budget</Text>
            </Pressable>
          </View>

          {selectedBudget && (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Categories</Text>
              {categories.map((c) => (
                <View
                  key={c.id}
                  style={[styles.categoryRow, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.categoryName, { color: colors.text }]}>{c.name}</Text>
                  <Text style={[styles.categoryAmount, { color: colors.textSecondary }]}>
                    {currency} {c.spent_amount.toLocaleString()} / {c.planned_amount.toLocaleString()}
                  </Text>
                </View>
              ))}
              <View style={styles.inputRow}>
                <TextInput
                  style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                  placeholder="Category name"
                  placeholderTextColor={colors.textSecondary}
                  value={newCategoryName}
                  onChangeText={setNewCategoryName}
                />
                <TextInput
                  style={[styles.input, styles.inputAmount, { color: colors.text, borderColor: colors.border }]}
                  placeholder="Amount"
                  placeholderTextColor={colors.textSecondary}
                  value={newCategoryAmount}
                  onChangeText={setNewCategoryAmount}
                  keyboardType="decimal-pad"
                />
              </View>
              <Pressable
                style={[styles.primaryBtn, { backgroundColor: colors.tint }]}
                onPress={addCategory}>
                <Text style={styles.primaryBtnText}>Add category</Text>
              </Pressable>
            </View>
          )}

          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>AI budget insights</Text>
            {loadingInsight ? (
              <ActivityIndicator color={colors.tint} style={styles.loader} />
            ) : insight ? (
              <>
                <Text style={[styles.insightSummary, { color: colors.text }]}>{insight.summary}</Text>
                {insight.riskNote && (
                  <Text style={[styles.riskNote, { color: colors.negative }]}>{insight.riskNote}</Text>
                )}
                {insight.suggestions.map((s, i) => (
                  <Text key={i} style={[styles.suggestion, { color: colors.textSecondary }]}>
                    • {s}
                  </Text>
                ))}
              </>
            ) : null}
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: colors.tint }]}
              onPress={requestInsight}>
              <Text style={styles.primaryBtnText}>
                {insight ? 'Refresh insights' : 'Get AI insights'}
              </Text>
            </Pressable>
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 40 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    marginBottom: 16,
  },
  cardTitle: { fontSize: 18, fontWeight: '600', marginBottom: 12 },
  hint: { fontSize: 14, lineHeight: 22, marginBottom: 16 },
  budgetChip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  budgetChipText: { fontSize: 15 },
  primaryBtn: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  secondaryBtn: {
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    marginTop: 8,
  },
  secondaryBtnText: { fontSize: 15, fontWeight: '600' },
  categoryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  categoryName: { fontSize: 15 },
  categoryAmount: { fontSize: 14 },
  inputRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  inputAmount: { flex: 0.6 },
  loader: { marginVertical: 16 },
  insightSummary: { fontSize: 15, lineHeight: 22, marginBottom: 12 },
  riskNote: { fontSize: 14, marginBottom: 8 },
  suggestion: { fontSize: 14, lineHeight: 20, marginBottom: 4 },
});
