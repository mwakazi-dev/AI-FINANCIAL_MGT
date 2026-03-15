/**
 * Animated Valmo splash screen. Shows while app loads, then fades out.
 */
import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Dimensions } from 'react-native';

const { width } = Dimensions.get('window');

interface AnimatedSplashProps {
  ready?: boolean;
  onComplete?: () => void;
}

export default function AnimatedSplash({ ready = false, onComplete }: AnimatedSplashProps) {
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const shimmerOpacity = useRef(new Animated.Value(0.3)).current;
  const pulseScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Entrance: fade in + scale up
    Animated.parallel([
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
      Animated.spring(logoScale, {
        toValue: 1,
        friction: 6,
        tension: 80,
        useNativeDriver: true,
      }),
    ]).start();

    // Shimmer loop
    const shimmer = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerOpacity, {
          toValue: 0.7,
          duration: 1200,
          useNativeDriver: true,
        }),
        Animated.timing(shimmerOpacity, {
          toValue: 0.3,
          duration: 1200,
          useNativeDriver: true,
        }),
      ])
    );
    shimmer.start();

    // Subtle pulse on logo
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseScale, {
          toValue: 1.03,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(pulseScale, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();

    return () => {
      shimmer.stop();
      pulse.stop();
    };
  }, []);

  // Exit animation when ready
  useEffect(() => {
    if (!ready || !onComplete) return;
    Animated.timing(logoOpacity, {
      toValue: 0,
      duration: 400,
      useNativeDriver: true,
    }).start(() => onComplete());
  }, [ready, onComplete]);

  return (
    <View style={styles.container}>
      {/* Teal tint overlay */}
      <View style={styles.bgInner} />

      {/* Glow ring */}
      <Animated.View style={[styles.glowRing, { opacity: shimmerOpacity }]} />

      {/* Logo */}
      <Animated.View
        style={[
          styles.logoWrap,
          {
            opacity: logoOpacity,
            transform: [{ scale: logoScale }],
          },
        ]}
      >
        <View style={styles.logoInner}>
          <Text style={styles.logoText}>V</Text>
        </View>
      </Animated.View>

      {/* Brand name */}
      <Animated.Text style={[styles.brandName, { opacity: logoOpacity }]}>
        Valmo
      </Animated.Text>
      <Animated.Text style={[styles.tagline, { opacity: logoOpacity }]}>
        Your AI-powered money manager
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0a1628',
  },
  bgInner: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0D9488',
    opacity: 0.12,
  },
  glowRing: {
    position: 'absolute',
    width: width * 0.6,
    height: width * 0.6,
    borderRadius: width * 0.3,
    borderWidth: 2,
    borderColor: 'rgba(13, 148, 136, 0.4)',
    backgroundColor: 'transparent',
  },
  logoWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#0D9488',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0D9488',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 12,
  },
  logoInner: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoText: {
    fontSize: 42,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -1,
  },
  brandName: {
    marginTop: 24,
    fontSize: 36,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: 2,
  },
  tagline: {
    marginTop: 8,
    fontSize: 15,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.7)',
  },
});
