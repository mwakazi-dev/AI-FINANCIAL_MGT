/**
 * Finance Blogs: external finance news (GNews API) + community posts.
 */
import React, { useCallback, useRef, useState } from 'react';
import {
  StyleSheet, View, Text, Pressable, ActivityIndicator,
  RefreshControl, SectionList, Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTourTarget } from '@/contexts/TourContext';
import { useExternalBlog } from '@/contexts/ExternalBlogContext';
import { supabase } from '@/lib/supabase';
import { fetchExternalFinanceArticles, type ExternalArticle } from '@/lib/externalNews';
import type { BlogPost } from '@/types/database';

type BlogPostWithAuthor = BlogPost & { author_name: string | null };

type Section = 
  | { type: 'external'; title: string; data: ExternalArticle[] }
  | { type: 'community'; title: string; data: BlogPostWithAuthor[] };

export default function BlogsFeedScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [posts, setPosts] = useState<BlogPostWithAuthor[]>([]);
  const [external, setExternal] = useState<ExternalArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const { setExternalArticles } = useExternalBlog();

  const loadPosts = useCallback(async () => {
    const [raw, articles] = await Promise.all([
      (async () => {
        const { data } = await (supabase as any)
          .from('blog_posts')
          .select('id, user_id, title, content, created_at, updated_at')
          .order('created_at', { ascending: false })
          .limit(100);
        return (data ?? []) as BlogPost[];
      })(),
      fetchExternalFinanceArticles(10),
    ]);
    const userIds = [...new Set(raw.map((p: BlogPost) => p.user_id))];
    let nameMap: Record<string, string> = {};
    if (userIds.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', userIds);
      (profiles ?? []).forEach((p: { id: string; full_name: string | null }) => {
        if (p.full_name) nameMap[p.id] = p.full_name;
      });
    }
    setPosts(raw.map((p: BlogPost) => ({ ...p, author_name: nameMap[p.user_id] ?? null })));
    setExternal(articles);
    setExternalArticles(articles);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadPosts();
    }, [loadPosts])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadPosts();
  }, [loadPosts]);

  const tourRef = useRef<View>(null);
  useTourTarget('blogs', tourRef as any);

  const sections: Section[] = [];
  if (external.length > 0) {
    sections.push({ type: 'external', title: t('blogs_finance_news'), data: external });
  }
  sections.push({ type: 'community', title: t('blogs_community'), data: posts });

  const renderSectionHeader = ({ section }: { section: Section }) => (
    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>{section.title}</Text>
  );

  const renderItem = ({ item, section, index }: { item: ExternalArticle | BlogPostWithAuthor; section: Section; index: number }) => {
    if (section.type === 'external') {
      const a = item as ExternalArticle;
      const date = a.publishedAt ? new Date(a.publishedAt).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
      return (
        <Pressable
          style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => router.push({ pathname: '/(tabs)/blogs/external', params: { index: String(index) } })}
        >
          {a.image ? (
            <Image source={{ uri: a.image }} style={styles.cardImage} resizeMode="cover" />
          ) : null}
          <View style={styles.cardText}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{a.title}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              {a.source} · {date}
            </Text>
            {a.description ? (
              <Text style={[styles.preview, { color: colors.textSecondary }]} numberOfLines={3}>{a.description}</Text>
            ) : null}
            <Text style={[styles.readMore, { color: colors.tint }]}>{t('blogs_read_more')}</Text>
          </View>
        </Pressable>
      );
    }
    const p = item as BlogPostWithAuthor;
    const preview = p.content.length > 120 ? p.content.slice(0, 120) + '…' : p.content;
    const date = p.created_at ? new Date(p.created_at).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
    return (
      <Pressable
        style={[styles.card, styles.cardCommunity, { backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => router.push({ pathname: '/(tabs)/blogs/[id]', params: { id: p.id } })}
      >
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{p.title}</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {p.author_name || t('blogs_anonymous')} · {date}
        </Text>
        <Text style={[styles.preview, { color: colors.textSecondary }]} numberOfLines={3}>{preview}</Text>
      </Pressable>
    );
  };

  const keyExtractor = (item: ExternalArticle | BlogPostWithAuthor, section: Section) =>
    section.type === 'external' ? (item as ExternalArticle).id : (item as BlogPostWithAuthor).id;

  const listEmpty = sections.every((s) => s.data.length === 0);

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>{t('loading')}</Text>
      </View>
    );
  }

  return (
    <View ref={tourRef} style={[styles.container, { backgroundColor: colors.background }]}>
      <SectionList
        sections={sections}
        renderSectionHeader={renderSectionHeader}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          listEmpty ? (
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('blogs_empty_title')}</Text>
              <Text style={[styles.emptySub, { color: colors.textSecondary }]}>{t('blogs_empty_sub')}</Text>
              {user && (
                <Pressable
                  style={[styles.writeBtn, { backgroundColor: colors.tint }]}
                  onPress={() => router.push('/(tabs)/blogs/new')}
                >
                  <Text style={styles.writeBtnText}>{t('blogs_write_first')}</Text>
                </Pressable>
              )}
            </View>
          ) : null
        }
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.tint} />
        }
      />
      {user && (posts.length > 0 || external.length > 0) && (
        <Pressable
          style={[styles.fab, { backgroundColor: colors.tint }]}
          onPress={() => router.push('/(tabs)/blogs/new')}
        >
          <SymbolView name={{ ios: 'square.and.pencil', android: 'edit', web: 'edit' }} tintColor="#fff" size={24} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { fontSize: 14 },
  listContent: { padding: 16, paddingBottom: 90 },
  sectionHeader: { fontSize: 13, fontWeight: '700', letterSpacing: 0.3, marginBottom: 10, marginTop: 8 },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
    overflow: 'hidden',
  },
  cardCommunity: { padding: 16 },
  cardImage: { width: '100%', height: 140, backgroundColor: '#eee' },
  cardText: { padding: 16 },
  title: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  meta: { fontSize: 12, marginBottom: 8 },
  preview: { fontSize: 14, lineHeight: 20 },
  readMore: { fontSize: 13, fontWeight: '600', marginTop: 6 },
  emptyWrap: { paddingVertical: 48, alignItems: 'center' },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  emptySub: { fontSize: 14, textAlign: 'center', marginBottom: 20 },
  writeBtn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 },
  writeBtnText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
});
