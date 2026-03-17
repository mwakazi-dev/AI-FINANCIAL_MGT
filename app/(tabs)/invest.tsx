import React, { useEffect, useState, useCallback } from 'react';
import {
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Alert,
  TextInput,
  View,
  Text,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  Share,
} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';
import { getInvestmentAdvice, type InvestmentAdvice } from '@/lib/ai';
import { checkInvestAdviceLimit, recordInvestAdviceUsage } from '@/lib/subscription';
import { fetchQuotesForSymbols, formatPrice, formatChange, type StockQuote } from '@/lib/stocks';
import UpgradeModal from '@/components/UpgradeModal';
import StockTicker from '@/components/StockTicker';
import GrowthChart from '@/components/GrowthChart';
import {
  listHoldings,
  addHolding,
  updateHolding,
  deleteHolding,
  holdingCostBasis,
  holdingMarketValue,
  calculateWhatIf,
  getRecommendedAssetMix,
  projectGrowth,
  RISK_ADJUSTED,
  type PortfolioHolding,
  type HoldingInput,
  type HoldingAssetType,
} from '@/lib/invest';
import { getAssetTypesForCountry } from '@/lib/investCountryIdeas';

type RiskKey = 'conservative' | 'moderate' | 'aggressive';

const RISK_COLORS: Record<RiskKey, string> = {
  conservative: '#059669',
  moderate: '#D97706',
  aggressive: '#DC2626',
};

export default function InvestScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile, refreshProfile } = useAuth();
  const { t } = useLanguage();

  const RISK_OPTIONS: {
    key: RiskKey;
    labelKey: 'invest_risk_low' | 'invest_risk_med' | 'invest_risk_high';
    desc: string;
    emoji: string;
  }[] = [
    { key: 'conservative', labelKey: 'invest_risk_low', desc: 'Stable, low-risk returns', emoji: '🛡️' },
    { key: 'moderate', labelKey: 'invest_risk_med', desc: 'Balanced growth & safety', emoji: '⚖️' },
    { key: 'aggressive', labelKey: 'invest_risk_high', desc: 'High growth, higher risk', emoji: '🚀' },
  ];

  const [holdings, setHoldings] = useState<PortfolioHolding[]>([]);
  const [showHoldingModal, setShowHoldingModal] = useState(false);
  const [editingHolding, setEditingHolding] = useState<PortfolioHolding | null>(null);
  const [holdingForm, setHoldingForm] = useState<HoldingInput>({
    symbol: '',
    quantity: 0,
    avg_cost: 0,
    asset_type: 'stock',
  });
  const [savingHolding, setSavingHolding] = useState(false);
  const [holdingQuotes, setHoldingQuotes] = useState<Record<string, StockQuote>>({});
  const [refreshingPrices, setRefreshingPrices] = useState(false);

  const [whatIfMonthly, setWhatIfMonthly] = useState('500');
  const [whatIfYears, setWhatIfYears] = useState('10');
  const [whatIfReturn, setWhatIfReturn] = useState('7');
  const [whatIfInitial, setWhatIfInitial] = useState('0');
  const [userAge, setUserAge] = useState('30');

  const [advice, setAdvice] = useState<InvestmentAdvice | null>(null);
  const [loading, setLoading] = useState(false);
  const [goal, setGoal] = useState('');
  const [updatingRisk, setUpdatingRisk] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);

  const risk = (profile?.risk_tolerance as RiskKey) ?? 'moderate';
  const assetTypes = getAssetTypesForCountry(profile?.country);

  const totalMarketValue = holdings.reduce((s, h) => {
    const q = holdingQuotes[h.symbol];
    return s + holdingMarketValue(h, q?.price);
  }, 0);

  const shareCsv = async (filename: string, csv: string) => {
    setExporting(filename);
    try {
      const path = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(path, csv, { encoding: 'utf8' });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(path, { mimeType: 'text/csv', dialogTitle: t('reports_export') });
      } else {
        await Share.share({ message: csv, title: filename });
      }
    } catch (e) {
      Alert.alert(t('error'), e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExporting(null);
    }
  };

  const exportPortfolio = async () => {
    const header = 'Symbol,Quantity,Avg Cost,Cost Basis,Market Value,P&L %\n';
    const rows = holdings.map((h) => {
      const cost = holdingCostBasis(h);
      const mv = holdingQuotes[h.symbol] ? holdingMarketValue(h, holdingQuotes[h.symbol].price) : cost;
      const pnl = cost > 0 ? ((mv - cost) / cost) * 100 : 0;
      return `${h.symbol},${h.quantity},${h.avg_cost},${cost.toFixed(2)},${mv.toFixed(2)},${pnl.toFixed(1)}%`;
    }).join('\n');
    await shareCsv(`portfolio_${new Date().toISOString().slice(0, 10)}.csv`, header + rows);
  };

  const exportWhatIf = async () => {
    if (!whatIfResult) return;
    const header = 'Scenario,Value\n';
    const body = `Monthly,${whatIfMonthly}\nYears,${whatIfYears}\nReturn %,${whatIfReturn}\nInitial,${whatIfInitial}\n\nProjected Result,$${whatIfResult.finalValue.toLocaleString()}\nTotal Invested,$${whatIfResult.totalInvested.toLocaleString()}\nEst. Gain,$${whatIfResult.estimatedGain.toLocaleString()}`;
    await shareCsv(`whatif_${new Date().toISOString().slice(0, 10)}.csv`, header + body.split('\n').map((r) => r.replace(',', ',')).join('\n'));
  };

  const usePortfolioValue = () => {
    const val = Object.keys(holdingQuotes).length > 0 ? totalMarketValue : totalCostBasis;
    setWhatIfInitial(String(Math.round(val)));
  };

  const loadHoldings = async () => {
    if (!user?.id) return;
    const data = await listHoldings(user.id);
    setHoldings(data);
  };

  useEffect(() => {
    loadHoldings();
  }, [user?.id]);

  const fetchHoldingQuotes = useCallback(async () => {
    if (holdings.length === 0) return;
    setRefreshingPrices(true);
    try {
      const symbols = holdings.map((h) => h.symbol);
      const quotes = await fetchQuotesForSymbols(symbols);
      const map: Record<string, StockQuote> = {};
      quotes.forEach((q) => { map[q.symbol] = q; });
      setHoldingQuotes(map);
    } finally {
      setRefreshingPrices(false);
    }
  }, [holdings.map((h) => h.symbol).join(',')]);

  useEffect(() => {
    if (holdings.length === 0) setHoldingQuotes({});
    else fetchHoldingQuotes();
  }, [holdings.length, fetchHoldingQuotes]);

  const openAddHolding = () => {
    setEditingHolding(null);
    const defaultType = (assetTypes[0]?.value as HoldingAssetType) ?? 'stock';
    setHoldingForm({ symbol: '', quantity: 0, avg_cost: 0, asset_type: defaultType });
    setShowHoldingModal(true);
  };

  const openEditHolding = (h: PortfolioHolding) => {
    setEditingHolding(h);
    setHoldingForm({
      symbol: h.symbol,
      name: h.name ?? undefined,
      quantity: h.quantity,
      avg_cost: h.avg_cost,
      asset_type: h.asset_type,
    });
    setShowHoldingModal(true);
  };

  const saveHolding = async () => {
    if (!user?.id) return;
    const symbol = holdingForm.symbol?.trim();
    if (!symbol) {
      Alert.alert(t('error'), 'Please enter a symbol.');
      return;
    }
    const qty = parseFloat(String(holdingForm.quantity));
    const cost = parseFloat(String(holdingForm.avg_cost));
    if (isNaN(qty) || qty <= 0 || isNaN(cost) || cost < 0) {
      Alert.alert(t('error'), 'Please enter valid quantity and cost.');
      return;
    }
    setSavingHolding(true);
    Keyboard.dismiss();
    try {
      if (editingHolding) {
        await updateHolding(user.id, editingHolding.id, { ...holdingForm, quantity: qty, avg_cost: cost });
      } else {
        await addHolding(user.id, { ...holdingForm, quantity: qty, avg_cost: cost });
      }
      await loadHoldings();
      setShowHoldingModal(false);
    } catch (e: any) {
      Alert.alert(t('error'), e?.message ?? 'Could not save holding.');
    } finally {
      setSavingHolding(false);
    }
  };

  const handleDeleteHolding = (h: PortfolioHolding) => {
    if (!user?.id) return;
    Alert.alert(
      t('delete'),
      `Remove ${h.symbol}?`,
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('delete'),
          style: 'destructive',
          onPress: async () => {
            await deleteHolding(user.id, h.id);
            await loadHoldings();
          },
        },
      ]
    );
  };

  const totalCostBasis = holdings.reduce((s, h) => s + holdingCostBasis(h), 0);

  const whatIfResult = (() => {
    const monthly = parseFloat(whatIfMonthly) || 0;
    const years = parseFloat(whatIfYears) || 1;
    const returnPct = parseFloat(whatIfReturn) || 7;
    const initial = parseFloat(whatIfInitial) || 0;
    if (monthly <= 0 && initial <= 0) return null;
    return calculateWhatIf({ monthlyPmt: monthly, years, annualReturnPct: returnPct, initialLump: initial });
  })();

  const assetMix = getRecommendedAssetMix(parseInt(userAge, 10) || 30, risk);

  const growthPoints = (() => {
    const monthly = parseFloat(whatIfMonthly) || 0;
    const years = Math.min(30, Math.max(1, Math.floor(parseFloat(whatIfYears) || 10)));
    const returnPct = parseFloat(whatIfReturn) || 7;
    const initial = parseFloat(whatIfInitial) || 0;
    if (monthly <= 0 && initial <= 0) return [];
    return projectGrowth(initial, monthly, returnPct, years);
  })();

  const fetchAdvice = async () => {
    if (!user?.id) return;
    const limit = await checkInvestAdviceLimit(user.id);
    if (!limit.allowed) {
      setShowUpgrade(true);
      return;
    }
    setLoading(true);
    try {
      setAdvice(await getInvestmentAdvice(risk, goal.trim() || undefined, profile?.country));
      await recordInvestAdviceUsage(user.id);
    } catch {
      Alert.alert(t('error'), 'Could not load advice. Check your API key.');
    } finally {
      setLoading(false);
    }
  };

  const setRiskTolerance = async (value: RiskKey) => {
    if (!user?.id) return;
    setUpdatingRisk(true);
    const { error } = await (supabase.from('profiles') as any).update({ risk_tolerance: value }).eq('id', user.id);
    if (error) Alert.alert(t('error'), error.message);
    else await refreshProfile();
    setUpdatingRisk(false);
  };

  const riskColor = RISK_COLORS[risk];

  return (
    <>
      <ScrollView
        style={[styles.scroll, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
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
        <View style={{ height: 12 }} />

        {/* Portfolio tracker */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.cardRow}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{t('invest_portfolio')}</Text>
            <View style={styles.cardRowActions}>
              {holdings.length > 0 && (
                <>
                  <Pressable onPress={fetchHoldingQuotes} disabled={refreshingPrices} style={[styles.smallBtn, { backgroundColor: colors.background, borderColor: colors.border }]}>
                    {refreshingPrices ? <ActivityIndicator size="small" color={colors.tint} /> : <Text style={[styles.smallBtnText, { color: colors.tint }]}>↻</Text>}
                  </Pressable>
                  <Pressable onPress={exportPortfolio} disabled={!!exporting} style={[styles.smallBtn, { backgroundColor: colors.background, borderColor: colors.border }]}>
                    <Text style={[styles.smallBtnText, { color: colors.tint }]}>Export</Text>
                  </Pressable>
                </>
              )}
              <Pressable onPress={openAddHolding} style={[styles.addBtn, { backgroundColor: colors.tint }]}>
                <Text style={styles.addBtnText}>+ {t('invest_add_holding')}</Text>
              </Pressable>
            </View>
          </View>
          {holdings.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('invest_portfolio_empty')}</Text>
          ) : (
            <>
              <View style={[styles.totalRow, { backgroundColor: colors.tintMuted }]}>
                <Text style={[styles.totalLabel, { color: colors.textSecondary }]}>Cost basis</Text>
                <Text style={[styles.totalValue, { color: colors.tint }]}>
                  ${totalCostBasis.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>
              </View>
              {Object.keys(holdingQuotes).length > 0 && (
                <View style={[styles.totalRow, { backgroundColor: colors.tintMuted, marginTop: 6 }]}>
                  <Text style={[styles.totalLabel, { color: colors.textSecondary }]}>Market value</Text>
                  <Text style={[styles.totalValue, { color: colors.text }]}>
                    ${totalMarketValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Text>
                </View>
              )}
              {holdings.map((h) => {
                const q = holdingQuotes[h.symbol];
                const cost = holdingCostBasis(h);
                const mv = q ? holdingMarketValue(h, q.price) : cost;
                const pnlPct = cost > 0 ? ((mv - cost) / cost) * 100 : 0;
                return (
                  <Pressable
                    key={h.id}
                    onPress={() => openEditHolding(h)}
                    onLongPress={() => handleDeleteHolding(h)}
                    style={[styles.holdingRow, { backgroundColor: colors.background, borderColor: colors.border }]}
                  >
                    <View>
                      <Text style={[styles.holdingSymbol, { color: colors.text }]}>{h.symbol}</Text>
                      <Text style={[styles.holdingMeta, { color: colors.textSecondary }]}>
                        {h.quantity} × ${h.avg_cost.toFixed(2)} · {h.asset_type}
                        {q && ` · ${formatChange(q.changePercent)}`}
                      </Text>
                    </View>
                    <View style={styles.holdingRight}>
                      <Text style={[styles.holdingValue, { color: colors.text }]}>
                        ${mv.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </Text>
                      {q && cost > 0 && (
                        <Text style={[styles.holdingPnl, { color: pnlPct >= 0 ? colors.positive : colors.negative }]}>
                          {pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}%
                        </Text>
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </>
          )}
        </View>

        {/* What-if scenario */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{t('invest_whatif')}</Text>
          <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
            Invest X per month for Y years with compound growth.
          </Text>
          <View style={styles.inputRow}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('invest_monthly')}</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
              placeholder="500"
              placeholderTextColor={colors.textSecondary}
              value={whatIfMonthly}
              onChangeText={setWhatIfMonthly}
              keyboardType="numeric"
            />
          </View>
          <View style={styles.inputRow}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('invest_years')}</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
              placeholder="10"
              placeholderTextColor={colors.textSecondary}
              value={whatIfYears}
              onChangeText={setWhatIfYears}
              keyboardType="numeric"
            />
          </View>
          <View style={styles.inputRow}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('invest_return')}</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
              placeholder="7"
              placeholderTextColor={colors.textSecondary}
              value={whatIfReturn}
              onChangeText={setWhatIfReturn}
              keyboardType="numeric"
            />
          </View>
          <View style={styles.inputRow}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('invest_initial')}</Text>
            <View style={styles.inputWithBtn}>
              <TextInput
                style={[styles.input, styles.inputFlex, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                placeholder="0"
                placeholderTextColor={colors.textSecondary}
                value={whatIfInitial}
                onChangeText={setWhatIfInitial}
                keyboardType="numeric"
              />
              <Pressable onPress={usePortfolioValue} style={[styles.smallBtn, { backgroundColor: colors.tintMuted, borderColor: colors.tint }]}>
                <Text style={[styles.smallBtnText, { color: colors.tint }]}>Use portfolio</Text>
              </Pressable>
            </View>
          </View>
          {whatIfResult && (
            <View style={[styles.resultBox, { backgroundColor: colors.tintMuted }]}>
              <View style={styles.resultRow}>
                <Text style={[styles.resultLabel, { color: colors.textSecondary }]}>{t('invest_result')}</Text>
                <Text style={[styles.resultValue, { color: colors.tint }]}>
                  ${whatIfResult.finalValue.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={[styles.resultLabel, { color: colors.textSecondary }]}>{t('invest_total_in')}</Text>
                <Text style={[styles.resultValue, { color: colors.text }]}>
                  ${whatIfResult.totalInvested.toLocaleString('en-US', { minimumFractionDigits: 0 })}
                </Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={[styles.resultLabel, { color: colors.textSecondary }]}>{t('invest_estimated')}</Text>
                <Text style={[styles.resultValue, { color: colors.positive }]}>
                  +${whatIfResult.estimatedGain.toLocaleString('en-US', { minimumFractionDigits: 0 })}
                </Text>
              </View>
              <Pressable onPress={exportWhatIf} disabled={!!exporting} style={[styles.smallBtn, { backgroundColor: colors.background, borderColor: colors.border, marginTop: 12, alignSelf: 'flex-start' }]}>
                <Text style={[styles.smallBtnText, { color: colors.tint }]}>{exporting ? '…' : 'Export'}</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Growth chart */}
        {growthPoints.length >= 2 && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{t('invest_growth')}</Text>
            <GrowthChart points={growthPoints} height={200} />
          </View>
        )}

        {/* Asset mix by age & risk */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{t('invest_asset_mix')}</Text>
          <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>{t('invest_by_age')}</Text>
          <View style={styles.inputRow}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('invest_age')}</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
              placeholder="30"
              placeholderTextColor={colors.textSecondary}
              value={userAge}
              onChangeText={setUserAge}
              keyboardType="numeric"
            />
          </View>
          <View style={[styles.allocationBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <View style={styles.allocationRow}>
              <Text style={[styles.allocationLabel, { color: colors.text }]}>{t('invest_stocks')}</Text>
              <View style={[styles.allocationTrack, { backgroundColor: colors.border + '40' }]}>
                <View style={[styles.allocationFill, { backgroundColor: RISK_COLORS.aggressive + '80', width: `${assetMix.stocks}%` }]} />
              </View>
              <Text style={[styles.allocationPct, { color: colors.text }]}>{assetMix.stocks}%</Text>
            </View>
            <View style={styles.allocationRow}>
              <Text style={[styles.allocationLabel, { color: colors.text }]}>{t('invest_bonds')}</Text>
              <View style={[styles.allocationTrack, { backgroundColor: colors.border + '40' }]}>
                <View style={[styles.allocationFill, { backgroundColor: RISK_COLORS.conservative + '80', width: `${assetMix.bonds}%` }]} />
              </View>
              <Text style={[styles.allocationPct, { color: colors.text }]}>{assetMix.bonds}%</Text>
            </View>
            <View style={styles.allocationRow}>
              <Text style={[styles.allocationLabel, { color: colors.text }]}>{t('invest_cash')}</Text>
              <View style={[styles.allocationTrack, { backgroundColor: colors.border + '40' }]}>
                <View style={[styles.allocationFill, { backgroundColor: colors.tint + '80', width: `${assetMix.cash}%` }]} />
              </View>
              <Text style={[styles.allocationPct, { color: colors.text }]}>{assetMix.cash}%</Text>
            </View>
          </View>
        </View>

        {/* Risk vs return visualization */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{t('invest_risk_adj')}</Text>
          <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
            Expected return vs volatility by risk profile.
          </Text>
          {RISK_ADJUSTED.map((r) => {
            const rc = RISK_COLORS[r.profile];
            const maxRet = Math.max(...RISK_ADJUSTED.map((x) => x.expectedReturnPct));
            const retWidth = `${(r.expectedReturnPct / maxRet) * 100}%`;
            return (
              <View key={r.profile} style={styles.riskBarRow}>
                <Text style={[styles.riskBarLabel, { color: colors.text }]}>{r.label}</Text>
                <View style={[styles.riskBarTrack, { backgroundColor: colors.background }]}>
                  <View style={[styles.riskBarFill, { backgroundColor: rc, width: retWidth }]} />
                </View>
                <Text style={[styles.riskBarValue, { color: rc }]}>{r.expectedReturnPct}%</Text>
              </View>
            );
          })}
        </View>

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
                <Pressable
                  key={opt.key}
                  style={[
                    styles.riskTile,
                    {
                      backgroundColor: sel ? rc + '15' : colors.background,
                      borderColor: sel ? rc : colors.border,
                      borderWidth: sel ? 2 : 1,
                    },
                  ]}
                  onPress={() => setRiskTolerance(opt.key)}
                  disabled={updatingRisk}
                >
                  <Text style={styles.riskEmoji}>{opt.emoji}</Text>
                  <Text style={[styles.riskTileLabel, { color: sel ? rc : colors.text }]}>{t(opt.labelKey)}</Text>
                  <Text style={[styles.riskTileDesc, { color: colors.textSecondary }]}>{opt.desc}</Text>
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
            value={goal}
            onChangeText={setGoal}
          />
          <Pressable style={[styles.primaryBtn, { backgroundColor: colors.tint }]} onPress={fetchAdvice} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryBtnText}>✨ Get AI advice</Text>
            )}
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
              const riskC = opt.risk === 'low' ? colors.positive : opt.risk === 'high' ? colors.negative : colors.warning;
              return (
                <View
                  key={i}
                  style={[styles.optionCard, { backgroundColor: colors.background, borderColor: colors.border }]}
                >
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
            <View
              style={[styles.disclaimerBox, { backgroundColor: colors.warningMuted, borderColor: colors.warning + '50' }]}
            >
              <Text style={[styles.disclaimerText, { color: colors.warning }]}>⚠ {advice.disclaimer}</Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Add/Edit holding modal */}
      <Modal visible={showHoldingModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setShowHoldingModal(false)} />
          <View style={[styles.modalContent, { backgroundColor: colors.background }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingHolding ? 'Edit holding' : t('invest_add_holding')}
            </Text>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('invest_asset_type')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              {assetTypes.map((at) => (
                <Pressable
                  key={at.value}
                  onPress={() => setHoldingForm((p) => ({ ...p, asset_type: at.value }))}
                  style={[
                    styles.assetTypeChip,
                    { borderColor: holdingForm.asset_type === at.value ? colors.tint : colors.border, backgroundColor: holdingForm.asset_type === at.value ? colors.tint + '20' : colors.card },
                  ]}>
                  <Text style={[styles.assetTypeChipText, { color: holdingForm.asset_type === at.value ? colors.tint : colors.text }]}>{at.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card, marginBottom: 12 }]}
              placeholder={holdingForm.asset_type === 'stock' || holdingForm.asset_type === 'etf' ? t('invest_symbol') : 'Name (e.g. Coffee Farm, Airbnb Nairobi)'}
              placeholderTextColor={colors.textSecondary}
              value={holdingForm.symbol}
              onChangeText={(v) => setHoldingForm((p) => ({ ...p, symbol: v }))}
              autoCapitalize={holdingForm.asset_type === 'stock' || holdingForm.asset_type === 'etf' ? 'characters' : 'words'}
              editable={!editingHolding}
            />
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card, marginBottom: 12 }]}
              placeholder={t('invest_quantity')}
              placeholderTextColor={colors.textSecondary}
              value={holdingForm.quantity ? String(holdingForm.quantity) : ''}
              onChangeText={(v) => setHoldingForm((p) => ({ ...p, quantity: parseFloat(v) || 0 }))}
              keyboardType="decimal-pad"
            />
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card, marginBottom: 12 }]}
              placeholder={t('invest_avg_cost')}
              placeholderTextColor={colors.textSecondary}
              value={holdingForm.avg_cost ? String(holdingForm.avg_cost) : ''}
              onChangeText={(v) => setHoldingForm((p) => ({ ...p, avg_cost: parseFloat(v) || 0 }))}
              keyboardType="decimal-pad"
            />
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: colors.border }]}
                onPress={() => setShowHoldingModal(false)}
              >
                <Text style={[styles.modalBtnText, { color: colors.text }]}>{t('cancel')}</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: colors.tint }]}
                onPress={saveHolding}
                disabled={savingHolding}
              >
                {savingHolding ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.modalBtnTextPrimary}>{t('save')}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <UpgradeModal visible={showUpgrade} onClose={() => setShowUpgrade(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingBottom: 48 },

  pageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  pageTitle: { fontSize: 28, fontWeight: '800' },
  riskBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  riskDot: { width: 8, height: 8, borderRadius: 4 },
  riskBadgeText: { fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },

  card: {
    marginHorizontal: 20,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    marginBottom: 16,
    overflow: 'hidden',
  },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  cardRowActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  smallBtnText: { fontSize: 13, fontWeight: '600' },
  cardTitle: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  cardSubtitle: { fontSize: 14, lineHeight: 20, marginBottom: 12 },

  addBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  addBtnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  emptyText: { fontSize: 14, color: '#666' },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    marginBottom: 10,
  },
  totalLabel: { fontSize: 13 },
  totalValue: { fontSize: 16, fontWeight: '700' },
  holdingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  holdingSymbol: { fontSize: 16, fontWeight: '700' },
  holdingMeta: { fontSize: 12, marginTop: 2 },
  holdingRight: { alignItems: 'flex-end' },
  holdingValue: { fontSize: 15, fontWeight: '600' },
  holdingPnl: { fontSize: 12, fontWeight: '600', marginTop: 2 },

  inputRow: { marginBottom: 10 },
  inputLabel: { fontSize: 13, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  resultBox: { borderRadius: 14, padding: 16, marginTop: 12 },
  resultRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  resultLabel: { fontSize: 13 },
  resultValue: { fontSize: 16, fontWeight: '700' },

  allocationBox: { borderRadius: 14, padding: 14, marginTop: 8, borderWidth: 1 },
  allocationRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 10 },
  allocationLabel: { fontSize: 13, width: 60 },
  allocationTrack: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  allocationFill: { height: '100%', borderRadius: 5 },
  allocationPct: { fontSize: 13, fontWeight: '600', width: 36 },

  riskBarRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  riskBarLabel: { width: 90, fontSize: 13 },
  riskBarTrack: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  riskBarFill: { height: '100%', borderRadius: 4 },
  riskBarValue: { fontSize: 13, fontWeight: '700', width: 36 },

  riskGrid: { flexDirection: 'row', gap: 10 },
  riskTile: {
    flex: 1,
    borderRadius: 16,
    padding: 14,
    alignItems: 'center',
    gap: 4,
    position: 'relative',
  },
  riskEmoji: { fontSize: 26, marginBottom: 4 },
  riskTileLabel: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  riskTileDesc: { fontSize: 11, textAlign: 'center', lineHeight: 16 },
  riskTileCheck: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  riskTileCheckText: { color: '#fff', fontSize: 11, fontWeight: '800' },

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

  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 40,
  },
  modalTitle: { fontSize: 20, fontWeight: '700', marginBottom: 20 },
  assetTypeChip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, marginRight: 8 },
  assetTypeChipText: { fontSize: 13, fontWeight: '600' },
  modalActions: { flexDirection: 'row', gap: 12, marginTop: 20 },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  modalBtnText: { fontSize: 16, fontWeight: '600' },
  modalBtnTextPrimary: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
