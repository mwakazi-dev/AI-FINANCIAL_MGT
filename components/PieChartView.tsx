/**
 * Pure View-based pie chart (no SVG) to avoid topSvgLayout on Fabric.
 * Renders segments as thin rotated slices.
 */
import React from 'react';
import { View, StyleSheet } from 'react-native';

const SLICES = 72; // 360/5 degrees per slice
const RADIUS = 76;

export interface PieSegment {
  value: number;
  color: string;
}

export default function PieChartView({
  data,
  size = RADIUS * 2,
}: {
  data: PieSegment[];
  size?: number;
}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total <= 0) return null;

  const r = size / 2;
  const sliceAngle = 360 / SLICES;
  const segmentColors: string[] = [];
  let idx = 0;
  data.forEach((seg) => {
    const count = Math.round((seg.value / total) * SLICES);
    for (let i = 0; i < count && segmentColors.length < SLICES; i++) {
      segmentColors.push(seg.color);
    }
    idx++;
  });
  while (segmentColors.length < SLICES) {
    segmentColors.push(data[data.length - 1]?.color ?? '#ccc');
  }

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <View style={[styles.circle, { width: size, height: size, borderRadius: r }]} pointerEvents="none">
        {segmentColors.slice(0, SLICES).map((color, i) => (
          <View
            key={i}
            style={[
              styles.slice,
              {
                left: r - 1,
                width: 2,
                height: r,
                backgroundColor: color,
                transform: [
                  { translateY: -r / 2 },
                  { rotate: `${i * sliceAngle}deg` },
                  { translateY: r / 2 },
                ],
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    overflow: 'hidden',
    position: 'relative',
  },
  slice: {
    position: 'absolute',
    top: 0,
  },
});
