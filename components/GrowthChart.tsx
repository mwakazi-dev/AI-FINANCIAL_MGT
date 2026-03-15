/**
 * GrowthChart — SVG-based line chart for projected portfolio growth.
 * Interactive: tap on chart to show tooltip with year & value.
 */
import React, { useState } from 'react';
import { View, Text, StyleSheet, Dimensions, Pressable } from 'react-native';
import Svg, { Path, Line, Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import type { GrowthPoint } from '@/lib/invest';

type Props = {
  points: GrowthPoint[];
  height?: number;
  width?: number;
  showArea?: boolean;
  interactive?: boolean;
};

const PADDING = { top: 20, right: 12, bottom: 44, left: 48 };

const SCREEN_WIDTH = Dimensions.get('window').width;

function findNearestIndex(points: GrowthPoint[], xFrac: number): number {
  if (points.length <= 1) return 0;
  const i = Math.round(xFrac * (points.length - 1));
  return Math.max(0, Math.min(i, points.length - 1));
}

export default function GrowthChart({ points, height = 180, width, showArea = true, interactive = true }: Props) {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const [scrubIndex, setScrubIndex] = useState(points.length > 0 ? points.length - 1 : 0);
  const [tooltipPoint, setTooltipPoint] = useState<GrowthPoint | null>(null);

  const w = width ?? SCREEN_WIDTH - 40;
  const chartWidth = w - PADDING.left - PADDING.right;
  const chartHeight = height - PADDING.top - PADDING.bottom - (interactive ? 28 : 0);

  if (points.length < 2) {
    return (
      <View style={[styles.wrapper, { height }]}>
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
          Add contributions & years to see projection
        </Text>
      </View>
    );
  }

  const minVal = Math.min(...points.map((p) => p.value), 0);
  const maxVal = Math.max(...points.map((p) => p.value));
  const range = maxVal - minVal || 1;
  const xScale = chartWidth / (points.length - 1);
  const yScale = chartHeight / range;

  const toX = (i: number) => PADDING.left + i * xScale;
  const toY = (v: number) => PADDING.top + chartHeight - (v - minVal) * yScale;

  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toY(p.value)}`)
    .join(' ');

  const areaD =
    showArea && pathD
      ? `${pathD} L ${toX(points.length - 1)} ${PADDING.top + chartHeight} L ${toX(0)} ${PADDING.top + chartHeight} Z`
      : '';

  const gradientId = 'growthGradient';

  const displayPoint = tooltipPoint ?? points[scrubIndex] ?? points[points.length - 1];

  const handlePress = (evt: { nativeEvent: { locationX: number } }) => {
    if (!interactive || points.length < 2) return;
    const relX = evt.nativeEvent.locationX - PADDING.left;
    const xFrac = Math.max(0, Math.min(1, relX / chartWidth));
    const idx = findNearestIndex(points, xFrac);
    setScrubIndex(idx);
    setTooltipPoint(points[idx]);
    setTimeout(() => setTooltipPoint(null), 2500);
  };

  return (
    <View style={[styles.wrapper, { width: w, height: height + (interactive ? 28 : 0) }]}>
      {/* Tooltip */}
      {interactive && (tooltipPoint || scrubIndex >= 0) && (
        <View style={[styles.tooltip, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.tooltipYear, { color: colors.text }]}>Year {displayPoint.year}</Text>
          <Text style={[styles.tooltipValue, { color: colors.tint }]}>
            {formatShort(displayPoint.value)}
          </Text>
        </View>
      )}

      <Pressable onPress={handlePress} style={styles.chartPressable}>
        <Svg width={w} height={height} style={styles.svg} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.tint} stopOpacity="0.35" />
              <Stop offset="1" stopColor={colors.tint} stopOpacity="0" />
            </LinearGradient>
          </Defs>

          {[0.25, 0.5, 0.75].map((frac) => {
            const y = PADDING.top + chartHeight * (1 - frac);
            return (
              <Line
                key={frac}
                x1={PADDING.left}
                y1={y}
                x2={PADDING.left + chartWidth}
                y2={y}
                stroke={colors.border}
                strokeWidth={0.5}
                opacity={0.6}
              />
            );
          })}

          {showArea && areaD && <Path d={areaD} fill={`url(#${gradientId})`} />}

          <Path
            d={pathD}
            fill="none"
            stroke={colors.tint}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {interactive && scrubIndex >= 0 && scrubIndex < points.length && (
            <Circle
              cx={toX(scrubIndex)}
              cy={toY(points[scrubIndex].value)}
              r={6}
              fill={colors.tint}
              stroke="#fff"
              strokeWidth={2}
            />
          )}
          {!interactive && points.length > 0 && (
            <Circle
              cx={toX(points.length - 1)}
              cy={toY(points[points.length - 1].value)}
              r={5}
              fill={colors.tint}
            />
          )}
        </Svg>
      </Pressable>

      {/* Year scrubber — tap years to jump */}
      {interactive && points.length > 1 && (
        <View style={styles.scrubberRow}>
          {[0, Math.floor(points.length / 3), Math.floor((2 * points.length) / 3), points.length - 1]
            .filter((_, i, arr) => arr.indexOf(arr[i]) === i)
            .map((idx) => (
              <Pressable
                key={idx}
                onPress={() => { setScrubIndex(idx); setTooltipPoint(points[idx]); setTimeout(() => setTooltipPoint(null), 2000); }}
                style={[styles.scrubberBtn, scrubIndex === idx && { backgroundColor: colors.tint + '30' }]}
              >
                <Text style={[styles.scrubberBtnText, { color: scrubIndex === idx ? colors.tint : colors.textSecondary }]}>
                  Y{points[idx]?.year ?? 0}
                </Text>
              </Pressable>
            ))}
        </View>
      )}

      <View style={[styles.yLabels, { top: PADDING.top, height: chartHeight }]}>
        <Text style={[styles.yLabel, { color: colors.textSecondary }]}>{formatShort(maxVal)}</Text>
        <Text style={[styles.yLabel, { color: colors.textSecondary }]}>{formatShort(minVal + range * 0.5)}</Text>
        <Text style={[styles.yLabel, { color: colors.textSecondary }]}>{formatShort(minVal)}</Text>
      </View>
    </View>
  );
}

function formatShort(v: number): string {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(1)}K`;
  return `$${Math.round(v)}`;
}

const styles = StyleSheet.create({
  wrapper: { position: 'relative' },
  svg: {},
  chartPressable: { width: '100%' },
  emptyText: { fontSize: 13, textAlign: 'center', paddingVertical: 24 },
  tooltip: {
    position: 'absolute',
    top: 4,
    right: PADDING.right,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  tooltipYear: { fontSize: 12 },
  tooltipValue: { fontSize: 16, fontWeight: '700' },
  scrubberRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4, paddingTop: 8 },
  scrubberBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  scrubberBtnText: { fontSize: 12, fontWeight: '600' },
  yLabels: { position: 'absolute', left: 0, width: PADDING.left - 4, justifyContent: 'space-between' },
  yLabel: { fontSize: 10 },
});
