/**
 * Full-screen overlay for the in-app tour. Spotlights the relevant UI for each step.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View, Text, Pressable, Modal } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTour, TOUR_STEPS, TOUR_STEP_ROUTES } from '@/contexts/TourContext';

export default function TourOverlay() {
  const { visible, stepIndex, currentStep, targetLayout, nextStep, skipTour, finishTour } = useTour();
  const { t } = useLanguage();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const isLast = currentStep && stepIndex === TOUR_STEPS.length - 1;

  useEffect(() => {
    if (!visible || !currentStep) return;
    const route = TOUR_STEP_ROUTES[currentStep.id];
    if (route) router.replace(route as any);
  }, [visible, currentStep?.id]);

  if (!visible || !currentStep) return null;

  const title = t(currentStep.titleKey as import('@/contexts/LanguageContext').TranslationKey);
  const body = t(currentStep.bodyKey as import('@/contexts/LanguageContext').TranslationKey);

  const hasSpotlight = targetLayout && targetLayout.width > 0 && targetLayout.height > 0;
  const padding = 8;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={skipTour}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={skipTour} />
        {hasSpotlight && targetLayout ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <View style={[styles.mask, { backgroundColor: 'rgba(0,0,0,0.65)', top: 0, left: 0, right: 0, height: targetLayout.y - padding }]} />
            <View style={[styles.mask, { backgroundColor: 'rgba(0,0,0,0.65)', top: targetLayout.y + targetLayout.height + padding, left: 0, right: 0, bottom: 0 }]} />
            <View style={[styles.mask, { backgroundColor: 'rgba(0,0,0,0.65)', top: targetLayout.y - padding, left: 0, width: targetLayout.x - padding, height: targetLayout.height + 2 * padding }]} />
            <View style={[styles.mask, { backgroundColor: 'rgba(0,0,0,0.65)', top: targetLayout.y - padding, left: targetLayout.x + targetLayout.width + padding, right: 0, height: targetLayout.height + 2 * padding }]} />
          </View>
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.6)' }]} />
        )}
        <Pressable style={StyleSheet.absoluteFill} onPress={skipTour} />
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              bottom: insets.bottom + 24,
              marginHorizontal: 20,
            },
          ]}
          pointerEvents="box-none"
        >
          <View style={styles.indicatorRow}>
            {TOUR_STEPS.map((_, i) => (
              <View
                key={i}
                style={[
                  styles.dot,
                  {
                    backgroundColor: i === stepIndex ? colors.tint : colors.border,
                    opacity: i === stepIndex ? 1 : 0.5,
                  },
                ]}
              />
            ))}
          </View>
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{body}</Text>
          <View style={[styles.actions, { marginTop: 20 }]}>
            <Pressable
              style={[styles.skipBtn, { borderColor: colors.border }]}
              onPress={skipTour}
            >
              <Text style={[styles.skipText, { color: colors.textSecondary }]}>{t('tour_skip')}</Text>
            </Pressable>
            <Pressable
              style={[styles.nextBtn, { backgroundColor: colors.tint }]}
              onPress={isLast ? finishTour : nextStep}
            >
              <Text style={styles.nextText}>
                {isLast ? t('tour_done') : t('tour_next')}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  mask: {
    position: 'absolute',
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    paddingTop: 20,
  },
  indicatorRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 16,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 10,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  skipBtn: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
    borderWidth: 1,
  },
  skipText: {
    fontSize: 16,
    fontWeight: '600',
  },
  nextBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  nextText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
});
