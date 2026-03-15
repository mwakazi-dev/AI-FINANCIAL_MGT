/**
 * Finance Blogs: external finance news (GNews) + community posts.
 * Search, tags, likes, bookmarks, personalized feed.
 */
import React, { useCallback, useRef, useState } from 'react';
import {
  StyleSheet, View, Text, Pressable, ActivityIndicator,
  RefreshControl, SectionList, Image, TextInput,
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
import { fetchExternalFinanceArticles, type ExternalArticle } from '@/lib/externalNews';
import {
  loadBlogPosts,
  toggleBookmark,
  BLOG_TAGS,
  type BlogPostWithMeta,
  type BlogTag,
} from '@/lib/blogs';
import type { Profile } from '@/types/database';

type Section =
  | { type: 'external'; title: string; data: ExternalArticle[] }
  | { type: 'community'; title: string; data: BlogPostWithMeta[] };

export default function BlogsFeedScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const router = useRouter();
  const { user, profile } = useAuth();
  const { t } = useLanguage();
  const [posts, setPosts] = useState<BlogPostWithMeta[]>([]);
  const [external, setExternal] = useState<ExternalArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<BlogTag | null>(null);
  const [showSaved, setShowSaved] = useState(false);
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const { setExternalArticles } = useExternalBlog();

  const loadData = useCallback(async () => {
    if (!user?.id) {
      const [raw, articles] = await Promise.all([
        loadBlogPosts(null, { search: search.trim() || undefined, tag: selectedTag ?? undefined, limit: 100 }),
        fetchExternalFinanceArticles(10, selectedTag ? selectedTag as import('@/lib/externalNews').ExternalBlogTag : undefined),
      ]);
      setPosts(raw);
      setExternal(articles);
      setExternalArticles(articles);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const [communityPosts, articles] = await Promise.all([
      loadBlogPosts(user.id, {
        search: search.trim() || undefined,
        tag: selectedTag ?? undefined,
        limit: 100,
        personalized: true,
        profile: profile as Pick<Profile, 'risk_tolerance' | 'currency'> | null,
      }),
      fetchExternalFinanceArticles(10, selectedTag ?? undefined),
    ]);
    setPosts(communityPosts);
    setExternal(articles);
    setExternalArticles(articles);
    setBookmarkedIds(new Set(communityPosts.filter((p) => p.bookmarked_by_me).map((p) => p.id)));
    setLoading(false);
    setRefreshing(false);
  }, [user?.id, search, selectedTag, profile, setExternalArticles]);

  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const onRefresh = useCallback(() => { setRefreshing(true); loadData(); }, [loadData]);

  const handleBookmarkCommunity = useCallback(async (postId: string) => {
    if (!user?.id) return;
    const added = await toggleBookmark(user.id, postId, 'community');
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (added) next.add(postId); else next.delete(postId);
      return next;
    });
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, bookmarked_by_me: added } : p)));
  }, [user?.id]);

  const tourRef = useRef<View>(null);
  useTourTarget('blogs', tourRef as any);

  let communityData = posts;
  if (showSaved && user?.id) {
    communityData = posts.filter((p) => p.bookmarked_by_me);
  }

  const sections: Section[] = [];
  if (external.length > 0 && !showSaved) {
    sections.push({ type: 'external', title: t('blogs_finance_news'), data: external });
  }
  sections.push({ type: 'community', title: t('blogs_community'), data: communityData });

  const renderSectionHeader = ({ section }: { section: Section }) => (
    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>{section.title}</Text>
  );

  const renderItem = ({ item, section, index }: { item: ExternalArticle | BlogPostWithMeta; section: Section; index: number }) => {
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
    const p = item as BlogPostWithMeta;
    const preview = p.content.length > 120 ? p.content.slice(0, 120) + '…' : p.content;
    const date = p.created_at ? new Date(p.created_at).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
    return (
      <Pressable
        style={[styles.card, styles.cardCommunity, { backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => router.push({ pathname: '/(tabs)/blogs/[id]', params: { id: p.id } })}
      >
        <View style={styles.cardCommunityHeader}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{p.title}</Text>
          {user && (
            <Pressable onPress={() => handleBookmarkCommunity(p.id)} hitSlop={12}>
              <SymbolView
                name={{ ios: p.bookmarked_by_me ? 'bookmark.fill' : 'bookmark', android: 'bookmark', web: 'bookmark' }}
                tintColor={p.bookmarked_by_me ? colors.tint : colors.textSecondary}
                size={22}
              />
            </Pressable>
          )}
        </View>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {p.author_name || t('blogs_anonymous')} · {date}
        </Text>
        {(p as BlogPostWithMeta & { tags?: string[] }).tags?.length ? (
          <View style={styles.tagRow}>
            {((p as BlogPostWithMeta & { tags?: string[] }).tags ?? []).slice(0, 3).map((tag) => (
              <View key={tag} style={[styles.tagChip, { backgroundColor: colors.tintMuted }]}>
                <Text style={[styles.tagChipText, { color: colors.tint }]}>{tag}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <Text style={[styles.preview, { color: colors.textSecondary }]} numberOfLines={3}>{preview}</Text>
        <View style={styles.cardFooter}>
          <Text style={[styles.stat, { color: colors.textSecondary }]}>
            ♥ {p.like_count} · 💬 {p.comment_count}
          </Text>
        </View>
      </Pressable>
    );
  };

  const keyExtractor = (item: ExternalArticle | BlogPostWithMeta, section: Section) =>
    section.type === 'external' ? (item as ExternalArticle).id : (item as BlogPostWithMeta).id;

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
      <View style={[styles.searchRow, { backgroundColor: colors.background }]}>
        <TextInput
          style={[styles.searchInput, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
          placeholder={t('blogs_search_placeholder')}
          placeholderTextColor={colors.textSecondary}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
        />
        {user && (
          <Pressable
            style={[styles.savedBtn, showSaved ? { backgroundColor: colors.tint } : { borderColor: colors.border }]}
            onPress={() => setShowSaved((v) => !v)}
          >
            <SymbolView name={{ ios: 'bookmark.fill', android: 'bookmark', web: 'bookmark' }} tintColor={showSaved ? '#fff' : colors.tint} size={20} />
          </Pressable>
        )}
      </View>
      <View style={styles.tagRow}>
        <Pressable
          style={[styles.tagChip, selectedTag === null ? { backgroundColor: colors.tint } : { backgroundColor: colors.tintMuted }]}
          onPress={() => setSelectedTag(null)}
        >
          <Text style={[styles.tagChipText, { color: selectedTag === null ? '#fff' : colors.tint }]}>{t('blogs_tag_all')}</Text>
        </Pressable>
        {BLOG_TAGS.map((tag) => (
          <Pressable
            key={tag}
            style={[styles.tagChip, selectedTag === tag ? { backgroundColor: colors.tint } : { backgroundColor: colors.tintMuted }]}
            onPress={() => setSelectedTag(selectedTag === tag ? null : tag)}
          >
            <Text style={[styles.tagChipText, { color: selectedTag === tag ? '#fff' : colors.tint }]}>{t(`blogs_tag_${tag}`)}</Text>
          </Pressable>
        ))}
      </View>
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
  searchRow: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 8, gap: 8, alignItems: 'center' },
  searchInput: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  savedBtn: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  tagChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  tagChipText: { fontSize: 13, fontWeight: '600' },
  listContent: { padding: 16, paddingBottom: 90 },
  sectionHeader: { fontSize: 13, fontWeight: '700', letterSpacing: 0.3, marginBottom: 10, marginTop: 8 },
  card: { borderRadius: 12, borderWidth: 1, marginBottom: 12, overflow: 'hidden' },
  cardCommunity: { padding: 16 },
  cardCommunityHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  cardImage: { width: '100%', height: 140, backgroundColor: '#eee' },
  cardText: { padding: 16 },
  title: { fontSize: 17, fontWeight: '700', marginBottom: 4, flex: 1 },
  meta: { fontSize: 12, marginBottom: 8 },
  preview: { fontSize: 14, lineHeight: 20 },
  readMore: { fontSize: 13, fontWeight: '600', marginTop: 6 },
  cardFooter: { marginTop: 8 },
  stat: { fontSize: 12 },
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
