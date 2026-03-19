import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Pressable } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { joinBudgetByToken } from '@/lib/budgetShare';

export default function BudgetShareJoinScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user } = useAuth();
  const { t } = useLanguage();
  const [status, setStatus] = useState<'loading' | 'success' | 'error' | 'auth'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const tokenStr = typeof token === 'string' ? token : Array.isArray(token) ? token[0] : '';
    if (!tokenStr) {
      setStatus('error');
      setMessage(t('budget_share_invalid') ?? 'Invalid share link');
      return;
    }
    if (!user?.id) {
      setStatus('auth');
      return;
    }
    let cancelled = false;
    (async () => {
      const result = await joinBudgetByToken(tokenStr);
      if (cancelled) return;
      if (result.ok) {
        setStatus('success');
        setMessage(t('budget_share_joined') ?? 'You joined the budget!');
      } else {
        setStatus('error');
        setMessage(result.error ?? (t('budget_share_error') ?? 'Could not join'));
      }
    })();
    return () => { cancelled = true; };
  }, [token, user?.id, t]);

  if (status === 'auth') {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Text style={[styles.title, { color: colors.text }]}>{t('budget_share_sign_in') ?? 'Sign in to join'}</Text>
        <Text style={[styles.sub, { color: colors.textSecondary }]}>
          {t('budget_share_sign_in_hint') ?? 'Sign in to join this shared budget.'}
        </Text>
        <Pressable style={[styles.btn, { backgroundColor: colors.tint }]} onPress={() => router.replace('/(tabs)')}>
          <Text style={styles.btnText}>{t('go_to_app') ?? 'Go to app'}</Text>
        </Pressable>
      </View>
    );
  }

  if (status === 'loading') {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={[styles.sub, { color: colors.textSecondary, marginTop: 16 }]}>
          {t('budget_share_joining') ?? 'Joining budget…'}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.center, { backgroundColor: colors.background }]}>
      <Text style={[styles.emoji, { marginBottom: 16 }]}>{status === 'success' ? '✅' : '❌'}</Text>
      <Text style={[styles.title, { color: colors.text }]}>
        {status === 'success' ? (t('budget_share_joined') ?? 'You joined the budget!') : (t('budget_share_error') ?? 'Could not join')}
      </Text>
      {status === 'success' && (
        <Text style={[styles.sub, { color: colors.textSecondary, marginTop: 12, marginBottom: 24 }]}>
          {t('budget_shared_view_only')}
        </Text>
      )}
      {message && status === 'error' && (
        <Text style={[styles.sub, { color: colors.textSecondary, marginBottom: 24 }]}>{message}</Text>
      )}
      <Pressable style={[styles.btn, { backgroundColor: colors.tint }]} onPress={() => router.replace('/(tabs)/budget')}>
        <Text style={styles.btnText}>{t('view_budget') ?? 'View budget'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emoji: { fontSize: 48 },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  sub: { fontSize: 14, textAlign: 'center', lineHeight: 22 },
  btn: { paddingVertical: 14, paddingHorizontal: 28, borderRadius: 14, marginTop: 24 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
