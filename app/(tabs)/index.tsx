import { useRouter, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { StyleSheet, ScrollView, Pressable } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { View, Text } from '@/components/Themed';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { listWidgets, deleteWidget } from '@/lib/dashboard';
import { supabase } from '@/lib/supabase';
import type { DashboardWidget } from '@/types/database';
import type { BankAccount } from '@/types/database';
import { DashboardWidgetRenderer } from '@/components/widgets';
import StockTicker from '@/components/StockTicker';

export default function HomeScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile } = useAuth();
  const router = useRouter();
  const [widgets, setWidgets] = useState<DashboardWidget[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);

  const loadWidgets = useCallback(async () => {
    if (!user?.id) return;
    const list = await listWidgets(user.id);
    setWidgets(list);
  }, [user?.id]);

  const loadAccounts = useCallback(async () => {
    if (!user?.id) return;
    const { data } = await supabase.from('bank_accounts').select('*').eq('user_id', user.id);
    setAccounts((data ?? []) as BankAccount[]);
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      loadWidgets();
      loadAccounts();
    }, [loadWidgets, loadAccounts])
  );

  const handleRemoveWidget = useCallback(async (id: string) => {
    await deleteWidget(id);
    loadWidgets();
  }, [loadWidgets]);

  const displayName = profile?.full_name || user?.email?.split('@')[0] || 'Guest';
  const currency = profile?.currency ?? 'USD';
  const monthlyIncome = profile?.monthly_income ?? 0;
  const totalBalance = accounts.reduce((sum, a) => sum + a.balance, 0);

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}>
      <View style={styles.headerRow}>
        <View style={styles.header}>
          <Text style={[styles.greeting, { color: colors.textSecondary }]}>Good day,</Text>
          <Text style={[styles.title, { color: colors.text }]}>{displayName}</Text>
        </View>
        <Pressable
          style={[styles.settingsBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => router.push('/modal')}>
          <SymbolView
            name={{ ios: 'gearshape.fill', android: 'settings', web: 'settings' }}
            tintColor={colors.text}
            size={22}
          />
        </Pressable>
      </View>

      {accounts.length > 0 && (
        <Pressable
          style={[styles.balanceCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => router.push('/(tabs)/accounts')}>
          <Text style={[styles.balanceLabel, { color: colors.textSecondary }]}>Total balance</Text>
          <Text style={[styles.balanceAmount, { color: colors.text }]}>
            {currency} {totalBalance.toLocaleString()}
          </Text>
          <Text style={[styles.balanceSub, { color: colors.textSecondary }]}>
            {accounts.length} account{accounts.length !== 1 ? 's' : ''} · Tap to manage
          </Text>
        </Pressable>
      )}

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Quick actions</Text>
        <Pressable
          style={[styles.actionBtn, { backgroundColor: colors.tint + '20' }]}
          onPress={() => router.push('/(tabs)/budget')}>
          <Text style={[styles.actionText, { color: colors.tint }]}>Create budget</Text>
        </Pressable>
        <Pressable
          style={[styles.actionBtn, { backgroundColor: colors.tint + '20' }]}
          onPress={() => router.push('/(tabs)/invest')}>
          <Text style={[styles.actionText, { color: colors.tint }]}>Investment advice</Text>
        </Pressable>
        <Pressable
          style={[styles.actionBtn, { backgroundColor: colors.tint + '20' }]}
          onPress={() => router.push('/(tabs)/chat')}>
          <Text style={[styles.actionText, { color: colors.tint }]}>Talk to AI agent</Text>
        </Pressable>
        <Pressable
          style={[styles.actionBtn, { backgroundColor: colors.tint + '20' }]}
          onPress={() => router.push('/(tabs)/accounts')}>
          <Text style={[styles.actionText, { color: colors.tint }]}>Bank accounts</Text>
        </Pressable>
      </View>

      {/* Compact market ticker strip */}
      <View style={[styles.tickerCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.tickerLabel, { color: colors.textSecondary }]}>📈 Markets</Text>
        <StockTicker compact />
      </View>

      <View style={styles.dashboardSection}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Your dashboard</Text>
        {widgets.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              Ask the AI agent to add widgets. Try: “Show my spending by category”, “Budget progress”, “Income vs expenses”, or “Recent transactions”.
            </Text>
            <Pressable
              style={[styles.actionBtn, { backgroundColor: colors.tint + '20' }]}
              onPress={() => router.push('/(tabs)/chat')}>
              <Text style={[styles.actionText, { color: colors.tint }]}>Open AI agent</Text>
            </Pressable>
          </View>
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
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 },
  header: { flex: 1 },
  settingsBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  balanceCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    marginBottom: 16,
  },
  balanceLabel: { fontSize: 14, marginBottom: 4 },
  balanceAmount: { fontSize: 26, fontWeight: '700' },
  balanceSub: { fontSize: 13, marginTop: 6 },
  greeting: { fontSize: 15, marginBottom: 4 },
  title: { fontSize: 26, fontWeight: '700' },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    marginBottom: 16,
  },
  cardTitle: { fontSize: 18, fontWeight: '600', marginBottom: 12 },
  actionBtn: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginBottom: 10,
  },
  actionText: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 14, lineHeight: 22 },
  dashboardSection: { marginBottom: 24 },
  emptyCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    marginTop: 8,
  },
  tickerCard: {
    borderRadius: 16,
    borderWidth: 1,
    paddingTop: 12,
    paddingBottom: 8,
    marginBottom: 16,
    overflow: 'hidden',
  },
  tickerLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    paddingHorizontal: 16,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
});
