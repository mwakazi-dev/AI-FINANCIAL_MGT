/**
 * In-app book reader with book-like page turn experience.
 * Uses Project Gutenberg plain text; pages are split by character count.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  StyleSheet, View, Text, Pressable, ActivityIndicator,
  ScrollView, Dimensions, Share, Linking, Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useLanguage } from '@/contexts/LanguageContext';
import { getBook, fetchBookText, bookWebUrl, type GutenbergBook } from '@/lib/gutenberg';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const PAGE_PADDING = 24;
const PAGE_WIDTH = SCREEN_WIDTH - PAGE_PADDING * 2;
const CHARS_PER_PAGE = 1400; // approximate chars per "page" for book feel

function chunkText(text: string, charsPerPage: number): string[] {
  const pages: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = start + charsPerPage;
    if (end < text.length) {
      const lastSpace = text.lastIndexOf(' ', end);
      if (lastSpace > start) end = lastSpace + 1;
    } else {
      end = text.length;
    }
    pages.push(text.slice(start, end).trim());
    start = end;
  }
  return pages.length ? pages : [''];
}

export default function BookReaderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { t } = useLanguage();
  const [book, setBook] = useState<GutenbergBook | null>(null);
  const [fullText, setFullText] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);

  const bookId = id != null ? parseInt(id, 10) : NaN;
  const isValidId = Number.isFinite(bookId);

  const pages = useMemo(() => {
    if (!fullText) return [];
    return chunkText(fullText, CHARS_PER_PAGE);
  }, [fullText]);

  const currentPage = pages[pageIndex] ?? '';
  const totalPages = pages.length;
  const canGoNext = pageIndex < totalPages - 1;
  const canGoPrev = pageIndex > 0;

  useEffect(() => {
    if (!isValidId) {
      setError(t('library_error_no_text'));
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const found = await getBook(bookId);
        if (cancelled) return;
        if (!found) {
          setError(t('library_error_no_text'));
          setLoading(false);
          return;
        }
        setBook(found);
        const text = await fetchBookText(found);
        if (cancelled) return;
        if (!text) {
          setError(t('library_error_no_text'));
        } else {
          setFullText(text);
        }
      } catch {
        if (!cancelled) setError(t('library_error_no_text'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [bookId, isValidId, t]);

  const goNext = useCallback(() => {
    if (canGoNext) setPageIndex((i) => i + 1);
  }, [canGoNext]);

  const goPrev = useCallback(() => {
    if (canGoPrev) setPageIndex((i) => i - 1);
  }, [canGoPrev]);

  const onShare = useCallback(() => {
    if (!book) return;
    const url = bookWebUrl(book);
    Share.share({
      title: book.title,
      message: `${book.title} – ${t('library_share_book')}\n${url}`,
      url: Platform.OS === 'ios' ? url : undefined,
    });
  }, [book, t]);

  const openOnWeb = useCallback(() => {
    if (book) Linking.openURL(bookWebUrl(book));
  }, [book]);

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>{t('library_loading_book')}</Text>
      </View>
    );
  }

  if (error || !book) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.errorText, { color: colors.text }]}>{error || t('library_error_no_text')}</Text>
        <Pressable onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: colors.tint }]}>
          <Text style={styles.backBtnText}>{t('close')}</Text>
        </Pressable>
      </View>
    );
  }

  const pageLabel = t('library_page_of')
    .replace('{current}', String(pageIndex + 1))
    .replace('{total}', String(totalPages));

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Book-style page area */}
      <View style={[styles.pageWrap, { borderColor: colors.border }]}>
        <ScrollView
          style={styles.scrollPage}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={true}
          pagingEnabled={false}
        >
          <Text style={styles.pageText} selectable>
            {currentPage}
          </Text>
        </ScrollView>
      </View>

      {/* Page turn controls */}
      <View style={styles.controls}>
        <Pressable
          onPress={goPrev}
          style={[styles.turnBtn, { backgroundColor: canGoPrev ? colors.tint : colors.border }]}
          disabled={!canGoPrev}
        >
          <Text style={[styles.turnBtnText, { color: canGoPrev ? '#fff' : colors.textSecondary }]}>
            ← {t('library_prev_page')}
          </Text>
        </Pressable>
        <Text style={[styles.pageIndicator, { color: colors.textSecondary }]}>{pageLabel}</Text>
        <Pressable
          onPress={goNext}
          style={[styles.turnBtn, { backgroundColor: canGoNext ? colors.tint : colors.border }]}
          disabled={!canGoNext}
        >
          <Text style={[styles.turnBtnText, { color: canGoNext ? '#fff' : colors.textSecondary }]}>
            {t('library_next_page')} →
          </Text>
        </Pressable>
      </View>

      {/* Actions */}
      <View style={styles.actions}>
        <Pressable onPress={onShare} style={[styles.actionBtn, { borderColor: colors.border }]}>
          <Text style={[styles.actionBtnText, { color: colors.tint }]}>{t('library_share_book')}</Text>
        </Pressable>
        <Pressable onPress={openOnWeb} style={[styles.actionBtn, { borderColor: colors.border }]}>
          <Text style={[styles.actionBtnText, { color: colors.tint }]}>{t('library_open_on_web')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  loadingText: { marginTop: 10, fontSize: 15 },
  errorText: { fontSize: 16, textAlign: 'center', marginBottom: 16 },
  backBtn: { paddingVertical: 12, paddingHorizontal: 24, borderRadius: 10 },
  backBtnText: { color: '#fff', fontWeight: '700' },
  pageWrap: {
    flex: 1,
    marginHorizontal: PAGE_PADDING,
    marginTop: 12,
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
    backgroundColor: '#f5f0e6', // book-like cream
  },
  scrollPage: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 40 },
  pageText: {
    fontSize: 18,
    lineHeight: 28,
    letterSpacing: 0.3,
    color: '#2c2416',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  turnBtn: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
    minWidth: 80,
    alignItems: 'center',
  },
  turnBtnText: { fontWeight: '700', fontSize: 15 },
  pageIndicator: { fontSize: 13 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
    paddingBottom: 24,
  },
  actionBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
  },
  actionBtnText: { fontWeight: '600', fontSize: 15 },
});
