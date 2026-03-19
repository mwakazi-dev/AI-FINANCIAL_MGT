/**
 * Shared family dashboard: read-only view for family members (opened via share link).
 */
import React, { useEffect, useState } from 'react';
import {
  View, Text, ScrollView, StyleSheet, ActivityIndicator,
  useColorScheme,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import Colors from '@/constants/Colors';
import { useLanguage } from '@/contexts/LanguageContext';

type FamilySnapshot = {
  profile: { full_name?: string; currency?: string } | null;
  accounts: { name: string; balance: number; currency: string }[];
  total_balance: number;
  currency: string;
  budgets: { name: string; total: number; period: string }[];
};

export default function FamilyShareScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme ?? 'light'];
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<FamilySnapshot | null>(null);

  useEffect(() => {
    if (!token) {
      setError('Invalid link');
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const { data: result, error: rpcError } = await (supabase as any).rpc('get_shared_family_dashboard', {
          token_input: token,
        });
        if (rpcError || result?.error) {
          setError(result?.error || 'Link expired or invalid');
          setLoading(false);
          return;
        }
        setData({
          profile: result.profile ?? null,
          accounts: result.accounts ?? [],
          total_balance: Number(result.total_balance ?? 0),
          currency: result.currency ?? 'USD',
          budgets: result.budgets ?? [],
        });
      } catch {
        setError('Failed to load dashboard');
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>Loading…</Text>
      </View>
    );
  }

  if (error || !data) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.errorText, { color: colors.text }]}>{error}</Text>
      </View>
    );
  }

  const name = data.profile?.full_name || 'Shared dashboard';

  return (
    <ScrollView style={[styles.scroll, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      <View style={[styles.hero, { backgroundColor: colors.hero }]}>
        <Text style={[styles.heroLabel, { color: colors.heroText, opacity: 0.8 }]}>{name}</Text>
        <Text style={[styles.heroTitle, { color: colors.heroText }]}>Shared Dashboard</Text>
        <Text style={[styles.heroSub, { color: colors.heroText, opacity: 0.75 }]}>{t('family_shared_view_only')}</Text>
        <Text style={[styles.heroBalance, { color: colors.heroText }]}>
          {data.currency} {data.total_balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </Text>
        <Text style={[styles.heroSub, { color: colors.heroText, opacity: 0.7 }]}>Total balance</Text>
      </View>

      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Accounts</Text>
      {data.accounts.length === 0 ? (
        <Text style={[styles.empty, { color: colors.textSecondary }]}>No accounts</Text>
      ) : (
        data.accounts.map((a, i) => (
          <View key={i} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{a.name}</Text>
            <Text style={[styles.cardAmount, { color: colors.text }]}>
              {a.currency} {a.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </Text>
          </View>
        ))
      )}

      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Budgets</Text>
      {data.budgets.length === 0 ? (
        <Text style={[styles.empty, { color: colors.textSecondary }]}>No active budgets</Text>
      ) : (
        data.budgets.map((b, i) => (
          <View key={i} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{b.name}</Text>
            <Text style={[styles.cardAmount, { color: colors.textSecondary }]}>
              {data.currency} {b.total.toLocaleString()} · {b.period}
            </Text>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  loadingText: { fontSize: 14, marginTop: 12 },
  errorText: { fontSize: 16 },
  scroll: { flex: 1 },
  content: { padding: 20, paddingBottom: 48 },
  hero: { borderRadius: 20, padding: 24, marginBottom: 24 },
  heroLabel: { fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  heroTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  heroBalance: { fontSize: 28, fontWeight: '800' },
  heroSub: { fontSize: 12, marginTop: 4 },
  sectionTitle: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 },
  card: { borderRadius: 12, borderWidth: 1, padding: 16, marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  cardAmount: { fontSize: 14, marginTop: 4 },
  empty: { fontSize: 14, marginBottom: 16 },
});
