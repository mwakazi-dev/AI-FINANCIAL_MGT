import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Alert,
  TextInput,
} from 'react-native';
import { View, Text } from '@/components/Themed';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { getInvestmentAdvice, type InvestmentAdvice } from '@/lib/ai';
import type { Profile } from '@/types/database';
import StockTicker from '@/components/StockTicker';

type RiskKey = 'conservative' | 'moderate' | 'aggressive';

const RISK_LABELS: Record<RiskKey, string> = {
  conservative: 'Conservative',
  moderate: 'Moderate',
  aggressive: 'Aggressive',
};

export default function InvestScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile, refreshProfile } = useAuth();
  const [advice, setAdvice] = useState<InvestmentAdvice | null>(null);
  const [loading, setLoading] = useState(false);
  const [goal, setGoal] = useState('');
  const [updatingRisk, setUpdatingRisk] = useState(false);

  const risk = (profile?.risk_tolerance as RiskKey) ?? 'moderate';

  const fetchAdvice = async () => {
    setLoading(true);
    try {
      const result = await getInvestmentAdvice(risk, goal.trim() || undefined);
      setAdvice(result);
    } catch {
      setAdvice({
        summary: 'Could not load advice. Set EXPO_PUBLIC_OPENAI_API_KEY for AI tips, or use the defaults below.',
        options: [
          { name: 'Index funds', description: 'Broad market, lower fees.', risk: 'medium' },
          { name: 'Bonds', description: 'Stable income, lower volatility.', risk: 'low' },
          { name: 'Emergency fund', description: '3–6 months in savings.', risk: 'low' },
        ],
        disclaimer: 'Not professional financial advice.',
      });
    } finally {
      setLoading(false);
    }
  };

  const setRiskTolerance = async (value: RiskKey) => {
    if (!user?.id) return;
    setUpdatingRisk(true);
    const { error } = await (supabase.from('profiles') as any)
      .update({ risk_tolerance: value })
      .eq('id', user.id);
    if (error) Alert.alert('Error', error.message);
    else await refreshProfile();
    setUpdatingRisk(false);
  };

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}>

      <StockTicker />

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Risk tolerance</Text>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>
          Used to tailor investment suggestions.
        </Text>
        <View style={styles.riskRow}>
          {(['conservative', 'moderate', 'aggressive'] as const).map((r) => (
            <Pressable
              key={r}
              style={[
                styles.riskChip,
                {
                  backgroundColor: risk === r ? colors.tint + '25' : colors.background,
                  borderColor: risk === r ? colors.tint : colors.border,
                },
              ]}
              onPress={() => setRiskTolerance(r)}
              disabled={updatingRisk}>
              <Text
                style={[
                  styles.riskChipText,
                  { color: risk === r ? colors.tint : colors.text },
                ]}>
                {RISK_LABELS[r]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Investment advice</Text>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>
          Get personalized options based on your risk level.
        </Text>
        <TextInput
          style={[styles.goalInput, { color: colors.text, borderColor: colors.border }]}
          placeholder="Optional: e.g. Save for house in 5 years"
          placeholderTextColor={colors.textSecondary}
          value={goal}
          onChangeText={setGoal}
        />
        <Pressable
          style={[styles.primaryBtn, { backgroundColor: colors.tint }]}
          onPress={fetchAdvice}
          disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>Get AI advice</Text>
          )}
        </Pressable>
      </View>

      {advice && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.adviceTitle, { color: colors.text }]}>Summary</Text>
          <Text style={[styles.adviceSummary, { color: colors.text }]}>{advice.summary}</Text>
          <Text style={[styles.adviceTitle, { color: colors.text }]}>Options</Text>
          {advice.options.map((opt, i) => (
            <View
              key={i}
              style={[styles.optionCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.optionName, { color: colors.text }]}>{opt.name}</Text>
              <Text style={[styles.optionDesc, { color: colors.textSecondary }]}>
                {opt.description}
              </Text>
              <Text style={[styles.optionRisk, { color: colors.tint }]}>Risk: {opt.risk}</Text>
            </View>
          ))}
          <Text style={[styles.disclaimer, { color: colors.textSecondary }]}>
            {advice.disclaimer}
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 40 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    marginBottom: 16,
  },
  cardTitle: { fontSize: 18, fontWeight: '600', marginBottom: 8 },
  hint: { fontSize: 14, lineHeight: 22, marginBottom: 12 },
  riskRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  riskChip: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 2,
  },
  riskChipText: { fontSize: 15, fontWeight: '600' },
  goalInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 12,
  },
  primaryBtn: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  adviceTitle: { fontSize: 17, fontWeight: '600', marginBottom: 8, marginTop: 8 },
  adviceSummary: { fontSize: 15, lineHeight: 22, marginBottom: 4 },
  optionCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  optionName: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  optionDesc: { fontSize: 14, lineHeight: 20 },
  optionRisk: { fontSize: 13, marginTop: 6 },
  disclaimer: { fontSize: 12, fontStyle: 'italic', marginTop: 16 },
});
