/**
 * StockTicker — horizontally auto-scrolling live market ticker.
 * Fetches real quotes from Yahoo Finance; falls back to mock data offline.
 *
 * Props:
 *   compact  – smaller pill style for the Home screen banner
 *   (default) – full card style for the Invest screen
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  Text,
  Pressable,
  ActivityIndicator,
  Dimensions,
} from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import {
  fetchStockQuotes,
  formatPrice,
  formatChange,
  FALLBACK_QUOTES,
  type StockQuote,
} from '@/lib/stocks';

const FINNHUB_KEY = process.env.EXPO_PUBLIC_FINNHUB_API_KEY ?? '';

const SCREEN_WIDTH = Dimensions.get('window').width;
// Width of each ticker chip — used to calculate total scroll distance
const CHIP_WIDTH = 140;
const CHIP_GAP = 12;
const CHIP_TOTAL = CHIP_WIDTH + CHIP_GAP;
// Pixels per second for the scroll animation
const SCROLL_SPEED = 55;
// Refresh market data every 90 seconds
const REFRESH_MS = 90_000;

type Props = {
  compact?: boolean;
};

export default function StockTicker({ compact = false }: Props) {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const [quotes, setQuotes] = useState<StockQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [isLive, setIsLive] = useState(false);
  const translateX = useRef(new Animated.Value(0)).current;
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  const load = async () => {
    const data = await fetchStockQuotes();
    // Detect if we got live data (first symbol price differs from fallback)
    const live = data.length > 0 && data[0].price !== FALLBACK_QUOTES[0]?.price;
    setIsLive(live);
    setQuotes(data);
    setLoading(false);
    setLastUpdated(new Date());
  };

  useEffect(() => {
    load();
    const interval = setInterval(load, REFRESH_MS);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (quotes.length === 0) return;

    // Duplicate the list so the scroll loops seamlessly
    const totalWidth = quotes.length * CHIP_TOTAL * 2;
    const duration = (totalWidth / SCROLL_SPEED) * 1000;

    translateX.setValue(0);
    animRef.current = Animated.loop(
      Animated.timing(translateX, {
        toValue: -(quotes.length * CHIP_TOTAL),
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    animRef.current.start();

    return () => animRef.current?.stop();
  }, [quotes]);

  if (loading) {
    return (
      <View style={[styles.loadingRow, { backgroundColor: colors.card }]}>
        <ActivityIndicator size="small" color={colors.tint} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Loading market data…
        </Text>
      </View>
    );
  }

  // Render duplicated list for seamless loop
  const doubled = [...quotes, ...quotes];

  return (
    <View style={[
      styles.wrapper,
      compact ? styles.wrapperCompact : styles.wrapperFull,
      { backgroundColor: compact ? colors.card : colors.background },
    ]}>
      {!compact && (
        <View style={styles.header}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>📈 Live Markets</Text>
          <View style={styles.headerRight}>
            <View style={[styles.liveDot, {
              backgroundColor: isLive ? colors.positive : colors.warning,
            }]} />
            <Text style={[styles.liveLabel, { color: colors.textSecondary }]}>
              {isLive ? 'LIVE' : FINNHUB_KEY ? 'LOADING' : 'ADD KEY'}
            </Text>
            <Pressable onPress={load} style={styles.refreshBtn}>
              <Text style={[styles.refreshText, { color: colors.tint }]}>↻ Refresh</Text>
            </Pressable>
          </View>
        </View>
      )}

      <View style={styles.overflow}>
        <Animated.View style={[styles.track, { transform: [{ translateX }] }]}>
          {doubled.map((q, i) => {
            const isUp = q.changePercent >= 0;
            const changeColor = isUp ? colors.positive : colors.negative;
            return (
              <View
                key={`${q.symbol}-${i}`}
                style={[
                  styles.chip,
                  compact ? styles.chipCompact : styles.chipFull,
                  {
                    backgroundColor: compact
                      ? colors.background
                      : colorScheme === 'dark'
                        ? '#1a2535'
                        : '#f0f7f4',
                    borderColor: colors.border,
                    width: CHIP_WIDTH,
                  },
                ]}>
                <Text style={[styles.chipSymbol, { color: colors.text }]} numberOfLines={1}>
                  {q.symbol}
                </Text>
                <Text style={[styles.chipPrice, { color: colors.text }]} numberOfLines={1}>
                  {formatPrice(q.price, q.currency)}
                </Text>
                <View style={[styles.changePill, { backgroundColor: changeColor + '22' }]}>
                  <Text style={[styles.chipChange, { color: changeColor }]}>
                    {isUp ? '▲' : '▼'} {formatChange(q.changePercent)}
                  </Text>
                </View>
              </View>
            );
          })}
        </Animated.View>
      </View>

      {!compact && lastUpdated && (
        <Text style={[styles.updatedAt, { color: colors.textSecondary }]}>
          Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          {' '}· Data via Yahoo Finance
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  loadingText: { fontSize: 13 },

  wrapper: { overflow: 'hidden' },
  wrapperCompact: {
    borderRadius: 0,
    paddingVertical: 8,
  },
  wrapperFull: {
    borderRadius: 16,
    paddingBottom: 12,
    marginBottom: 4,
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  liveLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  refreshBtn: { marginLeft: 10 },
  refreshText: { fontSize: 13, fontWeight: '600' },

  overflow: {
    overflow: 'hidden',
    width: SCREEN_WIDTH,
  },
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    gap: CHIP_GAP,
  },

  chip: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  chipCompact: { paddingVertical: 6 },
  chipFull: { paddingVertical: 10 },

  chipSymbol: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
  chipPrice: { fontSize: 14, fontWeight: '600' },
  changePill: {
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  chipChange: { fontSize: 11, fontWeight: '600' },

  updatedAt: {
    fontSize: 11,
    textAlign: 'right',
    paddingHorizontal: 16,
    marginTop: 6,
  },
});
