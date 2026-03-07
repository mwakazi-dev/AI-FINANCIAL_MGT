import React, { useEffect, useState } from 'react';
import {
  StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert, TextInput, View, Text,
} from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';
import { getInvestmentAdvice, type InvestmentAdvice } from '@/lib/ai';
import { checkInvestAdviceLimit, recordInvestAdviceUsage } from '@/lib/subscription';
import UpgradeModal from '@/components/UpgradeModal';
import StockTicker from '@/components/StockTicker';

type RiskKey = 'conservative' | 'moderate' | 'aggressive';

const RISK_COLORS: Record<RiskKey, string> = {
  conservative: '#059669',
  moderate:     '#D97706',
  aggressive:   '#DC2626',
};

export default function InvestScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile, refreshProfile } = useAuth();
  const { t } = useLanguage();

  const RISK_OPTIONS: { key: RiskKey; labelKey: 'invest_risk_low' | 'invest_risk_med' | 'invest_risk_high'; desc: string; emoji: string }[] = [
    { key: 'conservative', labelKey: 'invest_risk_low', desc: 'Stable, low-risk returns', emoji: '🛡️' },
    { key: 'moderate',     labelKey: 'invest_risk_med', desc: 'Balanced growth & safety', emoji: '⚖️' },
    { key: 'aggressive',   labelKey: 'invest_risk_high', desc: 'High growth, higher risk', emoji: '🚀' },
  ];
  const [advice, setAdvice] = useState<InvestmentAdvice | null>(null);
  const [loading, setLoading] = useState(false);
  const [goal, setGoal] = useState('');
  const [updatingRisk, setUpdatingRisk] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);

  const risk = (profile?.risk_tolerance as RiskKey) ?? 'moderate';

  const fetchAdvice = async () => {
    if (!user?.id) return;
    const limit = await checkInvestAdviceLimit(user.id);
    if (!limit.allowed) {
      setShowUpgrade(true);
      return;
    }
    setLoading(true);
    try {
      setAdvice(await getInvestmentAdvice(risk, goal.trim() || undefined));
      await recordInvestAdviceUsage(user.id);
    } catch {
      Alert.alert('Error', 'Could not load advice. Check your API key.');
    } finally { setLoading(false); }
  };

  const setRiskTolerance = async (value: RiskKey) => {
    if (!user?.id) return;
    setUpdatingRisk(true);
    const { error } = await (supabase.from('profiles') as any)
      .update({ risk_tolerance: value }).eq('id', user.id);
    if (error) Alert.alert('Error', error.message);
    else await refreshProfile();
    setUpdatingRisk(false);
  };

  const riskColor = RISK_COLORS[risk];

  return (
    <>
    <ScrollView style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

      {/* Header */}
      <View style={styles.pageHeader}>
        <Text style={[styles.pageTitle, { color: colors.text }]}>{t('invest_title')}</Text>
        <View style={[styles.riskBadge, { backgroundColor: riskColor + '20' }]}>
          <View style={[styles.riskDot, { backgroundColor: riskColor }]} />
          <Text style={[styles.riskBadgeText, { color: riskColor }]}>{risk}</Text>
        </View>
      </View>

      {/* Live market ticker */}
      <StockTicker />
      <View style={{ height: 20 }} />

      {/* Risk selector */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>{t('invest_risk_label')}</Text>
        <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
          Tailors AI investment suggestions to your comfort level.
        </Text>
        <View style={styles.riskGrid}>
          {RISK_OPTIONS.map((opt) => {
            const sel = risk === opt.key;
            const rc = RISK_COLORS[opt.key];
            return (
              <Pressable key={opt.key}
                style={[styles.riskTile, {
                  backgroundColor: sel ? rc + '15' : colors.background,
                  borderColor: sel ? rc : colors.border,
                  borderWidth: sel ? 2 : 1,
                }]}
                onPress={() => setRiskTolerance(opt.key)}
                disabled={updatingRisk}>
                <Text style={styles.riskEmoji}>{opt.emoji}</Text>
                <Text style={[styles.riskTileLabel, { color: sel ? rc : colors.text }]}>
                  {t(opt.labelKey)}
                </Text>
                <Text style={[styles.riskTileDesc, { color: colors.textSecondary }]}>
                  {opt.desc}
                </Text>
                {sel && (
                  <View style={[styles.riskTileCheck, { backgroundColor: rc }]}>
                    <Text style={styles.riskTileCheckText}>✓</Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Get advice */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>{t('invest_advice')}</Text>
        <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
          Get personalized investment options based on your risk profile.
        </Text>
        <TextInput
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
          placeholder="Goal (e.g. Save for house in 5 years)"
          placeholderTextColor={colors.textSecondary}
          value={goal} onChangeText={setGoal}
        />
        <Pressable style={[styles.primaryBtn, { backgroundColor: colors.tint }]}
          onPress={fetchAdvice} disabled={loading}>
          {loading
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.primaryBtnText}>✨ Get AI advice</Text>}
        </Pressable>
      </View>

      {/* Advice result */}
      {advice && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Your plan</Text>
          <View style={[styles.summaryBox, { backgroundColor: colors.tintMuted }]}>
            <Text style={[styles.summaryText, { color: colors.tint }]}>{advice.summary}</Text>
          </View>

          <Text style={[styles.optionsTitle, { color: colors.text }]}>Investment options</Text>
          {advice.options.map((opt, i) => {
            const riskC = opt.risk === 'low' ? colors.positive
              : opt.risk === 'high' ? colors.negative : colors.warning;
            return (
              <View key={i} style={[styles.optionCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
                <View style={styles.optionTop}>
                  <Text style={[styles.optionName, { color: colors.text }]}>{opt.name}</Text>
                  <View style={[styles.riskPill, { backgroundColor: riskC + '20' }]}>
                    <Text style={[styles.riskPillText, { color: riskC }]}>{opt.risk} risk</Text>
                  </View>
                </View>
                <Text style={[styles.optionDesc, { color: colors.textSecondary }]}>{opt.description}</Text>
              </View>
            );
          })}

          <View style={[styles.disclaimerBox, { backgroundColor: colors.warningMuted, borderColor: colors.warning + '50' }]}>
            <Text style={[styles.disclaimerText, { color: colors.warning }]}>
              ⚠ {advice.disclaimer}
            </Text>
          </View>
        </View>
      )}
    </ScrollView>
    <UpgradeModal visible={showUpgrade} onClose={() => setShowUpgrade(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingBottom: 48 },

  pageHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8,
  },
  pageTitle: { fontSize: 28, fontWeight: '800' },
  riskBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  riskDot: { width: 8, height: 8, borderRadius: 4 },
  riskBadgeText: { fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },

  card: { marginHorizontal: 20, borderRadius: 20, borderWidth: 1, padding: 20, marginBottom: 16, overflow: 'hidden' },
  cardTitle: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  cardSubtitle: { fontSize: 14, lineHeight: 20, marginBottom: 16 },

  riskGrid: { flexDirection: 'row', gap: 10 },
  riskTile: {
    flex: 1, borderRadius: 16, padding: 14, alignItems: 'center', gap: 4, position: 'relative',
  },
  riskEmoji: { fontSize: 26, marginBottom: 4 },
  riskTileLabel: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  riskTileDesc: { fontSize: 11, textAlign: 'center', lineHeight: 16 },
  riskTileCheck: {
    position: 'absolute', top: 8, right: 8,
    width: 18, height: 18, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center',
  },
  riskTileCheckText: { color: '#fff', fontSize: 11, fontWeight: '800' },

  input: {
    borderWidth: 1, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, marginBottom: 12,
  },
  primaryBtn: { borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },

  summaryBox: { borderRadius: 14, padding: 16, marginBottom: 16 },
  summaryText: { fontSize: 14, lineHeight: 22, fontWeight: '500' },
  optionsTitle: { fontSize: 15, fontWeight: '700', marginBottom: 12 },
  optionCard: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 10 },
  optionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  optionName: { fontSize: 15, fontWeight: '600', flex: 1 },
  riskPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  riskPillText: { fontSize: 12, fontWeight: '600' },
  optionDesc: { fontSize: 13, lineHeight: 20 },
  disclaimerBox: { borderRadius: 12, borderWidth: 1, padding: 12, marginTop: 4 },
  disclaimerText: { fontSize: 12, lineHeight: 18 },
});
