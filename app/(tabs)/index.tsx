import { useRouter, useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, Pressable, View, Text } from 'react-native';
import DraggableFlatList, {
  ScaleDecorator,
  type RenderItemParams,
} from 'react-native-draggable-flatlist';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTourTarget } from '@/contexts/TourContext';
import { listWidgets, deleteWidget, reorderWidgets, updateWidgetConfig } from '@/lib/dashboard';
import { getHomeInsights, type HomeInsightsData } from '@/lib/homeInsights';
import { useSubscription } from '@/contexts/SubscriptionContext';
import { supabase } from '@/lib/supabase';
import type { DashboardWidget, BankAccount } from '@/types/database';
import { DashboardWidgetRenderer } from '@/components/widgets';
import StockTicker from '@/components/StockTicker';

export default function HomeScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();

  const ACTIONS = [
    { labelKey: 'home_action_budget' as const, route: '/(tabs)/budget', emoji: '📊' },
    { labelKey: 'home_action_invest' as const, route: '/(tabs)/invest', emoji: '📈' },
    { labelKey: 'home_action_accounts' as const, route: '/(tabs)/accounts', emoji: '🏦' },
    { labelKey: 'home_action_chat' as const, route: '/(tabs)/chat', emoji: '✨' },
    { labelKey: 'home_action_record_expense' as const, route: '/(tabs)/accounts', emoji: '💸', params: '?open=record' },
    { labelKey: 'tab_reports' as const, route: '/(tabs)/reports', emoji: '📋' },
    { labelKey: 'tab_more' as const, route: '/(tabs)/more', emoji: '⋯' },
  ];
  const [widgets, setWidgets] = useState<DashboardWidget[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [insights, setInsights] = useState<HomeInsightsData | null>(null);
  const { isPremium, interval } = useSubscription();

  const loadWidgets = useCallback(async () => {
    if (!user?.id) return;
    const list = await listWidgets(user.id);
    setWidgets(list);
  }, [user?.id]);

  const loadAccounts = useCallback(async () => {
    if (!user?.id) return;
    const { data } = await (supabase as any).from('bank_accounts').select('*').eq('user_id', user.id);
    setAccounts((data ?? []) as BankAccount[]);
  }, [user?.id]);

  const loadHomeInsights = useCallback(async () => {
    if (!user?.id) return;
    const cur = profile?.currency ?? 'USD';
    try {
      const data = await getHomeInsights(user.id, cur);
      setInsights(data);
    } catch {
      setInsights(null);
    }
  }, [user?.id, profile?.currency]);

  useFocusEffect(useCallback(() => {
    loadWidgets();
    loadAccounts();
    loadHomeInsights();
  }, [loadWidgets, loadAccounts, loadHomeInsights]));

  const handleRemoveWidget = useCallback(async (id: string) => {
    await deleteWidget(id);
    loadWidgets();
  }, [loadWidgets]);

  const handleUpdateWidgetConfig = useCallback(async (id: string, config: Record<string, unknown>) => {
    if (!user?.id) return;
    const ok = await updateWidgetConfig(user.id, id, config);
    if (ok) loadWidgets();
  }, [user?.id, loadWidgets]);

  const displayName = profile?.full_name?.split(' ')[0] || user?.email?.split('@')[0] || 'there';
  const currency = profile?.currency ?? 'USD';
  const monthlyIncome = profile?.monthly_income ?? 0;
  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('home_greeting_morning') : hour < 17 ? t('home_greeting_afternoon') : t('home_greeting_evening');

  const heroRef = useRef<View>(null);
  const avatarRef = useRef<View>(null);
  useTourTarget('home', heroRef as any);
  useTourTarget('settings', avatarRef as any);

  const renderListHeader = () => (
    <>
      {/* ── Header ── */}
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.greeting, { color: colors.textSecondary }]}>{greeting},</Text>
          <View style={styles.nameRow}>
            <Text style={[styles.name, { color: colors.text }]}>{displayName} 👋</Text>
            <View style={[styles.planBadge, { backgroundColor: isPremium ? (colors.tint ?? '#0D9488') : colors.border }]}>
              <Text style={[styles.planBadgeText, { color: isPremium ? '#fff' : colors.textSecondary }]}>
                {isPremium
                  ? interval === 'annually' ? 'Premium Yearly' : 'Premium Monthly'
                  : t('plan_free')}
              </Text>
            </View>
          </View>
        </View>
        <Pressable
          ref={avatarRef}
          style={[styles.avatarBtn, { backgroundColor: colors.tint }]}
          onPress={() => router.push('/modal')}>
          <Text style={styles.avatarText}>
            {(profile?.full_name || user?.email || 'U')[0].toUpperCase()}
          </Text>
        </Pressable>
      </View>

      {/* ── Hero balance card ── */}
      <View ref={heroRef} style={[styles.heroCard, { backgroundColor: colors.hero }]}>
        <Text style={[styles.heroLabel, { color: colors.heroText, opacity: 0.75 }]}>{t('home_total_balance')}</Text>
        <Text style={[styles.heroAmount, { color: colors.heroText }]} numberOfLines={1} ellipsizeMode="tail">
          {currency} {totalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </Text>
        <View style={styles.heroStats}>
          <View style={styles.heroStat}>
            <Text style={[styles.heroStatLabel, { color: colors.heroText, opacity: 0.7 }]}>{t('home_monthly_income')}</Text>
            <Text style={[styles.heroStatValue, { color: colors.heroText }]} numberOfLines={1} ellipsizeMode="tail">
              {currency} {Number(monthlyIncome).toLocaleString()}
            </Text>
          </View>
          <View style={[styles.heroStatDivider, { backgroundColor: colors.heroText, opacity: 0.2 }]} />
          <View style={styles.heroStat}>
            <Text style={[styles.heroStatLabel, { color: colors.heroText, opacity: 0.7 }]}>{t('home_accounts')}</Text>
            <Text style={[styles.heroStatValue, { color: colors.heroText }]}>{accounts.length}</Text>
          </View>
        </View>
        <Pressable
          style={[styles.heroManageBtn, { backgroundColor: 'rgba(255,255,255,0.15)' }]}
          onPress={() => router.push('/(tabs)/accounts')}>
          <Text style={[styles.heroManageText, { color: colors.heroText }]}>Manage accounts →</Text>
        </Pressable>
      </View>

      {/* ── Financial health score ── */}
      {insights && (
        <View style={[styles.healthCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.healthHeader}>
            <Text style={[styles.healthLabel, { color: colors.textSecondary }]}>{t('home_health_score')}</Text>
            <View style={[styles.healthScoreBadge, {
              backgroundColor: insights.healthLabel === 'excellent' ? colors.positive
                : insights.healthLabel === 'good' ? colors.tint
                : insights.healthLabel === 'fair' ? colors.warning
                : colors.negativeMuted,
            }]}>
              <Text style={styles.healthScoreText}>{insights.healthScore}</Text>
            </View>
          </View>
          <Text style={[styles.healthHint, { color: colors.textSecondary }]}>
            {t(`home_health_${insights.healthLabel}`)}
          </Text>
          {insights.budgetStreak >= 2 && (
            <Text style={[styles.healthStreak, { color: colors.positive }]}>
              🔥 {t('home_streak')}: {insights.budgetStreak}
            </Text>
          )}
        </View>
      )}

      {/* ── Proactive insight ── */}
      {insights && insights.insights.length > 0 && (
        <Pressable
          style={[styles.insightCard, { backgroundColor: colors.tintMuted, borderColor: colors.tint }]}
          onPress={() => router.push('/(tabs)/chat')}>
          <Text style={styles.insightEmoji}>✨</Text>
          <Text style={[styles.insightText, { color: colors.text }]}>{insights.insights[0]}</Text>
          <Text style={[styles.insightLink, { color: colors.tint }]}>Ask Akili →</Text>
        </Pressable>
      )}

      {/* ── Quick actions 2×2 grid ── */}
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('home_quick_actions')}</Text>
      <View style={styles.actionGrid}>
        {ACTIONS.map((a) => (
          <Pressable
            key={a.labelKey}
            style={[styles.actionTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push(((a as any).params ? (a.route + (a as any).params) : a.route) as any)}>
            <View style={[styles.actionIconWrap, { backgroundColor: colors.tintMuted }]}>
              <Text style={styles.actionEmoji}>{a.emoji}</Text>
            </View>
            <Text style={[styles.actionLabel, { color: colors.text }]}>{t(a.labelKey)}</Text>
          </Pressable>
        ))}
      </View>

      {/* ── Market ticker ── */}
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('home_market')}</Text>
      <View style={[styles.tickerCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <StockTicker compact />
      </View>

      {/* ── Dashboard widgets ── */}
      <View style={styles.widgetHeader}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Dashboard</Text>
        <Pressable onPress={() => router.push('/(tabs)/chat')}>
          <Text style={[styles.addWidgetLink, { color: colors.tint }]}>+ {t('add')}</Text>
        </Pressable>
      </View>

      {widgets.length === 0 && (
        <Pressable
          style={[styles.emptyWidgetCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => router.push('/(tabs)/chat')}>
          <Text style={styles.emptyWidgetEmoji}>✨</Text>
          <Text style={[styles.emptyWidgetTitle, { color: colors.text }]}>{t('home_dashboard_empty')}</Text>
          <Text style={[styles.emptyWidgetSub, { color: colors.textSecondary }]}>
            {t('home_dashboard_hint')}
          </Text>
        </Pressable>
      )}
    </>
  );

  const renderWidgetItem = useCallback(
    ({ item, drag }: RenderItemParams<DashboardWidget>) => (
      <ScaleDecorator>
        <Pressable
          onLongPress={drag}
          style={styles.widgetRow}
          delayLongPress={200}>
          <DashboardWidgetRenderer
            widget={item}
            userId={user!.id}
            colors={colors}
            currency={currency}
            monthlyIncome={monthlyIncome}
            onRemove={handleRemoveWidget}
            onUpdateConfig={handleUpdateWidgetConfig}
          />
        </Pressable>
      </ScaleDecorator>
    ),
    [user?.id, colors, currency, monthlyIncome, handleRemoveWidget, handleUpdateWidgetConfig]
  );

  const handleDragEnd = useCallback(
    async ({ data }: { data: DashboardWidget[] }) => {
      setWidgets(data);
      if (user?.id) await reorderWidgets(user.id, data.map((w) => w.id));
    },
    [user?.id]
  );

  return (
    <DraggableFlatList
      data={widgets}
      keyExtractor={(w) => w.id}
      renderItem={renderWidgetItem}
      ListHeaderComponent={renderListHeader}
      onDragEnd={handleDragEnd}
      activationDistance={10}
      containerStyle={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    />
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingBottom: 40 },

  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 20,
  },
  greeting: { fontSize: 14, fontWeight: '500' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, flexWrap: 'wrap' },
  name: { fontSize: 22, fontWeight: '700' },
  planBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  planBadgeText: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  avatarBtn: {
    width: 42, height: 42, borderRadius: 21,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontSize: 17, fontWeight: '700' },

  heroCard: {
    marginHorizontal: 20,
    borderRadius: 24,
    padding: 24,
    marginBottom: 28,
    overflow: 'hidden',
  },
  heroLabel: { fontSize: 13, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 6 },
  heroAmount: { fontSize: 32, fontWeight: '800', letterSpacing: -1, marginBottom: 20 },
  heroStats: { flexDirection: 'row', alignItems: 'center', marginBottom: 20, minWidth: 0 },
  heroStat: { flex: 1, minWidth: 0 },
  heroStatLabel: { fontSize: 12, fontWeight: '500', marginBottom: 4 },
  heroStatValue: { fontSize: 14, fontWeight: '700' },
  heroStatDivider: { width: 1, height: 36, marginHorizontal: 16 },
  heroManageBtn: { borderRadius: 12, paddingVertical: 10, paddingHorizontal: 16, alignSelf: 'flex-start' },
  heroManageText: { fontSize: 14, fontWeight: '600' },

  healthCard: {
    marginHorizontal: 20,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  healthHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%' },
  healthLabel: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  healthScoreBadge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  healthScoreText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  healthHint: { fontSize: 13, flex: 1 },
  healthStreak: { fontSize: 12, fontWeight: '600', width: '100%' },

  insightCard: {
    marginHorizontal: 20,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  insightEmoji: { fontSize: 22 },
  insightText: { flex: 1, fontSize: 14, lineHeight: 20 },
  insightLink: { fontSize: 13, fontWeight: '600' },

  sectionTitle: { fontSize: 18, fontWeight: '700', paddingHorizontal: 20, marginBottom: 12 },

  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 14,
    gap: 12,
    marginBottom: 28,
  },
  actionTile: {
    width: '46%',
    flexGrow: 1,
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    alignItems: 'flex-start',
    gap: 12,
  },
  actionIconWrap: {
    width: 44, height: 44, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  actionEmoji: { fontSize: 22 },
  actionLabel: { fontSize: 15, fontWeight: '600' },

  tickerCard: {
    marginHorizontal: 20,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 10,
    overflow: 'hidden',
    marginBottom: 28,
  },

  widgetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  widgetRow: { paddingHorizontal: 20, marginBottom: 12 },
  addWidgetLink: { fontSize: 14, fontWeight: '600' },

  emptyWidgetCard: {
    marginHorizontal: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderStyle: 'dashed',
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyWidgetEmoji: { fontSize: 32, marginBottom: 4 },
  emptyWidgetTitle: { fontSize: 16, fontWeight: '600' },
  emptyWidgetSub: { fontSize: 13, textAlign: 'center', lineHeight: 20 },
});
