/**
 * View a single blog post. Author can edit/delete.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet, ScrollView, View, Text, ActivityIndicator,
  Pressable, Alert, } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';
import type { BlogPost } from '@/types/database';

export default function BlogPostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user } = useAuth();
  const { t } = useLanguage();
  const [post, setPost] = useState<BlogPost | null>(null);
  const [authorName, setAuthorName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const isAuthor = !!user && !!post && post.user_id === user.id;

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await (supabase as any).from('blog_posts').select('*').eq('id', id).single();
    if (error || !data) {
      setPost(null);
      setLoading(false);
      return;
    }
    setPost(data as BlogPost);
    const { data: profile } = await supabase.from('profiles').select('full_name').eq('id', (data as BlogPost).user_id).single();
    setAuthorName((profile as { full_name: string | null } | null)?.full_name ?? null);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const deletePost = () => {
    if (!post || !isAuthor) return;
    Alert.alert(t('blogs_delete_confirm_title'), t('blogs_delete_confirm_message'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          await (supabase as any).from('blog_posts').delete().eq('id', post.id);
          setDeleting(false);
          router.back();
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
      </View>
    );
  }

  if (!post) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.notFound, { color: colors.textSecondary }]}>{t('blogs_not_found')}</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.tint, fontWeight: '600' }}>{t('close')}</Text>
        </Pressable>
      </View>
    );
  }

  const date = new Date(post.created_at).toLocaleDateString(undefined, { dateStyle: 'long' });

  return (
    <ScrollView style={[styles.container, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>{post.title}</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {authorName || t('blogs_anonymous')} · {date}
        </Text>
        <Text style={[styles.body, { color: colors.text }]}>{post.content}</Text>
      </View>
      {isAuthor && (
        <View style={styles.actions}>
          <Pressable
            style={[styles.actionBtn, { borderColor: colors.border }]}
            onPress={() => router.push({ pathname: '/(tabs)/blogs/edit', params: { id: post.id } as any })}
          >
            <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={colors.tint} size={20} />
            <Text style={[styles.actionLabel, { color: colors.tint }]}>{t('edit')}</Text>
          </Pressable>
          <Pressable
            style={[styles.actionBtn, { borderColor: colors.border }]}
            onPress={deletePost}
            disabled={deleting}
          >
            <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={colors.negative} size={20} />
            <Text style={[styles.actionLabel, { color: colors.negative }]}>{t('delete')}</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  notFound: { fontSize: 16, marginBottom: 12 },
  content: { padding: 16, paddingBottom: 40 },
  card: { borderRadius: 12, borderWidth: 1, padding: 20, marginBottom: 16 },
  title: { fontSize: 22, fontWeight: '800', marginBottom: 8 },
  meta: { fontSize: 13, marginBottom: 16 },
  body: { fontSize: 16, lineHeight: 24 },
  actions: { flexDirection: 'row', gap: 12 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 16, borderWidth: 1, borderRadius: 10 },
  actionLabel: { fontWeight: '600', fontSize: 15 },
});
