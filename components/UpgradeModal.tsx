import React, { useState } from 'react';
import { StyleSheet, View, Text, Pressable, Modal, ScrollView, ActivityIndicator, Alert, Linking, Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useLanguage } from '@/contexts/LanguageContext';
import { createCheckoutSession, createPortalSession } from '@/lib/subscriptionCheckout';

interface UpgradeModalProps {
  visible: boolean;
  onClose: () => void;
  /** Optional: e.g. "accounts" to show contextual message */
  limitKey?: string;
}

export default function UpgradeModal({ visible, onClose }: UpgradeModalProps) {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { t } = useLanguage();
  const [loading, setLoading] = useState<'subscribe' | 'restore' | null>(null);

  const benefits = [
    t('premium_benefit_1'),
    t('premium_benefit_2'),
    t('premium_benefit_3'),
    t('premium_benefit_4'),
    t('premium_benefit_5'),
  ];

  const openUrl = async (url: string) => {
    try {
      if (Platform.OS === 'web') {
        window.open(url, '_blank');
      } else {
        await WebBrowser.openBrowserAsync(url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET });
      }
    } catch {
      Linking.openURL(url);
    }
  };

  const handleSubscribe = async () => {
    setLoading('subscribe');
    try {
      const result = await createCheckoutSession();
      setLoading(null);
      if (result.error) {
        Alert.alert(t('error'), result.error);
        return;
      }
      if (result.url) {
        onClose();
        await openUrl(result.url);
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
      setLoading(null);
      if (result.error) {
        Alert.alert(t('error'), result.error);
        return;
      }
      if (result.url) {
        onClose();
        await openUrl(result.url);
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
            <View style={styles.benefits}>
              {benefits.map((b, i) => (
                <View key={i} style={styles.benefitRow}>
                  <Text style={[styles.benefitBullet, { color: colors.tint }]}>✓</Text>
                  <Text style={[styles.benefitText, { color: colors.text }]}>{b}</Text>
                </View>
              ))}
            </View>
            <View style={[styles.prices, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.priceMain, { color: colors.text }]}>{t('premium_price_month')}</Text>
              <Text style={[styles.priceSub, { color: colors.textSecondary }]}>{t('premium_price_year')}</Text>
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
  scroll: { maxHeight: 280 },
  scrollContent: { padding: 24, paddingTop: 12 },
  limitText: { fontSize: 15, fontWeight: '600', marginBottom: 4 },
  limitDesc: { fontSize: 14, marginBottom: 16 },
  benefits: { gap: 10 },
  benefitRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  benefitBullet: { fontSize: 16, fontWeight: '700' },
  benefitText: { fontSize: 15, flex: 1 },
  prices: {
    marginTop: 16,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  priceMain: { fontSize: 18, fontWeight: '800' },
  priceSub: { fontSize: 13, marginTop: 4 },
  actions: { padding: 24, paddingTop: 12, gap: 12 },
  ctaBtn: { borderRadius: 16, paddingVertical: 16, alignItems: 'center' },
  ctaBtnText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  restoreBtn: { alignItems: 'center' },
  restoreText: { fontSize: 14 },
  closeBtn: { alignItems: 'center' },
  closeText: { fontSize: 14 },
});
