import { useRouter, useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, ScrollView, Pressable, View, Text } from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTourTarget } from '@/contexts/TourContext';
import { listWidgets, deleteWidget } from '@/lib/dashboard';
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
    { labelKey: 'home_action_budget'   as const, route: '/(tabs)/budget',   emoji: '📊' },
    { labelKey: 'home_action_invest'   as const, route: '/(tabs)/invest',   emoji: '📈' },
    { labelKey: 'home_action_accounts' as const, route: '/(tabs)/accounts', emoji: '🏦' },
    { labelKey: 'home_action_chat'     as const, route: '/(tabs)/chat',     emoji: '✨' },
  ];
  const [widgets, setWidgets] = useState<DashboardWidget[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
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

  useFocusEffect(useCallback(() => {
    loadWidgets();
    loadAccounts();
  }, [loadWidgets, loadAccounts]));

  const handleRemoveWidget = useCallback(async (id: string) => {
    await deleteWidget(id);
    loadWidgets();
  }, [loadWidgets]);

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

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>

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

      {/* ── Quick actions 2×2 grid ── */}
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('home_quick_actions')}</Text>
      <View style={styles.actionGrid}>
        {ACTIONS.map((a) => (
          <Pressable
            key={a.labelKey}
            style={[styles.actionTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push(a.route as any)}>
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

      {widgets.length === 0 ? (
        <Pressable
          style={[styles.emptyWidgetCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => router.push('/(tabs)/chat')}>
          <Text style={styles.emptyWidgetEmoji}>✨</Text>
          <Text style={[styles.emptyWidgetTitle, { color: colors.text }]}>{t('home_dashboard_empty')}</Text>
          <Text style={[styles.emptyWidgetSub, { color: colors.textSecondary }]}>
            {t('home_dashboard_hint')}
          </Text>
        </Pressable>
      ) : (
        widgets.map((w) => (
          <DashboardWidgetRenderer
            key={w.id}
            widget={w}
            userId={user!.id}
            colors={colors}
            currency={currency}
            monthlyIncome={monthlyIncome}
            onRemove={handleRemoveWidget}
          />
        ))
      )}
    </ScrollView>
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
