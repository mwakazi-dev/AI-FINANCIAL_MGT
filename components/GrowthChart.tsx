/**
 * GrowthChart — SVG-based line chart for projected portfolio growth.
 * Uses react-native-svg.
 */
import React from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import Svg, { Path, Line, Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import type { GrowthPoint } from '@/lib/invest';

type Props = {
  points: GrowthPoint[];
  height?: number;
  width?: number;
  showArea?: boolean;
};

const PADDING = { top: 20, right: 12, bottom: 24, left: 48 };

const SCREEN_WIDTH = Dimensions.get('window').width;

export default function GrowthChart({ points, height = 180, width, showArea = true }: Props) {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const w = width ?? SCREEN_WIDTH - 40;
  const chartWidth = w - PADDING.left - PADDING.right;
  const chartHeight = height - PADDING.top - PADDING.bottom;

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

  return (
    <View style={[styles.wrapper, { width: w, height }]}>
      <Svg width={w} height={height} style={styles.svg}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.tint} stopOpacity="0.35" />
            <Stop offset="1" stopColor={colors.tint} stopOpacity="0" />
          </LinearGradient>
        </Defs>

        {/* Grid lines (horizontal) */}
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

        {/* Area fill */}
        {showArea && areaD && (
          <Path d={areaD} fill={`url(#${gradientId})`} />
        )}

        {/* Line */}
        <Path
          d={pathD}
          fill="none"
          stroke={colors.tint}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* End marker */}
        {points.length > 0 && (
          <Circle
            cx={toX(points.length - 1)}
            cy={toY(points[points.length - 1].value)}
            r={5}
            fill={colors.tint}
          />
        )}
      </Svg>

      {/* Y-axis labels */}
      <View style={[styles.yLabels, { top: PADDING.top, height: chartHeight }]}>
        <Text style={[styles.yLabel, { color: colors.textSecondary }]}>
          {formatShort(maxVal)}
        </Text>
        <Text style={[styles.yLabel, { color: colors.textSecondary }]}>
          {formatShort(minVal + range * 0.5)}
        </Text>
        <Text style={[styles.yLabel, { color: colors.textSecondary }]}>
          {formatShort(minVal)}
        </Text>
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
  emptyText: { fontSize: 13, textAlign: 'center', paddingVertical: 24 },
  yLabels: { position: 'absolute', left: 0, width: PADDING.left - 4, justifyContent: 'space-between' },
  yLabel: { fontSize: 10 },
});
