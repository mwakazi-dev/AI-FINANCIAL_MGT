/**
 * Edit own blog post.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet, View, Text, TextInput, ScrollView, Pressable,
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';
import { BLOG_TAGS, type BlogTag } from '@/lib/blogs';
import type { BlogPost } from '@/types/database';

export default function EditBlogPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user } = useAuth();
  const { t } = useLanguage();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [selectedTags, setSelectedTags] = useState<BlogTag[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    if (!id) { setNotFound(true); setLoading(false); return; }
    const { data, error } = await (supabase as any).from('blog_posts').select('*').eq('id', id).single();
    if (error || !data) { setNotFound(true); setLoading(false); return; }
    const p = data as BlogPost & { tags?: string[] | null };
    if (p.user_id !== user?.id) { setNotFound(true); setLoading(false); return; }
    setTitle(p.title);
    setContent(p.content);
    setSelectedTags(Array.isArray(p.tags) ? p.tags as BlogTag[] : []);
    setLoading(false);
  }, [id, user?.id]);

  useEffect(() => { load(); }, [load]);

  const toggleTag = (tag: BlogTag) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const submit = async () => {
    if (!id || !user?.id || !title.trim() || !content.trim()) return;
    setSaving(true);
    try {
      const { error } = await (supabase as any)
        .from('blog_posts')
        .update({
          title: title.trim(),
          content: content.trim(),
          tags: selectedTags.length > 0 ? selectedTags : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw error;
      router.back();
      router.replace({ pathname: '/(tabs)/blogs/[id]', params: { id } });
    } catch (e) {
      Alert.alert(t('error'), e instanceof Error ? e.message : 'Failed to update');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
      </View>
    );
  }

  if (notFound) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.notFound, { color: colors.textSecondary }]}>{t('blogs_not_found')}</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.tint, fontWeight: '600' }}>{t('close')}</Text>
        </Pressable>
      </View>
    );
  }

  const canSave = title.trim().length > 0 && content.trim().length > 0;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={80}
    >
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <Text style={[styles.label, { color: colors.textSecondary }]}>{t('blogs_title_label')}</Text>
        <TextInput
          style={[styles.titleInput, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
          placeholder={t('blogs_title_placeholder')}
          placeholderTextColor={colors.textSecondary}
          value={title}
          onChangeText={setTitle}
          maxLength={200}
          editable={!saving}
        />
        <Text style={[styles.label, { color: colors.textSecondary }]}>{t('blogs_content_label')}</Text>
        <TextInput
          style={[styles.contentInput, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
          placeholder={t('blogs_content_placeholder')}
          placeholderTextColor={colors.textSecondary}
          value={content}
          onChangeText={setContent}
          multiline
          numberOfLines={8}
          textAlignVertical="top"
          editable={!saving}
        />
        <Pressable
          style={[styles.publishBtn, { backgroundColor: canSave ? colors.tint : colors.border }]}
          onPress={submit}
          disabled={!canSave || saving}
        >
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.publishBtnText}>{t('save')}</Text>}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  notFound: { fontSize: 16, marginBottom: 12 },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40 },
  label: { fontSize: 14, fontWeight: '600', marginBottom: 8 },
  titleInput: { borderWidth: 1, borderRadius: 10, padding: 14, fontSize: 17, marginBottom: 20 },
  contentInput: { borderWidth: 1, borderRadius: 10, padding: 14, fontSize: 15, minHeight: 180, marginBottom: 24 },
  publishBtn: { paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  publishBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
