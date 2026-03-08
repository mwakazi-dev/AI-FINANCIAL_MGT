/**
 * Compose a new finance blog post.
 */
import React, { useState } from 'react';
import {
  StyleSheet, View, Text, TextInput, ScrollView, Pressable,
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';

export default function NewBlogPostScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  const canPost = !!user && title.trim().length > 0 && content.trim().length > 0;

  const submit = async () => {
    if (!user?.id || !canPost) return;
    setSaving(true);
    try {
      const { data, error } = await (supabase as any)
        .from('blog_posts')
        .insert({
          user_id: user.id,
          title: title.trim(),
          content: content.trim(),
          updated_at: new Date().toISOString(),
        })
        .select('id')
        .single();
      if (error) throw error;
      router.replace({ pathname: '/(tabs)/blogs/[id]', params: { id: data.id } });
    } catch (e) {
      Alert.alert(t('error'), e instanceof Error ? e.message : 'Failed to publish');
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.loginHint, { color: colors.textSecondary }]}>{t('blogs_sign_in_to_post')}</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.tint, fontWeight: '600' }}>{t('close')}</Text>
        </Pressable>
      </View>
    );
  }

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
          style={[
            styles.publishBtn,
            { backgroundColor: canPost ? colors.tint : colors.border },
          ]}
          onPress={submit}
          disabled={!canPost || saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.publishBtnText}>{t('blogs_publish')}</Text>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  loginHint: { fontSize: 16, textAlign: 'center', marginBottom: 16 },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40 },
  label: { fontSize: 14, fontWeight: '600', marginBottom: 8 },
  titleInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    fontSize: 17,
    marginBottom: 20,
  },
  contentInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
    minHeight: 180,
    marginBottom: 24,
  },
  publishBtn: {
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  publishBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
