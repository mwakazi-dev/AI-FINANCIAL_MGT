import React, { useState } from 'react';
import { StyleSheet, View, Text, Pressable, Modal, ScrollView, ActivityIndicator, Alert } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useLanguage } from '@/contexts/LanguageContext';
import { useSubscription } from '@/contexts/SubscriptionContext';
import { createCheckoutSession, createPortalSession, PlanInterval } from '@/lib/subscriptionCheckout';
import { getSubscriptionStatus } from '@/lib/subscription';
import { useAuth } from '@/contexts/AuthContext';

interface UpgradeModalProps {
  visible: boolean;
  onClose: () => void;
  limitKey?: string;
}

export default function UpgradeModal({ visible, onClose }: UpgradeModalProps) {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { t } = useLanguage();
  // NOTE: We only use profile.currency to display the price meaningfully for the user.
  const { user, profile } = useAuth();
  const { refreshSubscription } = useSubscription();
  const [loading, setLoading] = useState<'subscribe' | 'restore' | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<PlanInterval>('monthly');

  const currency = (profile?.currency ?? 'USD').toString().toUpperCase();
  const KES_PER_USD = 127;
  const usdMonthly = 15;
  const usdYearly = 99;
  const kesMonthly = usdMonthly * KES_PER_USD;
  const kesYearly = usdYearly * KES_PER_USD;

  const renderPlanPrice = (interval: PlanInterval) => {
    if (currency !== 'KES') {
      return interval === 'monthly' ? t('premium_price_month') : t('premium_price_year');
    }
    if (interval === 'monthly') return `KES ${kesMonthly.toLocaleString()}/month`;
    return `KES ${kesYearly.toLocaleString()}/year (save 45%)`;
  };

  const benefits = [
    t('premium_benefit_1'),
    t('premium_benefit_2'),
    t('premium_benefit_3'),
    t('premium_benefit_4'),
    t('premium_benefit_5'),
    t('premium_benefit_6'),
    t('premium_benefit_7'),
    t('premium_benefit_8'),
  ];

  const redirectUrl = Linking.createURL('payment-complete');

  const pollForPremium = async () => {
    if (!user?.id) return false;
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const { tier } = await getSubscriptionStatus(user.id);
      if (tier === 'premium') return true;
    }
    return false;
  };

  const handleSubscribe = async () => {
    setLoading('subscribe');
    try {
      const result = await createCheckoutSession(selectedPlan);
      if (result.error) {
        setLoading(null);
        Alert.alert(t('error'), result.error);
        return;
      }
      if (!result.url) {
        setLoading(null);
        return;
      }

      const browserResult = await WebBrowser.openAuthSessionAsync(result.url, redirectUrl);

      if (browserResult.type === 'success') {
        const upgraded = await pollForPremium();
        await refreshSubscription();
        setLoading(null);
        onClose();
        Alert.alert(
          upgraded ? 'Payment Successful' : 'Payment Received',
          upgraded
            ? 'Your Premium subscription is now active!'
            : 'Your payment was received. It may take a moment to activate.'
        );
      } else {
        setLoading(null);
      }
    } catch (e) {
      setLoading(null);
      Alert.alert(t('error'), e instanceof Error ? e.message : 'Something went wrong');
    }
  };

  const handleRestore = async () => {
    setLoading('restore');
    try {
      const result = await createPortalSession();
      if (result.error) {
        setLoading(null);
        Alert.alert(t('error'), result.error);
        return;
      }
      if (result.url) {
        await WebBrowser.openAuthSessionAsync(result.url, redirectUrl);
        await refreshSubscription();
        setLoading(null);
        onClose();
      } else {
        setLoading(null);
      }
    } catch (e) {
      setLoading(null);
      Alert.alert(t('error'), e instanceof Error ? e.message : 'Something went wrong');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={(e) => e.stopPropagation()}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text }]}>{t('premium_title')}</Text>
            <Text style={[styles.subtitle, { color: colors.tint }]}>{t('premium_subtitle')}</Text>
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <Text style={[styles.limitText, { color: colors.textSecondary }]}>{t('limit_reached')}</Text>
            <Text style={[styles.limitDesc, { color: colors.textSecondary }]}>{t('limit_reached_desc')}</Text>

            <View style={styles.planSelector}>
              <Pressable
                style={[
                  styles.planOption,
                  { borderColor: selectedPlan === 'monthly' ? colors.tint : colors.border },
                  selectedPlan === 'monthly' && { backgroundColor: colors.tint + '12' },
                ]}
                onPress={() => setSelectedPlan('monthly')}>
                <View style={styles.planOptionHeader}>
                  <View style={[styles.radio, { borderColor: selectedPlan === 'monthly' ? colors.tint : colors.border }]}>
                    {selectedPlan === 'monthly' && <View style={[styles.radioInner, { backgroundColor: colors.tint }]} />}
                  </View>
                  <Text style={[styles.planLabel, { color: colors.text }]}>Monthly</Text>
                </View>
                <Text style={[styles.planPrice, { color: colors.text }]}>{renderPlanPrice('monthly')}</Text>
              </Pressable>

              <Pressable
                style={[
                  styles.planOption,
                  { borderColor: selectedPlan === 'yearly' ? colors.tint : colors.border },
                  selectedPlan === 'yearly' && { backgroundColor: colors.tint + '12' },
                ]}
                onPress={() => setSelectedPlan('yearly')}>
                <View style={styles.planOptionHeader}>
                  <View style={[styles.radio, { borderColor: selectedPlan === 'yearly' ? colors.tint : colors.border }]}>
                    {selectedPlan === 'yearly' && <View style={[styles.radioInner, { backgroundColor: colors.tint }]} />}
                  </View>
                  <Text style={[styles.planLabel, { color: colors.text }]}>Yearly</Text>
                  <View style={[styles.saveBadge, { backgroundColor: colors.tint }]}>
                    <Text style={styles.saveBadgeText}>Save 45%</Text>
                  </View>
                </View>
                <Text style={[styles.planPrice, { color: colors.text }]}>{renderPlanPrice('yearly')}</Text>
              </Pressable>
            </View>

            <View style={styles.benefits}>
              {benefits.map((b, i) => (
                <View key={i} style={styles.benefitRow}>
                  <Text style={[styles.benefitBullet, { color: colors.tint }]}>✓</Text>
                  <Text style={[styles.benefitText, { color: colors.text }]}>{b}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
          <View style={styles.actions}>
            <Pressable
              style={[styles.ctaBtn, { backgroundColor: colors.tint, opacity: loading ? 0.8 : 1 }]}
              onPress={handleSubscribe}
              disabled={!!loading}>
              {loading === 'subscribe' ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.ctaBtnText}>{t('premium_cta')}</Text>
              )}
            </Pressable>
            <Pressable style={styles.restoreBtn} onPress={handleRestore} disabled={!!loading}>
              <Text style={[styles.restoreText, { color: colors.textSecondary }]}>{t('premium_restore')}</Text>
            </Pressable>
            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Text style={[styles.closeText, { color: colors.textSecondary }]}>{t('close')}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '85%',
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    paddingVertical: 20,
    paddingHorizontal: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  title: { fontSize: 24, fontWeight: '800' },
  subtitle: { fontSize: 15, fontWeight: '600', marginTop: 4 },
  scroll: { maxHeight: 340 },
  scrollContent: { padding: 24, paddingTop: 12 },
  limitText: { fontSize: 15, fontWeight: '600', marginBottom: 4 },
  limitDesc: { fontSize: 14, marginBottom: 16 },
  benefits: { marginTop: 16, gap: 10 },
  benefitRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  benefitBullet: { fontSize: 16, fontWeight: '700' },
  benefitText: { fontSize: 15, flex: 1 },
  planSelector: { marginTop: 16, gap: 10 },
  planOption: {
    borderWidth: 1.5,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  planOptionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 2,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: { width: 10, height: 10, borderRadius: 5 },
  planLabel: { fontSize: 16, fontWeight: '700', flex: 1 },
  planPrice: { fontSize: 15, fontWeight: '600', marginLeft: 30 },
  saveBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  saveBadgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  actions: { padding: 24, paddingTop: 12, gap: 12 },
  ctaBtn: { borderRadius: 16, paddingVertical: 16, alignItems: 'center' },
  ctaBtnText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  restoreBtn: { alignItems: 'center' },
  restoreText: { fontSize: 14 },
  closeBtn: { alignItems: 'center' },
  closeText: { fontSize: 14 },
});
