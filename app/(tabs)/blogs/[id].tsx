/**
 * View a single blog post. Likes, comments, bookmark. Author can edit/delete.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet, ScrollView, View, Text, ActivityIndicator,
  Pressable, Alert, TextInput, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';
import {
  getPostWithMeta,
  toggleLike,
  toggleBookmark,
  loadComments,
  addComment,
  type BlogPostWithMeta,
  type BlogComment,
} from '@/lib/blogs';

export default function BlogPostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user } = useAuth();
  const { t } = useLanguage();
  const [post, setPost] = useState<BlogPostWithMeta | null>(null);
  const [comments, setComments] = useState<BlogComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);

  const isAuthor = !!user && !!post && post.user_id === user.id;

  const load = useCallback(async () => {
    if (!id) return;
    const [p, cs] = await Promise.all([
      getPostWithMeta(id, user?.id ?? null),
      loadComments(id),
    ]);
    setPost(p);
    setComments(cs);
    setLoading(false);
  }, [id, user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleLike = useCallback(async () => {
    if (!user?.id || !post) return;
    const liked = await toggleLike(user.id, post.id);
    setPost((prev) => prev ? { ...prev, liked_by_me: liked, like_count: prev.like_count + (liked ? 1 : -1) } : null);
  }, [user?.id, post]);

  const handleBookmark = useCallback(async () => {
    if (!user?.id || !post) return;
    const bookmarked = await toggleBookmark(user.id, post.id, 'community');
    setPost((prev) => prev ? { ...prev, bookmarked_by_me: bookmarked } : null);
  }, [user?.id, post]);

  const handleAddComment = useCallback(async () => {
    if (!user?.id || !post || !commentText.trim()) return;
    setSubmittingComment(true);
    const added = await addComment(user.id, post.id, commentText.trim());
    setSubmittingComment(false);
    if (added) {
      setComments((prev) => [...prev, added]);
      setPost((prev) => prev ? { ...prev, comment_count: prev.comment_count + 1 } : null);
      setCommentText('');
    }
  }, [user?.id, post, commentText]);

  const deletePost = () => {
    if (!post || !isAuthor) return;
    const { supabase } = require('@/lib/supabase');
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
  const tags = (post as BlogPostWithMeta & { tags?: string[] }).tags ?? [];

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={80}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.text }]}>{post.title}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {post.author_name || t('blogs_anonymous')} · {date}
          </Text>
          {tags.length > 0 && (
            <View style={styles.tagRow}>
              {tags.map((tag) => (
                <View key={tag} style={[styles.tagChip, { backgroundColor: colors.tintMuted }]}>
                  <Text style={[styles.tagChipText, { color: colors.tint }]}>{tag}</Text>
                </View>
              ))}
            </View>
          )}
          <Text style={[styles.body, { color: colors.text }]}>{post.content}</Text>
          <View style={styles.actions}>
            <Pressable style={styles.actionRow} onPress={handleLike}>
              <SymbolView
                name={{ ios: post.liked_by_me ? 'heart.fill' : 'heart', android: 'favorite', web: 'favorite' }}
                tintColor={post.liked_by_me ? colors.negative : colors.textSecondary}
                size={22}
              />
              <Text style={[styles.actionLabel, { color: colors.textSecondary }]}>{post.like_count}</Text>
            </Pressable>
            <Text style={[styles.actionLabel, { color: colors.textSecondary }]}>💬 {post.comment_count}</Text>
            {user && (
              <Pressable style={styles.actionRow} onPress={handleBookmark}>
                <SymbolView
                  name={{ ios: post.bookmarked_by_me ? 'bookmark.fill' : 'bookmark', android: 'bookmark', web: 'bookmark' }}
                  tintColor={post.bookmarked_by_me ? colors.tint : colors.textSecondary}
                  size={22}
                />
              </Pressable>
            )}
          </View>
        </View>
        {isAuthor && (
          <View style={styles.authorActions}>
            <Pressable
              style={[styles.actionBtn, { borderColor: colors.border }]}
              onPress={() => router.push({ pathname: '/(tabs)/blogs/edit', params: { id: post.id } as any })}
            >
              <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={colors.tint} size={20} />
              <Text style={[styles.actionLabel, { color: colors.tint }]}>{t('edit')}</Text>
            </Pressable>
            <Pressable style={[styles.actionBtn, { borderColor: colors.border }]} onPress={deletePost} disabled={deleting}>
              <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={colors.negative} size={20} />
              <Text style={[styles.actionLabel, { color: colors.negative }]}>{t('delete')}</Text>
            </Pressable>
          </View>
        )}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('blogs_comments')}</Text>
        {user ? (
          <View style={[styles.commentInputRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TextInput
              style={[styles.commentInput, { color: colors.text }]}
              placeholder={t('blogs_comment_placeholder')}
              placeholderTextColor={colors.textSecondary}
              value={commentText}
              onChangeText={setCommentText}
              multiline
              maxLength={500}
              editable={!submittingComment}
            />
            <Pressable
              style={[styles.commentBtn, { backgroundColor: commentText.trim() ? colors.tint : colors.border }]}
              onPress={handleAddComment}
              disabled={!commentText.trim() || submittingComment}
            >
              <Text style={styles.commentBtnText}>{t('blogs_comment_post')}</Text>
            </Pressable>
          </View>
        ) : null}
        {comments.map((c) => (
          <View key={c.id} style={[styles.commentCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.commentAuthor, { color: colors.text }]}>{c.author_name || t('blogs_anonymous')}</Text>
            <Text style={[styles.commentBody, { color: colors.text }]}>{c.content}</Text>
            <Text style={[styles.commentDate, { color: colors.textSecondary }]}>
              {new Date(c.created_at).toLocaleDateString(undefined, { dateStyle: 'short' })}
            </Text>
          </View>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  notFound: { fontSize: 16, marginBottom: 12 },
  content: { padding: 16, paddingBottom: 40 },
  card: { borderRadius: 12, borderWidth: 1, padding: 20, marginBottom: 16 },
  title: { fontSize: 22, fontWeight: '800', marginBottom: 8 },
  meta: { fontSize: 13, marginBottom: 12 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  tagChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  tagChipText: { fontSize: 12, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24, marginBottom: 16 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionLabel: { fontWeight: '600', fontSize: 15 },
  authorActions: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 16, borderWidth: 1, borderRadius: 10 },
  sectionTitle: { fontSize: 18, fontWeight: '700', marginBottom: 12 },
  commentInputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, marginBottom: 12 },
  commentInput: { flex: 1, fontSize: 15, minHeight: 40, maxHeight: 100 },
  commentBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  commentBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  commentCard: { padding: 14, borderRadius: 10, borderWidth: 1, marginBottom: 8 },
  commentAuthor: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  commentBody: { fontSize: 15, lineHeight: 22 },
  commentDate: { fontSize: 12, marginTop: 6 },
});
