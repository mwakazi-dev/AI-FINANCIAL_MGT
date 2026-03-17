import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, Pressable } from 'react-native';
import { SymbolView } from 'expo-symbols';
import Svg, { Circle } from 'react-native-svg';
import { supabase } from '@/lib/supabase';
import type { DashboardWidget } from '@/types/database';
import type { Budget, BudgetCategory } from '@/types/database';
import type { WidgetDisplayType } from '@/lib/dashboard';

type Colors = Record<string, string>;

const DISPLAY_OPTIONS: { value: WidgetDisplayType; label: string; icon: string }[] = [
  { value: 'bar', label: 'Bar', icon: '▬' },
  { value: 'ring', label: 'Ring', icon: '◐' },
];

export default function BudgetProgressWidget({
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
  const [budget, setBudget] = useState<Budget | null>(null);
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const config = (widget.config as { budget_id?: string; display?: WidgetDisplayType }) ?? {};
  const display = config.display ?? 'bar';

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (config.budget_id) {
        const { data: b } = await supabase.from('budgets').select('*').eq('id', config.budget_id).eq('user_id', userId).single();
        const budget = b as Budget | null;
        if (!cancelled) setBudget(budget ?? null);
        if (budget && !cancelled) {
          const { data: cats } = await supabase.from('budget_categories').select('*').eq('budget_id', budget.id);
          if (!cancelled) setCategories((cats ?? []) as BudgetCategory[]);
        }
      } else {
        const { data: budgets } = await supabase
          .from('budgets')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1);
        const b = (budgets?.[0] as Budget | undefined) ?? null;
        if (!cancelled) setBudget(b ?? null);
        if (b?.id && !cancelled) {
          const { data: cats } = await supabase.from('budget_categories').select('*').eq('budget_id', b.id);
          if (!cancelled) setCategories((cats ?? []) as BudgetCategory[]);
        }
      }
    })().finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, config.budget_id]);

  if (loading) {
    return (
      <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Budget progress</Text>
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

  if (!budget) {
    return (
      <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Budget progress</Text>
          {onRemove && (
            <Pressable onPress={onRemove} hitSlop={8}>
              <SymbolView name={{ ios: 'xmark.circle.fill', android: 'close', web: 'close' }} tintColor={colors.textSecondary} size={20} />
            </Pressable>
          )}
        </View>
        <Text style={[styles.empty, { color: colors.textSecondary }]}>No budget yet. Create one in the Budget tab.</Text>
      </View>
    );
  }

  const totalSpent = categories.reduce((s, c) => s + c.spent_amount, 0);
  const totalPlanned = budget.total_amount;
  const pct = totalPlanned > 0 ? Math.min((totalSpent / totalPlanned) * 100, 100) : 0;
  const over = totalSpent > totalPlanned;

  const cycleDisplay = () => {
    const idx = DISPLAY_OPTIONS.findIndex((d) => d.value === display);
    const next = DISPLAY_OPTIONS[(idx + 1) % DISPLAY_OPTIONS.length];
    onUpdateConfig?.({ ...config, display: next.value });
  };

  const size = 80;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;

  return (
    <View style={[styles.wrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>{budget.name}</Text>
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
      {display === 'bar' && (
        <>
          <View style={[styles.barBg, { backgroundColor: colors.border }]}>
            <View
              style={[
                styles.barFill,
                {
                  width: `${pct}%`,
                  backgroundColor: over ? colors.negative : colors.tint,
                },
              ]}
            />
          </View>
          <Text style={[styles.summary, { color: colors.textSecondary }]}>
            {currency} {totalSpent.toLocaleString()} / {totalPlanned.toLocaleString()} ({pct.toFixed(0)}%)
          </Text>
        </>
      )}
      {display === 'ring' && (
        <View style={styles.ringContainer}>
          <View style={{ width: size, height: size, position: 'relative' }}>
            <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={StyleSheet.absoluteFill}>
              <Circle cx={size/2} cy={size/2} r={r} stroke={colors.border} strokeWidth={stroke} fill="none" />
              <Circle
                cx={size/2}
                cy={size/2}
                r={r}
                stroke={over ? colors.negative : colors.tint}
                strokeWidth={stroke}
                fill="none"
                strokeDasharray={`${dash} ${circ}`}
                strokeLinecap="round"
                transform={`rotate(-90 ${size/2} ${size/2})`}
              />
            </Svg>
            <View style={[styles.ringCenter, { width: size, height: size }]}>
              <Text style={[styles.ringPct, { color: over ? colors.negative : colors.tint }]}>{pct.toFixed(0)}%</Text>
            </View>
          </View>
          <Text style={[styles.summary, { color: colors.textSecondary, marginTop: 8 }]}>
            {currency} {totalSpent.toLocaleString()} / {totalPlanned.toLocaleString()}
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
  empty: { fontSize: 14 },
  barBg: { height: 10, borderRadius: 5, overflow: 'hidden', marginBottom: 8 },
  barFill: { height: '100%', borderRadius: 5 },
  summary: { fontSize: 14 },
  ringContainer: { alignItems: 'center', position: 'relative' },
  ringCenter: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center' },
  ringPct: { fontSize: 18, fontWeight: '800' },
});
