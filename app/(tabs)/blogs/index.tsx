/**
 * Finance Blogs feed: posts from all users. User can write new posts.
 */
import React, { useCallback, useState } from 'react';
import {
  StyleSheet, ScrollView, View, Text, Pressable, ActivityIndicator,
  RefreshControl, FlatList,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';
import type { BlogPost } from '@/types/database';

type BlogPostWithAuthor = BlogPost & { author_name: string | null };

export default function BlogsFeedScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [posts, setPosts] = useState<BlogPostWithAuthor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadPosts = useCallback(async () => {
    const { data: raw } = await (supabase as any)
      .from('blog_posts')
      .select('id, user_id, title, content, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(100);
    const list = (raw ?? []) as BlogPost[];
    const userIds = [...new Set(list.map((p) => p.user_id))];
    let nameMap: Record<string, string> = {};
    if (userIds.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', userIds);
      (profiles ?? []).forEach((p: { id: string; full_name: string | null }) => {
        if (p.full_name) nameMap[p.id] = p.full_name;
      });
    }
    setPosts(list.map((p) => ({ ...p, author_name: nameMap[p.user_id] ?? null })));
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

  const renderItem = ({ item }: { item: BlogPostWithAuthor }) => {
    const preview = item.content.length > 120 ? item.content.slice(0, 120) + '…' : item.content;
    const date = item.created_at ? new Date(item.created_at).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
    return (
      <Pressable
        style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => router.push({ pathname: '/(tabs)/blogs/[id]', params: { id: item.id } })}
      >
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{item.title}</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {item.author_name || t('blogs_anonymous')} · {date}
        </Text>
        <Text style={[styles.preview, { color: colors.textSecondary }]} numberOfLines={3}>{preview}</Text>
      </Pressable>
    );
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>{t('loading')}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <FlatList
        data={posts}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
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
        }
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.tint} />
        }
      />
      {user && posts.length > 0 && (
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
  card: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  title: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  meta: { fontSize: 12, marginBottom: 8 },
  preview: { fontSize: 14, lineHeight: 20 },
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
