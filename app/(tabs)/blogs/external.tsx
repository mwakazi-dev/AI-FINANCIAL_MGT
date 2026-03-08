/**
 * In-app detail view for an external (GNews) finance article.
 */
import React from 'react';
import {
  StyleSheet, ScrollView, View, Text, Pressable, Image, Linking,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useLanguage } from '@/contexts/LanguageContext';
import { useExternalBlog } from '@/contexts/ExternalBlogContext';

export default function ExternalArticleDetailScreen() {
  const { index } = useLocalSearchParams<{ index: string }>();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { t } = useLanguage();
  const { externalArticles } = useExternalBlog();

  const idx = index != null ? parseInt(index, 10) : -1;
  const article = Number.isFinite(idx) && idx >= 0 && idx < externalArticles.length
    ? externalArticles[idx]
    : null;

  if (!article) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.notFound, { color: colors.textSecondary }]}>{t('blogs_not_found')}</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.tint, fontWeight: '600' }}>{t('close')}</Text>
        </Pressable>
      </View>
    );
  }

  const date = article.publishedAt
    ? new Date(article.publishedAt).toLocaleDateString(undefined, { dateStyle: 'long' })
    : '';

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {article.image ? (
        <Image
          source={{ uri: article.image }}
          style={styles.heroImage}
          resizeMode="cover"
          accessibilityLabel={article.title}
        />
      ) : null}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>{article.title}</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {article.source} · {date}
        </Text>
        {article.description ? (
          <Text style={[styles.body, { color: colors.text }]}>{article.description}</Text>
        ) : null}
        {article.url ? (
          <Pressable
            style={[styles.openBtn, { backgroundColor: colors.tint }]}
            onPress={() => Linking.openURL(article.url)}
          >
            <Text style={styles.openBtnText}>{t('blogs_open_in_browser')}</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  notFound: { fontSize: 16, marginBottom: 12 },
  content: { paddingBottom: 40 },
  heroImage: {
    width: '100%',
    height: 200,
    backgroundColor: '#eee',
  },
  card: { margin: 16, marginTop: 0, padding: 20, borderRadius: 12, borderWidth: 1 },
  title: { fontSize: 22, fontWeight: '800', marginBottom: 8 },
  meta: { fontSize: 13, marginBottom: 16 },
  body: { fontSize: 16, lineHeight: 24, marginBottom: 20 },
  openBtn: { paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  openBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
