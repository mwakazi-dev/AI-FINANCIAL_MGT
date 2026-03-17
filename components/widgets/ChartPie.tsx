import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Path, G, Circle } from 'react-native-svg';

export type PieSegment = { label: string; value: number; color: string };

/** Generate SVG arc path. Percent 0 = top (12 o'clock), clockwise. */
function arcPath(startPct: number, endPct: number, radius: number, cx: number, cy: number): string {
  if (endPct - startPct >= 100) {
    return `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${cy - radius} Z`;
  }
  const start = (startPct / 100) * 2 * Math.PI - Math.PI / 2;
  const end = (endPct / 100) * 2 * Math.PI - Math.PI / 2;
  const x1 = cx + radius * Math.cos(start);
  const y1 = cy + radius * Math.sin(start);
  const x2 = cx + radius * Math.cos(end);
  const y2 = cy + radius * Math.sin(end);
  const large = endPct - startPct > 50 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`;
}

/** Donut segment path (ring with inner hole). Avoids solid circle when one segment is 100%. */
function donutPath(startPct: number, endPct: number, outerR: number, innerR: number, cx: number, cy: number): string {
  const span = endPct - startPct;
  if (span >= 99.99) {
    // Full circle: use path for ring (avoids degenerate arc)
    const e = 0.01;
    return `M ${cx} ${cy - outerR} A ${outerR} ${outerR} 0 1 1 ${cx - e} ${cy - outerR} ` +
      `L ${cx - e} ${cy - innerR} A ${innerR} ${innerR} 0 1 0 ${cx} ${cy - innerR} L ${cx} ${cy - outerR} Z`;
  }
  const start = (startPct / 100) * 2 * Math.PI - Math.PI / 2;
  const end = (endPct / 100) * 2 * Math.PI - Math.PI / 2;
  const x1o = cx + outerR * Math.cos(start);
  const y1o = cy + outerR * Math.sin(start);
  const x2o = cx + outerR * Math.cos(end);
  const y2o = cy + outerR * Math.sin(end);
  const x2i = cx + innerR * Math.cos(end);
  const y2i = cy + innerR * Math.sin(end);
  const x1i = cx + innerR * Math.cos(start);
  const y1i = cy + innerR * Math.sin(start);
  const large = span > 50 ? 1 : 0;
  return `M ${x1o} ${y1o} A ${outerR} ${outerR} 0 ${large} 1 ${x2o} ${y2o} L ${x2i} ${y2i} A ${innerR} ${innerR} 0 ${large} 0 ${x1i} ${y1i} Z`;
}

type ChartPieProps = {
  data: PieSegment[];
  size?: number;
  showLabels?: boolean;
  textColor?: string;
  /** Use donut (ring) style - better when one segment is 100% (avoids solid circle). */
  donut?: boolean;
};

const DEFAULT_COLORS = ['#0D9488', '#7C3AED', '#2563EB', '#D97706', '#DC2626', '#059669', '#6366F1', '#EC4899'];

export default function ChartPie({ data, size = 120, showLabels = true, textColor = '#333', donut = true }: ChartPieProps) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total <= 0) return null;

  const cx = size / 2;
  const cy = size / 2;
  const outerR = Math.min(cx, cy) - 4;
  const innerR = donut ? outerR * 0.5 : 0; // hole radius for donut

  let cum = 0;
  const segments = data.map((d, i) => {
    const pct = (d.value / total) * 100;
    const start = cum;
    cum += pct;
    const color = d.color || DEFAULT_COLORS[i % DEFAULT_COLORS.length];
    const path = donut
      ? donutPath(start, cum, outerR, innerR, cx, cy)
      : arcPath(start, cum, outerR, cx, cy);
    return { ...d, color, startPct: start, endPct: cum, path };
  });

  const isSingleFull = segments.length === 1 && segments[0].endPct - segments[0].startPct >= 99.99;

  return (
    <View style={styles.wrap}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <G>
          {isSingleFull && donut ? (
            <Circle
              cx={cx}
              cy={cy}
              r={(outerR + innerR) / 2}
              fill="none"
              stroke={segments[0].color}
              strokeWidth={outerR - innerR}
            />
          ) : (
            segments.map((s, i) => (
              <Path key={i} d={s.path} fill={s.color} stroke="#fff" strokeWidth={segments.length > 1 ? 1 : 0} />
            ))
          )}
        </G>
      </Svg>
      {showLabels && (
        <View style={styles.legend}>
          {segments.map((s, i) => (
            <View key={i} style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: s.color }]} />
              <Text style={[styles.legendText, { color: textColor }]} numberOfLines={1}>
                {s.label}: {((s.value / total) * 100).toFixed(0)}%
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  legend: { flex: 1, minWidth: 100 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 12, flex: 1 },
});
