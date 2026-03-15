/**
 * In-app detail view for an external (GNews) finance article.
 * Bookmark and "Akili, summarize" actions.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet, ScrollView, View, Text, Pressable, Image, Linking,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useExternalBlog } from '@/contexts/ExternalBlogContext';
import { toggleBookmark, isBookmarked } from '@/lib/blogs';

export default function ExternalArticleDetailScreen() {
  const { index } = useLocalSearchParams<{ index: string }>();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user } = useAuth();
  const { t } = useLanguage();
  const { externalArticles } = useExternalBlog();
  const [bookmarked, setBookmarked] = useState(false);

  const idx = index != null ? parseInt(index, 10) : -1;
  const article = Number.isFinite(idx) && idx >= 0 && idx < externalArticles.length
    ? externalArticles[idx]
    : null;

  useEffect(() => {
    if (user?.id && article?.id) {
      isBookmarked(user.id, article.id, 'external').then(setBookmarked);
    } else {
      setBookmarked(false);
    }
  }, [user?.id, article?.id]);

  const handleBookmark = useCallback(async () => {
    if (!user?.id || !article?.id) return;
    const added = await toggleBookmark(user.id, article.id, 'external');
    setBookmarked(added);
  }, [user?.id, article?.id]);

  const { setPendingInitialMessage } = useExternalBlog();

  const handleSummarize = useCallback(() => {
    const text = article
      ? `Please summarize this finance article for me:\n\nTitle: ${String(article.title ?? '')}\n\n${String(article.description ?? 'No description available.')}`
      : '';
    if (text) {
      setPendingInitialMessage(text);
      router.push('/(tabs)/chat');
    }
  }, [article, router, setPendingInitialMessage]);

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
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.text }]}>{article.title}</Text>
          {user && (
            <Pressable onPress={handleBookmark} hitSlop={12} style={styles.bookmarkBtn}>
              <SymbolView
                name={{ ios: bookmarked ? 'bookmark.fill' : 'bookmark', android: 'bookmark', web: 'bookmark' }}
                tintColor={bookmarked ? colors.tint : colors.textSecondary}
                size={24}
              />
            </Pressable>
          )}
        </View>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {article.source} · {date}
        </Text>
        {article.description ? (
          <Text style={[styles.body, { color: colors.text }]}>{article.description}</Text>
        ) : null}
        <View style={styles.actionRow}>
          <Pressable
            style={[styles.akiliBtn, { backgroundColor: colors.tintMuted, borderColor: colors.tint }]}
            onPress={handleSummarize}
          >
            <SymbolView name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} tintColor={colors.tint} size={20} />
            <Text style={[styles.akiliBtnText, { color: colors.tint }]}>{t('blogs_akili_summarize')}</Text>
          </Pressable>
        </View>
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
  heroImage: { width: '100%', height: 200, backgroundColor: '#eee' },
  card: { margin: 16, marginTop: 0, padding: 20, borderRadius: 12, borderWidth: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 8 },
  title: { fontSize: 22, fontWeight: '800' },
  meta: { fontSize: 13, marginBottom: 16 },
  body: { fontSize: 16, lineHeight: 24, marginBottom: 20 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bookmarkBtn: { padding: 4 },
  actionRow: { flexDirection: 'row', gap: 12, flexWrap: 'wrap', marginBottom: 16 },
  akiliBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
  },
  akiliBtnText: { fontWeight: '600', fontSize: 15 },
  openBtn: { paddingVertical: 14, paddingHorizontal: 24, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  openBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
