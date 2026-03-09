/**
 * More hub: secondary destinations (Budget, Invest, Reports, Blogs, Library).
 * Keeps the bottom app bar to 4 items.
 */
import React from 'react';
import { StyleSheet, ScrollView, Pressable, View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useLanguage } from '@/contexts/LanguageContext';

const ITEMS: { route: string; labelKey: 'tab_budget' | 'tab_invest' | 'tab_reports' | 'tab_blogs' | 'tab_library'; ios: string; android: string }[] = [
  { route: '/(tabs)/budget',  labelKey: 'tab_budget',  ios: 'chart.pie.fill',              android: 'pie_chart' },
  { route: '/(tabs)/invest',  labelKey: 'tab_invest',  ios: 'chart.line.uptrend.xyaxis',    android: 'trending_up' },
  { route: '/(tabs)/reports', labelKey: 'tab_reports', ios: 'chart.bar.doc.horizontal',   android: 'assessment' },
  { route: '/(tabs)/blogs',   labelKey: 'tab_blogs',   ios: 'book.closed.fill',            android: 'menu_book' },
  { route: '/(tabs)/library', labelKey: 'tab_library', ios: 'books.vertical.fill',         android: 'menu_book' },
];

export default function MoreScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { t } = useLanguage();
  const router = useRouter();

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={[styles.title, { color: colors.text }]}>{t('tab_more')}</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('more_subtitle')}</Text>
      <View style={styles.grid}>
        {ITEMS.map((item) => (
          <Pressable
            key={item.route}
            style={({ pressed }) => [
              styles.card,
              { backgroundColor: colors.card, borderColor: colors.border },
              pressed && styles.cardPressed,
            ]}
            onPress={() => router.push(item.route as any)}
          >
            <View style={[styles.iconWrap, { backgroundColor: colors.background }]}>
              <SymbolView
                name={{ ios: item.ios, android: item.android, web: 'dashboard' }}
                tintColor={colors.tint}
                size={28}
              />
            </View>
            <Text style={[styles.label, { color: colors.text }]}>{t(item.labelKey)}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  title: { fontSize: 28, fontWeight: '800', marginBottom: 4 },
  subtitle: { fontSize: 15, marginBottom: 24 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: {
    width: '47%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    minHeight: 100,
  },
  cardPressed: { opacity: 0.8 },
  iconWrap: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  label: { fontSize: 16, fontWeight: '700' },
});
